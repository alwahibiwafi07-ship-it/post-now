import { Heart, Image as ImageIcon, MessageCircle, Repeat2, Share2, Video } from 'lucide-react'
import { useMediaUrl } from '../lib/media'
import { PLATFORMS } from '../lib/platforms'
import type { Account, MediaRef } from '../lib/types'
import { cn } from '../lib/utils'
import { AccountAvatar } from './PlatformBadge'

export function MediaThumb({ media, className }: { media: MediaRef; className?: string }) {
    const url = useMediaUrl(media.id)
    if (!url) {
        return (
            <div className={cn('grid place-items-center bg-zinc-100 text-zinc-400 dark:bg-zinc-800', className)}>
                {media.kind === 'video' ? <Video className="size-5" /> : <ImageIcon className="size-5" />}
            </div>
        )
    }
    return media.kind === 'video'
        ? <video src={url} className={cn('object-cover', className)} muted playsInline controls={false} />
        : <img src={url} alt={media.name} className={cn('object-cover', className)} />
}

//link dan hashtag diberi warna
export function RichText({ text, accent }: { text: string; accent: string }) {
    const parts = text.split(/(https?:\/\/[^\s]+|#[\p{L}\p{N}_]+|@[\w.]+)/gu)
    return (
        <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">
            {parts.map((part, i) => /^(https?:|#|@)/.test(part)
                ? <span key={i} style={{ color: accent }}>{part}</span>
                : <span key={i}>{part}</span>)}
        </p>
    )
}

export default function PostPreview({ account, text, media }: { account: Account; text: string; media: MediaRef[] }) {
    const p = PLATFORMS[account.platform]
    const vertical = account.platform === 'tiktok' || (account.platform === 'youtube' && media[0]?.kind === 'video')
    const accent = account.platform === 'x' || account.platform === 'threads' ? '#1d9bf0' : p.color === '#25f4ee' ? '#fe2c55' : p.color

    if (vertical) {
        return (
            <div className="relative mx-auto aspect-[9/16] w-56 overflow-hidden rounded-2xl bg-zinc-900 text-white">
                {media[0] && <MediaThumb media={media[0]} className="absolute inset-0 size-full" />}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-3 pt-10">
                    <p className="text-xs font-bold">{account.handle}</p>
                    <p className="mt-1 line-clamp-3 text-xs">{text || 'Keterangan video...'}</p>
                </div>
                <div className="absolute right-2 bottom-20 flex flex-col items-center gap-3 text-[10px]">
                    <Heart className="size-5" /><MessageCircle className="size-5" /><Share2 className="size-5" />
                </div>
            </div>
        )
    }

    const grid = media.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
    return (
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
            <div className="flex items-center gap-3">
                <AccountAvatar account={account} size="sm" />
                <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{account.name}</p>
                    <p className="muted truncate text-xs">{account.handle} · baru saja</p>
                </div>
            </div>
            {account.platform === 'instagram' && media.length > 0 && (
                <div className="mt-3 overflow-hidden rounded-xl"><MediaThumb media={media[0]} className="aspect-square w-full" /></div>
            )}
            <div className="mt-3">
                {text ? <RichText text={text} accent={accent} /> : <p className="muted text-sm italic">Tulis sesuatu...</p>}
            </div>
            {account.platform !== 'instagram' && media.length > 0 && (
                <div className={cn('mt-3 grid gap-1 overflow-hidden rounded-xl', grid)}>
                    {media.slice(0, 4).map((m) => <MediaThumb key={m.id} media={m} className={cn('w-full', media.length === 1 ? 'max-h-72' : 'aspect-square')} />)}
                </div>
            )}
            <div className="muted mt-3 flex items-center gap-6 text-xs">
                <MessageCircle className="size-4" /><Repeat2 className="size-4" /><Heart className="size-4" /><Share2 className="size-4" />
            </div>
        </div>
    )
}
