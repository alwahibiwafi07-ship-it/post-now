import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, Inbox as InboxIcon, MessagesSquare, RefreshCw, Send } from 'lucide-react'
import { useScoped, useStore } from '../lib/store'
import { adapters } from '../lib/adapters'
import { syncBlueskyInbox } from '../lib/publisher'
import { timeAgo, fmtTime } from '../lib/date'
import { toast } from '../lib/toast'
import { cn, errorText } from '../lib/utils'
import { Badge, Button, Card, EmptyState, PageHeader, Tabs } from '../components/ui'
import { AccountAvatar } from '../components/PlatformBadge'

type Filter = 'all' | 'dm' | 'comment' | 'mention'

const kindLabel = { dm: 'Pesan', comment: 'Komentar', mention: 'Mention' }

const AUTO_REPLIES = ['Siap, terima kasih infonya!', 'Oke kak, ditunggu ya 🙏', 'Mantap, makasih sudah dibalas cepat.', 'Baik, nanti saya kabari lagi.']

export default function Inbox() {
    const { conversations, accounts } = useScoped()
    const addMessage = useStore((s) => s.addMessage)
    const markRead = useStore((s) => s.markRead)
    const [filter, setFilter] = useState<Filter>('all')
    const [activeId, setActiveId] = useState<string | null>(null)
    const [text, setText] = useState('')
    const [sending, setSending] = useState(false)
    const [syncing, setSyncing] = useState(false)
    const endRef = useRef<HTMLDivElement>(null)
    const accById = new Map(accounts.map((a) => [a.id, a]))

    const list = conversations
        .filter((c) => filter === 'all' || c.kind === filter)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    const active = conversations.find((c) => c.id === activeId)
    const activeAcc = active ? accById.get(active.accountId) : undefined
    const hasBsky = accounts.some((a) => a.platform === 'bluesky' && a.mode === 'live')

    useEffect(() => {
        if (active?.unread) markRead(active.id)
        endRef.current?.scrollIntoView({ behavior: 'smooth' })
    }, [activeId, active?.messages.length])

    async function send() {
        if (!active || !activeAcc || !text.trim()) return
        setSending(true)
        try {
            if (activeAcc.mode === 'live' && activeAcc.platform === 'bluesky') {
                await adapters.bluesky.reply(activeAcc, active, text.trim())
            }
            addMessage(active.id, { from: 'me', text: text.trim() })
            setText('')
            //akun demo: lawan bicara membalas otomatis
            if (activeAcc.mode === 'demo' && active.kind === 'dm') {
                const id = active.id
                setTimeout(() => addMessage(id, { from: 'them', text: AUTO_REPLIES[Math.floor(Math.random() * AUTO_REPLIES.length)] }), 2500)
            }
        } catch (e) {
            toast.error('Gagal membalas: ' + errorText(e))
        } finally {
            setSending(false)
        }
    }

    async function sync() {
        setSyncing(true)
        try {
            const r = await syncBlueskyInbox()
            toast.success(`${r.total} percakapan diambil dari ${r.accounts} akun Bluesky`)
        } catch (e) {
            toast.error('Gagal sinkron: ' + errorText(e))
        } finally {
            setSyncing(false)
        }
    }

    return (
        <div>
            <PageHeader
                title="Inbox"
                desc="Pesan, komentar, dan mention dari semua akun di satu tempat."
                action={hasBsky && <Button loading={syncing} icon={<RefreshCw className="size-4" />} onClick={sync}>Sinkron Bluesky</Button>}
            />
            <Card className="grid h-[calc(100vh-220px)] min-h-120 grid-cols-1 overflow-hidden md:grid-cols-[320px_1fr]">
                <div className={cn('flex min-h-0 min-w-0 flex-col border-r border-zinc-100 dark:border-zinc-800', active && 'hidden md:flex')}>
                    <div className="border-b border-zinc-100 p-3 dark:border-zinc-800">
                        <Tabs<Filter> value={filter} onChange={setFilter} items={[
                            { value: 'all', label: 'Semua' },
                            { value: 'dm', label: 'Pesan' },
                            { value: 'comment', label: 'Komentar' },
                            { value: 'mention', label: 'Mention' },
                        ]} />
                    </div>
                    <ul className="flex-1 overflow-y-auto scroll-thin">
                        {list.length === 0 && <EmptyState icon={<InboxIcon className="size-5" />} title="Inbox kosong" />}
                        {list.map((c) => {
                            const acc = accById.get(c.accountId)
                            const last = c.messages[c.messages.length - 1]
                            return (
                                <li key={c.id}>
                                    <button onClick={() => setActiveId(c.id)} className={cn('flex w-full gap-3 border-b border-zinc-100 p-3.5 text-left transition dark:border-zinc-800', activeId === c.id ? 'bg-brand-50/60 dark:bg-brand-500/10' : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40')}>
                                        {acc && <AccountAvatar account={{ ...acc, name: c.participant }} size="sm" />}
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-2">
                                                <p className={cn('flex-1 truncate text-sm', c.unread ? 'font-bold' : 'font-semibold')}>{c.participant}</p>
                                                <span className="muted text-[10px]">{timeAgo(c.updatedAt)}</span>
                                            </div>
                                            <p className={cn('truncate text-xs', c.unread ? 'text-zinc-800 dark:text-zinc-200' : 'muted')}>{last?.from === 'me' && 'Kamu: '}{last?.text}</p>
                                            <div className="mt-1 flex items-center gap-1.5">
                                                <Badge>{kindLabel[c.kind]}</Badge>
                                                <span className="muted truncate text-[10px]">via {acc?.handle}</span>
                                                {c.unread && <span className="ml-auto size-2 rounded-full bg-brand-500" />}
                                            </div>
                                        </div>
                                    </button>
                                </li>
                            )
                        })}
                    </ul>
                </div>

                <div className={cn('flex min-h-0 min-w-0 flex-col', !active && 'hidden md:flex')}>
                    {!active || !activeAcc ? (
                        <div className="flex flex-1 items-center justify-center">
                            <EmptyState icon={<MessagesSquare className="size-5" />} title="Pilih percakapan" desc="Balas pesan dan komentar langsung dari sini." />
                        </div>
                    ) : (
                        <>
                            <div className="flex items-center gap-3 border-b border-zinc-100 p-4 dark:border-zinc-800">
                                <button className="md:hidden" onClick={() => setActiveId(null)} aria-label="Kembali"><ChevronLeft className="size-5" /></button>
                                <div className="min-w-0 flex-1">
                                    <p className="truncate font-bold">{active.participant} <span className="muted text-xs font-normal">{active.participantHandle}</span></p>
                                    <p className="muted truncate text-xs">{kindLabel[active.kind]} di {activeAcc.handle}{active.subject && ` · "${active.subject}"`}</p>
                                </div>
                                {activeAcc.mode === 'demo' && <Badge>Demo</Badge>}
                            </div>
                            <div className="flex-1 space-y-3 overflow-y-auto bg-zinc-50/50 p-4 scroll-thin dark:bg-zinc-950/30">
                                {active.messages.map((m) => (
                                    <div key={m.id} className={cn('flex', m.from === 'me' && 'justify-end')}>
                                        <div className={cn('max-w-[75%] rounded-2xl px-3.5 py-2 text-sm', m.from === 'me' ? 'rounded-br-md bg-brand-500 text-white' : 'rounded-bl-md bg-white shadow-sm dark:bg-zinc-800')}>
                                            <p className="whitespace-pre-wrap">{m.text}</p>
                                            <p className={cn('mt-0.5 text-right text-[10px]', m.from === 'me' ? 'text-white/70' : 'muted')}>{fmtTime(m.at)}</p>
                                        </div>
                                    </div>
                                ))}
                                <div ref={endRef} />
                            </div>
                            <form onSubmit={(e) => { e.preventDefault(); send() }} className="flex gap-2 border-t border-zinc-100 p-3 dark:border-zinc-800">
                                <input value={text} onChange={(e) => setText(e.target.value)} placeholder={active.kind === 'dm' ? 'Tulis balasan...' : 'Balas komentar...'} className="input" />
                                <Button variant="primary" loading={sending} icon={<Send className="size-4" />} type="submit" disabled={!text.trim()}>Kirim</Button>
                            </form>
                        </>
                    )}
                </div>
            </Card>
        </div>
    )
}
