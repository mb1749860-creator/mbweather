import React, { useState, useEffect, useRef } from 'react';
import { Callout, Caption, Closing, FileButton, FileCard, Group, Header, TextField, Facts } from './ui';
import { decodeMetar, atisCard, Lang } from './decode';
import { decodeTafFull, tafIssued, tafValidEnd, stampToDate } from './taf';
import { magVar } from './wmm';
import { fetchNotams, notamState, notamSuspect, Notam } from './notam';
import { Sky } from './sky';

type Result = { icao: string; metar: string | null; taf: string | null; error?: string };

async function getText(url: string): Promise<string> {
    const r = await fetch(url);
    if (!r.ok) throw new Error(String(r.status));
    return (await r.text()).trim();
}

const utcDay = (d: Date) => d.toISOString().slice(0, 10);

async function fetchTaf(icao: string): Promise<string | null> {
    const now = new Date();
    const urls = ['', `&date=${utcDay(now)}`].map(q => `https://api.met.no/weatherapi/tafmetar/1.0/taf.txt?icao=${icao}${q}`);
    const rs = await Promise.allSettled(urls.map(getText));
    const lines: string[] = [];
    let anyOk = false;
    for (const r of rs) if (r.status === 'fulfilled') { anyOk = true; lines.push(...r.value.split('\n').map(l => l.trim()).filter(l => l.includes(icao))); }
    if (!anyOk) throw new Error('net');
    let best: string | null = null, bt = -1;
    for (const l of lines) { const t = tafIssued(l, now)?.getTime() ?? 0; if (t >= bt) { bt = t; best = l; } }
    return best;
}

async function lookup(icao: string): Promise<Result> {
    const [m, t] = await Promise.allSettled([
        getText(`https://metar.vatsim.net/${icao}`),
        fetchTaf(icao),
    ]);
    const metar = m.status === 'fulfilled' && m.value.startsWith(icao) ? m.value.split('\n')[0] : null;
    const taf = t.status === 'fulfilled' ? t.value : null;
    if (!metar && !taf) {
        const net = m.status === 'rejected' && t.status === 'rejected';
        return { icao, metar, taf, error: net ? 'NET' : 'NONE' };
    }
    return { icao, metar, taf };
}

type ArchRow = { t: number; raw: string };
async function fetchArchive(icao: string, latest: string | null): Promise<ArchRow[]> {
    const now = new Date();
    const y = new Date(now.getTime() - 86400000);
    const qs = ['', `&date=${utcDay(now)}`, `&date=${utcDay(y)}`];
    const rs = await Promise.allSettled(qs.map(q => getText(`https://api.met.no/weatherapi/tafmetar/1.0/metar.txt?icao=${icao}${q}`)));
    const lines: string[] = latest ? [latest] : [];
    for (const r of rs) if (r.status === 'fulfilled') lines.push(...r.value.split('\n'));
    const seen = new Set<string>();
    const rows: ArchRow[] = [];
    for (const l0 of lines) {
        const l = l0.trim().replace(/=$/, '').replace(/^(METAR|SPECI)\s+/, '');
        const m = /^([A-Z0-9]{4}) (\d{2})(\d{2})(\d{2})Z/.exec(l);
        if (!m || m[1] !== icao) continue;
        const key = l.split(' ').slice(0, 2).join(' ');
        if (seen.has(key)) continue;
        seen.add(key);
        rows.push({ t: stampToDate(Number(m[2]), Number(m[3]), Number(m[4]), now).getTime(), raw: l });
    }
    return rows.sort((a, b) => b.t - a.t);
}

type Station = { icao: string; name: string; lat: number; lon: number; elev: number | null; iata: string; country: string; city: string };
type Extra = { tz: string; sunrise: string; sunset: string } | null;

async function fetchStation(icao: string): Promise<{ st: Station | null; extra: Extra }> {
    const all = (await import('./data/airports.json')).default as unknown as (string | number | null)[][];
    const r = all.find(a => a[0] === icao);
    if (!r) return { st: null, extra: null };
    const st: Station = { icao, name: String(r[1]), lat: Number(r[2]), lon: Number(r[3]), elev: r[4] === null ? null : Number(r[4]), iata: String(r[5] || ''), country: String(r[6] || ''), city: String(r[7] || '') };
    let extra: Extra = null;
    try {
        const j = JSON.parse(await getText(`https://api.open-meteo.com/v1/forecast?latitude=${st.lat}&longitude=${st.lon}&daily=sunrise,sunset&forecast_days=1&timezone=auto`));
        extra = { tz: j.timezone, sunrise: String(j.daily.sunrise[0]).slice(11, 16), sunset: String(j.daily.sunset[0]).slice(11, 16) };
    } catch { /* optional */ }
    return { st, extra };
}

const fmtCoord = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(3)}° ${v >= 0 ? pos : neg}`;
const hhmm = (ms: number) => { const d = new Date(ms); return `${String(d.getUTCDate()).padStart(2, '0')} ${d.toISOString().slice(11, 16)}Z`; };
const hhmmss = (ms: number) => `${new Date(ms).toISOString().slice(11, 19)}Z`;

const CAT: Record<string, string> = { VFR: 'VFR', MVFR: 'MVFR', IFR: 'IFR', LIFR: 'LIFR' };
const SAMPLES = ['HECA', 'HEGN', 'HESH', 'HEAX', 'OMDB', 'EGLL', 'KJFK'];

export function App() {
    const [code, setCode] = useState('HECA');
    const [res, setRes] = useState<Result | null>(null);
    const [busy, setBusy] = useState(false);
    const [asked, setAsked] = useState('');
    const [lang, setLang] = useState<Lang>('en');
    const [arch, setArch] = useState<ArchRow[] | null>(null);
    const [archAll, setArchAll] = useState(false);
    const [sta, setSta] = useState<{ st: Station | null; extra: Extra } | null>(null);
    const [nt, setNt] = useState<{ icao: string; items: Notam[]; at: number; failed?: boolean } | null>(null);
    const [ntOpen, setNtOpen] = useState<Record<string, boolean>>({});
    const [ntAll, setNtAll] = useState(false);
    const reqId = useRef(0);
    const en = lang === 'en';
    const [now, setNow] = useState(Date.now());
    useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
    const tt = (a: string, b: string) => (en ? a : b);

    const go = async (c?: string) => {
        const icao = (c ?? code).trim().toUpperCase();
        setCode(icao);
        if (!/^[A-Z0-9]{4}$/.test(icao)) { setRes({ icao, metar: null, taf: null, error: 'BAD' }); return; }
        const my = ++reqId.current;
        setBusy(true); setAsked(icao);
        setArch(null); setSta(null); setArchAll(false);
        setNt(null); setNtOpen({}); setNtAll(false);
        try {
            const r = await lookup(icao);
            setRes(r);
            if (!r.error) void fetchNotams(icao)
                .then(items => { if (reqId.current === my) setNt({ icao, items, at: Date.now() }); })
                .catch(() => { if (reqId.current === my) setNt({ icao, items: [], at: Date.now(), failed: true }); });
            void fetchArchive(icao, r.metar).then(setArch).catch(() => setArch([]));
            void fetchStation(icao).then(setSta).catch(() => setSta({ st: null, extra: null }));
        } finally { setBusy(false); }
    };

    const dm = res?.metar ? decodeMetar(res.metar, lang) : null;
    const card = res?.metar ? atisCard(res.metar, res.icao) : null;
    const dt = res?.taf ? decodeTafFull(res.taf, lang) : null;
    const tafEnd = res?.taf ? tafValidEnd(res.taf, new Date()) : null;
    const tafIss = res?.taf ? tafIssued(res.taf, new Date()) : null;
    const tafExpired = !!tafEnd && tafEnd.getTime() < Date.now();
    const mm = res?.metar ? /\b(\d{2})(\d{2})(\d{2})Z\b/.exec(res.metar) : null;
    const metarT = mm ? stampToDate(Number(mm[1]), Number(mm[2]), Number(mm[3]), new Date(now)).getTime() : null;
    const ageMin = metarT === null ? null : Math.max(0, Math.floor((now - metarT) / 60000));
    const ageTxt = ageMin === null ? '' : ageMin >= 120 ? `${Math.floor(ageMin / 60)} h ${ageMin % 60} min` : `${ageMin} min`;
    const tz = sta?.extra?.tz;
    const clock = (zone?: string) => new Intl.DateTimeFormat('en-GB', { timeZone: zone ?? 'UTC', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(now));
    const dayOf = (zone?: string) => new Intl.DateTimeFormat('en-GB', { timeZone: zone ?? 'UTC', weekday: 'short', day: '2-digit', month: 'short' }).format(new Date(now));
    const rows = arch ? (archAll ? arch : arch.slice(0, 24)) : [];

    const errText = res?.error === 'NET' ? tt('Could not reach the data source. Try again in a moment.', 'تعذّر الاتصال بمصدر البيانات. جرّب تاني بعد شوية.')
        : res?.error === 'BAD' ? tt('Enter a 4-letter ICAO code, e.g. HECA.', 'اكتب كود ICAO من 4 حروف، مثل HECA.')
        : tt('No METAR or TAF found for this code. Check it is a 4-letter ICAO code (e.g. HECA).', 'مفيش METAR ولا TAF للكود ده. تأكد إنه كود ICAO من 4 حروف (مثلاً HECA).');

    return <FileCard>
        <div className="mb-wrap"><Sky /><div className="mb-panel">
        <Header title="M.B Weather" fact={tt('Live METAR and TAF for any airport', 'METAR و TAF لأي مطار')} intro={tt('Enter an ICAO airport code and tap Search. Data is live from meteorological sources.', 'اكتب كود المطار (ICAO) واضغط بحث. البيانات مباشرة من مصادر الأرصاد الجوية.')} />
        <div className="mb-credit" dir="ltr">Made by Mohamed Belal</div>
        <div className="mb-lang"><FileButton variant="ghost" compact onClick={() => setLang(en ? 'ar' : 'en')}>{en ? 'عربي' : 'English'}</FileButton></div>
        <Group label={tt('Search', 'بحث')}>
            <div className="mb-search" onKeyDown={e => { if (e.key === 'Enter') void go(); }}>
                <TextField label="ICAO" value={code} onChange={(v: string) => setCode(v.toUpperCase().slice(0, 4))} />
                <FileButton onClick={() => { void go(); }} disabled={busy}>{busy ? '...' : tt('Search', 'بحث')}</FileButton>
            </div>
            <div className="mb-chips">{SAMPLES.map(s => <FileButton key={s} variant="ghost" compact onClick={() => { void go(s); }}>{s}</FileButton>)}</div>
        </Group>
        {res && !res.error && <div className="mb-head" dir="ltr">
            <div className="mb-head-code">{res.icao}{sta?.st && sta.st.icao === res.icao && sta.st.iata ? `/${sta.st.iata}` : ''}</div>
            {sta?.st && sta.st.icao === res.icao && <>
                <div className="mb-head-name">{sta.st.name}</div>
                {(sta.st.city || sta.st.country) && <div className="mb-head-sub">{[sta.st.city, sta.st.country].filter(Boolean).join(', ')}</div>}
            </>}
        </div>}
        {res && !res.error && <div className="mb-time" dir="ltr">
            <div className="mb-clocks">
                <div className="mb-clk"><div className="mb-clk-l">{tt('STATION LOCAL', 'محلي للمحطة')}</div><div className="mb-clk-t">{tz ? clock(tz) : '--:--:--'}</div><div className="mb-clk-d">{tz ? `${dayOf(tz)} · ${tz}` : tt('loading...', 'جاري التحميل...')}</div></div>
                <div className="mb-clk"><div className="mb-clk-l">UTC (Z)</div><div className="mb-clk-t">{clock()}</div><div className="mb-clk-d">{dayOf()}</div></div>
            </div>
            <div className="mb-metar-age">{metarT === null ? tt('METAR issue time: not available', 'وقت إصدار METAR: غير متاح') : <>{tt('METAR issued', 'METAR صدر')} <strong>{hhmm(metarT)}</strong> · <strong className={ageMin! > 60 ? 'mb-old' : ''}>{ageTxt} {tt('old', 'مضت')}</strong></>}</div>
        </div>}
        {res?.error && <Callout title={tt('No result', 'مفيش نتيجة')} tone="warning">{errText}</Callout>}
        {card && <Group label={`${res!.icao} (ATIS-style)`} heading>
            <Facts items={[
                { label: 'Wind speed / direction', value: card.wind },
                { label: 'Visibility', value: card.vis },
                { label: 'Cloud', value: card.cloud },
                { label: 'Temperature', value: card.temp },
                { label: 'Dewpoint', value: card.dew },
                { label: 'QNH', value: card.qnh },
                { label: 'R/W in use', value: card.rwy },
            ]} />
            <Caption>{tt('From the latest METAR. Runway is not part of a METAR; the estimate uses wind only and is not the runway ATC is using.', 'من آخر METAR. المدرج مش جزء من الـMETAR؛ التقدير بالرياح بس ومش المدرج الفعلي من ATC.')}</Caption>
        </Group>}
        {dm && <Group label={`METAR ${res!.icao}`} heading>
            {dm.cat && <p className="mb-cat">{tt('Flight category (estimate)', 'تصنيف الطيران (تقدير)')}: <strong>{CAT[dm.cat]}</strong></p>}
            <pre className="mb-raw">{res!.metar}</pre>
            <div dir={en ? 'ltr' : 'rtl'}><Facts items={dm.items} /></div>
        </Group>}
        {res && !res.error && !res.metar && <Callout title={tt('METAR not available', 'METAR غير متاح')} tone="warning">{tt(`No recent METAR for ${res.icao} from the source.`, `مفيش METAR حديث لـ ${res.icao} من المصدر.`)}</Callout>}
        {dt && <Group label={`TAF ${res!.icao}`} heading>
            <pre className="mb-raw">{res!.taf}</pre>
            {tafExpired && <Callout title={tt('TAF has expired', 'الـTAF انتهت صلاحيته')} tone="warning">{tt('The newest TAF found is past its validity period. A newer one may exist at the official source.', 'آخر TAF لاقيناه عدّت مدة صلاحيته. ممكن يكون فيه أحدث منه في المصدر الرسمي.')}</Callout>}
            <div dir={en ? 'ltr' : 'rtl'}>
                {dt.header.length > 0 && <Facts items={dt.header} />}
                {dt.groups.map((g, i) => <div key={i} className={`mb-tg mb-tg-${g.kind.split(' ')[0].replace(/\d+/g, '').toLowerCase() || 'prob'}`}>
                    <div className="mb-tg-head"><strong>{g.title}</strong>{g.window && <span className="mb-tg-win">{g.window}</span>}</div>
                    {g.items.length ? <Facts items={g.items} /> : <p className="mb-muted">{tt('No elements decoded in this group. See the raw text.', 'مفيش عناصر اتفكت في المجموعة دي. راجع النص الخام.')}</p>}
                </div>)}
            </div>
            {tafIss && <Caption>{tt(`Issued ${hhmm(tafIss.getTime())}. All times UTC.`, `صدر ${hhmm(tafIss.getTime())}. كل الأوقات UTC.`)}</Caption>}
        </Group>}
        {res && !res.error && !res.taf && <Callout title={tt('TAF not available', 'TAF غير متاح')} tone="warning">{tt(`No TAF for ${res.icao}. Not every airport issues one.`, `مفيش TAF لـ ${res.icao} (مش كل المطارات بتصدر TAF).`)}</Callout>}
        {nt && res && !res.error && nt.icao === res.icao && (() => {
            const eg = res.icao.startsWith('HE');
            const inForce = nt.items.filter(n => notamState(n, now) === 'active');
            const later = nt.items.filter(n => notamState(n, now) === 'later').sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
            const unknown = nt.items.filter(n => notamState(n, now) === 'unknown');
            const expired = nt.items.filter(n => notamState(n, now) === 'expired');
            const shown = ntAll ? inForce : inForce.slice(0, 8);
            const stamp = (ms: number | null) => ms === null ? '--' : `${new Date(ms).toISOString().slice(0, 10)} ${new Date(ms).toISOString().slice(11, 16)}Z`;
            return <Group label={`NOTAM ${res.icao}`} heading>
                <div className="mb-nt-note">
                    <span className="mb-nt-badge">{eg ? tt('International NOTAMs only', 'إشعارات دولية فقط') : tt('Third-party NOTAM feed', 'مصدر NOTAM خارجي')}</span>
                    <span className="mb-nt-sub">{tt('Not a full briefing', 'مش بريفينج كامل')}</span>
                </div>
                {nt.failed
                    ? <Callout title={tt('NOTAMs could not be loaded', 'تعذّر تحميل الإشعارات')} tone="warning">{tt('The NOTAM feed did not answer. Nothing is shown here rather than something out of date, so check the official source before you fly.', 'مصدر الإشعارات ماردش. مش بنعرض حاجة بدل معلومة قديمة، فشوف المصدر الرسمي قبل الطيران.')}</Callout>
                    : nt.items.length === 0
                    ? <p className="mb-muted">{eg
                        ? tt(`No international NOTAMs are listed for ${res.icao} right now. Local and operational NOTAMs are not covered here, so check the official source before you fly.`, `مفيش إشعارات دولية مسجّلة لـ ${res.icao} دلوقتي. الإشعارات المحلية والتشغيلية مش موجودة هنا، فشوف المصدر الرسمي قبل الطيران.`)
                        : tt(`No NOTAMs are listed for ${res.icao} in this feed right now. It may not cover this country, so check the official source.`, `مفيش إشعارات مسجّلة لـ ${res.icao} في المصدر ده دلوقتي. ممكن يكون مش بيغطي البلد دي، فشوف المصدر الرسمي.`)}</p>
                    : <>
                        <div className="mb-nt-count" dir={en ? 'ltr' : 'rtl'}>
                            <span><strong>{inForce.length}</strong> {tt('in force now', 'ساري دلوقتي')}</span>
                            {later.length > 0 && <span>· <strong>{later.length}</strong> {tt('starting later', 'هيبدأ لاحقاً')}</span>}
                            {expired.length > 0 && <span>· {tt(`${expired.length} expired, hidden`, `${expired.length} منتهي ومخفي`)}</span>}
                            {unknown.length > 0 && <span>· {tt(`${unknown.length} window unreadable`, `${unknown.length} بمدة مش مقروءة`)}</span>}
                        </div>
                        {inForce.length === 0
                            ? <p className="mb-muted">{tt(`No NOTAMs are in force for ${res.icao} right now.`, `مفيش إشعارات سارية لـ ${res.icao} دلوقتي.`)}</p>
                            : <div className="mb-nt-list">{shown.map(n => {
                                const key = `${res.icao}:${n.number}`;
                                const open = !!ntOpen[key];
                                const long = n.body.length > 150;
                                return <div key={key} className="mb-nt">
                                    <div className="mb-nt-top">
                                        <span className="mb-nt-no" dir="ltr">{n.number}</span>
                                        {(n.subject || n.condition) && <span className="mb-nt-tag">{n.subject}{n.subject && n.condition ? ' · ' : ''}{n.condition}</span>}
                                    </div>
                                    <div className="mb-nt-val" dir="ltr">{stamp(n.start)} → {stamp(n.end)}</div>
                                    <p className={`mb-nt-desc${open ? ' open' : ''}`} dir="ltr">{n.body}</p>
                                    {long && <FileButton variant="ghost" compact onClick={() => setNtOpen(p => ({ ...p, [key]: !p[key] }))}>{open ? tt('Show less', 'أقل') : tt('Show more', 'المزيد')}</FileButton>}
                                </div>;
                            })}</div>}
                        {inForce.length > 8 && !ntAll && <FileButton variant="ghost" compact onClick={() => setNtAll(true)}>{tt(`Show all ${inForce.length} in force`, `اعرض كل الـ${inForce.length} السارية`)}</FileButton>}
                        {later.length > 0 && <div className="mb-nt-later">
                            <div className="mb-nt-later-h">{tt('Starts later, not in force yet', 'هيبدأ لاحقاً، مش ساري دلوقتي')}</div>
                            <ul className="mb-nt-later-list">{later.map(n => <li key={n.number} className="mb-nt-later-i">
                                <span className="mb-nt-no" dir="ltr">{n.number}</span>
                                <span className="mb-nt-later-t mb-nt-num" dir="ltr">{stamp(n.start)} → {stamp(n.end)}</span>
                                {notamSuspect(n, now) && <span className="mb-nt-flag">{tt('date looks wrong in the source', 'التاريخ شكله غلط في المصدر')}</span>}
                            </li>)}</ul>
                        </div>}
                        {unknown.length > 0 && <div className="mb-nt-later">
                            <div className="mb-nt-later-h">{tt('Window not readable from the feed', 'المدة مش مقروءة من المصدر')}</div>
                            <ul className="mb-nt-later-list">{unknown.map(n => <li key={n.number} className="mb-nt-later-i">
                                <span className="mb-nt-no" dir="ltr">{n.number}</span>
                                <span className="mb-nt-num" dir="ltr">{n.validity || '—'}</span>
                                <span className="mb-nt-flag">{tt('check the official source', 'راجع المصدر الرسمي')}</span>
                            </li>)}</ul>
                        </div>}
                    </>}
                <div className="mb-nt-foot">
                    <span>{tt('Last checked', 'آخر تحديث')} <span className="mb-nt-time" dir="ltr">{hhmmss(nt.at)}</span></span>
                    <a className="mb-nt-ais" href="https://www.nansceg.net/ais.html" target="_blank" rel="noopener noreferrer">{tt('Egypt AIS (official)', 'AIS مصر الرسمي')}</a>
                </div>
                <Caption>{eg
                    ? tt('Free third-party feed of international-traffic NOTAMs. Local and operational NOTAMs are missing, so this is not a briefing. Egypt AIS is the reference. Text is shown in English as published. Only NOTAMs in force at the time shown are listed: expired ones are hidden, and ones that start later are listed separately below.', 'مصدر مجاني خارجي لإشعارات الطيران الدولي. الإشعارات المحلية والتشغيلية ناقصة، فالده مش بريفينج. المرجع هو AIS مصر. النص معروض بالإنجليزي زي ما اتنشر. بيعرض الإشعارات السارية بس في الوقت المعروض: المنتهية مخفية، واللي هيبدأ لاحقاً متعرض لوحده تحت.')
                    : tt('Free third-party feed, may be incomplete. The official AIS of the country is the reference. Text is shown in English as published. Only NOTAMs in force at the time shown are listed: expired ones are hidden, and ones that start later are listed separately below.', 'مصدر مجاني خارجي، وممكن يكون ناقص. المرجع هو AIS الرسمي بتاع البلد. النص معروض بالإنجليزي زي ما اتنشر. بيعرض الإشعارات السارية بس في الوقت المعروض: المنتهية مخفية، واللي هيبدأ لاحقاً متعرض لوحده تحت.')}</Caption>
            </Group>;
        })()}
        {arch && res && !res.error && <Group label={`${tt('METAR archive', 'أرشيف METAR')} ${res.icao}`} heading>
            {arch.length === 0 ? <p className="mb-muted">{tt('No past reports found for this station.', 'مفيش تقارير سابقة للمحطة دي.')}</p> : <div dir="ltr">
                {rows.map(r => { const c = atisCard(r.raw, res.icao); const d = decodeMetar(r.raw, 'en'); const w = d.items.find(x => x.label === 'Weather');
                    return <div key={r.t} className="mb-ar">
                        <div className="mb-ar-top"><strong>{hhmm(r.t)}</strong>{d.cat && <span className={`mb-pill mb-${d.cat.toLowerCase()}`}>{d.cat}</span>}</div>
                        <div className="mb-ar-sum">{c.wind} · {c.vis} · {c.cloud}{w ? ` · ${w.value}` : ''} · {c.temp} / {c.dew} · {c.qnh}</div>
                        <div className="mb-ar-raw">{r.raw}</div>
                    </div>; })}
            </div>}
            {arch.length > 24 && !archAll && <FileButton variant="ghost" compact onClick={() => setArchAll(true)}>{tt(`Show all ${arch.length} reports`, `اعرض كل الـ${arch.length} تقرير`)}</FileButton>}
            <Caption>{tt(`${arch.length} reports, newest first, UTC. The free source keeps only about the last 2 days.`, `${arch.length} تقرير، الأحدث أولاً، UTC. المصدر المجاني بيحتفظ بآخر يومين تقريباً.`)}</Caption>
        </Group>}
        {sta && res && !res.error && <Group label={`${tt('Station information', 'معلومات المحطة')} ${res.icao}`} heading>
            {sta.st ? (() => { const st = sta.st; const mv = magVar(st.lat, st.lon); const ex = sta.extra;
                const loc = ex ? new Intl.DateTimeFormat('en-GB', { timeZone: ex.tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()) : '';
                const off = ex ? (new Intl.DateTimeFormat('en-US', { timeZone: ex.tz, timeZoneName: 'shortOffset' }).formatToParts(new Date()).find(p => p.type === 'timeZoneName')?.value ?? '') : '';
                return <div dir={en ? 'ltr' : 'rtl'}><Facts items={[
                    { label: tt('Airport', 'المطار'), value: `${st.name}${st.iata ? ` (${st.iata})` : ''}` },
                    { label: tt('Location', 'الموقع'), value: [st.city, st.country].filter(Boolean).join(', ') || 'N/A' },
                    { label: tt('Coordinates', 'الإحداثيات'), value: `${fmtCoord(st.lat, 'N', 'S')} / ${fmtCoord(st.lon, 'E', 'W')}` },
                    { label: tt('Elevation', 'الارتفاع'), value: st.elev === null ? 'N/A' : `${st.elev} ft / ${Math.round(st.elev * 0.3048)} m` },
                    { label: tt('Timezone', 'المنطقة الزمنية'), value: ex ? `${ex.tz} (${off})` : tt('not available', 'غير متاح') },
                    ...(ex ? [{ label: tt('Local time', 'الوقت المحلي'), value: loc }, { label: tt('Sunrise / sunset (local)', 'الشروق / الغروب (محلي)'), value: `${ex.sunrise} / ${ex.sunset}` }] : []),
                    { label: tt('Magnetic variation', 'الانحراف المغناطيسي'), value: `${Math.abs(mv.decl).toFixed(2)}° ${mv.decl >= 0 ? 'E' : 'W'} (WMM2025)` },
                ]} /></div>; })() : <p className="mb-muted">{tt(`No station data for ${res.icao} in the built-in airport list.`, `مفيش بيانات محطة لـ ${res.icao} في قائمة المطارات.`)}</p>}
            <Caption>{tt('Position and elevation from OurAirports (may differ slightly from official AIP values). Magnetic variation is calculated from the WMM2025 model. Timezone and sun times from Open-Meteo.', 'الموقع والارتفاع من OurAirports (ممكن يختلف شوية عن الـAIP الرسمي). الانحراف المغناطيسي محسوب من نموذج WMM2025. المنطقة الزمنية والشروق من Open-Meteo.')}</Caption>
        </Group>}
        {asked && <Closing>{tt(`Last search: ${asked}. Times are UTC. Decoding is approximate; the raw text is authoritative.`, `آخر بحث: ${asked}. الأوقات UTC. الترجمة تقريبية.`)}</Closing>}
        <Callout title={tt('Notice', 'تنبيه')} tone="warning">{tt('Quick reference only. Not a substitute for official sources, briefing and NOTAM for flight planning. The NOTAM section lists international traffic only.', 'للمعلومة السريعة فقط. مش بديل للمصادر الرسمية والـ briefing وNOTAM في تخطيط الطيران. قسم الـNOTAM بيعرض الإشعارات الدولية بس.')}</Callout>
    </div></div></FileCard>;
}
