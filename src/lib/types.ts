export type Platform =
    | 'bluesky'
    | 'mastodon'
    | 'telegram'
    | 'discord'
    | 'x'
    | 'instagram'
    | 'tiktok'
    | 'youtube'
    | 'facebook'
    | 'linkedin'
    | 'threads'
    | 'pinterest'

//live = posting beneran lewat api, demo = simulasi
export type AccountMode = 'live' | 'demo'

export type Privacy = 'public' | 'unlisted' | 'private'

export interface Profile {
    id: string
    name: string
    color: string
    createdAt: string
}

export interface Account {
    id: string
    profileId: string
    platform: Platform
    mode: AccountMode
    name: string
    handle: string
    credentials: Record<string, string>
    //akun oauth: token disimpan di server, bukan di credentials
    oauth?: boolean
    //privasi bawaan untuk upload video (youtube, tiktok)
    privacy?: Privacy
    status: 'ok' | 'error'
    lastError?: string
    lastCheckedAt?: string
    followers: number
    createdAt: string
}

export interface MediaRef {
    id: string
    name: string
    type: string
    size: number
    kind: 'image' | 'video'
}

export interface Metrics {
    views: number
    likes: number
    comments: number
    shares: number
}

export type TargetStatus = 'pending' | 'published' | 'failed'

export interface PostTarget {
    accountId: string
    status: TargetStatus
    contentOverride?: string
    error?: string
    url?: string
    externalId?: string
    publishedAt?: string
    metrics?: Metrics
}

export type PostStatus = 'draft' | 'scheduled' | 'publishing' | 'published' | 'partial' | 'failed'

export interface Post {
    id: string
    profileId: string
    content: string
    //judul video untuk youtube, kalau kosong pakai baris pertama konten
    title?: string
    //diberi label konten ai di youtube dan tiktok
    aiGenerated?: boolean
    //menimpa privasi bawaan akun untuk post ini
    privacy?: Privacy
    media: MediaRef[]
    targets: PostTarget[]
    status: PostStatus
    scheduledAt?: string
    publishedAt?: string
    createdAt: string
    updatedAt: string
}

export interface Message {
    id: string
    from: 'me' | 'them'
    text: string
    at: string
}

export interface Conversation {
    id: string
    accountId: string
    kind: 'dm' | 'comment' | 'mention'
    participant: string
    participantHandle: string
    subject?: string
    messages: Message[]
    unread: boolean
    updatedAt: string
    //data tambahan untuk balas di bluesky
    meta?: Record<string, string>
}

export interface Activity {
    id: string
    at: string
    level: 'info' | 'success' | 'error'
    message: string
}

export interface Settings {
    theme: 'light' | 'dark' | 'system'
    demoFailRate: number
    autoPublish: boolean
}
