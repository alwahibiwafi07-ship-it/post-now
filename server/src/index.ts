import { DurableObject } from 'cloudflare:workers'
import { applyOp, emptyData, type AppData, type Op } from '../../src/lib/ops'
import { duePosts, publishCore, type PublishEnv } from '../../src/lib/publishCore'
import type { Account, MediaRef, Platform, PostStatus } from '../../src/lib/types'
import { errorText, sleep, uid } from '../../src/lib/utils'
import { handleMcp } from './mcp'
import { isConfigured, PROVIDERS, type Connected, type OAuthEnv, type TokenSet } from './oauth'
import { publishSocial } from './social'

export interface Env extends OAuthEnv {
    POSTNOW: DurableObjectNamespace<PostNowStore>
    API_KEY: string
}

interface OAuthState {
    platform: Platform
    profileId: string
    returnTo?: string
    at: number
}

const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-File-Name, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
    'Access-Control-Expose-Headers': 'Mcp-Session-Id',
    'Access-Control-Max-Age': '86400',
}

export const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })

//halaman kecil setelah login oauth yang dimulai dari ai (tanpa web)
const page = (title: string, text: string) => new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>
<body style="font-family:system-ui;display:grid;place-items:center;min-height:90vh;margin:0;background:#f8fafc;color:#0f172a">
<div style="max-width:420px;padding:24px;text-align:center"><h1 style="font-size:20px">${title}</h1><p style="color:#475569">${text}</p></div></body>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
)

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

const MAX_MEDIA = 40 * 1024 * 1024
const CHUNK = 1024 * 1024
const INTERNAL = 'post-now.internal'

//tebak jenis file dari nama kalau server asal tidak memberi content-type yang jelas
function mediaType(url: string, header: string | null) {
    const type = (header ?? '').split(';')[0].trim()
    if (type.startsWith('image/') || type.startsWith('video/')) return type
    const ext = url.split('?')[0].split('.').pop()?.toLowerCase() ?? ''
    const map: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' }
    return map[ext] ?? type
}

async function sign(key: string, data: string) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(data))
    return [...new Uint8Array(sig).slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

//satu durable object menyimpan semua data, jadi tidak ada data yang bentrok
export class PostNowStore extends DurableObject<Env> {
    data: AppData = emptyData()
    version = 0
    //alamat publik worker, dipakai untuk redirect oauth dan link media
    origin = ''

    constructor(ctx: DurableObjectState, env: Env) {
        super(ctx, env)
        ctx.blockConcurrencyWhile(async () => {
            this.data = (await ctx.storage.get<AppData>('data')) ?? emptyData()
            this.version = (await ctx.storage.get<number>('version')) ?? 0
            this.origin = (await ctx.storage.get<string>('origin')) ?? ''
            ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS media_info (id TEXT PRIMARY KEY, name TEXT, type TEXT, size INTEGER, kind TEXT)')
            ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS media_chunk (id TEXT, idx INTEGER, bytes BLOB, PRIMARY KEY (id, idx))')
        })
    }

    dispatch(op: Op) {
        const before = this.data.accounts.map((a) => a.id)
        this.data = applyOp(this.data, op)
        this.version++
        this.ctx.storage.put({ data: this.data, version: this.version })
        //token akun yang dihapus ikut dibuang
        const left = new Set(this.data.accounts.map((a) => a.id))
        const gone = before.filter((id) => !left.has(id)).map((id) => `token:${id}`)
        if (gone.length) this.ctx.storage.delete(gone)
    }

    publishEnv(): PublishEnv {
        return {
            getData: () => this.data,
            dispatch: (op) => this.dispatch(op),
            loadMedia: async (m) => this.loadMedia(m.id),
            failRate: 0.05,
            publishOAuth: async (job) => {
                const token = await this.token(job.account)
                return publishSocial({ ...job, token, publicUrl: (m) => this.publicUrl(m.id) })
            },
        }
    }

    publish(postId: string): Promise<PostStatus | undefined> {
        return publishCore(this.publishEnv(), postId)
    }

    //upload video bisa lama, jadi ai cukup menunggu sebentar lalu cek lagi dengan get_post
    async publishWait(postId: string, ms = 40000) {
        const run = this.publish(postId)
        return Promise.race([run.then(() => true), sleep(ms).then(() => false)])
    }

    saveMedia(bytes: ArrayBuffer, name: string, type: string): MediaRef {
        if (bytes.byteLength > MAX_MEDIA) throw new Error('File maksimal 40 MB')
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
        const size = Number(res.headers.get('content-length') ?? 0)
        if (size > MAX_MEDIA) throw new Error(`File di ${url} lebih dari 40 MB`)
        const name = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'media')
        return this.saveMedia(await res.arrayBuffer(), name, mediaType(url, res.headers.get('content-type')))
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

    //link media berlaku 2 jam dan ditandatangani, jadi tidak bisa ditebak orang lain
    async publicUrl(id: string) {
        if (!this.origin) throw new Error('Alamat server belum diketahui, buka server sekali lewat web atau AI')
        const exp = Date.now() + 2 * 3600000
        return `${this.origin}/public/media/${id}/${exp}/${await sign(this.env.API_KEY, `${id}.${exp}`)}`
    }

    // ---------- oauth ----------
    redirectUri(platform: string) {
        return `${this.origin}/oauth/${platform}/callback`
    }

    providers() {
        return Object.values(PROVIDERS).map((p) => ({
            platform: p.platform,
            name: p.name,
            configured: isConfigured(this.env, p),
            secrets: p.secrets,
            console: p.console,
            redirect_uri: this.redirectUri(p.platform),
        }))
    }

    //server baru masih kosong, buat satu profil supaya akun bisa langsung dihubungkan
    ensureProfile() {
        if (!this.data.profiles.length) {
            this.dispatch({ type: 'profile.add', profile: { id: uid('p_'), name: 'Utama', color: '#f97316', createdAt: new Date().toISOString() } })
        }
        return this.data.profiles[0].id
    }

    async startOAuth(platform: string, profileId?: string, returnTo?: string) {
        const p = PROVIDERS[platform as Platform]
        if (!p) throw new Error(`${platform} tidak memakai login oauth`)
        if (!isConfigured(this.env, p)) throw new Error(`${p.name} belum disiapkan di server. Isi secret ${p.secrets.join(' dan ')} (lihat README).`)
        const pid = profileId || this.ensureProfile()
        if (!this.data.profiles.some((x) => x.id === pid)) throw new Error('Profil tidak ditemukan')
        if (returnTo && !/^https?:\/\//.test(returnTo)) throw new Error('Alamat kembali tidak valid')
        const state = crypto.randomUUID()
        await this.ctx.storage.put(`oauth:${state}`, { platform: p.platform, profileId: pid, returnTo, at: Date.now() } satisfies OAuthState)
        return p.authUrl(this.env, this.redirectUri(p.platform), state)
    }

    async finishOAuth(platform: string, url: URL): Promise<Response> {
        const state = url.searchParams.get('state') ?? ''
        const saved = await this.ctx.storage.get<OAuthState>(`oauth:${state}`)
        if (!saved || saved.platform !== platform || Date.now() - saved.at > 15 * 60000) {
            return page('Link login kedaluwarsa', 'Ulangi hubungkan akun dari Post Now.')
        }
        await this.ctx.storage.delete(`oauth:${state}`)
        const p = PROVIDERS[saved.platform]!
        const back = (query: string, ok: boolean, text: string) => {
            if (!saved.returnTo) return page(ok ? `${p.name} terhubung` : 'Gagal menghubungkan', escape(text))
            const base = saved.returnTo.includes('#') ? saved.returnTo : saved.returnTo + '#/accounts'
            return Response.redirect(base + (base.split('#')[1].includes('?') ? '&' : '?') + query, 302)
        }
        const error = url.searchParams.get('error_description') || url.searchParams.get('error')
        if (error) return back(`oauth_error=${encodeURIComponent(error)}`, false, error)
        try {
            const list = await p.exchange(this.env, url.searchParams.get('code') ?? '', this.redirectUri(saved.platform))
            const names = list.map((c) => this.saveConnected(saved.platform, saved.profileId, c))
            this.log('success', `${p.name} terhubung: ${names.join(', ')}`)
            return back(`connected=${saved.platform}&count=${list.length}`, true, `${names.join(', ')} sudah tersambung. Tab ini boleh ditutup, lalu kembali ke AI.`)
        } catch (e) {
            this.log('error', `Gagal menghubungkan ${p.name}: ${errorText(e)}`)
            return back(`oauth_error=${encodeURIComponent(errorText(e))}`, false, errorText(e))
        }
    }

    saveConnected(platform: Platform, profileId: string, c: Connected) {
        const now = new Date().toISOString()
        const old = this.data.accounts.find((a) => a.oauth && a.platform === platform && a.profileId === profileId && a.credentials.externalId === c.externalId)
        if (old) {
            this.ctx.storage.put(`token:${old.id}`, c.token)
            this.dispatch({ type: 'account.update', id: old.id, patch: { name: c.name, handle: c.handle, followers: c.followers, status: 'ok', lastError: undefined, lastCheckedAt: now } })
            return c.name
        }
        const acc: Account = {
            id: uid('a_'), profileId, platform, mode: 'live', oauth: true, privacy: 'public',
            name: c.name, handle: c.handle, followers: c.followers, credentials: { externalId: c.externalId },
            status: 'ok', lastCheckedAt: now, createdAt: now,
        }
        this.ctx.storage.put(`token:${acc.id}`, c.token)
        this.dispatch({ type: 'account.add', account: acc })
        return c.name
    }

    //ambil token, perpanjang otomatis kalau hampir habis
    async token(acc: Account): Promise<TokenSet> {
        const p = PROVIDERS[acc.platform]
        let t = await this.ctx.storage.get<TokenSet>(`token:${acc.id}`)
        if (!p || !t) throw new Error('Login akun ini tidak ditemukan di server, hubungkan ulang akunnya')
        const soon = t.expiresAt !== undefined && t.expiresAt - Date.now() < 5 * 60000
        if (p.refresh && (soon || acc.platform === 'instagram')) {
            try {
                const fresh = await p.refresh(this.env, t)
                if (fresh) {
                    t = fresh
                    await this.ctx.storage.put(`token:${acc.id}`, t)
                }
            } catch (e) {
                this.dispatch({ type: 'account.update', id: acc.id, patch: { status: 'error', lastError: `Login kedaluwarsa, hubungkan ulang. ${errorText(e)}` } })
                throw e
            }
        }
        return t
    }

    async checkAccount(id: string) {
        const acc = this.data.accounts.find((a) => a.id === id)
        if (!acc) throw new Error('Akun tidak ditemukan')
        if (!acc.oauth) throw new Error('Akun ini dicek dari browser')
        try {
            const info = await PROVIDERS[acc.platform]!.profile(await this.token(acc))
            this.dispatch({ type: 'account.update', id, patch: { ...info, status: 'ok', lastError: undefined, lastCheckedAt: new Date().toISOString() } })
        } catch (e) {
            this.dispatch({ type: 'account.update', id, patch: { status: 'error', lastError: errorText(e), lastCheckedAt: new Date().toISOString() } })
        }
        return this.data.accounts.find((a) => a.id === id)!
    }

    log(level: 'info' | 'success' | 'error', message: string) {
        this.dispatch({ type: 'log', activity: { id: uid('ev_'), at: new Date().toISOString(), level, message } })
    }

    //dijalankan lewat alarm supaya punya waktu sampai 15 menit
    async tick() {
        const now = Date.now()
        //post yang macet di status publishing lebih dari 15 menit dianggap gagal, tidak diulang otomatis supaya tidak dobel
        for (const p of this.data.posts) {
            if (p.status === 'publishing' && now - new Date(p.updatedAt).getTime() > 15 * 60000) {
                this.dispatch({ type: 'post.update', id: p.id, patch: { status: 'failed', updatedAt: new Date().toISOString() } })
            }
        }
        //sehari sekali perpanjang token supaya tidak kedaluwarsa walau jarang posting
        const last = (await this.ctx.storage.get<number>('lastRefresh')) ?? 0
        if (now - last > 86400000) {
            await this.ctx.storage.put('lastRefresh', now)
            for (const a of this.data.accounts.filter((x) => x.oauth)) await this.token(a).catch(() => undefined)
        }
        const due = duePosts(this.data, now)
        await Promise.all(due.map((p) => this.publish(p.id)))
        return due.length
    }

    async alarm() {
        await this.tick()
    }

    async fetch(req: Request): Promise<Response> {
        const url = new URL(req.url)
        const path = url.pathname
        if (url.hostname !== INTERNAL && url.origin !== this.origin) {
            this.origin = url.origin
            this.ctx.storage.put('origin', this.origin)
        }
        try {
            // ---------- rute publik (tanpa api key) ----------
            const cb = path.match(/^\/oauth\/(\w+)\/callback$/)
            if (cb) return this.finishOAuth(cb[1], url)
            const pm = path.match(/^\/public\/media\/([\w-]+)\/(\d+)\/(\w+)$/)
            if (pm) {
                const [, id, exp, sig] = pm
                if (Number(exp) < Date.now() || sig !== await sign(this.env.API_KEY, `${id}.${exp}`)) return json({ error: 'Link tidak berlaku' }, 403)
                const blob = this.loadMedia(id)
                if (!blob) return json({ error: 'Media tidak ditemukan' }, 404)
                return new Response(blob, { headers: { 'Content-Type': blob.type, 'Content-Length': String(blob.size) } })
            }

            // ---------- rute dengan api key ----------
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
            if (path === '/api/oauth/providers') return json(this.providers())
            const start = path.match(/^\/api\/oauth\/(\w+)\/start$/)
            if (start && req.method === 'POST') {
                const body = await req.json<{ profileId?: string; returnTo?: string }>().catch(() => ({} as { profileId?: string; returnTo?: string }))
                return json({ url: await this.startOAuth(start[1], body.profileId, body.returnTo) })
            }
            const check = path.match(/^\/api\/accounts\/([\w-]+)\/check$/)
            if (check && req.method === 'POST') return json(await this.checkAccount(check[1]))
            if (path === '/internal/tick') {
                //alarm jalan terpisah dari cron, jadi tidak kena batas waktu cron
                await this.ctx.storage.setAlarm(Date.now())
                return json({ scheduled: true })
            }
            if (path === '/mcp') return handleMcp(req, this)
            return json({ error: 'Tidak ditemukan' }, 404)
        } catch (e) {
            return json({ error: errorText(e) }, 400)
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
        //claude.ai mengecek login oauth di sini, kunci kita lewat ?key= jadi jawab tidak ada
        if (url.pathname.startsWith('/internal') || url.pathname.startsWith('/.well-known/')) return withCors(json({ error: 'Tidak ditemukan' }, 404))
        if (!env.API_KEY) return withCors(json({ error: 'API_KEY belum diset di server' }, 500))
        //callback oauth dan link media dipanggil platform lain, keamanannya lewat state dan tanda tangan
        if (url.pathname.startsWith('/oauth/') || url.pathname.startsWith('/public/')) return store(env).fetch(req)
        //kunci bisa lewat header atau ?key= (untuk konektor yang tidak bisa pasang header)
        const key = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') || url.searchParams.get('key')
        if (key !== env.API_KEY) return withCors(json({ error: 'API key salah atau tidak ada' }, 401))
        return withCors(await store(env).fetch(req))
    },

    async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
        ctx.waitUntil(store(env).fetch(`https://${INTERNAL}/internal/tick`, { method: 'POST' }))
    },
}
