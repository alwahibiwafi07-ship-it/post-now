import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import {
    AtSign, CalendarDays, ChartColumn, CircleCheck, CircleX, Inbox, Info, Layers, LayoutDashboard, ListTodo, Menu, Moon, Send, Settings, Sparkles, SquarePen, Sun, X,
} from 'lucide-react'
import { useStore } from '../lib/store'
import { useScheduler } from '../lib/publisher'
import { useSync } from '../lib/sync'
import { useToasts } from '../lib/toast'
import { cn } from '../lib/utils'

const nav = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/compose', label: 'Buat Post', icon: SquarePen },
    { to: '/posts', label: 'Semua Post', icon: ListTodo },
    { to: '/calendar', label: 'Kalender', icon: CalendarDays },
    { to: '/inbox', label: 'Inbox', icon: Inbox },
    { to: '/analytics', label: 'Analitik', icon: ChartColumn },
    { to: '/accounts', label: 'Akun', icon: AtSign },
    { to: '/profiles', label: 'Profil', icon: Layers },
    { to: '/connect', label: 'Server & AI', icon: Sparkles },
    { to: '/settings', label: 'Pengaturan', icon: Settings },
]

export function Logo() {
    return (
        <Link to="/" className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-brand-500 text-white shadow-lg shadow-brand-500/30">
                <Send className="size-4.5 -rotate-12" />
            </span>
            <span className="text-lg font-extrabold tracking-tight">Post<span className="text-brand-500">Now</span></span>
        </Link>
    )
}

function useTheme() {
    const theme = useStore((s) => s.settings.theme)
    useEffect(() => {
        const media = window.matchMedia('(prefers-color-scheme: dark)')
        const apply = () => document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && media.matches))
        apply()
        media.addEventListener('change', apply)
        return () => media.removeEventListener('change', apply)
    }, [theme])
}

function ProfileSwitcher() {
    const profiles = useStore((s) => s.profiles)
    const active = useStore((s) => s.activeProfileId)
    const setActive = useStore((s) => s.setActiveProfile)
    const current = profiles.find((p) => p.id === active)
    return (
        <div className="relative">
            <label className="label px-1">Profil aktif</label>
            <div className="relative">
                <span className="absolute top-1/2 left-3 size-2.5 -translate-y-1/2 rounded-full" style={{ background: current?.color ?? '#a1a1aa' }} />
                <select value={active} onChange={(e) => setActive(e.target.value)} className="input appearance-none pl-8 font-semibold">
                    <option value="all">Semua profil</option>
                    {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
            </div>
        </div>
    )
}

function Toaster() {
    const toasts = useToasts((s) => s.toasts)
    const remove = useToasts((s) => s.remove)
    const icons = { success: <CircleCheck className="size-5 text-emerald-500" />, error: <CircleX className="size-5 text-red-500" />, info: <Info className="size-5 text-sky-500" /> }
    return (
        <div className="fixed right-4 bottom-4 z-[60] flex w-80 flex-col gap-2">
            {toasts.map((t) => (
                <div key={t.id} className="card animate-pop flex items-start gap-3 p-3.5 shadow-xl">
                    {icons[t.kind]}
                    <p className="flex-1 text-sm">{t.text}</p>
                    <button onClick={() => remove(t.id)} className="muted"><X className="size-4" /></button>
                </div>
            ))}
        </div>
    )
}

export default function Layout() {
    useTheme()
    useScheduler()
    useSync()
    const server = useStore((s) => s.server)
    const syncStatus = useStore((s) => s.syncStatus)
    const [open, setOpen] = useState(false)
    const location = useLocation()
    const unread = useStore((s) => s.conversations.filter((c) => c.unread).length)
    const failed = useStore((s) => s.posts.filter((p) => p.status === 'failed' || p.status === 'partial').length)
    const theme = useStore((s) => s.settings.theme)
    const updateSettings = useStore((s) => s.updateSettings)
    const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)

    useEffect(() => {
        setOpen(false)
        window.scrollTo(0, 0)
    }, [location.pathname])

    const sidebar = (
        <div className="flex h-full flex-col gap-6 p-5">
            <Logo />
            <ProfileSwitcher />
            <nav className="flex flex-1 flex-col gap-0.5">
                {nav.map((n) => (
                    <NavLink
                        key={n.to}
                        to={n.to}
                        end={n.end}
                        className={({ isActive }) => cn(
                            'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition',
                            isActive ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300' : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800/60',
                        )}
                    >
                        <n.icon className="size-4.5" />
                        <span className="flex-1">{n.label}</span>
                        {n.to === '/inbox' && unread > 0 && <span className="rounded-full bg-brand-500 px-1.5 text-[10px] text-white">{unread}</span>}
                        {n.to === '/posts' && failed > 0 && <span className="rounded-full bg-red-500 px-1.5 text-[10px] text-white">{failed}</span>}
                    </NavLink>
                ))}
            </nav>
            <div className="flex items-center justify-between rounded-xl bg-zinc-100 p-3 text-xs dark:bg-zinc-800/60">
                <Link to="/connect" className="muted flex items-center gap-2" title={server?.url}>
                    <span className={cn('size-2 rounded-full', !server ? 'bg-zinc-400' : syncStatus === 'error' ? 'bg-red-500' : 'bg-emerald-500')} />
                    {!server ? 'Mode lokal' : syncStatus === 'error' ? 'Server error' : 'Server tersambung'}
                </Link>
                <button
                    onClick={() => updateSettings({ theme: dark ? 'light' : 'dark' })}
                    className="rounded-lg p-1.5 hover:bg-white dark:hover:bg-zinc-700"
                    title={`Tema: ${theme}`}
                >
                    {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
                </button>
            </div>
            {/* halaman statis, wajib ada untuk pendaftaran aplikasi tiktok, google, meta */}
            <div className="muted -mt-3 flex justify-center gap-3 text-[11px]">
                <a href={`${import.meta.env.BASE_URL}privacy.html`} className="hover:text-brand-500">Kebijakan Privasi</a>
                <span>·</span>
                <a href={`${import.meta.env.BASE_URL}terms.html`} className="hover:text-brand-500">Ketentuan Layanan</a>
            </div>
        </div>
    )

    return (
        <div className="min-h-screen lg:pl-64">
            <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-zinc-200 bg-white lg:block dark:border-zinc-800 dark:bg-zinc-900/60">{sidebar}</aside>

            <header className="sticky top-0 z-30 flex items-center justify-between border-b border-zinc-200 bg-white/80 px-4 py-3 backdrop-blur lg:hidden dark:border-zinc-800 dark:bg-zinc-950/80">
                <Logo />
                <button onClick={() => setOpen(true)} className="rounded-lg p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800" aria-label="Menu">
                    <Menu className="size-5" />
                </button>
            </header>

            {open && (
                <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setOpen(false)}>
                    <div className="absolute inset-0 bg-zinc-950/50" />
                    <aside className="animate-pop absolute inset-y-0 left-0 w-72 overflow-y-auto bg-white dark:bg-zinc-900" onClick={(e) => e.stopPropagation()}>{sidebar}</aside>
                </div>
            )}

            <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
                <Outlet />
            </main>
            <Toaster />
        </div>
    )
}
