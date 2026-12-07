import type { Account, Activity, Conversation, Platform, Post, Profile } from './types'
import { hash, uid } from './utils'

//data contoh supaya aplikasi langsung terlihat hidup saat pertama dibuka
export function createSeed() {
    const now = Date.now()
    const iso = (offsetHours: number) => new Date(now + offsetHours * 3600000).toISOString()

    const personal: Profile = { id: 'p_personal', name: 'Personal', color: '#f2552c', createdAt: iso(-24 * 40) }
    const kopi: Profile = { id: 'p_kopi', name: 'Kopi Senja (klien)', color: '#0ea5e9', createdAt: iso(-24 * 35) }

    const acc = (profileId: string, platform: Platform, name: string, handle: string, followers: number): Account => ({
        id: uid('a_'), profileId, platform, mode: 'demo', name, handle, credentials: {},
        status: 'ok', followers, createdAt: iso(-24 * 38), lastCheckedAt: iso(-2),
    })

    const accounts: Account[] = [
        acc(personal.id, 'x', 'Wafi Dev', '@wafidev', 2140),
        acc(personal.id, 'linkedin', 'Wafi Alwahibi', 'wafi-alwahibi', 860),
        acc(personal.id, 'threads', 'Wafi Dev', '@wafi.dev', 1320),
        acc(personal.id, 'youtube', 'Wafi Ngoding', '@wafingoding', 5400),
        acc(kopi.id, 'instagram', 'Kopi Senja', '@kopisenja.id', 12800),
        acc(kopi.id, 'facebook', 'Kopi Senja', 'kopisenja', 7300),
        acc(kopi.id, 'tiktok', 'Kopi Senja', '@kopisenja', 21500),
    ]
    const [x, li, th, , ig, fb] = accounts

    const texts = [
        'Baru selesai bikin fitur jadwal posting otomatis. Ternyata bagian tersulit itu zona waktu.',
        'Tips: tulis satu ide, lalu sesuaikan panjangnya untuk tiap platform. Jangan copy-paste mentah.',
        'Belajar React 19 hari ini. Server Components makin masuk akal setelah dicoba langsung.',
        '3 hal yang saya pelajari dari bikin proyek portofolio: mulai kecil, rilis cepat, dengarkan feedback.',
        'Kadang solusi terbaik adalah menghapus kode, bukan menambah.',
        'Weekend project: dashboard analitik pakai SVG murni, tanpa library chart.',
        'Siapa di sini yang juga suka ngoding sambil dengar lo-fi?',
        'Update: Post Now sekarang bisa posting langsung ke Bluesky dan Mastodon.',
    ]
    const kopiTexts = [
        'Promo Senja: beli 2 es kopi susu gratis 1 croissant. Berlaku jam 15.00-18.00.',
        'Menu baru: Kopi Pandan Gula Aren. Sudah coba belum?',
        'Hujan-hujan begini paling enak ditemani kopi tubruk hangat.',
        'Terima kasih 12 ribu pengikut! Ada giveaway minggu ini, pantau terus ya.',
        'Barista kami lagi latihan latte art. Hasilnya lumayan kan?',
        'Buka jam 07.00 setiap hari. Sarapan dulu sebelum kerja.',
    ]

    const posts: Post[] = []
    const hours = [8, 12, 19, 20, 10, 13, 21, 17, 9, 18]
    //post yang sudah terbit dalam 30 hari terakhir
    for (let i = 0; i < 26; i++) {
        const isKopi = i % 3 === 0
        const daysAgo = Math.floor(i * 1.15) + 1
        const d = new Date(now - daysAgo * 86400000)
        d.setHours(hours[i % hours.length], Math.floor(hash('m' + i) * 59), 0, 0)
        const at = d.toISOString()
        const targetsAcc = isKopi ? [ig, fb] : i % 2 ? [x, th] : [x, li, th]
        posts.push({
            id: 'post_seed_' + i,
            profileId: isKopi ? kopi.id : personal.id,
            content: isKopi ? kopiTexts[i % kopiTexts.length] : texts[i % texts.length],
            media: [],
            targets: targetsAcc.map((a) => ({ accountId: a.id, status: 'published', publishedAt: at, url: `https://demo.postnow.app/${a.platform}/${i}` })),
            status: 'published',
            publishedAt: at,
            scheduledAt: at,
            createdAt: at,
            updatedAt: at,
        })
    }

    //post terjadwal minggu depan
    const scheduled = [
        { h: 20, text: 'Thread: cara saya mengatur jadwal konten seminggu hanya dalam 30 menit.', t: [x, th], p: personal.id },
        { h: 44, text: 'Live coding Jumat malam! Kita bikin fitur kalender konten dari nol.', t: [x, li], p: personal.id },
        { h: 30, text: 'Flash sale hari Kamis: semua minuman diskon 20% khusus pemesanan online.', t: [ig, fb], p: kopi.id },
        { h: 96, text: 'Rekap bulan ini: apa saja yang sudah dibangun dan apa yang berikutnya.', t: [li], p: personal.id },
        { h: 120, text: 'Kopi Senja hadir di festival kuliner akhir pekan ini. Mampir ya!', t: [ig, fb], p: kopi.id },
    ]
    scheduled.forEach((s, i) => {
        const d = new Date(now + s.h * 3600000)
        d.setMinutes(0, 0, 0)
        posts.push({
            id: 'post_sched_' + i, profileId: s.p, content: s.text, media: [],
            targets: s.t.map((a) => ({ accountId: a.id, status: 'pending' })),
            status: 'scheduled', scheduledAt: d.toISOString(), createdAt: iso(-5), updatedAt: iso(-5),
        })
    })

    posts.push({
        id: 'post_draft_0', profileId: personal.id, content: 'Ide: bandingkan 5 tools penjadwal sosmed gratis. (masih draft)',
        media: [], targets: [{ accountId: x.id, status: 'pending' }], status: 'draft', createdAt: iso(-3), updatedAt: iso(-3),
    })
    posts.push({
        id: 'post_fail_0', profileId: personal.id, content: 'Pengumuman: proyek open source pertama saya sudah rilis!',
        media: [], status: 'failed', scheduledAt: iso(-6), createdAt: iso(-8), updatedAt: iso(-6),
        targets: [{ accountId: x.id, status: 'failed', error: 'Rate limit tercapai (simulasi). Coba ulang nanti.' }],
    })

    const conv = (a: Account, kind: Conversation['kind'], who: string, handle: string, subject: string | undefined, msgs: [string, string][], hoursAgo: number, unread: boolean): Conversation => ({
        id: uid('c_'), accountId: a.id, kind, participant: who, participantHandle: handle, subject, unread,
        updatedAt: iso(-hoursAgo),
        messages: msgs.map(([from, text], i) => ({ id: uid('msg_'), from: from as 'me' | 'them', text, at: iso(-hoursAgo - (msgs.length - i) * 0.3) })),
    })

    const conversations: Conversation[] = [
        conv(ig, 'dm', 'Rina Putri', '@rinaptr', undefined, [['them', 'Kak, buat acara kantor 40 orang bisa pesan kopi literan?'], ['me', 'Bisa kak! Minimal pesan H-1 ya.'], ['them', 'Oke, harganya berapa per liter?']], 1, true),
        conv(ig, 'comment', 'Dimas', '@dimas.kopi', 'Menu baru: Kopi Pandan Gula Aren', [['them', 'Ini manisnya bisa dikurangi nggak?']], 3, true),
        conv(x, 'mention', 'Sari Dev', '@saridev', undefined, [['them', '@wafidev keren banget dashboard analitiknya, open source nggak?']], 5, true),
        conv(fb, 'comment', 'Budi Santoso', 'budi.s', 'Promo Senja', [['them', 'Promo berlaku di semua cabang?'], ['me', 'Untuk sekarang baru di cabang Sudirman kak.']], 20, false),
        conv(li, 'dm', 'Andi Pratama', 'andi-pratama', undefined, [['them', 'Halo Wafi, saya lihat portofolio kamu. Tertarik ngobrol soal posisi frontend?']], 26, false),
        conv(th, 'comment', 'Maya', '@maya.codes', 'Kadang solusi terbaik adalah menghapus kode', [['them', 'Setuju banget, refactor terbaik itu delete.']], 48, false),
    ]

    const activity: Activity[] = [
        { id: uid('ev_'), at: iso(-6), level: 'error', message: 'Gagal posting ke X (@wafidev): rate limit tercapai' },
        { id: uid('ev_'), at: iso(-24), level: 'success', message: 'Post terbit di 2 akun Kopi Senja' },
        { id: uid('ev_'), at: iso(-30), level: 'info', message: 'Akun TikTok @kopisenja terhubung (demo)' },
    ]

    return { profiles: [personal, kopi], accounts, posts, conversations, activity }
}
