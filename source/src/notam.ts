export type Notam = { number: string; subject: string; condition: string; validity: string; body: string };

const flat = (v: unknown) => String(v ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

const known = (v: unknown) => { const s = flat(v); return /^(unknown|n\/a|-)?$/i.test(s) ? '' : s; };

export async function fetchNotams(icao: string): Promise<Notam[]> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    try {
        const r = await fetch(`https://notam.amenai.net/notam/singleAirfield/${encodeURIComponent(icao)}`, {
            signal: ctl.signal,
            headers: { Accept: 'application/json' },
        });
        if (r.status === 404) return [];
        if (!r.ok) throw new Error(String(r.status));
        const j: any = await r.json();
        const list = j?.data?.notams;
        if (!Array.isArray(list)) throw new Error('shape');
        const out: Notam[] = [];
        for (const n of list) {
            const body = flat(n?.description) || flat(n?.simple_description);
            const number = flat(n?.number);
            if (!number && !body) continue;
            out.push({ number, subject: known(n?.qLineSubject), condition: known(n?.qLineCondition), validity: flat(n?.validity), body });
        }
        return out;
    } finally {
        clearTimeout(timer);
    }
}
