import type { MediaFile, PublishResult } from '../../src/lib/adapters'
import type { OAuthJob } from '../../src/lib/publishCore'
import type { MediaRef } from '../../src/lib/types'
import { sleep } from '../../src/lib/utils'
import { GRAPH, IG_GRAPH, readJson, type TokenSet } from './oauth'

export interface SocialJob extends OAuthJob {
    token: TokenSet
    //link publik sementara untuk media, dipakai instagram yang mengambil file sendiri
    publicUrl: (m: MediaRef) => Promise<string>
}

const firstLine = (text: string) => text.split('\n').find((l) => l.trim())?.trim() ?? ''

//judul youtube maksimal 100 karakter dan tidak boleh ada < >
function youtubeTitle(job: SocialJob) {
    const raw = (job.post.title || firstLine(job.text) || job.files[0]?.name.replace(/\.[^.]+$/, '') || 'Video').replace(/[<>]/g, '')
    return [...raw].slice(0, 100).join('')
}

async function youtube(job: SocialJob): Promise<PublishResult> {
    const video = job.files.find((f) => f.kind === 'video')
    if (!video) throw new Error('YouTube butuh video')
    const meta = {
        snippet: { title: youtubeTitle(job), description: job.text.replace(/[<>]/g, ''), categoryId: '22' },
        status: {
            privacyStatus: job.post.privacy ?? job.account.privacy ?? 'public',
            selfDeclaredMadeForKids: false,
            containsSyntheticMedia: job.post.aiGenerated ?? false,
        },
    }
    //upload resumable: minta alamat upload dulu, lalu kirim file
    const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${job.token.accessToken}`,
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Upload-Content-Length': String(video.blob.size),
            'X-Upload-Content-Type': video.blob.type || 'video/mp4',
        },
        body: JSON.stringify(meta),
    })
    if (!init.ok) await readJson(init, 'YouTube')
    const location = init.headers.get('Location')
    if (!location) throw new Error('YouTube tidak memberi alamat upload')
    const d = await readJson(await fetch(location, { method: 'PUT', headers: { 'Content-Type': video.blob.type || 'video/mp4' }, body: video.blob }), 'YouTube')
    return { url: `https://www.youtube.com/watch?v=${d.id}`, externalId: d.id }
}

const TIKTOK_PRIVACY = { public: 'PUBLIC_TO_EVERYONE', unlisted: 'FOLLOWER_OF_CREATOR', private: 'SELF_ONLY' } as const

async function tiktok(job: SocialJob): Promise<PublishResult> {
    const video = job.files.find((f) => f.kind === 'video')
    if (!video) throw new Error('TikTok butuh video')
    const headers = { Authorization: `Bearer ${job.token.accessToken}`, 'Content-Type': 'application/json; charset=UTF-8' }
    const api = 'https://open.tiktokapis.com/v2/post/publish'
    const creator = (await readJson(await fetch(`${api}/creator_info/query/`, { method: 'POST', headers }), 'TikTok')).data
    const options: string[] = creator.privacy_level_options ?? []
    const wanted = TIKTOK_PRIVACY[job.post.privacy ?? job.account.privacy ?? 'public']
    //aplikasi yang belum diaudit hanya boleh SELF_ONLY
    const privacy = options.includes(wanted) ? wanted : options.includes('SELF_ONLY') ? 'SELF_ONLY' : options[0]
    const size = video.blob.size
    const init = (await readJson(await fetch(`${api}/video/init/`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
            post_info: {
                title: [...job.text].slice(0, 2200).join(''),
                privacy_level: privacy,
                disable_comment: Boolean(creator.comment_disabled),
                disable_duet: Boolean(creator.duet_disabled),
                disable_stitch: Boolean(creator.stitch_disabled),
                is_aigc: job.post.aiGenerated ?? false,
            },
            //file di bawah 64 MB boleh dikirim dalam satu potongan
            source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: size, total_chunk_count: 1 },
        }),
    }), 'TikTok')).data
    const put = await fetch(init.upload_url, {
        method: 'PUT',
        headers: { 'Content-Type': video.blob.type || 'video/mp4', 'Content-Range': `bytes 0-${size - 1}/${size}` },
        body: video.blob,
    })
    if (!put.ok) throw new Error(`TikTok: upload gagal (${put.status})`)
    //tunggu tiktok selesai memproses, maksimal sekitar 2 menit
    for (let i = 0; i < 24; i++) {
        await sleep(5000)
        const st = (await readJson(await fetch(`${api}/status/fetch/`, { method: 'POST', headers, body: JSON.stringify({ publish_id: init.publish_id }) }), 'TikTok')).data
        if (st.status === 'FAILED') throw new Error(`TikTok: ${st.fail_reason || 'gagal diproses'}`)
        if (st.status === 'PUBLISH_COMPLETE') {
            const id = st.publicaly_available_post_id?.[0]
            const user = job.account.handle.replace(/^@/, '')
            return { url: id ? `https://www.tiktok.com/@${user}/video/${id}` : `https://www.tiktok.com/@${user}`, externalId: String(id ?? init.publish_id) }
        }
    }
    //masih diproses tiktok, tapi upload sudah diterima
    return { url: `https://www.tiktok.com/@${job.account.handle.replace(/^@/, '')}`, externalId: init.publish_id }
}

async function igContainer(job: SocialJob, params: Record<string, string>) {
    const userId = job.token.extra?.userId
    const body = new URLSearchParams({ ...params, access_token: job.token.accessToken })
    return (await readJson(await fetch(`${IG_GRAPH}/${userId}/media`, { method: 'POST', body }), 'Instagram')).id as string
}

//instagram memproses media di belakang, harus ditunggu sampai FINISHED
async function igWait(job: SocialJob, id: string) {
    for (let i = 0; i < 40; i++) {
        const d = await readJson(await fetch(`${IG_GRAPH}/${id}?fields=status_code,status&access_token=${job.token.accessToken}`), 'Instagram')
        if (d.status_code === 'FINISHED') return
        if (d.status_code === 'ERROR' || d.status_code === 'EXPIRED') throw new Error(`Instagram: media gagal diproses (${d.status || d.status_code})`)
        await sleep(i < 5 ? 2000 : 5000)
    }
    throw new Error('Instagram: media terlalu lama diproses')
}

async function instagram(job: SocialJob): Promise<PublishResult> {
    if (!job.media.length) throw new Error('Instagram butuh gambar atau video')
    const item = async (m: MediaRef, carousel: boolean) => {
        const url = await job.publicUrl(m)
        const params: Record<string, string> = m.kind === 'video'
            ? { media_type: carousel ? 'VIDEO' : 'REELS', video_url: url }
            : { image_url: url }
        if (carousel) params.is_carousel_item = 'true'
        else params.caption = job.text
        const id = await igContainer(job, params)
        await igWait(job, id)
        return id
    }
    let creation: string
    if (job.media.length === 1) creation = await item(job.media[0], false)
    else {
        const children: string[] = []
        for (const m of job.media) children.push(await item(m, true))
        creation = await igContainer(job, { media_type: 'CAROUSEL', children: children.join(','), caption: job.text })
        await igWait(job, creation)
    }
    const userId = job.token.extra?.userId
    const pub = await readJson(await fetch(`${IG_GRAPH}/${userId}/media_publish`, {
        method: 'POST',
        body: new URLSearchParams({ creation_id: creation, access_token: job.token.accessToken }),
    }), 'Instagram')
    const info = await readJson(await fetch(`${IG_GRAPH}/${pub.id}?fields=permalink&access_token=${job.token.accessToken}`), 'Instagram').catch(() => ({}))
    return { url: info.permalink, externalId: pub.id }
}

async function facebook(job: SocialJob): Promise<PublishResult> {
    const pageId = job.token.extra?.pageId
    const token = job.token.accessToken
    const file: MediaFile | undefined = job.files[0]
    if (!file) {
        const d = await readJson(await fetch(`${GRAPH}/${pageId}/feed`, { method: 'POST', body: new URLSearchParams({ message: job.text, access_token: token }) }), 'Facebook')
        return { url: `https://www.facebook.com/${d.id}`, externalId: d.id }
    }
    const form = new FormData()
    form.append('access_token', token)
    form.append('source', file.blob, file.name)
    if (file.kind === 'video') {
        form.append('description', job.text)
        if (job.post.title) form.append('title', job.post.title)
        const d = await readJson(await fetch(`https://graph-video.facebook.com/v23.0/${pageId}/videos`, { method: 'POST', body: form }), 'Facebook')
        return { url: `https://www.facebook.com/${pageId}/videos/${d.id}`, externalId: d.id }
    }
    form.append('caption', job.text)
    const d = await readJson(await fetch(`${GRAPH}/${pageId}/photos`, { method: 'POST', body: form }), 'Facebook')
    return { url: `https://www.facebook.com/${d.post_id ?? d.id}`, externalId: d.post_id ?? d.id }
}

export function publishSocial(job: SocialJob): Promise<PublishResult> {
    switch (job.account.platform) {
        case 'youtube': return youtube(job)
        case 'tiktok': return tiktok(job)
        case 'instagram': return instagram(job)
        case 'facebook': return facebook(job)
        default: throw new Error(`${job.account.platform} belum didukung lewat oauth`)
    }
}
