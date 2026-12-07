import { useMemo, useState } from 'react'
import { ChartColumn, Eye, Heart, MessageCircle, RefreshCw, Share2, Sparkles, Users } from 'lucide-react'
import { useScoped } from '../lib/store'
import { engagement, sumMetrics, targetMetrics } from '../lib/metrics'
import { bestTimeGrid, topSlots } from '../lib/insights'
import { refreshLiveMetrics } from '../lib/publisher'
import { DAYS, addDays, dayKey, startOfDay } from '../lib/date'
import { PLATFORMS } from '../lib/platforms'
import { toast } from '../lib/toast'
import type { Metrics, Platform } from '../lib/types'
import { cn, compact, errorText, hash } from '../lib/utils'
import { Button, Card, EmptyState, PageHeader, Stat, Tabs } from '../components/ui'
import { PlatformBadge } from '../components/PlatformBadge'

type Range = '7' | '30' | '90'

export default function Analytics() {
    const [range, setRange] = useState<Range>('30')
    const [loading, setLoading] = useState(false)
    const { posts, accounts } = useScoped()
    const days = Number(range)
    const from = startOfDay(addDays(new Date(), -days + 1))

    const data = useMemo(() => {
        const accById = new Map(accounts.map((a) => [a.id, a]))
        const rows: { postId: string; content: string; platform: Platform; at: Date; m: Metrics }[] = []
        for (const p of posts) {
            for (const t of p.targets) {
                const acc = accById.get(t.accountId)
                if (!acc || t.status !== 'published' || !t.publishedAt) continue
                const at = new Date(t.publishedAt)
                if (at < from) continue
                rows.push({ postId: p.id, content: p.content, platform: acc.platform, at, m: targetMetrics(p, t, acc) })
            }
        }
        const total = sumMetrics(rows.map((r) => r.m))
        const postCount = new Set(rows.map((r) => r.postId)).size

        const daily = Array.from({ length: days }, (_, i) => {
            const d = addDays(from, i)
            const list = rows.filter((r) => dayKey(r.at) === dayKey(d))
            return { d, views: list.reduce((a, r) => a + r.m.views, 0), eng: list.reduce((a, r) => a + engagement(r.m), 0), posts: new Set(list.map((r) => r.postId)).size }
        })

        const byPlatform = new Map<Platform, { posts: number; m: Metrics[] }>()
        rows.forEach((r) => {
            const cur = byPlatform.get(r.platform) ?? { posts: 0, m: [] }
            cur.posts++
            cur.m.push(r.m)
            byPlatform.set(r.platform, cur)
        })

        const byPost = new Map<string, { content: string; m: Metrics[]; platforms: Set<Platform> }>()
        rows.forEach((r) => {
            const cur = byPost.get(r.postId) ?? { content: r.content, m: [], platforms: new Set() }
            cur.m.push(r.m)
            cur.platforms.add(r.platform)
            byPost.set(r.postId, cur)
        })
        const top = [...byPost.values()].map((x) => ({ ...x, total: sumMetrics(x.m) })).sort((a, b) => engagement(b.total) - engagement(a.total)).slice(0, 5)

        //pertumbuhan pengikut disimulasikan dari angka pengikut sekarang
        const followers = accounts.reduce((a, x) => a + x.followers, 0)
        const growth = accounts.reduce((a, x) => a + Math.round(x.followers * (0.01 + hash(x.id) * 0.05) * (days / 30)), 0)

        return { total, postCount, daily, byPlatform, top, followers, growth }
    }, [posts, accounts, days])

    const { grid, max } = useMemo(() => bestTimeGrid(posts, accounts), [posts, accounts])
    const slots = topSlots(grid, 3)
    const maxViews = Math.max(1, ...data.daily.map((d) => d.views))
    const eng = engagement(data.total)
    const hasLive = accounts.some((a) => a.mode === 'live' && (a.platform === 'bluesky' || a.platform === 'mastodon'))

    async function refresh() {
        setLoading(true)
        try {
            const n = await refreshLiveMetrics()
            toast.success(`Metrik ${n} post live diperbarui`)
        } catch (e) {
            toast.error('Gagal ambil metrik: ' + errorText(e))
        } finally {
            setLoading(false)
        }
    }

    return (
        <div>
            <PageHeader
                title="Analitik"
                desc="Performa konten di semua akun pada profil aktif."
                action={
                    <>
                        {hasLive && <Button loading={loading} icon={<RefreshCw className="size-4" />} onClick={refresh}>Perbarui metrik live</Button>}
                        <Tabs<Range> value={range} onChange={setRange} items={[{ value: '7', label: '7 hari' }, { value: '30', label: '30 hari' }, { value: '90', label: '90 hari' }]} />
                    </>
                }
            />

            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <Stat label="Post terbit" value={data.postCount} icon={<ChartColumn className="size-4" />} />
                <Stat label="Tayangan" value={compact(data.total.views)} icon={<Eye className="size-4" />} />
                <Stat label="Engagement" value={compact(eng)} hint={`${data.total.views ? ((eng / data.total.views) * 100).toFixed(1) : '0'}% engagement rate`} icon={<Heart className="size-4" />} />
                <Stat label="Pengikut" value={compact(data.followers)} hint={<span className="text-emerald-600 dark:text-emerald-400">+{compact(data.growth)} periode ini</span>} icon={<Users className="size-4" />} />
            </div>

            <Card className="mt-6 p-5">
                <div className="mb-4 flex items-center justify-between">
                    <h2 className="font-bold">Tayangan per hari</h2>
                    <span className="muted text-xs">Arahkan kursor ke batang untuk detail</span>
                </div>
                {data.postCount === 0 ? (
                    <EmptyState icon={<ChartColumn className="size-5" />} title="Belum ada data" desc="Belum ada post yang terbit di rentang ini." />
                ) : (
                    <div className="flex h-48 items-end gap-[3px]">
                        {data.daily.map((d) => (
                            <div key={d.d.toISOString()} className="group relative flex h-full flex-1 items-end">
                                <div className="w-full rounded-t-md bg-brand-500/80 transition group-hover:bg-brand-500" style={{ height: `${Math.max(2, (d.views / maxViews) * 100)}%`, opacity: d.views ? 1 : 0.25 }} />
                                <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-[11px] whitespace-nowrap text-white group-hover:block">
                                    <b>{d.d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}</b><br />
                                    {compact(d.views)} tayangan · {compact(d.eng)} interaksi · {d.posts} post
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </Card>

            <div className="mt-6 grid gap-6 lg:grid-cols-2">
                <Card className="p-5">
                    <h2 className="mb-4 font-bold">Per platform</h2>
                    <div className="overflow-x-auto scroll-thin">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="muted text-left text-xs">
                                    <th className="pb-2 font-semibold">Platform</th>
                                    <th className="pb-2 text-right font-semibold">Post</th>
                                    <th className="pb-2 text-right font-semibold"><Eye className="ml-auto size-3.5" /></th>
                                    <th className="pb-2 text-right font-semibold"><Heart className="ml-auto size-3.5" /></th>
                                    <th className="pb-2 text-right font-semibold"><MessageCircle className="ml-auto size-3.5" /></th>
                                    <th className="pb-2 text-right font-semibold"><Share2 className="ml-auto size-3.5" /></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                                {[...data.byPlatform.entries()].map(([pl, v]) => {
                                    const s = sumMetrics(v.m)
                                    return (
                                        <tr key={pl}>
                                            <td className="py-2.5"><span className="flex items-center gap-2 font-semibold"><PlatformBadge platform={pl} size="xs" />{PLATFORMS[pl].name}</span></td>
                                            <td className="text-right">{v.posts}</td>
                                            <td className="text-right">{compact(s.views)}</td>
                                            <td className="text-right">{compact(s.likes)}</td>
                                            <td className="text-right">{compact(s.comments)}</td>
                                            <td className="text-right">{compact(s.shares)}</td>
                                        </tr>
                                    )
                                })}
                                {data.byPlatform.size === 0 && <tr><td colSpan={6} className="muted py-4 text-center text-xs">Belum ada data</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </Card>

                <Card className="p-5">
                    <h2 className="mb-4 font-bold">Post terbaik</h2>
                    <ol className="space-y-3">
                        {data.top.map((t, i) => (
                            <li key={i} className="flex items-start gap-3">
                                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand-600 dark:bg-brand-500/10">{i + 1}</span>
                                <div className="min-w-0 flex-1">
                                    <p className="line-clamp-1 text-sm">{t.content}</p>
                                    <p className="muted mt-0.5 flex items-center gap-2 text-xs">
                                        {[...t.platforms].map((pl) => <PlatformBadge key={pl} platform={pl} size="xs" className="!size-4 !text-[7px]" />)}
                                        {compact(t.total.views)} tayangan · {compact(engagement(t.total))} interaksi
                                    </p>
                                </div>
                            </li>
                        ))}
                        {data.top.length === 0 && <p className="muted text-sm">Belum ada data.</p>}
                    </ol>
                </Card>
            </div>

            <Card className="mt-6 p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-bold">Jam terbaik untuk posting</h2>
                    {slots.length > 0 && (
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-brand-600 dark:text-brand-400">
                            <Sparkles className="size-3.5" />
                            Rekomendasi: {slots.map((s) => `${DAYS[s.day]} ${String(s.hour).padStart(2, '0')}.00`).join(' · ')}
                        </p>
                    )}
                </div>
                <div className="overflow-x-auto scroll-thin">
                    <div className="min-w-[640px]">
                        <div className="ml-10 grid grid-cols-24 text-center text-[10px] text-zinc-400" style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}>
                            {Array.from({ length: 24 }, (_, h) => <span key={h}>{h % 3 === 0 ? h : ''}</span>)}
                        </div>
                        {grid.map((row, d) => (
                            <div key={d} className="mt-1 flex items-center gap-2">
                                <span className="muted w-8 text-xs">{DAYS[d]}</span>
                                <div className="grid flex-1 gap-1" style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}>
                                    {row.map((v, h) => (
                                        <div
                                            key={h}
                                            title={`${DAYS[d]} ${h}.00: rata-rata ${Math.round(v)} interaksi`}
                                            className={cn('h-6 rounded', v === 0 && 'bg-zinc-100 dark:bg-zinc-800/60')}
                                            style={v ? { background: `rgb(242 85 44 / ${0.15 + (v / max) * 0.85})` } : undefined}
                                        />
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
                <p className="muted mt-3 text-xs">Dihitung dari rata-rata interaksi post yang sudah terbit. Makin gelap makin bagus.</p>
            </Card>
        </div>
    )
}
