import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { LoaderCircle, X } from 'lucide-react'
import { cn } from '../lib/utils'
import type { PostStatus } from '../lib/types'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: Variant
    size?: 'sm' | 'md'
    loading?: boolean
    icon?: ReactNode
}

const variants: Record<Variant, string> = {
    primary: 'bg-brand-500 text-white hover:bg-brand-600 shadow-sm shadow-brand-500/20',
    secondary: 'border border-zinc-200 bg-white hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800',
    ghost: 'hover:bg-zinc-100 dark:hover:bg-zinc-800',
    danger: 'bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-500/10 dark:text-red-400 dark:hover:bg-red-500/20',
}

export function Button({ variant = 'secondary', size = 'md', loading, icon, className, children, disabled, ...rest }: ButtonProps) {
    return (
        <button
            {...rest}
            disabled={disabled || loading}
            className={cn(
                'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition disabled:cursor-not-allowed disabled:opacity-50',
                size === 'sm' ? 'h-8 px-3 text-xs' : 'h-10 px-4 text-sm',
                variants[variant],
                className,
            )}
        >
            {loading ? <LoaderCircle className="size-4 animate-spin" /> : icon}
            {children}
        </button>
    )
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
    return <div className={cn('card', className)}>{children}</div>
}

export function PageHeader({ title, desc, action }: { title: string; desc?: string; action?: ReactNode }) {
    return (
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
                <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
                {desc && <p className="muted mt-1 text-sm">{desc}</p>}
            </div>
            {action && <div className="flex flex-wrap gap-2">{action}</div>}
        </div>
    )
}

export function Badge({ children, tone = 'zinc', className }: { children: ReactNode; tone?: 'zinc' | 'green' | 'red' | 'amber' | 'blue' | 'brand'; className?: string }) {
    const tones = {
        zinc: 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300',
        green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400',
        red: 'bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400',
        amber: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400',
        blue: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-400',
        brand: 'bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300',
    }
    return <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold', tones[tone], className)}>{children}</span>
}

const statusMap: Record<PostStatus, { label: string; tone: 'zinc' | 'green' | 'red' | 'amber' | 'blue' | 'brand' }> = {
    draft: { label: 'Draft', tone: 'zinc' },
    scheduled: { label: 'Terjadwal', tone: 'blue' },
    publishing: { label: 'Memposting', tone: 'brand' },
    published: { label: 'Terbit', tone: 'green' },
    partial: { label: 'Sebagian', tone: 'amber' },
    failed: { label: 'Gagal', tone: 'red' },
}

export function StatusBadge({ status }: { status: PostStatus }) {
    const s = statusMap[status]
    return <Badge tone={s.tone}>{status === 'publishing' && <LoaderCircle className="size-3 animate-spin" />}{s.label}</Badge>
}

export const statusColor: Record<PostStatus, string> = {
    draft: 'bg-zinc-400',
    scheduled: 'bg-sky-500',
    publishing: 'bg-brand-500',
    published: 'bg-emerald-500',
    partial: 'bg-amber-500',
    failed: 'bg-red-500',
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
    useEffect(() => {
        if (!open) return
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [open, onClose])
    if (!open) return null
    return (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/50 p-4 backdrop-blur-sm sm:items-center" onMouseDown={onClose}>
            <div className={cn('card animate-pop max-h-[90vh] w-full overflow-y-auto p-6 shadow-2xl scroll-thin', wide ? 'max-w-2xl' : 'max-w-md')} onMouseDown={(e) => e.stopPropagation()}>
                <div className="mb-5 flex items-center justify-between">
                    <h2 className="text-lg font-bold">{title}</h2>
                    <button onClick={onClose} className="rounded-lg p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800" aria-label="Tutup">
                        <X className="size-5" />
                    </button>
                </div>
                {children}
            </div>
        </div>
    )
}

export function EmptyState({ icon, title, desc, action }: { icon: ReactNode; title: string; desc?: string; action?: ReactNode }) {
    return (
        <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-500 dark:bg-brand-500/10">{icon}</div>
            <p className="font-bold">{title}</p>
            {desc && <p className="muted mt-1 max-w-sm text-sm">{desc}</p>}
            {action && <div className="mt-5">{action}</div>}
        </div>
    )
}

export function Stat({ label, value, hint, icon }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode }) {
    return (
        <Card className="p-5">
            <div className="flex items-center justify-between">
                <p className="muted text-xs font-semibold">{label}</p>
                {icon && <span className="text-zinc-400">{icon}</span>}
            </div>
            <p className="mt-2 text-2xl font-extrabold tracking-tight">{value}</p>
            {hint && <p className="muted mt-1 text-xs">{hint}</p>}
        </Card>
    )
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string; count?: number }[] }) {
    return (
        <div className="flex gap-1 overflow-x-auto rounded-xl bg-zinc-100 p-1 scroll-thin dark:bg-zinc-900">
            {items.map((it) => (
                <button
                    key={it.value}
                    onClick={() => onChange(it.value)}
                    className={cn(
                        'flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                        value === it.value ? 'bg-white shadow-sm dark:bg-zinc-800' : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200',
                    )}
                >
                    {it.label}
                    {it.count !== undefined && <span className="rounded-full bg-zinc-200 px-1.5 text-[10px] dark:bg-zinc-700">{it.count}</span>}
                </button>
            ))}
        </div>
    )
}
