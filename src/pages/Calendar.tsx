import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useScoped, useStore } from '../lib/store'
import { DAYS, MONTHS, dayKey, fmtTime, sameDay } from '../lib/date'
import type { Post } from '../lib/types'
import { cn } from '../lib/utils'
import { Button, Card, PageHeader, statusColor } from '../components/ui'
import { PlatformBadge } from '../components/PlatformBadge'

export default function Calendar() {
    const today = new Date()
    const [cursor, setCursor] = useState(new Date(today.getFullYear(), today.getMonth(), 1))
    const { posts } = useScoped()
    const accounts = useStore((s) => s.accounts)
    const navigate = useNavigate()
    const accById = new Map(accounts.map((a) => [a.id, a]))

    //grid 6 minggu dimulai dari hari minggu
    const start = new Date(cursor)
    start.setDate(1 - cursor.getDay())
    const days = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))

    const byDay = new Map<string, Post[]>()
    for (const p of posts) {
        const when = p.status === 'published' || p.status === 'partial' ? p.publishedAt : p.scheduledAt
        if (!when) continue
        const key = dayKey(new Date(when))
        byDay.set(key, [...(byDay.get(key) ?? []), p])
    }
    byDay.forEach((list) => list.sort((a, b) => (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? '')))

    const move = (n: number) => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + n, 1))
    const timeOf = (p: Post) => fmtTime((p.status === 'published' || p.status === 'partial' ? p.publishedAt : p.scheduledAt)!)

    return (
        <div>
            <PageHeader
                title="Kalender konten"
                desc="Klik tanggal kosong untuk menjadwalkan post baru."
                action={<Link to="/compose"><Button variant="primary" icon={<Plus className="size-4" />}>Buat Post</Button></Link>}
            />
            <Card className="overflow-hidden">
                <div className="flex items-center justify-between border-b border-zinc-100 p-4 dark:border-zinc-800">
                    <h2 className="text-lg font-bold">{MONTHS[cursor.getMonth()]} {cursor.getFullYear()}</h2>
                    <div className="flex items-center gap-1">
                        <Button size="sm" variant="ghost" onClick={() => move(-1)} icon={<ChevronLeft className="size-4" />} aria-label="Bulan sebelumnya" />
                        <Button size="sm" onClick={() => setCursor(new Date(today.getFullYear(), today.getMonth(), 1))}>Hari ini</Button>
                        <Button size="sm" variant="ghost" onClick={() => move(1)} icon={<ChevronRight className="size-4" />} aria-label="Bulan berikutnya" />
                    </div>
                </div>
                <div className="overflow-x-auto scroll-thin">
                    <div className="min-w-[720px]">
                        <div className="grid grid-cols-7 border-b border-zinc-100 text-center text-xs font-semibold text-zinc-500 dark:border-zinc-800">
                            {DAYS.map((d) => <div key={d} className="py-2">{d}</div>)}
                        </div>
                        <div className="grid grid-cols-7">
                            {days.map((d) => {
                                const list = byDay.get(dayKey(d)) ?? []
                                const inMonth = d.getMonth() === cursor.getMonth()
                                const past = d.getTime() < new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
                                return (
                                    <div
                                        key={d.toISOString()}
                                        onClick={() => !past && navigate(`/compose?date=${dayKey(d)}`)}
                                        className={cn(
                                            'group min-h-28 border-r border-b border-zinc-100 p-1.5 dark:border-zinc-800',
                                            !inMonth && 'bg-zinc-50/60 dark:bg-zinc-950/40',
                                            !past && 'cursor-pointer hover:bg-brand-50/40 dark:hover:bg-brand-500/5',
                                        )}
                                    >
                                        <div className="mb-1 flex items-center justify-between px-1">
                                            <span className={cn('grid size-6 place-items-center rounded-full text-xs font-semibold', sameDay(d, today) ? 'bg-brand-500 text-white' : inMonth ? '' : 'text-zinc-400')}>{d.getDate()}</span>
                                            {!past && <Plus className="size-3.5 text-zinc-400 opacity-0 group-hover:opacity-100" />}
                                        </div>
                                        <div className="space-y-1">
                                            {list.slice(0, 3).map((p) => (
                                                <Link
                                                    key={p.id}
                                                    to={`/compose/${p.id}`}
                                                    onClick={(e) => e.stopPropagation()}
                                                    className="flex items-center gap-1.5 rounded-md bg-white px-1.5 py-1 text-[11px] shadow-sm ring-1 ring-zinc-200 hover:ring-brand-300 dark:bg-zinc-800 dark:ring-zinc-700"
                                                    title={p.content}
                                                >
                                                    <span className={cn('size-1.5 shrink-0 rounded-full', statusColor[p.status])} />
                                                    <span className="font-semibold">{timeOf(p)}</span>
                                                    <span className="truncate">{p.content}</span>
                                                    <span className="ml-auto flex shrink-0 -space-x-1">
                                                        {p.targets.slice(0, 2).map((t) => {
                                                            const a = accById.get(t.accountId)
                                                            return a && <PlatformBadge key={t.accountId} platform={a.platform} size="xs" className="!size-3.5 !rounded !text-[0px]" />
                                                        })}
                                                    </span>
                                                </Link>
                                            ))}
                                            {list.length > 3 && <p className="muted px-1 text-[11px]">+{list.length - 3} lainnya</p>}
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    </div>
                </div>
            </Card>
            <div className="muted mt-4 flex flex-wrap gap-4 text-xs">
                {([['scheduled', 'Terjadwal'], ['published', 'Terbit'], ['partial', 'Sebagian'], ['failed', 'Gagal']] as const).map(([s, l]) => (
                    <span key={s} className="flex items-center gap-1.5"><span className={cn('size-2 rounded-full', statusColor[s])} />{l}</span>
                ))}
            </div>
        </div>
    )
}
