import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { CalendarClock, Check, Copy, FileText, Lightbulb, Send, Sparkles, Trash, TriangleExclamationPoint, Upload, X } from 'lucide-react'
import { useStore, useScoped } from '../lib/store'
import { charLimit, PLATFORMS, textLength, validateFor } from '../lib/platforms'
import { deleteMedia, saveMedia } from '../lib/media'
import { publishPost } from '../lib/publisher'
import { bestTimeGrid, nextSlotDate, topSlots } from '../lib/insights'
import { DAYS, fmtDateTime, toLocalInput } from '../lib/date'
import { toast } from '../lib/toast'
import type { MediaRef, Post, PostTarget } from '../lib/types'
import { cn, fileSize, uid } from '../lib/utils'
import { Badge, Button, Card, EmptyState, PageHeader, StatusBadge } from '../components/ui'
import { AccountAvatar } from '../components/PlatformBadge'
import PostPreview, { MediaThumb } from '../components/PostPreview'

type Mode = 'now' | 'schedule' | 'draft'

export default function Compose() {
    const { id } = useParams()
    const [params] = useSearchParams()
    const navigate = useNavigate()
    const { accounts } = useScoped()
    const allPosts = useStore((s) => s.posts)
    const allAccounts = useStore((s) => s.accounts)
    const profiles = useStore((s) => s.profiles)
    const savePost = useStore((s) => s.savePost)
    const existing = id ? allPosts.find((p) => p.id === id) : undefined
    const locked = existing && (existing.status === 'published' || existing.status === 'publishing')

    const [content, setContent] = useState('')
    const [title, setTitle] = useState('')
    const [aiGenerated, setAiGenerated] = useState(false)
    const server = useStore((s) => s.server)
    const [media, setMedia] = useState<MediaRef[]>([])
    const [selected, setSelected] = useState<string[]>([])
    const [overrides, setOverrides] = useState<Record<string, string>>({})
    const [customize, setCustomize] = useState(false)
    const [activeTab, setActiveTab] = useState<string>('')
    const [mode, setMode] = useState<Mode>('now')
    const [when, setWhen] = useState(() => toLocalInput(new Date(Date.now() + 3600000)))
    const [uploading, setUploading] = useState(false)
    const [submitting, setSubmitting] = useState(false)
    const [dragging, setDragging] = useState(false)
    const fileRef = useRef<HTMLInputElement>(null)

    //isi form saat edit post lama atau datang dari kalender
    useEffect(() => {
        if (existing) {
            setContent(existing.content)
            setTitle(existing.title ?? '')
            setAiGenerated(Boolean(existing.aiGenerated))
            setMedia(existing.media)
            setSelected(existing.targets.map((t) => t.accountId))
            const ov: Record<string, string> = {}
            existing.targets.forEach((t) => t.contentOverride !== undefined && (ov[t.accountId] = t.contentOverride))
            setOverrides(ov)
            setCustomize(Object.keys(ov).length > 0)
            if (existing.status === 'draft') setMode('draft')
            if (existing.scheduledAt && new Date(existing.scheduledAt).getTime() > Date.now()) {
                setMode('schedule')
                setWhen(toLocalInput(new Date(existing.scheduledAt)))
            }
        } else {
            const date = params.get('date')
            if (date) {
                const d = new Date(date + 'T09:00')
                if (d.getTime() < Date.now()) d.setTime(Date.now() + 3600000)
                setWhen(toLocalInput(d))
                setMode('schedule')
            }
        }
    }, [id])

    const selectedAccounts = allAccounts.filter((a) => selected.includes(a.id))
    const textFor = (accountId: string) => (customize && overrides[accountId] !== undefined ? overrides[accountId] : content)

    const issues = useMemo(() => selectedAccounts.map((a) => ({
        account: a,
        errors: validateFor(a.platform, a.mode, textFor(a.id), media),
    })), [selectedAccounts, content, media, overrides, customize])

    const hasErrors = issues.some((i) => i.errors.length > 0)
    const hasVideo = media.some((m) => m.kind === 'video')
    const previewAccount = selectedAccounts.find((a) => a.id === activeTab) ?? selectedAccounts[0]

    const { grid } = useMemo(() => bestTimeGrid(allPosts, allAccounts), [allPosts, allAccounts])
    const slots = topSlots(grid, 3)

    function toggle(accountId: string) {
        setSelected((s) => (s.includes(accountId) ? s.filter((x) => x !== accountId) : [...s, accountId]))
    }

    async function addFiles(files: FileList | File[]) {
        setUploading(true)
        try {
            const list = [...files].filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'))
            if (list.length === 0) toast.error('Hanya file gambar atau video yang bisa diunggah')
            const saved = await Promise.all(list.map(saveMedia))
            setMedia((m) => [...m, ...saved])
        } catch {
            toast.error('Gagal menyimpan file')
        } finally {
            setUploading(false)
        }
    }

    function removeMedia(m: MediaRef) {
        setMedia((list) => list.filter((x) => x.id !== m.id))
        const used = allPosts.some((p) => p.media.some((x) => x.id === m.id))
        if (!used) deleteMedia(m.id).catch(() => {})
    }

    async function submit() {
        if (selected.length === 0) return toast.error('Pilih minimal satu akun')
        if (mode !== 'draft' && hasErrors) return toast.error('Masih ada masalah konten, cek panel validasi')
        if (mode === 'draft' && !content.trim() && media.length === 0) return toast.error('Konten masih kosong')
        const scheduledAt = mode === 'schedule' ? new Date(when) : new Date()
        if (mode === 'schedule' && scheduledAt.getTime() < Date.now() + 30000) return toast.error('Waktu jadwal harus di masa depan')

        setSubmitting(true)
        //target yang sudah terbit tidak diubah
        const oldTargets = new Map((existing?.targets ?? []).map((t) => [t.accountId, t]))
        const targets: PostTarget[] = selected.map((accountId) => {
            const old = oldTargets.get(accountId)
            const contentOverride = customize && overrides[accountId] !== undefined && overrides[accountId] !== content ? overrides[accountId] : undefined
            if (old?.status === 'published') return old
            return { accountId, status: 'pending', contentOverride }
        })
        const firstAcc = allAccounts.find((a) => a.id === selected[0])!
        const post: Post = {
            id: existing?.id ?? uid('post_'),
            profileId: firstAcc.profileId,
            content,
            title: title.trim() || undefined,
            aiGenerated: aiGenerated || undefined,
            privacy: existing?.privacy,
            media,
            targets,
            status: mode === 'draft' ? 'draft' : 'scheduled',
            scheduledAt: mode === 'draft' ? undefined : scheduledAt.toISOString(),
            publishedAt: existing?.publishedAt,
            createdAt: existing?.createdAt ?? new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        }
        savePost(post)

        if (mode === 'now') {
            toast.info('Sedang memposting...')
            navigate('/posts')
            const status = await publishPost(post.id)
            if (status === 'published') toast.success(`Berhasil terbit di ${targets.length} akun`)
            else if (status === 'partial') toast.error('Sebagian akun gagal, lihat detail di daftar post')
            else toast.error('Post gagal terbit, lihat detail di daftar post')
        } else {
            toast.success(mode === 'draft' ? 'Draft disimpan' : `Dijadwalkan ${fmtDateTime(post.scheduledAt)}`)
            navigate('/posts')
        }
        setSubmitting(false)
    }

    if (id && !existing) {
        return <EmptyState icon={<FileText className="size-5" />} title="Post tidak ditemukan" action={<Link to="/compose"><Button variant="primary">Buat post baru</Button></Link>} />
    }

    if (locked && existing) {
        return (
            <div>
                <PageHeader title="Detail post" desc="Post yang sudah terbit tidak bisa diedit, tapi bisa diduplikat." action={
                    <Button variant="primary" icon={<Copy className="size-4" />} onClick={() => {
                        const copy: Post = { ...existing, id: uid('post_'), status: 'draft', targets: existing.targets.map((t) => ({ accountId: t.accountId, status: 'pending', contentOverride: t.contentOverride })), scheduledAt: undefined, publishedAt: undefined, createdAt: new Date().toISOString() }
                        savePost(copy)
                        navigate(`/compose/${copy.id}`)
                    }}>Duplikat</Button>
                } />
                <Card className="p-6">
                    <div className="mb-4 flex items-center gap-3"><StatusBadge status={existing.status} /><span className="muted text-xs">Terbit {fmtDateTime(existing.publishedAt)}</span></div>
                    <p className="text-sm whitespace-pre-wrap">{existing.content}</p>
                    <div className="mt-4 flex flex-wrap gap-2">{existing.media.map((m) => <MediaThumb key={m.id} media={m} className="size-24 rounded-xl" />)}</div>
                    <ul className="mt-6 space-y-2">
                        {existing.targets.map((t) => {
                            const a = allAccounts.find((x) => x.id === t.accountId)
                            return (
                                <li key={t.accountId} className="flex items-center gap-3 rounded-xl bg-zinc-50 p-3 text-sm dark:bg-zinc-800/50">
                                    {a ? <AccountAvatar account={a} size="sm" /> : null}
                                    <span className="flex-1 font-semibold">{a?.handle ?? 'Akun terhapus'}</span>
                                    {t.url && <a href={t.url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-brand-600">Buka post</a>}
                                </li>
                            )
                        })}
                    </ul>
                </Card>
            </div>
        )
    }

    const minLimit = selectedAccounts.length ? Math.min(...selectedAccounts.map((a) => charLimit(a.platform, media.length > 0))) : 0
    const len = textLength(content)

    return (
        <div>
            <PageHeader title={existing ? 'Edit post' : 'Buat post'} desc="Tulis sekali, kirim ke banyak platform sekaligus." />

            <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
                <div className="space-y-6">
                    <Card className="p-5">
                        <div className="mb-3 flex items-center justify-between">
                            <h2 className="text-sm font-bold">1. Pilih akun</h2>
                            {accounts.length > 0 && (
                                <button className="text-xs font-semibold text-brand-600 dark:text-brand-400" onClick={() => setSelected(selected.length === accounts.length ? [] : accounts.map((a) => a.id))}>
                                    {selected.length === accounts.length ? 'Batal pilih semua' : 'Pilih semua'}
                                </button>
                            )}
                        </div>
                        {accounts.length === 0 ? (
                            <p className="muted text-sm">Belum ada akun di profil ini. <Link to="/accounts" className="font-semibold text-brand-600">Hubungkan akun</Link></p>
                        ) : (
                            <div className="flex flex-wrap gap-2">
                                {accounts.map((a) => {
                                    const on = selected.includes(a.id)
                                    const profile = profiles.find((p) => p.id === a.profileId)
                                    return (
                                        <button
                                            key={a.id}
                                            onClick={() => toggle(a.id)}
                                            className={cn('flex items-center gap-2.5 rounded-xl border py-1.5 pr-3 pl-1.5 text-left transition', on ? 'border-brand-400 bg-brand-50 dark:border-brand-500/60 dark:bg-brand-500/10' : 'border-zinc-200 hover:border-zinc-300 dark:border-zinc-700')}
                                        >
                                            <AccountAvatar account={a} size="sm" />
                                            <span>
                                                <span className="block text-xs font-bold">{a.handle}</span>
                                                <span className="muted block text-[10px]">{profile?.name} · {a.mode === 'live' ? 'Live' : 'Demo'}</span>
                                            </span>
                                            {on && <Check className="size-4 text-brand-500" />}
                                        </button>
                                    )
                                })}
                            </div>
                        )}
                    </Card>

                    <Card className="p-5">
                        <div className="mb-3 flex items-center justify-between">
                            <h2 className="text-sm font-bold">2. Tulis konten</h2>
                            {selectedAccounts.length > 1 && (
                                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold">
                                    <input type="checkbox" checked={customize} onChange={(e) => setCustomize(e.target.checked)} className="accent-brand-500" />
                                    Sesuaikan per platform
                                </label>
                            )}
                        </div>
                        <textarea
                            value={content}
                            onChange={(e) => setContent(e.target.value)}
                            rows={7}
                            placeholder="Apa yang ingin kamu bagikan hari ini?"
                            className="input resize-y text-[15px] leading-relaxed"
                        />
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                            {selectedAccounts.length === 0 && <span className="muted text-xs">{len} karakter</span>}
                            {[...new Set(selectedAccounts.map((a) => a.platform))].map((pl) => {
                                const limit = charLimit(pl, media.length > 0)
                                return (
                                    <Badge key={pl} tone={len > limit ? 'red' : len > limit * 0.9 ? 'amber' : 'zinc'}>
                                        {PLATFORMS[pl].name} {len}/{limit}
                                    </Badge>
                                )
                            })}
                            {minLimit > 0 && len > minLimit && !customize && selectedAccounts.length > 1 && (
                                <button onClick={() => setCustomize(true)} className="text-xs font-semibold text-brand-600 dark:text-brand-400">Terlalu panjang untuk sebagian platform? Sesuaikan per platform</button>
                            )}
                        </div>

                        {customize && selectedAccounts.length > 0 && (
                            <div className="mt-5 space-y-3 rounded-xl bg-zinc-50 p-4 dark:bg-zinc-800/40">
                                <p className="muted text-xs">Kosongkan untuk memakai teks utama.</p>
                                {selectedAccounts.map((a) => (
                                    <div key={a.id}>
                                        <label className="label flex items-center gap-2">{PLATFORMS[a.platform].name} · {a.handle}</label>
                                        <textarea
                                            rows={3}
                                            value={overrides[a.id] ?? ''}
                                            placeholder={content}
                                            onChange={(e) => setOverrides((o) => {
                                                const next = { ...o }
                                                if (e.target.value) next[a.id] = e.target.value
                                                else delete next[a.id]
                                                return next
                                            })}
                                            className="input text-sm"
                                        />
                                    </div>
                                ))}
                            </div>
                        )}

                        <div
                            onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
                            onDragLeave={() => setDragging(false)}
                            onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files) }}
                            className={cn('mt-5 rounded-xl border-2 border-dashed p-4 transition', dragging ? 'border-brand-400 bg-brand-50 dark:bg-brand-500/10' : 'border-zinc-200 dark:border-zinc-700')}
                        >
                            <div className="flex flex-wrap gap-3">
                                {media.map((m) => (
                                    <div key={m.id} className="group relative">
                                        <MediaThumb media={m} className="size-24 rounded-xl" />
                                        <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 text-[9px] text-white">{fileSize(m.size)}</span>
                                        <button onClick={() => removeMedia(m)} className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-zinc-900 text-white opacity-0 transition group-hover:opacity-100" aria-label="Hapus media">
                                            <X className="size-3.5" />
                                        </button>
                                    </div>
                                ))}
                                <button onClick={() => fileRef.current?.click()} disabled={uploading} className="muted flex size-24 flex-col items-center justify-center gap-1 rounded-xl bg-zinc-50 text-xs font-semibold hover:bg-zinc-100 dark:bg-zinc-800/50 dark:hover:bg-zinc-800">
                                    <Upload className="size-5" />
                                    {uploading ? 'Mengunggah' : 'Media'}
                                </button>
                            </div>
                            <p className="muted mt-3 text-xs">Seret gambar atau video ke sini. File disimpan {server ? 'di server Post Now kamu' : 'di browser kamu'}.</p>
                            <input ref={fileRef} type="file" multiple accept="image/*,video/*" hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = '' }} />
                        </div>

                        {hasVideo && (
                            <div className="mt-4 space-y-3 rounded-xl bg-zinc-50 p-4 dark:bg-zinc-800/40">
                                {selectedAccounts.some((a) => a.platform === 'youtube' || a.platform === 'facebook') && (
                                    <div>
                                        <label className="label">Judul video (YouTube, Facebook)</label>
                                        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder={content.split(/\n/).find((l) => l.trim())?.slice(0, 100) || 'Kosongkan untuk memakai baris pertama konten'} className="input" />
                                    </div>
                                )}
                                <label className="flex cursor-pointer items-start gap-2 text-sm">
                                    <input type="checkbox" checked={aiGenerated} onChange={(e) => setAiGenerated(e.target.checked)} className="mt-1 accent-brand-500" />
                                    <span>
                                        <b>Video ini dibuat AI</b>
                                        <span className="muted block text-xs">Diberi label konten AI di YouTube dan TikTok, sesuai aturan kedua platform.</span>
                                    </span>
                                </label>
                            </div>
                        )}
                    </Card>

                    <Card className="p-5">
                        <h2 className="mb-3 text-sm font-bold">3. Kapan diterbitkan?</h2>
                        <div className="grid gap-2 sm:grid-cols-3">
                            {([
                                ['now', 'Sekarang', Send],
                                ['schedule', 'Jadwalkan', CalendarClock],
                                ['draft', 'Simpan draft', FileText],
                            ] as const).map(([value, label, Icon]) => (
                                <button
                                    key={value}
                                    onClick={() => setMode(value)}
                                    className={cn('flex items-center gap-2 rounded-xl border p-3 text-sm font-semibold transition', mode === value ? 'border-brand-400 bg-brand-50 text-brand-700 dark:border-brand-500/60 dark:bg-brand-500/10 dark:text-brand-300' : 'border-zinc-200 dark:border-zinc-700')}
                                >
                                    <Icon className="size-4" />{label}
                                </button>
                            ))}
                        </div>
                        {mode === 'schedule' && (
                            <div className="mt-4 flex flex-wrap items-end gap-3">
                                <div>
                                    <label className="label">Tanggal dan jam</label>
                                    <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="input w-auto" />
                                </div>
                                <Button size="sm" variant="ghost" icon={<Sparkles className="size-3.5 text-brand-500" />} onClick={() => setWhen(toLocalInput(nextSlotDate(slots)))}>
                                    Pakai waktu terbaik
                                </Button>
                            </div>
                        )}
                        {mode === 'schedule' && slots.length > 0 && (
                            <p className="muted mt-3 flex items-center gap-1.5 text-xs">
                                <Lightbulb className="size-3.5" />
                                Engagement tertinggi: {slots.map((s) => `${DAYS[s.day]} ${String(s.hour).padStart(2, '0')}.00`).join(', ')}
                            </p>
                        )}
                        <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-zinc-100 pt-5 dark:border-zinc-800">
                            <Button variant="ghost" onClick={() => navigate(-1)}>Batal</Button>
                            <Button variant="primary" loading={submitting} onClick={submit} icon={mode === 'now' ? <Send className="size-4" /> : mode === 'schedule' ? <CalendarClock className="size-4" /> : <FileText className="size-4" />}>
                                {mode === 'now' ? 'Posting sekarang' : mode === 'schedule' ? 'Jadwalkan' : 'Simpan draft'}
                            </Button>
                        </div>
                    </Card>
                </div>

                <div className="space-y-6 xl:sticky xl:top-6 xl:self-start">
                    <Card className="p-5">
                        <h2 className="mb-3 text-sm font-bold">Preview</h2>
                        {selectedAccounts.length === 0 ? (
                            <p className="muted text-sm">Pilih akun untuk melihat preview.</p>
                        ) : (
                            <>
                                <div className="mb-4 flex flex-wrap gap-1.5">
                                    {selectedAccounts.map((a) => (
                                        <button key={a.id} onClick={() => setActiveTab(a.id)} className={cn('rounded-lg px-2.5 py-1 text-xs font-semibold', previewAccount?.id === a.id ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900' : 'bg-zinc-100 dark:bg-zinc-800')}>
                                            {PLATFORMS[a.platform].name}
                                        </button>
                                    ))}
                                </div>
                                {previewAccount && <PostPreview account={previewAccount} text={textFor(previewAccount.id)} media={media} />}
                            </>
                        )}
                    </Card>

                    <Card className="p-5">
                        <h2 className="mb-3 text-sm font-bold">Validasi</h2>
                        {issues.length === 0 && <p className="muted text-sm">Belum ada akun dipilih.</p>}
                        <ul className="space-y-2">
                            {issues.map(({ account, errors }) => (
                                <li key={account.id} className="rounded-xl bg-zinc-50 p-3 dark:bg-zinc-800/40">
                                    <div className="flex items-center gap-2 text-xs font-bold">
                                        {errors.length ? <TriangleExclamationPoint className="size-4 text-red-500" /> : <Check className="size-4 text-emerald-500" />}
                                        {PLATFORMS[account.platform].name} · {account.handle}
                                    </div>
                                    {errors.map((e) => <p key={e} className="mt-1 pl-6 text-xs text-red-600 dark:text-red-400">{e}</p>)}
                                    {!errors.length && account.mode === 'demo' && <p className="muted mt-1 pl-6 text-[11px]">Mode demo: posting disimulasikan. {PLATFORMS[account.platform].liveNote}</p>}
                                </li>
                            ))}
                        </ul>
                    </Card>

                    {existing && (
                        <Button variant="danger" className="w-full" icon={<Trash className="size-4" />} onClick={() => {
                            if (!confirm('Hapus post ini?')) return
                            useStore.getState().deletePost(existing.id)
                            toast.success('Post dihapus')
                            navigate('/posts')
                        }}>Hapus post</Button>
                    )}
                </div>
            </div>
        </div>
    )
}
