import type { Account, Conversation, Metrics } from './types'
import { uid } from './utils'

//semua api di bawah bisa dipanggil langsung dari browser (cors terbuka)

export interface MediaFile {
    blob: Blob
    name: string
    kind: 'image' | 'video'
}

export interface PublishResult {
    url?: string
    externalId?: string
}

export interface AccountInfo {
    name: string
    handle: string
    followers: number
}

async function json(res: Response) {
    const text = await res.text()
    let data: any = {}
    try {
        data = text ? JSON.parse(text) : {}
    } catch {
        data = { message: text }
    }
    if (!res.ok) {
        const msg = data.message || data.error_description || data.description || data.error || res.statusText
        throw new Error(`${res.status}: ${msg}`)
    }
    return data
}

// ---------- bluesky ----------
function bskyService(acc: Account) {
    return (acc.credentials.service || 'https://bsky.social').replace(/\/$/, '')
}

async function bskySession(acc: Account) {
    const res = await fetch(`${bskyService(acc)}/xrpc/com.atproto.server.createSession`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: acc.credentials.identifier, password: acc.credentials.password }),
    })
    return json(res) as Promise<{ accessJwt: string; did: string; handle: string }>
}

//link dan hashtag harus ditandai pakai posisi byte
function bskyFacets(text: string) {
    const enc = new TextEncoder()
    const facets: any[] = []
    const byteAt = (i: number) => enc.encode(text.slice(0, i)).length
    for (const m of text.matchAll(/https?:\/\/[^\s]+/g)) {
        const start = byteAt(m.index!)
        facets.push({ index: { byteStart: start, byteEnd: start + enc.encode(m[0]).length }, features: [{ $type: 'app.bsky.richtext.facet#link', uri: m[0] }] })
    }
    for (const m of text.matchAll(/(^|\s)#([\p{L}\p{N}_]+)/gu)) {
        const i = m.index! + m[1].length
        const start = byteAt(i)
        facets.push({ index: { byteStart: start, byteEnd: start + enc.encode('#' + m[2]).length }, features: [{ $type: 'app.bsky.richtext.facet#tag', tag: m[2] }] })
    }
    return facets
}

async function bskyCreatePost(acc: Account, session: { accessJwt: string; did: string }, record: any) {
    const res = await fetch(`${bskyService(acc)}/xrpc/com.atproto.repo.createRecord`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.accessJwt}` },
        body: JSON.stringify({ repo: session.did, collection: 'app.bsky.feed.post', record }),
    })
    return json(res) as Promise<{ uri: string; cid: string }>
}

const bluesky = {
    async verify(acc: Account): Promise<AccountInfo> {
        const s = await bskySession(acc)
        const res = await fetch(`${bskyService(acc)}/xrpc/app.bsky.actor.getProfile?actor=${s.did}`, { headers: { Authorization: `Bearer ${s.accessJwt}` } })
        const p = await json(res)
        return { name: p.displayName || p.handle, handle: '@' + p.handle, followers: p.followersCount ?? 0 }
    },
    async publish(acc: Account, text: string, media: MediaFile[]): Promise<PublishResult> {
        const s = await bskySession(acc)
        const record: any = { $type: 'app.bsky.feed.post', text, createdAt: new Date().toISOString(), langs: ['id'] }
        const facets = bskyFacets(text)
        if (facets.length) record.facets = facets
        const images = media.filter((m) => m.kind === 'image')
        if (images.length) {
            const uploaded = []
            for (const img of images) {
                const res = await fetch(`${bskyService(acc)}/xrpc/com.atproto.repo.uploadBlob`, {
                    method: 'POST',
                    headers: { 'Content-Type': img.blob.type, Authorization: `Bearer ${s.accessJwt}` },
                    body: img.blob,
                })
                const data = await json(res)
                uploaded.push({ alt: '', image: data.blob })
            }
            record.embed = { $type: 'app.bsky.embed.images', images: uploaded }
        }
        const out = await bskyCreatePost(acc, s, record)
        const rkey = out.uri.split('/').pop()
        return { url: `https://bsky.app/profile/${s.handle}/post/${rkey}`, externalId: out.uri }
    },
    //metrik bisa diambil dari api publik tanpa login
    async metrics(uris: string[]): Promise<Record<string, Metrics>> {
        const out: Record<string, Metrics> = {}
        for (let i = 0; i < uris.length; i += 25) {
            const q = uris.slice(i, i + 25).map((u) => 'uris=' + encodeURIComponent(u)).join('&')
            const data = await json(await fetch(`https://public.api.bsky.app/xrpc/app.bsky.feed.getPosts?${q}`))
            for (const p of data.posts) {
                out[p.uri] = { views: 0, likes: p.likeCount ?? 0, comments: p.replyCount ?? 0, shares: (p.repostCount ?? 0) + (p.quoteCount ?? 0) }
            }
        }
        return out
    },
    async inbox(acc: Account): Promise<Conversation[]> {
        const s = await bskySession(acc)
        const data = await json(await fetch(`${bskyService(acc)}/xrpc/app.bsky.notification.listNotifications?limit=40`, { headers: { Authorization: `Bearer ${s.accessJwt}` } }))
        return data.notifications
            .filter((n: any) => n.reason === 'reply' || n.reason === 'mention' || n.reason === 'quote')
            .map((n: any): Conversation => {
                const root = n.record?.reply?.root ?? { uri: n.uri, cid: n.cid }
                return {
                    id: 'bsky_' + n.cid,
                    accountId: acc.id,
                    kind: n.reason === 'reply' ? 'comment' : 'mention',
                    participant: n.author.displayName || n.author.handle,
                    participantHandle: '@' + n.author.handle,
                    messages: [{ id: uid('msg_'), from: 'them', text: n.record?.text ?? '', at: n.indexedAt }],
                    unread: !n.isRead,
                    updatedAt: n.indexedAt,
                    meta: { uri: n.uri, cid: n.cid, rootUri: root.uri, rootCid: root.cid },
                }
            })
    },
    async reply(acc: Account, conv: Conversation, text: string) {
        if (!conv.meta) throw new Error('Data balasan tidak lengkap')
        const s = await bskySession(acc)
        await bskyCreatePost(acc, s, {
            $type: 'app.bsky.feed.post',
            text,
            createdAt: new Date().toISOString(),
            reply: { root: { uri: conv.meta.rootUri, cid: conv.meta.rootCid }, parent: { uri: conv.meta.uri, cid: conv.meta.cid } },
        })
    },
}

// ---------- mastodon ----------
function mastoBase(acc: Account) {
    return (acc.credentials.instance || 'https://mastodon.social').replace(/\/$/, '')
}

const mastodon = {
    async verify(acc: Account): Promise<AccountInfo> {
        const res = await fetch(`${mastoBase(acc)}/api/v1/accounts/verify_credentials`, { headers: { Authorization: `Bearer ${acc.credentials.token}` } })
        const p = await json(res)
        return { name: p.display_name || p.username, handle: '@' + p.acct, followers: p.followers_count ?? 0 }
    },
    async publish(acc: Account, text: string, media: MediaFile[]): Promise<PublishResult> {
        const auth = { Authorization: `Bearer ${acc.credentials.token}` }
        const mediaIds: string[] = []
        for (const m of media) {
            const form = new FormData()
            form.append('file', m.blob, m.name)
            const data = await json(await fetch(`${mastoBase(acc)}/api/v2/media`, { method: 'POST', headers: auth, body: form }))
            mediaIds.push(data.id)
        }
        //video kadang masih diproses, tunggu sebentar
        if (media.some((m) => m.kind === 'video')) await new Promise((r) => setTimeout(r, 4000))
        const res = await fetch(`${mastoBase(acc)}/api/v1/statuses`, {
            method: 'POST',
            headers: { ...auth, 'Content-Type': 'application/json', 'Idempotency-Key': uid() },
            body: JSON.stringify({ status: text, media_ids: mediaIds }),
        })
        const data = await json(res)
        return { url: data.url, externalId: data.id }
    },
    async metrics(acc: Account, id: string): Promise<Metrics> {
        const d = await json(await fetch(`${mastoBase(acc)}/api/v1/statuses/${id}`, { headers: { Authorization: `Bearer ${acc.credentials.token}` } }))
        return { views: 0, likes: d.favourites_count ?? 0, comments: d.replies_count ?? 0, shares: d.reblogs_count ?? 0 }
    },
}

// ---------- telegram ----------
function tg(acc: Account, method: string) {
    return `https://api.telegram.org/bot${acc.credentials.token}/${method}`
}

const telegram = {
    async verify(acc: Account): Promise<AccountInfo> {
        const chatId = encodeURIComponent(acc.credentials.chatId)
        const chat = (await json(await fetch(tg(acc, `getChat?chat_id=${chatId}`)))).result
        const count = (await json(await fetch(tg(acc, `getChatMemberCount?chat_id=${chatId}`)))).result
        return { name: chat.title || chat.first_name || 'Telegram', handle: chat.username ? '@' + chat.username : String(chat.id), followers: count ?? 0 }
    },
    async publish(acc: Account, text: string, media: MediaFile[]): Promise<PublishResult> {
        const chatId = acc.credentials.chatId
        let msg: any
        if (media.length === 0) {
            msg = (await json(await fetch(tg(acc, 'sendMessage'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: chatId, text }),
            }))).result
        } else if (media.length === 1) {
            const m = media[0]
            const field = m.kind === 'video' ? 'video' : 'photo'
            const form = new FormData()
            form.append('chat_id', chatId)
            form.append(field, m.blob, m.name)
            if (text) form.append('caption', text)
            msg = (await json(await fetch(tg(acc, m.kind === 'video' ? 'sendVideo' : 'sendPhoto'), { method: 'POST', body: form }))).result
        } else {
            const form = new FormData()
            form.append('chat_id', chatId)
            const group = media.map((m, i) => {
                form.append('file' + i, m.blob, m.name)
                return { type: m.kind === 'video' ? 'video' : 'photo', media: 'attach://file' + i, ...(i === 0 && text ? { caption: text } : {}) }
            })
            form.append('media', JSON.stringify(group))
            msg = (await json(await fetch(tg(acc, 'sendMediaGroup'), { method: 'POST', body: form }))).result[0]
        }
        const username = msg.chat?.username
        return { url: username ? `https://t.me/${username}/${msg.message_id}` : undefined, externalId: String(msg.message_id) }
    },
}

// ---------- discord ----------
const discord = {
    async verify(acc: Account): Promise<AccountInfo> {
        const d = await json(await fetch(acc.credentials.webhookUrl))
        return { name: d.name || 'Discord webhook', handle: '#' + d.channel_id, followers: 0 }
    },
    async publish(acc: Account, text: string, media: MediaFile[]): Promise<PublishResult> {
        const form = new FormData()
        form.append('payload_json', JSON.stringify({ content: text }))
        media.forEach((m, i) => form.append(`files[${i}]`, m.blob, m.name))
        const url = acc.credentials.webhookUrl.split('?')[0] + '?wait=true'
        const msg = await json(await fetch(url, { method: 'POST', body: form }))
        const info = await json(await fetch(acc.credentials.webhookUrl))
        return {
            url: info.guild_id ? `https://discord.com/channels/${info.guild_id}/${msg.channel_id}/${msg.id}` : undefined,
            externalId: msg.id,
        }
    },
}

export const adapters = { bluesky, mastodon, telegram, discord }

export async function verifyLive(acc: Account): Promise<AccountInfo> {
    switch (acc.platform) {
        case 'bluesky': return bluesky.verify(acc)
        case 'mastodon': return mastodon.verify(acc)
        case 'telegram': return telegram.verify(acc)
        case 'discord': return discord.verify(acc)
        default: throw new Error('Platform ini hanya tersedia dalam mode demo')
    }
}

export async function publishLive(acc: Account, text: string, media: MediaFile[]): Promise<PublishResult> {
    switch (acc.platform) {
        case 'bluesky': return bluesky.publish(acc, text, media)
        case 'mastodon': return mastodon.publish(acc, text, media)
        case 'telegram': return telegram.publish(acc, text, media)
        case 'discord': return discord.publish(acc, text, media)
        default: throw new Error('Platform ini hanya tersedia dalam mode demo')
    }
}
