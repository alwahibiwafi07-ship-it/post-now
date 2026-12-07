import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AtSign, ChevronLeft, Copy, ExternalLink, LogIn, Plus, RefreshCw, Server, ShieldCheck, Trash, Wifi, Zap } from 'lucide-react'
import { useScoped, useStore } from '../lib/store'
import { PLATFORM_LIST, PLATFORMS } from '../lib/platforms'
import { checkAccount, oauthProviders, startOAuth, type OAuthProvider } from '../lib/publisher'
import { pull } from '../lib/sync'
import { verifyLive } from '../lib/adapters'
import { timeAgo } from '../lib/date'
import { toast } from '../lib/toast'
import type { Account, AccountMode, Platform, Privacy } from '../lib/types'
import { compact, errorText } from '../lib/utils'
import { Badge, Button, Card, EmptyState, Modal, PageHeader } from '../components/ui'
import { AccountAvatar, PlatformBadge } from '../components/PlatformBadge'

const copy = (text: string) => navigator.clipboard.writeText(text).then(() => toast.success('Disalin'))

//panduan atau tombol login untuk platform oauth (youtube, tiktok, instagram, facebook)
function OAuthPanel({ platform }: { platform: Platform }) {
    const server = useStore((s) => s.server)
    const info = PLATFORMS[platform]
    const [provider, setProvider] = useState<OAuthProvider | null>(null)
    const [error, setError] = useState('')

    useEffect(() => {
        if (!server) return
        oauthProviders().then((list) => setProvider(list.find((p) => p.platform === platform) ?? null)).catch((e) => setError(errorText(e)))
    }, [server, platform])

    if (!server) {
        return (
            <div className="rounded-xl bg-zinc-100 p-4 text-sm dark:bg-zinc-800">
                <p className="font-bold">Butuh server Post Now</p>
                <p className="muted mt-1 text-xs">{info.name} memakai login resmi (OAuth). Tokennya harus disimpan di server supaya AI dan jadwal bisa memposting walau web ditutup.</p>
                <Link to="/connect" className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-brand-600 dark:text-brand-400"><Server className="size-3.5" />Hubungkan server dulu</Link>
            </div>
        )
    }
    if (error) return <p className="rounded-xl bg-red-50 p-3 text-xs text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>
    if (!provider) return <p className="muted text-sm">Memeriksa server...</p>
    if (!provider.configured) {
        return (
            <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                <p className="text-sm font-bold">Server belum punya kunci aplikasi {provider.name}</p>
                <ol className="list-decimal space-y-2 pl-4">
                    <li>Buat aplikasi di <a href={provider.console} target="_blank" rel="noreferrer" className="font-bold underline">konsol developer {provider.name} <ExternalLink className="inline size-3" /></a>.</li>
                    <li>
                        Daftarkan alamat redirect ini:
                        <button onClick={() => copy(provider.redirect_uri)} className="mt-1 flex w-full items-center gap-2 rounded-lg bg-white/70 px-2 py-1.5 text-left font-mono text-[11px] dark:bg-black/20">
                            <span className="min-w-0 flex-1 break-all">{provider.redirect_uri}</span><Copy className="size-3.5 shrink-0" />
                        </button>
                    </li>
                    <li>
                        Simpan kuncinya di server:
                        {provider.secrets.map((k) => <code key={k} className="mt-1 block rounded-lg bg-white/70 px-2 py-1 font-mono text-[11px] dark:bg-black/20">npx wrangler secret put {k}</code>)}
                    </li>
                    <li>Buka lagi jendela ini. Langkah lengkap ada di README bagian Hubungkan YouTube, TikTok, Instagram, Facebook.</li>
                </ol>
            </div>
        )
    }
    return (
        <div className="space-y-3">
            <p className="flex gap-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
                <ShieldCheck className="size-4 shrink-0" />
                Kamu akan dibawa ke halaman login {info.name}. Token disimpan di server Post Now milikmu, tidak di browser dan tidak terlihat oleh AI.
            </p>
            {info.liveNote && <p className="muted text-xs">{info.liveNote}</p>}
        </div>
    )
}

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
    const server = useStore((s) => s.server)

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
            if (mode === 'live' && info!.oauth) {
                if (!server) throw new Error('Hubungkan server dulu di halaman Server & AI')
                //halaman pindah ke login platform, jadi loading dibiarkan menyala
                await startOAuth(platform, profileId)
                return
            }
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
                    <p className="muted mb-4 text-sm">Platform berlabel <b>Login</b> dan <b>Live</b> benar-benar memposting. <b>Login</b> artinya masuk lewat halaman resmi platform (butuh server Post Now). Platform berlabel <b>Demo</b> hanya simulasi.</p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {PLATFORM_LIST.map((p) => (
                            <button key={p.id} onClick={() => pick(p.id)} className="flex items-center gap-3 rounded-xl border border-zinc-200 p-3 text-left transition hover:border-brand-300 hover:bg-brand-50/40 dark:border-zinc-700 dark:hover:bg-brand-500/5">
                                <PlatformBadge platform={p.id} size="md" />
                                <span>
                                    <span className="block text-sm font-bold">{p.name}</span>
                                    {p.oauth ? <Badge tone="green"><LogIn className="size-3" />Login</Badge> : p.live ? <Badge tone="green"><Zap className="size-3" />Live</Badge> : <Badge>Demo</Badge>}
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
                                    <span className="muted block text-xs">{m === 'demo' ? 'Simulasi, tanpa token' : info.oauth ? 'Login ke akun kamu, posting sungguhan' : 'Posting sungguhan pakai token kamu'}</span>
                                </button>
                            ))}
                        </div>
                    )}

                    {mode === 'live' && info.oauth ? (
                        <OAuthPanel platform={info.id} />
                    ) : mode === 'live' && info.fields ? (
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
                                {server ? `Token disimpan di browser ini dan di server Post Now milikmu, lalu dikirim langsung ke ${info.name}.` : `Token hanya disimpan di browser ini (localStorage) dan dikirim langsung ke ${info.name}.`}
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
                        {mode === 'live' && info.oauth
                            ? <Button variant="primary" loading={loading} disabled={!server} onClick={connect} icon={<LogIn className="size-4" />}>Login dengan {info.name}</Button>
                            : <Button variant="primary" loading={loading} onClick={connect} icon={<Wifi className="size-4" />}>Hubungkan</Button>}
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
    const [params, setParams] = useSearchParams()

    //kembali dari halaman login platform
    useEffect(() => {
        const ok = params.get('connected') as Platform | null
        const err = params.get('oauth_error')
        if (!ok && !err) return
        if (ok) {
            const n = Number(params.get('count') ?? 1)
            toast.success(`${PLATFORMS[ok]?.name ?? ok} terhubung${n > 1 ? ` (${n} akun)` : ''}`)
            pull()
        } else toast.error('Login gagal: ' + err)
        setParams({}, { replace: true })
    }, [params, setParams])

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
                <Card><EmptyState icon={<AtSign className="size-5" />} title="Belum ada akun" desc="Hubungkan YouTube, TikTok, Instagram, Facebook, Bluesky, Mastodon, Telegram, atau Discord untuk posting sungguhan, atau tambahkan akun demo." action={<Button variant="primary" onClick={() => setOpen(true)}>Hubungkan akun</Button>} /></Card>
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
                                        {a.oauth && (a.platform === 'youtube' || a.platform === 'tiktok') && (
                                            <label className="mt-3 flex items-center gap-2 text-xs">
                                                <span className="muted shrink-0">Privasi video</span>
                                                <select value={a.privacy ?? 'public'} onChange={(e) => updateAccount(a.id, { privacy: e.target.value as Privacy })} className="input h-8 flex-1 py-0 text-xs">
                                                    <option value="public">Publik</option>
                                                    <option value="unlisted">{a.platform === 'youtube' ? 'Tidak publik (unlisted)' : 'Hanya pengikut'}</option>
                                                    <option value="private">Pribadi</option>
                                                </select>
                                            </label>
                                        )}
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
