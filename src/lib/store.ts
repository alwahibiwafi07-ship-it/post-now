import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Account, Activity, Conversation, Message, Post, PostTarget, Profile, Settings } from './types'
import { createSeed } from './seed'
import { uid } from './utils'
import { clearMedia, deleteMedia } from './media'

export interface AppData {
    profiles: Profile[]
    accounts: Account[]
    posts: Post[]
    conversations: Conversation[]
    activity: Activity[]
}

interface State extends AppData {
    activeProfileId: string
    settings: Settings
    setActiveProfile: (id: string) => void
    addProfile: (name: string, color: string) => Profile
    updateProfile: (id: string, patch: Partial<Profile>) => void
    deleteProfile: (id: string) => void
    addAccount: (a: Omit<Account, 'id' | 'createdAt'>) => Account
    updateAccount: (id: string, patch: Partial<Account>) => void
    deleteAccount: (id: string) => void
    savePost: (post: Post) => void
    updatePost: (id: string, patch: Partial<Post>) => void
    updateTarget: (postId: string, accountId: string, patch: Partial<PostTarget>) => void
    deletePost: (id: string) => void
    upsertConversations: (list: Conversation[]) => void
    addMessage: (convId: string, msg: Omit<Message, 'id' | 'at'>) => void
    markRead: (convId: string) => void
    log: (level: Activity['level'], message: string) => void
    updateSettings: (patch: Partial<Settings>) => void
    importData: (data: AppData) => void
    resetDemo: () => void
    clearAll: () => void
}

const defaultSettings: Settings = { theme: 'system', demoFailRate: 0.08, autoPublish: true }
const now = () => new Date().toISOString()

export const useStore = create<State>()(
    persist(
        (set, get) => ({
            ...createSeed(),
            activeProfileId: 'all',
            settings: defaultSettings,

            setActiveProfile: (id) => set({ activeProfileId: id }),

            addProfile: (name, color) => {
                const profile = { id: uid('p_'), name, color, createdAt: now() }
                set((s) => ({ profiles: [...s.profiles, profile] }))
                return profile
            },
            updateProfile: (id, patch) => set((s) => ({ profiles: s.profiles.map((p) => (p.id === id ? { ...p, ...patch } : p)) })),
            deleteProfile: (id) => {
                const s = get()
                const accIds = new Set(s.accounts.filter((a) => a.profileId === id).map((a) => a.id))
                s.posts.filter((p) => p.profileId === id).forEach((p) => get().deletePost(p.id))
                set((s) => ({
                    profiles: s.profiles.filter((p) => p.id !== id),
                    accounts: s.accounts.filter((a) => a.profileId !== id),
                    conversations: s.conversations.filter((c) => !accIds.has(c.accountId)),
                    activeProfileId: s.activeProfileId === id ? 'all' : s.activeProfileId,
                }))
            },

            addAccount: (a) => {
                const account = { ...a, id: uid('a_'), createdAt: now() }
                set((s) => ({ accounts: [...s.accounts, account] }))
                return account
            },
            updateAccount: (id, patch) => set((s) => ({ accounts: s.accounts.map((a) => (a.id === id ? { ...a, ...patch } : a)) })),
            deleteAccount: (id) => set((s) => ({
                accounts: s.accounts.filter((a) => a.id !== id),
                conversations: s.conversations.filter((c) => c.accountId !== id),
                //target yang belum terbit ikut dihapus
                posts: s.posts.map((p) => ({ ...p, targets: p.targets.filter((t) => t.accountId !== id || t.status === 'published') })),
            })),

            savePost: (post) => set((s) => {
                const exists = s.posts.some((p) => p.id === post.id)
                const next = { ...post, updatedAt: now() }
                return { posts: exists ? s.posts.map((p) => (p.id === post.id ? next : p)) : [next, ...s.posts] }
            }),
            updatePost: (id, patch) => set((s) => ({ posts: s.posts.map((p) => (p.id === id ? { ...p, ...patch, updatedAt: now() } : p)) })),
            updateTarget: (postId, accountId, patch) => set((s) => ({
                posts: s.posts.map((p) => p.id !== postId ? p : {
                    ...p,
                    targets: p.targets.map((t) => (t.accountId === accountId ? { ...t, ...patch } : t)),
                }),
            })),
            deletePost: (id) => {
                const s = get()
                const post = s.posts.find((p) => p.id === id)
                if (!post) return
                //hapus file media kalau tidak dipakai post lain
                const others = new Set(s.posts.filter((p) => p.id !== id).flatMap((p) => p.media.map((m) => m.id)))
                post.media.filter((m) => !others.has(m.id)).forEach((m) => deleteMedia(m.id).catch(() => {}))
                set((s) => ({ posts: s.posts.filter((p) => p.id !== id) }))
            },

            upsertConversations: (list) => set((s) => {
                const map = new Map(s.conversations.map((c) => [c.id, c]))
                list.forEach((c) => map.set(c.id, map.has(c.id) ? { ...c, messages: map.get(c.id)!.messages.length >= c.messages.length ? map.get(c.id)!.messages : c.messages } : c))
                return { conversations: [...map.values()] }
            }),
            addMessage: (convId, msg) => set((s) => ({
                conversations: s.conversations.map((c) => c.id !== convId ? c : {
                    ...c,
                    messages: [...c.messages, { ...msg, id: uid('msg_'), at: now() }],
                    updatedAt: now(),
                    unread: msg.from === 'them',
                }),
            })),
            markRead: (convId) => set((s) => ({ conversations: s.conversations.map((c) => (c.id === convId ? { ...c, unread: false } : c)) })),

            log: (level, message) => set((s) => ({ activity: [{ id: uid('ev_'), at: now(), level, message }, ...s.activity].slice(0, 100) })),
            updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),

            importData: (data) => set({ ...data, activeProfileId: 'all' }),
            resetDemo: () => {
                clearMedia().catch(() => {})
                set({ ...createSeed(), activeProfileId: 'all' })
            },
            clearAll: () => {
                clearMedia().catch(() => {})
                const profile = { id: uid('p_'), name: 'Personal', color: '#f2552c', createdAt: now() }
                set({ profiles: [profile], accounts: [], posts: [], conversations: [], activity: [], activeProfileId: 'all' })
            },
        }),
        {
            name: 'post-now',
            version: 1,
            partialize: (s) => ({
                profiles: s.profiles,
                accounts: s.accounts,
                posts: s.posts,
                conversations: s.conversations,
                activity: s.activity,
                activeProfileId: s.activeProfileId,
                settings: s.settings,
            }),
        },
    ),
)

//data milik profil yang sedang dipilih
export function useScoped() {
    const activeProfileId = useStore((s) => s.activeProfileId)
    const accounts = useStore((s) => s.accounts)
    const posts = useStore((s) => s.posts)
    const conversations = useStore((s) => s.conversations)
    const all = activeProfileId === 'all'
    const scopedAccounts = all ? accounts : accounts.filter((a) => a.profileId === activeProfileId)
    const ids = new Set(scopedAccounts.map((a) => a.id))
    return {
        activeProfileId,
        accounts: scopedAccounts,
        posts: all ? posts : posts.filter((p) => p.profileId === activeProfileId),
        conversations: all ? conversations : conversations.filter((c) => ids.has(c.accountId)),
    }
}
