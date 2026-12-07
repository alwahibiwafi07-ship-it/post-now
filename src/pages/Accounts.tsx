import { useState } from 'react'
import { AtSign, ChevronLeft, Plus, RefreshCw, ShieldCheck, Trash, Wifi, Zap } from 'lucide-react'
import { useScoped, useStore } from '../lib/store'
import { PLATFORM_LIST, PLATFORMS } from '../lib/platforms'
import { checkAccount } from '../lib/publisher'
import { verifyLive } from '../lib/adapters'
import { timeAgo } from '../lib/date'
import { toast } from '../lib/toast'
import type { Account, AccountMode, Platform } from '../lib/types'
import { compact, errorText } from '../lib/utils'
import { Badge, Button, Card, EmptyState, Modal, PageHeader } from '../components/ui'
import { AccountAvatar, PlatformBadge } from '../components/PlatformBadge'

function ConnectModal({ open, onClose }: { open: boolean; onClose: () => void }) {
    const profiles = useStore((s) => s.profiles)
    const activeProfileId = useStore((s) => s.activeProfileId)
    const addAccount = useStore((s) => s.addAccount)
    const log = useStore((s) => s.log)
    const [platform, setPlatform] = useState<Platform | null>(null)
    const [mode, setMode] = useState<AccountMode>('live')
    const [profileId, setProfileId] = useState(activeProfileId === 'all' ? profiles[0]?.id : activeProfileId)
    const [creds, setCreds] = useState<Record<string, string>>({})
    const [name, setName] = useState('')
    const [handle, setHandle] = useState('')
    const [loading, setLoading] = useState(false)

    const info = platform ? PLATFORMS[platform] : null

    function close() {
        setPlatform(null)
        setCreds({})
        setName('')
        setHandle('')
        onClose()
    }

    function pick(p: Platform) {
        setPlatform(p)
        setMode(PLATFORMS[p].live ? 'live' : 'demo')
    }

    async function connect() {
        if (!platform || !profileId) return
        setLoading(true)
        try {
            if (mode === 'live') {
                const missing = info!.fields!.filter((f) => !f.label.includes('opsional') && !creds[f.key]?.trim())
                if (missing.length) throw new Error(`${missing[0].label} wajib diisi`)
                const draft = { platform, mode, credentials: creds } as Account
                //cek dulu token beneran jalan sebelum disimpan
                const res = await verifyLive(draft)
                addAccount({ profileId, platform, mode, credentials: creds, ...res, status: 'ok', lastCheckedAt: new Date().toISOString() })
                log('success', `Akun ${info!.name} ${res.handle} terhubung (live)`)
                toast.success(`${res.name} berhasil terhubung`)
            } else {
                if (!name.trim()) throw new Error('Nama akun wajib diisi')
                const h = handle.trim() || '@' + name.toLowerCase().replace(/\s+/g, '')
                addAccount({ profileId, platform, mode, credentials: {}, name: name.trim(), handle: h, followers: Math.floor(500 + Math.random() * 8000), status: 'ok', lastCheckedAt: new Date().toISOString() })
                log('info', `Akun ${info!.name} ${h} terhubung (demo)`)
                toast.success('Akun demo ditambahkan')
            }
            close()
        } catch (e) {
            toast.error('Gagal menghubungkan: ' + errorText(e))
        } finally {
            setLoading(false)
        }
    }

    return (
        <Modal open={open} onClose={close} title={info ? `Hubungkan ${info.name}` : 'Hubungkan akun'} wide>
            {!info ? (
                <>
                    <p className="muted mb-4 text-sm">Platform berlabel <b>Live</b> benar-benar memposting. Platform lain berjalan dalam mode demo karena butuh aplikasi resmi yang lolos review.</p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {PLATFORM_LIST.map((p) => (
                            <button key={p.id} onClick={() => pick(p.id)} className="flex items-center gap-3 rounded-xl border border-zinc-200 p-3 text-left transition hover:border-brand-300 hover:bg-brand-50/40 dark:border-zinc-700 dark:hover:bg-brand-500/5">
                                <PlatformBadge platform={p.id} size="md" />
                                <span>
                                    <span className="block text-sm font-bold">{p.name}</span>
                                    {p.live ? <Badge tone="green"><Zap className="size-3" />Live</Badge> : <Badge>Demo</Badge>}
                                </span>
                            </button>
                        ))}
                    </div>
                </>
            ) : (
                <div className="space-y-4">
                    <button onClick={() => setPlatform(null)} className="muted flex items-center gap-1 text-xs font-semibold"><ChevronLeft className="size-4" />Pilih platform lain</button>

                    <div>
                        <label className="label">Masukkan ke profil</label>
                        <select value={profileId} onChange={(e) => setProfileId(e.target.value)} className="input">
                            {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                    </div>

                    {info.live && (
                        <div className="grid grid-cols-2 gap-2">
                            {(['live', 'demo'] as const).map((m) => (
                                <button key={m} onClick={() => setMode(m)} className={`rounded-xl border p-3 text-left text-sm ${mode === m ? 'border-brand-400 bg-brand-50 dark:border-brand-500/60 dark:bg-brand-500/10' : 'border-zinc-200 dark:border-zinc-700'}`}>
                                    <b>{m === 'live' ? 'Live' : 'Demo'}</b>
                                    <span className="muted block text-xs">{m === 'live' ? 'Posting sungguhan pakai token kamu' : 'Simulasi, tanpa token'}</span>
                                </button>
                            ))}
                        </div>
                    )}

                    {mode === 'live' && info.fields ? (
                        <>
                            {info.fields.map((f) => (
                                <div key={f.key}>
                                    <label className="label">{f.label}</label>
                                    <input
                                        type={f.secret ? 'password' : 'text'}
                                        value={creds[f.key] ?? ''}
                                        placeholder={f.placeholder}
                                        onChange={(e) => setCreds((c) => ({ ...c, [f.key]: e.target.value }))}
                                        className="input"
                                        autoComplete="off"
                                    />
                                    {f.help && <p className="muted mt-1 text-xs">{f.help}</p>}
                                </div>
                            ))}
                            <p className="flex gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                                <ShieldCheck className="size-4 shrink-0" />
                                Token hanya disimpan di browser ini (localStorage) dan dikirim langsung ke {info.name}. Tidak ada server Post Now.
                            </p>
                        </>
                    ) : (
                        <>
                            {!info.live && <p className="rounded-xl bg-zinc-100 p-3 text-xs dark:bg-zinc-800">{info.liveNote} Di Post Now, {info.name} berjalan dalam mode demo: posting, metrik, dan inbox disimulasikan.</p>}
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div>
                                    <label className="label">Nama akun</label>
                                    <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Toko Kopi Kita" className="input" />
                                </div>
                                <div>
                                    <label className="label">Username</label>
                                    <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@tokokopikita" className="input" />
                                </div>
                            </div>
                        </>
                    )}

                    <div className="flex justify-end gap-2 pt-2">
                        <Button variant="ghost" onClick={close}>Batal</Button>
                        <Button variant="primary" loading={loading} onClick={connect} icon={<Wifi className="size-4" />}>Hubungkan</Button>
                    </div>
                </div>
            )}
        </Modal>
    )
}

export default function Accounts() {
    const { accounts } = useScoped()
    const profiles = useStore((s) => s.profiles)
    const updateAccount = useStore((s) => s.updateAccount)
    const deleteAccount = useStore((s) => s.deleteAccount)
    const [open, setOpen] = useState(false)
    const [checking, setChecking] = useState<string | null>(null)

    async function check(a: Account) {
        setChecking(a.id)
        const ok = await checkAccount(a.id)
        setChecking(null)
        if (ok) toast.success(`${a.handle} sehat`)
        else toast.error(`${a.handle} bermasalah, cek token`)
    }

    async function checkAll() {
        setChecking('all')
        const results = await Promise.all(accounts.map((a) => checkAccount(a.id)))
        setChecking(null)
        const bad = results.filter((r) => !r).length
        if (bad) toast.error(`${bad} akun bermasalah`)
        else toast.success('Semua akun sehat')
    }

    const groups = profiles.map((p) => ({ profile: p, list: accounts.filter((a) => a.profileId === p.id) })).filter((g) => g.list.length > 0)

    return (
        <div>
            <PageHeader
                title="Akun media sosial"
                desc="Hubungkan akun lalu kelompokkan ke dalam profil."
                action={
                    <>
                        {accounts.length > 0 && <Button loading={checking === 'all'} icon={<RefreshCw className="size-4" />} onClick={checkAll}>Cek semua</Button>}
                        <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>Hubungkan akun</Button>
                    </>
                }
            />

            {accounts.length === 0 ? (
                <Card><EmptyState icon={<AtSign className="size-5" />} title="Belum ada akun" desc="Hubungkan Bluesky, Mastodon, Telegram, atau Discord untuk posting sungguhan, atau tambahkan akun demo." action={<Button variant="primary" onClick={() => setOpen(true)}>Hubungkan akun</Button>} /></Card>
            ) : (
                <div className="space-y-8">
                    {groups.map(({ profile, list }) => (
                        <section key={profile.id}>
                            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold"><span className="size-2.5 rounded-full" style={{ background: profile.color }} />{profile.name}<span className="muted font-normal">· {list.length} akun</span></h2>
                            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                                {list.map((a) => (
                                    <Card key={a.id} className="p-5">
                                        <div className="flex items-start gap-3">
                                            <AccountAvatar account={a} />
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate font-bold">{a.name}</p>
                                                <p className="muted truncate text-xs">{a.handle}</p>
                                            </div>
                                            {a.mode === 'live' ? <Badge tone="green"><Zap className="size-3" />Live</Badge> : <Badge>Demo</Badge>}
                                        </div>
                                        <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-zinc-50 p-3 text-xs dark:bg-zinc-800/40">
                                            <div><p className="muted">Pengikut</p><p className="font-bold">{a.platform === 'discord' ? '-' : compact(a.followers)}</p></div>
                                            <div>
                                                <p className="muted">Status</p>
                                                <p className={`font-bold ${a.status === 'ok' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}`}>{a.status === 'ok' ? 'Sehat' : 'Bermasalah'}</p>
                                            </div>
                                        </div>
                                        {a.lastError && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{a.lastError}</p>}
                                        <p className="muted mt-2 text-[11px]">Dicek {a.lastCheckedAt ? timeAgo(a.lastCheckedAt) : 'belum pernah'}</p>
                                        <div className="mt-4 flex items-center gap-2">
                                            <select value={a.profileId} onChange={(e) => updateAccount(a.id, { profileId: e.target.value })} className="input h-8 flex-1 py-0 text-xs" title="Pindah profil">
                                                {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                                            </select>
                                            <Button size="sm" variant="ghost" loading={checking === a.id} icon={<RefreshCw className="size-3.5" />} onClick={() => check(a)} title="Cek kesehatan" />
                                            <Button size="sm" variant="ghost" icon={<Trash className="size-3.5" />} title="Putuskan" onClick={() => {
                                                if (!confirm(`Putuskan ${a.handle}? Jadwal yang belum terbit untuk akun ini ikut dihapus.`)) return
                                                deleteAccount(a.id)
                                                toast.success('Akun diputuskan')
                                            }} />
                                        </div>
                                    </Card>
                                ))}
                            </div>
                        </section>
                    ))}
                </div>
            )}
            <ConnectModal key={String(open)} open={open} onClose={() => setOpen(false)} />
        </div>
    )
}
