import { useEffect } from 'react'
import { opBus, useStore, type ServerConfig } from './store'
import { pickData, type AppData, type Op } from './ops'
import { getMedia } from './media'
import type { MediaRef } from './types'
import { errorText } from './utils'

class ApiError extends Error {
    constructor(message: string, public status?: number) {
        super(message)
    }
}

//panggil api server post now
export async function api<T = any>(path: string, init: RequestInit = {}, cfg?: ServerConfig): Promise<T> {
    const server = cfg ?? useStore.getState().server
    if (!server) throw new ApiError('Server belum dihubungkan')
    let res: Response
    try {
        res = await fetch(server.url.replace(/\/$/, '') + path, {
            ...init,
            headers: { Authorization: `Bearer ${server.key}`, ...(init.body && typeof init.body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
        })
    } catch {
        //status kosong artinya jaringan putus atau server mati
        throw new ApiError('Server tidak bisa dihubungi, cek internet atau alamat server')
    }
    const text = await res.text()
    let data: any = {}
    try {
        data = text ? JSON.parse(text) : {}
    } catch {
        data = { error: text.slice(0, 200) }
    }
    if (!res.ok) throw new ApiError(data.error || `${res.status} ${res.statusText}`, res.status)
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
            const status = e instanceof ApiError ? e.status : undefined
            if (status && status >= 400 && status < 500) {
                //ditolak server, tidak ada gunanya diulang
                setSync('error', errorText(e))
                continue
            }
            //jaringan putus: simpan lagi, dicoba ulang saat pull berikutnya
            queue = [...batch, ...queue]
            setSync('error', errorText(e))
            break
        }
    }
    flushing = false
}

//tunggu sampai semua operasi sudah sampai di server
export async function waitForSync() {
    if (queue.length && !flushing) flush()
    while (flushing || queue.length) {
        if (!flushing && queue.length) throw new Error(useStore.getState().syncError || 'Sinkron ke server gagal')
        await new Promise((r) => setTimeout(r, 50))
    }
    if (useStore.getState().syncStatus === 'error') throw new Error(useStore.getState().syncError || 'Sinkron ke server gagal')
}

opBus.listener = (op) => {
    queue.push(op)
    flush()
}

export async function pull() {
    const s = useStore.getState()
    if (!s.server || flushing) return
    //masih ada perubahan yang tertunda, kirim dulu sebelum ambil data server
    if (queue.length) return flush()
    try {
        const res = await api<{ version: number; data?: AppData }>(`/api/state?since=${s.serverVersion}`)
        //jangan timpa kalau ada perubahan yang sedang dikirim atau data ini sudah lebih tua
        const st = useStore.getState()
        if (res.data && !flushing && queue.length === 0 && st.server && res.version >= st.serverVersion) st.replaceData(res.data, res.version)
        useStore.getState().setSync('ok')
    } catch (e) {
        useStore.getState().setSync('error', errorText(e))
    }
}

async function uploadBlob(cfg: ServerConfig, blob: Blob, name: string, type: string) {
    const res = await fetch(cfg.url.replace(/\/$/, '') + '/api/media', {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg.key}`, 'Content-Type': type, 'X-File-Name': encodeURIComponent(name) },
        body: blob,
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || 'Upload gagal')
    return data as MediaRef
}

//media yang masih di indexeddb ikut diunggah supaya server bisa memposting
async function uploadLocalMedia(cfg: ServerConfig, data: AppData) {
    const map = new Map<string, MediaRef>()
    let failed = 0
    for (const m of data.posts.flatMap((p) => p.media)) {
        if (m.id.startsWith('srv_') || map.has(m.id)) continue
        try {
            const blob = await getMedia(m.id)
            if (!blob) throw new Error('hilang')
            map.set(m.id, await uploadBlob(cfg, blob, m.name, m.type || blob.type))
        } catch {
            failed++
        }
    }
    const posts = data.posts.map((p) => ({ ...p, media: p.media.map((m) => map.get(m.id) ?? m) }))
    return { data: { ...data, posts }, uploaded: map.size, failed }
}

//hubungkan ke server: kalau server masih kosong, data browser dikirim ke sana
export async function connectServer(cfg: ServerConfig, mode: 'auto' | 'upload' | 'download' = 'auto') {
    const info = await api<{ version: number; empty: boolean }>('/api/info', {}, cfg)
    const upload = mode === 'upload' || (mode === 'auto' && info.empty)
    if (upload) {
        const { data, uploaded, failed } = await uploadLocalMedia(cfg, pickData(useStore.getState()))
        const res = await api<{ version: number }>('/api/ops', { method: 'POST', body: JSON.stringify({ ops: [{ type: 'import', data }] }) }, cfg)
        useStore.getState().setServer(cfg)
        useStore.getState().replaceData(data, res.version)
        useStore.setState({ syncStatus: 'ok' })
        return { how: 'upload' as const, uploaded, failed }
    }
    useStore.getState().setServer(cfg)
    await pull()
    return { how: 'download' as const, uploaded: 0, failed: 0 }
}

export function disconnectServer() {
    queue = []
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
