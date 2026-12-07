import { useEffect } from 'react'
import { adapters, publishLive, verifyLive, type MediaFile } from './adapters'
import { getMedia } from './media'
import { PLATFORMS } from './platforms'
import { useStore } from './store'
import type { Account, PostStatus } from './types'
import { errorText, sleep, uid } from './utils'

const DEMO_ERRORS = [
    'Rate limit tercapai (simulasi). Coba ulang nanti.',
    'Token akses kedaluwarsa (simulasi). Hubungkan ulang akun.',
    'Server platform sedang sibuk (simulasi).',
]

//mode demo: pura-pura posting dengan jeda dan kadang gagal
async function publishDemo(acc: Account) {
    await sleep(600 + Math.random() * 1200)
    if (Math.random() < useStore.getState().settings.demoFailRate) {
        throw new Error(DEMO_ERRORS[Math.floor(Math.random() * DEMO_ERRORS.length)])
    }
    const id = uid()
    return { url: `https://demo.postnow.app/${acc.platform}/${id}`, externalId: id }
}

const running = new Set<string>()

export async function publishPost(postId: string) {
    if (running.has(postId)) return
    running.add(postId)
    const store = useStore.getState()
    try {
        const post = store.posts.find((p) => p.id === postId)
        if (!post) return
        store.updatePost(postId, { status: 'publishing' })

        //ambil file media dari indexeddb
        const files: MediaFile[] = []
        for (const m of post.media) {
            const blob = await getMedia(m.id)
            if (blob) files.push({ blob, name: m.name, kind: m.kind })
        }

        const pending = post.targets.filter((t) => t.status !== 'published')
        await Promise.all(pending.map(async (t) => {
            const acc = useStore.getState().accounts.find((a) => a.id === t.accountId)
            const label = acc ? `${PLATFORMS[acc.platform].name} (${acc.handle})` : 'akun terhapus'
            try {
                if (!acc) throw new Error('Akun tidak ditemukan')
                const text = t.contentOverride ?? post.content
                const res = acc.mode === 'demo' ? await publishDemo(acc) : await publishLive(acc, text, files)
                useStore.getState().updateTarget(postId, t.accountId, {
                    status: 'published', url: res.url, externalId: res.externalId, publishedAt: new Date().toISOString(), error: undefined,
                })
            } catch (e) {
                useStore.getState().updateTarget(postId, t.accountId, { status: 'failed', error: errorText(e) })
                useStore.getState().log('error', `Gagal posting ke ${label}: ${errorText(e)}`)
            }
        }))

        const fresh = useStore.getState().posts.find((p) => p.id === postId)!
        const ok = fresh.targets.filter((t) => t.status === 'published').length
        const status: PostStatus = ok === fresh.targets.length ? 'published' : ok === 0 ? 'failed' : 'partial'
        useStore.getState().updatePost(postId, { status, publishedAt: ok ? new Date().toISOString() : fresh.publishedAt })
        if (status === 'published') useStore.getState().log('success', `Post terbit di ${ok} akun`)
        else if (status === 'partial') useStore.getState().log('info', `Post terbit di ${ok} dari ${fresh.targets.length} akun`)
        return status
    } finally {
        running.delete(postId)
    }
}

export async function retryAllFailed() {
    const failed = useStore.getState().posts.filter((p) => p.status === 'failed' || p.status === 'partial')
    for (const p of failed) await publishPost(p.id)
    return failed.length
}

//cek token akun masih berlaku
export async function checkAccount(accountId: string) {
    const store = useStore.getState()
    const acc = store.accounts.find((a) => a.id === accountId)
    if (!acc) return
    try {
        if (acc.mode === 'demo') {
            await sleep(500)
            store.updateAccount(acc.id, { status: 'ok', lastError: undefined, lastCheckedAt: new Date().toISOString() })
            return true
        }
        const info = await verifyLive(acc)
        store.updateAccount(acc.id, { ...info, status: 'ok', lastError: undefined, lastCheckedAt: new Date().toISOString() })
        return true
    } catch (e) {
        store.updateAccount(acc.id, { status: 'error', lastError: errorText(e), lastCheckedAt: new Date().toISOString() })
        return false
    }
}

//ambil like/reply/repost terbaru untuk post live
export async function refreshLiveMetrics() {
    const { posts, accounts, updateTarget } = useStore.getState()
    const accById = new Map(accounts.map((a) => [a.id, a]))
    const bsky: { postId: string; accountId: string; uri: string }[] = []
    let count = 0
    for (const p of posts) {
        for (const t of p.targets) {
            const acc = accById.get(t.accountId)
            if (!acc || acc.mode !== 'live' || t.status !== 'published' || !t.externalId) continue
            if (acc.platform === 'bluesky') bsky.push({ postId: p.id, accountId: t.accountId, uri: t.externalId })
            if (acc.platform === 'mastodon') {
                try {
                    updateTarget(p.id, t.accountId, { metrics: await adapters.mastodon.metrics(acc, t.externalId) })
                    count++
                } catch {
                    //post mungkin sudah dihapus
                }
            }
        }
    }
    if (bsky.length) {
        const res = await adapters.bluesky.metrics(bsky.map((b) => b.uri))
        bsky.forEach((b) => {
            if (res[b.uri]) {
                updateTarget(b.postId, b.accountId, { metrics: res[b.uri] })
                count++
            }
        })
    }
    return count
}

export async function syncBlueskyInbox() {
    const { accounts, upsertConversations } = useStore.getState()
    const list = accounts.filter((a) => a.platform === 'bluesky' && a.mode === 'live')
    let total = 0
    for (const acc of list) {
        const convs = await adapters.bluesky.inbox(acc)
        upsertConversations(convs)
        total += convs.length
    }
    return { accounts: list.length, total }
}

//penjadwal: cek tiap 15 detik apakah ada post yang sudah waktunya
export function useScheduler() {
    useEffect(() => {
        //post yang tertahan karena tab ditutup saat proses posting, dijadwalkan ulang
        const s = useStore.getState()
        s.posts.filter((p) => p.status === 'publishing').forEach((p) => s.updatePost(p.id, { status: 'scheduled', scheduledAt: p.scheduledAt ?? new Date().toISOString() }))
        const tick = () => {
            const { posts, settings } = useStore.getState()
            if (!settings.autoPublish) return
            const now = Date.now()
            posts
                .filter((p) => p.status === 'scheduled' && p.scheduledAt && new Date(p.scheduledAt).getTime() <= now)
                .forEach((p) => publishPost(p.id))
        }
        tick()
        const timer = setInterval(tick, 15000)
        document.addEventListener('visibilitychange', tick)
        return () => {
            clearInterval(timer)
            document.removeEventListener('visibilitychange', tick)
        }
    }, [])
}
