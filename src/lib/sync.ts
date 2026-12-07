import { useEffect } from 'react'
import { opBus, useStore, type ServerConfig } from './store'
import { pickData, type AppData, type Op } from './ops'
import { errorText } from './utils'

//panggil api server post now
export async function api<T = any>(path: string, init: RequestInit = {}, cfg?: ServerConfig): Promise<T> {
    const server = cfg ?? useStore.getState().server
    if (!server) throw new Error('Server belum dihubungkan')
    const res = await fetch(server.url.replace(/\/$/, '') + path, {
        ...init,
        headers: { Authorization: `Bearer ${server.key}`, ...(init.body && typeof init.body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
    })
    const text = await res.text()
    const data = text ? JSON.parse(text) : {}
    if (!res.ok) throw new Error(data.error || `${res.status} ${res.statusText}`)
    return data
}

//operasi dikirim berurutan supaya urutannya sama dengan di browser
let queue: Op[] = []
let flushing = false

async function flush() {
    if (flushing) return
    flushing = true
    const { setSync } = useStore.getState()
    while (queue.length) {
        const batch = queue
        queue = []
        try {
            setSync('syncing')
            const res = await api<{ version: number }>('/api/ops', { method: 'POST', body: JSON.stringify({ ops: batch }) })
            useStore.setState({ serverVersion: res.version })
            setSync('ok')
        } catch (e) {
            setSync('error', errorText(e))
        }
    }
    flushing = false
}

//tunggu sampai semua operasi sudah sampai di server
export async function waitForSync() {
    while (flushing || queue.length) await new Promise((r) => setTimeout(r, 50))
    if (useStore.getState().syncStatus === 'error') throw new Error(useStore.getState().syncError || 'Sinkron ke server gagal')
}

opBus.listener = (op) => {
    queue.push(op)
    flush()
}

export async function pull() {
    const s = useStore.getState()
    if (!s.server || flushing || queue.length) return
    try {
        const res = await api<{ version: number; data?: AppData }>(`/api/state?since=${s.serverVersion}`)
        //jangan timpa kalau ada perubahan yang sedang dikirim
        if (res.data && !flushing && queue.length === 0) useStore.getState().replaceData(res.data, res.version)
        useStore.getState().setSync('ok')
    } catch (e) {
        useStore.getState().setSync('error', errorText(e))
    }
}

//hubungkan ke server: kalau server masih kosong, data browser dikirim ke sana
export async function connectServer(cfg: ServerConfig, mode: 'auto' | 'upload' | 'download' = 'auto') {
    const info = await api<{ version: number; empty: boolean }>('/api/info', {}, cfg)
    const local = pickData(useStore.getState())
    const upload = mode === 'upload' || (mode === 'auto' && info.empty)
    useStore.getState().setServer(cfg)
    if (upload) {
        const res = await api<{ version: number }>('/api/ops', { method: 'POST', body: JSON.stringify({ ops: [{ type: 'import', data: local }] }) }, cfg)
        useStore.setState({ serverVersion: res.version, syncStatus: 'ok' })
    } else {
        await pull()
    }
    return upload ? 'upload' : 'download'
}

export function disconnectServer() {
    useStore.getState().setServer(null)
}

export function useSync() {
    const server = useStore((s) => s.server)
    useEffect(() => {
        if (!server) return
        pull()
        const timer = setInterval(pull, 5000)
        const onFocus = () => pull()
        window.addEventListener('focus', onFocus)
        return () => {
            clearInterval(timer)
            window.removeEventListener('focus', onFocus)
        }
    }, [server])
}
