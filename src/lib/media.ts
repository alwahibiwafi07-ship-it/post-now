import { useEffect, useState } from 'react'
import type { MediaRef } from './types'
import { uid } from './utils'
import { useStore } from './store'

//file media disimpan di indexeddb karena localstorage terlalu kecil
const DB_NAME = 'post-now-media'
const STORE = 'files'

let dbPromise: Promise<IDBDatabase> | null = null

function openDb() {
    if (!dbPromise) {
        dbPromise = new Promise((resolve, reject) => {
            const req = indexedDB.open(DB_NAME, 1)
            req.onupgradeneeded = () => req.result.createObjectStore(STORE)
            req.onsuccess = () => resolve(req.result)
            req.onerror = () => reject(req.error)
        })
    }
    return dbPromise
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest) {
    const db = await openDb()
    return new Promise<T>((resolve, reject) => {
        const req = fn(db.transaction(STORE, mode).objectStore(STORE))
        req.onsuccess = () => resolve(req.result as T)
        req.onerror = () => reject(req.error)
    })
}

//id berawalan srv_ artinya file ada di server post now
function serverCfg() {
    return useStore.getState().server
}

function serverUrl(path: string) {
    return serverCfg()!.url.replace(/\/$/, '') + path
}

export async function saveMedia(file: File): Promise<MediaRef> {
    const kind = file.type.startsWith('video') ? 'video' : 'image'
    if (serverCfg()) {
        const res = await fetch(serverUrl('/api/media'), {
            method: 'POST',
            headers: { Authorization: `Bearer ${serverCfg()!.key}`, 'Content-Type': file.type, 'X-File-Name': encodeURIComponent(file.name) },
            body: file,
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Upload gagal')
        return data as MediaRef
    }
    const id = uid('m_')
    await run('readwrite', (s) => s.put(file, id))
    return { id, name: file.name, type: file.type, size: file.size, kind }
}

const cache = new Map<string, Blob>()

export async function getMedia(id: string): Promise<Blob | undefined> {
    if (id.startsWith('srv_')) {
        if (cache.has(id)) return cache.get(id)
        if (!serverCfg()) return undefined
        const res = await fetch(serverUrl('/api/media/' + id), { headers: { Authorization: `Bearer ${serverCfg()!.key}` } })
        if (!res.ok) return undefined
        const blob = await res.blob()
        cache.set(id, blob)
        return blob
    }
    return run<Blob | undefined>('readonly', (s) => s.get(id))
}

export async function deleteMedia(id: string) {
    if (id.startsWith('srv_')) {
        cache.delete(id)
        if (serverCfg()) await fetch(serverUrl('/api/media/' + id), { method: 'DELETE', headers: { Authorization: `Bearer ${serverCfg()!.key}` } })
        return
    }
    return run('readwrite', (s) => s.delete(id))
}

export function clearMedia() {
    return run('readwrite', (s) => s.clear())
}

//url sementara untuk menampilkan media di halaman
export function useMediaUrl(id?: string) {
    const [url, setUrl] = useState<string>()
    useEffect(() => {
        if (!id) return
        let objectUrl: string | undefined
        let alive = true
        getMedia(id).then((blob) => {
            if (!blob || !alive) return
            objectUrl = URL.createObjectURL(blob)
            setUrl(objectUrl)
        })
        return () => {
            alive = false
            if (objectUrl) URL.revokeObjectURL(objectUrl)
        }
    }, [id])
    return url
}
