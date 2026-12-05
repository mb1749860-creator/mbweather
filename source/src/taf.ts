import { decodeMetar, Lang, Decoded } from './decode';

const T = (l: Lang, en: string, ar: string) => (l === 'en' ? en : ar);
const hh = (h: string) => h;

export type TafGroup = { kind: string; title: string; window: string; items: Decoded };
export type TafDecoded = { header: Decoded; groups: TafGroup[] };

// Absolute time of a ddhh stamp, choosing the month nearest to `ref`.
export function stampToDate(dd: number, hour: number, min: number, ref: Date): Date {
    let best: Date | null = null;
    for (const dm of [-1, 0, 1]) {
        const d = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth() + dm, dd, hour, min));
        if (d.getUTCDate() !== dd) continue;
        if (!best || Math.abs(d.getTime() - ref.getTime()) < Math.abs(best.getTime() - ref.getTime())) best = d;
    }
    return best ?? ref;
}

export function tafIssued(raw: string, ref: Date): Date | null {
    const m = /\b(\d{2})(\d{2})(\d{2})Z\b/.exec(raw);
    return m ? stampToDate(Number(m[1]), Number(m[2]), Number(m[3]), ref) : null;
}

export function tafValidEnd(raw: string, ref: Date): Date | null {
    const m = /\b(\d{2})(\d{2})\/(\d{2})(\d{2})\b/.exec(raw);
    if (!m) return null;
    return stampToDate(Number(m[3]), Number(m[4]) === 24 ? 0 : Number(m[4]), 0, ref);
}

function win(l: Lang, t: string): string {
    const m = /^(\d{2})(\d{2})\/(\d{2})(\d{2})$/.exec(t);
    if (!m) return '';
    return T(l, `day ${m[1]} ${hh(m[2])}:00 to day ${m[3]} ${hh(m[4])}:00 UTC`, `من يوم ${m[1]} ${hh(m[2])}:00 إلى يوم ${m[3]} ${hh(m[4])}:00 UTC`);
}

function temps(l: Lang, t: string): { label: string; value: string } | null {
    const m = /^T([XN])(M?\d{2})\/(\d{2})(\d{2})Z$/.exec(t);
    if (!m) return null;
    const v = Number(m[2].replace('M', '-'));
    return { label: m[1] === 'X' ? T(l, 'Max temperature', 'أعلى حرارة') : T(l, 'Min temperature', 'أقل حرارة'), value: T(l, `${v}°C at day ${m[3]} ${m[4]}:00 UTC`, `${v}°C يوم ${m[3]} ${m[4]}:00 UTC`) };
}

export function decodeTafFull(raw: string, l: Lang): TafDecoded {
    const toks = raw.replace(/=$/, '').replace(/\s+/g, ' ').trim().split(' ');
    const header: Decoded = [];
    type G = { kind: string; window: string; toks: string[]; extra: Decoded };
    const groups: G[] = [];
    let cur: G = { kind: 'BASE', window: '', toks: [], extra: [] };
    let i = 0;
    let baseWindowSet = false;
    const push = () => { groups.push(cur); };
    for (; i < toks.length; i++) {
        const t = toks[i];
        let m: RegExpExecArray | null;
        if (t === 'TAF') continue;
        if (t === 'AMD') { header.push({ label: T(l, 'Type', 'النوع'), value: T(l, 'Amended TAF', 'TAF معدّل') }); continue; }
        if (t === 'COR') { header.push({ label: T(l, 'Type', 'النوع'), value: T(l, 'Corrected TAF', 'TAF مصحَّح') }); continue; }
        if (t === 'NIL') { header.push({ label: T(l, 'Status', 'الحالة'), value: T(l, 'NIL (no forecast issued)', 'NIL (لا يوجد توقع)') }); continue; }
        if (/^[A-Z]{4}$/.test(t) && cur.kind === 'BASE' && !cur.toks.length && !header.some(h => h.label === T(l, 'Station', 'المحطة'))) { header.push({ label: T(l, 'Station', 'المحطة'), value: t }); continue; }
        if ((m = /^(\d{2})(\d{2})(\d{2})Z$/.exec(t)) && cur.kind === 'BASE') { header.push({ label: T(l, 'Issued', 'وقت الإصدار'), value: T(l, `day ${m[1]} ${m[2]}:${m[3]} UTC`, `يوم ${m[1]} ${m[2]}:${m[3]} UTC`) }); continue; }
        if (/^\d{4}\/\d{4}$/.test(t) && cur.kind === 'BASE' && !baseWindowSet) { baseWindowSet = true; cur.window = win(l, t); continue; }
        if (t === 'BECMG' || t === 'TEMPO' || /^FM\d{6}$/.test(t) || /^PROB\d{2}$/.test(t)) {
            let kind = t;
            if (/^PROB\d{2}$/.test(t) && toks[i + 1] === 'TEMPO') { kind = t + ' TEMPO'; i++; }
            push();
            cur = { kind, window: '', toks: [], extra: [] };
            if ((m = /^FM(\d{2})(\d{2})(\d{2})$/.exec(t))) cur.window = T(l, `from day ${m[1]} ${m[2]}:${m[3]} UTC`, `من يوم ${m[1]} ${m[2]}:${m[3]} UTC`);
            continue;
        }
        if (/^\d{4}\/\d{4}$/.test(t) && cur.kind !== 'BASE' && !cur.window) { cur.window = win(l, t); continue; }
        const tm = temps(l, t);
        if (tm) { cur.extra.push(tm); continue; }
        if (t === 'NSW') { cur.extra.push({ label: T(l, 'Weather', 'الظواهر الجوية'), value: T(l, 'No significant weather', 'لا ظواهر جوية مؤثرة') }); continue; }
        cur.toks.push(t);
    }
    push();
    const out: TafGroup[] = groups.map(g => {
        const items = g.toks.length ? decodeMetar('X ' + g.toks.join(' '), l).items.filter(x => !/^(Trend|التوجّه)$/.test(x.label)) : [];
        const all = [...items, ...g.extra];
        let title: string;
        const k = g.kind;
        if (k === 'BASE') title = T(l, 'Base forecast', 'التوقع الأساسي');
        else if (k === 'BECMG') title = T(l, 'BECMG: becoming (gradual change)', 'BECMG: تغيّر تدريجي');
        else if (k === 'TEMPO') title = T(l, 'TEMPO: temporary fluctuations', 'TEMPO: تقلبات مؤقتة');
        else if (k.startsWith('FM')) title = T(l, 'FM: from this time, new conditions', 'FM: من الوقت ده ظروف جديدة');
        else if (k.endsWith('TEMPO')) title = T(l, `${k.slice(4, 6)}% chance of temporary fluctuations`, `احتمال ${k.slice(4, 6)}% لتقلبات مؤقتة`);
        else title = T(l, `${k.slice(4, 6)}% chance`, `احتمال ${k.slice(4, 6)}%`);
        return { kind: k, title, window: g.window, items: all };
    });
    return { header, groups: out };
}
