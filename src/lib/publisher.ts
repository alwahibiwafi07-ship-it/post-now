import { useEffect } from 'react'
import { adapters, verifyLive } from './adapters'
import { getMedia } from './media'
import { publishCore, duePosts, type PublishEnv } from './publishCore'
import { pickData } from './ops'
import { useStore } from './store'
import { api, pull, waitForSync } from './sync'
import type { Platform, PostStatus } from './types'
import { errorText, sleep } from './utils'

const localEnv: PublishEnv = {
    getData: () => pickData(useStore.getState()),
    dispatch: (op) => useStore.getState().dispatch(op),
    loadMedia: (m) => getMedia(m.id),
    get failRate() {
        return useStore.getState().settings.demoFailRate
    },
}

//mode server: server yang memposting, browser cuma minta
export async function publishPost(postId: string): Promise<PostStatus | undefined> {
    if (useStore.getState().server) {
        try {
            await waitForSync()
            //tampilan langsung berubah, status asli nanti datang dari server
            useStore.setState((s) => ({ posts: s.posts.map((p) => (p.id === postId ? { ...p, status: 'publishing' } : p)) }))
            const res = await api<{ status: PostStatus }>(`/api/posts/${postId}/publish`, { method: 'POST' })
            return res.status
        } finally {
            await pull()
        }
    }
    return publishCore(localEnv, postId)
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
        //akun oauth dicek oleh server karena tokennya ada di sana
        if (acc.oauth) {
            await waitForSync()
            const res = await api<{ status: string }>(`/api/accounts/${acc.id}/check`, { method: 'POST' })
            await pull()
            return res.status === 'ok'
        }
        const info = await verifyLive(acc)
        store.updateAccount(acc.id, { ...info, status: 'ok', lastError: undefined, lastCheckedAt: new Date().toISOString() })
        return true
    } catch (e) {
        store.updateAccount(acc.id, { status: 'error', lastError: errorText(e), lastCheckedAt: new Date().toISOString() })
        return false
    }
}

export interface OAuthProvider {
    platform: Platform
    name: string
    configured: boolean
    secrets: string[]
    console: string
    redirect_uri: string
}

export const oauthProviders = () => api<OAuthProvider[]>('/api/oauth/providers')

//buka halaman login platform, setelah selesai server mengembalikan ke halaman akun
export async function startOAuth(platform: Platform, profileId: string) {
    await waitForSync()
    const returnTo = location.origin + location.pathname + '#/accounts'
    const { url } = await api<{ url: string }>(`/api/oauth/${platform}/start`, { method: 'POST', body: JSON.stringify({ profileId, returnTo }) })
    location.href = url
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

//penjadwal browser, hanya jalan kalau tidak pakai server (server punya cron sendiri)
export function useScheduler() {
    const server = useStore((s) => s.server)
    useEffect(() => {
        if (server) return
        //post yang tertahan karena tab ditutup saat proses posting, dijadwalkan ulang
        const s = useStore.getState()
        s.posts.filter((p) => p.status === 'publishing').forEach((p) => s.updatePost(p.id, { status: 'scheduled', scheduledAt: p.scheduledAt ?? new Date().toISOString() }))
        const tick = () => {
            const st = useStore.getState()
            if (!st.settings.autoPublish || st.server) return
            duePosts(pickData(st)).forEach((p) => publishCore(localEnv, p.id))
        }
        tick()
        const timer = setInterval(tick, 15000)
        document.addEventListener('visibilitychange', tick)
        return () => {
            clearInterval(timer)
            document.removeEventListener('visibilitychange', tick)
        }
    }, [server])
}
