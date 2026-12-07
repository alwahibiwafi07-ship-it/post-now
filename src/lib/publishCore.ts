import { publishLive, type MediaFile, type PublishResult } from './adapters'
import type { AppData, Op } from './ops'
import { PLATFORMS } from './platforms'
import type { Account, MediaRef, Post, PostStatus } from './types'
import { errorText, sleep, uid } from './utils'

export interface OAuthJob {
    account: Account
    post: Post
    text: string
    media: MediaRef[]
    files: MediaFile[]
}

//dipakai browser (mode lokal) dan server (mode server)
export interface PublishEnv {
    getData: () => AppData
    dispatch: (op: Op) => void
    loadMedia: (m: MediaRef) => Promise<Blob | undefined>
    failRate: number
    //hanya ada di server, karena token oauth disimpan di sana
    publishOAuth?: (job: OAuthJob) => Promise<PublishResult>
}

const DEMO_ERRORS = [
    'Rate limit tercapai (simulasi). Coba ulang nanti.',
    'Token akses kedaluwarsa (simulasi). Hubungkan ulang akun.',
    'Server platform sedang sibuk (simulasi).',
]

async function publishDemo(acc: Account, failRate: number) {
    await sleep(600 + Math.random() * 1200)
    if (Math.random() < failRate) throw new Error(DEMO_ERRORS[Math.floor(Math.random() * DEMO_ERRORS.length)])
    const id = uid()
    return { url: `https://demo.postnow.app/${acc.platform}/${id}`, externalId: id }
}

const log = (env: PublishEnv, level: 'info' | 'success' | 'error', message: string) =>
    env.dispatch({ type: 'log', activity: { id: uid('ev_'), at: new Date().toISOString(), level, message } })

const running = new Set<string>()

export async function publishCore(env: PublishEnv, postId: string): Promise<PostStatus | undefined> {
    if (running.has(postId)) return
    running.add(postId)
    try {
        const post = env.getData().posts.find((p) => p.id === postId)
        if (!post) return
        env.dispatch({ type: 'post.update', id: postId, patch: { status: 'publishing', updatedAt: new Date().toISOString() } })

        const files: MediaFile[] = []
        for (const m of post.media) {
            const blob = await env.loadMedia(m)
            if (!blob) throw new Error(`File ${m.name} tidak ditemukan`)
            files.push({ blob, name: m.name, kind: m.kind })
        }

        const pending = post.targets.filter((t) => t.status !== 'published')
        await Promise.all(pending.map(async (t) => {
            const acc = env.getData().accounts.find((a) => a.id === t.accountId)
            const label = acc ? `${PLATFORMS[acc.platform].name} (${acc.handle})` : 'akun terhapus'
            try {
                if (!acc) throw new Error('Akun tidak ditemukan')
                const text = t.contentOverride ?? post.content
                let res: PublishResult
                if (acc.mode === 'demo') res = await publishDemo(acc, env.failRate)
                else if (acc.oauth) {
                    if (!env.publishOAuth) throw new Error('Akun ini hanya bisa memposting lewat server Post Now (mode server)')
                    res = await env.publishOAuth({ account: acc, post, text, media: post.media, files })
                } else res = await publishLive(acc, text, files)
                env.dispatch({
                    type: 'post.target', postId, accountId: t.accountId,
                    patch: { status: 'published', url: res.url, externalId: res.externalId, publishedAt: new Date().toISOString(), error: undefined },
                })
            } catch (e) {
                env.dispatch({ type: 'post.target', postId, accountId: t.accountId, patch: { status: 'failed', error: errorText(e) } })
                log(env, 'error', `Gagal posting ke ${label}: ${errorText(e)}`)
            }
        }))

        const fresh = env.getData().posts.find((p) => p.id === postId)
        if (!fresh) return
        const ok = fresh.targets.filter((t) => t.status === 'published').length
        const status: PostStatus = ok === fresh.targets.length ? 'published' : ok === 0 ? 'failed' : 'partial'
        env.dispatch({ type: 'post.update', id: postId, patch: { status, publishedAt: ok ? new Date().toISOString() : fresh.publishedAt, updatedAt: new Date().toISOString() } })
        if (status === 'published') log(env, 'success', `Post terbit di ${ok} akun`)
        else if (status === 'partial') log(env, 'info', `Post terbit di ${ok} dari ${fresh.targets.length} akun`)
        return status
    } catch (e) {
        //kalau media hilang, semua target dianggap gagal
        const post = env.getData().posts.find((p) => p.id === postId)
        post?.targets.filter((t) => t.status !== 'published').forEach((t) => env.dispatch({ type: 'post.target', postId, accountId: t.accountId, patch: { status: 'failed', error: errorText(e) } }))
        env.dispatch({ type: 'post.update', id: postId, patch: { status: 'failed' } })
        log(env, 'error', `Post gagal diproses: ${errorText(e)}`)
        return 'failed'
    } finally {
        running.delete(postId)
    }
}

//post terjadwal yang sudah lewat waktunya
export function duePosts(data: AppData, now = Date.now()) {
    return data.posts.filter((p) => p.status === 'scheduled' && p.scheduledAt && new Date(p.scheduledAt).getTime() <= now)
}
