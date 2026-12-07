import type { Account, Metrics, Post, PostTarget } from './types'
import { hash } from './utils'

export const EMPTY: Metrics = { views: 0, likes: 0, comments: 0, shares: 0 }

//metrik simulasi untuk akun demo, makin lama post makin banyak dilihat
export function demoMetrics(seed: string, publishedAt: string, followers: number): Metrics {
    const r = hash(seed)
    const d = new Date(publishedAt)
    const hours = Math.max(0, (Date.now() - d.getTime()) / 3600000)
    const grow = 1 - Math.exp(-hours / 18)
    const hr = d.getHours()
    //jam tertentu sengaja dibuat lebih ramai supaya analisis jam terbaik ada polanya
    const timeBoost = hr >= 18 && hr <= 21 ? 1.8 : hr >= 11 && hr <= 13 ? 1.4 : hr < 7 ? 0.5 : 1
    const dayBoost = [0.8, 1.1, 1, 1.2, 1.1, 1.3, 0.9][d.getDay()]
    const reach = (followers * 0.12 + 150) * (0.5 + r * 1.5) * timeBoost * dayBoost
    const views = Math.round(reach * grow)
    return {
        views,
        likes: Math.round(views * (0.04 + hash(seed + 'l') * 0.06)),
        comments: Math.round(views * (0.004 + hash(seed + 'c') * 0.01)),
        shares: Math.round(views * (0.003 + hash(seed + 's') * 0.008)),
    }
}

export function targetMetrics(post: Post, target: PostTarget, account?: Account): Metrics {
    if (target.status !== 'published' || !target.publishedAt) return EMPTY
    if (account?.mode === 'demo') return demoMetrics(post.id + target.accountId, target.publishedAt, account.followers)
    return target.metrics ?? EMPTY
}

export function engagement(m: Metrics) {
    return m.likes + m.comments + m.shares
}

export function sumMetrics(list: Metrics[]): Metrics {
    return list.reduce((a, m) => ({
        views: a.views + m.views,
        likes: a.likes + m.likes,
        comments: a.comments + m.comments,
        shares: a.shares + m.shares,
    }), { ...EMPTY })
}
