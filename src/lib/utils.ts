export function uid(prefix = '') {
    return prefix + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4)
}

export function cn(...classes: (string | false | null | undefined)[]) {
    return classes.filter(Boolean).join(' ')
}

export function sleep(ms: number) {
    return new Promise((r) => setTimeout(r, ms))
}

//angka acak tapi selalu sama untuk seed yang sama
export function hash(str: string) {
    let h = 2166136261
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i)
        h = Math.imul(h, 16777619)
    }
    return (h >>> 0) / 4294967295
}

export function compact(n: number) {
    return new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(n)
}

export function fileSize(bytes: number) {
    if (bytes < 1024) return bytes + ' B'
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB'
    return (bytes / 1024 / 1024).toFixed(1) + ' MB'
}

export function errorText(e: unknown) {
    if (e instanceof Error) return e.message
    return String(e)
}
