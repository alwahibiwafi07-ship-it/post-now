import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Account, Activity, Conversation, Message, Post, PostTarget, Profile, Settings } from './types'
import { applyOp, pickData, type AppData, type Op } from './ops'
import { createSeed } from './seed'
import { uid } from './utils'
import { clearMedia, deleteMedia } from './media'

export type { AppData } from './ops'

export interface ServerConfig {
    url: string
    key: string
}

interface State extends AppData {
    activeProfileId: string
    settings: Settings
    server: ServerConfig | null
    serverVersion: number
    syncStatus: 'off' | 'ok' | 'syncing' | 'error'
    syncError?: string
    dispatch: (op: Op) => void
    replaceData: (data: AppData, version: number) => void
    setServer: (server: ServerConfig | null) => void
    setSync: (status: State['syncStatus'], error?: string) => void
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

//sync.ts memasang listener ini untuk mengirim operasi ke server
export const opBus: { listener: ((op: Op) => void) | null } = { listener: null }

const defaultSettings: Settings = { theme: 'system', demoFailRate: 0.08, autoPublish: true }
const now = () => new Date().toISOString()

export const useStore = create<State>()(
    persist(
        (set, get) => {
            const dispatch = (op: Op) => {
                set((s) => applyOp(pickData(s), op))
                if (get().server) opBus.listener?.(op)
            }
            return {
                ...createSeed(),
                activeProfileId: 'all',
                settings: defaultSettings,
                server: null,
                serverVersion: 0,
                syncStatus: 'off',

                dispatch,
                replaceData: (data, version) => set({ ...pickData(data), serverVersion: version }),
                setServer: (server) => set({ server, serverVersion: 0, syncStatus: server ? 'syncing' : 'off', syncError: undefined }),
                setSync: (syncStatus, syncError) => set({ syncStatus, syncError }),

                setActiveProfile: (id) => set({ activeProfileId: id }),

                addProfile: (name, color) => {
                    const profile = { id: uid('p_'), name, color, createdAt: now() }
                    dispatch({ type: 'profile.add', profile })
                    return profile
                },
                updateProfile: (id, patch) => dispatch({ type: 'profile.update', id, patch }),
                deleteProfile: (id) => {
                    get().posts.filter((p) => p.profileId === id).forEach((p) => get().deletePost(p.id))
                    dispatch({ type: 'profile.delete', id })
                    if (get().activeProfileId === id) set({ activeProfileId: 'all' })
                },

                addAccount: (a) => {
                    const account = { ...a, id: uid('a_'), createdAt: now() }
                    dispatch({ type: 'account.add', account })
                    return account
                },
                updateAccount: (id, patch) => dispatch({ type: 'account.update', id, patch }),
                deleteAccount: (id) => dispatch({ type: 'account.delete', id }),

                savePost: (post) => dispatch({ type: 'post.save', post: { ...post, updatedAt: now() } }),
                updatePost: (id, patch) => dispatch({ type: 'post.update', id, patch: { ...patch, updatedAt: now() } }),
                updateTarget: (postId, accountId, patch) => dispatch({ type: 'post.target', postId, accountId, patch }),
                deletePost: (id) => {
                    const s = get()
                    const post = s.posts.find((p) => p.id === id)
                    if (!post) return
                    //hapus file media kalau tidak dipakai post lain
                    const others = new Set(s.posts.filter((p) => p.id !== id).flatMap((p) => p.media.map((m) => m.id)))
                    post.media.filter((m) => !others.has(m.id)).forEach((m) => deleteMedia(m.id).catch(() => {}))
                    dispatch({ type: 'post.delete', id })
                },

                upsertConversations: (list) => dispatch({ type: 'conv.upsert', list }),
                addMessage: (convId, msg) => dispatch({ type: 'conv.message', convId, message: { ...msg, id: uid('msg_'), at: now() } }),
                markRead: (convId) => dispatch({ type: 'conv.read', id: convId }),

                log: (level, message) => dispatch({ type: 'log', activity: { id: uid('ev_'), at: now(), level, message } }),
                updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),

                importData: (data) => {
                    dispatch({ type: 'import', data })
                    set({ activeProfileId: 'all' })
                },
                resetDemo: () => {
                    clearMedia().catch(() => {})
                    get().importData(createSeed())
                },
                clearAll: () => {
                    clearMedia().catch(() => {})
                    const profile = { id: uid('p_'), name: 'Personal', color: '#f2552c', createdAt: now() }
                    get().importData({ profiles: [profile], accounts: [], posts: [], conversations: [], activity: [] })
                },
            }
        },
        {
            name: 'post-now',
            version: 1,
            partialize: (s) => ({
                ...pickData(s),
                activeProfileId: s.activeProfileId,
                settings: s.settings,
                server: s.server,
                serverVersion: s.serverVersion,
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
