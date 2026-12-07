import { PLATFORMS } from '../lib/platforms'
import type { Account, Platform } from '../lib/types'
import { cn, hash } from '../lib/utils'

//warna teks hitam untuk latar terang (misal tiktok)
function textOn(hex: string) {
    const n = parseInt(hex.slice(1), 16)
    const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
    return lum > 0.6 ? '#111' : '#fff'
}

const sizes = { xs: 'size-5 text-[8px] rounded-md', sm: 'size-7 text-[10px] rounded-lg', md: 'size-9 text-xs rounded-xl', lg: 'size-12 text-sm rounded-2xl' }

export function PlatformBadge({ platform, size = 'sm', className }: { platform: Platform; size?: keyof typeof sizes; className?: string }) {
    const p = PLATFORMS[platform]
    return (
        <span
            title={p.name}
            className={cn('inline-grid shrink-0 place-items-center font-extrabold tracking-tight dark:outline dark:outline-white/15', sizes[size], className)}
            style={{ background: p.color, color: textOn(p.color) }}
        >
            {p.short}
        </span>
    )
}

export function AccountAvatar({ account, size = 'md' }: { account: Account; size?: 'sm' | 'md' }) {
    const initials = account.name.split(' ').map((w) => w[0]).slice(0, size === 'sm' ? 1 : 2).join('').toUpperCase()
    //warna avatar dibuat dari nama supaya tiap akun beda
    const hue = Math.round(hash(account.name) * 360)
    return (
        <span className="relative inline-block h-fit shrink-0">
            <span
                className={cn('grid place-items-center rounded-full font-bold', size === 'sm' ? 'size-8 text-xs' : 'size-10 text-sm')}
                style={{ background: `hsl(${hue} 70% 92%)`, color: `hsl(${hue} 55% 32%)` }}
            >
                {initials}
            </span>
            <PlatformBadge platform={account.platform} size="xs" className={cn('absolute ring-2 ring-white dark:ring-zinc-900', size === 'sm' ? '-right-1.5 -bottom-1 !size-4 !rounded-[5px] !text-[7px]' : '-right-1 -bottom-1')} />
        </span>
    )
}
