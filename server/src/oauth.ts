import type { Platform } from '../../src/lib/types'

//token disimpan di durable object, tidak pernah dikirim ke browser atau ai
export interface TokenSet {
    accessToken: string
    refreshToken?: string
    expiresAt?: number
    extra?: Record<string, string>
}

export interface Connected {
    externalId: string
    name: string
    handle: string
    followers: number
    token: TokenSet
}

export interface OAuthEnv {
    GOOGLE_CLIENT_ID?: string
    GOOGLE_CLIENT_SECRET?: string
    TIKTOK_CLIENT_KEY?: string
    TIKTOK_CLIENT_SECRET?: string
    INSTAGRAM_APP_ID?: string
    INSTAGRAM_APP_SECRET?: string
    FACEBOOK_APP_ID?: string
    FACEBOOK_APP_SECRET?: string
}

export interface Provider {
    platform: Platform
    name: string
    secrets: [keyof OAuthEnv, keyof OAuthEnv]
    console: string
    authUrl: (env: OAuthEnv, redirectUri: string, state: string) => string
    exchange: (env: OAuthEnv, code: string, redirectUri: string) => Promise<Connected[]>
    profile: (token: TokenSet) => Promise<Omit<Connected, 'token' | 'externalId'>>
    refresh?: (env: OAuthEnv, token: TokenSet) => Promise<TokenSet | null>
}

export const GRAPH = 'https://graph.facebook.com/v23.0'
export const IG_GRAPH = 'https://graph.instagram.com/v23.0'

//baca json dan ubah pesan error tiap platform jadi teks yang jelas
export async function readJson(res: Response, label: string) {
    const text = await res.text()
    let d: any = {}
    try {
        d = text ? JSON.parse(text) : {}
    } catch {
        d = { message: text.slice(0, 300) }
    }
    const tiktokErr = d.error && typeof d.error === 'object' && d.error.code && d.error.code !== 'ok'
    if (!res.ok || tiktokErr) {
        const e = d.error
        const msg = (typeof e === 'object' ? e.message || e.code : e) || d.error_description || d.error_message || d.message || res.statusText
        const err = new Error(`${label}: ${msg}`) as Error & { code?: string }
        err.code = typeof e === 'object' ? e.code : undefined
        throw err
    }
    return d
}

const form = (data: Record<string, string>) => new URLSearchParams(data)
const expires = (sec?: number) => (sec ? Date.now() + sec * 1000 : undefined)

const youtube: Provider = {
    platform: 'youtube',
    name: 'YouTube',
    secrets: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
    console: 'https://console.cloud.google.com/apis/credentials',
    authUrl: (env, redirectUri, state) => 'https://accounts.google.com/o/oauth2/v2/auth?' + form({
        client_id: env.GOOGLE_CLIENT_ID!,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
        access_type: 'offline',
        prompt: 'consent',
        state,
    }),
    async exchange(env, code, redirectUri) {
        const d = await readJson(await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            body: form({ code, client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, redirect_uri: redirectUri, grant_type: 'authorization_code' }),
        }), 'Google')
        const token = { accessToken: d.access_token, refreshToken: d.refresh_token, expiresAt: expires(d.expires_in) }
        const p = await youtube.profile(token)
        return [{ ...p, externalId: p.handle, token }]
    },
    async profile(token) {
        const d = await readJson(await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true', {
            headers: { Authorization: `Bearer ${token.accessToken}` },
        }), 'YouTube')
        const ch = d.items?.[0]
        if (!ch) throw new Error('Akun Google ini belum punya channel YouTube')
        return { name: ch.snippet.title, handle: ch.snippet.customUrl || ch.id, followers: Number(ch.statistics?.subscriberCount ?? 0) }
    },
    async refresh(env, token) {
        if (!token.refreshToken) return null
        const d = await readJson(await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            body: form({ client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, refresh_token: token.refreshToken, grant_type: 'refresh_token' }),
        }), 'Google')
        return { ...token, accessToken: d.access_token, expiresAt: expires(d.expires_in) }
    },
}

const tiktokUser = async (token: TokenSet) => {
    const d = await readJson(await fetch('https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,username,follower_count', {
        headers: { Authorization: `Bearer ${token.accessToken}` },
    }), 'TikTok')
    return d.data.user
}

const tiktok: Provider = {
    platform: 'tiktok',
    name: 'TikTok',
    secrets: ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'],
    console: 'https://developers.tiktok.com/apps',
    authUrl: (env, redirectUri, state) => 'https://www.tiktok.com/v2/auth/authorize/?' + form({
        client_key: env.TIKTOK_CLIENT_KEY!,
        scope: 'user.info.basic,user.info.profile,user.info.stats,video.publish',
        response_type: 'code',
        redirect_uri: redirectUri,
        state,
    }),
    async exchange(env, code, redirectUri) {
        const d = await readJson(await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: form({ client_key: env.TIKTOK_CLIENT_KEY!, client_secret: env.TIKTOK_CLIENT_SECRET!, code, grant_type: 'authorization_code', redirect_uri: redirectUri }),
        }), 'TikTok')
        const token = { accessToken: d.access_token, refreshToken: d.refresh_token, expiresAt: expires(d.expires_in) }
        const u = await tiktokUser(token)
        return [{ externalId: u.open_id, name: u.display_name, handle: '@' + (u.username || u.display_name), followers: u.follower_count ?? 0, token }]
    },
    async profile(token) {
        const u = await tiktokUser(token)
        return { name: u.display_name, handle: '@' + (u.username || u.display_name), followers: u.follower_count ?? 0 }
    },
    async refresh(env, token) {
        if (!token.refreshToken) return null
        const d = await readJson(await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: form({ client_key: env.TIKTOK_CLIENT_KEY!, client_secret: env.TIKTOK_CLIENT_SECRET!, grant_type: 'refresh_token', refresh_token: token.refreshToken }),
        }), 'TikTok')
        return { ...token, accessToken: d.access_token, refreshToken: d.refresh_token ?? token.refreshToken, expiresAt: expires(d.expires_in) }
    },
}

const igProfile = async (token: TokenSet) => {
    const d = await readJson(await fetch(`${IG_GRAPH}/me?fields=user_id,username,name,followers_count&access_token=${token.accessToken}`), 'Instagram')
    return { id: String(d.user_id ?? d.id), name: d.name || d.username, handle: '@' + d.username, followers: d.followers_count ?? 0 }
}

const instagram: Provider = {
    platform: 'instagram',
    name: 'Instagram',
    secrets: ['INSTAGRAM_APP_ID', 'INSTAGRAM_APP_SECRET'],
    console: 'https://developers.facebook.com/apps',
    authUrl: (env, redirectUri, state) => 'https://www.instagram.com/oauth/authorize?' + form({
        client_id: env.INSTAGRAM_APP_ID!,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'instagram_business_basic,instagram_business_content_publish',
        state,
    }),
    async exchange(env, code, redirectUri) {
        const short = await readJson(await fetch('https://api.instagram.com/oauth/access_token', {
            method: 'POST',
            body: form({ client_id: env.INSTAGRAM_APP_ID!, client_secret: env.INSTAGRAM_APP_SECRET!, grant_type: 'authorization_code', redirect_uri: redirectUri, code }),
        }), 'Instagram')
        const s = short.data?.[0] ?? short
        //tukar ke token 60 hari
        const long = await readJson(await fetch(`https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=${env.INSTAGRAM_APP_SECRET}&access_token=${s.access_token}`), 'Instagram')
        const token: TokenSet = { accessToken: long.access_token, expiresAt: expires(long.expires_in) }
        const p = await igProfile(token)
        token.extra = { userId: p.id }
        return [{ externalId: p.id, name: p.name, handle: p.handle, followers: p.followers, token }]
    },
    async profile(token) {
        const p = await igProfile(token)
        return { name: p.name, handle: p.handle, followers: p.followers }
    },
    async refresh(_env, token) {
        //token instagram diperpanjang kalau sisa umurnya kurang dari 7 hari
        if (token.expiresAt && token.expiresAt - Date.now() > 7 * 86400000) return null
        const d = await readJson(await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${token.accessToken}`), 'Instagram')
        return { ...token, accessToken: d.access_token, expiresAt: expires(d.expires_in) }
    },
}

const facebook: Provider = {
    platform: 'facebook',
    name: 'Facebook',
    secrets: ['FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET'],
    console: 'https://developers.facebook.com/apps',
    authUrl: (env, redirectUri, state) => 'https://www.facebook.com/v23.0/dialog/oauth?' + form({
        client_id: env.FACEBOOK_APP_ID!,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'pages_show_list,pages_manage_posts,pages_read_engagement',
        state,
    }),
    async exchange(env, code, redirectUri) {
        const user = await readJson(await fetch(`${GRAPH}/oauth/access_token?` + form({ client_id: env.FACEBOOK_APP_ID!, client_secret: env.FACEBOOK_APP_SECRET!, redirect_uri: redirectUri, code })), 'Facebook')
        const long = await readJson(await fetch(`${GRAPH}/oauth/access_token?` + form({ grant_type: 'fb_exchange_token', client_id: env.FACEBOOK_APP_ID!, client_secret: env.FACEBOOK_APP_SECRET!, fb_exchange_token: user.access_token })), 'Facebook')
        //satu login bisa berisi beberapa page, tiap page jadi akun sendiri
        const pages = await readJson(await fetch(`${GRAPH}/me/accounts?fields=id,name,username,access_token,followers_count,fan_count&limit=100&access_token=${long.access_token}`), 'Facebook')
        if (!pages.data?.length) throw new Error('Tidak ada Facebook Page yang bisa dikelola. Pilih minimal satu Page saat login.')
        return pages.data.map((pg: any) => ({
            externalId: pg.id,
            name: pg.name,
            handle: pg.username || pg.id,
            followers: pg.followers_count ?? pg.fan_count ?? 0,
            token: { accessToken: pg.access_token, extra: { pageId: pg.id } },
        }))
    },
    async profile(token) {
        const d = await readJson(await fetch(`${GRAPH}/${token.extra?.pageId}?fields=name,username,followers_count,fan_count&access_token=${token.accessToken}`), 'Facebook')
        return { name: d.name, handle: d.username || d.id, followers: d.followers_count ?? d.fan_count ?? 0 }
    },
}

export const PROVIDERS: Partial<Record<Platform, Provider>> = { youtube, tiktok, instagram, facebook }

export function isConfigured(env: OAuthEnv, p: Provider) {
    return Boolean(env[p.secrets[0]] && env[p.secrets[1]])
}
