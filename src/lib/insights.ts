import { engagement, targetMetrics } from './metrics'
import type { Account, Post } from './types'

export interface Slot {
    day: number
    hour: number
    score: number
}

//rata-rata engagement per hari dan jam dari post yang sudah terbit
export function bestTimeGrid(posts: Post[], accounts: Account[]) {
    const accById = new Map(accounts.map((a) => [a.id, a]))
    const sum = Array.from({ length: 7 }, () => Array(24).fill(0))
    const count = Array.from({ length: 7 }, () => Array(24).fill(0))
    for (const p of posts) {
        for (const t of p.targets) {
            const acc = accById.get(t.accountId)
            if (!acc || t.status !== 'published' || !t.publishedAt) continue
            const d = new Date(t.publishedAt)
            sum[d.getDay()][d.getHours()] += engagement(targetMetrics(p, t, acc))
            count[d.getDay()][d.getHours()]++
        }
    }
    const grid = sum.map((row, d) => row.map((v, h) => (count[d][h] ? v / count[d][h] : 0)))
    const max = Math.max(1, ...grid.flat())
    return { grid, max }
}

export function topSlots(grid: number[][], n = 3): Slot[] {
    const slots: Slot[] = []
    grid.forEach((row, day) => row.forEach((score, hour) => score > 0 && slots.push({ day, hour, score })))
    return slots.sort((a, b) => b.score - a.score).slice(0, n)
}

//jadwal terdekat yang cocok dengan salah satu slot terbaik
export function nextSlotDate(slots: Slot[]) {
    const fallback = [{ day: -1, hour: 19, score: 0 }]
    const list = slots.length ? slots : fallback
    const now = new Date()
    for (let add = 0; add < 8; add++) {
        const d = new Date(now)
        d.setDate(d.getDate() + add)
        for (const s of [...list].sort((a, b) => a.hour - b.hour)) {
            if (s.day !== -1 && s.day !== d.getDay()) continue
            const c = new Date(d)
            c.setHours(s.hour, 0, 0, 0)
            if (c.getTime() > now.getTime() + 10 * 60000) return c
        }
    }
    const d = new Date(now.getTime() + 3600000)
    d.setMinutes(0, 0, 0)
    return d
}
