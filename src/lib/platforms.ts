import type { AccountMode, MediaRef, Platform } from './types'

export interface CredentialField {
    key: string
    label: string
    placeholder: string
    secret?: boolean
    help?: string
}

export interface PlatformInfo {
    id: Platform
    name: string
    short: string
    color: string
    maxChars: number
    maxCharsWithMedia?: number
    maxImages: number
    maxVideos: number
    maxFileMb: number
    needsMedia?: 'image' | 'video' | 'any'
    allowVideo: boolean
    live: boolean
    //login lewat oauth di server post now
    oauth?: boolean
    liveNote?: string
    fields?: CredentialField[]
    guide?: string
}

export const PLATFORMS: Record<Platform, PlatformInfo> = {
    bluesky: {
        id: 'bluesky', name: 'Bluesky', short: 'Bs', color: '#1185fe',
        maxChars: 300, maxImages: 4, maxVideos: 0, maxFileMb: 0.95, allowVideo: false, live: true,
        fields: [
            { key: 'identifier', label: 'Handle', placeholder: 'namakamu.bsky.social' },
            { key: 'password', label: 'App password', placeholder: 'xxxx-xxxx-xxxx-xxxx', secret: true, help: 'Buat di Bluesky: Settings > Privacy and security > App passwords.' },
            { key: 'service', label: 'Server (opsional)', placeholder: 'https://bsky.social' },
        ],
        guide: 'Pakai app password, bukan password utama akun.',
    },
    mastodon: {
        id: 'mastodon', name: 'Mastodon', short: 'Ma', color: '#6364ff',
        maxChars: 500, maxImages: 4, maxVideos: 1, maxFileMb: 40, allowVideo: true, live: true,
        fields: [
            { key: 'instance', label: 'Alamat server', placeholder: 'https://mastodon.social' },
            { key: 'token', label: 'Access token', placeholder: 'token dari Preferences > Development', secret: true, help: 'Buat aplikasi di Preferences > Development dengan izin read dan write.' },
        ],
    },
    telegram: {
        id: 'telegram', name: 'Telegram', short: 'Tg', color: '#229ed9',
        maxChars: 4096, maxCharsWithMedia: 1024, maxImages: 10, maxVideos: 10, maxFileMb: 50, allowVideo: true, live: true,
        fields: [
            { key: 'token', label: 'Bot token', placeholder: '123456:ABC-DEF...', secret: true, help: 'Buat bot lewat @BotFather, lalu jadikan bot admin di channel kamu.' },
            { key: 'chatId', label: 'Chat / channel', placeholder: '@namachannel atau -100123...' },
        ],
    },
    discord: {
        id: 'discord', name: 'Discord', short: 'Dc', color: '#5865f2',
        maxChars: 2000, maxImages: 10, maxVideos: 10, maxFileMb: 10, allowVideo: true, live: true,
        fields: [
            { key: 'webhookUrl', label: 'Webhook URL', placeholder: 'https://discord.com/api/webhooks/...', secret: true, help: 'Server Settings > Integrations > Webhooks > New Webhook > Copy URL.' },
        ],
    },
    x: {
        id: 'x', name: 'X', short: 'X', color: '#111111',
        maxChars: 280, maxImages: 4, maxVideos: 1, maxFileMb: 512, allowVideo: true, live: false,
        liveNote: 'API X berbayar dan butuh server OAuth.',
    },
    //batas file 40 MB karena video diproses di server cloudflare gratis
    instagram: {
        id: 'instagram', name: 'Instagram', short: 'IG', color: '#e1306c',
        maxChars: 2200, maxImages: 10, maxVideos: 1, maxFileMb: 40, needsMedia: 'any', allowVideo: true, live: true, oauth: true,
        liveNote: 'Login lewat server. Akun harus Instagram Business atau Creator.',
    },
    tiktok: {
        id: 'tiktok', name: 'TikTok', short: 'TT', color: '#25f4ee',
        maxChars: 2200, maxImages: 0, maxVideos: 1, maxFileMb: 40, needsMedia: 'video', allowVideo: true, live: true, oauth: true,
        liveNote: 'Login lewat server. Sebelum aplikasi TikTok kamu diaudit, video hanya bisa diposting privat.',
    },
    youtube: {
        id: 'youtube', name: 'YouTube', short: 'YT', color: '#ff0033',
        maxChars: 5000, maxImages: 0, maxVideos: 1, maxFileMb: 40, needsMedia: 'video', allowVideo: true, live: true, oauth: true,
        liveNote: 'Login lewat server. Sebelum proyek Google kamu diaudit, video terupload sebagai privat.',
    },
    facebook: {
        id: 'facebook', name: 'Facebook', short: 'Fb', color: '#1877f2',
        maxChars: 63206, maxImages: 10, maxVideos: 1, maxFileMb: 40, allowVideo: true, live: true, oauth: true,
        liveNote: 'Login lewat server, posting ke Facebook Page yang kamu kelola.',
    },
    linkedin: {
        id: 'linkedin', name: 'LinkedIn', short: 'in', color: '#0a66c2',
        maxChars: 3000, maxImages: 9, maxVideos: 1, maxFileMb: 200, allowVideo: true, live: false,
        liveNote: 'Butuh akses partner LinkedIn.',
    },
    threads: {
        id: 'threads', name: 'Threads', short: 'Th', color: '#444444',
        maxChars: 500, maxImages: 10, maxVideos: 1, maxFileMb: 100, allowVideo: true, live: false,
        liveNote: 'Butuh aplikasi Meta yang lolos review.',
    },
    pinterest: {
        id: 'pinterest', name: 'Pinterest', short: 'Pi', color: '#e60023',
        maxChars: 500, maxImages: 1, maxVideos: 1, maxFileMb: 20, needsMedia: 'any', allowVideo: true, live: false,
        liveNote: 'Butuh akses API standar dari Pinterest.',
    },
}

export const PLATFORM_LIST = Object.values(PLATFORMS)

export function charLimit(platform: Platform, hasMedia: boolean) {
    const p = PLATFORMS[platform]
    return hasMedia && p.maxCharsWithMedia ? p.maxCharsWithMedia : p.maxChars
}

//panjang teks versi platform, emoji dihitung satu
export function textLength(text: string) {
    return [...text].length
}

//cek konten cocok atau tidak untuk satu platform
export function validateFor(platform: Platform, mode: AccountMode, text: string, media: MediaRef[]) {
    const p = PLATFORMS[platform]
    const errors: string[] = []
    const images = media.filter((m) => m.kind === 'image')
    const videos = media.filter((m) => m.kind === 'video')
    const limit = charLimit(platform, media.length > 0)

    if (!text.trim() && media.length === 0) errors.push('Konten masih kosong')
    if (textLength(text) > limit) errors.push(`Teks ${textLength(text)}/${limit} karakter, terlalu panjang`)
    if (p.needsMedia === 'video' && videos.length === 0) errors.push('Wajib ada video')
    if (p.needsMedia === 'any' && media.length === 0) errors.push('Wajib ada gambar atau video')
    if (images.length > p.maxImages) errors.push(`Maksimal ${p.maxImages} gambar`)
    if (videos.length > 0 && !p.allowVideo) errors.push('Video belum didukung')
    if (videos.length > p.maxVideos && p.allowVideo) errors.push(`Maksimal ${p.maxVideos} video`)
    if (platform === 'instagram' && images.some((m) => m.type && m.type !== 'image/jpeg')) errors.push('Instagram hanya menerima gambar JPEG')
    if (platform === 'facebook' && media.length > 1) errors.push('Facebook: maksimal 1 gambar atau 1 video per post')
    if (platform !== 'telegram' && platform !== 'discord' && images.length > 0 && videos.length > 0) {
        errors.push('Tidak bisa campur gambar dan video')
    }
    //batas ukuran file hanya dicek untuk akun live
    if (mode === 'live') {
        const big = media.find((m) => m.size > p.maxFileMb * 1024 * 1024)
        if (big) errors.push(`${big.name} lebih dari ${p.maxFileMb >= 1 ? p.maxFileMb + ' MB' : Math.round(p.maxFileMb * 1000) + ' KB'}`)
    }
    return errors
}
