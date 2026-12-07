import { Link } from 'react-router-dom'
import { AtSign, CalendarClock, CircleCheck, CircleX, Eye, Plus, Send, ShieldCheck, TriangleExclamationPoint } from 'lucide-react'
import { useScoped, useStore } from '../lib/store'
import { Badge, Button, Card, EmptyState, PageHeader, Stat, StatusBadge } from '../components/ui'
import { AccountAvatar, PlatformBadge } from '../components/PlatformBadge'
import { fmtDateTime, timeAgo } from '../lib/date'
import { sumMetrics, targetMetrics } from '../lib/metrics'
import { compact, cn } from '../lib/utils'

function greeting() {
    const h = new Date().getHours()
    if (h < 11) return 'Selamat pagi'
    if (h < 15) return 'Selamat siang'
    if (h < 19) return 'Selamat sore'
    return 'Selamat malam'
}

export default function Dashboard() {
    const { posts, accounts } = useScoped()
    const allAccounts = useStore((s) => s.accounts)
    const activity = useStore((s) => s.activity)
    const accById = new Map(allAccounts.map((a) => [a.id, a]))

    const weekAgo = Date.now() - 7 * 86400000
    const scheduled = posts.filter((p) => p.status === 'scheduled').sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!))
    const publishedWeek = posts.filter((p) => p.publishedAt && new Date(p.publishedAt).getTime() > weekAgo && (p.status === 'published' || p.status === 'partial'))
    const failed = posts.filter((p) => p.status === 'failed' || p.status === 'partial')
    const views = sumMetrics(publishedWeek.flatMap((p) => p.targets.map((t) => targetMetrics(p, t, accById.get(t.accountId))))).views
    const unhealthy = accounts.filter((a) => a.status === 'error')

    return (
        <div>
            <PageHeader
                title={`${greeting()} 👋`}
                desc="Ringkasan konten dan akun media sosial kamu hari ini."
                action={<Link to="/compose"><Button variant="primary" icon={<Plus className="size-4" />}>Buat Post</Button></Link>}
            />

            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <Stat label="Terjadwal" value={scheduled.length} hint="menunggu waktu terbit" icon={<CalendarClock className="size-4" />} />
                <Stat label="Terbit 7 hari" value={publishedWeek.length} hint={`${compact(views)} tayangan`} icon={<CircleCheck className="size-4" />} />
                <Stat label="Gagal" value={<span className={cn(failed.length > 0 && 'text-red-500')}>{failed.length}</span>} hint={failed.length ? 'perlu dicoba ulang' : 'semua aman'} icon={<CircleX className="size-4" />} />
                <Stat label="Akun terhubung" value={accounts.length} hint={`${accounts.filter((a) => a.mode === 'live').length} live · ${accounts.filter((a) => a.mode === 'demo').length} demo`} icon={<AtSign className="size-4" />} />
            </div>

            {failed.length > 0 && (
                <Link to="/posts?tab=failed" className="mt-4 flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
                    <TriangleExclamationPoint className="size-5 shrink-0" />
                    <span className="flex-1"><b>{failed.length} post gagal terbit.</b> Buka daftar post untuk melihat penyebab dan mencoba ulang.</span>
                </Link>
            )}

            <div className="mt-6 grid gap-6 lg:grid-cols-3">
                <Card className="lg:col-span-2">
                    <div className="flex items-center justify-between border-b border-zinc-100 p-5 dark:border-zinc-800">
                        <h2 className="font-bold">Jadwal berikutnya</h2>
                        <Link to="/calendar" className="text-xs font-semibold text-brand-600 dark:text-brand-400">Lihat kalender</Link>
                    </div>
                    {scheduled.length === 0 ? (
                        <EmptyState icon={<CalendarClock className="size-5" />} title="Belum ada jadwal" desc="Post yang dijadwalkan akan muncul di sini." action={<Link to="/compose"><Button size="sm" variant="primary">Jadwalkan post</Button></Link>} />
                    ) : (
                        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                            {scheduled.slice(0, 6).map((p) => (
                                <li key={p.id}>
                                    <Link to={`/compose/${p.id}`} className="flex items-center gap-4 p-4 transition hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                                        <div className="w-20 shrink-0 text-center">
                                            <p className="text-xs font-bold text-brand-600 dark:text-brand-400">{timeAgo(p.scheduledAt!)}</p>
                                            <p className="muted text-[11px]">{fmtDateTime(p.scheduledAt)}</p>
                                        </div>
                                        <p className="line-clamp-2 flex-1 text-sm">{p.content}</p>
                                        <div className="flex -space-x-1.5">
                                            {p.targets.map((t) => {
                                                const a = accById.get(t.accountId)
                                                return a && <PlatformBadge key={t.accountId} platform={a.platform} size="xs" className="ring-2 ring-white dark:ring-zinc-900" />
                                            })}
                                        </div>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>

                <Card>
                    <div className="border-b border-zinc-100 p-5 dark:border-zinc-800">
                        <h2 className="font-bold">Aktivitas terbaru</h2>
                    </div>
                    <ul className="max-h-96 space-y-4 overflow-y-auto p-5 scroll-thin">
                        {activity.length === 0 && <p className="muted text-sm">Belum ada aktivitas.</p>}
                        {activity.slice(0, 12).map((ev) => (
                            <li key={ev.id} className="flex gap-3">
                                <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', ev.level === 'error' ? 'bg-red-500' : ev.level === 'success' ? 'bg-emerald-500' : 'bg-sky-500')} />
                                <div>
                                    <p className="text-sm">{ev.message}</p>
                                    <p className="muted text-[11px]">{timeAgo(ev.at)}</p>
                                </div>
                            </li>
                        ))}
                    </ul>
                </Card>
            </div>

            <div className="mt-6 grid gap-6 lg:grid-cols-3">
                <Card className="lg:col-span-2">
                    <div className="flex items-center justify-between border-b border-zinc-100 p-5 dark:border-zinc-800">
                        <h2 className="font-bold">Baru terbit</h2>
                        <Link to="/analytics" className="text-xs font-semibold text-brand-600 dark:text-brand-400">Lihat analitik</Link>
                    </div>
                    <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {posts.filter((p) => p.status === 'published' || p.status === 'partial').sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '')).slice(0, 5).map((p) => {
                            const m = sumMetrics(p.targets.map((t) => targetMetrics(p, t, accById.get(t.accountId))))
                            return (
                                <li key={p.id} className="flex items-center gap-4 p-4">
                                    <p className="line-clamp-1 flex-1 text-sm">{p.content}</p>
                                    <StatusBadge status={p.status} />
                                    <span className="muted flex w-16 items-center justify-end gap-1 text-xs"><Eye className="size-3.5" />{compact(m.views)}</span>
                                </li>
                            )
                        })}
                    </ul>
                </Card>

                <Card>
                    <div className="flex items-center justify-between border-b border-zinc-100 p-5 dark:border-zinc-800">
                        <h2 className="font-bold">Kesehatan akun</h2>
                        {unhealthy.length === 0 ? <Badge tone="green"><ShieldCheck className="size-3" />Sehat</Badge> : <Badge tone="red">{unhealthy.length} bermasalah</Badge>}
                    </div>
                    <ul className="space-y-3 p-5">
                        {accounts.length === 0 && (
                            <Link to="/accounts"><Button size="sm" variant="primary" icon={<Send className="size-3.5" />}>Hubungkan akun pertama</Button></Link>
                        )}
                        {accounts.slice(0, 6).map((a) => (
                            <li key={a.id} className="flex items-center gap-3">
                                <AccountAvatar account={a} size="sm" />
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-semibold">{a.name}</p>
                                    <p className="muted truncate text-xs">{a.handle}</p>
                                </div>
                                <span className={cn('size-2 rounded-full', a.status === 'ok' ? 'bg-emerald-500' : 'bg-red-500')} />
                            </li>
                        ))}
                    </ul>
                </Card>
            </div>
        </div>
    )
}
