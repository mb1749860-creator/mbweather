export type Notam = { number: string; subject: string; condition: string; validity: string; body: string; start: number | null; end: number | null };

const flat = (v: unknown) => String(v ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

const known = (v: unknown) => { const s = flat(v); return /^(unknown|n\/a|-)?$/i.test(s) ? '' : s; };

// The feed hands us one human string, e.g. "From 2026-12-24 00:00 UTC until 2027-01-06 23:59 UTC".
// We read the window out of it and never rewrite the numbers: whatever the source says is what we show.
const WINDOW = /From\s+(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})\s*UTC\s+until\s+(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})\s*UTC/i;

export function parseWindow(validity: string): { start: number | null; end: number | null } {
    const m = WINDOW.exec(flat(validity));
    if (!m) return { start: null, end: null };
    const g = m.slice(1).map(Number);
    const start = Date.UTC(g[0], g[1] - 1, g[2], g[3], g[4]);
    const end = Date.UTC(g[5], g[6] - 1, g[7], g[8], g[9]);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return { start: null, end: null };
    return { start, end };
}

export type NotamState = 'active' | 'later' | 'expired' | 'unknown';

export function notamState(n: Notam, nowMs: number): NotamState {
    if (n.start === null || n.end === null) return 'unknown';
    if (n.end < n.start) return 'unknown';
    if (nowMs < n.start) return 'later';
    if (nowMs > n.end) return 'expired';
    return 'active';
}

// A NOTAM number carries its issue year (A0523/26). A start year far past that, or a start more than
// a year out, means the feed's date itself looks wrong. We flag it and still show what the source says.
export function notamSuspect(n: Notam, nowMs: number): boolean {
    if (n.start === null || n.end === null) return false;
    if (n.end < n.start) return true;
    const m = /^[A-Z]+\d{2}\d{2}\/(\d{2})$/.exec(n.number.trim());
    const issued = m ? 2000 + Number(m[1]) : null;
    const startYear = new Date(n.start).getUTCFullYear();
    if (issued !== null && startYear > issued + 1) return true;
    if (n.start - nowMs > 400 * 86400000) return true;
    return false;
}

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
            const validity = flat(n?.validity);
            const { start, end } = parseWindow(validity);
            out.push({ number, subject: known(n?.qLineSubject), condition: known(n?.qLineCondition), validity, body, start, end });
        }
        return out;
    } finally {
        clearTimeout(timer);
    }
}
