import { useState } from 'react'
import { Check, Cloud, Copy, Laptop, Plug, Server, Sparkles, Unplug } from 'lucide-react'
import { useStore } from '../lib/store'
import { connectServer, disconnectServer } from '../lib/sync'
import { toast } from '../lib/toast'
import { errorText } from '../lib/utils'
import { Badge, Button, Card, PageHeader } from '../components/ui'

function CopyBox({ label, value }: { label: string; value: string }) {
    const [copied, setCopied] = useState(false)
    return (
        <div>
            <p className="label">{label}</p>
            <div className="relative">
                <pre className="overflow-x-auto rounded-xl bg-zinc-900 p-3 pr-12 text-xs leading-relaxed text-zinc-100 scroll-thin">{value}</pre>
                <button
                    onClick={() => {
                        navigator.clipboard.writeText(value)
                        setCopied(true)
                        setTimeout(() => setCopied(false), 1500)
                    }}
                    className="absolute top-2 right-2 rounded-lg bg-zinc-700 p-1.5 text-white hover:bg-zinc-600"
                    aria-label="Salin"
                >
                    {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                </button>
            </div>
        </div>
    )
}

export default function Connect() {
    const server = useStore((s) => s.server)
    const syncStatus = useStore((s) => s.syncStatus)
    const syncError = useStore((s) => s.syncError)
    const version = useStore((s) => s.serverVersion)
    const [url, setUrl] = useState(server?.url ?? '')
    const [key, setKey] = useState(server?.key ?? '')
    const [loading, setLoading] = useState(false)

    async function connect() {
        if (!url.trim() || !key.trim()) return toast.error('Isi alamat server dan API key')
        setLoading(true)
        try {
            const cfg = { url: url.trim().replace(/\/$/, ''), key: key.trim() }
            const r = await connectServer(cfg)
            if (r.how === 'download') toast.success('Tersambung. Data diambil dari server.')
            else toast.success(`Tersambung. Data browser dikirim ke server${r.uploaded ? `, termasuk ${r.uploaded} file media` : ''}.`)
            if (r.failed) toast.error(`${r.failed} file media tidak ditemukan di browser dan tidak ikut terkirim`)
        } catch (e) {
            toast.error('Gagal tersambung: ' + errorText(e))
        } finally {
            setLoading(false)
        }
    }

    const mcpUrl = server ? `${server.url}/mcp` : 'https://post-now-api.NAMAKAMU.workers.dev/mcp'
    const apiKey = server?.key ?? 'API_KEY_KAMU'

    return (
        <div className="max-w-4xl">
            <PageHeader title="Server & AI" desc="Sambungkan Post Now ke server supaya jadwal tetap jalan saat browser ditutup, dan supaya AI bisa mengelola post lewat MCP." />

            <div className="mb-6 grid gap-4 md:grid-cols-2">
                <Card className={`p-5 ${!server ? 'ring-2 ring-brand-400' : ''}`}>
                    <Laptop className="size-5 text-zinc-400" />
                    <p className="mt-3 font-bold">Mode lokal</p>
                    <p className="muted mt-1 text-sm">Data hanya di browser ini. Post terjadwal terbit selama tab terbuka. Tanpa AI.</p>
                </Card>
                <Card className={`p-5 ${server ? 'ring-2 ring-brand-400' : ''}`}>
                    <Cloud className="size-5 text-brand-500" />
                    <p className="mt-3 font-bold">Mode server</p>
                    <p className="muted mt-1 text-sm">Data di server Cloudflare kamu sendiri (gratis). Cron memposting tiap menit, bisa dibuka dari banyak perangkat, dan AI bisa terhubung lewat MCP.</p>
                </Card>
            </div>

            <Card className="mb-6 p-5">
                <div className="mb-4 flex items-center justify-between">
                    <h2 className="flex items-center gap-2 font-bold"><Server className="size-4" />Koneksi server</h2>
                    {server ? (
                        <Badge tone={syncStatus === 'error' ? 'red' : 'green'}>{syncStatus === 'error' ? 'Error' : syncStatus === 'syncing' ? 'Menyinkronkan' : 'Tersambung'}</Badge>
                    ) : <Badge>Belum tersambung</Badge>}
                </div>
                {server ? (
                    <div className="space-y-3">
                        <p className="text-sm">Tersambung ke <b className="break-all">{server.url}</b> · versi data {version}</p>
                        {syncError && syncStatus === 'error' && <p className="text-sm text-red-600 dark:text-red-400">{syncError}</p>}
                        <Button variant="danger" icon={<Unplug className="size-4" />} onClick={() => {
                            if (!confirm('Putuskan dari server? Data terakhir tetap tersimpan di browser.')) return
                            disconnectServer()
                            toast.info('Kembali ke mode lokal')
                        }}>Putuskan</Button>
                    </div>
                ) : (
                    <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                        <div>
                            <label className="label">Alamat server</label>
                            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://post-now-api.namakamu.workers.dev" className="input" />
                        </div>
                        <div>
                            <label className="label">API key</label>
                            <input value={key} onChange={(e) => setKey(e.target.value)} type="password" placeholder="kunci rahasia server" className="input" />
                        </div>
                        <Button variant="primary" loading={loading} icon={<Plug className="size-4" />} onClick={connect}>Sambungkan</Button>
                        <p className="muted text-xs sm:col-span-3">Kalau server masih kosong, data di browser ini dikirim ke server. Kalau sudah ada isinya, data server yang dipakai. Cara membuat server ada di README.</p>
                    </div>
                )}
            </Card>

            <Card className="p-5">
                <h2 className="mb-1 flex items-center gap-2 font-bold"><Sparkles className="size-4 text-brand-500" />Hubungkan ke AI (MCP)</h2>
                <p className="muted mb-5 text-sm">
                    Setelah server jalan, AI bisa membuat, menjadwalkan, dan memposting konten, melihat analitik, dan membalas inbox.
                    Contoh perintah ke AI: <i>"Jadwalkan post promo besok jam 7 malam ke semua akun Kopi Senja."</i>
                </p>
                <div className="space-y-4">
                    <CopyBox label="Claude Code (terminal)" value={`claude mcp add --transport http post-now ${mcpUrl} --header "Authorization: Bearer ${apiKey}"`} />
                    <CopyBox label="Claude.ai / Claude Desktop: Settings > Connectors > Add custom connector" value={`${mcpUrl}?key=${apiKey}`} />
                    <CopyBox label="Cursor, VS Code, dan klien MCP lain (mcp.json)" value={JSON.stringify({ mcpServers: { 'post-now': { url: mcpUrl, headers: { Authorization: `Bearer ${apiKey}` } } } }, null, 2)} />
                </div>
                <p className="muted mt-4 text-xs">Tools yang tersedia: get_overview, list_accounts, connect_account, validate_post, create_post, list_posts, update_post, publish_post, retry_failed_posts, delete_post, get_analytics, best_time_to_post, list_inbox, reply_inbox, dan lainnya. Jaga API key, siapa pun yang memegangnya bisa memposting atas nama akun kamu.</p>
            </Card>
        </div>
    )
}
