import { useEffect, useState } from 'react'
import type { MediaRef } from './types'
import { uid } from './utils'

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

export async function saveMedia(file: File): Promise<MediaRef> {
    const id = uid('m_')
    await run('readwrite', (s) => s.put(file, id))
    return { id, name: file.name, type: file.type, size: file.size, kind: file.type.startsWith('video') ? 'video' : 'image' }
}

export function getMedia(id: string) {
    return run<Blob | undefined>('readonly', (s) => s.get(id))
}

export function deleteMedia(id: string) {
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
