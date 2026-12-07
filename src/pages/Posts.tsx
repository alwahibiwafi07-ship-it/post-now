import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Copy, ExternalLink, FileText, Pencil, Plus, RefreshCw, Search, Send, Trash } from 'lucide-react'
import { useScoped, useStore } from '../lib/store'
import { publishPost, retryAllFailed } from '../lib/publisher'
import { fmtDateTime } from '../lib/date'
import { validateFor } from '../lib/platforms'
import { toast } from '../lib/toast'
import type { Post } from '../lib/types'
import { cn, uid } from '../lib/utils'
import { Button, Card, EmptyState, PageHeader, StatusBadge, Tabs } from '../components/ui'
import { AccountAvatar } from '../components/PlatformBadge'
import { MediaThumb } from '../components/PostPreview'

type Tab = 'all' | 'scheduled' | 'published' | 'draft' | 'failed'

export default function Posts() {
    const [params, setParams] = useSearchParams()
    const tab = (params.get('tab') as Tab) || 'all'
    const [q, setQ] = useState('')
    const [retrying, setRetrying] = useState(false)
    const { posts } = useScoped()
    const accounts = useStore((s) => s.accounts)
    const deletePost = useStore((s) => s.deletePost)
    const savePost = useStore((s) => s.savePost)
    const navigate = useNavigate()
    const accById = new Map(accounts.map((a) => [a.id, a]))

    const inTab = (p: Post, t: Tab) => {
        if (t === 'all') return true
        if (t === 'failed') return p.status === 'failed' || p.status === 'partial'
        if (t === 'scheduled') return p.status === 'scheduled' || p.status === 'publishing'
        return p.status === t
    }
    const sortKey = (p: Post) => p.scheduledAt ?? p.publishedAt ?? p.updatedAt
    const list = posts
        .filter((p) => inTab(p, tab))
        .filter((p) => !q || p.content.toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => (tab === 'scheduled' ? sortKey(a).localeCompare(sortKey(b)) : sortKey(b).localeCompare(sortKey(a))))
    const failedCount = posts.filter((p) => inTab(p, 'failed')).length

    function duplicate(p: Post) {
        const copy: Post = {
            ...p, id: uid('post_'), status: 'draft', scheduledAt: undefined, publishedAt: undefined,
            targets: p.targets.map((t) => ({ accountId: t.accountId, status: 'pending', contentOverride: t.contentOverride })),
            createdAt: new Date().toISOString(),
        }
        savePost(copy)
        toast.success('Diduplikat sebagai draft')
        navigate(`/compose/${copy.id}`)
    }

    async function publishNow(p: Post) {
        //draft bisa saja belum lolos validasi
        const bad = p.targets.some((t) => {
            const a = accById.get(t.accountId)
            return t.status !== 'published' && (!a || validateFor(a.platform, a.mode, t.contentOverride ?? p.content, p.media).length > 0)
        })
        if (bad) {
            toast.error('Konten belum cocok untuk semua akun, perbaiki dulu')
            return navigate(`/compose/${p.id}`)
        }
        const status = await publishPost(p.id)
        if (status === 'published') toast.success('Post berhasil terbit')
        else toast.error('Masih ada akun yang gagal')
    }

    return (
        <div>
            <PageHeader
                title="Semua post"
                desc="Kelola draft, jadwal, dan riwayat posting."
                action={
                    <>
                        {failedCount > 0 && (
                            <Button loading={retrying} icon={<RefreshCw className="size-4" />} onClick={async () => {
                                setRetrying(true)
                                const n = await retryAllFailed()
                                setRetrying(false)
                                toast.info(`${n} post dicoba ulang`)
                            }}>Coba ulang semua ({failedCount})</Button>
                        )}
                        <Link to="/compose"><Button variant="primary" icon={<Plus className="size-4" />}>Buat Post</Button></Link>
                    </>
                }
            />

            <div className="mb-4 flex flex-wrap items-center gap-3">
                <Tabs<Tab>
                    value={tab}
                    onChange={(v) => setParams(v === 'all' ? {} : { tab: v })}
                    items={[
                        { value: 'all', label: 'Semua', count: posts.length },
                        { value: 'scheduled', label: 'Terjadwal', count: posts.filter((p) => inTab(p, 'scheduled')).length },
                        { value: 'published', label: 'Terbit', count: posts.filter((p) => p.status === 'published').length },
                        { value: 'draft', label: 'Draft', count: posts.filter((p) => p.status === 'draft').length },
                        { value: 'failed', label: 'Gagal', count: failedCount },
                    ]}
                />
                <div className="relative ml-auto w-full sm:w-64">
                    <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" />
                    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari isi post..." className="input pl-9" />
                </div>
            </div>

            <Card>
                {list.length === 0 ? (
                    <EmptyState icon={<FileText className="size-5" />} title="Tidak ada post" desc="Belum ada post di kategori ini." />
                ) : (
                    <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {list.map((p) => {
                            const editable = p.status !== 'published' && p.status !== 'publishing'
                            return (
                                <li key={p.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start">
                                    {p.media[0] && <MediaThumb media={p.media[0]} className="size-16 shrink-0 rounded-xl" />}
                                    <div className="min-w-0 flex-1">
                                        <div className="mb-1.5 flex flex-wrap items-center gap-2">
                                            <StatusBadge status={p.status} />
                                            <span className="muted text-xs">
                                                {p.status === 'published' || p.status === 'partial' ? `Terbit ${fmtDateTime(p.publishedAt)}` : p.status === 'draft' ? `Diubah ${fmtDateTime(p.updatedAt)}` : fmtDateTime(p.scheduledAt)}
                                            </span>
                                        </div>
                                        <p className="line-clamp-2 text-sm">{p.content || <i className="muted">(tanpa teks)</i>}</p>
                                        <div className="mt-2.5 flex flex-wrap gap-2">
                                            {p.targets.map((t) => {
                                                const a = accById.get(t.accountId)
                                                return (
                                                    <div key={t.accountId} className={cn('flex items-center gap-2 rounded-lg border py-1 pr-2.5 pl-1 text-xs', t.status === 'failed' ? 'border-red-200 bg-red-50 dark:border-red-500/30 dark:bg-red-500/10' : 'border-zinc-200 dark:border-zinc-700')} title={t.error}>
                                                        {a ? <AccountAvatar account={a} size="sm" /> : <span className="muted">?</span>}
                                                        <span className="font-semibold">{a?.handle ?? 'akun terhapus'}</span>
                                                        <span className={cn('size-1.5 rounded-full', t.status === 'published' ? 'bg-emerald-500' : t.status === 'failed' ? 'bg-red-500' : 'bg-zinc-400')} />
                                                        {t.url && <a href={t.url} target="_blank" rel="noreferrer" className="muted hover:text-brand-500" aria-label="Buka post"><ExternalLink className="size-3.5" /></a>}
                                                    </div>
                                                )
                                            })}
                                        </div>
                                        {p.targets.filter((t) => t.error && t.status === 'failed').map((t) => (
                                            <p key={t.accountId} className="mt-2 text-xs text-red-600 dark:text-red-400">{accById.get(t.accountId)?.handle}: {t.error}</p>
                                        ))}
                                    </div>
                                    <div className="flex shrink-0 gap-1">
                                        {(p.status === 'failed' || p.status === 'partial') && (
                                            <Button size="sm" variant="primary" icon={<RefreshCw className="size-3.5" />} onClick={() => publishNow(p)}>Coba ulang</Button>
                                        )}
                                        {(p.status === 'scheduled' || p.status === 'draft') && (
                                            <Button size="sm" variant="ghost" icon={<Send className="size-3.5" />} onClick={() => publishNow(p)} title="Posting sekarang" />
                                        )}
                                        <Link to={`/compose/${p.id}`}><Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} title={editable ? 'Edit' : 'Detail'} /></Link>
                                        <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => duplicate(p)} title="Duplikat" />
                                        <Button size="sm" variant="ghost" icon={<Trash className="size-3.5" />} title="Hapus" onClick={() => {
                                            if (!confirm('Hapus post ini? Post yang sudah terbit di platform tidak ikut terhapus.')) return
                                            deletePost(p.id)
                                            toast.success('Post dihapus')
                                        }} />
                                    </div>
                                </li>
                            )
                        })}
                    </ul>
                )}
            </Card>
        </div>
    )
}
