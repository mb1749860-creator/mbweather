export type Lang = 'en' | 'ar';
export type Decoded = { label: string; value: string }[];
const T = (l: Lang, en: string, ar: string) => (l === 'en' ? en : ar);

const WX: Record<string, [string, string]> = {
    RA: ['rain', 'مطر'], DZ: ['drizzle', 'رذاذ'], SN: ['snow', 'ثلج'], SG: ['snow grains', 'حبيبات ثلج'], PL: ['ice pellets', 'حبيبات جليد'],
    GR: ['hail', 'برد'], GS: ['small hail', 'برد صغير'], BR: ['mist', 'ضباب خفيف'], FG: ['fog', 'ضباب'], FU: ['smoke', 'دخان'],
    HZ: ['haze', 'شبورة'], DU: ['dust', 'غبار'], SA: ['sand', 'رمال'], VA: ['volcanic ash', 'رماد بركاني'], SQ: ['squalls', 'عاصفة هبّات'],
    FC: ['funnel cloud', 'إعصار قمعي'], SS: ['sandstorm', 'عاصفة رملية'], DS: ['duststorm', 'عاصفة غبار'], TS: ['thunderstorm', 'رعد'],
    SH: ['showers', 'زخات'], FZ: ['freezing', 'متجمد'], BL: ['blowing', 'متطاير'], DR: ['drifting', 'منجرف'], MI: ['shallow', 'سطحي'],
    BC: ['patches', 'متفرق'], PR: ['partial', 'جزئي'], PO: ['dust whirls', 'دوامات غبار'], UP: ['unknown precipitation', 'هطول غير معروف'],
};
const CLOUD: Record<string, [string, string]> = { FEW: ['few', 'متفرقة'], SCT: ['scattered', 'مبعثرة'], BKN: ['broken', 'متقطعة'], OVC: ['overcast', 'كاملة'], VV: ['vertical visibility', 'رؤية رأسية'] };

export function decodeWx(tok: string, l: Lang): string | null {
    const m = /^([-+]|VC)?((?:MI|BC|PR|DR|BL|SH|TS|FZ)?(?:DZ|RA|SN|SG|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PO|SQ|FC|SS|DS)+)$/.exec(tok);
    if (!m) return null;
    const parts: string[] = [];
    let s = m[2];
    while (s.length) { const k = s.slice(0, 2); parts.push(WX[k] ? WX[k][l === 'en' ? 0 : 1] : k); s = s.slice(2); }
    const pre = m[1] === '-' ? T(l, 'light ', 'خفيف: ') : m[1] === '+' ? T(l, 'heavy ', 'شديد: ') : m[1] === 'VC' ? T(l, 'in the vicinity: ', 'بالجوار: ') : '';
    return pre + parts.join(' ');
}

export function decodeMetar(raw: string, l: Lang): { items: Decoded; cat: string } {
    const toks = raw.replace(/=$/, '').trim().split(/\s+/);
    const items: Decoded = [];
    let visM: number | null = null;
    let ceilFt: number | null = null;
    const clouds: string[] = [];
    const wx: string[] = [];
    for (const t of toks.slice(1)) {
        if (t === 'RMK' || t === 'NOSIG' || t === 'BECMG' || t === 'TEMPO') break;
        let m: RegExpExecArray | null;
        if ((m = /^(\d{2})(\d{2})(\d{2})Z$/.exec(t))) items.push({ label: T(l, 'Observed', 'وقت الرصد'), value: T(l, `day ${m[1]}, ${m[2]}:${m[3]} UTC`, `يوم ${m[1]} الساعة ${m[2]}:${m[3]} UTC`) });
        else if (t === 'AUTO') items.push({ label: T(l, 'Type', 'النوع'), value: T(l, 'Automated report', 'تقرير آلي') });
        else if (t === 'COR') items.push({ label: T(l, 'Type', 'النوع'), value: T(l, 'Corrected report', 'تقرير مصحَّح') });
        else if ((m = /^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/.exec(t))) {
            const unit = m[4] === 'KT' ? T(l, 'kt', 'عقدة') : T(l, 'm/s', 'م/ث');
            const spd = Number(m[2]);
            const dir = m[1] === 'VRB' ? T(l, 'variable', 'متغيرة') : T(l, `from ${m[1]}°`, `من ${m[1]}°`);
            const g = m[3] ? T(l, `, gusting ${Number(m[3])}`, ` (هبّات ${Number(m[3])})`) : '';
            items.push({ label: T(l, 'Wind', 'الرياح'), value: spd === 0 ? T(l, 'Calm', 'هادئة') : `${dir} ${T(l, 'at', 'بسرعة')} ${spd}${g} ${unit}` });
        } else if ((m = /^(\d{3})V(\d{3})$/.exec(t))) items.push({ label: T(l, 'Wind varying', 'تغيّر اتجاه الرياح'), value: T(l, `between ${m[1]}° and ${m[2]}°`, `بين ${m[1]}° و ${m[2]}°`) });
        else if (t === 'CAVOK') { items.push({ label: T(l, 'Visibility / clouds', 'الرؤية والسحب'), value: T(l, 'CAVOK: visibility 10 km or more, no significant cloud, no significant weather', 'CAVOK: رؤية 10 كم أو أكثر، لا سحب مؤثرة، لا ظواهر جوية') }); visM = 10000; }
        else if (t === 'NSC' || t === 'NCD' || t === 'SKC' || t === 'CLR') clouds.push(t === 'SKC' || t === 'CLR' ? T(l, 'sky clear', 'سماء صافية') : T(l, 'no significant cloud', 'لا سحب مؤثرة'));
        else if ((m = /^(\d{4})(NDV)?$/.exec(t))) { visM = Number(m[1]); items.push({ label: T(l, 'Visibility', 'الرؤية'), value: visM >= 9999 ? T(l, '10 km or more', '10 كم أو أكثر') : visM >= 1000 ? `${(visM / 1000).toFixed(1).replace('.0', '')} ${T(l, 'km', 'كم')}` : `${visM} ${T(l, 'm', 'متر')}` }); }
        else if ((m = /^(P|M?)(\d+)(?:\/(\d+))?SM$/.exec(t))) { items.push({ label: T(l, 'Visibility', 'الرؤية'), value: `${m[1] === 'P' ? T(l, 'more than ', 'أكثر من ') : m[1] ? T(l, 'less than ', 'أقل من ') : ''}${m[3] ? `${m[2]}/${m[3]}` : m[2]} ${T(l, 'SM', 'ميل')}` }); visM = (m[3] ? Number(m[2]) / Number(m[3]) : Number(m[2])) * 1609; }
        else if ((m = /^(FEW|SCT|BKN|OVC|VV)(\d{3})(CB|TCU)?$/.exec(t))) {
            const ft = Number(m[2]) * 100;
            const x = m[3] ? (m[3] === 'CB' ? T(l, ' cumulonimbus', ' (كومولونيمبس)') : ' TCU') : '';
            clouds.push(l === 'en' ? `${CLOUD[m[1]][0]} at ${ft} ft${x}` : `${CLOUD[m[1]][1]} عند ${ft} قدم${x}`);
            if ((m[1] === 'BKN' || m[1] === 'OVC' || m[1] === 'VV') && (ceilFt === null || ft < ceilFt)) ceilFt = ft;
        } else if ((m = /^(M?\d{2})\/(M?\d{2})?$/.exec(t))) {
            const c = (s: string) => Number(s.replace('M', '-'));
            items.push({ label: T(l, 'Temp / dew point', 'الحرارة / الندى'), value: `${c(m[1])}°C / ${m[2] ? c(m[2]) + '°C' : '—'}` });
        } else if ((m = /^Q(\d{4})$/.exec(t))) items.push({ label: T(l, 'Pressure QNH', 'الضغط QNH'), value: `${m[1]} hPa` });
        else if ((m = /^A(\d{4})$/.exec(t))) items.push({ label: T(l, 'Altimeter', 'الضغط (altimeter)'), value: `${m[1].slice(0, 2)}.${m[1].slice(2)} inHg` });
        else if ((m = /^R(\d{2}[LCR]?)\/(\S+)$/.exec(t))) items.push({ label: `RVR ${T(l, 'runway', 'مدرج')} ${m[1]}`, value: m[2] });
        else { const w = decodeWx(t, l); if (w) wx.push(w); }
    }
    if (wx.length) items.push({ label: T(l, 'Weather', 'الظواهر الجوية'), value: wx.join(', ') });
    if (clouds.length) items.push({ label: T(l, 'Clouds', 'السحب'), value: clouds.join(', ') });
    const trend = T(l, 'Trend', 'التوجّه');
    if (/\bNOSIG\b/.test(raw)) items.push({ label: trend, value: T(l, 'NOSIG: no significant change expected in the next 2 hours', 'NOSIG: لا تغيّر مهم متوقع خلال ساعتين') });
    else if (/\bBECMG\b/.test(raw)) items.push({ label: trend, value: T(l, 'BECMG: gradual change expected (see raw text)', 'BECMG: تغيّر تدريجي متوقع (راجع النص الخام)') });
    else if (/\bTEMPO\b/.test(raw)) items.push({ label: trend, value: T(l, 'TEMPO: temporary change expected (see raw text)', 'TEMPO: تغيّر مؤقت متوقع (راجع النص الخام)') });
    let cat = '';
    if (visM !== null) {
        const v = visM, c = ceilFt ?? 99999;
        cat = v < 1600 || c < 500 ? 'LIFR' : v < 5000 || c < 1000 ? 'IFR' : v < 8000 || c <= 3000 ? 'MVFR' : 'VFR';
    }
    return { items, cat };
}

const hh = (h: string) => (h === '24' ? '00' : h);

export function decodeTaf(raw: string, l: Lang): string[] {
    const s = raw.replace(/=$/, '').replace(/\s+/g, ' ').trim();
    const lines: string[] = [];
    const parts = s.split(/(?<!PROB\d{2}) (?=(?:TEMPO|BECMG|FM\d{6}|PROB\d{2}) )/);
    parts.forEach((p, i) => {
        const toks = p.split(' ');
        const out: string[] = [];
        let head = i === 0 ? T(l, 'Main forecast', 'الفترة الرئيسية') : '';
        for (const t of toks) {
            let m: RegExpExecArray | null;
            if (t === 'TAF' || t === 'AMD' || t === 'COR' || (/^[A-Z]{4}$/.test(t) && i === 0)) continue;
            if (/^\d{6}Z$/.test(t) && i === 0) { head += T(l, ` (issued day ${t.slice(0, 2)} ${t.slice(2, 4)}:${t.slice(4, 6)} UTC)`, ` (صدر يوم ${t.slice(0, 2)} ${t.slice(2, 4)}:${t.slice(4, 6)} UTC)`); continue; }
            if ((m = /^(\d{2})(\d{2})\/(\d{2})(\d{2})$/.exec(t))) { head += T(l, ` from day ${m[1]} ${hh(m[2])}:00 to day ${m[3]} ${hh(m[4])}:00 UTC`, ` من يوم ${m[1]} ${hh(m[2])}:00 إلى يوم ${m[3]} ${hh(m[4])}:00 UTC`); continue; }
            if (t === 'TEMPO') { head = head ? head + ' ' + T(l, 'temporarily', 'مؤقتاً') : T(l, 'Temporarily', 'مؤقتاً'); continue; }
            if (t === 'BECMG') { head = T(l, 'Becoming', 'تدريجياً'); continue; }
            if ((m = /^PROB(\d{2})$/.exec(t))) { head = T(l, `${m[1]}% chance`, `احتمال ${m[1]}%`); continue; }
            if ((m = /^FM(\d{2})(\d{2})(\d{2})$/.exec(t))) { head = T(l, `From day ${m[1]} ${m[2]}:${m[3]} UTC`, `من يوم ${m[1]} ${m[2]}:${m[3]} UTC`); continue; }
            const d = decodeMetar('X ' + t, l).items;
            if (d.length) out.push(...d.filter(x => x.label !== T(l, 'Trend', 'التوجّه')).map(x => `${x.label}: ${x.value}`));
            else if (/^T[XN]M?\d{2}\/\d{4}Z$/.test(t)) out.push(`${t.startsWith('TX') ? T(l, 'Max', 'عظمى') : T(l, 'Min', 'صغرى')}: ${t}`);
        }
        lines.push(`${head.trim()}: ${out.join(' | ') || p}`);
    });
    return lines;
}

import RUNWAYS from './runways.json';

export type Card = { wind: string; vis: string; cloud: string; temp: string; dew: string; qnh: string; rwy: string };

export function atisCard(raw: string, icao: string): Card {
    const toks = raw.replace(/=$/, '').trim().split(/\s+/).slice(1);
    const c: Card = { wind: 'N/A', vis: 'N/A', cloud: 'N/A', temp: 'N/A', dew: 'N/A', qnh: 'N/A', rwy: '' };
    const cl: string[] = [];
    let wdir: number | null = null, wspd = 0;
    for (const t of toks) {
        if (t === 'RMK' || t === 'NOSIG' || t === 'BECMG' || t === 'TEMPO') break;
        let m: RegExpExecArray | null;
        if ((m = /^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/.exec(t))) {
            const u = m[4] === 'KT' ? 'kt' : 'm/s';
            const spd = Number(m[2]);
            c.wind = spd === 0 ? 'Calm' : `${m[1] === 'VRB' ? 'VRB' : m[1] + '°'} / ${spd}${m[3] ? 'G' + Number(m[3]) : ''} ${u}`;
            if (m[1] !== 'VRB') wdir = Number(m[1]);
            wspd = m[4] === 'KT' ? spd : spd * 1.94;
        } else if (t === 'CAVOK') { c.vis = 'CAVOK (10 km or more)'; c.cloud = 'CAVOK (no significant cloud)'; }
        else if ((m = /^(\d{4})$/.exec(t))) { const v = Number(m[1]); c.vis = v >= 9999 ? '10 km or more' : v >= 1000 ? `${(v / 1000).toFixed(1).replace('.0', '')} km` : `${v} m`; }
        else if ((m = /^(P|M?)(\d+)(?:\/(\d+))?SM$/.exec(t))) c.vis = `${m[1] === 'P' ? '>' : m[1] ? '<' : ''}${m[3] ? m[2] + '/' + m[3] : m[2]} SM`;
        else if ((m = /^(FEW|SCT|BKN|OVC|VV)(\d{3})(CB|TCU)?$/.exec(t))) cl.push(`${m[1]} ${Number(m[2]) * 100} ft${m[3] ? ' ' + m[3] : ''}`);
        else if (t === 'NSC' || t === 'NCD') c.cloud = 'NSC (no significant cloud)';
        else if (t === 'SKC' || t === 'CLR') c.cloud = 'Sky clear';
        else if ((m = /^(M?\d{2})\/(M?\d{2})?$/.exec(t))) { const n = (s: string) => Number(s.replace('M', '-')); c.temp = `${n(m[1])}°C`; c.dew = m[2] ? `${n(m[2])}°C` : 'N/A'; }
        else if ((m = /^Q(\d{4})$/.exec(t))) c.qnh = `${m[1]} hPa`;
        else if ((m = /^A(\d{4})$/.exec(t))) c.qnh = `${Math.round(Number(m[1]) / 100 * 33.8639)} hPa (A${m[1]})`;
    }
    if (cl.length) c.cloud = cl.join(', ');
    const rw = (RUNWAYS as Record<string, string[]>)[icao];
    const base = 'not in METAR (ATIS only)';
    if (!rw) c.rwy = base;
    else if (wdir === null || wspd < 3) c.rwy = `${base}. Wind calm/variable, no wind-based estimate.`;
    else {
        let best = -1e9; let ids: string[] = [];
        for (const id of rw) {
            const hd = Number(id.slice(0, 2)) * 10;
            const head = wspd * Math.cos(((wdir - hd) * Math.PI) / 180);
            if (head > best + 0.01) { best = head; ids = [id]; } else if (Math.abs(head - best) <= 0.01) ids.push(id);
        }
        const num = ids[0].slice(0, 2);
        const same = rw.filter(id => id.slice(0, 2) === num);
        c.rwy = `${base}. Estimate from wind only: RWY ${same.join('/')} (best headwind, not official)`;
    }
    return c;
}
