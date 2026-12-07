import { useRef, type ReactNode } from 'react'
import { Download, Monitor, Moon, RotateCcw, Sun, Trash, Upload } from 'lucide-react'
import { useStore, type AppData } from '../lib/store'
import { toast } from '../lib/toast'
import { cn } from '../lib/utils'
import { Button, Card, PageHeader } from '../components/ui'

function Row({ title, desc, children }: { title: string; desc: string; children: ReactNode }) {
    return (
        <div className="flex flex-col gap-3 border-b border-zinc-100 p-5 last:border-0 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800">
            <div>
                <p className="text-sm font-bold">{title}</p>
                <p className="muted mt-0.5 max-w-md text-xs">{desc}</p>
            </div>
            <div className="shrink-0">{children}</div>
        </div>
    )
}

export default function SettingsPage() {
    const settings = useStore((s) => s.settings)
    const updateSettings = useStore((s) => s.updateSettings)
    const fileRef = useRef<HTMLInputElement>(null)

    function exportData() {
        const s = useStore.getState()
        const data: AppData = { profiles: s.profiles, accounts: s.accounts, posts: s.posts, conversations: s.conversations, activity: s.activity }
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = `post-now-backup-${new Date().toISOString().slice(0, 10)}.json`
        a.click()
        URL.revokeObjectURL(a.href)
        toast.success('Backup diunduh')
    }

    async function importData(file: File) {
        try {
            const data = JSON.parse(await file.text()) as AppData
            if (!Array.isArray(data.profiles) || !Array.isArray(data.posts) || !Array.isArray(data.accounts)) throw new Error()
            useStore.getState().importData({ ...data, conversations: data.conversations ?? [], activity: data.activity ?? [] })
            toast.success('Data berhasil dipulihkan')
        } catch {
            toast.error('File backup tidak valid')
        }
    }

    return (
        <div className="max-w-3xl">
            <PageHeader title="Pengaturan" desc="Semua data tersimpan di browser ini, tanpa akun dan tanpa server." />

            <Card className="mb-6">
                <Row title="Tema" desc="Pilih tampilan terang, gelap, atau ikuti sistem.">
                    <div className="flex gap-1 rounded-xl bg-zinc-100 p-1 dark:bg-zinc-800">
                        {([['light', Sun, 'Terang'], ['dark', Moon, 'Gelap'], ['system', Monitor, 'Sistem']] as const).map(([v, Icon, l]) => (
                            <button key={v} onClick={() => updateSettings({ theme: v })} className={cn('flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold', settings.theme === v ? 'bg-white shadow-sm dark:bg-zinc-700' : 'muted')}>
                                <Icon className="size-3.5" />{l}
                            </button>
                        ))}
                    </div>
                </Row>
                <Row title="Penjadwal otomatis" desc="Post terjadwal diterbitkan otomatis selama tab Post Now terbuka. Kalau tab ditutup, post yang terlewat langsung diproses saat dibuka lagi.">
                    <button
                        onClick={() => updateSettings({ autoPublish: !settings.autoPublish })}
                        className={cn('relative h-6 w-11 rounded-full transition', settings.autoPublish ? 'bg-brand-500' : 'bg-zinc-300 dark:bg-zinc-700')}
                        aria-label="Penjadwal otomatis"
                    >
                        <span className={cn('absolute top-0.5 size-5 rounded-full bg-white shadow transition', settings.autoPublish ? 'left-5.5' : 'left-0.5')} />
                    </button>
                </Row>
                <Row title="Peluang gagal akun demo" desc="Simulasi error di akun demo supaya fitur coba ulang bisa dicoba.">
                    <div className="flex items-center gap-3">
                        <input type="range" min={0} max={0.5} step={0.01} value={settings.demoFailRate} onChange={(e) => updateSettings({ demoFailRate: Number(e.target.value) })} className="accent-brand-500" />
                        <span className="w-10 text-right text-sm font-bold">{Math.round(settings.demoFailRate * 100)}%</span>
                    </div>
                </Row>
            </Card>

            <Card>
                <Row title="Backup data" desc="Unduh semua profil, akun, dan post sebagai JSON. File berisi token akun live, simpan baik-baik. Media tidak ikut di-backup.">
                    <Button icon={<Download className="size-4" />} onClick={exportData}>Unduh backup</Button>
                </Row>
                <Row title="Pulihkan data" desc="Ganti data sekarang dengan isi file backup.">
                    <Button icon={<Upload className="size-4" />} onClick={() => fileRef.current?.click()}>Pilih file</Button>
                    <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => { if (e.target.files?.[0]) importData(e.target.files[0]); e.target.value = '' }} />
                </Row>
                <Row title="Muat ulang data contoh" desc="Hapus semua data lalu isi lagi dengan contoh profil, akun demo, dan post.">
                    <Button icon={<RotateCcw className="size-4" />} onClick={() => {
                        if (!confirm('Semua data sekarang akan diganti data contoh. Lanjut?')) return
                        useStore.getState().resetDemo()
                        toast.success('Data contoh dimuat ulang')
                    }}>Reset demo</Button>
                </Row>
                <Row title="Hapus semua data" desc="Mulai dari nol tanpa data contoh. Tidak bisa dibatalkan.">
                    <Button variant="danger" icon={<Trash className="size-4" />} onClick={() => {
                        if (!confirm('Hapus semua data? Tindakan ini tidak bisa dibatalkan.')) return
                        useStore.getState().clearAll()
                        toast.success('Semua data dihapus')
                    }}>Hapus semua</Button>
                </Row>
            </Card>
        </div>
    )
}
