import type { Account, Activity, Conversation, Message, Post, PostTarget, Profile } from './types'

//semua perubahan data lewat sini, dipakai bersama oleh browser dan server
export interface AppData {
    profiles: Profile[]
    accounts: Account[]
    posts: Post[]
    conversations: Conversation[]
    activity: Activity[]
}

export type Op =
    | { type: 'profile.add'; profile: Profile }
    | { type: 'profile.update'; id: string; patch: Partial<Profile> }
    | { type: 'profile.delete'; id: string }
    | { type: 'account.add'; account: Account }
    | { type: 'account.update'; id: string; patch: Partial<Account> }
    | { type: 'account.delete'; id: string }
    | { type: 'post.save'; post: Post }
    | { type: 'post.update'; id: string; patch: Partial<Post> }
    | { type: 'post.target'; postId: string; accountId: string; patch: Partial<PostTarget> }
    | { type: 'post.delete'; id: string }
    | { type: 'conv.upsert'; list: Conversation[] }
    | { type: 'conv.message'; convId: string; message: Message }
    | { type: 'conv.read'; id: string }
    | { type: 'log'; activity: Activity }
    | { type: 'import'; data: AppData }

export const emptyData = (): AppData => ({ profiles: [], accounts: [], posts: [], conversations: [], activity: [] })

export function pickData(d: AppData): AppData {
    return { profiles: d.profiles, accounts: d.accounts, posts: d.posts, conversations: d.conversations, activity: d.activity }
}

export function applyOp(d: AppData, op: Op): AppData {
    switch (op.type) {
        case 'profile.add':
            return { ...d, profiles: [...d.profiles, op.profile] }
        case 'profile.update':
            return { ...d, profiles: d.profiles.map((p) => (p.id === op.id ? { ...p, ...op.patch } : p)) }
        case 'profile.delete': {
            const accIds = new Set(d.accounts.filter((a) => a.profileId === op.id).map((a) => a.id))
            return {
                ...d,
                profiles: d.profiles.filter((p) => p.id !== op.id),
                accounts: d.accounts.filter((a) => a.profileId !== op.id),
                posts: d.posts.filter((p) => p.profileId !== op.id),
                conversations: d.conversations.filter((c) => !accIds.has(c.accountId)),
            }
        }
        case 'account.add':
            return { ...d, accounts: [...d.accounts, op.account] }
        case 'account.update':
            return { ...d, accounts: d.accounts.map((a) => (a.id === op.id ? { ...a, ...op.patch } : a)) }
        case 'account.delete':
            return {
                ...d,
                accounts: d.accounts.filter((a) => a.id !== op.id),
                conversations: d.conversations.filter((c) => c.accountId !== op.id),
                //target yang belum terbit ikut dihapus
                posts: d.posts.map((p) => ({ ...p, targets: p.targets.filter((t) => t.accountId !== op.id || t.status === 'published') })),
            }
        case 'post.save': {
            const exists = d.posts.some((p) => p.id === op.post.id)
            return { ...d, posts: exists ? d.posts.map((p) => (p.id === op.post.id ? op.post : p)) : [op.post, ...d.posts] }
        }
        case 'post.update':
            return { ...d, posts: d.posts.map((p) => (p.id === op.id ? { ...p, ...op.patch } : p)) }
        case 'post.target':
            return {
                ...d,
                posts: d.posts.map((p) => p.id !== op.postId ? p : {
                    ...p,
                    targets: p.targets.map((t) => (t.accountId === op.accountId ? { ...t, ...op.patch } : t)),
                }),
            }
        case 'post.delete':
            return { ...d, posts: d.posts.filter((p) => p.id !== op.id) }
        case 'conv.upsert': {
            const map = new Map(d.conversations.map((c) => [c.id, c]))
            for (const c of op.list) {
                const old = map.get(c.id)
                map.set(c.id, old && old.messages.length >= c.messages.length ? { ...c, messages: old.messages } : c)
            }
            return { ...d, conversations: [...map.values()] }
        }
        case 'conv.message':
            return {
                ...d,
                conversations: d.conversations.map((c) => c.id !== op.convId ? c : {
                    ...c,
                    messages: [...c.messages, op.message],
                    updatedAt: op.message.at,
                    unread: op.message.from === 'them',
                }),
            }
        case 'conv.read':
            return { ...d, conversations: d.conversations.map((c) => (c.id === op.id ? { ...c, unread: false } : c)) }
        case 'log':
            return { ...d, activity: [op.activity, ...d.activity].slice(0, 100) }
        case 'import':
            return pickData(op.data)
    }
}
