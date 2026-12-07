import type { PostNowStore } from './index'
import { adapters, verifyLive } from '../../src/lib/adapters'
import { PLATFORMS, PLATFORM_LIST, validateFor } from '../../src/lib/platforms'
import { engagement, sumMetrics, targetMetrics } from '../../src/lib/metrics'
import { bestTimeGrid, nextSlotDate, topSlots } from '../../src/lib/insights'
import type { Account, MediaRef, Metrics, Platform, Post, PostStatus } from '../../src/lib/types'
import { uid } from '../../src/lib/utils'

//server mcp versi streamable http tanpa sesi, balasan selalu json biasa

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const PLATFORM_IDS = Object.keys(PLATFORMS)

type Args = Record<string, any>
interface Tool {
    name: string
    title: string
    description: string
    inputSchema: Record<string, unknown>
    annotations?: Record<string, boolean>
    run: (s: PostNowStore, a: Args) => Promise<unknown> | unknown
}

class ToolError extends Error {}

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties, required, additionalProperties: false })

function account(s: PostNowStore, id: string) {
    const a = s.data.accounts.find((x) => x.id === id)
    if (!a) throw new ToolError(`Account ${id} not found. Call list_accounts to see valid ids.`)
    return a
}

function post(s: PostNowStore, id: string) {
    const p = s.data.posts.find((x) => x.id === id)
    if (!p) throw new ToolError(`Post ${id} not found. Call list_posts to see valid ids.`)
    return p
}

function accountView(a: Account) {
    return {
        id: a.id, profile_id: a.profileId, platform: a.platform, mode: a.mode, connected_via: a.oauth ? 'oauth login' : a.mode === 'live' ? 'credentials' : 'demo',
        name: a.name, handle: a.handle, followers: a.followers, default_privacy: a.privacy, status: a.status, last_error: a.lastError,
    }
}

function postView(s: PostNowStore, p: Post) {
    return {
        id: p.id,
        status: p.status,
        title: p.title,
        content: p.content,
        ai_generated: p.aiGenerated,
        privacy: p.privacy,
        scheduled_at: p.scheduledAt,
        published_at: p.publishedAt,
        media: p.media.map((m) => ({ name: m.name, kind: m.kind, size: m.size })),
        targets: p.targets.map((t) => {
            const a = s.data.accounts.find((x) => x.id === t.accountId)
            return {
                account_id: t.accountId,
                account: a ? `${PLATFORMS[a.platform].name} ${a.handle}` : 'deleted account',
                status: t.status,
                url: t.url,
                error: t.error,
                custom_content: t.contentOverride,
                metrics: t.status === 'published' ? targetMetrics(p, t, a) : undefined,
            }
        }),
    }
}

function guessKind(url: string): MediaRef['kind'] {
    return /\.(mp4|mov|webm|m4v)(\?|$)/i.test(url) ? 'video' : 'image'
}

function validate(s: PostNowStore, accountIds: string[], content: string, media: Pick<MediaRef, 'kind' | 'size' | 'name'>[], perAccount: Record<string, string> = {}) {
    const problems: string[] = []
    for (const id of accountIds) {
        const a = account(s, id)
        const errs = validateFor(a.platform, a.mode, perAccount[id] ?? content, media.map((m, i) => ({ id: String(i), type: '', ...m })))
        errs.forEach((e) => problems.push(`${PLATFORMS[a.platform].name} ${a.handle}: ${e}`))
    }
    return problems
}

function parseFuture(iso: string) {
    const d = new Date(iso)
    if (isNaN(d.getTime())) throw new ToolError('scheduled_at must be an ISO 8601 date-time, e.g. 2026-12-08T19:00:00+07:00')
    if (d.getTime() < Date.now() + 30000) throw new ToolError(`scheduled_at must be in the future. Current server time is ${new Date().toISOString()}`)
    return d.toISOString()
}

const tools: Tool[] = [
    {
        name: 'get_overview',
        title: 'Overview',
        description: 'Get the current server time (UTC), counts of profiles/accounts/posts, failed posts and the next scheduled posts. Call this first to get oriented.',
        inputSchema: obj({}),
        annotations: { readOnlyHint: true },
        run: (s) => {
            const d = s.data
            const count = (st: PostStatus) => d.posts.filter((p) => p.status === st).length
            return {
                server_time_utc: new Date().toISOString(),
                profiles: d.profiles.length,
                accounts: d.accounts.length,
                posts: { draft: count('draft'), scheduled: count('scheduled'), published: count('published'), partial: count('partial'), failed: count('failed') },
                upcoming: d.posts.filter((p) => p.status === 'scheduled').sort((a, b) => (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? '')).slice(0, 5)
                    .map((p) => ({ id: p.id, scheduled_at: p.scheduledAt, content: p.content.slice(0, 120) })),
                unread_inbox: d.conversations.filter((c) => c.unread).length,
            }
        },
    },
    {
        name: 'list_platforms',
        title: 'List platforms',
        description: 'List supported platforms with character limits, media rules, and how each one connects: "oauth" (the user logs in through a link, e.g. YouTube, TikTok, Instagram, Facebook), "credentials" (token or app password), or demo only.',
        inputSchema: obj({}),
        annotations: { readOnlyHint: true },
        run: (s) => {
            const ready = new Map(s.providers().map((p) => [p.platform, p.configured]))
            return PLATFORM_LIST.map((p) => ({
                id: p.id, name: p.name, max_chars: p.maxChars, max_chars_with_media: p.maxCharsWithMedia, max_images: p.maxImages, max_videos: p.maxVideos,
                max_file_mb: p.maxFileMb, requires_media: p.needsMedia ?? null, live_posting: p.live,
                connect_with: p.oauth ? 'oauth' : p.live ? 'credentials' : 'demo only',
                oauth_ready: p.oauth ? ready.get(p.id) ?? false : undefined,
                note: p.live ? p.liveNote : `${p.liveNote} Demo mode only.`,
            }))
        },
    },
    {
        name: 'list_profiles',
        title: 'List profiles',
        description: 'List profiles (groups of social accounts, e.g. one per brand or client).',
        inputSchema: obj({}),
        annotations: { readOnlyHint: true },
        run: (s) => s.data.profiles.map((p) => ({ id: p.id, name: p.name, accounts: s.data.accounts.filter((a) => a.profileId === p.id).length })),
    },
    {
        name: 'create_profile',
        title: 'Create profile',
        description: 'Create a new profile to group accounts.',
        inputSchema: obj({ name: { type: 'string' }, color: { type: 'string', description: 'Hex color, e.g. #0ea5e9' } }, ['name']),
        run: (s, a) => {
            const profile = { id: uid('p_'), name: String(a.name), color: a.color || '#0ea5e9', createdAt: new Date().toISOString() }
            s.dispatch({ type: 'profile.add', profile })
            return profile
        },
    },
    {
        name: 'list_accounts',
        title: 'List accounts',
        description: 'List connected social accounts. Use the returned ids as account_ids when creating posts. When several accounts exist on the same platform, ask the user which one to use.',
        inputSchema: obj({
            profile_id: { type: 'string' },
            platform: { type: 'string', enum: PLATFORM_IDS },
        }),
        annotations: { readOnlyHint: true },
        run: (s, a) => s.data.accounts.filter((x) => (!a.profile_id || x.profileId === a.profile_id) && (!a.platform || x.platform === a.platform)).map(accountView),
    },
    {
        name: 'connect_account',
        title: 'Connect account',
        description: 'Connect a social account. For youtube, tiktok, instagram and facebook with mode "live", this returns a login_url: give it to the user, they log in and approve, then call list_accounts to get the new account id (the link expires in 15 minutes). Other live platforms need credentials: bluesky {identifier, password (app password), service?}, mastodon {instance, token}, telegram {token, chatId}, discord {webhookUrl}. mode "demo" simulates posting and only needs name and handle; it works for every platform.',
        inputSchema: obj({
            platform: { type: 'string', enum: PLATFORM_IDS },
            mode: { type: 'string', enum: ['live', 'demo'] },
            profile_id: { type: 'string', description: 'Defaults to the first profile' },
            credentials: { type: 'object', additionalProperties: { type: 'string' } },
            name: { type: 'string', description: 'Display name (demo mode)' },
            handle: { type: 'string', description: 'Username (demo mode)' },
        }, ['platform', 'mode']),
        run: async (s, a) => {
            const platform = a.platform as Platform
            const profileId = a.profile_id || s.ensureProfile()
            if (!s.data.profiles.some((p) => p.id === profileId)) throw new ToolError('Profile not found. Call list_profiles to see valid ids.')
            const base = { id: uid('a_'), profileId, platform, createdAt: new Date().toISOString(), status: 'ok' as const, lastCheckedAt: new Date().toISOString() }
            let acc: Account
            if (a.mode === 'live' && PLATFORMS[platform].oauth) {
                return {
                    login_url: await s.startOAuth(platform, profileId),
                    next_step: `Ask the user to open login_url, log in to ${PLATFORMS[platform].name} and approve. Then call list_accounts with platform="${platform}" to get the account id.`,
                }
            }
            if (a.mode === 'live') {
                if (!PLATFORMS[platform].live) throw new ToolError(`${PLATFORMS[platform].name} only supports demo mode. ${PLATFORMS[platform].liveNote}`)
                const credentials = a.credentials ?? {}
                const info = await verifyLive({ ...base, mode: 'live', credentials, name: '', handle: '', followers: 0 })
                acc = { ...base, mode: 'live', credentials, ...info }
            } else {
                if (!a.name) throw new ToolError('name is required for demo accounts')
                acc = { ...base, mode: 'demo', credentials: {}, name: a.name, handle: a.handle || '@' + String(a.name).toLowerCase().replace(/\s+/g, ''), followers: Math.floor(500 + Math.random() * 8000) }
            }
            s.dispatch({ type: 'account.add', account: acc })
            return accountView(acc)
        },
    },
    {
        name: 'check_account',
        title: 'Check account',
        description: 'Check that a live account login still works and refresh its name and follower count. If it fails, the user must reconnect it with connect_account.',
        inputSchema: obj({ account_id: { type: 'string' } }, ['account_id']),
        run: async (s, a) => {
            const acc = account(s, a.account_id)
            if (acc.mode === 'demo') return accountView(acc)
            if (acc.oauth) return accountView(await s.checkAccount(acc.id))
            try {
                const info = await verifyLive(acc)
                s.dispatch({ type: 'account.update', id: acc.id, patch: { ...info, status: 'ok', lastError: undefined, lastCheckedAt: new Date().toISOString() } })
            } catch (e) {
                s.dispatch({ type: 'account.update', id: acc.id, patch: { status: 'error', lastError: e instanceof Error ? e.message : String(e), lastCheckedAt: new Date().toISOString() } })
            }
            return accountView(account(s, acc.id))
        },
    },
    {
        name: 'update_account',
        title: 'Update account',
        description: 'Change the default privacy of video uploads for a YouTube or TikTok account.',
        inputSchema: obj({ account_id: { type: 'string' }, default_privacy: { type: 'string', enum: ['public', 'unlisted', 'private'] } }, ['account_id', 'default_privacy']),
        run: (s, a) => {
            const acc = account(s, a.account_id)
            s.dispatch({ type: 'account.update', id: acc.id, patch: { privacy: a.default_privacy } })
            return accountView(account(s, acc.id))
        },
    },
    {
        name: 'validate_post',
        title: 'Validate post',
        description: 'Check content against each target platform (character limits, required media, media counts) without creating anything.',
        inputSchema: obj({
            content: { type: 'string' },
            account_ids: { type: 'array', items: { type: 'string' }, minItems: 1 },
            media_urls: { type: 'array', items: { type: 'string' } },
        }, ['content', 'account_ids']),
        annotations: { readOnlyHint: true },
        run: (s, a) => {
            const media = (a.media_urls ?? []).map((u: string) => ({ kind: guessKind(u), size: 0, name: u }))
            const problems = validate(s, a.account_ids, a.content, media)
            return problems.length ? { valid: false, problems } : { valid: true }
        },
    },
    {
        name: 'create_post',
        title: 'Create post',
        description: 'Create a post for one or more accounts. when="now" publishes immediately and returns per-account results, "schedule" publishes at scheduled_at (the server publishes it even when nobody has the app open), "draft" only saves it. Live accounts post for real, so confirm the content with the user before publishing. For a video (e.g. one made by an AI video tool) pass its public URL in media_urls. Uploading a video can take a minute or two: if the result says still_publishing, call get_post a little later.',
        inputSchema: obj({
            content: { type: 'string', description: 'Main text: caption, or the description on YouTube' },
            title: { type: 'string', description: 'Video title for YouTube (max 100 chars) and Facebook videos. Defaults to the first line of content.' },
            ai_generated: { type: 'boolean', description: 'Label the video as AI-generated / synthetic on YouTube and TikTok. Set true for AI-made videos.' },
            privacy: { type: 'string', enum: ['public', 'unlisted', 'private'], description: 'Override the account default privacy for YouTube and TikTok uploads' },
            account_ids: { type: 'array', items: { type: 'string' }, minItems: 1 },
            when: { type: 'string', enum: ['now', 'schedule', 'draft'] },
            scheduled_at: { type: 'string', description: 'Required when when="schedule". ISO 8601 with timezone offset, e.g. 2026-12-08T19:00:00+07:00' },
            media_urls: { type: 'array', items: { type: 'string' }, description: 'Public https URLs of images or videos (max 40 MB each). The server downloads them.' },
            per_account_content: { type: 'object', additionalProperties: { type: 'string' }, description: 'Optional custom text per account id, e.g. a shorter version for X' },
        }, ['content', 'account_ids', 'when']),
        run: async (s, a) => {
            const ids: string[] = [...new Set<string>(a.account_ids)]
            ids.forEach((id) => account(s, id))
            const per: Record<string, string> = a.per_account_content ?? {}
            const urls: string[] = a.media_urls ?? []
            if (a.when !== 'draft') {
                const problems = validate(s, ids, a.content, urls.map((u) => ({ kind: guessKind(u), size: 0, name: u })), per)
                if (problems.length) throw new ToolError('Content is not valid for some accounts:\n- ' + problems.join('\n- '))
            }
            const scheduledAt = a.when === 'schedule' ? parseFuture(a.scheduled_at ?? '') : a.when === 'now' ? new Date().toISOString() : undefined
            const media: MediaRef[] = []
            for (const u of urls) media.push(await s.saveMediaFromUrl(u))
            //cek ulang dengan ukuran file asli
            if (a.when !== 'draft' && media.length) {
                const problems = validate(s, ids, a.content, media, per)
                if (problems.length) {
                    media.forEach((m) => s.deleteMedia(m.id))
                    throw new ToolError('Media is not valid for some accounts:\n- ' + problems.join('\n- '))
                }
            }
            const now = new Date().toISOString()
            const p: Post = {
                id: uid('post_'),
                profileId: account(s, ids[0]).profileId,
                content: a.content,
                title: a.title || undefined,
                aiGenerated: a.ai_generated ?? undefined,
                privacy: a.privacy ?? undefined,
                media,
                targets: ids.map((id) => ({ accountId: id, status: 'pending', contentOverride: per[id] })),
                status: a.when === 'draft' ? 'draft' : 'scheduled',
                scheduledAt,
                createdAt: now,
                updatedAt: now,
            }
            s.dispatch({ type: 'post.save', post: p })
            const demo = ids.filter((id) => account(s, id).mode === 'demo')
            const note = demo.length ? { demo_warning: `${demo.length} target account(s) are demo accounts: posting there is only simulated, nothing appears on the real platform.` } : {}
            if (a.when === 'now' && !(await s.publishWait(p.id))) return { still_publishing: true, ...note, ...postView(s, post(s, p.id)) }
            return { ...note, ...postView(s, post(s, p.id)) }
        },
    },
    {
        name: 'list_posts',
        title: 'List posts',
        description: 'List posts, newest first. Filter by status or profile.',
        inputSchema: obj({
            status: { type: 'string', enum: ['all', 'draft', 'scheduled', 'published', 'partial', 'failed'] },
            profile_id: { type: 'string' },
            limit: { type: 'integer', minimum: 1, maximum: 100 },
        }),
        annotations: { readOnlyHint: true },
        run: (s, a) => s.data.posts
            .filter((p) => (!a.status || a.status === 'all' || p.status === a.status) && (!a.profile_id || p.profileId === a.profile_id))
            .sort((x, y) => (y.scheduledAt ?? y.updatedAt).localeCompare(x.scheduledAt ?? x.updatedAt))
            .slice(0, a.limit ?? 20)
            .map((p) => postView(s, p)),
    },
    {
        name: 'get_post',
        title: 'Get post',
        description: 'Get one post with per-account status, links, errors and metrics.',
        inputSchema: obj({ post_id: { type: 'string' } }, ['post_id']),
        annotations: { readOnlyHint: true },
        run: (s, a) => postView(s, post(s, a.post_id)),
    },
    {
        name: 'update_post',
        title: 'Update post',
        description: 'Edit a draft, scheduled or failed post: change text, accounts, or schedule time. Set status "draft" to unschedule or "scheduled" (with scheduled_at) to schedule a draft.',
        inputSchema: obj({
            post_id: { type: 'string' },
            content: { type: 'string' },
            account_ids: { type: 'array', items: { type: 'string' }, minItems: 1 },
            scheduled_at: { type: 'string' },
            status: { type: 'string', enum: ['draft', 'scheduled'] },
        }, ['post_id']),
        run: (s, a) => {
            const p = post(s, a.post_id)
            if (p.status === 'published' || p.status === 'publishing') throw new ToolError('Published posts cannot be edited. Create a new post instead.')
            const content = a.content ?? p.content
            const ids: string[] = a.account_ids ?? p.targets.map((t) => t.accountId)
            const status: PostStatus = a.status ?? (a.scheduled_at ? 'scheduled' : p.status === 'draft' ? 'draft' : 'scheduled')
            const scheduledAt = a.scheduled_at ? parseFuture(a.scheduled_at) : p.scheduledAt
            if (status === 'scheduled') {
                if (!scheduledAt || new Date(scheduledAt).getTime() < Date.now()) throw new ToolError('Give a future scheduled_at to schedule this post.')
                const problems = validate(s, ids, content, p.media)
                if (problems.length) throw new ToolError('Content is not valid:\n- ' + problems.join('\n- '))
            }
            const old = new Map(p.targets.map((t) => [t.accountId, t]))
            s.dispatch({
                type: 'post.save',
                post: {
                    ...p, content, status, scheduledAt, updatedAt: new Date().toISOString(),
                    targets: ids.map((id) => (old.get(id)?.status === 'published' ? old.get(id)! : { accountId: id, status: 'pending', contentOverride: old.get(id)?.contentOverride })),
                },
            })
            return postView(s, post(s, p.id))
        },
    },
    {
        name: 'publish_post',
        title: 'Publish post now',
        description: 'Publish a draft or scheduled post right now, or retry the accounts that failed. Live accounts post for real.',
        inputSchema: obj({ post_id: { type: 'string' } }, ['post_id']),
        run: async (s, a) => {
            const p = post(s, a.post_id)
            if (p.status === 'published') throw new ToolError('This post is already published on every account.')
            const pending = p.targets.filter((t) => t.status !== 'published').map((t) => t.accountId)
            const problems = validate(s, pending, p.content, p.media, Object.fromEntries(p.targets.filter((t) => t.contentOverride).map((t) => [t.accountId, t.contentOverride!])))
            if (problems.length) throw new ToolError('Content is not valid:\n- ' + problems.join('\n- '))
            if (!(await s.publishWait(p.id))) return { still_publishing: true, ...postView(s, post(s, p.id)) }
            return postView(s, post(s, p.id))
        },
    },
    {
        name: 'retry_failed_posts',
        title: 'Retry failed posts',
        description: 'Retry every failed or partially failed post.',
        inputSchema: obj({}),
        run: async (s) => {
            const failed = s.data.posts.filter((p) => p.status === 'failed' || p.status === 'partial')
            await Promise.all(failed.map((p) => s.publishWait(p.id)))
            return failed.map((p) => postView(s, post(s, p.id)))
        },
    },
    {
        name: 'delete_post',
        title: 'Delete post',
        description: 'Delete a post from Post Now. Posts already published on a platform stay there.',
        inputSchema: obj({ post_id: { type: 'string' } }, ['post_id']),
        annotations: { destructiveHint: true },
        run: (s, a) => {
            const p = post(s, a.post_id)
            const used = new Set(s.data.posts.filter((x) => x.id !== p.id).flatMap((x) => x.media.map((m) => m.id)))
            p.media.filter((m) => m.id.startsWith('srv_') && !used.has(m.id)).forEach((m) => s.deleteMedia(m.id))
            s.dispatch({ type: 'post.delete', id: p.id })
            return { deleted: p.id }
        },
    },
    {
        name: 'get_analytics',
        title: 'Analytics',
        description: 'Views, likes, comments and shares for published posts in the last N days, totals per platform, and the top posts. Demo accounts return simulated metrics.',
        inputSchema: obj({ days: { type: 'integer', minimum: 1, maximum: 365 }, profile_id: { type: 'string' } }),
        annotations: { readOnlyHint: true },
        run: (s, a) => {
            const from = Date.now() - (a.days ?? 30) * 86400000
            const accById = new Map(s.data.accounts.map((x) => [x.id, x]))
            const rows = s.data.posts.filter((p) => !a.profile_id || p.profileId === a.profile_id).flatMap((p) => p.targets
                .filter((t) => t.status === 'published' && t.publishedAt && new Date(t.publishedAt).getTime() >= from && accById.has(t.accountId))
                .map((t) => ({ post: p, platform: accById.get(t.accountId)!.platform, m: targetMetrics(p, t, accById.get(t.accountId)) })))
            const total = sumMetrics(rows.map((r) => r.m))
            const perPlatform: Record<string, unknown> = {}
            for (const pl of new Set(rows.map((r) => r.platform))) {
                const list = rows.filter((r) => r.platform === pl)
                perPlatform[pl] = { posts: list.length, ...sumMetrics(list.map((r) => r.m)) }
            }
            const byPost = new Map<string, { content: string; m: Metrics[] }>()
            rows.forEach((r) => byPost.set(r.post.id, { content: r.post.content, m: [...(byPost.get(r.post.id)?.m ?? []), r.m] }))
            const top = [...byPost.entries()].map(([id, v]) => ({ id, content: v.content.slice(0, 100), ...sumMetrics(v.m) })).sort((x, y) => engagement(y) - engagement(x)).slice(0, 5)
            return {
                days: a.days ?? 30,
                posts_published: byPost.size,
                totals: { ...total, engagement: engagement(total), engagement_rate: total.views ? +(engagement(total) / total.views * 100).toFixed(2) : 0 },
                per_platform: perPlatform,
                top_posts: top,
            }
        },
    },
    {
        name: 'best_time_to_post',
        title: 'Best time to post',
        description: 'The weekday/hour slots (server timezone, UTC) with the highest average engagement, plus the next upcoming best slot as an ISO time ready for scheduled_at.',
        inputSchema: obj({ profile_id: { type: 'string' } }),
        annotations: { readOnlyHint: true },
        run: (s, a) => {
            const posts = s.data.posts.filter((p) => !a.profile_id || p.profileId === a.profile_id)
            const slots = topSlots(bestTimeGrid(posts, s.data.accounts).grid, 5)
            return {
                timezone: 'UTC',
                best_slots: slots.map((x) => ({ day: DAY_NAMES[x.day], hour: x.hour, avg_engagement: Math.round(x.score) })),
                next_best_time: nextSlotDate(slots).toISOString(),
            }
        },
    },
    {
        name: 'list_inbox',
        title: 'List inbox',
        description: 'List DMs, comments and mentions across accounts, newest first.',
        inputSchema: obj({ unread_only: { type: 'boolean' }, kind: { type: 'string', enum: ['dm', 'comment', 'mention'] } }),
        annotations: { readOnlyHint: true },
        run: (s, a) => s.data.conversations
            .filter((c) => (!a.unread_only || c.unread) && (!a.kind || c.kind === a.kind))
            .sort((x, y) => y.updatedAt.localeCompare(x.updatedAt))
            .map((c) => ({
                id: c.id, kind: c.kind, account_id: c.accountId, from: `${c.participant} (${c.participantHandle})`, subject: c.subject, unread: c.unread,
                messages: c.messages.slice(-5).map((m) => ({ from: m.from === 'me' ? 'me' : c.participant, text: m.text, at: m.at })),
            })),
    },
    {
        name: 'reply_inbox',
        title: 'Reply in inbox',
        description: 'Reply to a DM, comment or mention. Live Bluesky conversations reply for real; demo conversations are simulated.',
        inputSchema: obj({ conversation_id: { type: 'string' }, message: { type: 'string' } }, ['conversation_id', 'message']),
        run: async (s, a) => {
            const c = s.data.conversations.find((x) => x.id === a.conversation_id)
            if (!c) throw new ToolError('Conversation not found. Call list_inbox first.')
            const acc = account(s, c.accountId)
            if (acc.mode === 'live' && acc.platform === 'bluesky') await adapters.bluesky.reply(acc, c, a.message)
            s.dispatch({ type: 'conv.message', convId: c.id, message: { id: uid('msg_'), from: 'me', text: a.message, at: new Date().toISOString() } })
            return { replied: true, conversation_id: c.id }
        },
    },
]

const INSTRUCTIONS = 'Post Now is a social media scheduler that posts to the user\'s own accounts (YouTube, TikTok, Instagram, Facebook, Bluesky, Mastodon, Telegram, Discord). Typical flow: get_overview -> list_accounts -> validate_post -> create_post. To post a video made by an AI video tool, pass its public URL in media_urls and set ai_generated=true. If an account is missing, call connect_account and give the user the login_url. Accounts with mode "demo" only simulate posting: never tell the user a post on a demo account is really published, and prefer live accounts when the user asks to post to their real social media. Live accounts publish for real, so confirm the final text and accounts with the user before using when="now". Times are ISO 8601; include the user timezone offset.'

interface RpcMessage {
    jsonrpc: '2.0'
    id?: string | number | null
    method?: string
    params?: any
}

async function handleMessage(s: PostNowStore, msg: RpcMessage) {
    const reply = (result: unknown) => ({ jsonrpc: '2.0', id: msg.id, result })
    const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id: msg.id ?? null, error: { code, message } })
    //notifikasi tidak perlu dibalas
    if (msg.id === undefined) return null
    switch (msg.method) {
        case 'initialize':
            return reply({
                protocolVersion: msg.params?.protocolVersion ?? '2025-06-18',
                capabilities: { tools: { listChanged: false } },
                serverInfo: { name: 'post-now', title: 'Post Now', version: '1.1.0' },
                instructions: INSTRUCTIONS,
            })
        case 'ping':
            return reply({})
        case 'tools/list':
            return reply({ tools: tools.map(({ run: _run, ...t }) => t) })
        case 'tools/call': {
            const tool = tools.find((t) => t.name === msg.params?.name)
            if (!tool) return fail(-32602, `Unknown tool: ${msg.params?.name}`)
            try {
                const result = await tool.run(s, msg.params?.arguments ?? {})
                return reply({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] })
            } catch (e) {
                const text = e instanceof Error ? e.message : String(e)
                return reply({ content: [{ type: 'text', text: `Error: ${text}` }], isError: true })
            }
        }
        default:
            return fail(-32601, `Method not found: ${msg.method}`)
    }
}

export async function handleMcp(req: Request, s: PostNowStore): Promise<Response> {
    //tanpa sesi dan tanpa stream dari server, jadi GET/DELETE tidak didukung
    if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } })
    let body: RpcMessage | RpcMessage[]
    try {
        body = await req.json()
    } catch {
        return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, { status: 400 })
    }
    const list = Array.isArray(body) ? body : [body]
    const out = (await Promise.all(list.map((m) => handleMessage(s, m)))).filter(Boolean)
    if (out.length === 0) return new Response(null, { status: 202 })
    return Response.json(Array.isArray(body) ? out : out[0])
}
