import { DurableObject } from 'cloudflare:workers'
import { applyOp, emptyData, type AppData, type Op } from '../../src/lib/ops'
import { duePosts, publishCore, type PublishEnv } from '../../src/lib/publishCore'
import type { MediaRef, PostStatus } from '../../src/lib/types'
import { uid } from '../../src/lib/utils'
import { handleMcp } from './mcp'

export interface Env {
    POSTNOW: DurableObjectNamespace<PostNowStore>
    API_KEY: string
}

const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-File-Name, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
    'Access-Control-Expose-Headers': 'Mcp-Session-Id',
    'Access-Control-Max-Age': '86400',
}

export const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })

const MAX_MEDIA = 25 * 1024 * 1024
const CHUNK = 1024 * 1024

//satu durable object menyimpan semua data, jadi tidak ada data yang bentrok
export class PostNowStore extends DurableObject<Env> {
    data: AppData = emptyData()
    version = 0

    constructor(ctx: DurableObjectState, env: Env) {
        super(ctx, env)
        ctx.blockConcurrencyWhile(async () => {
            this.data = (await ctx.storage.get<AppData>('data')) ?? emptyData()
            this.version = (await ctx.storage.get<number>('version')) ?? 0
            ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS media_info (id TEXT PRIMARY KEY, name TEXT, type TEXT, size INTEGER, kind TEXT)')
            ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS media_chunk (id TEXT, idx INTEGER, bytes BLOB, PRIMARY KEY (id, idx))')
        })
    }

    dispatch(op: Op) {
        this.data = applyOp(this.data, op)
        this.version++
        this.ctx.storage.put({ data: this.data, version: this.version })
    }

    publishEnv(): PublishEnv {
        return {
            getData: () => this.data,
            dispatch: (op) => this.dispatch(op),
            loadMedia: async (m) => this.loadMedia(m.id),
            failRate: 0.05,
        }
    }

    publish(postId: string): Promise<PostStatus | undefined> {
        return publishCore(this.publishEnv(), postId)
    }

    saveMedia(bytes: ArrayBuffer, name: string, type: string): MediaRef {
        if (bytes.byteLength > MAX_MEDIA) throw new Error('File maksimal 25 MB')
        if (!type.startsWith('image/') && !type.startsWith('video/')) throw new Error('Hanya gambar atau video')
        const id = uid('srv_')
        const kind = type.startsWith('video/') ? 'video' : 'image'
        //sqlite durable object membatasi ukuran baris, jadi file dipotong per 1 MB
        for (let i = 0; i * CHUNK < bytes.byteLength; i++) {
            this.ctx.storage.sql.exec('INSERT INTO media_chunk (id, idx, bytes) VALUES (?, ?, ?)', id, i, bytes.slice(i * CHUNK, (i + 1) * CHUNK))
        }
        this.ctx.storage.sql.exec('INSERT INTO media_info (id, name, type, size, kind) VALUES (?, ?, ?, ?, ?)', id, name, type, bytes.byteLength, kind)
        return { id, name, type, size: bytes.byteLength, kind }
    }

    async saveMediaFromUrl(url: string): Promise<MediaRef> {
        const res = await fetch(url)
        if (!res.ok) throw new Error(`Gagal mengunduh ${url}: ${res.status}`)
        const type = (res.headers.get('content-type') ?? '').split(';')[0] || (/\.(mp4|mov|webm)(\?|$)/i.test(url) ? 'video/mp4' : 'image/jpeg')
        const name = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'media')
        return this.saveMedia(await res.arrayBuffer(), name, type)
    }

    loadMedia(id: string): Blob | undefined {
        const info = this.ctx.storage.sql.exec<{ type: string }>('SELECT type FROM media_info WHERE id = ?', id).toArray()[0]
        if (!info) return undefined
        const rows = this.ctx.storage.sql.exec<{ bytes: ArrayBuffer }>('SELECT bytes FROM media_chunk WHERE id = ? ORDER BY idx', id).toArray()
        return new Blob(rows.map((r) => r.bytes), { type: info.type })
    }

    deleteMedia(id: string) {
        this.ctx.storage.sql.exec('DELETE FROM media_chunk WHERE id = ?', id)
        this.ctx.storage.sql.exec('DELETE FROM media_info WHERE id = ?', id)
    }

    //dipanggil cron tiap menit
    async tick() {
        const now = Date.now()
        //post yang macet di status publishing lebih dari 10 menit dianggap gagal, tidak diulang otomatis supaya tidak dobel
        for (const p of this.data.posts) {
            if (p.status === 'publishing' && now - new Date(p.updatedAt).getTime() > 10 * 60000) {
                this.dispatch({ type: 'post.update', id: p.id, patch: { status: 'failed', updatedAt: new Date().toISOString() } })
            }
        }
        const due = duePosts(this.data, now)
        await Promise.all(due.map((p) => this.publish(p.id)))
        return due.length
    }

    async fetch(req: Request): Promise<Response> {
        const url = new URL(req.url)
        const path = url.pathname
        try {
            if (path === '/api/info') {
                return json({ version: this.version, empty: this.data.profiles.length === 0 && this.data.posts.length === 0 })
            }
            if (path === '/api/state') {
                const since = Number(url.searchParams.get('since') ?? -1)
                return json(since === this.version ? { version: this.version } : { version: this.version, data: this.data })
            }
            if (path === '/api/ops' && req.method === 'POST') {
                const body = await req.json<{ ops: Op[] }>()
                for (const op of body.ops ?? []) this.dispatch(op)
                return json({ version: this.version })
            }
            if (path === '/api/media' && req.method === 'POST') {
                const name = decodeURIComponent(req.headers.get('X-File-Name') ?? 'media')
                return json(this.saveMedia(await req.arrayBuffer(), name, req.headers.get('Content-Type') ?? ''))
            }
            const media = path.match(/^\/api\/media\/([\w-]+)$/)
            if (media) {
                if (req.method === 'DELETE') {
                    this.deleteMedia(media[1])
                    return json({ ok: true })
                }
                const blob = this.loadMedia(media[1])
                if (!blob) return json({ error: 'Media tidak ditemukan' }, 404)
                return new Response(blob, { headers: { 'Content-Type': blob.type, 'Cache-Control': 'private, max-age=31536000, immutable' } })
            }
            const pub = path.match(/^\/api\/posts\/([\w-]+)\/publish$/)
            if (pub && req.method === 'POST') {
                if (!this.data.posts.some((p) => p.id === pub[1])) return json({ error: 'Post tidak ditemukan' }, 404)
                return json({ status: await this.publish(pub[1]) })
            }
            if (path === '/internal/tick') return json({ published: await this.tick() })
            if (path === '/mcp') return handleMcp(req, this)
            return json({ error: 'Tidak ditemukan' }, 404)
        } catch (e) {
            return json({ error: e instanceof Error ? e.message : String(e) }, 400)
        }
    }
}

function withCors(res: Response) {
    const out = new Response(res.body, res)
    Object.entries(CORS).forEach(([k, v]) => out.headers.set(k, v))
    return out
}

function store(env: Env) {
    return env.POSTNOW.get(env.POSTNOW.idFromName('main'))
}

export default {
    async fetch(req: Request, env: Env): Promise<Response> {
        if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
        const url = new URL(req.url)
        if (url.pathname === '/') {
            return withCors(json({ name: 'Post Now API', mcp: `${url.origin}/mcp`, docs: 'https://github.com/alwahibiwafi07-ship-it/post-now' }))
        }
        if (url.pathname.startsWith('/internal')) return withCors(json({ error: 'Tidak ditemukan' }, 404))
        if (!env.API_KEY) return withCors(json({ error: 'API_KEY belum diset di server' }, 500))
        //kunci bisa lewat header atau ?key= (untuk konektor yang tidak bisa pasang header)
        const key = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') || url.searchParams.get('key')
        if (key !== env.API_KEY) return withCors(json({ error: 'API key salah atau tidak ada' }, 401))
        return withCors(await store(env).fetch(req))
    },

    async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
        ctx.waitUntil(store(env).fetch('https://post-now.internal/internal/tick', { method: 'POST' }))
    },
}
