import { create } from 'zustand'
import { uid } from './utils'

interface Toast {
    id: string
    kind: 'success' | 'error' | 'info'
    text: string
}

interface ToastState {
    toasts: Toast[]
    push: (kind: Toast['kind'], text: string) => void
    remove: (id: string) => void
}

export const useToasts = create<ToastState>()((set) => ({
    toasts: [],
    push: (kind, text) => {
        const id = uid('t_')
        set((s) => ({ toasts: [...s.toasts, { id, kind, text }] }))
        setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 4500)
    },
    remove: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}))

export const toast = {
    success: (text: string) => useToasts.getState().push('success', text),
    error: (text: string) => useToasts.getState().push('error', text),
    info: (text: string) => useToasts.getState().push('info', text),
}
