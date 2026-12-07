import { useState } from 'react'
import { Layers, Pencil, Plus, Trash } from 'lucide-react'
import { useStore } from '../lib/store'
import { toast } from '../lib/toast'
import type { Profile } from '../lib/types'
import { Button, Card, EmptyState, Modal, PageHeader } from '../components/ui'
import { PlatformBadge } from '../components/PlatformBadge'

const COLORS = ['#f2552c', '#0ea5e9', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899', '#14b8a6', '#64748b']

export default function Profiles() {
    const profiles = useStore((s) => s.profiles)
    const accounts = useStore((s) => s.accounts)
    const posts = useStore((s) => s.posts)
    const activeProfileId = useStore((s) => s.activeProfileId)
    const { addProfile, updateProfile, deleteProfile, setActiveProfile } = useStore.getState()
    const [editing, setEditing] = useState<Profile | 'new' | null>(null)
    const [name, setName] = useState('')
    const [color, setColor] = useState(COLORS[0])

    function openEdit(p: Profile | 'new') {
        setEditing(p)
        setName(p === 'new' ? '' : p.name)
        setColor(p === 'new' ? COLORS[profiles.length % COLORS.length] : p.color)
    }

    function save() {
        if (!name.trim()) return toast.error('Nama profil wajib diisi')
        if (editing === 'new') {
            const p = addProfile(name.trim(), color)
            toast.success(`Profil ${p.name} dibuat`)
        } else if (editing) {
            updateProfile(editing.id, { name: name.trim(), color })
            toast.success('Profil diperbarui')
        }
        setEditing(null)
    }

    return (
        <div>
            <PageHeader
                title="Profil"
                desc="Profil mengelompokkan akun, cocok untuk memisahkan brand pribadi dan klien."
                action={<Button variant="primary" icon={<Plus className="size-4" />} onClick={() => openEdit('new')}>Profil baru</Button>}
            />

            {profiles.length === 0 ? (
                <Card><EmptyState icon={<Layers className="size-5" />} title="Belum ada profil" action={<Button variant="primary" onClick={() => openEdit('new')}>Buat profil</Button>} /></Card>
            ) : (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {profiles.map((p) => {
                        const accs = accounts.filter((a) => a.profileId === p.id)
                        const ps = posts.filter((x) => x.profileId === p.id)
                        return (
                            <Card key={p.id} className="overflow-hidden">
                                <div className="h-2" style={{ background: p.color }} />
                                <div className="p-5">
                                    <div className="flex items-start justify-between gap-3">
                                        <div>
                                            <p className="text-lg font-bold">{p.name}</p>
                                            <p className="muted text-xs">{accs.length} akun · {ps.length} post · {ps.filter((x) => x.status === 'scheduled').length} terjadwal</p>
                                        </div>
                                        <div className="flex gap-1">
                                            <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => openEdit(p)} title="Edit" />
                                            <Button size="sm" variant="ghost" icon={<Trash className="size-3.5" />} title="Hapus" onClick={() => {
                                                if (profiles.length === 1) return toast.error('Minimal harus ada satu profil')
                                                if (!confirm(`Hapus profil ${p.name}? Semua akun dan post di dalamnya ikut terhapus.`)) return
                                                deleteProfile(p.id)
                                                toast.success('Profil dihapus')
                                            }} />
                                        </div>
                                    </div>
                                    <div className="mt-4 flex flex-wrap gap-1.5">
                                        {accs.length === 0 && <span className="muted text-xs">Belum ada akun</span>}
                                        {accs.map((a) => <PlatformBadge key={a.id} platform={a.platform} />)}
                                    </div>
                                    <Button size="sm" className="mt-5 w-full" variant={activeProfileId === p.id ? 'primary' : 'secondary'} onClick={() => setActiveProfile(p.id)}>
                                        {activeProfileId === p.id ? 'Sedang aktif' : 'Jadikan profil aktif'}
                                    </Button>
                                </div>
                            </Card>
                        )
                    })}
                </div>
            )}

            <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Profil baru' : 'Edit profil'}>
                <div className="space-y-4">
                    <div>
                        <label className="label">Nama profil</label>
                        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Misal: Brand Klien A" className="input" autoFocus onKeyDown={(e) => e.key === 'Enter' && save()} />
                    </div>
                    <div>
                        <label className="label">Warna</label>
                        <div className="flex flex-wrap gap-2">
                            {COLORS.map((c) => (
                                <button key={c} onClick={() => setColor(c)} className={`size-8 rounded-full transition ${color === c ? 'ring-4 ring-zinc-300 dark:ring-zinc-600' : ''}`} style={{ background: c }} aria-label={c} />
                            ))}
                        </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                        <Button variant="ghost" onClick={() => setEditing(null)}>Batal</Button>
                        <Button variant="primary" onClick={save}>Simpan</Button>
                    </div>
                </div>
            </Modal>
        </div>
    )
}
