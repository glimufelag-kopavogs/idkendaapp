import { load, save, reset, targetKg, iso, addDays, monday, mediaPut, mediaGet, mediaDel, mediaClear, DEMO_COND } from './data.js';
import * as sky from './sky.js';

let ST = await load();
// S vísar á iðkandann sem er „skráður inn“ (ST.me) fyrir gögn iðkanda, annars á sameiginlegu stöðuna.
const ATH = new Set(['profile', 'plan', 'sessions', 'draft', 'attendance', 'safn']);
const cur = () => (ST.athletes || []).find(a => a.id === ST.me) || ST.athletes?.[0];   // óinnskráð: enginn iðkandi enn
const S = new Proxy({}, { get: (_, k) => ATH.has(k) ? cur()[k] : ST[k], set: (_, k, v) => { (ATH.has(k) ? cur() : ST)[k] = v; return true; } });
const SELF = ST.me, acting = () => ST.cloud && ST.me !== SELF;   // þjálfari að skrá fyrir iðkanda
const LOCAL = ST.cloud && ST.role === 'thjalfari' ? await sky.localData() : null;   // aðeins á tölvu þjálfarans
let tab = location.hash.slice(1) || 'idag';
let ui = { exercise: null, pickDay: null, athlete: sessionStorage.getItem('gfk-opna'), feed: 'nytt' };
sessionStorage.removeItem('gfk-opna');

const $ = (sel, el = document) => el.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 29.12.2026: tveir þjálfaraaðgangar. A ('thjalfari') sér og stillir allt. B ('thjalfari_b') sér iðkendur, æfingar, myndbönd, púls og heilsutékk og skrifar endurgjöf og tilkynningar.
const THJ = r => r === 'thjalfari' || r === 'thjalfari_b', isB = () => ST.role === 'thjalfari_b';
const abc = (a, b) => String(a).localeCompare(String(b), 'is');   // nafna- og æfingalistar eru alltaf í stafrófsröð
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const fmt = n => n == null ? '' : String(Math.round(n * 10) / 10).replace('.', ',');
const MON = ['jan.', 'feb.', 'mars', 'apr.', 'maí', 'júní', 'júlí', 'ág.', 'sept.', 'okt.', 'nóv.', 'des.'];
const DAY = ['sun.', 'mán.', 'þri.', 'mið.', 'fim.', 'fös.', 'lau.'];
const dstr = (d, withDay) => { const x = new Date(d + 'T12:00'); return (withDay ? DAY[x.getDay()] + ' ' : '') + x.getDate() + '. ' + MON[x.getMonth()]; };
const e1rm = (kg, reps) => reps <= 1 ? kg : kg * (1 + reps / 30);
// Notkunarskráning í hljóði: hvaða síða er opnuð, hvaða hnappur er notaður, sjálfvirk skráning og villur. Aldrei texti sem iðkandinn skrifar.
// Aðeins í eigin iðkendasýn (ekki þjálfarasýn, ekki þegar þjálfari skoðar sem iðkandi). Sent í slumpum; ef sending bregst er því hent.
const EVQ = []; let evPage = '';
function track(tegund, stadur, gogn) {
  try { if (!ST.cloud || ST.gate || !sky.logEvents || acting() || S.mode === 'coach') return;
    EVQ.push({ tegund, stadur: String(stadur || '').slice(0, 200), ...(gogn ? { gogn } : {}), timi: new Date().toISOString() }); if (EVQ.length >= 40) flushEv(); } catch {}
}
function flushEv() { if (!EVQ.length) return; try { sky.logEvents(EVQ.splice(0)).catch(() => {}); } catch {} }
const dsigs = {};                    // d.at = hvenær opna æfingin (drögin) var síðast snert; notað til að skrá gleymda æfingu sjálfkrafa
const persist = () => {
  const k = ST.me || '', d = ST.athletes?.length ? cur()?.draft : null;
  if (d) { const { at, ...rest } = d, g = JSON.stringify(rest); if ((k in dsigs && g !== dsigs[k]) || (!d.at && !acting())) d.at = Date.now(); dsigs[k] = g; } else dsigs[k] = '';
  drStore(d); save(ST);
};
let UD = null;   // afturköllun sem bíður, sjá toastUndo
function toast(msg) { udEnd(); const t = $('#toast'); t.classList.remove('undo'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 1800); }

const TABS = [
  ['program', 'Prógröm', '<path d="M4 12h16M7 8v8M4 10v4M17 8v8M20 10v4"/>'],
  ['dagbok', 'Dagbók', '<path d="M6 4h12v16H6zM9 8h6M9 12h6M9 16h3"/>'],
  ['eg', 'Ég', '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>'],
];

// ---------- Prógram og drög ----------
const allDays = () => S.plan.weeks.flatMap(w => w.days.map(d => ({ ...d, week: w })));
const doneIds = () => new Set(S.sessions.filter(s => !s.skipped).map(s => s.dayId).filter(Boolean));
const nextIndex = () => {            // dagurinn á eftir síðustu kláruðu æfingu. Röð prógrammsins ræður, líka í dagsettu prógrammi (ósk Eiðs 21.12.2026): dagsetning dagsins hleypir ekki yfir óskráðar æfingar
  const done = doneIds(), days = allDays(); let i = -1;
  days.forEach((d, k) => { if (done.has(d.id)) i = k; });
  return i + 1;
};
const nextDay = () => allDays()[nextIndex()] || null;
// Byrjun prógramms: fyrsta æfing plansins, eða æfing merkt "nytt" eða "vigtun" í planinu (þannig eru fyrstu æfingar Sika-prógramma merktar þegar plan inniheldur fleiri en eitt prógram).
// Prógramasafn (23.12.2026): S.safn = { prog: { key, id, nafn, uppruni, start, at, flat, weeks } | null, stakir: [dagar], eldri: [{ id, nafn, start, lok }] }.
// Auðkenni safnsæfinga byrja á „safn-“ og rekast því aldrei á auðkenni í plan / thol / auka. Hjá þeim sem eru ekki með neitt úr safninu er allt hér óbreytt.
const isSafn = id => typeof id === 'string' && id.startsWith('safn-');
const safnPD = () => (S.safn?.prog?.weeks || []).flatMap(w => w.days), safnSD = () => S.safn?.stakir || [];
const pDays = () => { const L = S.plan.weeks.flatMap(w => w.days), A = safnPD(), B = safnSD(); return A.length || B.length ? [...L, ...A, ...B] : L; };
const scopeDays = id => !isSafn(id) ? S.plan.weeks.flatMap(w => w.days) : safnPD().some(d => d.id === id) ? safnPD() : safnSD().filter(d => d.id === id);   // prógrammið sem æfingin tilheyrir: planið, safnsprógrammið eða stakur dagur
const dayAny = id => allDays().find(d => d.id === id) || (S.safn?.prog?.weeks || []).flatMap(w => w.days.map(d => ({ ...d, week: w }))).find(d => d.id === id) || (d => d ? { ...d, week: { n: 0, note: '', days: [d] } } : undefined)(safnSD().find(d => d.id === id));
const progStartOf = day => { const D = scopeDays(day?.id), i = D.findIndex(d => d.id === day?.id); if (i < 0) return null; for (let j = i; j > 0; j--) if (D[j].nytt === true || D[j].vigtun === true) return D[j]; return D[0]; };
const isStart = id => !!id && progStartOf({ id })?.id === id;
// Líkamsþyngd er skráð EINU SINNI í hverju prógrammi: þegar iðkandinn byrjar í appinu og svo í byrjun hvers nýs prógramms (Eiður 15. og 17.12.2026).
// Komin þyngd í prógramminu (eða síðan fyrsta æfing þess var skráð) = aldrei spurt aftur fyrr en næsta prógramm byrjar.
const progSeg = id => { const st = progStartOf({ id }); if (!st) return []; const D = scopeDays(id), i = D.indexOf(st), j = D.findIndex((d, k) => k > i && (d.nytt === true || d.vigtun === true)); return D.slice(i, j < 0 ? D.length : j); };
const segSes = id => { const ids = new Set(progSeg(id).map(d => d.id)); return S.sessions.filter(x => !x.skipped && x.dayId && ids.has(x.dayId)).sort((a, b) => a.date.localeCompare(b.date)); };
const bwDay = id => { if (!id || !progSeg(id).length || (isSafn(id) && !safnPD().some(d => d.id === id))) return false; const L = segSes(id); return !S.sessions.some(x => x.bw != null && (L.includes(x) || (L.length && x.date >= L[0].date))); };
const bwOk = v => v >= 20 && v <= 250;
const maxDayOf = id => { const dy = id && pDays().find(x => x.id === id); return !!dy && liftTest(dy); };   // max-dagur: líkamsþyngd þarf að fylgja æfingunni (ákvörðun Eiðs 18.12.2026), svo hægt sé að reikna max miðað við þyngd
const bwForm = (id, later) => `<div class="row" style="gap:10px;margin-top:12px"><label class="field grow"><input inputmode="decimal" id="bwnow" placeholder="${(w => w != null ? 'síðast ' + fmt(w) : '')(lastBw())}" aria-label="Líkamsþyngd, kíló"><span>kg</span></label>
  <button class="btn small primary" style="min-height:46px" data-act="bwsave" data-id="${esc(id)}">Vista</button></div>${later ? '<button class="linkbtn" data-act="bwlater" style="margin-top:8px">Seinna</button>' : ''}`;
const bwCard = () => { const id = fid('likamsthyngd') && nextDay()?.id, L = id && bwDay(id) ? segSes(id) : []; return L.length ? `<div class="card"><div class="row between"><h2>Líkamsþyngd</h2><span class="sub">einu sinni í prógrammi</span></div>${bwForm(L[L.length - 1].id)}</div>` : ''; };   // gleymdist í fyrstu æfingu: skráð hér, fylgir síðustu æfingu prógrammsins
const bwGate = x => head('Líkamsþyngd', 'einu sinni í hverju prógrammi') + `<div class="card"><h2>Æfingin er skráð 💪</h2><div class="sub">Hvað ertu mörg kíló?</div>${bwForm(x.id, true)}</div>`;

function lastFor(name) {
  for (const s of [...S.sessions].sort((a, b) => b.date.localeCompare(a.date))) {
    const e = s.entries.find(x => x.name === name);
    if (e && e.sets.some(x => x.kg != null)) return e;
  }
  return null;
}
// Max fyrst (ákvörðun Eiðs 16.12.2026): byrji prógram á max-æfingu koma engar reiknaðar þyngdir inn í prógrammið fyrr en hún er skráð.
// Tölurnar sem iðkandinn skráir í max-æfingunni verða max-tölurnar hans (maxFromSession) og þyngdirnar reiknast út frá þeim.
const isMaxIt = it => 'smx' in it ? !!it.smx : /(^|\s)max($|\s)/i.test(`${it.w || ''}   ${it.sr || ''}`);   // smx: lína úr safni segir sjálf hvort hún er max-próf (textinn þar er á ensku, t.d. „75% of max effort“)
const maxLocked = day => { if (isSafn(day?.id)) return false; const st = progStartOf(day); return !!st && liftTest(st) && !S.sessions.some(x => x.dayId === st.id && !x.skipped); };
const dayOfItem = it => pDays().find(d => d.items.includes(it)) || (S.draft?.entries.some(e => e.target === it) ? pDays().find(d => d.id === S.draft.dayId) : null);
// Læstar eru línur sem byggja á maxi: prósentulínur og tölur merktar * (í Sika-prógrömmum eru þær miðaðar við 100 kg max, þ.e. „30 kg *“ = 30 % af maxi).
// Tækjaval á sprettæfingum (23.12.2026): lyfta með "afbrigdi" á sér útgáfu fyrir hvert tæki (uti / assault / bretti). afb(it, v) skilar línunni eins og hún er á valda tækinu;
// það sem vantar í afbrigðið kemur úr lyftunni sjálfri. Lyfta án afbrigða kemur óbreytt til baka (sami hlutur). Hámarkshraði á tæki er max-tala í km/klst, ekki kg.
const TAEKI = { uti: 'Úti', assault: 'Assault', bretti: 'Bretti' }, TAEKI_A = { assault: 'Assault-brettinu', bretti: 'hlaupabrettinu' };
const hradi = ref => /^hámarkshraði/i.test(ref || ''), mxEin = k => hradi(k) ? 'km/klst' : 'kg', hrKey = v => `hámarkshraði – ${v}`;
const hasAfb = it => !!it?.afbrigdi && typeof it.afbrigdi === 'object' && !Array.isArray(it.afbrigdi), afbDay = d => (d?.items || []).some(hasAfb);
const taekiNu = () => (S.draft?.taeki in TAEKI ? S.draft.taeki : null) || [...S.sessions].sort((a, b) => b.date.localeCompare(a.date)).find(x => x.taeki in TAEKI)?.taeki || 'uti';
const AFB = new WeakMap();
const afb = (it, v = taekiNu()) => { if (!hasAfb(it)) return it; const a = it.afbrigdi[v]; if (!a || typeof a !== 'object') return it;
  const m = AFB.get(it) || AFB.set(it, {}).get(it); return m[v] ||= { ...it, ...Object.fromEntries(['sr', 'w', 'ref', 'pct', 'note'].filter(k => k in a).map(k => [k, a[k]])) }; };
const hrMark = it => { const mx = S.profile.maxes?.[it.ref]; return mx ? Math.round(it.pct * mx / 10) / 10 : null; };   // markhraði í km/klst, einn aukastafur
const lockedIt = it => !!it && !hradi(it.ref) && ((it.pct && it.ref) || (it.w || '').includes('*')) && maxLocked(dayOfItem(it));
const lockPct = it => it.pct || (/^([\d.,]+) kg \*$/.exec(it.w || '') || [])[1] || null;
// Viðmið línu getur líka verið „líkamsþyngd“ (aukaæfingar í Sika-prógrömmum): þá gildir síðasta skráða vigtun.
const mxAll = () => { const bw = lastBw() ?? (isSafn(S.draft?.dayId) && bwOk(S.draft?.bw) ? S.draft.bw : null); return bw != null ? { ...S.profile.maxes, 'líkamsþyngd': bw } : S.profile.maxes; };
const tKg = it => lockedIt(it) || hradi(it.ref) ? null : targetKg(it, mxAll());
const maxKey = (it, name) => { if (it?.ref) return it.ref; const n = name.toLowerCase().trim(); if (n in S.profile.maxes) return n;
  const b = n.replace(/^competition /, '');
  return /^(squat|high bar squat|low bar squat|hnébeygja)$/.test(b) ? 'hnébeygja' : /^(bench press|bekkpressa)$/.test(b) ? 'bekkpressa' : /^(deadlift|réttstöðulyfta)$/.test(b) ? 'réttstöðulyfta' : n; };
function maxFromSession(ses, onlyMissing) {      // skráð max-æfing: þyngsta settið í hverri max-lyftu verður max-talan
  const day = pDays().find(d => d.id === ses.dayId); if (!day || !liftTest(day) || ses.skipped) return [];
  const all = !!day.test || /max-próf/i.test(day.title || ''), out = [];
  for (const e of ses.entries || []) { const it = day.items.find(x => x.name === e.name); if (!it || !(isMaxIt(it) || (all && it.ref && !it.pct && it.ref !== 'líkamsþyngd'))) continue;   // undirmax-línur (t.d. 85 % af maxi) og líkamsþyngdarlínur eru aldrei max-tala
    const kg = Math.max(0, ...e.sets.filter(x => x.done !== false).map(x => +x.kg || 0)); if (!kg) continue;
    const k = maxKey(it, e.name); if (onlyMissing ? !S.profile.maxes[k] : S.profile.maxes[k] !== kg) { S.profile.maxes[k] = kg; out.push(k); } }
  return out;
}
function maxSync() {                // max-æfingar sem voru skráðar áður en appið fór að færa maxið sjálft: fyllir aðeins í max-tölur sem vantar
  if (acting() || S.mode === 'coach' || !S.plan?.weeks?.length) return;
  const ch = [...S.sessions].filter(x => x.dayId && x.entries?.length).sort((a, b) => b.date.localeCompare(a.date)).flatMap(x => maxFromSession(x, true));
  if (ch.length) persist();
}
// Lyfta á tíma (17.12.2026): „3×10 sek hvor hlið“. Sekúndur settsins geymast í sek, endurtekningar (reps) eru þá tómar.
const cplx = it => { const m = it && it.reps == null && /^\s*\d+\s*×\s*(\d+(?:\s*\+\s*\d+)+)\s*$/.exec(it.sr || ''); return m ? { t: m[1].replace(/\s/g, ''), n: parseInt(m[1]) } : null; };   // samsett æfing, „5×5+5“: talan í reitnum er fyrri hlutinn, textinn sýnir allt
const baseE = e => { const b = e.base || baseOf(e.target), c = cplx(e.target); return c && b.reps == null ? { ...b, reps: c.n } : b; };
const timedIt = it => it?.reps == null && /\d\s*sek(?![a-záðéíóúýþæö])/i.test(it?.sr || '');
const planSek = it => { const m = timedIt(it) && /×\s*(\d+)\s*sek/i.exec(it.sr); return m ? +m[1] : null; };   // bil („10–15 sek“) fyllist ekki út
const timedEx = e => e.sets.some(x => x.sek != null) || (timedIt(e.target) && !e.sets.some(x => x.reps != null));
const setV = x => x.sek != null ? fmt(x.sek) + ' sek' : fmt(x.reps);
function baseOf(it) {               // það sem æfingin byrjar með: prógrammið, eða síðasta þyngd ef prógrammið gefur enga
  const fast = !it.pct && it.w && /kg/.test(it.w) && !it.w.includes('*') ? num(it.w.replace('+', '')) : null;   // föst þyngd, t.d. „60 kg“
  if (lockedIt(it)) return { n: it.sets, reps: it.reps ?? cplx(it)?.n ?? null, sek: planSek(it), kg: null };   // max-æfingin óskráð: engin þyngd fyrr en maxið liggur fyrir
  return { n: it.sets, reps: it.reps ?? cplx(it)?.n ?? null, sek: planSek(it), kg: tKg(it) ?? fast ?? lastFor(it.name)?.sets[0]?.kg ?? null };
}
// Ein færsla á æfingadag (16.12.2026): sé sami dagur prógrammsins þegar skráður sama dag uppfærist sú færsla (sama auðkenni, „Breytt“ í afritinu)
// í stað þess að ný verði til. Áður varð hver vistun að sjálfstæðri færslu og sama æfingin taldist tvisvar eða þrisvar.
const sameSes = (date, dayId, condId) => S.sessions.find(x => !x.skipped && x.date === date && (condId ? x.cond && x.condId === condId : !x.cond && !!dayId && x.dayId === dayId)) || null;
function sesPut(ses) {
  const old = sameSes(ses.date, ses.dayId, ses.cond ? ses.condId : null);
  if (!old) { S.sessions.push(ses); return ses; }
  if (ses.cond) { old.res = { ...(old.res || {}), ...(ses.res || {}) }; if (ses.maela) old.maela = ses.maela; if (ses.skjar) old.skjar = [...(old.skjar || []).filter(a => !ses.skjar.some(b => b.media === a.media)), ...ses.skjar]; }
  else { const nw = new Map(ses.entries.map(e => [e.name, e])), had = new Set(old.entries.map(e => e.name));
    old.entries = [...old.entries.map(o => { const n = nw.get(o.name); return n ? { ...n, ...(n.orig == null && o.orig ? { orig: o.orig } : {}) } : o; }), ...ses.entries.filter(e => !had.has(e.name))]; }
  old.media = [...(old.media || []), ...(ses.media || []).filter(m => !(old.media || []).some(o => o.id === m.id))];   // myndbönd beggja haldast
  if (ses.note) old.note = ses.note; if (ses.bw != null) old.bw = ses.bw; if (ses.rpe != null) old.rpe = ses.rpe; if (ses.taeki) old.taeki = ses.taeki;
  if (!acting()) { delete old.skrad_af; delete old.maxbidur; }   // iðkandinn skráði sjálfur ofan í niðurstöðu þjálfara: hans tölur gilda
  if (ses.upp) old.upp = { ...(old.upp || {}), ...Object.fromEntries(Object.entries(ses.upp).map(([k, v]) => [k, { ...v, ...(old.upp?.[k]?.g ? { g: true } : {}) }])) };
  old.edited = new Date().toISOString(); if (!ses.auto) delete old.auto; if (!acting()) old.seen = false;
  return old;
}
function makeDraft(day) {
  const d = makeDraft0(day), was = sameSes(d.date, day.id, null);   // æfing sem er þegar skráð í dag opnast með tölunum sem voru skráðar, ekki tölum prógrammsins
  if (was) for (const e of d.entries) { const o = was.entries.find(x => x.name === e.name); if (o?.sets.length) e.sets = o.sets.map(z => ({ kg: z.kg ?? null, reps: z.reps ?? null, ...(z.sek != null ? { sek: z.sek } : {}), done: true })); }
  return d;
}
function makeDraft0(day) {
  const tk = afbDay(day) ? taekiNu() : null;
  return { key: day.id, dayId: day.id, title: day.title, date: iso(new Date()), note: '', media: [], ...(tk ? { taeki: tk } : {}),
    entries: day.items.map(it0 => { const it = afb(it0, tk || 'uti'), base = baseOf(it);
      return { name: it.name, target: it, base, ...(it.ss ? { ss: 'p-' + it.ss } : {}), sets: Array.from({ length: base.n }, () => ({ kg: base.kg, reps: base.reps, ...(base.sek != null ? { sek: base.sek } : {}), done: true })) };
    }) };
}
// Upptökur (16.12.2026): lyfta með "upptaka" í prógramminu á að vera tekin upp. Færslan geymir s.upp = { [lyfta]: { t: 'banki' | 'greining', pct, g } };
// g = iðkandinn sagðist hafa gleymt að taka upp. Myndbandið sjálft er í s.media (ex = heiti lyftu) og fer á Drive þjálfara.
const CAM = '<svg class="camic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.2"/></svg>';   // sama myndavél á æfingadegi, í töflu og á lyftunni sjálfri
const hasUpp = it => !!it?.upptaka && typeof it.upptaka === 'object', dayUpp = d => (d.items || []).some(hasUpp);
const uppT = u => u?.tilgangur === 'banki' ? 'banki' : 'greining';
const uppTxt = u => [u?.hvad, u?.sjonarhorn].map(x => String(x || '').trim()).filter(Boolean).join(' · ');
const uppVid = (x, name) => (x.media || []).filter(m => m.ex === name && m.kind === 'video');
const uppMissing = x => Object.keys(x.upp || {}).filter(n => !uppVid(x, n).length && !x.upp[n].g);
const uppOf = (d, entries) => { const o = {}; for (const e of d.entries || []) { const u = e.target?.upptaka; if (u && typeof u === 'object' && entries.some(x => x.name === e.name)) o[e.name] = { t: uppT(u), ...(e.target.pct ? { pct: e.target.pct } : {}) }; } return Object.keys(o).length ? { upp: o } : {}; };
const uppItem = (x, name) => x.auxId ? (cur().auka || []).find(p => p.id === x.auxId)?.items?.find(it => it.name === name)?.upptaka || null : pDays().find(d => d.id === x.dayId)?.items.find(it => it.name === name)?.upptaka || null;
const uppInput = (sid, name) => `<input type="file" accept="video/*" data-uppvid="${esc(sid)}" data-ex="${esc(name)}" hidden>`;
const mMiss = new Set(), MISS_TXT = '<span class="chg">ekki komið úr síma iðkanda</span>';
function uppState(m, own) {
  if (m.drive) return THJ(ST.role) ? `<a href="https://drive.google.com/file/d/${esc(m.drive)}/view" target="_blank" rel="noopener">Opna á Drive</a>` : 'komið til þjálfara ✓';
  if (!ST.cloud) return 'vistað í þessu tæki';
  if (!own) return `<span data-uppst="${esc(m.id)}">${mMiss.has(m.id) ? MISS_TXT : 'á leið á Drive'}</span>`;   // mMiss: skráin er ekki komin upp úr tæki iðkandans
  const u = sky.mediaUp(m.id);
  return u === 'fail' ? '<span class="chg">fór ekki upp</span> · <button class="linkbtn" data-act="upretry" style="padding:0">Reyna aftur</button>' : u === 'done' ? 'komið upp, á leið til þjálfara' : `hleðst upp <span data-uppct="${esc(m.id)}">${sky.mediaPct(m.id) ?? 0} %</span>${m.bitar ? ' · hafðu appið opið' : ''}`;
}
// ---------- Max-myndbönd sem vantar (21.12.2026) ----------
// Iðkandi sem hefur skráð max-próf en ekki skilað myndbandi af max-lyftunum sér spjald efst á Prógröm með einni línu á hverja lyftu.
// Reiknað úr skráðum æfingum; myndbandið fer sömu leið og önnur myndbönd á skráða æfingu (data-uppvid).
const MAXVID = true;                 // false slekkur á spjaldinu hjá öllum
const MAXVID_EKKI = ['845f8275-bc51-4851-95ca-31b3763741c5'];   // prufuiðkandinn fær það ekki nema „gfk-maxvid-profa“ sé sett í þessu tæki
const mxLift = e => e.sets?.length === 1 && +e.sets[0].reps === 1 && +e.sets[0].kg > 0;   // max-lyfta: 1×1 með þyngd
const mxNo = new Set();              // skrá sem er skráð á æfinguna en er hvorki í þessu tæki né komin upp
const mxSt = m => m.drive || !ST.cloud ? 'ok' : sky.mediaUp(m.id) === 'done' || sky.mediaInfo(m.id) ? 'leid' : sky.mediaUp(m.id) === 'fail' ? 'fail' : mxNo.has(m.id) ? 'no' : 'wait';
function maxVant() {                 // allar max-lyftur með stöðu myndbands; tvískráð max-próf telst einu sinni og fylgir nýjustu æfingunni
  const L = S.sessions.filter(x => !x.skipped && /max-próf/i.test(x.title || '')).sort((a, b) => b.date.localeCompare(a.date) || String(b.id).localeCompare(String(a.id))), seen = new Set(), out = [];
  for (const s of L) for (const e of s.entries || []) { if (!mxLift(e)) continue;
    const kg = +e.sets[0].kg, k = [s.title, e.name, kg].join('|'); if (seen.has(k)) continue; seen.add(k);
    const vids = L.filter(q => q.title === s.title && q.entries?.some(z => z.name === e.name && mxLift(z) && +z.sets[0].kg === kg)).flatMap(q => uppVid(q, e.name));
    const gl = !vids.length && L.some(q => q.title === s.title && q.upp?.[e.name]?.g);   // iðkandinn svaraði „Tók ekki upp myndband“
    const st = vids.map(mxSt), best = ['ok', 'leid', 'wait', 'fail', 'no'].find(x => st.includes(x)) || (gl ? 'gl' : 'none');
    out.push({ sid: s.id, title: s.title, ex: e.name, kg, date: s.date, st: best, m: vids[st.indexOf(best)] || null }); }
  return out;
}
const mxOn = () => MAXVID && fid('upptokur') && (acting() || !THJ(ST.role)) && (!MAXVID_EKKI.includes(cur().id) || !!localStorage.getItem('gfk-maxvid-profa'));
const mxDone = x => x.st === 'ok' || x.st === 'leid';
const mxSvarad = x => mxDone(x) || x.st === 'gl' || x.st === 'wait';   // búið að svara: myndband komið eða á leiðinni, eða „tók ekki upp“
// Gluggi eins og heilsutékkið (ósk Eiðs 22.12.2026): appið opnast ekki fyrr en hver max-lyfta er komin með myndband eða svarið „Tók ekki upp myndband“. Gildir um alla sem hafa skráð max-próf.
function maxGate() {
  if (!mxOn() || (acting() && ui.mxLater)) return '';
  const A = maxVant(), open = new Set(A.filter(x => !mxSvarad(x)).map(x => x.title)), L = A.filter(x => open.has(x.title)); if (!L.length) return '';
  const n = L.filter(x => !mxSvarad(x)).length;
  return head('Max-myndbönd', 'Svaraðu til að halda áfram') + (acting() ? `<div class="note coach" style="margin:0 0 12px">Svona birtist þetta hjá <b>${esc(cur().profile.name)}</b> þegar appið er opnað.</div>` : '') + `<div class="card" id="maxgate"><h2>Max-myndböndin vantar</h2>
    <div class="sub">Flott að þú kláraðir max-prófið! Settu inn myndband af hverri lyftu svo við getum farið yfir tæknina með þér.</div>
    <div class="mxlist">${L.map(x => `<div class="mxrow gate"><span class="grow"><b>${esc(x.ex)}</b><br><span class="sub">${esc(fmt(x.kg))} kg · ${+x.date.slice(8)}.${+x.date.slice(5, 7)}.</span></span>
      ${mxDone(x) ? '<span class="mxok">✓ Komið</span>' : x.st === 'wait' ? '<span class="mxok">✓ Hleðst upp</span>' : x.st === 'gl' ? '<span class="sub">Tók ekki upp</span>' : acting() ? '<span class="sub chg">Ósvarað</span>' : `<span class="mxval">${x.st === 'fail' ? '<span class="sub chg">Fór ekki upp</span>' : ''}<label class="btn small primary">${x.st === 'fail' ? 'Reyna aftur' : 'Hlaða inn myndbandi'}${uppInput(x.sid, x.ex)}</label>
        <button class="btn small" data-act="mxno" data-id="${esc(x.sid)}" data-ex="${esc(x.ex)}">Tók ekki upp myndband</button></span>`}</div>`).join('')}</div>
    ${acting() ? '<button class="btn primary block" style="margin-top:14px" data-act="mxlater">Halda áfram</button>' : `<div class="sub" style="margin-top:12px">Appið opnast þegar þú hefur svarað${n > 1 ? ' öllum ' + n : ''}.</div>`}</div>`;
}
function maxCard() {
  if (!mxOn()) return '';
  const A = maxVant(), open = new Set(A.filter(x => !mxDone(x) && x.st !== 'gl').map(x => x.title)), L = A.filter(x => open.has(x.title)); if (!L.length) return '';
  const btn = (x, t) => `<label class="btn small primary">${t}${uppInput(x.sid, x.ex)}</label>`;
  return `<div class="card" id="maxvid"><h2>Max-myndböndin vantar</h2>
    <div class="sub">Flott að þú kláraðir max-prófið! Settu inn myndband af hverri lyftu svo við getum farið yfir tæknina með þér.</div>
    <div class="mxlist">${L.map(x => `<div class="mxrow"><span class="grow"><b>${esc(x.ex)}</b><br><span class="sub">${esc(fmt(x.kg))} kg · ${+x.date.slice(8)}.${+x.date.slice(5, 7)}.</span></span>
      ${mxDone(x) ? '<span class="mxok">✓ Komið</span>' : x.st === 'gl' ? '<span class="sub">Tók ekki upp</span>' : x.st === 'wait' ? `<span class="sub">${uppState(x.m, true)}</span>` : x.st === 'fail' ? `<span class="mxfail"><span class="sub chg">Fór ekki upp</span>${btn(x, 'Reyna aftur')}</span>` : btn(x, 'Hlaða inn myndbandi')}</div>`).join('')}</div></div>`;
}
let mxT = null;
function mxTick() {                  // á meðan myndband hleðst upp: staðan uppfærist án þess að síðan teiknist öll upp á nýtt
  clearTimeout(mxT); if (!$('#maxvid')) return;
  const W = maxVant().filter(x => x.st === 'wait'); if (!W.length) return;
  Promise.all(W.map(async x => { let b = null; try { b = await mediaGet(x.m.id); } catch (e) {} if (!b) mxNo.add(x.m.id); })).then(() => { mxT = setTimeout(() => {
    const el = $('#maxvid'); if (!el) return; if (maxGate()) return render();   // skráin fannst hvorki í tækinu né á leiðinni: glugginn tekur við
    const h = maxCard();
    if (!h) { toast('Myndböndin eru komin 💪'); return render(); }
    el.outerHTML = h; mxTick(); }, 2500); });
}
function uppList(x, own) {           // ein lína á hverja lyftu sem átti að taka upp: myndband, „gleymdi“ eða vantar
  const names = Object.keys(x.upp || {}); if (!names.length) return '';
  return `<div class="upplist">${names.map(n => { const v = uppVid(x, n), u = x.upp[n];
    return `<div class="upprow"><span>${CAM} <b>${esc(n)}</b> <span class="sub">${u.t === 'banki' ? 'æfingabanki' : 'greining'}</span></span>
      <span class="sub">${v.length ? v.map(m => uppState(m, own)).join(' · ') : `<span class="chg">${u.g ? 'gleymdi að taka upp' : 'myndband vantar'}</span>`}</span>
      ${own && !v.length ? `<label class="linkbtn">Setja inn myndband${uppInput(x.id, n)}</label>` : ''}</div>`; }).join('')}</div>`;
}
function uppGate(x) {                // strax eftir að æfing er skráð: myndbönd sem vantar. Æfingin er þegar vistuð.
  const miss = uppMissing(x), rest = Object.keys(x.upp).filter(n => !miss.includes(n));
  return head('Upptökur', dstr(x.date, true)) + `<div class="card">
    <h2>${ui.uppRe ? esc(x.title || 'Æfing') : 'Æfingin er skráð 💪'}</h2>
    <div class="sub">Þú átt eftir að setja inn myndband á: <b>${esc(miss.join(', '))}</b>.</div>
    ${miss.map(n => { const t = uppTxt(uppItem(x, n)); return `<div class="ex"><h3>${CAM} ${esc(n)}</h3>${t ? `<div class="sub">${esc(t)}</div>` : ''}
      <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap"><label class="btn small primary" style="min-height:44px;font-size:var(--f5)">Setja inn myndband${uppInput(x.id, n)}</label>
      <button class="btn small ghost" data-act="uppgl" data-id="${esc(x.id)}" data-ex="${esc(n)}">Ég gleymdi að taka upp</button></div></div>`; }).join('')}
    ${rest.length ? `<div class="sub" style="margin-top:12px">${rest.map(n => `${esc(n)}: ${uppVid(x, n).length ? 'myndband komið ✓' : 'gleymdi að taka upp'}`).join('<br>')}</div>` : ''}
    ${miss.length > 1 ? `<button class="btn block" style="margin-top:14px" data-act="uppglall" data-id="${esc(x.id)}">Ég gleymdi að taka upp, allar ${miss.length}</button>` : ''}
    <div class="sub" style="margin-top:12px">Þú getur bætt myndbandi við seinna undir Dagbók.</div>
  </div>`;
}
const maxMb = f => ST.cloud && !f.type.startsWith('video') ? 50 : 300;   // stór myndbönd fara upp í bútum
const big = f => ST.cloud ? sky.partsFor(f) : {};
const draftEntries = d => d.entries.map(x => ({ name: x.name, sets: x.sets.filter(s => s.done).map(s => ({ kg: s.kg, reps: s.reps, ...(s.sek != null ? { sek: s.sek } : {}), done: true })), ...(x.ss ? { ss: x.ss } : {}), ...(cplx(x.target) ? { cx: cplx(x.target).t } : {}), ...(x.target && (changed(x) || x.sets.some(s => !s.done)) ? { orig: targetText(x.target) } : {}), ...(x.note?.trim() ? { note: x.note.trim() } : {}) })).filter(x => x.sets.length);
// Vinnudrög (28.12.2026): æfingablokkin (exBlock) vinnur á drögum dagsins, eða á afriti skráðrar æfingar þegar henni er breytt í dagbókinni.
const edOn = () => tab === 'dagbok' && !!ui.editSes?.entries, vDrog = () => edOn() ? ui.editSes : S.draft;
const draftLive = d => !!d && !!(d.edited || d.note || d.rpe != null || d.media?.length || d.bw != null || d.entries?.some(e => e.note?.trim()) || (d.added && d.entries?.length));   // iðkandinn hefur byrjað á æfingunni
const AUTO_MS = 3 * 36e5;            // gleymd æfing: skráð sjálfkrafa þremur tímum eftir síðustu snertingu
function autoLog() {                 // aðeins í eigin iðkendasýn; þjálfari sem skoðar sem iðkandi skráir ekkert sjálfkrafa
  if (ST.gate || S.mode === 'coach' || acting()) return false;
  const c = autoCond();
  const d = S.draft; if (!draftLive(d) || !d.at || Date.now() - d.at < AUTO_MS) return c;
  const entries = draftEntries(d), media = d.media || []; if (!entries.length && !media.length) return c;
  const sv = sesPut({ id: 's-' + Date.now(), date: iso(new Date(d.at)), dayId: d.dayId, title: d.title, note: d.note, ...(d.bw != null ? { bw: d.bw } : {}), ...(d.taeki ? { taeki: d.taeki } : {}), ...uppOf(d, entries), entries, media, seen: false, auto: true }); maxFromSession(sv);
  S.draft = null; ui.pickDay = null; ui.lift = null; ui.liftDay = null; persist(); setTimeout(() => autoDlg(sv), 300); track('sjalfvirkt', 'lyftingar');
  return true;
}
// Æfing sem skráðist sjálfkrafa (19.12.2026): gluggi sem þarf að loka, ekki tilkynning sem hverfur. Annars lítur út eins og æfingin hafi týnst.
function autoDlg(s) {
  if (!s?.id) return toast('Æfingin var skráð sjálfkrafa'); $('#autodlg')?.remove();
  const el = document.createElement('dialog'); el.id = 'autodlg'; el.className = 'rpedlg'; el.setAttribute('aria-labelledby', 'autodlgh');
  el.innerHTML = `<h3 id="autodlgh" tabindex="-1" autofocus style="outline:0">Æfingin er komin í Dagbók</h3><div class="sub">${esc(s.title || 'Æfing')}</div>
    <p style="margin:12px 0 0">Þú laukst henni ekki, svo appið skráði hana eins og hún stóð. Ekkert týndist. Þú getur opnað hana í Dagbók og breytt henni.</p>
    <div class="gmx"><button type="button" class="btn primary block" data-autoans="1">Opna í Dagbók</button><button type="button" class="btn block" data-autoans="0">Í lagi</button></div>`;
  el.addEventListener('close', () => el.remove());
  el.addEventListener('click', ev => { const b = ev.target.closest('[data-autoans]'); if (!b) return; el.close(); if (b.dataset.autoans !== '1') return;
    ui.logTab = 'aefingar'; ui.fbOpen = s.id; const her = tab === 'dagbok'; location.hash = '#dagbok'; if (her) render(); });
  document.body.appendChild(el); el.showModal();
}
// Óvistuð æfing geymist líka á tækinu (19.12.2026). Annars tapast hún ef netið dettur út og appið lokast áður en hún nær í skýið.
// Við opnun: afritið á tækinu tekur við ef það er nýrra en það sem skýið geymir og æfingin hefur ekki verið skráð síðan.
const DR_K = 'gfk-drog'; let drDone = false;
function drStore(d) { try { if (!ST.cloud || ST.gate || !drDone || acting()) return; draftLive(d) ? localStorage.setItem(DR_K, JSON.stringify({ me: ST.me, d })) : localStorage.removeItem(DR_K); } catch {} }
function drRestore() {
  if (drDone || !ST.cloud || ST.gate || !ST.athletes?.length || acting()) return; drDone = true;
  let b = null; try { b = JSON.parse(localStorage.getItem(DR_K) || 'null'); } catch {}
  const d = b?.d, t = d?.at || 0, me = cur(), c = me.draft;
  if (!b || b.me !== ST.me || !draftLive(d) || !Array.isArray(d.entries)) return;
  const skrad = me.sessions.some(s => !s.cond && !s.aux && !s.glima && (s.dayId || null) === (d.dayId || null) && Math.max(+String(s.id).slice(2) || 0, Date.parse(s.edited || '') || 0) > t);
  if (skrad || Date.now() - t > 2 * 864e5 || (c && (c.at || 0) >= t)) { if (!draftLive(c)) localStorage.removeItem(DR_K); return; }
  me.draft = d; const { at, ...rest } = d; dsigs[ST.me || ''] = JSON.stringify(rest);   // tíminn helst: æfing sem er eldri en þrír tímar skráist sjálfkrafa eins og áður
  persist(); track('drog_sott', 'lyftingar'); setTimeout(() => toast('Óvistaða æfingin þín var sótt'), 600);
}
function openBar(coach) {            // föst lína yfir flipunum meðan æfing er opin og iðkandinn er annars staðar í appinu
  const cm = ui.condMedia;
  if (!coach && cmActive(cm) && !(tab === 'program' && ui.condDay === cm.id)) { const day = condFind(cm.id)?.day;
    if (day) return `<div class="openbar"><button class="linkbtn grow" data-act="condgo"><i></i>${esc('Æfing ' + day.code + ' – ' + day.name)}<span class="sub"> · í gangi</span></button><button class="btn small primary" data-act="condfin">Ljúka</button></div>`; }
  const d = S.draft; if (coach || !draftLive(d) || (tab === 'program' && ui.lift === 'skra')) return '';
  return `<div class="openbar"><button class="linkbtn grow" data-act="opengo"><i></i>${esc(d.title)}<span class="sub"> · í gangi</span></button><button class="btn small primary" data-act="finish">Ljúka</button></div>`;
}
function taekiBox(d, day) {          // val á tæki á sprettdegi og hámarkshraðapróf þegar hraðann vantar á valda tækinu
  if (!afbDay(day)) return ''; const v = d.taeki in TAEKI ? d.taeki : 'uti', k = hrKey(v), mx = S.profile.maxes?.[k], tharf = v !== 'uti' && d.entries.some(e => e.target?.ref === k);
  return `<div class="taeki"><span class="sub">Hvar hleypurðu?</span><div class="seg" role="group" aria-label="Hvar hleypurðu?">${Object.entries(TAEKI).map(([id, n]) => `<button data-act="taeki" data-v="${id}" aria-pressed="${id === v}">${n}</button>`).join('')}</div></div>
    ${!tharf ? '' : !mx || ui.hrProf ? `<div class="note hrprof"><b>Hámarkshraðapróf á ${TAEKI_A[v]}</b><br>${v === 'bretti' ? 'Stilltu brettið á 10% halla (eða hæsta halla sem það nær). ' : ''}Upphitun, svo 2 × 6 sek allt út með fullri hvíld. Skráðu hæsta hraða sem skjárinn sýndi (km/klst).
      <div class="row" style="gap:10px;margin-top:10px"><label class="field grow"><input inputmode="decimal" id="hrtala" value="${ui.hrProf && mx ? fmt(mx) : ''}" aria-label="Hámarkshraði, kílómetrar á klukkustund"><span>km/klst</span></label><button class="btn small primary" style="min-height:46px" data-act="hrsave">Vista</button></div>
      ${mx ? '<button class="linkbtn" data-act="hrprof" style="margin-top:6px">Hætta við</button>' : ''}</div>`
      : `<div class="row between" style="margin-top:8px"><span class="sub">Hámarkshraði á ${TAEKI_A[v]}: <b>${fmt(mx)} km/klst</b></span><button class="linkbtn" data-act="hrprof" style="padding:0">Mæla aftur</button></div>`}`;
}
function currentDraft() {
  const want = ui.pickDay || S.draft?.key || nextDay()?.id || 'frjals';
  if (S.draft && S.draft.key === want) { S.draft.media ||= []; return S.draft; }
  const day = dayAny(want);
  S.draft = day ? makeDraft(day) : { key: 'frjals', dayId: null, title: 'Lyftingaæfing', date: iso(new Date()), note: '', media: [], entries: [] };
  persist();
  return S.draft;
}
const targetText = it => {
  if (hradi(it.ref) && it.pct) { const h = hrMark(it); return (it.sr || `${it.sets}×${it.reps}`) + (h ? ` · ≈ ${fmt(h)} km/klst` : ` · ${fmt(it.pct)} % af hámarkshraða`); }
  const kg = tKg(it);
  // „+5 kg *“ og „35 kg alls *“ eru líka miðaðar við viðmið (max eða líkamsþyngd): vanti viðmiðið sést talan úr prógramminu og við hvað hún miðast, í stað þess að hverfa.
  const af = it.ref === 'líkamsþyngd' ? 'líkamsþyngd' : 'maxi', pcT = () => { const pc = lockPct(it), w = (it.w || '').replace(/\s*\*/g, ''); return /^[\d.,]+ kg$/.test(w) || !/kg/.test(w) ? (pc ? ` · ${typeof pc === 'number' ? fmt(pc) : pc} % af ${af}` : '') : ` · ${w} (miðað við 100 kg ${af === 'maxi' ? 'max' : af})`; };
  // Það sem fylgir tölunni í prógramminu („+“, „samtals“, „í hvora hönd“, „léttara ef þarf“) fylgir líka útreiknuðu þyngdinni.
  const kgT = () => { const m = (it.w || '').includes('*') && /^(\+?)\s*[\d.,]+ kg\s*(,?)\s*(.*)$/.exec((it.w || '').replace(/\s*\*/g, '').trim()); return `${m ? m[1] : ''}${fmt(kg)} kg${m && m[3] ? m[2] + ' ' + m[3] : ''}`; };
  if (lockedIt(it)) return (it.sr || `${it.sets}×${it.reps}`) + pcT();
  return (it.sr || `${it.sets}×${it.reps}`) + (kg ? ` · ${kgT()}` : it.w && /kg/.test(it.w) ? (it.pct || it.w.includes('*') ? pcT() : ` · ${it.w}`) : '');   // „30 kg *“ er 30 % af maxi, ekki 30 kg: vanti maxið má talan ekki líta út eins og þyngd
};
// Heiti lyftu; hlekkur á myndband ef lyftan er með url (http/https) í prógramminu.
const nm = (it, name = it.name) => /^https?:\/\//i.test(it?.url || '') ? `<a class="vid" href="${esc(it.url)}" target="_blank" rel="noopener">${esc(name)}</a>` : esc(name);
const hint = it => it ? (it.note || (it.w && !/kg/.test(it.w) ? it.w : '')) : '';
const es = e => e.txt || summ(e.sets, e.cx);
const esCell = e => esc(es(e)) + (e.orig ? `<br><span class="sub">Samkvæmt prógrammi: ${esc(e.orig)}</span>` : '') + (e.note ? `<br><span class="sub">„${esc(e.note)}“</span>` : '');
const planKg = it => lockedIt(it) ? null : targetKg(it, mxAll()) ?? (!it.pct && it.w && /kg/.test(it.w) && !it.w.includes('*') ? num(it.w.replace('+', '')) : null);
function changed(e) {              // víkur skráningin frá því sem prógrammið segir?
  const d = diffs(e); return !!d && (d.n || d.reps || d.kg);
}
const sameV = (a, b) => (a ?? null) === (b ?? null) || String(a ?? '') === String(b ?? '');
function diffs(e) {                // hvað víkur frá upphaflegu: fjöldi setta, endurtekningar, þyngd
  if (!e.target) return null;
  const b = baseE(e);
  return { n: e.sets.length !== b.n, reps: e.sets.some(x => !sameV(x.reps, b.reps) || !sameV(x.sek, b.sek)), kg: e.sets.some(x => !sameV(x.kg, b.kg)) };
}
const origDay = id => cur().planOrig?.weeks.flatMap(w => w.days).find(d => d.id === id) || null;
const itemsKey = d => JSON.stringify(d.items.map(it => [it.name, it.sets, it.sr || it.reps, it.pct || null, it.w || null, it.ss || null]));

// ---------- Skjáir ----------
const pauseOf = plan => plan?.pause && (plan.pause.opid || plan.pause.until >= iso(new Date())) ? plan.pause : null;
// Ótímabundið hlé (21.12.2026): pause.opid = true, engin lokadagsetning. Iðkandinn opnar lyftingarnar sjálfur; plan.opnad = { at, by, note } segir þjálfara frá.
const hleTxt = (P, short) => P.opid ? `Lyftingar í hléi${P.note ? ': ' + esc(P.note) : ''}` : `Lyftingar í hléi til og með ${short ? dstr(P.until) : longDate(P.until)}${short ? '' : '.' + (P.note ? ' ' + esc(P.note) : '')}`;
// Hlé sem tímabil [frá, til] (22.12.2026): dagar í lyftingahléi teljast ekki sem misstar æfingar, hvorki í „Vikan mín“ né í fylgni hjá þjálfara. Hlé sem er lokið geymist í plan.hleSaga.
const hleFra = P => P.set || (P.opid || P.until >= iso(new Date()) ? iso(monday(new Date())) : P.until);
const hleSpans = plan => [...(plan?.hleSaga || []), ...(plan?.pause ? [[hleFra(plan.pause), plan.pause.opid ? '9999' : plan.pause.until]] : [])];
const iHlei = (plan, d) => hleSpans(plan).some(([a, b]) => d >= a && d <= b);
const hleLok = plan => { const P = plan?.pause, L = plan?.hleSaga || []; if (!P) return L; const t = iso(new Date()), a = hleFra(P), b = P.opid || P.until >= t ? iso(addDays(new Date(), -1)) : P.until; return a <= b ? [...L, [a, b]].slice(-20) : L; };   // hléi lýkur: tímabilið fer í söguna
const HLE_K = 'gfk-hle-sed', hleSed = () => { try { return JSON.parse(localStorage.getItem(HLE_K) || '[]'); } catch (e) { return []; } };
const hleNy = () => { const L = hleSed(); return athletes().filter(a => a.plan?.opnad?.at && !L.includes(a.id + '|' + a.plan.opnad.at)); };   // þjálfari: iðkendur sem opnuðu lyftingarnar aftur og það er óskoðað
const opnadTxt = o => `${o.by === 'thjalfari' ? 'Þjálfari opnaði' : 'Opnaði'} lyftingarnar aftur ${dstr(o.at.slice(0, 10), true)} kl. ${new Date(o.at).toTimeString().slice(0, 5)}${o.note ? ` (hlé: ${esc(o.note)})` : ''}`;
function hleDlg() {                  // staðfesting inni í appinu áður en iðkandi opnar lyftingarnar aftur
  $('#hledlg')?.remove();
  const el = document.createElement('dialog'); el.id = 'hledlg'; el.className = 'rpedlg'; el.setAttribute('aria-labelledby', 'hledlgh');
  el.innerHTML = `<h3 id="hledlgh" tabindex="-1" autofocus style="outline:0">Ertu tilbúinn að byrja aftur?</h3>
    <p style="margin:12px 0 0">Lyftingaplanið opnast og þú heldur áfram á næstu æfingu. Þjálfarinn fær að vita.</p>
    <div class="gmx"><button type="button" class="btn primary block" data-hleans="1">Já, opna</button><button type="button" class="btn block" data-hleans="0">Hætta við</button></div>`;
  el.addEventListener('close', () => el.remove());
  el.addEventListener('click', ev => { const b = ev.target.closest('[data-hleans]'); if (!b) return; el.close(); if (b.dataset.hleans !== '1') return;
    const P = pauseOf(S.plan); if (!P?.opid) return; const { pause, ...plan } = S.plan, saga = hleLok(S.plan); if (saga.length) plan.hleSaga = saga;
    plan.opnad = { at: new Date().toISOString(), by: acting() ? 'thjalfari' : 'idkandi', ...(P.note ? { note: P.note } : {}) };
    S.plan = plan; ui.pauseSkip = false; persist(); track('hle_opnad', 'lyftingar'); toast('Lyftingarnar eru opnar aftur'); render(); });
  document.body.appendChild(el); el.showModal();
}   // þjálfari setti lyftingaplanið í hlé
const longDate = d => { const x = new Date(d + 'T12:00'); return `${x.getDate()}. ${LMON[x.getMonth()].toLowerCase()} ${x.getFullYear()}`; };
// Prógröm: lyftingar, þolæfingar og glíma undir einum flipa.
const PROGS = [['lyftingar', 'Lyftingar'], ['conditioning', 'Þolæfingar'], ['glima', 'Glíma']];
// Tákn flokkanna (28.12.2026): sami teiknistíll og í flipastikunni neðst. Notuð í flokkaglugganum.
const PROGIC = { lyftingar: '<path d="M8.5 9.5V7a3.5 3.5 0 0 1 7 0v2.5"/><circle cx="12" cy="14.5" r="6"/>', conditioning: '<path d="M3 12h4l2.5-6 4 12 2.5-6h5"/>', glima: '<path d="M3 9.5h18v4H3zM10 9.5v4M14 9.5v4M10.5 13.5 8 20M13.5 13.5 16 20"/>', teygjur: '<circle cx="12" cy="5" r="2"/><path d="M12 7v7M5 4l7 5 7-5M12 14l-4 7M12 14l4 7"/>', auka: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>', safn: '<rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/>' };
const progIc = id => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PROGIC[id.startsWith('auka:') ? 'auka' : id] || PROGIC.auka}</svg>`;
// Listi upp úr flipastikunni (28.12.2026): í símaútliti opnast undirsíður flipans í litlum glugga ofan við flipastikuna þegar ýtt er á flipann sem maður er á.
// Prógröm: flokkarnir (Lyftingar, Þolæfingar, Glíma…). Dagbók: Æfingar, Framfarir, Endurgjöf, Stigatafla, Record. Allt flakk er þá niðri við þumalinn.
// Röðin efst er áfram í síðunni, falin, svo allt annað virki eins; efst stendur bara heiti þess sem er valið. Tölvuútlitið er óbreytt.
const popOn = () => window.matchMedia('(max-width: 999.98px)').matches;
const POPS = { program: ['prog', 'Velja prógram'], dagbok: ['logtab', 'Velja sýn'], eg: ['megoto', 'Fara á'] };
// 29.12.2026: „Ég“ fær líka lista. Hann er efnisyfirlit síðunnar (fyrirsagnir spjaldanna í sömu röð og á síðunni) og smellur skrunar þangað.
const meSecs = () => [...document.querySelectorAll('#view h2')].filter(h => h.offsetParent).map((h, i) => [String(i), h.textContent.trim()]).filter(x => x[1]);
const popHas = (id = tab) => popOn() && !!POPS[id] && (id === 'eg' ? id === tab && S.mode !== 'coach' && meSecs().length > 1 : (ui.pops?.[id]?.L.length || 0) > 1);
function progPopClose() { document.getElementById('progpop')?.remove(); document.getElementById('tabs')?.classList.remove('popopen'); document.documentElement.style.removeProperty('--poph'); document.querySelectorAll('#tabs [aria-expanded]').forEach(b => b.setAttribute('aria-expanded', 'false')); }
function progPop() {
  if (document.getElementById('progpop')) return progPopClose();
  if (!popHas()) return;
  const { L, p } = tab === 'eg' ? { L: meSecs(), p: null } : ui.pops[tab], [act, lbl] = POPS[tab];
  const el = document.createElement('div'); el.id = 'progpop'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', lbl);
  el.innerHTML = L.map(([id, l]) => `<button data-act="${act}" data-v="${esc(id)}" aria-pressed="${id === p}">${tab === 'program' ? progIc(id) : ''}<span>${esc(l)}</span></button>`).join('');
  const nav = document.getElementById('tabs'), r = nav.getBoundingClientRect();   // listinn situr beint ofan á flipastikunni, jafn breiður og hún
  el.style.left = r.left + 'px'; el.style.width = r.width + 'px'; el.style.bottom = (window.innerHeight - r.top - 1) + 'px';
  document.body.appendChild(el); nav.classList.add('popopen'); document.documentElement.style.setProperty('--poph', el.offsetHeight + 'px'); popY = window.scrollY; document.querySelector('#tabs [aria-current=page]')?.setAttribute('aria-expanded', 'true');
}
let popY = 0;
window.addEventListener('scroll', () => { if (document.getElementById('progpop') && Math.abs(window.scrollY - popY) > 24) progPopClose(); }, { passive: true });
window.addEventListener('resize', progPopClose);
document.addEventListener('click', ev => { if (!ev.target.closest?.('#progpop, #tabs [aria-current=page]')) progPopClose(); }, true);
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') progPopClose(); });
function viewProgram() {
  const ALL = auxOf(), TG = ALL.filter(isTeygj), AX = ALL.filter(x => !isTeygj(x)), PK = { lyftingar: 'lyftingar', conditioning: 'thol', glima: 'glima' }, L = [...PROGS.filter(([id]) => fid(PK[id])), ...(TG.length && fid('teygjur') ? [['teygjur', 'Teygjur']] : []), ...AX.map(x => ['auka:' + x.id, x.title]), ...(safnOk(cur()) ? [['safn', 'Safn']] : [])];
  const p = L.some(x => x[0] === ui.prog) ? ui.prog : L[0]?.[0], ax = AX.find(x => 'auka:' + x.id === p);
  const body = !p ? '<div class="card"><h2>Ekkert prógram í gangi</h2><div class="sub">Þjálfarinn hefur ekki kveikt á prógrömmum fyrir hópinn þinn.</div></div>' : ax ? viewAux(ax) : p === 'safn' ? viewSafn() : p === 'teygjur' ? viewTeygjur(TG) : p === 'glima' ? viewBjj() : p === 'conditioning' ? viewCond() + hrCard(cur()) : viewToday();
  const PH = fid('lyftingar') && S.plan?.weeks?.length ? pauseOf(S.plan) : null;   // hlé á lyftingum sést líka þegar annað prógram er valið (ósk Eiðs 18.12.2026)
  const pop = L.length > 1; (ui.pops ||= {}).program = { L, p };   // 30.12.2026: í tölvu er valið í hliðarstikunni (navsub), í síma í listanum yfir flipastikunni
  return (pop ? `<h2 class="progcur" data-v="${esc(p)}">${progIc(p)}<span>${esc(L.find(x => x[0] === p)[1])}</span></h2>` : '') + `<div class="seg progseg${L.length > 3 ? ' n' + L.length : ''}" role="group" aria-label="Velja prógram"${pop ? ' hidden' : ''}>${L.map(([id, l]) => `<button data-act="prog" data-v="${esc(id)}" aria-pressed="${id === p}">${esc(l)}</button>`).join('')}</div>` + (PH && p !== 'lyftingar' ? `<div class="note" style="margin:0 0 14px">${PH.opid ? `<b>${hleTxt(PH)}</b>` : `<b>Lyftingar í hléi</b> til og með ${longDate(PH.until)}.${PH.note ? ' ' + esc(PH.note) : ''}`}</div>` : '') + body;
}
// ---------- Prógramasafn (23.12.2026): Sika- og David Grey-prógrömm sem iðkendur í almennum hópum hlaða sjálfir inn ----------
// Aðgangur: þjálfari, prufuiðkandi og aðalhópurinn „Aðrir“ utan Afrekshóps (ákvörðun Eiðs 23.12.2026). Þjónninn afhendir safnið aðeins þeim (safn_adgangur).
// Safnið kemur úr bönkunum á Drive gegnum Google-skriftuna. Línur bankans verða að lyftum á sama sniði og í plani, svo skráning, þyngdir og max virka eins.
const safnOk = a => !!ST.cloud && !!a && (THJ(a.role) || !!a.prufa || (a.profile?.group === 'Aðrir' && !a.profile?.elite));
const SAFN = { list: null, prog: {}, busy: false, err: false }, SAFN_U = { sika: 'Sika', dgr: 'David Grey' };
const safnHer = () => tab === 'program' && ui.prog === 'safn';
function safnLoad() { if (SAFN.list || SAFN.busy || !sky.safnList) return; SAFN.busy = true; SAFN.err = false;
  sky.safnList().then(L => { SAFN.list = Array.isArray(L) ? L : []; }).catch(() => { SAFN.err = true; }).finally(() => { SAFN.busy = false; if (safnHer()) render(); }); }
function safnGet(id) { const c = SAFN.prog[id]; if (c) return c === 1 ? null : c; SAFN.prog[id] = 1;
  sky.safnProg(id).then(P => { SAFN.prog[id] = P?.linur?.length ? safnBuild(P) : { tomt: true }; }).catch(() => { delete SAFN.prog[id]; ui.safnOpen = null; toast('Náði ekki í prógrammið. Reyndu aftur.'); }).finally(() => { if (safnHer()) render(); });
  return null; }
const SAFN_HL = ' á hvora hlið', SAFN_ES = '(?:each side|each leg|each arm|each hand|each direction|e\\/s|es|e\\/direction)';
function safnItem(l, refOf) {          // ein lína úr banka → lyfta eins og í plani (name, sets, reps, sr, w, ref, pct …)
  const R = l.endurtekningar == null ? '' : String(l.endurtekningar).trim().replace(/^x\s+/i, '').replace(/\s+reps$/i, ''), T = l.alag_texti == null ? '' : String(l.alag_texti).trim();
  const sets = +l.sett > 0 ? Math.round(+l.sett) : 1; let reps = null, tail = '', sr, m;
  if (/^\d+$/.test(R)) { reps = +R; if (typeof l.hvor_hlid === 'number' && l.hvor_hlid > 0) { reps = l.hvor_hlid; tail = SAFN_HL; } else if (l.hvor_hlid === true) tail = SAFN_HL; }
  else if ((m = new RegExp('^(\\d+)\\s*' + SAFN_ES + '$', 'i').exec(R))) { reps = +m[1]; tail = SAFN_HL; }
  if (reps != null) sr = `${sets}×${reps}${tail}`;
  else if ((m = new RegExp('^(\\d+)\\s*sec(?:s|onds?)?\\.?\\s*(' + SAFN_ES + ')?$', 'i').exec(R))) sr = `${sets}×${m[1]} sek${m[2] ? SAFN_HL : ''}`;
  else sr = R ? (l.sett == null ? R : `${sets}×${R}`) : (l.sett == null ? '' : `${sets} sett`);
  let w = T, ref = null, pct = null, smx = false;
  if (l.max && /^1(\+1)*$/.test(R) && (l.vidmid || refOf(l.nafn))) { ref = l.vidmid || refOf(l.nafn); smx = true; }   // max-próf á einni endurtekningu: skráða talan verður max-talan. Textinn („Proceed to maximum“) stendur orðrétt
  else if (l.pct != null && l.vidmid) { ref = l.vidmid; pct = l.pct; const k = /^(add\s+)?([\d.,]+)\s*kg\b\s*(.*)$/i.exec(T);
    w = k ? `${k[1] || l.vidbot ? '+' : ''}${k[2].replace('.', ',')} kg${k[3] ? ' ' + k[3] : ''} *` : `${l.vidbot ? '+' : ''}${fmt(l.kg_vid_100 ?? l.pct)} kg *`; }
  if (!sr) { sr = w || '1 sett'; if (sr === w) w = ''; }
  const note = [l.valfrjalst ? 'Valfrjálst' : '', l.umferdir ? `${l.umferdir} umferðir` : '', typeof l.ath === 'string' ? l.ath.trim() : ''].filter(Boolean).join(' · ');
  return { name: String(l.nafn || 'Æfing').trim(), sets, reps, sr, w, ref, pct, ...(smx || /(^|\s)max($|\s)/i.test(`${w}   ${sr}`) ? { smx } : {}), ...(note ? { note: note.slice(0, 300) } : {}), ...(/^https?:\/\//i.test(l.myndband || '') ? { url: l.myndband } : {}),
    ...(l.afbrigdi && typeof l.afbrigdi === 'object' ? { afbrigdi: l.afbrigdi } : {}) };
}
function safnBuild(P) {                // prógram úr safni → vikur og dagar með lyftum
  const L = [...P.linur].sort((a, b) => (a.vika || 0) - (b.vika || 0) || (a.dagur || 0) - (b.dagur || 0) || (a.rod || 0) - (b.rod || 0)), cnt = {};
  for (const l of L) if (l.vidmid && l.pct != null && l.vidmid !== 'líkamsþyngd') { const n = String(l.nafn).toLowerCase().trim(); (cnt[n] ||= {})[l.vidmid] = (cnt[n][l.vidmid] || 0) + 1; }
  const refs = new Set(L.map(l => l.vidmid).filter(Boolean));
  const refOf = nafn => { const n = String(nafn).toLowerCase().trim(), c = cnt[n]; if (c) return Object.keys(c).sort((a, b) => c[b] - c[a])[0];   // max-lína án viðmiðs: sama viðmið og prósentulínur sömu lyftu í prógramminu
    const g = n === 'snatch' ? 'snatch' : /^clean ?(and|&) ?jerk$/.test(n) ? 'clean & jerk' : null; return g && refs.has(g) ? g : null; };
  const flat = !L.some(l => l.vika != null), W = new Map();
  for (const l of L) { const v = flat ? 0 : l.vika || 1, d = l.dagur || 1; if (!W.has(v)) W.set(v, new Map()); const D = W.get(v); if (!D.has(d)) D.set(d, []); D.get(d).push(l); }
  const weeks = [...W].map(([n, D]) => ({ n, days: [...D].map(([d, ls]) => { const items = ls.map(l => safnItem(l, refOf)), seen = {}; let g = 0;
    ls.forEach((l, i) => { if (!i || !l.superset) return; const pr = ls[i - 1]; if (l.superset === true || pr.superset === l.superset) { items[i - 1].ss ||= String.fromCharCode(65 + g++ % 26); items[i].ss = items[i - 1].ss; } });   // superset: línan stendur með línunni á undan
    for (const it of items) { const k = it.name.toLowerCase(); seen[k] = (seen[k] || 0) + 1; if (seen[k] > 1) it.name += ` (${seen[k]})`; }   // sama æfing tvisvar sama dag: skráningin þekkir æfingar á nafni
    const heiti = String(ls.find(l => l.dagsheiti)?.dagsheiti || P.dagar?.[d] || '').trim();
    return { v: n, d, heiti, items, ...(ls.some(l => l.vigtun) ? { vigtun: true } : {}) }; }) }));
  return { id: P.id, nafn: P.nafn, uppruni: P.uppruni, lysing: P.lysing || '', flat, weeks };
}
const safnSlug = id => String(id).replace(/^[a-z]+:/, '').replace(/[^a-z0-9-]/g, '').slice(0, 40), safnYmd = d => d.replaceAll('-', '').slice(2);
const safnDagur = (P, x, stamp, stakur) => ({ id: `safn-${safnSlug(P.id)}-${stamp}-${P.flat ? '' : 'v' + x.v}d${x.d}${stakur ? '-s' : ''}`,
  title: `Safn · ${P.nafn} · ${P.flat ? x.heiti || 'dagur ' + x.d : `vika ${x.v}, dagur ${x.d}`}`, ...(P.flat ? {} : { vd: `V${x.v} D${x.d}` }), ...(x.vigtun && !stakur ? { vigtun: true } : {}), items: structuredClone(x.items) });
const safnHeiti = t => String(t || '').replace(/^Safn · /, '');
const safnRef = r => r === 'clean & jerk' ? 'Clean & jerk' : r.charAt(0).toUpperCase() + r.slice(1);
const safnVantar = day => { const mx = mxAll(), tk = afbDay(day) ? taekiNu() : 'uti'; return [...new Set((day?.items || []).map(it => afb(it, tk)).filter(it => it.ref && it.pct && !hradi(it.ref) && !mx[it.ref]).map(it => it.ref))]; };   // max-tölur sem dagurinn þarf og iðkandinn á ekki
function safnOpna(id, bw) {            // opnar æfinguna til skráningar. bw: líkamsþyngd sem var slegin inn í max-beiðninni, fylgir æfingunni
  const day = dayAny(id); if (!day) return; ui.pickDay = id; ui.liftDay = null; ui.lift = 'skra'; ui.openEx = null; ui.perSet = false; ui.safnGate = null; ui.safnOpen = null;
  if (bw != null) { S.draft = { key: id, dayId: id, bw, entries: [] }; const d = makeDraft(day); d.bw = bw; S.draft = d; } else { if (S.draft && S.draft.key !== id) S.draft = null; currentDraft(); }
  persist(); window.scrollTo(0, 0);
}
function safnByrja(id) {               // „Skrá æfinguna“: önnur æfing í gangi víkur aðeins með samþykki; vanti max-tölur er spurt fyrst
  const day = dayAny(id), o = S.draft; if (!day) return false;
  if (o && o.key !== id) { if ((o.added || o.edited || o.note || o.media?.length) && !confirm(`Þú ert með aðra æfingu í gangi (${o.title}).\n\nEf þú opnar þessa hverfur það sem þú hefur slegið inn í hina.`)) return false;
    (o.media || []).forEach(m => mediaDel(m.id)); S.draft = null; }
  if (S.draft?.key !== id && safnVantar(day).length) { ui.safnGate = id; ui.liftDay = null; ui.safnOpen = null; window.scrollTo(0, 0); return true; }
  safnOpna(id); return true;
}
const safnWk = (start, i) => { const a = addDays(new Date(start + 'T12:00'), 7 * i), b = addDays(a, 6); return a.getMonth() === b.getMonth() ? `${a.getDate()}.–${dstr(iso(b))}` : `${dstr(iso(a))} – ${dstr(iso(b))}`; };
function safnPanel(day, sub, btn, dt) {    // æfingin sem var valin: lyfturnar og hnappur
  const was = day.id ? [...S.sessions].sort((a, b) => b.date.localeCompare(a.date)).find(x => x.dayId === day.id && !x.skipped) : null, v = day.id ? safnVantar(day) : [];
  return `<div class="wkpanel" id="liftpanel"><div class="row between"><h3>${esc(sub)}</h3><button class="linkbtn" data-act="${day.id ? 'liftday' : 'safnday'}" ${day.id ? `data-id="${esc(day.id)}"` : `data-k="${esc(ui.safnDay || '')}"`} style="padding:0">Loka</button></div>${dt ? `<div class="sub">${esc(dt)}</div>` : ''}
    ${was ? `<div class="note">${was.date === iso(new Date()) ? 'Þú skráðir þessa æfingu í dag. Ef þú opnar hana aftur breytir þú sömu færslu.' : `Þú kláraðir þessa æfingu ${dstr(was.date, true).replace(/\.$/, '')}.`}</div>` : ''}
    ${v.length && !was ? `<div class="note"><b>Vantar:</b> ${v.map(r => esc(safnRef(r).toLowerCase())).join(', ')}. Appið spyr um það þegar þú opnar æfinguna.</div>` : ''}
    <table class="plan" style="margin-top:8px">${was ? planRows(day.items, true, doneCell(was)) + doneExtra(was, day.items) : planRows(day.items, true)}</table>${btn}</div>`;
}
function safnGate() {                  // max-tölur sem vantar: spurt áður en æfingin opnast, eða iðkandinn velur að sjá prósentur
  const day = dayAny(ui.safnGate), L = day ? safnVantar(day) : []; if (!L.length) { ui.safnGate = null; return ''; }
  return head('Safn', esc(safnHeiti(day.title))) + `<button class="linkbtn" data-act="safngateback" style="padding:0 0 10px">‹ Til baka</button>
    <div class="card"><h2>Tölur sem vantar</h2><div class="sub">Þyngdirnar í æfingunni reiknast út frá þeim.</div>
      ${L.map(r => `<label class="row bwrow"><span class="sub">${esc(safnRef(r))}${r === 'líkamsþyngd' ? '' : ' · max'}</span><span class="field"><input inputmode="decimal" data-safnmx="${esc(r)}" aria-label="${esc(safnRef(r))}, kíló"><span>kg</span></span></label>`).join('')}
      <button class="btn primary block" style="margin-top:14px" data-act="safnmxsave">Vista og opna æfinguna</button>
      <button class="btn block ghost" style="margin-top:8px" data-act="safnpct">Sýna % í staðinn</button></div>`;
}
function viewSafnProg(id) {            // eitt prógram úr safninu: lýsing, hlaða inn öllu, eða velja stakan dag
  const P = safnGet(id), M = (SAFN.list || []).find(x => x.id === id), back = `<button class="linkbtn" data-act="safnback" style="padding:0 0 10px">‹ Safnið</button>`;
  if (!P) return head('Safn', esc(M?.nafn || '')) + back + '<div class="card"><div class="sub">Sæki prógrammið…</div></div>';
  if (P.tomt) return head('Safn', esc(M?.nafn || '')) + back + '<div class="card"><div class="sub">Prógrammið fannst ekki í safninu.</div></div>';
  const nu = S.safn?.prog, man = monday(new Date()), n = P.weeks.length, nd = P.weeks.reduce((a, w) => a + w.days.length, 0), sel = ui.safnDay;
  const pick = (w, x) => `${w.n}|${x.d}`, find = () => { for (const w of P.weeks) for (const x of w.days) if (pick(w, x) === sel) return x; return null; }, cur0 = sel ? find() : null;
  const panel = x => safnPanel({ items: x.items }, P.flat ? x.heiti || 'Dagur ' + x.d : `Vika ${x.v} · dagur ${x.d}${x.heiti ? ' · ' + x.heiti : ''}`, `<button class="btn primary block" style="margin-top:12px" data-act="safnstakur">Taka þennan dag</button>`);
  return head('Safn', esc(P.nafn)) + back + `
    <div class="card"><div class="row between"><h2>${esc(P.nafn)}</h2><span class="sub">${SAFN_U[P.uppruni] || ''}</span></div>
      <div class="sub">${P.flat ? `${nd} ${nd === 1 ? 'dagur' : 'dagar'}` : `${n} ${n === 1 ? 'vika' : 'vikur'} × ${M?.dagar || P.weeks[0].days.length} dagar á viku`}</div>
      ${P.lysing && !/^Sótt af/.test(P.lysing) ? `<p style="margin:10px 0 0">${esc(P.lysing)}</p>` : ''}
      ${P.flat ? '' : `<label class="row bwrow"><span class="sub">Byrja</span><select id="safnstart" class="text" aria-label="Upphafsdagur, mánudagur">${Array.from({ length: 8 }, (_, i) => { const d = iso(addDays(man, 7 * i)); return `<option value="${d}">mán. ${dstr(d)}</option>`; }).join('')}</select></label>`}
      <button class="btn primary block" style="margin-top:12px" data-act="safnhlada">Hlaða inn öllu prógramminu</button>
      ${nu ? `<div class="sub" style="margin-top:8px">Kemur í stað ${esc(nu.nafn)}. Skráðar æfingar haldast í dagbókinni.</div>` : ''}</div>
    <h2 class="h">Stakur dagur</h2>
    ${P.flat ? `<div class="card safnl">${P.weeks[0].days.map(x => { const k = pick(P.weeks[0], x); return `<button class="safnrow" data-act="safnday" data-k="${k}" aria-expanded="${k === sel}"><b class="grow">${esc(x.heiti || 'Dagur ' + x.d)}</b><span class="sub">${x.items.length}</span></button>${k === sel ? panel(x) : ''}`; }).join('')}</div>`
    : `<div class="weeks">${P.weeks.map(w => { const open = !!cur0 && cur0.v === w.n; return `<div class="wk ${open ? 'open' : ''}"><div class="wkrow"><b class="pw">V${w.n}</b><span class="wkdays">${w.days.map(x => `<button class="dayb ${pick(w, x) === sel ? 'sel' : ''}" data-act="safnday" data-k="${pick(w, x)}" aria-expanded="${pick(w, x) === sel}" aria-label="Vika ${w.n}, dagur ${x.d}">${x.d}</button>`).join('')}</span></div>${open ? panel(cur0) : ''}</div>`; }).join('')}</div>`}`;
}
function viewSafn() {
  if (ui.lift === 'skra' && isSafn(ui.pickDay || S.draft?.key)) { const d = S.draft?.key === (ui.pickDay || S.draft?.key) ? S.draft : null; return viewSkra(head('Safn', esc(safnHeiti(d?.title || dayAny(ui.pickDay)?.title || ''))), 'Safnið'); }
  if (ui.safnGate) { const g = safnGate(); if (g) return g; }
  if (ui.safnOpen) return viewSafnProg(ui.safnOpen);
  safnLoad();
  const done = doneIds(), G = S.safn?.prog, K = safnSD().filter(d => !done.has(d.id)), dr = S.draft, live = dr && isSafn(dr.key) && (dr.added || dr.edited || dr.note || dr.media?.length) ? dr : null;
  const next = G ? safnPD().find(d => !done.has(d.id))?.id : null, idag = iso(new Date()), src = ui.safnSrc || 'allt';
  const btn = id => `<button class="btn primary block" style="margin-top:12px" data-act="safnadd" data-id="${esc(id)}">Skrá æfinguna</button>`;
  const mitt = !G ? '' : `<div class="row between" style="align-items:baseline"><h2 class="h">${esc(G.nafn)}</h2><button class="linkbtn" data-act="safnhaetta" style="padding:0">Taka út</button></div>
    ${G.flat ? `<div class="card safnl">${G.weeks[0].days.map(x => `<button class="safnrow" data-act="liftday" data-id="${esc(x.id)}" aria-expanded="${x.id === ui.liftDay}"><b class="grow">${esc(safnHeiti(x.title).replace(G.nafn + ' · ', ''))}</b><span class="sub">${done.has(x.id) ? '✓' : x.items.length}</span></button>${x.id === ui.liftDay ? safnPanel(x, safnHeiti(x.title), btn(x.id)) : ''}`).join('')}</div>`
    : `<div class="weeks">${G.weeks.map((w, i) => { const open = w.days.some(x => x.id === ui.liftDay), a = iso(addDays(new Date(G.start + 'T12:00'), 7 * i)), nuna = idag >= a && idag <= iso(addDays(new Date(a + 'T12:00'), 6)), od = open ? w.days.find(x => x.id === ui.liftDay) : null;
      if (!wkAll(G.weeks.some(x => x.days.some(d => d.id === next))) && !open && !w.days.some(x => x.id === next)) return '';
      return `<div class="wk ${nuna ? 'now' : ''} ${open ? 'open' : ''}"><div class="wkrow"><b class="pw safnpw">V${w.n}<span>${(q => q.getDate() + '.' + (q.getMonth() + 1) + '.')(new Date(a + 'T12:00'))}</span></b><span class="wkdays">${w.days.map((x, j) => `<button class="dayb ${done.has(x.id) ? 'done' : x.id === next ? 'next' : ''} ${x.id === ui.liftDay ? 'sel' : ''} ${liftTest(x) ? 'test' : ''}" data-act="liftday" data-id="${esc(x.id)}" aria-expanded="${x.id === ui.liftDay}" aria-label="Vika ${w.n}, dagur ${dayNo(x, j)}${liftTest(x) ? ', max' : ''}${done.has(x.id) ? ', búin' : x.id === next ? ', næsta æfing' : ''}">${dayNo(x, j)}</button>`).join('')}</span></div>
        ${od ? safnPanel(od, `Vika ${w.n} · dagur ${dayNo(od, w.days.indexOf(od))}`, btn(od.id), safnWk(G.start, i)) : ''}</div>`; }).join('')}${wkBtn(G.weeks.some(x => x.days.some(d => d.id === next)), G.weeks.length)}</div>`}`;
  const stakir = !K.length ? '' : `<h2 class="h">Stakir dagar</h2><div class="card safnl">${K.map(x => `<div class="row" style="gap:6px"><button class="safnrow grow" data-act="liftday" data-id="${esc(x.id)}" aria-expanded="${x.id === ui.liftDay}"><b class="grow">${esc(safnHeiti(x.title))}</b><span class="sub">${x.items.length}</span></button><button class="xbtn" data-act="safndel" data-id="${esc(x.id)}" aria-label="Taka daginn út" title="Taka daginn út">×</button></div>${x.id === ui.liftDay ? safnPanel(x, safnHeiti(x.title), btn(x.id)) : ''}`).join('')}</div>`;
  const L = (SAFN.list || []).filter(p => src === 'allt' || p.uppruni === src);
  return head('Safn', 'Veldu prógram eða stakan dag') + `
    ${live ? `<div class="card"><div class="row between"><h2>Í dag</h2><span class="sub">${dstr(idag, true)}</span></div><p style="margin:8px 0 0"><b>${esc(safnHeiti(live.title))}</b></p>
      <div class="sub">ekki búið að ljúka</div><button class="btn primary block" style="margin-top:10px" data-act="safngo">Halda áfram með æfinguna</button></div>` : ''}
    ${mitt}${stakir}
    <h2 class="h">Safnið</h2>
    <div class="seg" role="group" aria-label="Uppruni" style="margin:0 0 10px">${[['allt', 'Allt'], ['sika', 'Sika'], ['dgr', 'David Grey']].map(([v, t]) => `<button data-act="safnsrc" data-v="${v}" aria-pressed="${v === src}">${t}</button>`).join('')}</div>
    ${!SAFN.list ? `<div class="card"><div class="sub">${SAFN.err ? 'Náði ekki í safnið. <button class="linkbtn" data-act="safnaftur" style="padding:0">Reyna aftur</button>' : 'Sæki safnið…'}</div></div>`
    : !L.length ? '<div class="card"><div class="sub">Engin prógrömm í safninu enn.</div></div>'
    : `<div class="card safnl">${L.map(p => `<button class="safnrow" data-act="safnopen" data-id="${esc(p.id)}"><span class="grow"><b>${esc(p.nafn)}</b>${p.lysing && !/^Sótt af/.test(p.lysing) ? `<span class="sub safnlys">${esc(p.lysing)}</span>` : ''}</span><span class="sub safnmeta"><b>${p.vikur && p.dagar ? `${p.vikur} × ${p.dagar}` : p.dagar ? `${p.dagar} d.` : ''}</b>${SAFN_U[p.uppruni] || ''}</span></button>`).join('')}</div>
      <div class="sub" style="margin-top:8px">Talan til hliðar: vikur × dagar á viku.</div>`}`;
}
// ---------- Hjartsláttur úr Polar (22.12.2026) ----------
// a.hr: mælingar iðkandans úr töflunni hjartslattur, ein á æfingu. Þjálfari sér þær alltaf; iðkandi aðeins þegar þjálfari hefur kveikt á sýnileika (ST.puls.synilegt).
// Tegundir: glimuprof, glima, assault_bike, annad. Lyftingar og teygjur parast við æfingar þegar Polar-skriftan sendir þær tegundir. Lotugreining er aðeins í glímuprófi.
const HR_T = { glimuprof: 'Glímupróf', glima: 'Glíma', assault_bike: 'Assault bike', box: 'Box', lyftingar: 'Lyftingar', teygjur: 'Teygjur', annad: 'Annað' }, hrT = t => HR_T[t] || 'Annað';
const hrOn = () => !!ST.cloud && (!!ST.puls?.synilegt || !!cur().pulsSjalf || (THJ(ST.role) && !acting()));   // pulsSjalf: fullorðinn iðkandi sér sinn púls þótt rofinn sé af
const hrMin = s => s == null ? '' : s >= 3600 ? `${Math.floor(s / 3600)} klst. ${Math.round(s % 3600 / 60)} mín.` : `${Math.max(1, Math.round(s / 60))} mín.`;
const hrZones = h => { const Z = h.zones; if (!Z || Z.length !== 5 || !Z.some(Boolean)) return ''; const mx = Math.max(...Z);
  return `<div class="hrz" role="img" aria-label="Mínútur í púlssvæðum 1 til 5: ${Z.map(z => Math.round(z / 60)).join(', ')}">${Z.map((z, i) => `<span><i class="z${i + 1}" style="height:${Math.round(4 + 30 * z / mx)}px"></i><b>${Math.round(z / 60)}</b><em>S${i + 1}</em></span>`).join('')}</div><div class="sub hrcap">Mínútur í hverju púlssvæði</div>`; };
const hrNum = h => h.avg == null && h.max == null ? '<span class="sub">Enginn púls skráðist í mælingunni</span>' : `<span class="hrn"><b>${h.max ?? '–'}</b> hámark</span><span class="hrn"><b>${h.avg ?? '–'}</b> meðal</span>`;
const hrKind = (a, s) => s.cond ? 'assault_bike' : s.glima || s.skipped ? null : s.aux ? ((a.auka || []).find(p => p.id === s.auxId)?.flokkur === 'teygjur' ? 'teygjur' : null) : 'lyftingar';
const sesAt = s => +(String(s.id).match(/^s-(\d{12,})/) || [])[1] || null;   // hvenær æfingin var skráð (úr auðkenninu)
function hrSes(a, s) {               // púls við skráða æfingu: mæling af sömu gerð sama dag. Tvær æfingar sama dag: mælingin fer á þá sem er nær upphafstíma hennar.
  if (!hrOn() || !a?.hr?.length) return ''; const k = hrKind(a, s); if (!k) return '';
  const S2 = a.sessions.filter(x => x.date === s.date && hrKind(a, x) === k), near = h => { if (S2.length < 2) return s; const t = Date.parse(h.start) + (h.sec || 0) * 500;   // miðja mælingarinnar
    return S2.map(x => [x, sesAt(x)]).filter(x => x[1] && !isNaN(t)).sort((p, q) => Math.abs(p[1] - t) - Math.abs(q[1] - t))[0]?.[0] || S2[0]; };
  const H = a.hr.filter(x => x.date === s.date && x.type === k && x.avg != null && near(x) === s); if (!H.length) return '';
  return H.map(h => `<div class="hrbox"><div class="row between"><b>Púls</b><span class="sub">${esc(hrMin(h.sec))}</span></div><div class="row hrnums">${hrNum(h)}</div>${hrZones(h)}</div>`).join('');
}
// ---------- Hámarkspúls í Polar Flow (22.12.2026) ----------
// Púlssvæðin í Polar reiknast út frá hámarkspúlsi sem iðkandinn stillir sjálfur í Polar Flow. Þjálfari sér hæstu mælingu úr erfiðum æfingum og biður iðkandann að uppfæra;
// iðkandinn fær aldrei beiðni sjálfkrafa. Beiðnin opnast sem gluggi sem aðeins lokast með staðfestingu.
const POLAR_LEID = 'Farðu í prófílinn þinn → Physical settings → Maximum heart rate.';   // leiðin í Polar Flow: breyta hér ef valmyndin heitir annað
const HM_ERFID = ['assault_bike', 'glimuprof'];
const hmBest = a => [...(a?.hr || [])].filter(h => HM_ERFID.includes(h.type) && h.max != null).sort((p, q) => q.max - p.max || String(q.date).localeCompare(String(p.date)))[0] || null;
const hmDags = d => d ? `${+d.slice(8)}.${+d.slice(5, 7)}.` : '';
function hmGate() {
  const a = cur(), n = a.hrAsk; if (!ST.cloud || !n || (acting() && ui.hmLater)) return '';
  const um = a.hrAskOf, hvar = um?.tegund ? ` ${{ glimuprof: 'í glímuprófi', assault_bike: 'á assault bike' }[um.tegund] || 'á æfingu'}${um.dags ? ' ' + hmDags(um.dags) : ''}` : '';
  return head('Hámarkspúls', 'Staðfestu til að halda áfram') + (acting() ? `<div class="note coach" style="margin:0 0 12px">Svona birtist þetta hjá <b>${esc(a.profile.name)}</b> þegar appið er opnað.</div>` : '') + `<div class="card" id="hmgate"><h2>Uppfærðu hámarkspúlsinn þinn í Polar Flow</h2>
    <p style="margin:8px 0 0">Þú náðir <b>${n} slögum á mínútu</b>${esc(hvar)}${/\.$/.test(hvar) ? '' : '.'} Settu það inn sem hámarkspúls svo púlssvæðin þín verði rétt.</p>
    <ol class="hmsteps"><li>Opnaðu Polar Flow.</li><li>${esc(POLAR_LEID)}</li><li>Settu inn <b>${n}</b> og vistaðu.</li></ol>
    ${acting() ? '<button class="btn primary block" style="margin-top:14px" data-act="hmlater">Halda áfram</button>' : '<button class="btn primary block hmbtn" style="margin-top:14px" data-act="hmok">Ég er búinn að uppfæra hámarkspúlsinn í Polar Flow</button>'}</div>`;
}
function hmCard(a) {                 // þjálfari: staðfest tala, hæsta mæling úr erfiðum æfingum, tillaga og saga
  if (!ST.cloud || !a?.pulsOl) return ''; const b = hmBest(a), f = a.profile.name.split(' ')[0], nytt = b && (a.hrMax == null || b.max > a.hrMax);
  const til = a.hrAsk ?? (nytt ? b.max : a.hrMax ?? '');
  return `<div class="card"><h2>Hámarkspúls</h2>
    <div class="sub">Í Polar Flow: ${a.hrMax != null ? `<b>${a.hrMax}</b>, staðfest ${hmDags(iso(new Date(a.hrConf)))}` : 'aldrei staðfest'}. ${b ? `Hæst mælt í erfiðri æfingu: <b>${b.max}</b> (${esc(hrT(b.type).toLowerCase())} ${hmDags(b.date)}).` : 'Engin mæling úr assault bike eða glímuprófi enn.'}</div>
    ${a.hrAsk != null ? `<div class="note" style="margin-top:10px">Beiðni send: <b>${a.hrAsk}</b>. ${esc(f)} sér glugga þar til staðfest er.</div><button class="linkbtn" data-act="hmcancel" data-id="${esc(a.id)}" style="margin-top:6px">Hætta við beiðnina</button>`
      : `${nytt ? `<div class="note" style="margin-top:10px">Nýtt hámark: <b>${b.max}</b> (${esc(hrT(b.type).toLowerCase())} ${hmDags(b.date)}). Biðja ${esc(f)} að uppfæra?</div>` : ''}
      <div class="row" style="gap:8px;margin-top:10px;align-items:center"><span class="field" style="width:110px"><input inputmode="numeric" id="hmtala" aria-label="Hámarkspúls sem iðkandinn á að setja inn" value="${esc(til)}"><span>slög</span></span><button class="btn small${nytt ? ' primary' : ''}" data-act="hmask" data-id="${esc(a.id)}" style="flex:1">Biðja ${esc(f)} að uppfæra</button></div>
      <div class="sub" style="margin-top:8px">Sendu aðeins ef æfingin var tekin af fullum krafti. Of lágt hámark skekkir svæðin meira en ekkert.</div>`}
    ${a.hrSaga?.length ? `<div class="sub" style="margin-top:10px">Saga: ${[...a.hrSaga].sort((p, q) => String(q.at).localeCompare(String(p.at))).map(x => `${x.n} (${hmDags(iso(new Date(x.at)))})`).join(' · ')}</div>` : ''}</div>`;
}
const hrAvg = L => { const v = (L || []).filter(x => x != null); return v.length ? Math.round(v.reduce((p, q) => p + q, 0) / v.length) : null; };
const hrArrow = (now, was, cls) => now == null || was == null || now === was ? '' : ` <span class="hrd ${cls ? ((now > was) ? 'ok' : 'bad') : ''}">${now > was ? '↑' : '↓'} ${Math.abs(now - was)}</span>`;
function hrCard(a, coach) {          // glímupróf í tímaröð og aðrar púlsmælingar
  if (!hrOn()) return ''; const L = [...(a?.hr || [])].sort((p, q) => String(q.start || q.date).localeCompare(String(p.start || p.date)));
  if (!L.length) return coach ? '<div class="card"><h2>Púls</h2><div class="sub">Engar púlsmælingar enn.</div></div>' : '';
  const T = L.filter(x => x.type === 'glimuprof'), O = L.filter(x => x.type !== 'glimuprof'), cells = V => [0, 1, 2, 3, 4].map(n => `<td>${V[n] ?? '–'}</td>`).join('');
  const test = (h, i) => { const p = T[i + 1], M = h.laps?.medal || [], X = h.laps?.max || [], E = h.laps?.endurheimt || [], am = hrAvg(M), ae = hrAvg(E), d = M[0] != null && M[4] != null ? M[4] - M[0] : null;
    return `<details class="ex" ${i === 0 ? 'open' : ''}><summary><h3>${dstr(h.date, true)}</h3></summary>
      <div class="row hrnums"><span class="hrn"><b>${am ?? '–'}</b> meðalpúls í lotum${p ? hrArrow(am, hrAvg(p.laps?.medal), false) : ''}</span><span class="hrn"><b>${ae ?? '–'}</b> slög niður á 60 sek${p ? hrArrow(ae, hrAvg(p.laps?.endurheimt), true) : ''}</span></div>
      <div class="tblwrap"><table class="plan hrt"><tr><th>Lota</th>${[1, 2, 3, 4, 5].map(n => `<th>${n}</th>`).join('')}</tr>
        <tr><td>Hámark</td>${cells(X)}</tr><tr><td>Meðaltal</td>${cells(M)}</tr><tr><td>Endurheimt</td>${cells(E)}</tr></table></div>
      <div class="sub" style="margin-top:6px">Endurheimt: hve mörg slög púlsinn fellur á 60 sek eftir lotu. Hærri tala er betri.${d != null ? ` Meðalpúls í lotu 5 var ${d === 0 ? 'sá sami og' : Math.abs(d) + (d > 0 ? ' slögum hærri en' : ' slögum lægri en')} í lotu 1.` : ''}${p ? ` Örvarnar bera saman við prófið ${dstr(p.date, true).replace(/\.$/, '')}.` : ''}</div></details>`; };
  const row = h => `<li><div><b>${esc(hrT(h.type))}</b> <span class="sub">· ${dstr(h.date, true).replace(/\.$/, '')}${h.sec ? ' · ' + esc(hrMin(h.sec)) : ''}</span></div><div class="row hrnums">${hrNum(h)}</div>${hrZones(h)}</li>`;
  return `<div class="card"><h2>Glímupróf</h2>${T.length ? T.map(test).join('') : '<div class="sub">Ekkert glímupróf hefur verið mælt enn. Glíma með púlsól sem er 28–32 mín. telst glímupróf.</div>'}</div>
    ${O.length ? `<div class="card"><h2>Púlsmælingar</h2><ul class="list hrlist">${(ui.hrAll ? O : O.slice(0, 3)).map(row).join('')}</ul>${O.length > 3 ? `<button class="linkbtn" data-act="sh" data-v="hrAll">${ui.hrAll ? 'Sýna færri' : 'Sýna fleiri'}</button>` : ''}</div>` : ''}`;
}
function pulsAdmin() {               // Hópar → Afrit: staða innlesturs, villur og rofinn sem sýnir iðkendum púlsinn
  const P = ST.puls || {}, x = P.sidast ? new Date(P.sidast) : null;
  return `<h3 style="margin-top:16px">Púlsmælingar úr Polar</h3>
    <div class="sub">Yfirlitið á Drive er lesið á 5 mínútna fresti. ${x ? `Síðast lesið ${x.getDate()}. ${LMON[x.getMonth()].toLowerCase()} kl. ${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}: ${P.linur ?? 0} línur komu inn.` : 'Ekkert hefur verið lesið enn.'}${P.fjoldi != null ? ` ${P.fjoldi} mælingar eru í appinu.` : ''}</div>
    ${(P.villur || []).map(v => `<div class="note"><b>Lína hafnað:</b> ${esc(v.exercise_id || '')} · ${esc(v.villa || '')}</div>`).join('')}
    <div class="sub" style="margin-top:10px">${P.synilegt ? 'Iðkendur sjá púlsgögnin sín.' : 'Aðeins þú sérð púlsgögnin. Kveiktu þegar skriflegt samþykki forráðamanna liggur fyrir.'}</div>
    <button class="btn small${P.synilegt ? ' ghost' : ''}" style="margin-top:8px" data-act="setpulssyn" data-v="${P.synilegt ? '' : '1'}">${P.synilegt ? 'Fela púls fyrir iðkendum' : 'Sýna iðkendum púlsinn sinn'}</button>`;
}
// ---------- Aukaprógram (`auka` í Drive-skránni): æfingar án fastra daga, t.d. frá sjúkraþjálfara. Iðkandinn tekur þær þegar hann vill og skráir sjálfur.
const auxOf = () => (cur().auka || []).filter(p => p && p.id && !p.lokid && Array.isArray(p.items));
// Teygjur (17.12.2026): aukaprógram með "flokkur": "teygjur" fer í sameiginlegan flipa. Fleiri en eitt: iðkandinn velur á milli. Æfing með "eining": "sek" er skráð í sekúndum.
const isTeygj = p => p.flokkur === 'teygjur', auxSek = it => it.type !== 'timi' && it.eining === 'sek';
// Reitir í teygjum fylgja skammtinum („sr“): „sett“ aðeins ef hann nefnir sett, „kg“ aðeins ef æfingin er með þyngd. Reitirnir koma útfylltir (síðasta skipti, annars skammturinn) og aðeins æfingar með ✓ skrást. Breyttur reitur eða myndband hakar sjálfkrafa við.
const tgKg = it => it.type !== 'timi' && (it.thyngd ?? /með þyngd/i.test(it.sr || '')), tgSett = it => /\d\s*×|\bsett\b/i.test(it.sr || ''), tgNote = it => (it.note || '').replace(/\s*Skráðu (endurtekningar|sekúndur|í sekúndum)\./g, '').trim();
const tgGoal = it => { const m = /(\d+(?:,\d+)?)\s*(?:–\s*\d+\s*)?(mín|sek)/.exec(it.sr || ''); return m ? Math.round(num(m[1]) * (m[2] === 'mín' ? 60 : 1)) : null; };
const tgVal = (p, it, v = {}) => { const l = auxLast(p, it.name)?.sets || [], x = l[0] || {}, n = /(\d+)(?:–\d+)?\s*×/.exec(it.sr || '');
  return { n: l.length || (n ? +n[1] : null), kg: x.kg ?? null, reps: x.reps ?? null, sek: x.sek ?? tgGoal(it), ...v }; };
const tgOk = (d, it) => { const v = d.v[it.name] || {}; return v.ok ?? (['n', 'kg', 'reps', 'sek'].some(k => v[k] > 0) || d.media.some(m => m.ex === it.name)); };
function viewTeygjur(TG) {
  const p = TG.find(x => x.id === ui.teygj) || TG[0];
  return (TG.length > 1 ? `<div class="row" style="gap:8px;flex-wrap:wrap;margin:0 0 12px" role="group" aria-label="Velja teygjuprógram">${TG.map(x => `<button class="chip" data-act="teygj" data-id="${esc(x.id)}" aria-pressed="${x === p}">${esc(x.title)}</button>`).join('')}</div>` : '') + viewAux(p);
}
const auxSes = p => S.sessions.filter(x => x.auxId === p.id).sort((a, b) => b.date.localeCompare(a.date));
const auxMin = e => e ? num(e.txt) ?? e.min ?? null : null;
const auxLast = (p, name) => { for (const x of auxSes(p)) { const e = x.entries.find(q => q.name === name); if (e) return e; } return null; };
function auxGoal(p, it) {            // tímaæfing: síðasti skráði tími + auka_min, fyrsta skipti start_min, aldrei yfir max_min
  const last = auxMin(auxLast(p, it.name)), g = last == null ? it.start_min : last + (it.auka_min || 0);
  return it.max_min != null ? Math.min(g, it.max_min) : g;
}
const auxKg = it => it.type !== 'timi' && it.thyngd === true;   // 30.12.2026: aukaæfing með "thyngd": true fær kg-reit (ein þyngd á öll settin). 0 er gilt, tómt er engin þyngd.
const auxKgV = (p, it, v = {}) => 'kg' in v ? v.kg : auxLast(p, it.name)?.sets?.[0]?.kg ?? null;   // reiturinn kemur með síðustu þyngd; hreinsaður reitur vistar enga
const auxKey = p => `gfk-auka-drog|${cur().id}|${p.id}`;
function auxDraft(p) {
  if (ui.aux?.k === auxKey(p)) return ui.aux;
  let d = null; try { d = JSON.parse(localStorage.getItem(auxKey(p)) || 'null'); } catch {}
  return ui.aux = { date: iso(new Date()), note: '', media: [], v: {}, ...(d || {}), k: auxKey(p) };
}
const auxStore = () => { try { if (ui.aux) localStorage.setItem(ui.aux.k, JSON.stringify(ui.aux)); } catch {} };
function viewAux(p) {
  const d = auxDraft(p), L = auxSes(p), f = (attr, v, unit, mode = 'numeric') => `<label class="field"><input inputmode="${mode}" ${attr} value="${esc(fmt(v))}" aria-label="${unit}"><span>${unit}</span></label>`;
  const T = isTeygj(p), same = p.title.trim().toLowerCase() === 'teygjur';
  const fields = (it, i) => { const v = tgVal(p, it, d.v[it.name]), ok = tgOk(d, it), F = [tgSett(it) ? f(`data-ax="n" data-i="${i}"`, v.n, 'sett') : '', tgKg(it) ? f(`data-ax="kg" data-i="${i}"`, v.kg, 'kg', 'decimal') : '', auxSek(it) ? f(`data-ax="sek" data-i="${i}"`, v.sek, 'sek') : f(`data-ax="reps" data-i="${i}"`, v.reps, 'endurt.')].filter(Boolean);
    return `<div class="edrow tgrow" style="grid-template-columns:repeat(${F.length},1fr) 48px">${F.join('')}<button class="check" data-act="tgtick" data-id="${esc(p.id)}" data-i="${i}" aria-pressed="${ok}" aria-label="${esc(it.name)} kláruð">✓</button></div>`; };
  // Aukaprógram utan teygja (t.d. sjúkraþjálfun) lítur út eins og lyftingaflipinn (ósk Eiðs 18.12.2026): „Næsta æfing“ efst, æfingarnar og fyrri skipti undir. Skráningin opnast með hnappnum.
  if (!T && ui.auxOpen !== p.id) { const dag = L.some(x => x.date === iso(new Date())), ds = x => dstr(x.date).replace(/\.$/, '');
    return head(esc(p.title), p.sub ? esc(p.sub) : '') + `
    <div class="card"><div class="row between"><h2>Næsta æfing</h2><span class="sub">${L.length} skipti skráð</span></div>
      <p style="margin:8px 0 0"><b>${esc(p.title)}</b>${dag ? ' <span class="tag pr">Búin í dag</span>' : ''}</p>
      <div class="sub">${p.items.length} ${p.items.length === 1 ? 'æfing' : 'æfingar'}: ${p.items.map(it => esc(it.name)).join(' · ')}</div>
      <button class="btn primary block" style="margin-top:10px" data-act="auxopen" data-id="${esc(p.id)}">Opna æfinguna</button>
      ${p.note ? `<div class="note" style="white-space:pre-line">${esc(p.note)}</div>` : ''}</div>
    <h2 class="h">Æfingarnar <span class="hn">${p.items.length}</span></h2>
    <div class="card">${p.items.map(it => { const last = auxLast(p, it.name); return `<div class="ex"><div class="row between"><h3 class="grow">${nm(it)}</h3>${it.sr ? `<b style="flex:none;font-size:var(--f5)">${esc(it.sr)}</b>` : ''}</div>
      <div class="sub">${it.type === 'timi' ? `Mark: ${esc(fmt(auxGoal(p, it)))} mín${last ? ` · síðast ${esc(fmt(auxMin(last)))} mín` : ''}` : last?.sets?.length ? `Síðast: ${esc(summ(last.sets))}` : 'Ekkert skráð enn'}</div></div>`; }).join('')}</div>
    <h2 class="h">Fyrri skipti <span class="hn">${L.length}</span></h2>
    <div class="card">${L.length ? L.slice(0, 12).map(x => `<div class="ex"><button class="linkbtn row between" style="width:100%" data-act="fbopen" data-id="${esc(x.id)}"><b>${ds(x)}</b><span class="sub">${x.entries.length} ${x.entries.length === 1 ? 'æfing' : 'æfingar'}${x.rpe != null ? ' · RPE ' + esc(fmt(x.rpe)) : ''} ›</span></button></div>`).join('') + (L.length > 12 ? '<div class="sub" style="margin-top:8px">Eldri skipti eru í dagbókinni.</div>' : '') : '<div class="sub">Ekkert skráð enn. Fyrsta skiptið birtist hér.</div>'}</div>`; }
  return head(T ? 'Teygjur' : esc(p.title), T && !same ? esc(p.title) : '') + (T ? '' : `<button class="linkbtn" data-act="auxopen" data-id="" style="display:block;margin:0 0 10px">‹ Til baka</button>`) + (T ? `
    <div class="card"><div class="row between"><span class="sub">${esc(p.sub || '')}</span>${L.length ? `<span class="sub" style="flex:none">síðast ${dstr(L[0].date).replace(/\.$/, '')}</span>` : ''}</div>
      ${p.note ? `<div class="note" style="white-space:pre-line">${esc(p.note)}</div>` : ''}` : `
    <div class="card"><div class="row between"><h2>${esc(p.title)}</h2><span class="sub">${L.length ? `${L.length} skipti · síðast ${dstr(L[0].date).replace(/\.$/, '')}` : 'Ekkert skráð enn'}</span></div>
      ${p.sub ? `<div class="sub" style="margin-top:6px">${esc(p.sub)}</div>` : ''}
      ${p.note ? `<div class="note" style="white-space:pre-line">${esc(p.note)}</div>` : ''}</div>
    <div class="card"><h2>Skrá æfingu</h2><div class="sub">Fylltu út æfingarnar sem þú tókst. Hinar mega vera tómar.</div>`) + `
      ${T ? tgTimer(p) : ''}
      <label class="row" style="margin:10px 0${T ? ' 12px' : ''};gap:10px"><span class="sub">Dagsetning</span>${dateField('data-ax="date"', d.date)}</label>
      ${T ? `<div class="row between" style="margin-bottom:10px"><span class="sub">Hakaðu við það sem þú tókst.</span><button class="linkbtn" data-act="tgall" data-id="${esc(p.id)}" style="flex:none">${p.items.every(it => tgOk(d, it)) ? 'Taka hök af' : 'Haka við allar'}</button></div>` : ''}
      ${p.items.map((it, i) => { const v = d.v[it.name] || {}, last = auxLast(p, it.name), mine = d.media.filter(m => m.ex === it.name), goal = it.type === 'timi' ? auxGoal(p, it) : null, up = hasUpp(it) ? it.upptaka : null, vids = mine.some(m => m.kind === 'video');
        return `<div class="ex"><div class="exrow g3" style="grid-template-columns:1fr auto"><div><h3>${nm(it)}</h3>
          ${it.sr ? `<b style="font-size:var(--f5)">${esc(it.sr)}</b> ` : ''}<span class="sub">${it.type === 'timi' ? `Mark í dag: <b>${esc(fmt(goal))} mín</b>${last ? ` · síðast ${esc(fmt(auxMin(last)))} mín` : ''}` : last?.sets?.length ? `${it.sr ? '<br>' : ''}Síðast: ${esc(summ(last.sets))}` : it.sr ? '' : 'Þú hefur ekki skráð þessa æfingu áður'}</span></div>
          <label class="excam${mine.length ? ' has' : ''}" aria-label="Mynd eða myndband af ${esc(it.name)}" title="Mynd eða myndband"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.2"/></svg>${mine.length ? `<b>${mine.length}</b>` : ''}
            <input type="file" accept="${up ? 'video/*' : 'image/*,video/*'}" multiple data-media data-aux="${esc(p.id)}" data-axi="${i}" hidden></label></div>
          ${(t => t ? `<div class="sub" style="margin-top:4px">${esc(t)}</div>` : '')(T ? tgNote(it) : it.note)}
          ${up ? `<div class="uppinfo${vids ? ' ok' : ''}" style="margin-left:0">${CAM} <b>${vids ? 'Myndband komið ✓' : 'Taktu upp'}</b>${uppTxt(up) ? ' · ' + esc(uppTxt(up)) : ''}</div>` : ''}
          ${mediaGrid(mine, true, null, 'delauxmedia')}
          ${T && it.type !== 'timi' ? fields(it, i) : `<div class="edrow" style="grid-template-columns:repeat(${auxKg(it) ? 3 : 2},1fr);margin-top:8px">${it.type === 'timi' ? f(`data-ax="min" data-i="${i}"`, v.min, 'mín', 'decimal') : f(`data-ax="n" data-i="${i}"`, v.n, 'sett') + (auxSek(it) ? f(`data-ax="sek" data-i="${i}"`, v.sek, 'sek') : f(`data-ax="reps" data-i="${i}"`, v.reps, 'endurt.')) + (auxKg(it) ? f(`data-ax="kg" data-i="${i}"`, auxKgV(p, it, v), 'kg', 'decimal') : '')}</div>`}</div>`; }).join('')}
      <label class="sub" for="axnote" style="display:block;margin-top:14px">Athugasemd til þjálfara</label>
      <textarea id="axnote" data-ax="note" placeholder="Hvernig gekk? Eitthvað sem þjálfarinn á að vita?">${esc(d.note)}</textarea>
      <button class="btn primary block" style="margin-top:12px" data-act="auxsave" data-id="${esc(p.id)}">Skrá æfingu</button></div>`;
}
function auxSave(p) {
  const d = auxDraft(p), entries = [];
  for (const it of p.items) { const T = isTeygj(p) && it.type !== 'timi', v = T ? tgVal(p, it, d.v[it.name]) : d.v[it.name] || {};
    if (it.type === 'timi') { if (v.min > 0) entries.push({ name: it.name, sets: [], txt: `${fmt(v.min)} mín`, min: v.min }); }
    else if (T ? tgOk(d, it) : auxSek(it) ? v.n > 0 || v.sek > 0 || v.kg > 0 : v.n > 0 || v.reps > 0 || v.kg > 0) entries.push({ name: it.name, sets: Array.from({ length: Math.min(Math.max(Math.round((T && !tgSett(it) ? 1 : v.n) || 1), 1), 20) }, () => ({ kg: T && tgKg(it) ? v.kg ?? null : !T && auxKg(it) ? auxKgV(p, it, v) : null, reps: auxSek(it) ? null : v.reps ?? null, ...(auxSek(it) && v.sek != null ? { sek: v.sek } : {}), done: true })) }); }
  if (!entries.length && !d.media.length) return toast(isTeygj(p) ? 'Hakaðu við æfingarnar sem þú tókst' : 'Fylltu út að minnsta kosti eina æfingu');
  if (d.rpe == null && !isTeygj(p) && RPE_PICK === undefined) return rpeDlg(document.querySelector('[data-act="auxsave"]'), n => { if (n != null) { d.rpe = n; auxStore(); } });   // teygjur: ekki spurt um erfiðleika
  RPE_PICK = undefined;
  // Upptökur í aukaprógrammi (17.12.2026): aðeins æfingar sem voru fylltar út. Sama áminning og í lyftingum (uppGate).
  const upp = Object.fromEntries(p.items.filter(it => hasUpp(it) && entries.some(e => e.name === it.name)).map(it => [it.name, { t: uppT(it.upptaka) }])), has = Object.keys(upp).length > 0;
  const old = S.sessions.find(x => x.auxId === p.id && x.date === d.date);   // ein færsla á dag í hverju aukaprógrammi
  if (old) { const had = new Set(entries.map(e => e.name)); old.entries = [...old.entries.filter(e => !had.has(e.name)), ...entries];
    old.media = [...(old.media || []), ...d.media.filter(m => !(old.media || []).some(o => o.id === m.id))]; if (d.note) old.note = d.note; if (d.rpe != null) old.rpe = d.rpe;
    if (has) { old.upp = { ...upp, ...(old.upp || {}) }; for (const n in old.upp) if (old.upp[n].g && uppVid(old, n).length) delete old.upp[n].g; }
    old.edited = new Date().toISOString(); if (!acting()) { old.seen = false; delete old.skrad_af; delete old.maxbidur; } }
  else S.sessions.push({ id: 's-' + Date.now(), date: d.date, title: p.title, aux: true, auxId: p.id, ...(has ? { upp } : {}), note: d.note, ...(d.rpe != null ? { rpe: d.rpe } : {}), entries, media: d.media, seen: acting() });
  const sv = old || S.sessions[S.sessions.length - 1]; if (!acting() && uppMissing(sv).length) { ui.uppAsk = sv.id; ui.uppRe = false; }
  localStorage.removeItem(d.k); ui.aux = null; ui.auxOpen = null; persist(); track('aukaaefing', 'program'); toast('Æfing skráð 💪');
  tab = 'dagbok'; history.replaceState(null, '', '#dagbok'); window.scrollTo(0, 0); render();
}
const condOf = () => condNow(cur().cond || (!ST.cloud ? DEMO_COND : null));   // utan skýsins (forskoðun) er sýnt sýnidæmi
// Næsta þolprógram (17.12.2026): „naest“ bíður þar til start-dagurinn rennur upp. Þá tekur það við og það sem var í gangi fer í „eldra“ (safnið). Sama regla er í gagnagrunninum (thol_i_gildi).
function condNow(C) { if (!C?.naest?.start || C.naest.start > iso(new Date())) return C; const { naest, ...gamla } = C; return { ...naest, eldra: gamla }; }
const condChain = C => Array.isArray(C) ? C.flatMap(condChain) : C?.weeks ? [C, ...condChain(C.eldra)] : [];   // prógrammið í gildi og svo safnið, nýjast fyrst (elstu færslur í safninu eru geymdar sem listi)
function condFind(id) { for (const C of condChain(condOf())) { const day = condDays(C).find(x => x.id === id); if (day) return { C, day }; } return null; }   // líka í safninu: æfing sem var byrjað á fyrir skiptin
const condAt = (C, m) => condChain(condNow(C)).find(x => !x.start || monOf(x.start) <= m) || null;   // prógrammið sem gilti vikuna sem byrjar mánudaginn m
const condTest = d => !!d.test || /^próf/i.test(d.name || '') || /^PRÓF/.test(d.tip || '');   // prófæfing: merkt í prógramminu eða heitir Próf
const condDays = C => C.weeks.flatMap(w => w.days.map(d => ({ ...d, week: w })));
const condDone = () => new Set([...(condOf()?.before || []), ...S.sessions.filter(x => x.cond).map(x => x.condId)]);   // before = æfingar sem voru búnar áður en appið tók við
const COND_F = [['time', 'Tími', 'mín:sek', 'text'], ['kal', 'Kaloríur', 'kal', 'decimal'], ['watts', 'Meðalvött', 'W', 'decimal'], ['maxw', 'Hámarksvött', 'W', 'decimal'], ['hr', 'Púls í lok', 'slög', 'numeric'], ['rpe', 'Hversu erfitt', '1–10', 'numeric']];
// Tölur fylgja æfingunni (19.12.2026): æfing í þolprógrammi má segja hvað á að mæla, "maela": [{ k, l, s, u, ur, val }].
// k = lykill í skráningunni, l = heiti reits, s = stutt heiti í yfirlitslínu, u = eining, ur = hvaða tala af skjá hjólsins fyllir reitinn (time, kal, watts, maxw, hr), val: "haest" = hæsta talan af öllum myndunum.
// Æfing án "maela" fær föstu reitina. Erfiðleikinn (RPE) fylgir alltaf. Skráð æfing geymir skilgreininguna (s.maela) svo dagbókin sýni áfram það sem prófið bað um.
const condF = o => { const M = Array.isArray(o?.maela) ? o.maela.filter(m => m && m.k && m.k !== 'rpe') : []; if (!M.length) return COND_F;
  return [...M.map(m => { const ur = m.ur || (COND_F.some(x => x[0] === m.k) ? m.k : null), b = COND_F.find(x => x[0] === ur); return [String(m.k), m.l || b?.[1] || String(m.k), m.u ?? b?.[2] ?? '', b?.[3] || 'decimal', ur, m.val || null, m.s || null]; }), COND_F.find(x => x[0] === 'rpe')]; };
const cfUr = f => f.length > 4 ? f[4] : f[0], cfTm = f => cfUr(f) === 'time', cfHaest = f => (f[5] || (cfUr(f) === 'maxw' ? 'haest' : null)) === 'haest';
const sesF = s => condF(s?.maela ? s : s?.condId ? condFind(s.condId)?.day : null);
const condRes = (r, F = COND_F) => F.filter(([k]) => r?.[k] != null && r[k] !== '').map(f => { const [k, l, u] = f; return cfTm(f) ? `${r[k]}` : k === 'rpe' ? `erfiðleiki ${fmt(r[k])}/10` : f[6] ? `${f[6]} ${fmt(r[k])}${u ? ' ' + u : ''}` : F !== COND_F && f.length > 4 && (f[1] !== (COND_F.find(x => x[0] === k) || [])[1]) ? `${l.toLowerCase()} ${fmt(r[k])}${u ? ' ' + u : ''}` : k === 'hr' ? `púls ${fmt(r[k])}` : k === 'watts' ? `meðal ${fmt(r[k])} W` : k === 'maxw' ? `hámark ${fmt(r[k])} W` : `${fmt(r[k])} ${u}`; }).join(' · ');
// Mark í vöttum reiknast sjálft úr nýjasta prófi prógrammsins (19.12.2026): „≥ 60 % af 30 sek prófinu“ = 60 % af meðalvöttum prófsins, „90 % af prófinu“ = 90 % af hámarksvöttum.
// Nýtt próf (endurpróf) breytir markinu í æfingunum á eftir. Æfing sem er þegar skráð heldur markinu sem gilti þá (stendur í „Samkvæmt prógrammi“).
function condMark(C, d, ses = S.sessions) {
  const txt = String(d?.main || ''), R = /(\d+)(?:\s*[–-]\s*(\d+))?\s*%\s*af\s*(30\s*sek\.?\s*)?próf/gi, out = []; if (!C || !R.test(txt)) return ''; R.lastIndex = 0;
  const ids = new Map(condDays(C).filter(condTest).map(x => [x.id, x])), T = ses.filter(x => x.cond && ids.has(x.condId) && x.res).sort((a, b) => b.date.localeCompare(a.date) || String(b.id).localeCompare(String(a.id)));
  const tala = k => { const x = T.find(q => +q.res[k] > 0); return x ? +x.res[k] : null; };
  for (let m; (m = R.exec(txt));) { const k = m[3] ? 'watts' : 'maxw', v = tala(k); if (!v) continue;
    const w = p => Math.round(v * p / 100); out.push(`${k === 'watts' ? 'meðalvött' : 'hámarksvött'} ${m[2] ? `${w(+m[1])}–${w(+m[2])}` : '≥ ' + w(+m[1])} W`); }
  return out.join(' · ');
}
const condPlan = day => { const m = condMark(condFind(day.id)?.C, day); return `${day.main} · RPE ${day.rpe}${m ? ' · mark: ' + m : ''}`; };
const condMl = day => Array.isArray(day.maela) && day.maela.length ? { maela: day.maela } : {};
// Tölur lesnar af skjánum fylla í tóma reiti. Reitur sem á að sýna hæstu töluna hækkar ef ný mynd sýnir hærri tölu, en aðeins ef talan sem var fyrir kom líka af mynd (ekki slegin inn).
function condFill(F, skjar, res, got) {
  for (const f of F) { const k = f[0], ur = cfUr(f); if (k === 'rpe' || !ur) continue;
    const vals = skjar.map(r => r[ur]).filter(v => v != null && v !== ''); if (!vals.length) continue;
    const tom = res[k] == null || res[k] === '', v = cfHaest(f) && !cfTm(f) ? Math.max(...vals.map(Number).filter(n => !isNaN(n))) : vals[0];
    if (tom || (cfHaest(f) && !cfTm(f) && vals.some(x => +x === +res[k]) && v > +res[k])) { if (!tom && +res[k] === v) continue; res[k] = v; got?.push(f[1].toLowerCase()); } }
  return res;
}
// Myndir og myndbönd sem bíða með þolæfingunni sem er opin (fylgja henni þegar hún er skráð).
// Hún geymist líka á tækinu (COND_KEY) svo hún lifi af endurhleðslu og skráist sjálfkrafa ef iðkandinn gleymir að ljúka henni.
const COND_KEY = 'gfk-thol-bid';
const cmLive = cm => !!cm && !!(cm.list?.length || Object.keys(cm.vals || {}).length || cm.note);   // eitthvað er komið inn: mynd, tala eða athugasemd
const cmActive = cm => !!cm && (cmLive(cm) || !condDone().has(cm.id));   // opnuð æfing er í gangi; æfing sem er þegar búin telst það ekki fyrr en eitthvað er sett inn
// Þolæfingin sem er í gangi geymist í röð iðkandans (condDraft, dálkur tholdrog) eins og lyftingadrögin, svo hún fylgi honum milli tækja.
function cmStore() { const cm = ui.condMedia; if (acting() && !cmLive(cm) && !cur().condDraft) return;   // þjálfari sem aðeins skoðar æfingu iðkanda setur hana ekki í gang hjá honum
  cur().condDraft = cm ? { id: cm.id, list: cm.list, read: cm.read || [], at: cm.at, vals: cm.vals || {}, note: cm.note || '' } : null; persist(); }
function cmSync() {                  // ui.condMedia fylgir iðkandanum sem er opinn (líka þegar þjálfari skoðar sem iðkandi)
  if (ST.gate || !ST.athletes?.length) return null;
  if (ui.condMedia && ui.condMedia.me !== ST.me) ui.condMedia = null;
  if (!ui.condMedia) { let p = cur().condDraft;
    if (!p?.id && !acting()) try { const q = JSON.parse(localStorage.getItem(COND_KEY) || 'null'); localStorage.removeItem(COND_KEY); if (q && q.me === ST.me && q.id) { p = q; cur().condDraft = { id: q.id, list: q.list || [], read: q.read || [], at: q.at, vals: q.vals || {}, note: q.note || '' }; persist(); } } catch {}   // eldri geymsla á tækinu
    if (p?.id) ui.condMedia = { me: ST.me, id: p.id, list: p.list || [], read: p.read || [], at: p.at, vals: p.vals || {}, note: p.note || '' }; }
  return ui.condMedia;
}
function condPend() {                // kallað þegar mynd bætist við eða fer, eða slegið er í reit
  const cm = ui.condMedia; if (!cm) return;
  if ($('#condpanel')) { const r0 = cm.vals?.rpe; cm.vals = r0 != null ? { rpe: r0 } : {}; document.querySelectorAll('[data-cond]').forEach(el => { const v = el.value.trim(); if (v) cm.vals[el.dataset.cond] = 'tm' in el.dataset ? v : num(v); }); cm.note = $('#condnote')?.value.trim() || ''; }
  cm.at = Date.now(); cmStore();
}
function condLog(auto) {             // skráir þolæfinguna sem bíður eins og hún stendur: úr línunni („Ljúka“) eða sjálfkrafa
  const cm = ui.condMedia, day = cm && condFind(cm.id)?.day; if (!day) return false;
  if ($('#condpanel') && ui.condDay === cm.id) condPend();
  const res = { ...(cm.vals || {}) }; if (res.rpe != null && (res.rpe < 1 || res.rpe > 10)) delete res.rpe;
  const skjar = (cm.read || []).filter(x => cm.list.some(m => m.id === x.media));
  condFill(condF(day), skjar, res);   // tölur lesnar af skjánum fylla í tóma reiti
  const ses = { id: 's-' + Date.now(), date: iso(new Date(cm.at || Date.now())), cond: true, condId: day.id, ...condMl(day), title: `${day.week.label} · Æfing ${day.code} – ${day.name}`, plan: condPlan(day), res, note: cm.note || '', entries: [], media: cm.list, ...(skjar.length ? { skjar } : {}), seen: auto ? false : acting(), ...(auto ? { auto: true } : {}) };
  cm.session = sesPut(ses);   // lestur af skjánum sem er enn í gangi skilar sér í þessa æfingu
  if (ui.condDay === cm.id) ui.condDay = null;
  ui.condMedia = null; cur().condDraft = null; persist();
  return true;
}
function autoCond() {                // þolæfing sem var byrjað á en aldrei lokið: skráð eftir AUTO_MS
  const cm = cmSync(); if (!cmLive(cm) || !cm.at || cm.reading || Date.now() - cm.at < AUTO_MS) return false;
  if (!condLog(true)) return false;
  setTimeout(() => autoDlg(cm.session), 300); track('sjalfvirkt', 'thol');
  return true;
}
function condMedia(id) {             // kallað þegar æfing er opnuð: hún verður æfingin í gangi
  cmSync();
  if (ui.condMedia?.id !== id) { ui.condMedia?.list.forEach(m => mediaDel(m.id)); ui.condMedia = { me: ST.me, id, list: [], at: Date.now() }; cmStore(); }
  return ui.condMedia.list;
}
// Klukka fyrir þolæfingar (16.12.2026): les loturnar úr texta prógrammsins („6 × 30 sek / 90 sek“, pýramídi, sett með hvíld á milli, sprettir í byrjun hverrar mínútu)
// og telur niður hverja lotu og hvíld með hljóðmerki. Stemmi samtalan ekki við tímann sem prógrammið gefur upp birtist engin klukka, frekar en röng.
const CT_T = '\\d+:\\d\\d|\\d+(?:[.,]\\d+)?\\s*(?:sek|mín)';
const ctSec = x => { x = String(x || '').trim(); let m; return (m = x.match(/^(\d+):(\d\d)/)) ? +m[1] * 60 + +m[2] : (m = x.match(/^(\d+(?:[.,]\d+)?)\s*(sek|mín)/)) ? Math.round(parseFloat(m[1].replace(',', '.')) * (m[2] === 'mín' ? 60 : 1)) : null; };
const ctClock = t => { t = Math.max(0, Math.ceil(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
function ctMain(d) {
  const main = String(d.main || '').replace(/\(.*?\)/g, '').trim(), out = [], R = x => new RegExp(x);
  const spr = +(main.match(/(\d+) sek sprettur í byrjun hverrar mínútu/) || [])[1] || 0, fin = +(main.match(/síðustu (\d+) sek lotunnar allt út/) || [])[1] || 0;
  let m = main.match(R('·\\s*(' + CT_T + ')\\s*(?:létt\\s*)?milli setta')); const setRest = m ? ctSec(m[1]) : 0;
  const work = (t, lota) => {
    if (!spr && !fin) return out.push({ t, k: 'work', l: 'Vinna', lota });
    const marks = []; if (spr) for (let a = 0; a < t; a += 60) { marks.push([a, 'Sprettur']); if (a + spr < t) marks.push([a + spr, 'Jafnt']); } else marks.push([0, 'Vinna']);
    const cut = fin ? t - fin : t, ms = marks.filter(x => x[0] < cut); if (fin) ms.push([cut, 'Allt út']);
    ms.forEach((x, i) => out.push({ t: (ms[i + 1]?.[0] ?? t) - x[0], k: x[1] === 'Jafnt' ? 'steady' : 'work', l: x[1], lota }));
  };
  const reps = (n, w, r, set, sets) => { for (let i = 1; i <= n; i++) { work(w, `Lota ${i} af ${n}` + (sets ? ` · sett ${set} af ${sets}` : '')); if (i < n) out.push({ t: r, k: 'rest', l: 'Hvíld', lota: `Næst: lota ${i + 1} af ${n}` }); } };
  if ((m = main.match(/^Pýramídi ([\d-]+) sek, (\d+) sek hvíld/))) { const w = m[1].split('-').map(Number); w.forEach((x, i) => { work(x, `Lota ${i + 1} af ${w.length}`); if (i < w.length - 1) out.push({ t: +m[2], k: 'rest', l: 'Hvíld', lota: `Næst: ${w[i + 1]} sek` }); }); }
  else if ((m = main.match(R('^(\\d+)\\s*(?:sett\\s*)?×\\s*(\\d+)\\s*×\\s*(' + CT_T + ')\\s*(?:allt út\\s*)?/\\s*(' + CT_T + ')')))) { const S = +m[1]; for (let i = 1; i <= S; i++) { reps(+m[2], ctSec(m[3]), ctSec(m[4]), i, S); if (i < S) out.push({ t: setRest, k: 'rest', l: 'Hvíld milli setta', lota: `Næst: sett ${i + 1} af ${S}` }); } }
  else if ((m = main.match(R('^(\\d+)\\s*×\\s*(' + CT_T + ')\\s*(?:allt út\\s*)?/\\s*(' + CT_T + ')')))) reps(+m[1], ctSec(m[2]), ctSec(m[3]));
  else if ((m = main.match(/^(\d+) mín jafnt álag/))) work(+m[1] * 60, 'Jafnt álag');
  const um = /^um /.test(d.mainTime || ''), mt = ctSec(um ? d.mainTime.slice(3) : d.mainTime), rett = () => { const sum = out.reduce((a, x) => a + x.t, 0); return out.length && out.every(x => x.t > 0) && (um ? Math.abs(sum - mt) <= 60 : sum === mt); };
  if (!rett()) {   // samsettur aðalhluti (22.12.2026): kaflar aðskildir með „ · “, t.d. „3 × 6 sek allt út / 2 mín hvíld · 8 mín rólegt · 1 × 30 sek allt út“ eða „20 mín jafnt · RPM 50–55“
    out.length = 0; const auka = [];
    for (const kafli of main.split(' · ').map(x => x.trim())) { let q;
      if ((q = kafli.match(R('^(\\d+)\\s*×\\s*(' + CT_T + ')\\s*(?:allt út\\s*)?(?:/\\s*(' + CT_T + '))?')))) { const n = +q[1], r = q[3] ? ctSec(q[3]) : 0; if (n > 1 && !r) { out.length = 0; break; }
        for (let i = 1; i <= n; i++) { work(ctSec(q[2]), n > 1 ? `Lota ${i} af ${n}` : kafli.replace(/^1\s*×\s*/, '')); if (i < n) out.push({ t: r, k: 'rest', l: 'Hvíld', lota: `Næst: lota ${i + 1} af ${n}` }); } }
      else if ((q = kafli.match(/^(\d+) mín (rólegt|jafnt|létt)/))) out.push({ t: +q[1] * 60, k: 'steady', l: q[2] === 'jafnt' ? 'Jafnt álag' : q[2] === 'létt' ? 'Létt' : 'Rólegt', lota: '' });
      else if (R(CT_T).test(kafli) || /×/.test(kafli)) { out.length = 0; break; }   // tími sem klukkan skilur ekki: engin ágiskun
      else auka.push(kafli); }
    if (out.length === 1) out[0].lota = auka.join(' · ');
  }
  if (!rett()) { out.length = 0; if (mt > 0) out.push({ t: mt, k: 'steady', l: 'Aðalhluti', lota: '' }); }   // allar þolæfingar fá klukku (ósk Eiðs 22.12.2026): skiljist loturnar ekki telur hún niður aðalhlutann í heild
  return out.length ? out.map(x => ({ ...x, part: 'Aðalhluti' })) : null;
}
function ctSide(C, rx, part, k) {     // upphitun og lok úr töflu prógrammsins; skipt í skref þegar þau stemma við tímann
  const row = (C.info || []).flatMap(b => b.rows || []).find(r => rx.test(r[0] || '')); const tot = row ? ctSec(row[2]) : null; if (!tot) return [];
  // Hvert skref verður sinn kafli með stuttum texta (23.12.2026): „3 mín létt (RPE 3–4)“ → „Létt“ + RPE 3–4. Sviginn og það sem kemur á eftir kommu fer ekki í stóra textann.
  const cap = x => x.charAt(0).toUpperCase() + x.slice(1), stutt = x => { const rp = (x.match(/RPE\s*([\d–\-.,]+)/) || [])[1] || '', l = x.replace(/\s*\(.*?\)/g, '').replace(/,.*/, '').replace(/RPE\s*[\d–\-.,]+/, '').trim(); return { l: cap(l || 'Hraðar'), rp }; };
  const out = []; let bid = null;
  for (const x of String(row[1]).split(' · ')) { let m;
    if ((m = x.match(/^(\d+) × \((\d+) sek (.*?) \/ (\d+) sek (.*?)\)/))) for (let i = 0; i < +m[1]; i++) out.push({ t: +m[2], ...stutt(m[3]), n: `${i + 1} af ${m[1]}` }, { t: +m[4], ...stutt(m[5]) });
    else if ((m = x.match(/^(\d+) × (\d+) sek ([^(,]+?)\s*(?:\((.*?)\))?, \d+ sek (.+?) á milli$/)) && !bid) { bid = { at: out.length, n: +m[1], w: +m[2], l: cap(m[3].trim()), ord: (m[4] || '').split(', '), r: cap(m[5].trim()) }; }   // „3 × 5 sek hröðun (…), 40 sek létt á milli“: fær tímann sem eftir er, jafnt skipt
    else if ((m = x.match(/^(\d+) mín (.*)/))) out.push({ t: +m[1] * 60, ...stutt(m[2]) }); else { out.length = 0; bid = null; break; } }
  if (bid) { const hr = (tot - out.reduce((a, x) => a + x.t, 0)) / bid.n;
    if (Number.isInteger(hr) && hr > bid.w) { const L = []; for (let i = 0; i < bid.n; i++) L.push({ t: bid.w, l: bid.l, n: `${i + 1} af ${bid.n}`, hint: bid.ord.length === bid.n ? cap(bid.ord[i]) : '', hratt: true }, { t: hr - bid.w, l: bid.r }); out.splice(bid.at, 0, ...L); } else out.length = 0; }
  const segs = out.length && out.reduce((a, x) => a + x.t, 0) === tot ? out : [{ t: tot, l: stutt(String(row[1]).split(' · ')[0].replace(/^\d+ mín /, '')).l }];
  return segs.map(x => ({ t: x.t, k, l: part, lota: [x.l, x.n].filter(Boolean).join(' · '), hint: x.hint || '', rp: x.rp || '', hratt: !!x.hratt, part }));
}
// Sama klukka á teygjunum (17.12.2026): ein stór klukka keyrir allar æfingarnar í röð, id = tg|prógram|allar. 15 sek á milli æfinga, 10 sek til að skipta um hlið eða á milli setta.
const tgTime = (p, it) => it.type === 'timi' ? null : tgGoal(it) || (auxSek(it) ? tgVal(p, it, auxDraft(p).v[it.name]).sek : null);
const tgRuns = it => { const m = /(\d+)(?:–\d+)?\s*(?:×|sett\b)/.exec(it.sr || ''), n = Math.min(m ? +m[1] : 1, 10), two = /hvor[na]? hlið/i.test(it.sr || ''), out = [];
  for (let k = 1; k <= n; k++) for (const h of two ? ['Fyrri hlið', 'Seinni hlið'] : ['']) out.push([n > 1 ? `Sett ${k} af ${n}` : '', h].filter(Boolean).join(' · ')); return out; };
function tgSegs({ p }) { const L = p.items.map((it, n) => ({ it, n, t: tgTime(p, it) })).filter(x => x.t), out = [];
  L.forEach(({ it, n, t }, j) => { const R = tgRuns(it), pos = `${j + 1} af ${L.length}`, nx = L[j + 1] ? `Næst: ${L[j + 1].it.name}` : 'Síðasta æfingin';
    out.push({ t: j ? 15 : 10, k: j ? 'rest' : 'ready', l: j ? `Næsta æfing · ${pos}` : `Tilbúinn · ${pos}`, lota: it.name, sr: it.sr || '', nx: '', n, part: 'Teygja' });
    R.forEach((r, i) => { if (i) out.push({ t: 10, k: 'rest', l: /Seinni/.test(r) ? 'Skiptu um hlið' : 'Hvíld', lota: it.name, sr: r, nx, n, part: 'Teygja' });
      out.push({ t, k: 'work', l: `Æfing ${pos}`, lota: it.name, sr: r || it.sr || '', nx, n, last: i === R.length - 1, part: 'Teygja' }); }); });
  return out.length ? out : null; }
function ctFind(id) { if (!/^tg\|/.test(id)) return condFind(id); const [, pid, i] = id.split('|'), p = auxOf().find(x => x.id === pid); return p && i === 'allar' ? { C: null, day: { id, tg: { p } } } : null; }
function tgDone(id, n) { const { p } = ctFind(id)?.day.tg || {}, it = p?.items[n]; if (!it) return; (auxDraft(p).v[it.name] ||= {}).ok = true; auxStore(); document.querySelector(`[data-act="tgtick"][data-i="${n}"]`)?.setAttribute('aria-pressed', 'true'); }   // tíminn búinn: hakað við
function ctSegs(C, d) { if (d.tg) return tgSegs(d.tg); const main = ctMain(d); if (!main) return null;
  const warm = ctSide(C, /^upphitun/i, 'Upphitun', 'warm'), cool = ctSide(C, /^(niðurl|lok|róleg)/i, 'Lok', 'cool');
  return [{ t: 10, k: 'ready', l: 'Tilbúinn', lota: 'Byrjar eftir smástund', part: 'Byrjun' }, ...warm, ...main, ...cool]; }
const ctPre = c => { if (c.pre) return; const j = c.segs.findIndex(x => x.part === 'Aðalhluti'); if (j < 0) return; c.segs.splice(j, 0, { t: 15, k: 'ready', l: 'Tilbúinn', lota: 'Komdu þér á hjólið', part: 'Byrjun' }); c.pre = true; };
let CT = null, ctIv = null, ctAudio = null, ctLock = null;      // CT: { id, segs, t0, pause, i, sec }
const ctBeep = (f, len, at = 0) => { try { const a = ctAudio; if (!a) return; const o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; o.connect(g); g.connect(a.destination);
  const t = a.currentTime + at; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.6, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.start(t); o.stop(t + len + .02); } catch {} };
const ctWake = async () => { try { if (CT && !CT.pause && !ctLock && navigator.wakeLock) { ctLock = await navigator.wakeLock.request('screen'); ctLock.addEventListener('release', () => { ctLock = null; }); } } catch {} };
// Staðurinn í appinu (flipi, prógramm, opin æfing): geymdur svo appið opnist aftur á sama stað eftir endurhleðslu, líka þótt síminn hafi lokað því í bakgrunni á meðan klukkan gekk.
const stadNu = () => ({ tab, prog: ui.prog, condDay: ui.condDay, liftDay: ui.liftDay, lift: ui.lift, pickDay: ui.pickDay, auxOpen: ui.auxOpen, teygj: ui.teygj, logTab: ui.logTab, athlete: ui.athlete, y: Math.round(window.scrollY), who: ST.me, t: Date.now() });
const stadGeyma = () => { try { sessionStorage.setItem('gfk-stadur', JSON.stringify(stadNu())); } catch {} };
function stadSaekja() { try {
  let v = JSON.parse(sessionStorage.getItem('gfk-stadur') || 'null'); sessionStorage.removeItem('gfk-stadur');
  if (!v || v.who !== ST.me || Date.now() - v.t > 120000) { const k = JSON.parse(localStorage.getItem('gfk-klukka') || 'null'); v = k && k.who === ST.me && k.stad && !k.done && Date.now() - k.t0 < 3 * 3600e3 ? k.stad : null; }
  if (!v || !v.tab) return false;
  tab = v.tab; ['prog', 'condDay', 'liftDay', 'lift', 'pickDay', 'auxOpen', 'teygj', 'logTab', 'athlete'].forEach(k => { if (v[k] != null) ui[k] = v[k]; });
  history.replaceState(null, '', location.pathname + '#' + tab); if (v.y) setTimeout(() => window.scrollTo(0, v.y), 60); return true;
} catch { return false; } }
const ctSave = () => { try { CT ? localStorage.setItem('gfk-klukka', JSON.stringify({ id: CT.id, t0: CT.t0, pause: CT.pause, pre: !!CT.pre, done: !!CT.done, who: ST.me, stad: stadNu() })) : localStorage.removeItem('gfk-klukka'); } catch {} };
function ctPos() { let e = ((CT.pause ?? Date.now()) - CT.t0) / 1000, i = 0; while (i < CT.segs.length && e >= CT.segs[i].t) e -= CT.segs[i++].t; return { i, left: i < CT.segs.length ? CT.segs[i].t - e : 0 }; }
// Áreynslustig kaflans í þolklukkunni (23.12.2026): litur og stutt heiti, svo iðkandinn sjái strax hvað á að gera. Vinnukaflar fara eftir RPE æfingarinnar.
function ctLvl(seg) { if (!seg) return ['done', '']; if (seg.k === 'ready') return ['ready', '']; if (seg.k === 'rest') return ['rest', ''];
  const tx = `${seg.l} ${seg.lota || ''}`.toLowerCase(), hratt = /sprett|allt út|hratt/.test(tx);
  if (seg.k === 'warm' || seg.k === 'cool') { const n = parseFloat(String(seg.rp || '').split(/[–-]/).pop()) || 0, rp = seg.rp ? `RPE ${seg.rp}` : '';   // upphitun og lok: eftir RPE skrefsins þegar það er gefið
    return n >= 9 ? ['max', rp] : n >= 7 || seg.hratt ? ['hard', rp || seg.hint || ''] : n >= 5 ? ['mod', rp] : ['easy', rp || (hratt ? '' : seg.hint || '')]; }
  if (seg.k === 'steady') return /róleg|létt/.test(tx) ? ['easy', 'Létt'] : ['mod', 'Jafnt álag'];
  const r = String(CT.rpe ?? '').trim(), n = Math.max(0, ...(r.match(/\d+(?:[.,]\d+)?/g) || []).map(x => parseFloat(x.replace(',', '.')))), rp = r ? ` · RPE ${r}` : '', ord = w => /[a-záðéíóúýþæö]/i.test(r) ? `RPE ${r}` : w + rp;
  if (hratt || CT.allt || n >= 9) return ['max', ord(hratt || CT.allt ? 'Allt út' : 'Mjög erfitt')]; if (n >= 7 || !n) return ['hard', ord('Erfitt')]; return ['mod', ord('Jafnt álag')]; }
function ctStop(keep) { document.documentElement.classList.remove('ctfull'); clearInterval(ctIv); ctIv = null; ctLock?.release?.().catch(() => {}); ctLock = null; if (!keep) { CT = null; ctSave(); } }
function ctTick() {
  if (!CT) return; const { i, left } = ctPos(), box = document.getElementById('ctbox'), seg = CT.segs[i];
  if (i !== CT.i) { if (CT.i != null && !CT.hopp) CT.segs.slice(CT.i, i).forEach(x => { if (x.last) tgDone(CT.id, x.n); }); CT.hopp = false;
    if (CT.i != null && !CT.pause) { if (!seg) [0, .25, .5].forEach(a => ctBeep(1320, .18, a)); else ctBeep(seg.k === 'work' ? 1320 : 660, .55); navigator.vibrate?.(seg && seg.k === 'work' ? [250, 80, 250] : 250); } CT.i = i; CT.sec = null; }
  const sec = Math.ceil(left); if (seg && !CT.pause && sec <= 3 && sec >= 1 && sec !== CT.sec && seg.t > 4) { CT.sec = sec; ctBeep(880, .09); }
  if (!seg) { ctStop(true); CT.done = true; ctSave(); }
  if (box && !seg) box.classList.remove('full');      // búið: klukkan minnkar svo skráningin sjáist
  document.documentElement.classList.toggle('ctfull', !!box && box.dataset.id === CT.id && box.classList.contains('full'));
  if (!box || box.dataset.id !== CT.id) return;
  const nx = CT.segs[i + 1], tot = CT.segs.reduce((a, x) => a + x.t, 0), gone = tot - CT.segs.slice(i).reduce((a, x) => a + x.t, 0) + (seg ? seg.t - left : 0);
  box.dataset.k = seg ? seg.k : 'done';
  box.querySelector('.ctphase').textContent = seg ? seg.l : 'Búið';
  box.querySelector('.cttime').textContent = seg ? ctClock(left) : '0:00'; box.querySelector('.cttime').classList.toggle('long', !!seg && left > 599);   // 10 mín eða meira: fimm stafir, aðeins minna letur svo talan rúmist
  const tg = /^tg\|/.test(CT.id); if (tg) box.querySelector('.ctsr').textContent = seg ? seg.sr : '';
  if (!tg) { const lv = ctLvl(seg); box.dataset.lv = lv[0]; box.querySelector('.ctrpe').textContent = lv[1]; }
  else box.dataset.lv = !seg ? 'done' : seg.k === 'ready' ? 'ready' : seg.k === 'rest' ? 'rest' : 'easy';   // teygjur: svart = tilbúinn, grátt = skipti/hvíld, blátt = haldið
  box.querySelector('.ctlota').textContent = seg ? seg.lota || '' : 'Vel gert. Skráðu æfinguna hér fyrir neðan.';
  box.querySelector('.ctnext').textContent = seg && tg ? [seg.nx, `${ctClock(tot - gone)} eftir`].filter(Boolean).join(' · ') : seg ? (nx ? `Næst: ${((nx.k === 'warm' || nx.k === 'cool') && nx.lota ? nx.lota.replace(/ · .*/, '') : nx.l).toLowerCase()} ${ctClock(nx.t)}` : 'Síðasti kaflinn') + ` · ${ctClock(tot - gone)} eftir` : '';
  const pb = box.querySelector('[data-act=ctpause]'), sb = box.querySelector('[data-act=ctskip]'), eb = box.querySelector('[data-act=ctend]');   // hnapparnir uppfærðir á staðnum: spjaldið er ekki teiknað upp á nýtt, svo það sem er komið í skráningarreitina helst
  if (!seg) { pb?.remove(); sb?.remove(); box.querySelector('[data-act=ctback]')?.remove(); box.querySelector('[data-act=ctmini]')?.remove(); if (eb) eb.textContent = 'Loka klukku'; } else { if (pb) pb.textContent = CT.pause ? 'Halda áfram' : 'Hlé'; if (sb && !tg) sb.textContent = seg.part === 'Byrjun' || seg.part === 'Upphitun' ? 'Beint í aðalhluta' : 'Næsti kafli'; }
  box.querySelector('.ctbar i').style.width = (100 * gone / tot).toFixed(1) + '%';
}
function ctStart(C, d, at) { const segs = ctSegs(C, d); if (!segs) return; if (!at) ui.ctMini = false; if (at?.pre) ctPre({ segs });
  try { ctAudio ||= new (window.AudioContext || window.webkitAudioContext)(); ctAudio.resume?.(); } catch {}
  ctStop(); CT = { id: d.id, segs, t0: at?.t0 ?? Date.now(), pause: at?.pause ?? null, pre: !!at?.pre, i: at ? ctPosOf(segs, at) : null, sec: null, rpe: d.rpe, allt: /allt út/i.test(d.main || '') }; ctSave(); ctIv = setInterval(ctTick, 200); ctWake(); }
const ctPosOf = (segs, at) => { let e = ((at.pause ?? Date.now()) - at.t0) / 1000, i = 0; while (i < segs.length && e >= segs[i].t) e -= segs[i++].t; return i; };
function ctResume() { try { const v = JSON.parse(localStorage.getItem('gfk-klukka') || 'null'); if (!v || CT || v.who !== ST.me) return; const { C, day: d } = ctFind(v.id) || {};
  if (!d || Date.now() - v.t0 > 3 * 3600e3) return localStorage.removeItem('gfk-klukka'); ctStart(C, d, v); } catch {} }
document.addEventListener('visibilitychange', () => { if (!document.hidden) { ctWake(); ctTick(); } });
const tgTimer = p => condTimer(null, { id: `tg|${p.id}|allar`, tg: { p } });
function condTimer(C, d) {
  const segs = ctSegs(C, d); if (!segs) return '';
  if (d.tg && CT?.id !== d.id) return `<div class="ctstart tg"><button class="btn primary block" data-act="ctgo" data-id="${esc(d.id)}">▶ Ræsa klukku</button><div class="sub" style="margin-top:6px">${new Set(segs.map(x => x.n)).size} æfingar í röð · ${ctClock(segs.reduce((a, x) => a + x.t, 0))} í allt</div></div>`;
  if (d.tg) return `<div class="ctbox tg ${CT.done || ui.ctMini ? '' : 'full'}" id="ctbox" data-id="${esc(d.id)}" data-k="ready" role="timer" aria-live="off">
    <div class="ctphase"></div><div class="ctlota"></div><div class="cttime">0:00</div><div class="ctsr"></div><div class="ctbar"><i></i></div><div class="ctnext"></div>
    <div class="row" style="gap:8px;margin-top:12px">${CT.done ? '' : `<button class="btn" data-act="ctback" aria-label="Til baka">‹</button><button class="btn" data-act="ctpause" style="flex:1">${CT.pause ? 'Halda áfram' : 'Hlé'}</button><button class="btn" data-act="ctskip" aria-label="Áfram">›</button>`}</div>
    <div class="row ctlinks" style="gap:22px;justify-content:center;margin-top:8px">${CT.done ? '' : `<button class="linkbtn" data-act="ctmini">${ui.ctMini ? 'Stækka' : 'Minnka'}</button>`}<button class="linkbtn" data-act="ctend">${CT.done ? 'Loka klukku' : 'Hætta'}</button></div></div>`;
  const sum = p => segs.filter(x => x.part === p).reduce((a, x) => a + x.t, 0), parts = ['Upphitun', 'Aðalhluti', 'Lok'].filter(sum).map(p => `${p.toLowerCase()} ${ctClock(sum(p))}`).join(' · ');
  if (CT?.id !== d.id) return `<div class="ctstart"><button class="btn primary block" data-act="ctgo" data-id="${esc(d.id)}">Ræsa klukku</button><div class="sub" style="margin-top:6px">${esc(parts.charAt(0).toUpperCase() + parts.slice(1))}. Hljóðmerki við hverja lotu.</div></div>`;
  const warm = !CT.done && CT.segs[ctPos().i]?.part !== 'Aðalhluti' && CT.segs[ctPos().i]?.part !== 'Lok';
  return `<div class="ctbox ${CT.done || ui.ctMini ? '' : 'full'}" id="ctbox" data-id="${esc(d.id)}" data-k="ready" role="timer" aria-live="off">
    <div class="ctphase"></div><div class="ctrpe"></div><div class="cttime">0:00</div><div class="ctlota"></div><div class="ctbar"><i></i></div><div class="ctnext"></div>
    <div class="row" style="gap:8px;margin-top:14px">${CT.done ? '' : `<button class="btn" data-act="ctpause" style="flex:1">${CT.pause ? 'Halda áfram' : 'Hlé'}</button><button class="btn" data-act="ctskip" style="flex:1">${warm ? 'Beint í aðalhluta' : 'Næsti kafli'}</button>`}</div>
    <div class="row ctlinks" style="gap:22px;justify-content:center;margin-top:8px">${CT.done ? '' : `<button class="linkbtn" data-act="ctmini">${ui.ctMini ? 'Stækka' : 'Minnka'}</button>`}<button class="linkbtn" data-act="ctend">${CT.done ? 'Loka klukku' : 'Hætta'}</button></div></div>`;
}
function condPanel(C, id) {          // felligluggi: æfingin sem var valin og skráning á henni
  const d = condDays(C).find(x => x.id === id), F = condF(d);
  const pv = f => { const v = ui.condMedia?.id === id ? ui.condMedia.vals?.[f[0]] : null; return v == null ? '' : cfTm(f) ? v : fmt(v); };   // tölur sem voru komnar inn fyrir endurhleðslu
  const was = [...S.sessions].sort((a, b) => b.date.localeCompare(a.date)).find(x => x.cond && x.condId === id);
  return `<div class="wkpanel" id="condpanel">
    <div class="row between"><h3>Æfing ${esc(d.code)} · ${esc(d.name)}${condTest(d) && !/^próf/i.test(d.name) ? ' <span class="tag k-cond">Próf</span>' : ''}</h3><button class="linkbtn" data-act="condday" data-id="${esc(id)}" aria-label="Loka æfingunni" style="padding:0">Loka</button></div>
    <div class="sub">${esc(d.week.label)}</div>
    ${was ? `<div class="note">Þú kláraðir þessa æfingu ${dstr(was.date, true).replace(/\.$/, '')}${condRes(was.res, sesF(was)) ? ': ' + esc(condRes(was.res, sesF(was))) : ''}.</div>` : (C.before || []).includes(id) ? '<div class="note">Merkt búin: þú kláraðir hana áður en appið tók við.</div>' : ''}
    <table class="plan" style="margin-top:8px">
      <tr><td>Aðalhluti</td><td><b>${esc(d.main)}</b></td></tr>${condMark(C, d) ? `<tr><td>Markið þitt</td><td><b>${esc(condMark(C, d))}</b></td></tr>` : ''}
      <tr><td>Álag í vinnu</td><td>RPE ${esc(d.rpe)}</td></tr>
      <tr><td>Tími</td><td>${esc(d.mainTime)} · ${esc(d.total)} með upphitun og lokum</td></tr></table>
    ${d.tip ? `<div class="note">${esc(d.tip)}</div>` : ''}
    ${condTimer(C, d)}
    ${was ? `<div class="sub" style="margin-top:10px">Æfingin er í dagbókinni${was.media?.length ? ` með ${was.media.length === 1 ? (was.media[0].kind === 'video' ? 'myndbandi' : 'mynd') : was.media.length + ' skrám'}` : ''}. Þú þarft ekki að skrá hana aftur.</div>
    <details class="ex" style="margin-top:12px"><summary><h3>Skrá æfinguna aftur</h3></summary>` : ''}
    <h3 style="margin-top:16px">${was ? 'Ný skráning' : 'Skrá æfinguna'}</h3>
    <label class="row" style="margin-top:8px;gap:10px"><span class="sub">Dagsetning</span>
      ${dateField('id="conddate"', iso(new Date()))}</label>
    <details class="help"><summary>Hvernig skrái ég?</summary>Tölurnar eru valfrjálsar. Skráðu það sem skjárinn á hjólinu sýnir. Taktu mynd eða myndband af skjánum í lok æfingar og settu það inn hér fyrir neðan. Það geymist með æfingunni og þjálfarinn sér það.${ST.cloud ? ' Appið les tölurnar af skjánum og fyllir í reitina sem eru tómir.' : ''}</details>
    <div class="condgrid">${F.filter(([k]) => k !== 'rpe' && !(k === 'hr' && cur().pulsOl)).map(f => { const [k, l, u, m] = f; return `<label><span class="sub">${esc(l)}</span><span class="field"><input inputmode="${cfTm(f) ? 'text' : m}" data-cond="${esc(k)}" ${cfTm(f) ? 'data-tm' : ''} aria-label="${esc(l)}" value="${esc(pv(f))}"><span>${esc(u)}</span></span></label>`; }).join('')}</div>
    <label class="sub" for="condnote" style="display:block;margin-top:12px">Athugasemd til þjálfara</label>
    <textarea id="condnote" placeholder="T.d. hvernig loturnar gengu">${esc(ui.condMedia?.id === id ? ui.condMedia.note || '' : '')}</textarea>
    <div id="condmedia">${mediaGrid(condMedia(id), true, null, 'delcondmedia')}</div>
    <div class="sub" id="condscan" role="status" style="margin-top:6px"></div>
    <label class="btn block" style="margin-top:10px">Bæta við mynd eða myndbandi af skjánum
      <input type="file" accept="image/*,video/*" multiple data-condmedia="${esc(id)}" hidden></label>
    <button class="btn primary block" style="margin-top:12px" data-act="condsave" data-id="${esc(id)}">Ljúka æfingu</button>
    <button class="linkbtn skiplink" data-act="condcancel">Hætta við æfinguna</button>
    ${was ? '</details>' : ''}
  </div>`;
}
function viewCond() {
  const C = condOf();
  if (!C?.weeks?.length) return head('Þolæfingar', '') + `<div class="card"><h2>Ekkert þolprógram enn</h2><div class="sub">Þjálfarinn á eftir að setja það inn. Það birtist hér þegar það er tilbúið.</div></div>`;
  const done = condDone(), days = condDays(C), next = days.find(x => !done.has(x.id));
  const comp = C.comp?.date ? C.comp : S.plan?.comp, hasCd = false, meet = meetLines(C.weeks.map((w, i) => i), C.start);   // mótið er það sama og í lyftingaplaninu nema þolprógrammið tilgreini annað
  const left = i => weeksLeft(C.start, i, comp.date);
  const opin = ui.condDay && ui.condMedia?.id === ui.condDay && !days.some(x => x.id === ui.condDay) ? condFind(ui.condDay) : null;   // var í gangi þegar nýja prógrammið tók við
  return head('Þolæfingar', esc(C.title)) + (opin ? `<div class="wk open">${condPanel(opin.C, ui.condDay)}</div>` : '') + `
    <div class="card"><div class="row between"><h2>Næsta æfing</h2><span class="sub">${days.filter(x => done.has(x.id)).length}/${days.length} búnar</span></div>
      ${next ? `<p style="margin:8px 0 0"><b>${esc(next.week.label)} · Æfing ${esc(next.code)}</b> · ${esc(next.name)}${condTest(next) && !/^próf/i.test(next.name) ? ' <span class="tag k-cond">Próf</span>' : ''}</p><div class="sub">${esc(next.main)} · RPE ${esc(next.rpe)} · ${esc(next.total)} í heild</div>
        <button class="btn primary block" style="margin-top:10px" data-act="condday" data-id="${esc(next.id)}" data-open="1">Opna æfinguna</button><button class="btn block missbtn" data-act="missgo" data-k="c">Ég komst ekki á æfingu</button>`
      : '<div class="sub" style="margin-top:6px">Prógrammið er búið. Vel gert.</div>'}
      ${C.sub ? `<div class="sub" style="margin-top:10px">${esc(C.sub)}</div>` : ''}
      ${C.naest ? `<div class="row between thnext"><span>Næsta prógram: <b>${esc(C.naest.title.split(' · ')[0])}</b></span><span class="sub">byrjar ${dstr(C.naest.start)}</span></div>` : ''}</div>
    <h2 class="h">${esc(C.title.split(' · ')[0])}</h2>
    <div class="weeks">${wkAll(C.weeks.some(x => x.days.some(d => d.id === next?.id))) ? meet(-1) : ''}${C.weeks.map((w, wi, A, all = wkAll(C.weeks.some(x => x.days.some(d => d.id === next?.id)))) => { const open = w.days.some(x => x.id === ui.condDay), n = hasCd ? left(wi) : null, cd = cdText(n, comp);
      if (!all && !open && !w.days.some(x => x.id === next?.id)) return '';
      return `<div class="${hasCd ? 'wkline' : ''}">${hasCd ? `<i class="wkcd" title="${esc(cd)}" aria-label="${esc(cd)}">${n >= 0 ? n : ''}</i>` : ''}<div class="wk ${w.days.some(x => x.id === next?.id) ? 'now' : ''} ${open ? 'open' : ''}"><div class="wkrow"><b class="pw">V${esc(w.n)}</b>
      <span class="wkdays">${w.days.map(x => `<button class="dayb ${done.has(x.id) ? 'done' : x.id === next?.id ? 'next' : ''} ${x.id === ui.condDay ? 'sel' : ''} ${condTest(x) ? 'test' : ''}" data-act="condday" data-id="${esc(x.id)}" aria-expanded="${x.id === ui.condDay}" aria-label="Vika ${esc(w.n)}, æfing ${esc(x.code)}${condTest(x) ? ', próf' : ''}${done.has(x.id) ? ', búin' : x.id === next?.id ? ', næsta æfing' : ''}">${esc(x.code)}</button>`).join('')}</span></div>
      ${open ? condPanel(C, ui.condDay) : ''}</div></div>${all ? meet(wi) : ''}`; }).join('')}${wkBtn(C.weeks.some(x => x.days.some(d => d.id === next?.id)), C.weeks.length)}</div>
    <details class="help wkhelp"><summary>Hvað þýða merkin?</summary><div class="wklegend sub"><span><i class="dayb sel"></i>Valin</span><span><i class="dayb next"></i>Næsta æfing</span><span><i class="dayb done"></i>Búin</span><span><i class="dayb"></i>Eftir</span>${days.some(condTest) ? '<span><i class="dayb test"></i>Próf</span>' : ''}${hasCd ? `<span><i class="wkcd">9</i>Vikur í ${esc(comp.name || 'mót')}</span>` : ''}</div></details>
    ${(C.info || []).length ? `<h2 class="h">Gott að vita</h2><div class="card">${C.info.map(x => `<details class="ex"><summary><h3>${esc(x.title)}</h3></summary>
      ${x.note ? `<div class="sub" style="margin:6px 0">${esc(x.note)}</div>` : ''}
      ${x.rows ? `<div class="tblwrap"><table class="plan cinfo"><tr>${x.head.map(h => `<th>${esc(h)}</th>`).join('')}</tr>${x.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>` : ''}
      ${x.list ? `<ul class="clist">${x.list.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}</details>`).join('')}</div>` : ''}${condOld(C)}`;
}
function condOld(C) {                // safnið: eldri þolprógrömm eins og skilið var við þau. Aðeins til að skoða.
  const L = condChain(C).slice(1); if (!L.length) return '';
  return `<h2 class="h">Eldri prógrömm</h2><div class="card">${L.map(E => { const D = condDays(E), log = new Map(S.sessions.filter(x => x.cond).map(x => [x.condId, x])), ok = d => log.has(d.id) || (E.before || []).includes(d.id);
    return `<details class="ex thold"><summary class="row between"><h3>${esc(E.title.split(' · ')[0])}</h3><span class="sub">${D.filter(ok).length}/${D.length} búnar</span></summary>
      <table class="plan">${D.map(d => { const x = log.get(d.id); return `<tr><td>V${esc(d.week.n)} ${esc(d.code)} · ${esc(d.name)}</td><td>${x ? `${dstr(x.date)}${condRes(x.res, condF(x.maela ? x : d)) ? ' · ' + esc(condRes(x.res, condF(x.maela ? x : d))) : ''}` : ok(d) ? 'búin' : '<span class="sub">ekki gerð</span>'}</td></tr>`; }).join('')}</table></details>`; }).join('')}</div>`;
}
// Vikur frá viku nr. i í prógrammi (start = mánudagur fyrstu viku) fram að mótsviku. 0 = mótsvika.
const monOf = d => { const x = new Date(d + 'T12:00'); return addDays(x, -((x.getDay() + 6) % 7)); };
const weeksLeft = (start, i, comp) => Math.round((monOf(comp) - monOf(iso(addDays(new Date(start + 'T12:00'), 7 * i)))) / 6048e5);
// Vikur lyftingaplansins flokkaðar eftir prógrammi (nafnið er fremst í heiti dags: „Nafn · vika N, dagur M“).
// pw = vika prógrammsins eins og hún stendur í heiti dagsins („9“, eða „9–10“ ef röðin nær yfir tvær vikur); án þess talin innan prógrammsins. left = vikur fram að næsta stórmóti.
const vdOf = d => { const m = (d?.title || '').match(/· vika (\d+), dagur (\d+)/); return m ? [+m[1], +m[2]] : null; };   // [vika, dagur] úr heiti dags
const wkOf = d => { const m = (d?.title || '').match(/· vika (\d+)(?=\s*(?:,|·|$))/); return m ? +m[1] : null; };   // vikunúmerið N úr heiti dags, líka þegar „, dagur M“ vantar
const dayNo = (d, i) => vdOf(d)?.[1] ?? i + 1;
// Merki viku sem er bara „Vika N“ er vikunúmer, ekki heiti prógramms (18.12.2026): þá gildir heiti plansins og N verður vikunúmerið, svo vikurnar raðist í eitt prógram eins og hjá öðrum.
const lblWk = w => { const m = (w.label || '').match(/^\s*vika\s+(\d+)\b/i); return m ? +m[1] : null; };
const lblName = w => lblWk(w) != null ? null : (w.label || '').split(/ · | – |,/)[0].replace(/\s*\(.*?\)/g, '').trim() || null;
function progWeeks() {
  // Dagar án „· vika N“ (viðhald, niðurtröppun) fá heiti úr merki vikunnar, svo þeir teljist ekki til prógrammsins á undan.
  const P = S.plan, W = P.weeks, nm = W.map(w => !w.days.length ? null : (w.days[0].title.match(/^(.+?) · vika \d+/) || [])[1] || lblName(w));
  for (let i = 1; i < nm.length; i++) nm[i] = nm[i] || nm[i - 1];
  for (let i = nm.length - 2; i >= 0; i--) nm[i] = nm[i] || nm[i + 1];
  // Mótin í planinu í tímaröð: „comps“ (fleiri en eitt) eða „comp“. Hver vika telur niður að næsta móti sem er fram undan.
  const comps = (P.comps?.length ? P.comps : P.comp ? [P.comp] : []).filter(c => c?.date).sort((a, b) => a.date.localeCompare(b.date)), ok = P.start && comps.length;
  let c = 0, blk = -1;
  return W.map((w, i) => { const first = i === 0 || nm[i] !== nm[i - 1]; if (first) { blk++; c = 0; }
    const v = w.days.map(wkOf).filter(x => x != null), a = Math.min(...v), b = Math.max(...v);   // N í heitinu ræður; talið er aðeins ef það vantar
    const pw = !w.days.length ? '' : v.length ? (a === b ? `${a}` : `${a}–${b}`) : lblWk(w) != null ? `${lblWk(w)}` : `${++c}`;
    const comp = ok ? comps.find(c => weeksLeft(P.start, i, c.date) >= 0) || null : null;
    return { i, w, name: nm[i], first, pw, blk, comp, left: comp ? weeksLeft(P.start, i, comp.date) : ok ? -1 : null }; });
}
// Framsetning: ein lína á hverja viku prógrammsins. Dagarnir raðast eftir „vika N, dagur M“ í heiti þeirra, óháð því hvernig planið er
// geymt (þar getur ein vika náð yfir tvær eða staðið tóm). Tómar línur hverfa. Prógrömm án vikunúmera í heitum halda sinni röð.
function byProgWeek(rows) {
  const out = [], blks = [...new Set(rows.map(r => r.blk))];
  for (const b of blks) { const R = rows.filter(r => r.blk === b), days = R.flatMap(r => r.w.days), at = out.length;
    if (days.length && days.every(vdOf)) { const m = new Map();
      days.forEach(d => { const k = vdOf(d)[0]; m.set(k, [...(m.get(k) || []), d]); });
      [...m.keys()].sort((a, c) => a - c).forEach(k => { const src = R.find(r => r.w.days.some(d => vdOf(d)[0] === k));
        out.push({ ...src, w: { ...src.w, n: k, days: m.get(k).sort((a, c) => vdOf(a)[1] - vdOf(c)[1]) }, pw: `${k}`, first: false }); });
    } else R.filter(r => r.w.days.length).forEach(r => out.push({ ...r, first: false }));
    if (out[at]) out[at].first = true; }
  return out;
}
// Max-dagur í lyftingum: merktur í planinu, heitir MAX-PRÓF eða er með lyftu þar sem þyngdin/settin eru „max“ (t.d. „TÆKNILEGT MAX“, „Vinna upp í max“).
const liftTest = d => !!d.test || /max-próf/i.test(d.title || '') || (d.items || []).some(it => 'smx' in it ? !!it.smx : /(^|\s)max($|\s)/i.test(`${it.w || ''} | ${it.sr || ''}`.replace(/\|/g, ' ')));
// Öll mót iðkandans, úr lyftingaplani og þolprógrammi, í tímaröð.
const compsOf = () => { const P = S.plan || {}, seen = new Set(); return [...(P.comps?.length ? P.comps : P.comp ? [P.comp] : []), ...(condOf()?.comp ? [condOf().comp] : [])].filter(c => c?.date && !seen.has(c.date) && seen.add(c.date)).sort((a, b) => a.date.localeCompare(b.date)); };
// Grönn lína á milli vikna þar sem mót er (ósk Eiðs 17.12.2026). idx = almanaksvika hverrar línu talin frá start; mót eftir síðustu viku fara neðst.
function meetLines(idx, start) {
  const today = iso(new Date()), at = {};
  compsOf().forEach(c => { let k = -1; if (start) { const m = -weeksLeft(c.date, 0, start); idx.forEach((v, i) => { if (v <= m) k = i; }); } else k = idx.length - 1;
    if (c.date < today && (k < 0 || !start)) return; (at[k] ||= []).push(c); });
  return k => (at[k] || []).map(c => `<div class="wkmeet"><span><b>${esc(c.name || 'Mót')}</b> ${dstr(c.date)}</span></div>`).join('');
}
const cdText = (n, comp) => n == null || n < 0 ? '' : n === 0 ? `Mótsvika${comp?.name ? ' · ' + comp.name : ''}` : `${n} ${n === 1 ? 'vika' : 'vikur'} í ${comp?.name || 'mót'}`;
// Lyftingar: yfirlit yfir allar vikur. Iðkandinn velur dag, skoðar æfinguna og bætir henni við daginn í dag.
function viewLiftWeeks() {
  const done = doneIds(), next = nextDay()?.id, dr = S.draft, days = allDays();
  const touched = dr && (dr.added || dr.edited || dr.note || dr.media?.length);   // eldri sjálfvirk drög sem ekkert var gert við teljast ekki
  const live = touched && (dr.key === 'frjals' || days.some(x => x.id === dr.key)) ? dr : null;
  const all = progWeeks(), ni = nextIndex(), last = {}; let k = 0;
  all.forEach(x => { k += x.w.days.length; last[x.blk] = k - 1; });
  const PW = byProgWeek(all.filter(x => last[x.blk] >= ni)), hasCd = false, meet = meetLines(PW.map(x => x.i), S.plan.start);   // klárað prógram hverfur héðan, æfingarnar eru áfram í dagbókinni
  return head('Lyftingar', esc(S.plan.title)) + `
    ${bwCard()}
    ${!live && days.length ? '' : `<div class="card"><div class="row between"><h2>Í dag</h2><span class="row" style="gap:10px"><span class="sub">${dstr(iso(new Date()), true)}</span>${live ? '<button class="xbtn" data-act="liftdrop" aria-label="Taka æfinguna af deginum" title="Taka æfinguna af deginum">×</button>' : ''}</span></div>
      ${live ? `<p style="margin:8px 0 0"><b>${esc(live.title)}</b></p>
        <div class="sub">${live.entries.length} ${live.entries.length === 1 ? 'æfing' : 'æfingar'} · ekki búið að ljúka</div>
        <button class="btn primary block" style="margin-top:10px" data-act="liftgo">Halda áfram með æfinguna</button>`
      : `<div class="sub" style="margin-top:6px">Engin æfing valin. Veldu dag hér fyrir neðan.</div>`}</div>`}
    ${!days.length || (live && live.key === next) ? '' : (() => { const nd = days.find(x => x.id === next), nr = nd ? dayNo(nd, nd.week.days.findIndex(x => x.id === nd.id)) : 0, npw = nd ? vdOf(nd)?.[0] ?? PW.find(x => x.w.n === nd.week.n)?.pw : 0;
      return `<div class="card"><div class="row between"><h2>Næsta æfing</h2><span class="sub">${days.filter(x => done.has(x.id)).length}/${days.length} búnar</span></div>
      ${nd ? `<p style="margin:8px 0 0"><b>${esc(nd.title)}</b></p>
        <div class="sub">${hasVD(nd.title) ? '' : `Vika ${npw} · dagur ${nr} · `}${nd.items.length} ${nd.items.length === 1 ? 'æfing' : 'æfingar'}: ${nd.items.map(it => nm(it) + (hasUpp(it) ? ` <span class="camtag" role="img" aria-label="Taka upp">${CAM}</span>` : '')).join(' · ')}</div>
        <button class="btn primary block" style="margin-top:10px" data-act="liftadd" data-id="${esc(nd.id)}">Opna æfinguna</button><button class="btn block missbtn" data-act="missgo" data-k="l">Ég komst ekki á æfingu</button>`
      : '<div class="sub" style="margin-top:6px">Prógrammið er búið. Vel gert.</div>'}</div>`; })()}
    <h2 class="h">${esc((wkAll(PW.some(x => x.w.days.some(d => d.id === next))) ? PW[0] : PW.find(x => x.w.days.some(d => d.id === next)))?.name || S.plan.title)}</h2>
    <div class="weeks">${wkAll(PW.some(x => x.w.days.some(d => d.id === next))) ? meet(-1) : ''}${PW.map(({ w, name, first, pw, left, comp }, wi, A, all = wkAll(PW.some(x => x.w.days.some(d => d.id === next)))) => { const open = w.days.some(x => x.id === ui.liftDay), cd = cdText(left, comp);
      if (!all && !open && !w.days.some(x => x.id === next)) return '';
      return `${first && wi && all ? `<h2 class="h newprog">${esc(name || 'Næsta prógram')}</h2>` : ''}
      <div class="${hasCd ? 'wkline' : ''}">${hasCd ? `<i class="wkcd" title="${esc(cd)}" aria-label="${esc(cd)}">${left >= 0 ? left : ''}</i>` : ''}<div class="wk ${w.days.some(x => x.id === next) ? 'now' : ''} ${open ? 'open' : ''}"><div class="wkrow"><b class="pw">${pw ? 'V' + pw : ''}</b>
      <span class="wkdays">${w.days.map((x, i) => `<button class="dayb ${done.has(x.id) ? 'done' : x.id === next ? 'next' : ''} ${x.id === ui.liftDay ? 'sel' : ''} ${liftTest(x) ? 'test' : ''}" data-act="liftday" data-id="${esc(x.id)}" aria-expanded="${x.id === ui.liftDay}" aria-label="Vika ${vdOf(x)?.[0] ?? pw}, dagur ${dayNo(x, i)}${liftTest(x) ? ', max' : ''}${dayUpp(x) ? ', taka upp' : ''}${done.has(x.id) ? ', búin' : x.id === next ? ', næsta æfing' : ''}">${dayNo(x, i)}${dayUpp(x) ? `<span class="daycam">${CAM}</span>` : ''}</button>`).join('')}</span></div>
      ${open ? liftPanel(ui.liftDay) : ''}</div></div>${all ? meet(wi) : ''}`; }).join('')}${wkBtn(PW.some(x => x.w.days.some(d => d.id === next)), PW.length)}</div>
    <details class="help wkhelp"><summary>Hvað þýða merkin?</summary><div class="wklegend sub"><span><i class="dayb sel"></i>Valin</span><span><i class="dayb next"></i>Næsta æfing</span><span><i class="dayb done"></i>Búin</span><span><i class="dayb"></i>Eftir</span>${PW.some(x => x.w.days.some(liftTest)) ? '<span><i class="dayb test"></i>Max</span>' : ''}${PW.some(x => x.w.days.some(dayUpp)) ? `<span><span class="daycam">${CAM}</span>Taka upp</span>` : ''}${hasCd ? `<span><i class="wkcd">9</i>Vikur í ${esc((c => c.length === 1 ? c[0] : 'næsta mót')([...new Set(PW.map(x => x.comp?.name).filter(Boolean))]) || 'mót')}</span>` : ''}</div></details>
    <button class="btn block ghost" style="margin-top:14px" data-act="liftfree">Frjáls æfing (utan prógramms)</button>`;
}
// Vikutöflur (23.12.2026): aðeins vikan með næstu æfingu (og opin vika) sést; hinar eru á bak við „Sýna allar vikur“. Sé engin næsta æfing sjást allar.
const wkAll = has => ui.allWk || !has;
const wkBtn = (has, n) => has && n > 1 ? `<button class="linkbtn" data-act="allwk" style="display:block;margin-top:4px">${ui.allWk ? 'Fela aðrar vikur' : `Sýna allar vikur · ${n}`}</button>` : '';
const hasVD = t => /vika\s*\d+\s*[,·]?\s*dagur\s*\d+/i.test(t || '');   // heiti sem segir þegar viku og dag: undirlínan endurtekur það ekki
function liftPanel(id) {             // felligluggi undir vikunni: æfingin sem var valin
  const day = allDays().find(x => x.id === id), w = day.week, nr = w.days.findIndex(x => x.id === id) + 1;
  const was = [...S.sessions].sort((a, b) => b.date.localeCompare(a.date)).find(x => x.dayId === id && !x.skipped);
  const other = S.draft && S.draft.key !== id && (S.draft.added || S.draft.edited || S.draft.note || S.draft.media?.length);
  return `<div class="wkpanel" id="liftpanel">
      <div class="row between"><h3>${esc(day.title)}</h3><button class="linkbtn" data-act="liftday" data-id="${esc(id)}" aria-label="Loka æfingunni" style="padding:0">Loka</button></div>
      ${hasVD(day.title) ? '' : `<div class="sub">Vika ${vdOf(day)?.[0] ?? progWeeks().find(x => x.w.n === w.n)?.pw ?? esc(w.n)} · dagur ${dayNo(day, nr - 1)}</div>`}
      ${w.note ? `<div class="note">${esc(w.note)}</div>` : ''}
      ${bwDay(day.id) && !segSes(day.id).length ? '<div class="note">Skráðu líkamsþyngdina þína með þessari æfingu. Aðeins einu sinni í hverju prógrammi.</div>' : ''}
      ${maxLocked(day) ? (progStartOf(day).id === day.id ? '<div class="note"><b>Max-æfing.</b> Þyngsta settið sem þú skráir í hverri max-lyftu verður maxið þitt. Þyngdirnar í prógramminu reiknast út frá því.</div>'
        : `<div class="note"><b>Þyngdirnar vantar.</b> Þær koma inn þegar þú hefur tekið max-æfinguna í byrjun prógrammsins og skráð maxið þitt.</div>`) : ''}
      ${was && was.date === iso(new Date()) ? '<div class="note">Þú skráðir þessa æfingu í dag. Ef þú opnar hana aftur breytir þú sömu færslu.</div>' : was ? `<div class="note">Þú kláraðir þessa æfingu ${dstr(was.date, true).replace(/\.$/, '')}.</div>` : ''}
      <table class="plan" style="margin-top:8px">${was ? planRows(day.items, true, doneCell(was)) + doneExtra(was, day.items) : planRows(day.items, true)}</table>
      ${other ? `<div class="note orig">Þú ert með aðra æfingu í gangi í dag (${esc(S.draft.title)}). Ef þú skráir þessa kemur hún í staðinn.</div>` : ''}
      <button class="btn primary block" style="margin-top:12px" data-act="liftadd" data-id="${esc(id)}">Skrá æfinguna</button>
    </div>`;
}
function viewToday() {
  const P = pauseOf(S.plan);
  if (P?.opid && !ui.pauseSkip) return head('Lyftingar', esc(S.plan.title)) + `
    <div class="card"><h2>${hleTxt(P)}</h2>
      <p style="margin:8px 0 0">Þjálfarinn setti lyftingaplanið þitt í hlé. Þú opnar það sjálfur þegar þú ert tilbúinn að byrja aftur.</p>
      <div class="sub" style="margin-top:10px">Planið heldur áfram þar sem frá var horfið. Önnur prógröm eru óbreytt.</div>
      <button class="btn block primary" style="margin-top:12px" data-act="hleopna">Opna lyftingarnar aftur</button></div>`;
  if (P && !ui.pauseSkip) return head('Lyftingar', esc(S.plan.title)) + `
    <div class="card"><h2>Lyftingar í hléi</h2>
      <p style="margin:8px 0 0">Þjálfarinn setti lyftingaplanið þitt í hlé til og með <b>${longDate(P.until)}</b>.</p>
      ${P.note ? `<div class="note">${esc(P.note)}</div>` : ''}
      <div class="sub" style="margin-top:10px">Planið heldur áfram þar sem frá var horfið þegar hléinu lýkur. Glímuprógrammið þitt er undir „Glíma“.</div>
      <button class="btn block ghost" style="margin-top:12px" data-act="pauseskip">Skrá lyftingaæfingu samt</button></div>`;
  if (ui.lift !== 'skra') return viewLiftWeeks();
  return viewSkra(head('Lyftingar', `${esc(S.plan.title)}`), 'Allar vikur');
}
function viewSkra(hd, til) {         // skráning æfingar: sama sýn í Lyftingum og í Safni
  const d = currentDraft();
  const day = dayAny(d.dayId);
  const chips = `<button class="linkbtn" data-act="liftback" style="padding:0 0 10px">‹ ${til}</button>`;
  const total = d.entries.length;
  if (!d.dateSet && !d.edited && !d.note && !d.media?.length && d.date < iso(new Date())) d.date = iso(new Date());   // ósnert drög frá fyrri degi: æfingin er í dag
  const checked = d.entries.filter(e => e.sets.length && e.sets.every(s => s.done)).length;
  return hd + `
    ${chips}
    <div class="card">
      <div class="row between"><h2>${esc(d.title)}</h2><span class="sub" id="prog">${checked}/${total} æfingar</span></div>
      ${day?.week.note ? `<div class="note">${esc(day.week.note)}</div>` : ''}
      <label class="row" style="margin-top:10px;gap:10px"><span class="sub">Dagsetning</span>
        ${dateField('data-date', d.date)}</label>
      ${bwDay(day?.id) || maxDayOf(day?.id) ? `<label class="row bwrow"><span class="sub">Líkamsþyngd${maxDayOf(day?.id) ? ' · þarf á max-degi' : ''}</span>
        <span class="field"><input inputmode="decimal" data-bw value="${fmt(d.bw)}" placeholder="${(w => w != null ? 'síðast ' + fmt(w) : 'í dag')(lastBw())}" aria-label="Líkamsþyngd í dag, kíló"><span>kg</span></span></label>` : ''}
      ${taekiBox(d, day)}
      ${(() => { const o = day && origDay(day.id); if (!o || itemsKey(o) === itemsKey(day)) return '';
        return `<details class="note orig"><summary><b>Þessari æfingu var breytt í prógramminu${S.plan.edited ? ' ' + dstr(S.plan.edited).replace(/\.$/, '') : ''}.</b> <span class="linkbtn" style="padding:0">Sjá upprunalegu</span></summary>
          <table class="plan">${planRows(o.items)}</table></details>`; })()}
      ${(() => { const gone = day ? day.items.filter(it => !d.entries.some(e => e.name === it.name)) : []; if (!gone.length) return '';
        return `<div class="note orig"><b>Sleppt úr prógramminu:</b> ${gone.map(it => `${esc(it.name)} (${esc(targetText(it))})`).join(', ')}<br><button class="linkbtn" data-act="exrestore">Setja aftur inn</button></div>`; })()}
      ${d.entries.length ? '<details class="help"><summary>Hvernig skrái ég?</summary>Allar æfingar eru merktar búnar. Taktu hakið af þeirri sem þú kláraðir ekki. Ýttu á æfingu til að breyta henni eða skrifa athugasemd. Lyftur merktar ' + CAM + ' áttu að taka upp: ýttu á myndavélina við lyftuna. Dragðu stafinn til að færa hana. Ýttu á + milli æfinga til að gera superset.</details>' : ''}
      ${d.entries.map((e, i) => exBlock(e, i)).join('') || '<div class="sub" style="margin-top:8px">Bættu við æfingunum sem þú tókst, eða sendu bara mynd.</div>'}
      <div class="ex">
        <div class="row"><input class="text grow" id="newex" placeholder="Bæta við æfingu, t.d. Dýfur" aria-label="Nafn æfingar">
        <button class="btn small" data-act="addex">Bæta við</button></div>
      </div>
      ${ST.cloud && !day ? `<label class="btn block" style="margin-top:10px" aria-busy="${!!ui.scanning}">${ui.scanning ? 'Les myndina…' : 'Lesa æfingu af mynd'}
        <input type="file" accept="image/*" data-scan hidden ${ui.scanning ? 'disabled' : ''}></label>
      <div class="sub" style="margin-top:6px">${ui.scanNote ? esc(ui.scanNote) : 'Taktu mynd af blaðinu eða töflunni. Farðu svo yfir tölurnar áður en þú lýkur æfingunni.'}</div>` : ''}
    </div>
    ${(d.media || []).some(m => !m.ex) ? `<div class="card">
      <h2>Mynd eða myndband</h2>
      ${mediaGrid((d.media || []).filter(m => !m.ex), true)}
    </div>` : ''}
    <div class="card">
      <label class="sub" for="note">Athugasemd til þjálfara</label>
      <textarea id="note" data-note placeholder="Hvernig gekk? Eitthvað sem þjálfarinn á að vita?">${esc(d.note)}</textarea>
    </div>
    <button class="btn primary block" data-act="finish">Ljúka æfingu</button>`;
}
// Myndbandsgreining þjálfara (16.12.2026): athugasemd við hvert myndband og hlekkur á greiningarmyndband sem þjálfarinn geymir á Drive.
// Geymt með endurgjöfinni (s.gr = { auðkenni myndbands: { text, link } }), ekki í æfingunni sjálfri, svo iðkandinn getur ekki breytt því.
const grFile = v => (String(v || '').match(/\/file\/d\/([\w-]+)/) || String(v || '').match(/[?&]id=([\w-]+)/) || [])[1] || '';
const GR_STD = 'Myndbandsgreining er komin.', GR_NT = GR_STD + ' Hún fylgdi tilkynningu frá þjálfara.', grHas = x => !!x.gr && (x.media || []).some(m => grOn(x.gr[m.id]));
// 29.12.2026: fleiri en ein greining á hvert lyftumyndband. gr[mid] = { text, link, dags, eldri: [{ link, dags }] }; gr._farid = { mid: [auðkenni] }.
// link er alltaf nýjasta greiningin, svo eldri útgáfa appsins les hana óbreytta. eldri er nýjast fyrst. _farid eru greiningar sem þjálfari fjarlægði sjálfur
// (þjónninn setur annars aftur inn greiningu sem vantar í vistun, svo gömul útgáfa eða úrelt staða í öðru tæki geti ekki hent henni).
function grK(l) { return grFile(l) || String(l || ''); }
function grL(g) { return !g || typeof g !== 'object' ? [] : [...(g.link ? [{ link: g.link, dags: g.dags || '' }] : []), ...(Array.isArray(g.eldri) ? g.eldri.filter(e => e && typeof e.link === 'string' && e.link) : [])].filter((e, i, A) => A.findIndex(q => grK(q.link) === grK(e.link)) === i); }
function grOn(g) { return !!g && !!(g.text || grL(g).length); }
function grMs(x) { return (x.media || []).filter(m => grOn(x.gr?.[m.id])); }
function grLbl(e, i, L) { const n = L.length, ok = e.dags && (!i || !L[0].dags || e.dags < L[0].dags);   // eldri greining: dagsetning aðeins ef hún er þekkt, þ.e. eldri en sú nýjasta
  return (n < 2 ? 'Greining' : i ? 'Eldri greining' : 'Nýjasta greining') + (ok ? ' · ' + dstr(e.dags).replace(/\.$/, '') : ''); }
function grAdd(x, mid, link) {        // ný greining bætist við sem sú nýjasta; sami hlekkur fer aldrei tvisvar á sama myndband
  const g = x.gr?.[mid] || {}, L = grL(g), k = grK(link); if (L.some(e => grK(e.link) === k)) return false;
  const eldri = L.map(e => ({ ...e })), far = { ...(x.gr?._farid || {}) }, f = (far[mid] || []).filter(q => q !== k);
  if (f.length) far[mid] = f; else delete far[mid];
  x.gr = { ...(x.gr || {}), [mid]: { ...(g.text ? { text: g.text } : {}), link, dags: iso(new Date()), ...(eldri.length ? { eldri } : {}) } };
  if (Object.keys(far).length) x.gr._farid = far; else delete x.gr._farid;
  return true;
}
function grDel(x, mid, k) {           // þjálfari fjarlægir staka greiningu; sú næsta verður þá nýjust
  const g = x.gr?.[mid], L = grL(g), R = L.filter(e => grK(e.link) !== k); if (!g || R.length === L.length) return false;
  const ny = { ...(g.text ? { text: g.text } : {}), ...(R[0] ? { link: R[0].link, ...(R[0].dags ? { dags: R[0].dags } : {}) } : {}), ...(R.length > 1 ? { eldri: R.slice(1) } : {}) };
  x.gr = { ...x.gr, _farid: { ...(x.gr._farid || {}), [mid]: [...new Set([...(x.gr._farid?.[mid] || []), k])].slice(-40) } };
  if (Object.keys(ny).length) x.gr[mid] = ny; else delete x.gr[mid];
  return true;
}
const grNy = x => grMs(x).map(m => grFile(grL(x.gr[m.id])[0]?.link)).filter(Boolean);   // nýjasta greining hverrar lyftu
const grFrame = (id, t) => `<iframe class="grvid" src="https://drive.google.com/file/d/${esc(id)}/preview" title="Greining: ${esc(t)}" allow="autoplay; fullscreen" allowfullscreen loading="lazy"></iframe>`;
// Áhorf (17.12.2026): appið spilar afrit af greiningunni úr lokuðu geymslunni og skráir hve stór hluti spilaðist. Sé afritið ekki komið er spilari Drive sýndur og ekkert skráð.
const GVU = new Map(), GVE = new Map(), GVW = new Map();   // slóðir; áhorf í gangi: { v: spilun, b: 50 bútar sem hafa spilast, sent: síðasta %, t: síðasti tími }
function gvSend(id) { const w = GVW.get(id); if (!w) return; const p = w.b.size * 2; if (p > w.sent) { w.sent = p; track('ahorf', id, { v: w.v, p }); if (p >= HORFT) gvAuto(id); } }
// Sjálfvirkt „horft“ (ósk Eiðs 17.12.2026): þegar iðkandi hefur horft á HORFT % af myndbandi merkist það af sjálfu sér. Iðkandinn getur áfram merkt sjálfur.
const HORFT = 80, AH_K = 'gfk-ahorf-nad', GS_K = 'gfk-glimusek', lsGet = k => { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch { return {}; } };
let LEN = {}; import('./lengdir.js').then(m => { LEN = m.LEN; }).catch(() => {});   // lengd glímumyndbanda í sekúndum, eftir stöfum 2–8 í Drive-auðkenninu
const gmLen = id => LEN[id.slice(1, 8)] || 0;
function gvAuto(id) {                  // greining: endurgjöfin telst lesin þegar horft hefur verið á nýjustu greiningu hverrar lyftu. Skjárinn er ekki teiknaður upp á nýtt, svo spilunin truflist ekki.
  if (acting() || S.mode === 'coach') return; const nad = lsGet(AH_K); nad[id] = 1; localStorage.setItem(AH_K, JSON.stringify(nad));
  const x = fbNew().find(q => grHas(q) && grNy(q).includes(id)); if (!x || !grNy(x).every(d => nad[d])) return;   // eldri greiningar halda endurgjöfinni ekki ólesinni
  fbMark(x); persist(); document.querySelectorAll('[data-act=fbread]').forEach(b => { if (b.dataset.id === x.id) b.textContent = '✓ Horft · Áfram'; }); toast('Merkt sem horft');
}
function fbMark(x) {
  localStorage.setItem(FB_KEY, JSON.stringify([...fbRead(), fbKey(x)].slice(-200))); x.coach.read = new Date().toISOString();
  if (ST.cloud && sky.readFeedback) sky.readFeedback(x.id).catch(() => toast('Náði ekki að vista. Reyndu aftur.'));
}
function gmAuto(id) {                  // glíma: hakið „Horft“ sett í öllum prógrömmum iðkandans þar sem myndbandið er
  const own = cur().bjjOwn, vo = $('[data-old]'), sh = (vo && glOldB(vo)) || (own && (own.only || ui.bjj !== 'hopur') ? own : S.bjj); let n = 0;
  for (const B of [own, own?.only || hopSkoda() ? null : S.bjj, ...glOlds()]) { if (!B?.sessions || B.kind === 'steps') continue;
    const set = ticks(B), L = [...new Set(B.sessions.flatMap(x => x.watch || []).filter(v => grFile(v.url) === id).map(vCode))].filter(c => !set.has(c)); if (!L.length) continue;
    L.forEach(c => set.add(c)); saveTicks(B, set); n++; if (B === sh && $('#bjjn')) L.forEach(c => bjjPaint(B, set, c, true)); }
  if (n) toast('Myndbandið er merkt horft');
}
function gvBind(el, id) {
  const ny = () => ({ v: Date.now().toString(36), b: new Set(), sent: 0, t: null });
  el.addEventListener('timeupdate', () => { if (!GVW.has(id)) GVW.set(id, ny()); const w = GVW.get(id), t = el.currentTime, d = el.duration; if (!d || el.seeking) return;
    if (w.t != null && t > w.t && t - w.t < 1.5 * (el.playbackRate || 1)) for (let i = Math.floor(w.t / d * 50); i <= Math.min(49, Math.floor(t / d * 50)); i++) w.b.add(i);
    w.t = t; });
  el.addEventListener('seeking', () => { const w = GVW.get(id); if (w) w.t = null; });
  el.addEventListener('pause', () => gvSend(id));
  el.addEventListener('ended', () => { gvSend(id); GVW.delete(id); });   // næsta spilun telst ný
}
let grBusy = false;
async function grCopy() {              // sækir afrit sem vantar, mest fimm umferðir; spilari Drive er sýndur á meðan
  if (grBusy || !sky.grFetch) return; grBusy = true;
  try { for (let i = 0; i < 5; i++) { const r = await sky.grFetch(); if (!r?.komin) break; } } catch (e) { console.error(e); }
  setTimeout(() => { grBusy = false; }, 6e4);
}
async function hydrateGr() {
  for (const el of document.querySelectorAll('[data-gv]:not([data-ready])')) {
    el.dataset.ready = '1'; const id = el.dataset.gv, key = el.dataset.own + '/gr-' + id;
    if (GVE.has(key) && GVU.get(key)?.til > Date.now() && !GVE.get(key).isConnected) { el.replaceWith(GVE.get(key)); continue; }   // sami spilari færður til, svo myndbandið stoppi ekki þótt skjárinn teiknist aftur
    try {
      if (!GVU.has(key) || GVU.get(key).til < Date.now()) GVU.set(key, { u: await sky.grUrl(key), til: Date.now() + 3 * 36e5 });
      const v = document.createElement('video'); v.className = 'grvid'; v.controls = v.playsInline = true; v.preload = 'metadata'; v.title = 'Greining: ' + el.dataset.t;
      gvBind(v, id); v.addEventListener('error', () => { GVU.delete(key); GVE.delete(key); if (v.isConnected) v.outerHTML = grFrame(id, el.dataset.t); }, { once: true });
      v.src = GVU.get(key).u; GVE.set(key, v); el.replaceWith(v);
    } catch (e) { grCopy(); GVU.delete(key);
      if (el.isConnected && +el.dataset.wait > Date.now()) {   // ný tilkynning: afritið er um mínútu að berast, reynt aftur á 20 sek. fresti
        el.innerHTML = '<span>Myndbandið er á leiðinni.<br>Það tekur um mínútu.</span>'; setTimeout(() => { if (el.isConnected) { delete el.dataset.ready; hydrateGr(); } }, 2e4);
      } else if (el.isConnected) el.outerHTML = grFrame(id, el.dataset.t); }
  }
}
// Glímumyndbönd (17.12.2026): þau eru læst á Google-netfang hvers iðkanda og opnast því á Drive. Appið skráir opnun og tímann þar til iðkandinn kemur aftur í appið; það sér ekki spilunina sjálfa.
const GM_K = 'gfk-glimumynd', GM_MAX = 2 * 36e5, gmA = v => grFile(v.url) ? ` data-gm="${esc(grFile(v.url))}"` : '';
function gmBack() {                    // kominn aftur í appið: tíminn skráður einu sinni. Lengri fjarvera en tveir tímar segir ekkert um áhorf og er sleppt.
  let w; try { w = JSON.parse(localStorage.getItem(GM_K) || 'null'); } catch { w = null; } if (!w || ST.gate || !ST.athletes?.length) return;
  const ms = Date.now() - w.t; if (ms < 3000) return; localStorage.removeItem(GM_K);
  if (w.me !== ST.me || ms > GM_MAX) return; const s = Math.round(ms / 1000), l = gmLen(w.id); track('glimumynd', w.id, { v: w.v, s }); flushEv();
  if (l && !acting()) { const a = lsGet(GS_K), k = w.me + '|' + w.id; a[k] = (a[k] || 0) + Math.min(s, l); localStorage.setItem(GS_K, JSON.stringify(a)); if (a[k] >= l * HORFT / 100) gmAsk(w.id, k); }
}
// Áhorf á Drive (18.12.2026): appið sér aðeins hve lengi iðkandinn var í burtu, ekki hvort myndbandið spilaðist.
// Tíminn einn merkir því ekki „horft“ lengur; iðkandinn er spurður þegar hann kemur til baka.
function gmAsk(id, k) {
  if ($('#gmdlg')) return; let t = ''; for (const B of [cur().bjjOwn, S.bjj, ...glOlds()]) { t = gmVids(B)[id]?.t || ''; if (t) break; }
  const el = document.createElement('dialog'); el.id = 'gmdlg'; el.className = 'rpedlg'; el.setAttribute('aria-labelledby', 'gmdlgh');
  el.innerHTML = `<h3 id="gmdlgh" tabindex="-1" autofocus style="outline:0">Horfðir þú á allt myndbandið?</h3>${t ? `<div class="sub">${esc(t)}</div>` : ''}
    <div class="gmx"><button type="button" class="btn primary block" data-gmans="1">Já, ég horfði</button><button type="button" class="btn block" data-gmans="0">Ekki enn</button></div>`;
  const nei = () => { const a = lsGet(GS_K); delete a[k]; localStorage.setItem(GS_K, JSON.stringify(a)); };   // talið frá byrjun næst
  el.addEventListener('cancel', nei); el.addEventListener('close', () => el.remove());
  el.addEventListener('click', ev => { const b = ev.target.closest('[data-gmans]'); if (!b) return; el.close(); if (b.dataset.gmans === '1') gmAuto(id); else nei(); });
  document.body.appendChild(el); el.showModal();
}
function gmOpen(id) {
  if (!ST.cloud || acting() || S.mode === 'coach') return; gmBack();
  const w = { id, v: Date.now().toString(36), t: Date.now(), me: ST.me }; localStorage.setItem(GM_K, JSON.stringify(w)); track('glimumynd', id, { v: w.v, s: 0 }); flushEv();
  const o = lsGet(GO_K); o[ST.me] = [id, ...(o[ST.me] || []).filter(x => x !== id)].slice(0, 30); localStorage.setItem(GO_K, JSON.stringify(o));
}
// Eigin spilari (18.12.2026): myndbönd sem eru komin í lokuðu geymsluna spilast í appinu og áhorfið er mælt í 50 bútum, eins og á greiningum.
// Bútarnir geymast á tækinu, svo áhorf í fleiri en einni setu leggst saman. Myndbönd sem vantar í geymsluna opnast áfram á Drive.
const GMR = new Set(), GB_K = 'gfk-glimubutar', GP_K = 'gfk-glimustadur', GH_K = 'gfk-glimuhradi', GM_HR = [0.5, 0.75, 1, 1.25, 1.5, 2]; let gmrT = 0;
function loadGmr() { if (!ST.cloud || ST.gate || !sky.gmSlod || Date.now() - gmrT < 6e5) return; gmrT = Date.now(); sky.gmSlod().then(r => { GMR.clear(); (r?.ids || []).forEach(i => GMR.add(i)); }).catch(() => {}); }
async function gmPlay(id, t) {
  if ($('#gmpl')) return; const telja = ST.cloud && !acting() && S.mode !== 'coach', k = ST.me + '|' + id, w = { v: Date.now().toString(36), b: new Set(), sent: -1, t: null }; let v = null;
  let hr = +localStorage.getItem(GH_K) || 1; if (!GM_HR.includes(hr)) hr = 1;
  const el = document.createElement('dialog'); el.id = 'gmpl'; el.className = 'rpedlg gmpl'; el.setAttribute('aria-labelledby', 'gmplh');
  el.innerHTML = `<h3 id="gmplh" tabindex="-1" autofocus style="outline:0">${esc(t)}</h3><div class="gmv"><div class="sub">Sæki myndbandið …</div></div><div class="rpex"><span class="gmsp" role="group" aria-label="Hraði">${GM_HR.map(h => `<button type="button" data-gmsp="${h}" aria-pressed="${h === hr}">${String(h).replace('.', ',')}×</button>`).join('')}</span><button type="button" class="linkbtn" data-gmclose>Loka</button></div>`;
  const send = () => { if (!telja || !v?.duration) return; const all = lsGet(GB_K), set = new Set([...(all[k] || []), ...w.b]), s = Math.round(w.b.size / 50 * v.duration), pos = lsGet(GP_K);
    if (s > w.sent) { w.sent = s; track('glimumynd', id, { v: w.v, s, p: set.size * 2, app: 1 }); flushEv(); }
    if (set.size * 2 >= HORFT) { delete all[k]; gmAuto(id); } else all[k] = [...set]; localStorage.setItem(GB_K, JSON.stringify(all));
    pos[k] = v.ended ? 0 : Math.floor(v.currentTime); localStorage.setItem(GP_K, JSON.stringify(pos)); };
  const drive = () => { GMR.delete(id); const b = el.querySelector('.gmv'); if (b) b.innerHTML = `<div class="sub">Náði ekki að sækja myndbandið í appið.</div><a class="btn block" style="margin-top:10px" href="https://drive.google.com/file/d/${esc(id)}/view" data-gm="${esc(id)}" target="_blank" rel="noopener">Opna á Drive</a>`; };
  el.addEventListener('close', () => { send(); if (v) { v.pause(); v.removeAttribute('src'); v.load(); } el.remove(); });
  el.addEventListener('click', ev => { if (ev.target.closest('[data-gmclose], a[data-gm]')) return el.close();
    const b = ev.target.closest('[data-gmsp]'); if (!b) return; hr = +b.dataset.gmsp; localStorage.setItem(GH_K, hr); if (v) v.playbackRate = hr;   // hraðinn sem var valinn síðast er munaður
    el.querySelectorAll('[data-gmsp]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
  document.body.appendChild(el); el.showModal();
  if (telja) { const o = lsGet(GO_K); o[ST.me] = [id, ...(o[ST.me] || []).filter(x => x !== id)].slice(0, 30); localStorage.setItem(GO_K, JSON.stringify(o)); }
  try {
    const r = await sky.gmSlod(id); if (!el.isConnected) return; if (!r?.url) throw new Error('engin slóð');
    v = document.createElement('video'); v.className = 'gmvid'; v.controls = v.playsInline = v.autoplay = true; v.preload = 'metadata'; v.title = t;
    v.addEventListener('loadedmetadata', () => { const p = lsGet(GP_K)[k] || 0; if (p > 5 && p < v.duration - 10) v.currentTime = p; }, { once: true });
    v.addEventListener('loadedmetadata', () => { v.playbackRate = hr; }); v.addEventListener('play', () => { if (v.playbackRate !== hr) v.playbackRate = hr; });
    v.addEventListener('timeupdate', () => { const c = v.currentTime, d = v.duration; if (!d || v.seeking) return;
      if (w.t != null && c > w.t && c - w.t < 1.5 * (v.playbackRate || 1)) for (let i = Math.floor(w.t / d * 50); i <= Math.min(49, Math.floor(c / d * 50)); i++) w.b.add(i);
      w.t = c; });
    v.addEventListener('seeking', () => { w.t = null; }); v.addEventListener('pause', send); v.addEventListener('ended', send);
    v.addEventListener('error', drive, { once: true }); v.src = r.url; el.querySelector('.gmv').replaceChildren(v);
  } catch (e) { if (el.isConnected) drive(); }
}
const gmLink = ev => { const a = ev.target.closest?.('a[data-gm]'); if (!a) return;
  if (ev.type === 'click' && GMR.has(a.dataset.gm) && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey) { ev.preventDefault(); gmPlay(a.dataset.gm, a.textContent.trim()); return; }
  if (ev.type === 'click' || ev.button === 1) gmOpen(a.dataset.gm); };
document.addEventListener('click', gmLink, true); document.addEventListener('auxclick', gmLink, true);
document.addEventListener('pointerdown', ev => { if (!ev.target.closest?.('a[data-gm]')) gmBack(); }, true);
document.addEventListener('visibilitychange', () => { if (!document.hidden) gmBack(); }); window.addEventListener('focus', gmBack); window.addEventListener('pageshow', gmBack);
function gmVids(B, out = {}) {         // öll myndbönd glímuprógramms: drive-auðkenni -> heiti
  if (B && typeof B === 'object') { const id = typeof B.url === 'string' && B.title ? grFile(B.url) : ''; if (id) out[id] ||= { t: B.title, c: vCode(B) }; for (const v of Object.values(B)) if (v && typeof v === 'object') gmVids(v, out); }
  return out;
}
const GMS = {}, loadGms = id => { if (GMS[id] !== undefined || !ST.cloud || !sky.gmViews) return; GMS[id] = null; sky.gmViews(id).then(x => { GMS[id] = x; if (ui.athlete === id || $(`[data-gms="${id}"]`)) render(); }).catch(() => { delete GMS[id]; }); };
const gmTime = s => s < 60 ? 'innan við mínútu' : s < 3600 ? Math.round(s / 60) + ' mín.' : fmt(s / 3600) + ' klst.';
function gmCard(a) {                   // þjálfari: hvaða glímumyndbönd iðkandinn hefur opnað og hakað við
  const own = a.bjjOwn, P = [own, own?.only ? null : S.bjj, ...glOlds()].filter(Boolean), V = Object.assign({}, ...P.map(B => gmVids(B))), n = Object.keys(V).length; if (!n || !ST.cloud) return '';
  const hak = new Set(P.flatMap(B => [...ticks(B, a)])), by = {};
  for (const e of GMS[a.id] || []) { const x = by[e.stadur] ||= { v: {}, last: e.timi }; x.v[e.gogn?.v] = Math.max(x.v[e.gogn?.v] || 0, e.gogn?.s || 0); if (e.timi > x.last) x.last = e.timi; }
  const rows = Object.entries(by).filter(([id]) => V[id]).sort((x, y) => y[1].last.localeCompare(x[1].last)), only = Object.entries(V).filter(([id, v]) => hak.has(v.c) && !by[id]), all = ui.gmAll ? rows : rows.slice(0, 5);
  return `<div class="card" data-gms="${esc(a.id)}"><div class="row between"><h2>Glímumyndbönd</h2><span class="sub">${rows.length}/${n} opnuð</span></div>
    ${GMS[a.id] ? (rows.length ? `<div class="sub">Tíminn sem spilaðist í appinu. Við myndbönd sem opnuðust á Drive er það tíminn þar til iðkandinn kom aftur í appið.</div><ul class="list gmlist">${all.map(([id, x]) => { const t = Object.values(x.v), s = t.reduce((p, q) => p + q, 0);
      return `<li class="row between"><span class="grow">${esc(V[id].t)}<br><span class="sub">opnað${t.length > 1 ? ` ${t.length} sinnum` : ''} · ${s ? gmTime(s) + (t.length > 1 ? ' samtals' : '') : 'tími óþekktur'}${gmLen(id) ? ` · myndbandið er ${gmTime(gmLen(id))}` : ''} · ${dstr(x.last.slice(0, 10))}</span></span>${hak.has(V[id].c) ? '<span class="tag">✓ Horft</span>' : ''}</li>`; }).join('')}</ul>
      ${rows.length > 5 ? `<button class="linkbtn" data-act="sh" data-v="gmAll">${ui.gmAll ? 'Sýna færri' : 'Sýna fleiri'}</button>` : ''}` : '<div class="sub">Ekkert myndband opnað úr appinu síðan skráning hófst 17. desember.</div>') : '<div class="sub">Sæki …</div>'}
    ${GMS[a.id] && only.length ? `<div class="sub" style="margin-top:8px">${only.length === 1 ? 'Eitt myndband er hakað' : only.length + ' myndbönd eru hökuð'} án skráðrar opnunar. Hök frá því fyrir 17. desember teljast með.</div>` : ''}</div>`;
}
// Þjálfari: áhorf á greiningar. Hver spilun telst einu sinni, með hæsta hlutfallinu sem náðist.
let GVS, GAS;   // GAS: staða afrita greiningarmyndbanda (þjálfari), svo hægt sé að vara við hlekk sem er ekki opinn eða skrá yfir 50 MB
const loadGas = () => { if (GAS !== undefined || !ST.cloud || !sky.grStatus) return; GAS = null; sky.grStatus().then(x => { GAS = x || []; document.querySelectorAll('[data-gvn]').forEach(el => { el.innerHTML = ntGvRows(el.dataset.gvn); }); }).catch(() => { GAS = false; }); };   // fallið ekki til: engin staða sýnd
const loadGvs = () => { if (GVS !== undefined || !ST.cloud || !sky.grViews) return; GVS = null; sky.grViews().then(x => { GVS = x; document.querySelectorAll('[data-gvs]').forEach(el => { el.innerHTML = gvRows(el.dataset.gvs); }); document.querySelectorAll('[data-gvn]').forEach(el => { el.innerHTML = ntGvRows(el.dataset.gvn); }); }).catch(() => { GVS = undefined; }); };
function gvRows(k) {
  const [aid, sid] = k.split('|'), x = ST.athletes.find(a => a.id === aid)?.sessions.find(s => s.id === sid); if (!x?.gr) return ''; if (!GVS) return '<div class="sub">Sæki áhorf …</div>';
  return `<table class="plan">${grMs(x).flatMap(m => { const L = grL(x.gr[m.id]); return L.map((e, i) => { const id = grFile(e.link), by = {}; let last = '';
    GVS.filter(q => q.idkandi_id === aid && q.stadur === id).forEach(q => { by[q.gogn.v] = Math.max(by[q.gogn.v] || 0, q.gogn.p); if (q.timi > last) last = q.timi; });
    const n = Object.keys(by).length, top = Math.max(0, ...Object.values(by));
    return `<tr><td>${esc(m.ex || 'Myndband')}${L.length > 1 ? `<br><span class="sub">${esc(grLbl(e, i, L))}</span>` : ''}</td><td>${n ? `horft á ${top}%${n > 1 ? ` · ${n} sinnum` : ''} · ${dstr(last.slice(0, 10))}` : x.coach?.read && x.coach.read < '2026-12-17T00:30' ? 'ekki mælt (merkt búið fyrir 17. des.)' : 'ekkert áhorf skráð'}</td></tr>`; }); }).join('')}</table>`;
}
function grSpil(e, t, own) { const id = grFile(e.link); return (id ? (ST.cloud ? `<div class="grvid" data-gv="${esc(id)}" data-own="${esc(own)}" data-t="${esc(t)}"></div>` : grFrame(id, t)) : '') + (e.text ? `<div class="sub" style="margin-top:6px;white-space:pre-line">${esc(e.text)}</div>` : '') + (grLink(e.link) ? `<a class="linkbtn" href="${esc(e.link)}" target="_blank" rel="noopener" style="display:inline-block">Opna í Drive ›</a>` : ''); }
function grEldri(L, k, t, own) {       // eldri greiningar: lokaðir fellihlutar, spilarinn verður til þegar opnað er. Lykillinn er einkvæmur fyrir hverja greiningu.
  return L.slice(1).map((e, j) => { const k2 = k + '/' + grK(e.link), op = !!(ui.grFold ||= {})[k2];
    return `<details class="grpart grold" data-gr="${esc(k2)}" ${op ? 'open' : ''}><summary><span class="sub"><b>${esc(grLbl(e, j + 1, L))}</b></span></summary>${op ? grSpil(e, t, own) : ''}</details>`; }).join('');
}
function grVideos(x, fold) {           // greiningarmyndbönd æfingar, spiluð beint í appinu. fold: hver lyfta er fellihluti, sú fyrsta opin. Nýjasta greiningin er efst, eldri þar fyrir neðan.
  const own = ST.athletes.find(a => a.sessions.includes(x))?.id || ST.me;
  return grMs(x).map((m, i) => { const g = x.gr[m.id], L = grL(g), t = m.ex || 'myndband', k = x.id + '/' + m.id, op = !fold || ((ui.grFold ||= {})[k] ??= i === 0);
    return `${fold ? `<details class="grpart" data-gr="${esc(k)}" ${op ? 'open' : ''}><summary><b>${esc(m.ex || 'Myndband')}</b></summary>` : `<h4 style="margin:14px 0 6px">${esc(m.ex || 'Myndband')}</h4>`}${!op ? '' : `${L.length > 1 ? `<div class="sub" style="margin-bottom:6px"><b>${esc(grLbl(L[0], 0, L))}</b></div>` : ''}${L[0] ? grSpil({ link: L[0].link, text: g.text }, t, own) : g.text ? `<div class="sub" style="margin-top:6px;white-space:pre-line">${esc(g.text)}</div>` : ''}${grEldri(L, k, t, own)}`}${fold ? '</details>' : ''}`; }).join('');
}
const grLink = v => /^https:\/\/(drive|docs)\.google\.com\/\S+$/.test(v || '') ? v : '';
function grBlock(m, gr) {
  const g = gr?.map?.[m.id] || {}, L = grL(g);
  if (gr?.edit) return `<textarea class="mtext" data-grt="${esc(m.id)}" rows="2" placeholder="Stutt athugasemd (má sleppa)" aria-label="Greining${m.ex ? ' á ' + esc(m.ex) : ''}">${esc(g.text || '')}</textarea>
    <input class="text" data-grl="${esc(m.id)}" inputmode="url" autocomplete="off" placeholder="Drive-hlekkur á greiningarmyndband" aria-label="Drive-hlekkur á greiningarmyndband${m.ex ? ', ' + esc(m.ex) : ''}" value="${esc(L[0]?.link || '')}" style="margin-top:6px;font-size:var(--f6)">
    ${L.length ? `<div class="sub" style="margin-top:6px">Nýr hlekkur bætist við sem nýjasta greining. Eldri greiningar haldast.</div>${L.map((e, i) => `<div class="row between" style="gap:8px;margin-top:6px"><span class="sub">${esc(grLbl(e, i, L))}</span><button class="btn small" style="min-height:44px" data-act="grdel" data-aid="${esc(gr.aid || '')}" data-sid="${esc(gr.sid || '')}" data-mid="${esc(m.id)}" data-k="${esc(grK(e.link))}" aria-label="Fjarlægja ${esc(grLbl(e, i, L))}${m.ex ? ', ' + esc(m.ex) : ''}">Fjarlægja</button></div>`).join('')}` : ''}`;
  if (!g.text && !L.length) return '';
  if (L.length > 1 && gr.sid) return `<div class="note coach" style="margin-top:6px"><b>Greining þjálfara</b>${g.text ? '<br>' + esc(g.text) : ''}${L.map((e, i) => { const k = gr.sid + '/' + m.id + '/b/' + grK(e.link), op = !!(ui.grFold ||= {})[k];
    return `<details class="grpart grold" data-gr="${esc(k)}" ${op ? 'open' : ''}><summary><span><b>${esc(grLbl(e, i, L))}</b></span></summary>${op ? grSpil(e, m.ex || 'myndband', ST.me) : ''}</details>`; }).join('')}</div>`;
  return `<div class="note coach" style="margin-top:6px"><b>Greining þjálfara</b>${g.text ? '<br>' + esc(g.text) : ''}${grLink(L[0]?.link) ? `<br><a href="${esc(L[0].link)}" target="_blank" rel="noopener" style="color:inherit;font-weight:700">Horfa á greiningu ›</a>` : ''}</div>`;
}
function mediaGrid(media, removable, sid, delAct = 'delmedia', gr = null) {   // sid: lokin æfing í dagbók, þar má enn breyta textanum
  if (!media?.length) return '';
  return `<div class="media-grid${sid && !removable ? ' rows' : ''}">${media.map(m => `<div class="mitem"><div class="media" data-mid="${esc(m.id)}" data-kind="${m.kind}">
    ${removable ? `<button class="x" data-act="${delAct}" data-id="${esc(m.id)}" aria-label="Fjarlægja ${m.kind === 'video' ? 'myndband' : 'mynd'}">×</button>` : ''}</div>
    ${sid && m.ex ? `<div class="mcap"><b>${esc(m.ex)}</b></div>` : ''}
    ${removable || sid ? `<textarea class="mtext" data-mtext="${esc(m.id)}"${sid ? ` data-sid="${esc(sid)}"` : ''} rows="2" placeholder="Texti með ${m.kind === 'video' ? 'myndbandinu' : 'myndinni'}" aria-label="Texti með ${m.kind === 'video' ? 'myndbandinu' : 'myndinni'}">${esc(m.text || '')}</textarea>`
      : (m.ex || m.text ? `<div class="mcap">${m.ex ? `<b>${esc(m.ex)}</b>` : ''}${m.ex && m.text ? '<br>' : ''}${esc(m.text || '')}</div>` : '')}${gr ? grBlock(m, gr) : ''}</div>`).join('')}</div>`;
}
const urls = new Map();
function mediaGone(id) {             // skrá sem er hvorki í þessu tæki né í geymslunni. Hjá þjálfara þýðir það að hún er ekki komin upp úr tæki iðkandans.
  const owner = ST.athletes.find(a => a.sessions.some(s => s.media?.some(m => m.id === id)));
  if (!(THJ(ST.role) && owner && owner.id !== SELF)) return 'Skrá fannst ekki';
  mMiss.add(id); document.querySelectorAll(`[data-uppst="${id}"]`).forEach(el => { el.innerHTML = MISS_TXT; });
  return 'Ekki komið úr síma iðkanda';
}
async function hydrateMedia() {
  for (const el of document.querySelectorAll('.media[data-mid]:not([data-ready])')) {
    el.dataset.ready = '1';
    const id = el.dataset.mid;
    try {
      if (!urls.has(id)) { let blob = await mediaGet(id); if (!blob && ST.cloud) blob = await sky.fetchMedia(id, ST); if (!blob) throw 0; urls.set(id, URL.createObjectURL(blob)); }
      const node = document.createElement(el.dataset.kind === 'video' ? 'video' : 'img');
      node.src = urls.get(id);
      if (node.tagName === 'VIDEO') { node.controls = true; node.playsInline = true; node.preload = 'metadata'; } else node.alt = 'Mynd úr æfingu';
      el.prepend(node);
    } catch (e) { const r = ST.cloud ? sky.mediaInfo(id) : null, vid = el.dataset.kind === 'video';   // flutt á Drive þjálfara eða eytt eftir 7 daga
      el.insertAdjacentHTML('afterbegin', r?.flutt ? (THJ(ST.role) && /^https:\/\/drive\.google\.com\//.test(r.drive_slod || '') ? `<a class="sub" href="${esc(r.drive_slod)}" target="_blank" rel="noopener">Opna á Drive</a>` : '<span class="sub">Geymt hjá þjálfara</span>')
        : r?.eytt ? `<span class="sub">${vid ? 'Myndbandi' : 'Mynd'} eytt eftir 7 daga</span>` : `<span class="sub">${vid && ST.cloud && ST.athletes.some(a => a.sessions.some(s => s.media?.some(m => m.id === id && m.bitar))) ? 'Á leið á Drive' : mediaGone(id)}</span>`); }
  }
}
const uniform = sets => sets.every(x => x.kg === sets[0].kg && x.reps === sets[0].reps && (x.sek ?? null) === (sets[0].sek ?? null));
function setsHtml(e) {              // samantekt á línu æfingar; það sem vikið var frá er litað rautt
  const d = diffs(e), t = esc(setsText(e));
  if (!d || !(d.n || d.reps || d.kg)) return t;
  if (!uniform(e.sets) || !e.sets.some(x => x.reps != null || x.sek != null || x.kg != null)) return `<span class="chg">${t}</span>`;
  const x = e.sets[0], w = (on, v) => on ? `<span class="chg">${v}</span>` : v;
  return w(d.n, e.sets.length) + '×' + w(d.reps, esc(repV(x, cplx(e.target)?.t))) + (x.kg != null ? ' @ ' + w(d.kg, esc(fmt(x.kg)) + ' kg') : '') + sideTxt(e);
}
const sideTxt = e => timedIt(e.target) && /hvor[na]? hlið/i.test(e.target.sr) ? ' á hlið' : '';
const setsText = e => e.sets.some(x => x.reps != null || x.sek != null || x.kg != null) ? summ(e.sets, cplx(e.target)?.t) + sideTxt(e) : e.target?.sr && e.sets.length === e.target.sets ? e.target.sr : `${e.sets.length} sett, ekkert fyllt út`;   // bil og texti („10–15 sek“, „AMRAP“): sýna það sem prógrammið segir
// Superset: æfingar sem standa saman með sama „ss“. f = fyrsta, m = í miðju, l = síðasta. Stök æfing með ss telst ekki.
const ssRole = (E, i) => { const g = E[i]?.ss; if (!g) return ''; const a = E[i - 1]?.ss === g, b = E[i + 1]?.ss === g; return a && b ? 'm' : a ? 'l' : b ? 'f' : ''; };
const ssTidy = E => { const r = E.map((_, i) => ssRole(E, i)); E.forEach((e, i) => { if (!r[i]) delete e.ss; }); };   // stök æfing er ekki superset
// Tengir æfingu i og i+1 í superset, eða tekur þær í sundur ef þær eru tengdar. Notað í skráningu og í „Breyta prógrammi“.
function ssToggle(E, i) {
  const a = E[i], b = E[i + 1]; if (!a || !b) return false;
  if (a.ss && a.ss === b.ss) { const old = a.ss, g = 'ss' + Date.now(); for (let k = i + 1; E[k]?.ss === old; k++) E[k].ss = g; }
  else { const g = ssRole(E, i) ? a.ss : ssRole(E, i + 1) ? b.ss : 'ss' + Date.now(), ob = ssRole(E, i + 1) ? b.ss : null;
    if (ob && ob !== g) for (let k = i + 1; E[k]?.ss === ob; k++) E[k].ss = g;
    a.ss = g; b.ss = g; }
  ssTidy(E); return true;
}
// Merking æfinga: A, B, C … og A1, A2 … innan supersetts.
function exLabels(E) { let n = -1, k = 0; return E.map((_, i) => { const r = ssRole(E, i), L = c => String.fromCharCode(65 + c % 26); if (!r) return L(++n); if (r === 'f') { n++; k = 0; } return L(n) + (++k); }); }
const ssRows = (E, cell) => { const lab = exLabels(E); return E.map((e, i) => { const r = ssRole(E, i); return `<tr${r ? ` class="ss ss${r}"` : ''}><td><b class="exl">${lab[i]}</b>${esc(e.name)}</td><td>${cell(e)}</td></tr>`; }).join(''); };
const LINK = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>';
// Lyftur dags í plani sem töflulínur; lyftur með sama „ss“ sem standa saman eru superset frá þjálfara.
// Skráð æfing í lyftingaflipanum (ósk Eiðs 21.12.2026): það sem iðkandinn breytti frá prógramminu sést rautt, með prógrammið undir. e.orig er sett við vistun þegar skráningin vék frá.
const doneCell = was => it => { const e = (was.entries || []).find(x => x.name === it.name);
  return !e ? `<span class="chg">Sleppt</span><br><span class="sub">Prógram: ${esc(targetText(it))}</span>` : e.orig ? `<span class="chg">${esc(es(e))}</span><br><span class="sub">Prógram: ${esc(targetText(it))}</span>` : null; };
const doneExtra = (was, items) => (was.entries || []).filter(e => !items.some(it => it.name === e.name)).map(e => `<tr><td><b class="exl">+</b>${esc(e.name)}<br><span class="sub chg">Bætt við</span></td><td><span class="chg">${esc(es(e))}</span></td></tr>`).join('');
const planRows = (items0, hints, cell) => { const items = items0.map(x => afb(x)); return items.map((it, i) => { const r = ssRole(items, i); return `<tr${r ? ` class="ss ss${r}"` : ''}><td><b class="exl">${exLabels(items)[i]}</b>${nm(it)}${hasUpp(it) ? ` <span class="camtag" role="img" aria-label="Taka upp" title="Taka upp">${CAM}</span>` : ''}${hints && hint(it) ? `<br><span class="sub">${esc(hint(it))}</span>` : ''}</td><td>${cell?.(it) ?? esc(targetText(it))}</td></tr>`; }).join(''); };
const lastBw = () => [...S.sessions].sort((a, b) => b.date.localeCompare(a.date)).find(x => x.bw != null)?.bw ?? null;   // síðasta skráða líkamsþyngd
const bwRow = s => (s.bw != null ? `<tr><td>Líkamsþyngd</td><td>${fmt(s.bw)} kg</td></tr>` : '') + (s.taeki in TAEKI ? `<tr><td>Sprettir</td><td>${TAEKI[s.taeki]}</td></tr>` : '');
function chgMark(i) {                // uppfærir rauða litinn á reitum lyftu um leið og slegið er inn
  const e = vDrog()?.entries[i]; if (!e?.target) return; const b = baseE(e), d = diffs(e);
  document.querySelectorAll(`[data-q][data-e="${i}"]`).forEach(el => el.classList.toggle('chg', !!d[el.dataset.q === 'sek' ? 'reps' : el.dataset.q]));
  document.querySelectorAll(`[data-f][data-e="${i}"]`).forEach(el => el.classList.toggle('chg', !sameV(e.sets[+el.dataset.s]?.[el.dataset.f], b[el.dataset.f])));
}
// Markmið línu sem er ekki með þyngd í reitnum (23.12.2026): „75 % af maxi“, „max“ eða texti prógrammsins („Proceed to maximum“) sést líka á meðan skráð er.
function tgtX(e) {
  const it = e.target; if (!it || hasAfb(it)) return '';
  if (isMaxIt(it)) return ` · ${esc(/kg/.test(it.w || '') ? 'max' : it.w || 'max')}`;   // max-lína segir alltaf að hún sé max, líka þegar reiturinn er með tölu frá síðasta skipti
  if (e.sets.some(x => x.kg != null)) return '';
  let t = ''; try { const f = targetText(it), k = f.indexOf(' · '); t = k < 0 ? '' : f.slice(k + 3); } catch { t = ''; }
  if (!t && it.w && !/kg/.test(it.w) && String(it.w).length <= 24) t = String(it.w);   // aðeins stutt viðmið („15cm“, „Bodyweight“); lengri leiðbeiningar eru í yfirlitinu og myndu fylla línuna
  return t ? ` · ${esc(t)}` : '';
}
function exBlock(e, i) {
  const E = vDrog()?.entries || [], ss = ssRole(E, i), lab = exLabels(E)[i], linked = ss === 'f' || ss === 'm';
  const last = lastFor(e.name), open = ui.openEx === i, all = e.sets.length > 0 && e.sets.every(x => x.done), some = e.sets.filter(x => x.done).length;
  const lastTxt = last ? `Síðast: ${last.sets[0].reps == null && last.sets[0].sek == null ? last.sets.length + ' sett' : last.sets.length + '×' + setV(last.sets[0])}` + (last.sets[0].kg != null ? ` · ${fmt(Math.max(...last.sets.map(s => s.kg || 0)))} kg` : '') : 'Þú hefur ekki skráð þessa æfingu áður';
  const perSet = open && (ui.perSet || !uniform(e.sets));
  const D = diffs(e) || {}, B = e.target ? baseE(e) : null, off = (s, f) => B && !sameV(s[f], B[f]) ? ' class="chg"' : '';   // reitur sem víkur frá prógramminu er rauður
  const mine = edOn() ? [] : (S.draft?.media || []).filter(m => m.ex === e.name);   // myndbönd skráðrar æfingar eru í dagbókarfærslunni sjálfri
  const T = timedEx(e), rf = T ? 'sek' : 'reps', rl = T ? 'sekúndur' : 'endurtekningar';
  const rows = () => e.sets.map((s, j) => `<div class="set${s.done ? ' done' : ''}">
      <span class="n">${j + 1}</span>
      <label class="field"><input${off(s, rf)} inputmode="numeric" data-f="${rf}" data-e="${i}" data-s="${j}" value="${fmt(s[rf])}" aria-label="${esc(e.name)}, sett ${j + 1}, ${rl}"><span>${T ? 'sek' : '×'}</span></label>
      <label class="field"><input${off(s, 'kg')} inputmode="decimal" data-f="kg" data-e="${i}" data-s="${j}" value="${fmt(s.kg)}" aria-label="${esc(e.name)}, sett ${j + 1}, kíló"><span>kg</span></label>
      <button class="check" data-act="check" data-e="${i}" data-s="${j}" aria-pressed="${s.done}" aria-label="Sett ${j + 1} búið">✓</button>
    </div>`).join('') + `<div class="row between"><button class="linkbtn" data-act="addset" data-e="${i}">+ Bæta við setti</button>${e.sets.length > 1 ? `<button class="linkbtn" data-act="delset" data-e="${i}">− Fjarlægja sett</button>` : ''}</div>`;
  const quick = () => `<div class="quick">
      <label><span class="sub">Sett</span><input class="text${D.n ? ' chg' : ''}" inputmode="numeric" data-q="n" data-e="${i}" value="${e.sets.length}" aria-label="${esc(e.name)}, fjöldi setta"></label>
      <label><span class="sub">${T ? (sideTxt(e) ? 'Sek. á hlið' : 'Sek.') : 'Endurt.'}</span><input class="text${D.reps ? ' chg' : ''}" inputmode="numeric" data-q="${rf}" data-e="${i}" value="${fmt(e.sets[0]?.[rf])}" aria-label="${esc(e.name)}, ${rl}"></label>
      <label><span class="sub">Kíló</span><input class="text${D.kg ? ' chg' : ''}" inputmode="decimal" data-q="kg" data-e="${i}" value="${fmt(e.sets[0]?.kg)}" aria-label="${esc(e.name)}, kíló"></label>
    </div>
    <div class="row between"><button class="linkbtn" data-act="perset" data-e="${i}">Settin voru ólík</button><button class="linkbtn" data-act="delex" data-e="${i}">Fjarlægja æfingu</button></div>`;
  const upt = !edOn() && e.target?.upptaka && typeof e.target.upptaka === 'object' ? e.target.upptaka : null, vids = mine.filter(m => m.kind === 'video').length;
  return `<div class="ex${all ? ' exdone' : ''}${ss ? ' ss ss' + ss : ''}" data-exi="${i}" data-fk="${esc(e.name)}">
    <div class="exrow g3${upt || mine.length ? '' : ' nocam'}">
      <span class="exgrip" data-grip="${i}" role="button" aria-label="Færa ${esc(e.name)}: haltu og dragðu upp eða niður" title="Haltu og dragðu til að færa">${lab}</span>
      <button class="exhead" data-act="exopen" data-e="${i}" aria-expanded="${open}">
        <h3>${nm(e.target, e.name)} <span class="tag warn" id="chg-${i}" ${e.target && changed(e) ? '' : 'hidden'}>Breytt</span>${!e.target && vDrog()?.dayId ? ' <span class="tag">Aukaæfing</span>' : ''}</h3>
        <span class="exsum"><b id="sum-${i}">${setsHtml(e)}</b>${tgtX(e)}${some && !all ? ` · ${some}/${e.sets.length} búin` : ''}${e.note ? ' · athugasemd' : ''}</span>
      </button>
      ${upt || mine.length ? `<label class="excam${mine.length ? ' has' : ''}" aria-label="Myndband af ${esc(e.name)}" title="Taka upp eða velja myndband"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.2"/></svg>${mine.length ? `<b>${mine.length}</b>` : ''}
        <input type="file" accept="video/*" multiple data-media data-ex="${i}" hidden></label>` : ''}
      <button class="check" data-act="exdone" data-e="${i}" aria-pressed="${all}" aria-label="${esc(e.name)} búin">✓</button>
    </div>
    ${hasAfb(e.target) ? `<div class="afbl"><b>${esc(targetText(e.target))}</b>${e.target.note ? `<br><span class="sub">${esc(e.target.note)}</span>` : e.target.w && !/kg/.test(e.target.w) ? `<br><span class="sub">${esc(e.target.w)}</span>` : ''}</div>` : ''}
    ${upt ? `<div class="uppinfo${vids ? ' ok' : ''}">${CAM} <b>${vids ? 'Myndband komið ✓' : 'Taktu upp'}</b>${uppTxt(upt) ? ' · ' + esc(uppTxt(upt)) : ''}</div>` : ''}
    ${open ? `<div class="exbody">
      ${e.target ? `<button class="linkbtn" data-act="exreset" data-e="${i}" id="rst-${i}" style="padding:0" ${changed(e) ? '' : 'hidden'}>Setja aftur eins og prógrammið (${esc(targetText(e.target))})</button>` : ''}
      <div class="sub" style="margin-top:8px">${esc(lastTxt)}</div>
      ${mediaGrid(mine, true)}
      <input class="text exnote" data-exnote="${i}" value="${esc(e.note || '')}" placeholder="Athugasemd við þessa lyftu" aria-label="Athugasemd við ${esc(e.name)}" maxlength="300">
      ${perSet ? rows() + `<div class="row between" style="margin-top:6px"><span></span><button class="linkbtn" data-act="delex" data-e="${i}">Fjarlægja æfingu</button></div>` : quick()}
    </div>` : ''}
  </div>${i < E.length - 1 ? `<button class="sslink" data-act="sslink" data-e="${i}" aria-pressed="${linked}" aria-label="${linked ? 'Superset: ' + esc(e.name) + ' og ' + esc(E[i + 1].name) + '. Ýttu til að taka í sundur' : 'Gera superset úr ' + esc(e.name) + ' og ' + esc(E[i + 1].name)}" title="${linked ? 'Superset. Ýttu til að taka í sundur' : 'Gera superset'}">${linked ? LINK : '+'}</button>` : ''}`;
}

function exerciseStats(sessions = S.sessions) {
  const by = {};
  for (const s of sessions) if (!s.aux) for (const e of s.entries) {   // aukaprógrömm og teygjur eru ekki í max-tölum
    const sets = e.sets.filter(x => x.done !== false && x.kg != null && x.reps);
    if (!sets.length) continue;
    const best = Math.max(...sets.map(x => e1rm(x.kg, x.reps)));
    const top = Math.max(...sets.map(x => x.kg));
    (by[e.name] ||= []).push({ date: s.date, best, top });
  }
  for (const k in by) by[k].sort((a, b) => a.date.localeCompare(b.date));
  return by;
}
function lineChart(points) {
  const W = 340, H = 150, px = 34, py = 16;
  const ys = points.map(p => p.top), lo = Math.min(...ys), hi = Math.max(...ys);
  const span = hi - lo || 1, min = lo - span * .15, max = hi + span * .15;
  const x = i => px + (points.length === 1 ? (W - px - 12) / 2 : i * (W - px - 12) / (points.length - 1));
  const y = v => H - py - (v - min) / (max - min) * (H - py * 2);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.top).toFixed(1)}`).join(' ');
  const grid = [lo, hi].map(v => `<line x1="${px}" x2="${W - 8}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${px - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${fmt(v)}</text>`).join('');
  const last = points.length - 1;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Þyngsta sett eftir æfingum, frá ${fmt(points[0].top)} kg í ${fmt(points[last].top)} kg">
    ${grid}<path d="${path}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    ${points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.top)}" r="${i === last ? 4.5 : 2.5}" fill="var(--accent)"/>`).join('')}
    <text x="${px}" y="${H - 2}" font-size="11" fill="var(--muted)">${dstr(points[0].date)}</text>
    <text x="${W - 8}" y="${H - 2}" font-size="11" fill="var(--muted)" text-anchor="end">${dstr(points[last].date)}</text></svg>`;
}
/* Dagatal: sýnir hvaða daga æfing er skráð. Litur eftir gerð: lyftingar, þol, glíma. */
const CAL_KINDS = [['lift', 'Lyftingar'], ['cond', 'Þol'], ['bjj', 'Glíma'], ['miss', 'Komst ekki']];
function calMarks() {
  const m = {}, add = (d, k) => (m[d] ||= new Set()).add(k);
  S.sessions.forEach(x => add(x.date, x.skipped ? 'miss' : x.cond ? 'cond' : 'lift'));
  bjjLog().forEach(x => add(x.date, 'bjj'));
  return m;
}
function calHtml(ym, sel, pick) {     // pick: dagar eru valhnappar í dagsetningarreit (ekki fram í tímann)
  const [y, mo] = ym.split('-').map(Number), first = new Date(y, mo - 1, 1), n = new Date(y, mo, 0).getDate(), lead = (first.getDay() + 6) % 7;
  const today = iso(new Date()), marks = calMarks(), cells = [];
  for (let i = 0; i < lead; i++) cells.push('<span></span>');
  for (let d = 1; d <= n; d++) { const ds = ym + '-' + String(d).padStart(2, '0'), k = marks[ds], fut = ds > today;
    const names = k ? CAL_KINDS.filter(c => k.has(c[0])).map(c => c[1]).join(', ') : '';
    cells.push(`<button type="button" class="cd${ds === sel ? ' sel' : ''}${ds === today ? ' today' : ''}" data-act="${pick ? 'calpick' : 'calday'}" data-d="${ds}" ${pick && fut ? 'disabled' : ''} aria-label="${d}. ${MONTHS[mo - 1]}${names ? ': ' + names : ''}"><b>${d}</b><i>${k ? CAL_KINDS.filter(c => k.has(c[0])).map(c => `<u class="k-${c[0]}"></u>`).join('') : ''}</i></button>`); }
  const nextYm = iso(new Date(y, mo, 1, 12)).slice(0, 7), prevYm = iso(new Date(y, mo - 2, 1, 12)).slice(0, 7);
  return `<div class="calhead row between"><b>${LMON[mo - 1]} ${y}</b><span class="row" style="gap:6px">
      <button type="button" class="calnav" data-act="calnav" data-ym="${prevYm}" aria-label="Fyrri mánuður">‹</button>
      <button type="button" class="calnav" data-act="calnav" data-ym="${nextYm}" ${pick && nextYm > today.slice(0, 7) ? 'disabled' : ''} aria-label="Næsti mánuður">›</button></span></div>
    <div class="calgrid calwd">${['mán', 'þri', 'mið', 'fim', 'fös', 'lau', 'sun'].map(x => `<span>${x}</span>`).join('')}</div>
    <div class="calgrid">${cells.join('')}</div>
    <div class="callegend">${CAL_KINDS.map(c => `<span><u class="k-${c[0]}"></u>${c[1]}</span>`).join('')}</div>`;
}
const dateTxt = v => dstr(v, true) + ' ' + v.slice(0, 4);
const dateField = (attrs, v) => `<input type="hidden" ${attrs} value="${esc(v)}"><button type="button" class="datebtn grow" data-act="calopen" aria-label="Velja dagsetningu">${dateTxt(v)}<span aria-hidden="true">▾</span></button>`;
const LMON = ['Janúar', 'Febrúar', 'Mars', 'Apríl', 'Maí', 'Júní', 'Júlí', 'Ágúst', 'September', 'Október', 'Nóvember', 'Desember'];
const logName = s => s.skipped ? 'Komst ekki' : s.cond ? (s.title || '').split(' – ').slice(1).join(' – ') || s.title || 'Þolæfing' : s.title || 'Æfing';   // heiti þolæfingar án „Vika N · Æfing X“
function logRow(s) {
  const x = new Date(s.date + 'T12:00');
  if (s.glima) return `<li><details class="lg k-bjj">
    <summary><span class="lgdate"><b>${x.getDate()}</b><span>${DAY[x.getDay()].replace('.', '')}</span></span>
      <span class="lgmain"><b>${esc(s.title)}</b><span class="sub">Glíma · ${esc(s.label)}</span></span>
      <span class="lgarrow" aria-hidden="true">›</span></summary>
    <div class="lgbody"><div class="sub">${esc(s.prog)}. Merkt kláruð í glímuprógramminu.</div>
      <div class="row between lgacts"><span></span><button class="linkbtn danger" data-act="bjjuntick" data-b="${s.b}" data-code="${esc(s.code)}">Taka hakið af</button></div></div>
  </details></li>`;
  const ed = ui.editSes?.id === s.id ? ui.editSes : null;
  if (s.cond) return `<li><details class="lg k-cond" data-ses="${esc(s.id)}" ${ed || ui.fbOpen === s.id ? 'open' : ''}>
    <summary><span class="lgdate"><b>${x.getDate()}</b><span>${DAY[x.getDay()].replace('.', '')}</span></span>
      <span class="lgmain"><b>${esc(logName(s))}</b><span class="sub">${esc(['Þol', logName(s) !== s.title ? s.title.split(' – ')[0] : '', condRes(s.res, sesF(s)), s.media?.length ? `📎 ${s.media.length}` : ''].filter(Boolean).join(' · '))}</span>${lgTags(s)}</span>
      <span class="lgarrow" aria-hidden="true">›</span></summary>
    <div class="lgbody">${s.auto ? '<div class="note">Þú gleymdir að ljúka þessari æfingu, svo appið skráði hana eins og hún stóð. Farðu yfir hana og breyttu ef eitthvað er rangt.</div>' : ''}${ed ? sesEditForm(ed) : `<table class="plan"><tr><td>Samkvæmt prógrammi</td><td>${esc(s.plan || '')}</td></tr>
      ${sesF(s).filter(([k]) => s.res?.[k] != null && s.res[k] !== '').map(f => { const [k, l, u] = f; return `<tr><td>${esc(l)}</td><td>${esc(cfTm(f) ? s.res[k] : fmt(s.res[k]) + (k === 'rpe' ? '/10' : u ? ' ' + u : ''))}</td></tr>`; }).join('')}</table>
      ${mediaGrid(s.media, false, s.id, undefined, { map: s.gr, sid: s.id })}
      ${hlekkir(s)}
      ${hrSes(cur(), s)}
      ${s.note ? `<div class="note">${afThj(s) ? '<b>Þjálfari:</b> ' : ''}${esc(s.note)}</div>` : ''}
      ${s.coach ? `<div class="note coach"><b>Þjálfari:</b> ${esc(s.coach.text)}</div>` : ''}
      ${s.edited ? `<div class="sub" style="margin-top:8px">Breytt eftir á ${dstr(s.edited.slice(0, 10)).replace(/\.$/, '')}.</div>` : ''}
      <div class="row between lgacts"><button class="linkbtn" data-act="sesedit" data-id="${esc(s.id)}">Breyta æfingu</button>
        <button class="linkbtn danger" data-act="del" data-id="${esc(s.id)}">Eyða æfingu</button></div>`}</div>
  </details></li>`;
  if (s.skipped) return `<li><details class="lg" data-ses="${esc(s.id)}" ${ed || ui.fbOpen === s.id ? 'open' : ''}>
    <summary><span class="lgdate skip"><b>${x.getDate()}</b><span>${DAY[x.getDay()].replace('.', '')}</span></span>
      <span class="lgmain"><b>Komst ekki</b><span class="sub">${esc([kindTxt(s.kind) || s.title, s.reason].filter(Boolean).join(' · '))}</span>${lgTags(s)}</span>
      <span class="lgarrow" aria-hidden="true">›</span></summary>
    <div class="lgbody">${ed ? sesEditForm(ed) : `<div class="note"><b>Ástæða:</b> ${esc(s.reason)}</div>
      ${s.coach ? `<div class="note coach"><b>Þjálfari:</b> ${esc(s.coach.text)}</div>` : ''}
      <div class="row between lgacts"><button class="linkbtn" data-act="sesedit" data-id="${esc(s.id)}">Breyta færslu</button>
        <button class="linkbtn danger" data-act="del" data-id="${esc(s.id)}">Eyða færslu</button></div>`}</div>
  </details></li>`;
  const n = s.entries.length;
  const meta = [s.aux ? 'Auka' : 'Lyftingar', n ? s.entries.slice(0, 2).map(e => e.name).join(', ') + (n > 2 ? ` +${n - 2}` : '') : 'Aðeins mynd', s.rpe != null ? `RPE ${s.rpe}` : '', s.media?.length ? `📎 ${s.media.length}` : '', s.note ? 'athugasemd' : ''].filter(Boolean).join(' · ');
  return `<li><details class="lg k-lift" data-ses="${esc(s.id)}" ${ed || ui.fbOpen === s.id ? 'open' : ''}>
    <summary><span class="lgdate"><b>${x.getDate()}</b><span>${DAY[x.getDay()].replace('.', '')}</span></span>
      <span class="lgmain"><b>${esc(s.title)}</b><span class="sub">${esc(meta)}</span>${lgTags(s)}</span>
      <span class="lgarrow" aria-hidden="true">›</span></summary>
    <div class="lgbody">${s.auto ? '<div class="note">Þú gleymdir að ljúka þessari æfingu, svo appið skráði hana eins og hún stóð. Farðu yfir hana og breyttu ef eitthvað er rangt.</div>' : ''}
      ${ed ? sesEditForm(ed) : `${n || s.bw != null || s.taeki ? `<table class="plan">${bwRow(s)}${ssRows(s.entries, esCell)}</table>` : ''}
      ${uppList(s, !acting())}
      ${mediaGrid(s.media, false, s.id, undefined, { map: s.gr, sid: s.id })}
      ${hlekkir(s)}
      ${hrSes(cur(), s)}
      ${s.note ? `<div class="note">${afThj(s) ? '<b>Þjálfari:</b> ' : ''}${esc(s.note)}</div>` : ''}
      ${s.coach ? `<div class="note coach"><b>Þjálfari:</b> ${esc(s.coach.text)}</div>` : ''}
      ${s.edited ? `<div class="sub" style="margin-top:8px">Breytt eftir á ${dstr(s.edited.slice(0, 10)).replace(/\.$/, '')}.</div>` : ''}
      <div class="row between lgacts"><button class="linkbtn" data-act="sesedit" data-id="${esc(s.id)}">Breyta æfingu</button>
        <button class="linkbtn danger" data-act="del" data-id="${esc(s.id)}">Eyða æfingu</button></div>`}
    </div>
  </details></li>`;
}
const afThj = s => s?.skrad_af === 'thjalfari';   // niðurstaða sem þjálfari skráði (30.12.2026): kemur úr möppunni „Iðkendaapp – niðurstöður“ á Drive
const hlekkir = s => (L => L.length ? `<div class="row" style="flex-wrap:wrap;gap:8px;margin-top:8px">${L.map(h => `<a class="btn small" style="min-height:44px;display:inline-flex;align-items:center" href="${esc(h.drive)}" target="_blank" rel="noopener">${esc(h.texti || 'Myndband')}</a>`).join('')}</div>` : '')((s?.hlekkir || []).filter(h => /^https:\/\/drive\.google\.com\//.test(h?.drive || '')));
// Max-próf sem þjálfari skráði: max-talan færist eins og þegar iðkandinn skráir max-daginn sjálfur. Grunnurinn merkir færsluna (maxbidur) og tæki iðkandans færir töluna einu sinni.
function nidMax() { if (acting() || S.mode === 'coach') return; let ch = false;
  for (const x of S.sessions) if (x.maxbidur) { if (afThj(x) && x.dayId) maxFromSession(x, false); delete x.maxbidur; ch = true; }
  if (ch) persist(); }
const lgTags = s => s.auto || s.coach || s.ntm?.g || afThj(s) ? `<span class="lgtags">${afThj(s) ? '<span class="tag">Skráð af þjálfara</span>' : ''}${s.auto ? '<span class="tag warn">Skráð sjálfkrafa</span>' : ''}${s.ntm?.g ? '<span class="tag">Tók ekki mynd</span>' : ''}${s.coach ? '<span class="tag pr">Frá þjálfara</span>' : ''}</span>` : '';
function bjjLog() {                 // glímuæfingar sem iðkandinn hefur merkt kláraðar, fyrir dagbókina
  const own = cur().bjjOwn, out = [];
  for (const [b, B] of [own, own?.only ? null : S.bjj].entries()) {
    if (!B?.sessions) continue;
    const set = ticks(B);
    B.sessions.forEach(x => { if (x.date && set.has(sCode(x))) out.push({ glima: true, date: x.date, title: x.title, label: x.label, prog: B.title, b, code: sCode(x) }); });
  }
  return out;
}
// Breyta æfingu í dagbók: breytingarnar eru geymdar í ui.editSes þar til ýtt er á „Vista breytingar“.
const edT = (E, e) => timedEx({ sets: e.sets, target: pDays().find(d => d.id === S.sessions.find(x => x.id === E.id)?.dayId)?.items.find(it => it.name === e.name) });   // eldri færsla á tíma fær líka sekúndureit
// Lyftingaæfing í dagbók notar sömu æfingablokk og lyftingaflipinn (ósk Eiðs 28.12.2026). Markmið prógrammsins er sótt úr deginum ef hann er enn til.
// Lyfta sem vék ekki frá prógramminu við skráningu (ekkert e.orig) hefur skráðu tölurnar sem viðmið, svo ný max-tala liti hana ekki rauða.
function edEntry(x, e) {
  if (e.txt || !e.sets?.length) return e;
  const it0 = x.dayId ? dayAny(x.dayId)?.items.find(q => q.name === e.name) : null, it = it0 ? afb(it0, x.taeki || 'uti') : null, f = e.sets[0];
  const base = !it ? null : e.orig || !uniform(e.sets) ? baseOf(it) : { n: e.sets.length, reps: f.reps ?? null, sek: f.sek ?? null, kg: f.kg ?? null };
  return { ...e, target: it, ...(base ? { base } : {}), sets: e.sets.map(s => ({ kg: s.kg ?? null, reps: s.reps ?? null, ...(s.sek != null ? { sek: s.sek } : {}), done: true })) };
}
const edNorm = L => (L || []).map(e => [e.name, e.txt || '', (e.sets || []).map(s => [s.kg ?? null, s.reps ?? null, s.sek ?? null]), e.ss || '', e.note || '']);
function edSave(x, E) {              // afritið aftur í skráða æfingu: sett sem hakið var tekið af falla út, eins og þegar æfingu er lokið
  return E.entries.map(e => {
    if (e.txt || !e.sets.length) { const { target, base, ...r } = e; return r.name.trim() ? { ...r, name: r.name.trim() } : null; }
    const n = draftEntries({ entries: [e] })[0], o = x.entries.find(q => q.name === e.name); if (!n) return null;
    return { ...n, ...(o?.orig ? { orig: o.orig } : {}), ...(o?.cx && !n.cx ? { cx: o.cx } : {}) };
  }).filter(Boolean);
}
function sesEditForm(E) {
  const f = (attr, v, unit, mode) => `<label class="field"><input inputmode="${mode || 'decimal'}" ${attr} value="${esc(fmt(v))}" aria-label="${unit}"><span>${unit}</span></label>`;
  return `<div class="sesedit">
    <label class="row" style="gap:10px"><span class="sub">Dagsetning</span>
      ${dateField('data-ed="date"', E.date)}</label>
    ${'bw' in E ? `<label class="row bwrow"><span class="sub">Líkamsþyngd</span><span class="field"><input inputmode="decimal" data-ed="bw" value="${fmt(E.bw)}" aria-label="Líkamsþyngd, kíló"><span>kg</span></span></label>` : ''}
    ${E.res ? `<div class="edrow" style="grid-template-columns:repeat(2,1fr)">${sesF(S.sessions.find(q => q.id === E.id)).map(f => { const [k, l, u, m] = f; return `<label class="field"><input inputmode="${cfTm(f) ? 'text' : m}" data-ed="res" data-rk="${esc(k)}" ${cfTm(f) ? 'data-tm' : ''} value="${esc(cfTm(f) ? E.res[k] || '' : fmt(E.res[k]))}" aria-label="${esc(l)}"><span>${esc(l)}</span></label>`; }).join('')}</div>` : ''}
    ${E.reason != null ? `<label class="sub" for="edreason" style="display:block;margin-top:12px">Ástæða</label><textarea id="edreason" data-ed="reason">${esc(E.reason)}</textarea>` : ''}
    ${E.entries?.length ? '<details class="help"><summary>Hvernig breyti ég?</summary>Ýttu á æfingu til að breyta henni eða skrifa athugasemd. Taktu hakið af þeirri sem þú kláraðir ekki. Dragðu stafinn til að færa hana. Ýttu á + milli æfinga til að gera superset.</details>' : ''}
    ${(E.entries || []).map((e, i) => e.txt || !e.sets.length ? `<div class="ex">
      <input class="text" data-ed="name" data-i="${i}" value="${esc(e.name)}" aria-label="Heiti lyftu" style="width:100%;height:44px">
      <input class="text" data-ed="txt" data-i="${i}" value="${esc(e.txt || '')}" aria-label="Það sem var gert" style="width:100%;height:44px;margin-top:6px">
      <button class="linkbtn" data-act="sesrm" data-i="${i}">Fjarlægja æfingu</button></div>` : exBlock(e, i)).join('')}
    ${E.entries ? `<div class="ex"><div class="row"><input class="text grow" id="newex" placeholder="Bæta við æfingu, t.d. Dýfur" aria-label="Nafn æfingar">
      <button class="btn small" data-act="addex">Bæta við</button></div></div>` : ''}
    ${E.reason != null ? '' : `<label class="sub" for="ednote" style="display:block;margin-top:12px">Athugasemd til þjálfara</label>
    <textarea id="ednote" data-ed="note">${esc(E.note || '')}</textarea>`}
    <div class="sub" style="margin-top:8px">Þjálfarinn fær að vita að æfingunni var breytt eftir á.</div>
    <div class="row between" style="margin-top:12px"><button class="btn small ghost" data-act="sescancel">Hætta við</button>
      <button class="btn small primary" data-act="sessave">Vista breytingar</button></div>
  </div>`;
}
const MISS_KINDS = ['Lyftingar', 'Þolæfingar', 'Glíma'];
const missPlanned = () => { if (ui.missPre) return ui.missPre; try { const p = wkPlan()?.[(new Date().getDay() + 6) % 7]; return typeof p === 'string' ? p : Array.isArray(p) ? p.join('') : ''; } catch (e) { return ''; } };   // æfingar sem voru áætlaðar í dag eru forvaldar
const kindTxt = k => k === 'Conditioning' ? 'Þolæfingar' : k;   // eldri fjarvistir voru skráðar með enska heitinu
function missCard() {               // iðkandinn skráir að hann komst ekki á æfingu tiltekinn dag
  if (!ui.miss) return `<button class="btn block missbtn" style="margin:0 0 14px" data-act="missopen">Ég komst ekki á æfingu</button>`;
  return `<div class="card" id="misscard"><h2>Ég komst ekki á æfingu</h2>
    <label class="row" style="margin-top:10px;gap:10px"><span class="sub">Dagsetning</span>
      ${dateField('id="missdate"', ui.missDate || iso(new Date()))}</label>
    <div class="sub" style="margin-top:12px">Hvaða æfing? Veldu eina eða fleiri.</div>
    <div class="chips" id="misskinds">${(pl => MISS_KINDS.map((k, i) => `<button class="chip" data-act="misskind" data-k="${k}" aria-pressed="${pl.includes('lcg'[i])}">${k}</button>`).join(''))(missPlanned())}
      <button class="chip" data-act="missall" aria-pressed="false">Allar æfingar dagsins</button></div>
    <label class="sub" for="misswhy" style="display:block;margin-top:12px">Af hverju komstu ekki?</label>
    <textarea id="misswhy" placeholder="T.d. veikindi, meiðsli, ferðalag eða próf" maxlength="500"></textarea>
    <div class="sub" style="margin-top:6px">Þjálfarinn sér þetta. Prógrammið þitt breytist ekki.</div>
    <button class="btn primary block" style="margin-top:12px" data-act="misssave">Vista í dagbók</button>
    <button class="linkbtn skiplink" data-act="misscancel">Hætta við</button></div>`;
}
function compRows() {                // dagbók: stórmót fram undan og vikur fram að þeim (niðurtalningin er ekki lengur í prógrömmunum)
  const P = S.plan || {}, C = condOf(), today = iso(new Date()), seen = new Set();
  const L = [...(P.comps?.length ? P.comps : P.comp ? [P.comp] : []), ...(C?.comp ? [C.comp] : [])].filter(c => c?.date && c.date >= today && !seen.has(c.date + (c.name || '')) && seen.add(c.date + (c.name || ''))).sort((a, b) => a.date.localeCompare(b.date));
  const g = roadGoal();   // það mót er í haus Leiðarinnar, ekki tvítekið hér
  return L.filter(c => !g || c.date !== g.date || (c.name || '') !== (g.name || '')).map(c => { const n = Math.round((monOf(c.date) - monOf(today)) / 6048e5);
    return `<div class="row between"><span><b>${esc(c.name || 'Mót')}</b> <span class="sub">${dstr(c.date, true).replace(/\.$/, '')}</span></span><span class="sub">${n ? `<i class="wkcd">${n}</i> ${n === 1 ? 'vika' : 'vikur'}` : 'Mótsvika'}</span></div>`; }).join('');
}
const WD = ['mán', 'þri', 'mið', 'fim', 'fös', 'lau', 'sun'];
const WDL = ['Mánudagur', 'Þriðjudagur', 'Miðvikudagur', 'Fimmtudagur', 'Föstudagur', 'Laugardagur', 'Sunnudagur'], WKK = [['l', 'Lyftingar'], ['c', 'Þol'], ['g', 'Glíma']];
// Vikan er sett upp fyrirfram: lyftingar og þol úr plani almanaksvikunnar á fasta daga, glíma á dagana í glímuprógramminu.
// Iðkandinn getur fært æfingar milli daga; þá gildir hans uppsetning þá viku.
const WK_L = { 1: [2], 2: [1, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5] }, WK_C = [2, 5, 6, 1, 3, 0, 4];   // þol fyrst á daga án lyftinga: mið., lau., sun.
// Hátíðardagskrá keppnishóps 14.12.2026–2.1.2027 (útgáfa 13.12 b): g = glíma, c = assault bike, l = lyftingar. Hjól er á undan lyftingum.
const HATID = { '2026-12-14': 'gcl', '2026-12-15': 'gl', '2026-12-16': 'gc', '2026-12-17': 'gl', '2026-12-18': 'gl', '2026-12-19': 'gc',
  '2026-12-21': 'gcl', '2026-12-22': 'gl', '2026-12-23': 'gcl', '2026-12-27': 'gcl', '2026-12-28': 'gcl', '2026-12-29': 'gl', '2026-12-30': 'gcl', '2027-01-02': 'gcl' };
// Áminningar í símann (ákvörðun Eiðs 15.12.2026): 30 mín. eftir að æfing byrjar ef iðkandinn hefur ekki opnað hana. Appið sendir upp dagskrána
// (dagur, tegund, klukkan) og þjónninn sér um rest. Tímar eru aðeins þekktir fyrir hátíðardagskrána: glíma 12 (10 um helgar), lyftingar 14:30 (12:30),
// hjól á tíma lyftinganna þá daga sem er lyft (lyftingar hálftíma síðar), annars beint eftir glímu. Glíma aðeins ef æfingin er í glímuprógramminu og hægt að haka við hana.
// Lyftingatímar (ákvörðun Eiðs 15.12.2026): iðkandi í Afrekshópnum stillir sjálfur hvaða daga og klukkan hvað hann lyftir. Þjálfari fær tilkynningu við hverja breytingu.
// Læst meðan sérstakt tímabil frá þjálfara er í gangi (SERSTOK): þá gildir dagskrá þjálfarans.
// Almenna starfið utan sérstakra tímabila. Glíma: BJJ 9–13 og BJJ 14–17 í Abler (haust 2026): mán., mið., fös. 16:30–19:00 og lau. 13:00–14:00.
// Þol: einhvern tíma milli 18 og 19 mán., mið. og fös.; áminningin miðast við 18:30 og kemur því kl. 19:00, þegar glugginn lokast.
// Afreksæfing (Afrekshópur 12–17 í Abler): þri. og fim. 18:00–19:00, bætt við að ósk Eiðs 15.12.2026.
// Fídusar hópa (18.12.2026): það sem var bundið við Afrekshópinn er rofi á hvern hóp (Afrekshópur og aukahópar). Þjálfari kveikir og slekkur.
// Vanti stillingu gildir sjálfgefið: allt á hjá Afrekshópnum, aðeins stigatafla hjá öðrum, eins og var fyrir breytinguna.
const FID = [['aminningar', 'Áminningar', 'Áminning í símann um æfingar dagsins'], ['framfarir', 'Framfarir', 'Flipi í dagbók: staða í prógrömmum og leiðin að mótinu'], ['glima', 'Glíma', 'Glímuflipinn undir Prógröm'], ['glimurecord', 'Glímurecord', 'Flipi í dagbók: mótsglímur, sigrar og töp'], ['heilsutekk', 'Heilsutékk', '„Hvernig ertu í dag?“ í dagbókinni'], ['hoplina', 'Hópurinn í vikunni', 'Lína undir Framfarir: hve margir hafa æft'],
  ['likamsthyngd', 'Líkamsþyngd', 'Skráð einu sinni í hverju prógrammi'], ['lyftingar', 'Lyftingar', 'Lyftingaflipinn undir Prógröm'], ['lyftingatimar', 'Lyftingatímar', 'Iðkandi velur sjálfur lyftingadaga undir Ég'], ['maeting', 'Mæting', 'Mæting úr Abler undir Ég'], ['upptokur', 'Myndir og myndbönd', 'Iðkandi getur hengt myndir og myndbönd við æfingu'],
  ['stigatafla', 'Stigatafla', 'Samanburður við hópinn í dagbókinni'], ['teygjur', 'Teygjur', 'Teygjuflipinn undir Prógröm'], ['thol', 'Þolæfingar', 'Þolflipinn undir Prógröm']];
const FID_SER = ['aminningar', 'hoplina', 'lyftingatimar'];   // aðeins á hjá Afrekshópnum nema þjálfari kveiki. Allt annað er á nema þjálfari slökkvi.
let GF;   // undefined: ósótt · null: í sókn · { hópur: { fídus: true|false } }
const loadGF = () => { GF = null; (sky.groupFeatures ? sky.groupFeatures() : Promise.resolve({})).then(x => { GF = x || {}; render(); }).catch(() => { GF = {}; }); };
const fidOn = (g, k) => { if (ST.cloud && GF === undefined) loadGF(); return GF?.[g]?.[k] ?? (g === 'Afrekshópur' || !FID_SER.includes(k)); };
const myGroups = (p = cur()?.profile) => p ? [...(p.elite ? ['Afrekshópur'] : []), ...(p.extra || [])] : [];   // óinnskráð (innskráningarskjár): engir hópar, annars hrundi skjárinn (lagað 21.12.2026)
const fid = k => { const G = myGroups(); return G.length ? G.some(g => fidOn(g, k)) : !FID_SER.includes(k) && k !== 'stigatafla'; };   // í fleiri en einum hópi: á ef einhver hópanna er með fídusinn á. Utan hópa: almennu fídusarnir á
const ALM = { g: { 0: '16:30', 1: '18:00', 2: '16:30', 3: '18:00', 4: '16:30', 5: '13:00' }, c: [0, 2, 4], ct: '18:30' };
const SERSTOK = [['2026-12-14', '2027-01-03', 'Hátíðardagskráin', '14. des. – 3. jan.']];
const ltLocked = (d = iso(new Date())) => SERSTOK.find(([a, b]) => d >= a && d <= b) || null;
const fidP = (p, k) => { const G = myGroups(p); return G.length ? G.some(g => fidOn(g, k)) : !FID_SER.includes(k) && k !== 'stigatafla'; };
// Lyftingadagar vikunnar (30.12.2026). Röðin: dagar sem þjálfari setti á vikuna, svo föstu dagar iðkandans. Vikan í Dagbók og áminningarnar nota sama fallið.
// Dagarnir eru aldrei fleiri en æfingarnar í planinu þá viku (plan með upphafsdag). Plan án upphafsdags: appið veit ekki hvaða vika er í gangi og föstu dagarnir standa.
let LD;   // dagar frá þjálfara. undefined: ósótt · null: í sókn · [{ idkandi_id, vika, dagar: { "0": "17:00" } | null }]
const loadLD = () => { if (LD === undefined) LD = null; (sky.liftDays ? sky.liftDays() : Promise.resolve([])).then(x => { const same = JSON.stringify(x) === JSON.stringify(LD); LD = x || []; if (!same && !writing()) render(); }).catch(() => { LD = LD || []; }); };
const plWk = (P, m) => P?.start && P.weeks ? P.weeks[Math.round((m - monOf(P.start)) / 6048e5)] || null : null;
const wkLocked = m => [0, 1, 2, 3, 4, 5, 6].some(i => ltLocked(iso(addDays(m, i))));
const ldRow = (id, m) => (LD || []).find(q => q.idkandi_id === id && q.vika === iso(m));
// Dagar iðkandans sjálfs (30.12.2026, liðir A og B): LP[id] = { naest: { fra, d, sett }, vikur: { mánudagur: { d, valid } } }, úr idkendur.lyftidagar.
// naest: breyting á föstum dögum sem gildir frá degi; fram að því gilda föstu dagarnir í liftTimes. vikur: dagar valdir fyrir staka viku (niðurtröppun, mótsvika).
let LP;   // undefined: ósótt · null: í sókn · { idkandi_id: { naest, vikur } }
const loadLP = () => { if (LP === undefined) LP = null; (sky.liftPlans ? sky.liftPlans() : Promise.resolve({})).then(x => { const same = JSON.stringify(x) === JSON.stringify(LP); LP = x || {}; if (!same && !writing()) render(); }).catch(() => { LP = LP || {}; }); };
const lpOf = a => LP?.[a.id] || {};
let LPSEND;   // aðeins í prófun á tölvu: staðgengill fyrir vistun
const lpSet = (a, v, lt) => { LP = { ...(LP || {}), [a.id]: v }; return LPSEND ? LPSEND(a.id, v, lt) : sky.setLiftPlan ? sky.setLiftPlan(a.id, v, lt) : Promise.resolve(); };   // lt: föstu dagarnir fylgja í sömu vistun þegar þeir breytast um leið
const ltPend = (a, d = iso(new Date())) => { const n = lpOf(a).naest; return n?.d && /^\d{4}-\d\d-\d\d$/.test(n.fra || '') && n.fra > d ? n : null; };   // breyting sem bíður
const ltNow = (a, d = iso(new Date())) => { const n = lpOf(a).naest; return n?.d && /^\d{4}-\d\d-\d\d$/.test(n.fra || '') && n.fra <= d ? n.d : a.liftTimes?.d || {}; };   // föstu dagarnir sem gilda daginn d
const TEG = { nidurtroppun: 'Niðurtröppun', motsvika: 'Mótsvika', breytt: 'Breytt vika' };   // „breytt“ (30.12.2026): vika sem er öðruvísi af annarri ástæðu, ástæðan er í "af" á vikunni (t.d. "Mót")
function ldCoach(a, m) {             // dagar frá þjálfara: úr appinu, annars „dagar“ á vikunni í plani iðkandans
  const r = ldRow(a.id, m)?.dagar; if (r && Object.keys(r).length) return r;
  const a0 = iso(m), a1 = iso(addDays(m, 7)), J = (plWk(a.plan, m)?.dagar || []).filter(q => q?.dags >= a0 && q.dags < a1 && /^\d\d:\d\d$/.test(q.kl || ''));
  return J.length ? Object.fromEntries(J.map(q => [Math.round((new Date(q.dags + 'T12:00') - m) / 864e5), q.kl])) : null;
}
function ldLok(a, m) {               // lokaðir dagar vikunnar: { vikudagur: skýring }. Úr appinu og úr „lokad“ á vikunni í planinu
  const out = { ...(ldRow(a.id, m)?.lokad || {}) }, a0 = iso(m), a1 = iso(addDays(m, 7));
  (plWk(a.plan, m)?.lokad || []).forEach(q => { if (q?.dags >= a0 && q.dags < a1) { const i = Math.round((new Date(q.dags + 'T12:00') - m) / 864e5); if (!(i in out)) out[i] = q.af || ''; } });
  return out;
}
function ltWeek(a, m) {              // → { d: { vikudagur: klukka }, hver: 'thjalfari' | 'vika' | 'fastir' | null, n: æfingar í planinu, alls: fastir dagar, dags: plan með upphafsdag, teg, lok, osvarad }
  const w = plWk(a.plan, m), dags = !!a.plan?.start, n = Math.min(7, w?.days?.length || 0), teg = TEG[w?.tegund] ? w.tegund : null, lok = ldLok(a, m), co = ldCoach(a, m), B = { n, dags, teg, lok, af: teg === 'breytt' && typeof w.af === 'string' ? w.af.trim().slice(0, 40) : '' };
  if (co) return { d: co, hver: 'thjalfari', ...B };
  const on = fidP(a.profile, 'lyftingatimar') && !wkLocked(m), num = o => Object.keys(o).map(Number).filter(i => !(i in lok)).sort((x, y) => x - y);
  const pk = on ? lpOf(a).vikur?.[iso(m)]?.d : null;
  if (pk && num(pk).length) return { d: Object.fromEntries((dags ? num(pk).slice(0, n) : num(pk)).map(i => [i, pk[i]])), hver: 'vika', ...B };
  const f = {}; if (on) for (let i = 0; i < 7; i++) { const t = ltNow(a, iso(addDays(m, i)))[i]; if (t) f[i] = t; }   // breyting sem bíður gildir frá sínum degi, líka í miðri viku
  const K = num(f), osvarad = on && !!teg && n > 0;
  if (K.length) return { d: Object.fromEntries((dags ? K.slice(0, n) : K).map(i => [i, f[i]])), hver: 'fastir', alls: K.length, osvarad, ...B };
  return { d: Object.fromEntries((WK_L[n] || (n ? [0, 1, 2, 3, 4, 5, 6] : [])).filter(i => !(i in lok)).map(i => [i, ''])), hver: null, osvarad, ...B };
}
const ldWkTxt = m => { const e = addDays(m, 6); return `${m.getDate()}.${m.getMonth() === e.getMonth() ? '' : ' ' + MON[m.getMonth()]}–${e.getDate()}. ${MON[e.getMonth()]}`; };
function lpForm(vika, a = cur()) {   // iðkandi velur daga fyrir staka viku (niðurtröppun, mótsvika): nákvæmlega jafnmarga og æfingarnar í planinu. Lokaðir dagar eru læstir með skýringu.
  const m = new Date(vika + 'T12:00'), L = ltWeek(a, m), E = ui.lp?.vika === vika ? ui.lp : (ui.lp = { vika, d: { ...(L.hver === 'vika' ? L.d : {}) } }), n = Object.keys(E.d).length;
  return `<div class="lpform" data-lpv="${esc(vika)}">${WDL.map((nm, i) => i in L.lok ? `<div class="row between ltrow"><button class="chip" disabled aria-disabled="true" style="opacity:.45;min-height:44px">${nm}</button><span class="sub" style="text-align:right">Lokað${L.lok[i] ? ': ' + esc(L.lok[i]) : ''}</span></div>`
      : `<div class="row between ltrow"><button class="chip" style="min-height:44px" data-act="lpday" data-i="${i}" aria-pressed="${i in E.d}">${nm}</button>${i in E.d ? `<input type="time" style="height:44px" data-lp="${i}" value="${esc(E.d[i])}" step="300" aria-label="Klukkan, ${nm}">` : ''}</div>`).join('')}
    <div class="sub" style="margin-top:10px">${n} af ${dgr(L.n).replace('dag', 'degi').replace('degia', 'dögum')} ${n === 1 ? 'valinn' : 'valdir'}${n > L.n ? '. Taktu ' + (n - L.n === 1 ? 'einn' : n - L.n) + ' af' : ''}</div>
    <button class="btn primary block" style="margin-top:10px" data-act="lpsave" ${n === L.n ? '' : 'disabled aria-disabled="true"'}>Vista dagana</button></div>`;
}
const aef = n => n + (n === 1 ? ' æfingu' : ' æfingar'), dgr = n => n + (n === 1 ? ' dag' : ' daga');
function ltNotes(E) {                // undir Lyftingatímar hjá iðkanda: það sem gildir í þessari viku og næstu ef það er annað en föstu dagarnir
  const m = monday(new Date()), out = []; let vantar = false;
  [0, 7].forEach(k => { const mm = addDays(m, k), hv = k ? 'í næstu viku' : 'í þessari viku'; if (wkLocked(mm) || pauseOf(cur().plan)) return; const L = ltWeek(cur(), mm), v = iso(mm);
    if (L.hver === 'thjalfari') return out.push(`<div class="note" style="margin-top:8px"><b>Þjálfari valdi dagana ${hv}</b><br>${esc(ltText(L.d))}<br>Þú getur ekki breytt þeim.</div>`);
    if (L.teg && L.n && !E) return out.push(`<div class="note" style="margin-top:8px"><b>${TEG[L.teg]}${L.af ? ' (' + esc(L.af.toLowerCase()) + ')' : ''} ${hv}</b> · ${aef(L.n).replace('æfingu', 'æfing')}<br>${L.hver === 'vika' ? esc(ltText(L.d)) : 'Þú átt eftir að velja dagana.' + (Object.keys(L.d).length ? ' Annars gilda: ' + esc(ltText(L.d)) : '')}
      ${ui.lp?.vika === v && ui.lpOpen ? lpForm(v) + '<button class="linkbtn" style="min-height:44px" data-act="lpclose">Hætta við</button>' : `<br><button class="btn small" style="margin-top:8px;min-height:44px" data-act="lpopen" data-v="${v}">${L.hver === 'vika' ? 'Breyta dögunum' : 'Velja daga'}</button>`}</div>`);
    const mine = E ? Object.keys(E).length : L.alls || 0; if (!L.dags || !mine) return;
    if (!E && mine > L.n) out.push(`<div class="sub" style="margin-top:8px">${L.n ? `Planið er með ${aef(L.n)} ${hv}: ${esc(ltText(L.d))}` : `Engin lyftingaæfing er í planinu ${hv}.`}</div>`);
    else if (mine < L.n && !vantar) { vantar = true; out.push(`<div class="note" style="margin-top:8px">Planið er með ${aef(L.n)} en þú valdir ${dgr(mine)}.</div>`); } });
  return out.join('');
}
const ltText = d => Object.keys(d || {}).sort().map(i => `${WD[+i]} ${d[i]}`).join(' · ') || 'Engir dagar valdir';
const ltMin = () => { const L = ltLocked(), t = iso(new Date()); return L ? iso(addDays(new Date(L[1] + 'T12:00'), 1)) : t; };   // fyrsti dagur sem breyting má gilda frá
const ltNextMon = () => { const t = iso(addDays(monday(new Date()), 7)), mn = ltMin(); return t < mn ? mn : t; };
const ltFraTxt = d => dstr(d, true).replace(/\.$/, '');
function liftTimesCard() {           // undir Ég hjá iðkanda í hópi með fídusinn á
  if (!fid('lyftingatimar')) return '';
  const L = ltLocked(), a = cur(), cur_ = ltNow(a), P = ltPend(a), E = ui.ltEdit, nk = Object.keys(cur_).length;
  const bid = P ? `<div class="note" style="margin-top:8px"><b>Breyting sem bíður</b><br>Frá ${esc(ltFraTxt(P.fra))}.: ${esc(ltText(P.d))}<br><button class="linkbtn" style="min-height:44px" data-act="ltunpend">Hætta við breytinguna</button></div>` : '';
  if (!E && L) return `<div class="card"><div class="row between"><h2>Lyftingatímar</h2><button class="btn small" data-act="ltedit">${P ? 'Breyta' : 'Stilla'}</button></div><div class="note"><b>Læst: ${esc(L[2])}</b> gildir ${esc(L[3])} Þú getur stillt dagana þína núna. Þeir taka gildi þegar tímabilinu lýkur.</div>
    ${nk ? `<div class="sub" style="margin-top:8px">Þínir tímar utan tímabilsins: ${esc(ltText(cur_))}</div>` : ''}${bid}${ltNotes()}</div>`;
  if (!E) return `<div class="card"><div class="row between"><h2>Lyftingatímar</h2><button class="btn small" data-act="ltedit">${nk || P ? 'Breyta' : 'Stilla'}</button></div>
    <div class="sub">${nk ? `${nk}× í viku · ${esc(ltText(cur_))}` : 'Veldu hvaða daga og klukkan hvað þú lyftir. Vikan þín og áminningar fara eftir því.'}</div>${bid}${ltNotes()}</div>`;
  const n = Object.keys(E).length;
  return `<div class="card" id="ltcard"><h2>Lyftingatímar</h2><div class="sub">Veldu dagana og settu klukkuna. Þjálfarinn fær tilkynningu þegar þú vistar.</div>
    ${WDL.map((nm, i) => `<div class="row between ltrow"><button class="chip" data-act="ltday" data-i="${i}" aria-pressed="${i in E}">${nm}</button>
      ${i in E ? `<input type="time" data-lt="${i}" value="${esc(E[i])}" step="300" aria-label="Klukkan, ${nm}">` : ''}</div>`).join('')}
    <div class="sub" style="margin-top:10px">${n ? n + '× í viku' : 'Enginn dagur valinn'}</div>${ltNotes(E)}
    <div class="row between ltrow" style="margin-top:12px"><label for="ltfra"><b>Gildir frá</b></label><input type="date" id="ltfra" data-ltfra style="height:44px;padding:0 10px;border:1.5px solid var(--hair);border-radius:10px;background:var(--card);color:inherit;font:inherit;font-size:max(16px,1em)" min="${ltMin()}" value="${esc(ui.ltFra || ltNextMon())}" aria-label="Gildir frá"></div>
    <div class="sub">Fram að því gilda dagarnir sem þú ert með núna.</div>
    <div class="row" style="gap:8px;margin-top:10px"><button class="btn primary grow" data-act="ltsave">Vista</button><button class="btn" data-act="ltcancel">Hætta við</button></div></div>`;
}
function ldTable(ids) {               // þjálfari, liður E (30.12.2026): lyftingavikan í töflu. Einn iðkandi í línu, dálkur á dag. Áætlað (klukka), búið (✓), misst (✗), lokað (–).
  const k = ui.ldTw ? 7 : 0, m = addDays(monday(new Date()), k), today = iso(new Date()), N = athletes();
  const A = ids.map(id => ST.athletes.find(q => q.id === id)).filter(Boolean).map(a => [a, N.find(x => x.id === a.id)?.name || '']).sort((p, q) => abc(p[1], q[1]));
  if (!A.length) return '';
  const lift = (a, d) => (a.sessions || []).some(x => x.date === d && !x.aux && !x.cond && !x.skipped);
  const las = wkLocked(m), row = ([a, name]) => { const L = ltWeek(a, m), hle = pauseOf(a.plan), hv = hle ? 'í hléi' : las ? 'hátíðardagskrá' : L.osvarad ? '<span class="tag warn">Ósvarað</span>' : L.hver === 'thjalfari' ? 'þjálfari valdi' : L.hver === 'vika' ? 'valdi sjálfur' : L.hver === 'fastir' ? 'fastir dagar' : Object.keys(L.d).length ? 'sjálfgefið' : 'engir dagar';
    return `<tr><th scope="row" style="text-align:left;white-space:nowrap">${A.length > 1 ? `<button class="linkbtn" style="min-height:44px;text-align:left" data-act="ath" data-id="${esc(a.id)}">${esc(name.split(' ')[0])}</button><br>` : ''}<span class="sub">${hv}</span></th>${WD.map((nm, i) => { const d = iso(addDays(m, i)), t = hle || las ? undefined : L.d[i], buid = lift(a, d);
      const [x, lbl] = buid ? ['<b style="color:var(--ok)">✓</b>', 'búið'] : i in L.lok ? ['–', 'lokað' + (L.lok[i] ? ': ' + L.lok[i] : '')] : t !== undefined ? d < today ? ['<b style="color:var(--cond)">✗</b>', 'misst'] : [esc(t || '•'), 'áætlað' + (t ? ' kl. ' + t : '')] : ['', ''];
      return `<td style="text-align:center;white-space:nowrap"${lbl ? ` aria-label="${esc(nm + ': ' + lbl)}" title="${esc(lbl)}"` : ''}>${x}</td>`; }).join('')}</tr>`; };
  return `<div class="card"><div class="row between"><h2>Lyftingavikan</h2><span class="sub">${esc(ldWkTxt(m))}${wkLocked(m) ? ' · hátíðardagskráin' : ''}</span></div>
    <div class="chips" role="group" aria-label="Velja viku" style="margin-top:8px">${['Þessi vika', 'Næsta vika'].map((x, i) => `<button class="chip" style="min-height:44px" data-act="ldtw" data-v="${i}" aria-pressed="${!!ui.ldTw === !!i}">${x}</button>`).join('')}</div>
    <div class="tblwrap" style="overflow-x:auto"><table class="plan" style="margin-top:8px"><tr><th></th>${WD.map(nm => `<th>${nm}</th>`).join('')}</tr>${A.map(row).join('')}</table></div>
    <div class="sub" style="margin-top:8px">Klukka: áætlað · ✓ búið · ✗ misst · – lokað</div></div>`;
}
function ldCard(ids, key, grp) {      // þjálfari setur lyftingadaga á viku: einn iðkandi (síðan hans) eða allur hópurinn. Dagarnir gilda í stað daga iðkandans.
  const m0 = monday(new Date()), E = ui.ld?.key === key ? ui.ld : null, A = id => ST.athletes.find(q => q.id === id);
  const lina = k => { const mm = addDays(m0, k), a = A(ids[0]), L = ltWeek(a, mm), P = pauseOf(a.plan);
    return `<div class="sub" style="margin-top:6px"><b>${k ? 'Næsta vika' : 'Þessi vika'}</b> · ${P ? 'lyftingar í hléi' : wkLocked(mm) ? 'hátíðardagskráin' : Object.keys(L.d).length ? esc(ltText(L.d).replace(/ +·/g, ' ·').trim()) + ` <span style="opacity:.7">(${L.hver === 'thjalfari' ? 'þjálfari valdi' : L.hver === 'vika' ? 'valdi sjálfur' : L.hver === 'fastir' ? 'fastir dagar' : 'sjálfgefið'})</span>` : L.dags && !L.n ? 'engin lyftingaæfing í planinu' : 'engir dagar valdir'}${L.osvarad ? ' <span class="tag warn">Ósvarað</span>' : ''}${L.teg ? ` · ${TEG[L.teg].toLowerCase()}` : ''}${Object.keys(L.lok).length ? `<br>Lokað: ${esc(Object.keys(L.lok).sort().map(i => WD[+i] + (L.lok[i] ? ' (' + L.lok[i] + ')' : '')).join(', '))}` : ''}</div>`; };
  if (!E) return `<div class="card"><div class="row between"><h2>Lyftingadagar</h2>${isB() ? '' : `<button class="btn small" data-act="ldopen" data-k="${esc(key)}" data-ids="${esc(ids.join(','))}">Setja daga</button>`}</div>
    ${grp ? `<div class="sub">Settu sömu daga á alla í hópnum (${ids.length}). Þeir gilda í stað daganna sem hver og einn valdi.</div>` : lina(0) + lina(7)}</div>`;
  const mm = new Date(E.vika + 'T12:00'), n = Object.keys(E.d).length, nl = Object.keys(E.lok).length, til = ids.some(id => { const r = ldRow(id, mm)?.dagar; return r && Object.keys(r).length; }), pn = grp ? null : ltWeek(A(ids[0]), mm);
  return `<div class="card" id="ldcard"><h2>Lyftingadagar${grp ? ' · ' + esc(grp) : ''}</h2><div class="sub">Veldu viku, daga og klukku. ${grp ? 'Allir í hópnum fá' : 'Iðkandinn fær'} þessa daga og getur ekki breytt þeim. „Loka“: dagur sem má ekki lyfta, með stuttri skýringu.</div>
    <div class="chips" role="group" aria-label="Velja viku" style="margin-top:10px;flex-wrap:wrap">${[0, 7, 14, 21, 28].filter(k => !wkLocked(addDays(m0, k))).slice(0, 4).map(k => { const v = addDays(m0, k); return `<button class="chip" data-act="ldwk" data-v="${iso(v)}" aria-pressed="${iso(v) === E.vika}">${esc(ldWkTxt(v))}</button>`; }).join('')}</div>
    ${WDL.map((nm, i) => `<div class="row between ltrow"><button class="chip" data-act="ldday" data-i="${i}" aria-pressed="${i in E.d}" ${i in E.lok ? 'disabled aria-disabled="true" style="opacity:.45"' : ''}>${nm}</button>
      ${i in E.d ? `<input type="time" data-ld="${i}" value="${esc(E.d[i])}" step="300" aria-label="Klukkan, ${nm}">` : `<button class="chip" data-act="ldlok" data-i="${i}" aria-pressed="${i in E.lok}" aria-label="${i in E.lok ? 'Opna' : 'Loka'} ${nm}">${i in E.lok ? 'Lokað' : 'Loka'}</button>`}</div>
      ${i in E.lok ? `<input class="text" data-ldlok="${i}" value="${esc(E.lok[i])}" maxlength="60" placeholder="Skýring, t.d. Ferðadagur" aria-label="Skýring á lokun, ${nm}" style="width:100%;height:44px;margin-top:4px">` : ''}`).join('')}
    <div class="sub" style="margin-top:10px">${n ? dgr(n).replace(/ dag.*/, '') + '× í viku' : 'Enginn dagur valinn'}${nl ? ` · lokað: ${Object.keys(E.lok).sort().map(i => WD[+i]).join(', ')}` : ''}${pn?.dags ? ` · planið er með ${aef(pn.n)} þessa viku` : ''}</div>
    <div class="row" style="gap:8px;margin-top:10px"><button class="btn primary grow" data-act="ldsave">Vista</button><button class="btn" data-act="ldcancel">Hætta við</button></div>
    ${til ? `<button class="linkbtn" style="margin-top:12px;min-height:44px" data-act="ldoff">Taka dagana af þessari viku</button>` : ''}</div>`;
}
function liftChangesCard() {         // Innsent hjá þjálfara: hver breytti lyftingatímunum sínum og í hvað
  if (!ST.cloud) return '';
  if (ui.ltCh === undefined) { ui.ltCh = null; sky.liftChanges().then(x => { ui.ltCh = x; if (S.mode === 'coach') render(); }).catch(() => { ui.ltCh = []; }); }
  const C = ui.ltCh || [], nw = C.filter(c => c.oskodad).length; if (!C.length) return '';
  return `<h2 class="h">Lyftingatímar${nw ? ` <span class="tag warn">${nw} ${nw === 1 ? 'ný breyting' : 'nýjar breytingar'}</span>` : ''}</h2>
    <div class="card"><ul class="list">${C.slice(0, nw ? Math.max(nw, 5) : 5).map(c => `<li><div class="row between"><b>${esc(c.nafn)}</b><span class="sub">${dstr(String(c.timi).slice(0, 10))}</span></div>
      <div class="sub">${c.haett ? 'Hætti við breytingu. Gildir áfram: ' : c.fra ? `<b>Frá ${esc(ltFraTxt(String(c.fra)))}.</b>: ` : ''}${esc(ltText(c.nytt))}${c.fyrra ? ` <span style="opacity:.7">(${c.haett ? 'ætlaði' : c.fra ? 'fram að því' : 'áður'}: ${esc(ltText(c.fyrra))})</span>` : ''}</div></li>`).join('')}</ul>
      ${nw ? '<button class="btn small" style="margin-top:10px" data-act="ltseen">Merkja skoðað</button>' : ''}</div>`;
}
function remCalc() {
  if (!fid('aminningar')) return null;
  const today = iso(new Date()), m = monday(new Date()), wk = wkPlan(), out = [], own = cur().bjjOwn, hle = pauseOf(S.plan);   // í lyftingahléi fara engar áminningar um lyftingar út
  for (const d of Object.keys(HATID).filter(x => x >= today).sort()) {
    const dt = new Date(d + 'T12:00'), i = Math.round((dt - m) / 864e5), H = HATID[d], we = [0, 6].includes(dt.getDay());
    for (const k of (i < 7 ? wk[i] || '' : H)) {
      if (k === 'l') { if (!hle || (!hle.opid && d > hle.until)) out.push({ d, k, t: H.includes('c') ? (we ? '13:00' : '15:00') : (we ? '12:30' : '14:30') }); }
      else if (k === 'c') out.push({ d, k, t: H.includes('l') ? (we ? '12:30' : '14:30') : (we ? '12:00' : '14:00') });
      else if (k === 'g') { for (const B of [own, own?.only ? null : S.bjj]) { const x = B?.sessions?.find(q => q.date === d); if (x) { out.push({ d, k, t: we ? '10:00' : '12:00', g: [bjjId(B), sCode(x)] }); break; } } }
    }
  }
  const LW = {};   // utan sérstakra tímabila: lyftingadagar hverrar viku (ltWeek), tvær vikur fram í tímann. Aldrei fleiri en æfingarnar í planinu
  for (let i = 0; i < 14; i++) { const dt = addDays(new Date(), i), d = iso(dt), wd = (dt.getDay() + 6) % 7, mm = monday(dt), t = (LW[iso(mm)] ||= ltWeek(cur(), mm)).d[wd], j = Math.round((new Date(d + 'T12:00') - m) / 864e5); if (ltLocked(d)) continue;
    if (t && (!hle || (!hle.opid && d > hle.until))) out.push({ d, k: 'l', t });
    if (ALM.c.includes(wd) && condOf() && (j > 6 || (wk[j] || '').includes('c'))) out.push({ d, k: 'c', t: ALM.ct }); }   // glíma: engin áminning, appið veit ekki hver mætti
  return out.length ? out : null;
}
function remSync() { if (!ST.cloud || ST.gate || acting() || !ST.athletes?.length || !Array.isArray(LD) || !LP) return; try { const r = remCalc(); if (JSON.stringify(r) !== JSON.stringify(cur().reminders || null)) { cur().reminders = r; persist(); } } catch (e) { console.error(e); } }
const pushCan = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const pushIsOn = () => pushCan() && Notification.permission === 'granted' && localStorage.getItem('gfk-push') === ST.me;
function pushCard() {                // undir Ég: kveikja og slökkva á áminningum í þessu tæki
  if (!ST.cloud || acting()) return '';
  const on = pushIsOn();
  return `<div class="card"><div class="row between"><h2>Áminningar í símann</h2>${pushCan() ? `<button class="btn small" data-act="${on ? 'pushoff' : 'pushon'}">${on ? 'Slökkva' : 'Kveikja'}</button>` : ''}</div>
    <div class="sub">${!pushCan() ? 'Settu appið á heimaskjáinn til að fá áminningar: í Safari, ýttu á Deila og svo „Bæta við heimaskjá“. Opnaðu appið þaðan og komdu aftur hingað.'
      : on ? 'Kveikt í þessu tæki. Þú færð áminningu hálftíma eftir að æfing byrjar ef þú hefur ekki opnað hana. <button class="linkbtn" data-act="pushtest">Senda prufu</button>'
      : 'Fáðu áminningu hálftíma eftir að æfing byrjar ef þú hefur ekki opnað hana.'}</div></div>`;
}
async function pushOn() {
  try {
    if ((await Notification.requestPermission()) !== 'granted') return toast('Tilkynningar eru ekki leyfðar í þessu tæki. Leyfðu þær í stillingum símans.');
    const reg = await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready;
    const key = await sky.pushKey(); if (!key) return toast('Sendingar eru ekki tilbúnar enn');
    const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/')), bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
    const old = await reg.pushManager.getSubscription(); if (old) await old.unsubscribe().catch(() => {});
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
    await sky.pushSave(sub.toJSON()); localStorage.setItem('gfk-push', ST.me); toast('Kveikt á áminningum'); render();
  } catch (e) { console.error(e); toast('Tókst ekki að kveikja á áminningum'); }
}
async function pushOff() {
  try { const reg = await navigator.serviceWorker.getRegistration(), sub = await reg?.pushManager.getSubscription();
    if (sub) { await sky.pushRemove(sub.endpoint).catch(() => {}); await sub.unsubscribe(); } } catch (e) { console.error(e); }
  localStorage.removeItem('gfk-push'); toast('Slökkt á áminningum'); render();
}
function wkDefault() {
  const m = monday(new Date()), a0 = iso(m), a1 = iso(addDays(m, 7)), d = {}, add = (i, k) => { if (!(d[i] || '').includes(k)) d[i] = (d[i] || '') + k; };
  const wkOf = X => X?.start && X.weeks ? X.weeks[Math.round((m - monOf(X.start)) / 6048e5)] : null, C = condOf();
  const done = C ? condDone() : null, cw = wkOf(C) || (C && !C.start ? C.weeks?.find(w => w.days.some(x => !done.has(x.id))) : null);   // ódagsett þolprógram: það sem er eftir af vikunni sem er í gangi
  const nl = Math.min(7, wkOf(S.plan)?.days.length || 0), nc = Math.min(7, (C?.start ? cw?.days.length : cw?.days.filter(x => !done.has(x.id)).length) || 0);
  const H = [0, 1, 2, 3, 4, 5, 6].map(i => HATID[iso(addDays(m, i))] || ''), hd = k => [0, 1, 2, 3, 4, 5, 6].filter(i => H[i].includes(k));
  if (cur().profile.elite && H.some(Boolean)) {   // dagarnir koma úr hátíðardagskránni; fjöldinn úr plani iðkandans
    hd('g').forEach(i => add(i, 'g'));
    [...hd('l'), ...[2, 5, 6, 0, 1, 3, 4].filter(i => !H[i].includes('l'))].slice(0, nl).forEach(i => add(i, 'l'));
    [...hd('c'), ...WK_C.filter(i => !H[i].includes('c'))].slice(0, nc).forEach(i => add(i, 'c'));
  } else {
    Object.keys(ltWeek(cur(), m).d).forEach(i => add(+i, 'l'));   // dagar frá þjálfara, annars föstu dagar iðkandans, aldrei fleiri en æfingarnar í planinu
    if (cur().profile.elite) {   // almenna starfið (Eiður 15.12.2026): þol mán., mið. og fös. kl. 18–19; glíma 9–13 og 14–17 ára samkvæmt Abler
      [...ALM.c, ...WK_C.filter(i => !ALM.c.includes(i))].slice(0, nc).forEach(i => add(i, 'c'));
      Object.keys(ALM.g).forEach(i => add(+i, 'g'));
    } else [...WK_C.filter(i => !d[i]), ...WK_C.filter(i => d[i])].slice(0, nc).forEach(i => add(i, 'c'));
  }
  const own = cur().bjjOwn;
  for (const B of [own, own?.only ? null : S.bjj]) (B?.sessions || []).forEach(x => { if (x.date >= a0 && x.date < a1) add(Math.round((new Date(x.date + 'T12:00') - m) / 864e5), 'g'); });
  for (const i in d) d[i] = [...d[i]].sort((a, b) => 'gcl'.indexOf(a) - 'gcl'.indexOf(b)).join('');   // röð dagsins: glíma, hjól, lyftingar
  return d;
}
const wkHatid = m => !!cur().profile.elite && [0, 1, 2, 3, 4, 5, 6].some(i => HATID[iso(addDays(m, i))]);
const wkCoach = () => { const m = monday(new Date()); return !wkHatid(m) && ltWeek(cur(), m).hver === 'thjalfari'; };   // þjálfari valdi lyftingadagana í þessari viku
const wkPlan = () => { const p = cur().weekPlan, m = monday(new Date()); if (!(p?.vika === iso(m) && Object.values(p.d || {}).some(Boolean))) return wkDefault();
  if (wkHatid(m)) return p.d;
  const L = ltWeek(cur(), m), nl = Object.values(p.d).join('').split('l').length - 1;
  if (L.hver === 'thjalfari') { const d = {}; for (let i = 0; i < 7; i++) { const v = (p.d[i] || '').replace(/l/g, '') + (i in L.d ? 'l' : ''); if (v) d[i] = [...v].sort((a, b) => 'gcl'.indexOf(a) - 'gcl'.indexOf(b)).join(''); } return d; }   // dagar þjálfara gilda þótt iðkandinn hafi fært til
  return L.dags && nl > L.n ? wkDefault() : p.d; };   // eldri uppsetning með fleiri lyftingadaga en æfingarnar í planinu víkur
// Glímumæting er ekki skráð í appinu, svo liðin glíma er ekki merkt sem „ekki tekin“.
function weekStrip() {               // vikan mín: punktur fyrir hverja æfingu dagsins, fylltur þegar hún er skráð. Orðin standa í dagsspjaldinu fyrir neðan (dayPanel).
  const m = monday(new Date()), today = iso(new Date()), sel = ui.wkDay ?? (new Date().getDay() + 6) % 7;
  return `<div class="wkstrip">${WD.map((d, i) => { const dt = iso(addDays(m, i)), L = dayItems(dt), L5 = L.slice(0, 4);
    return `<button data-act="wkday" data-i="${i}" class="${dt === today ? 'today' : ''}" aria-pressed="${sel === i}" aria-label="${WDL[i]} ${+dt.slice(8)}: ${esc(L.map(x => x.name + ' ' + x.txt).join(', ')) || 'ekkert á dagskrá'}"><span>${d}</span><b>${+dt.slice(8)}</b><em>${L5.map(x => `<i class="${x.k}${x.st === 'done' ? '' : x.st === 'miss' ? ' plan miss' : ' plan'}"></i>`).join('')}</em></button>`; }).join('')}</div>`;
}
const KIND_N = { l: 'Lyftingar', c: 'Þol', g: 'Glíma' }, missK = x => ({ Lyftingar: 'l', 'Þolæfingar': 'c', 'Glíma': 'g' })[kindTxt(x.kind)] || null;
function dayItems(dt) {              // allt sem tilheyrir deginum: það sem er skráð, svo það sem er eftir af áætlun vikunnar
  const today = iso(new Date()), m = monday(new Date()), i = Math.round((new Date(dt + 'T12:00') - m) / 864e5), out = [];
  const left = i >= 0 && i < 7 ? [...(wkPlan()[i] || '')] : [], drop = k => { const j = left.indexOf(k); if (j >= 0) left.splice(j, 1); };
  for (const x of [...S.sessions, ...bjjLog()].filter(x => x.date === dt)) {
    if (x.skipped) { const k = missK(x); if (k) drop(k); out.push({ k: k || 'l', st: 'miss', name: 'Komst ekki', txt: kindTxt(x.kind) || '', id: x.id }); continue; }
    const k = x.glima ? 'g' : x.cond ? 'c' : 'l'; drop(k);
    out.push({ k, st: 'done', name: logName(x), txt: 'búin', id: x.glima ? null : x.id }); }
  if (left.includes('l') && S.plan?.weeks?.length && iHlei(S.plan, dt)) drop('l');   // lyftingar í hléi: ekki á dagskrá og ekki „ekki skráð“
  for (const k of left) out.push({ k, st: dt < today && k !== 'g' ? 'miss' : 'plan', name: KIND_N[k], txt: dt >= today ? 'á dagskrá' : k === 'g' ? 'ekki merkt' : 'ekki skráð', open: dt < today && k !== 'g' ? 'miss' : dt === today ? 'go' : null });   // glímumæting er ekki skráð í appinu, svo liðin glíma telst ekki „ekki skráð“
  return out;
}
function dayPanel(dt) {              // dagurinn í orðum. Skráð æfing opnast, æfing dagsins fer í prógrammið og gleymd æfing í fjarveru
  const L = dayItems(dt), m = monday(new Date()), i = Math.round((new Date(dt + 'T12:00') - m) / 864e5), inWk = i >= 0 && i < 7, today = dt === iso(new Date());
  const row = x => { const inn = `<i class="${x.k}${x.st === 'done' ? '' : ' ' + x.st}"></i><span class="grow">${esc(x.name)}</span><span class="sub">${esc(x.txt)}</span>`;
    const a = x.id ? `data-act="fbopen" data-id="${esc(x.id)}"` : x.open === 'go' ? `data-act="wkgo" data-k="${x.k}"` : x.open === 'miss' ? `data-act="missgo" data-k="${x.k}" data-d="${dt}"` : '';
    return a ? `<button class="dayrow" ${a}>${inn}<span class="lgarrow" aria-hidden="true">›</span></button>` : `<div class="dayrow">${inn}</div>`; };
  return `<div class="daybox"><div class="row between"><b>${today ? 'Í dag' : esc(WDL[(new Date(dt + 'T12:00').getDay() + 6) % 7]) + ' ' + dstr(dt)}</b>${inWk && !ui.calOpen ? `<button class="linkbtn" data-act="wkedit" aria-expanded="${!!ui.wkEdit}">${ui.wkEdit ? 'Lokið' : 'Breyta degi'}</button>` : ''}</div>
    ${inWk && !ui.calOpen && ui.wkEdit ? `<div class="wkpick">${WKK.map(([k, t]) => `<button class="chip" data-act="wkset" data-k="${k}" aria-pressed="${(wkPlan()[i] || '').includes(k)}">${t}</button>`).join('')}</div>` : L.map(row).join('') || `<div class="sub dayrow">${dt > iso(new Date()) || today ? 'Ekkert á dagskrá' : 'Engin æfing skráð'}</div>`}
    ${today && tekkToday() && !ui.tekk ? tekkCard() : ''}</div>`;
}
// Stöðutékk: þrjár spurningar á viku (1–5). Geymt á iðkandanum; aðeins hann og þjálfari sjá svörin.
const TEKK = [['svefn', 'Svefn í nótt', 'slæmur', 'góður'], ['orka', 'Orka í dag', 'lítil', 'mikil'], ['eymsli', 'Eymsli eða verkir', 'engin', 'mikil']];
const tekkToday = () => (cur().checkins || []).find(c => c.dags === iso(new Date())) || null;   // heilsutékk dagsins; eldri vikuleg svör eru með „vika“ í stað „dags“
const tekkQs = v => TEKK.map(([k, l, a, b]) => `<div class="tq"><span class="sub">${l}</span><div class="topts" role="group" aria-label="${l}">${[1, 2, 3, 4, 5].map(n => `<button data-act="tekk" data-k="${k}" data-n="${n}" aria-pressed="${v[k] === n}">${n}</button>`).join('')}</div><div class="tends"><span>${a}</span><span>${b}</span></div></div>`).join('');
const tekkNeed = () => !ST.gate && S.mode !== 'coach' && !acting() && fid('heilsutekk') && !tekkToday();   // iðkandi svarar einu sinni á dag áður en appið opnast
function tekkGate() {
  return head('Heilsutékk', dateTxt(iso(new Date()))) + `<div class="card tekk"><div class="row between"><b>Hvernig ertu í dag?</b><span class="sub">aðeins þjálfarinn sér</span></div>
    <div class="sub" style="margin-top:4px">Þrjár spurningar, einu sinni á dag. Appið opnast þegar þú hefur svarað.</div>${tekkQs(ui.tekk || {})}</div>`;
}
const rpeRow = v => `<div class="tq rpebox" id="rpebox"><span class="sub">Hversu erfið var æfingin? (RPE)</span><div class="topts ten" role="group" aria-label="Hversu erfið var æfingin, 1 til 10">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<button data-act="rpe" data-n="${n}" aria-pressed="${v === n}">${n}</button>`).join('')}</div><div class="tends"><span>mjög létt</span><span>allt út</span></div></div>`;
// Erfiðleiki (18.12.2026): spurt í glugga þegar ýtt er á „Ljúka æfingu“, ekki í reit innan um tölurnar.
// RPE_PICK: undefined = ekki spurt enn · tala = valið · null = þjálfari í iðkendasýn sleppti.
let RPE_PICK;
function rpeDlg(btn, set) {
  document.getElementById('rpedlg')?.remove();
  const el = document.createElement('dialog'); el.id = 'rpedlg'; el.className = 'rpedlg'; el.setAttribute('aria-labelledby', 'rpedlgh');
  el.innerHTML = `<h3 id="rpedlgh" tabindex="-1" autofocus style="outline:0">Hversu erfið var æfingin?</h3><div class="sub">1 = mjög létt · 10 = allt út</div>
    <div class="topts" role="group" aria-label="Hversu erfið var æfingin, 1 til 10">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<button type="button" data-rpepick="${n}">${n}</button>`).join('')}</div>
    <div class="rpex"><button type="button" class="linkbtn" data-rpepick="back">Til baka</button>${acting() ? '<button type="button" class="linkbtn" data-rpepick="skip">Sleppa</button>' : ''}</div>`;
  el.addEventListener('close', () => el.remove());
  el.addEventListener('click', ev => {
    if (ev.target === el) return el.close();                 // smellt utan við gluggann
    const b = ev.target.closest('[data-rpepick]'); if (!b) return;
    const v = b.dataset.rpepick; el.close(); if (v === 'back') return;
    const n = v === 'skip' ? null : +v; RPE_PICK = n; set?.(n);
    if (btn?.isConnected) btn.click(); else RPE_PICK = undefined;
  });
  document.body.appendChild(el); el.showModal();
}
const tekkTxt = c => TEKK.map(([k, l]) => `${l.split(' ')[0].toLowerCase()} ${c[k]}`).join(' · ');
function tekkCard() {
  if (S.mode === 'coach' || !fid('heilsutekk')) return '';
  const have = tekkToday();
  if (have && !ui.tekk) return `<div class="row between tekkdone"><span class="sub">Heilsutékk ✓ ${esc(tekkTxt(have))}</span>${acting() ? '' : '<button class="linkbtn" data-act="tekkedit">Breyta</button>'}</div>`;
  if (acting()) return '';
  const v = ui.tekk || {};
  return `<div class="card tekk"><div class="row between"><b>Hvernig ertu í dag?</b><span class="sub">aðeins þjálfarinn sér</span></div>${tekkQs(v)}</div>`;
}
// Hópurinn: ein tala fyrir Afrekshópinn þessa viku, án nafna. Sótt úr skýinu (fallið hopur_vikan).
const TEAM = {};   // hópur → undefined: ósótt · null: í sókn eða ekki í boði · { alls, virkir, aefingar, lyftingar, thol }
const loadTeam = g => { TEAM[g] = null; (sky.teamWeekOf ? sky.teamWeekOf(g) : Promise.resolve(null)).then(x => { TEAM[g] = x || null; render(); }).catch(() => { TEAM[g] = null; }); };
function teamRow() {                 // ein lína á hvern hóp iðkandans í vikuspjaldinu, án nafna
  if (!ST.cloud) return '';
  return myGroups().filter(g => fidOn(g, 'hoplina')).map(g => { if (TEAM[g] === undefined) loadTeam(g);
    const t = TEAM[g]; return !t || !t.alls ? '' : `<div class="row between"><b>${esc(g === 'Afrekshópur' ? 'Afrekshópurinn' : g)}</b><span class="sub"><i class="wkcd">${t.virkir}</i>/${t.alls} hafa æft í vikunni</span></div>`; }).join('');
}
// Áætlað á móti kláruðu: hver almanaksvika ber saman fjölda æfinga í planinu (lyftingar + þol) og fjölda skráðra æfinga þá viku.
// Ástæðan skiptir ekki máli: „komst ekki“ telst ekki klárað. Vikur áður en iðkandinn byrjaði að skrá eru ekki dæmdar.
function follow(a, n = 8) {
  const P = a.plan, C = a.cond || (!ST.cloud ? DEMO_COND : null), L = a.sessions.filter(x => !x.skipped), first = L.reduce((m, x) => x.date < m ? x.date : m, '9'), m0 = monday(new Date()), bef = new Set(condChain(condNow(C)).flatMap(x => x.before || []));
  const wkOf = (X, m) => X?.start && X.weeks ? X.weeks[Math.round((m - monOf(X.start)) / 6048e5)] : null;
  return Array.from({ length: n }, (_, k) => { const m = addDays(m0, -7 * (n - 1 - k)), a0 = iso(m), a1 = iso(addDays(m, 7)), W = L.filter(x => x.date >= a0 && x.date < a1);
    const lw = wkOf(P, m), cw = wkOf(condAt(C, m), m), lp0 = lw?.days.length || 0, cp = cw?.days.length || 0, fri = [0, 1, 2, 3, 4, 5, 6].filter(i => !iHlei(P, iso(addDays(m, i)))).length;
    const ld = W.filter(x => !x.cond && !x.aux).length, lp = fri === 7 ? lp0 : Math.max(Math.min(ld, lp0), Math.floor(lp0 * fri / 7)),   // dagar í lyftingahléi dragast frá áætluninni
      cd = W.filter(x => x.cond).length + (cw?.days.filter(d => bef.has(d.id)).length || 0);
    const plan = lp + cp, done = Math.min(ld, lp) + Math.min(cd, cp), now = k === n - 1;
    return { mon: a0, plan, done, now, short: !now && (!L.length || a1 > first) && done < plan ? plan - done : 0 }; });
}
function followCard(a) {
  const F = follow(a), mx = Math.max(...F.map(x => x.plan)), miss = F.reduce((n, x) => n + x.short, 0);
  if (!mx) return '';
  return `<div class="card follow"><div class="row between"><b>Áætlað og klárað</b><span class="sub">${miss ? `<em>${miss}</em> ${miss === 1 ? 'æfing' : 'æfingar'} vantaði` : 'síðustu 8 vikur'}</span></div>
    <div class="fbars">${F.map(x => `<div class="${x.short ? 'short' : ''} ${x.now ? 'now' : ''}" aria-label="Vikan ${dstr(x.mon)}: ${x.done} af ${x.plan} æfingum">
      <span class="fb" style="height:${x.plan ? Math.round(14 + 50 * x.plan / mx) : 2}px"><i style="height:${x.plan ? Math.round(100 * x.done / x.plan) : 0}%"></i></span><b>${x.plan ? `${x.done}/${x.plan}` : '–'}</b><span>${+x.mon.slice(8)}.${+x.mon.slice(5, 7)}.</span></div>`).join('')}</div></div>`;
}
function weekCard() {                // dagbók: vikan, eða allur mánuðurinn, og undir henni dagurinn sem er valinn
  const day = ui.calOpen ? ui.calDay || iso(new Date()) : iso(addDays(monday(new Date()), ui.wkDay ?? (new Date().getDay() + 6) % 7)), ym = ui.calYm || iso(new Date()).slice(0, 7);
  return `<div class="card comps${ui.calOpen ? ' cal' : ''}"${ui.calOpen ? ` id="logcal" data-ym="${ym}"` : ''}><div class="row between wkhead"><b>${ui.calOpen ? 'Dagatal' : 'Vikan mín'}</b><button class="linkbtn" data-act="caltoggle" data-v="${ui.calOpen ? '' : '1'}">${ui.calOpen ? 'Sýna viku' : 'Sýna mánuð'}</button></div>
    ${ui.calOpen ? calHtml(ym, day, false) : weekStrip()}${dayPanel(day)}</div>`;
}
function statusCard() {              // framfarir: hvar ég er í prógrömmunum, mótin fram undan og hópurinn
  const rows = [], road = !!roadCard();
  if (S.plan?.weeks?.length && !road) { const nx = nextDay()?.id, x = byProgWeek(progWeeks()).find(x => x.w.days.some(d => d.id === nx));
    if (x) rows.push([x.name || S.plan.title, x.pw ? 'vika ' + x.pw : '']); }
  const C = condOf();
  if (C?.weeks?.length) { const done = condDone(), w = C.weeks.find(w => w.days.some(d => !done.has(d.id)));
    if (w) rows.push([C.title.split(' · ')[0], 'vika ' + w.n]); }
  const html = rows.map(([n, v]) => `<div class="row between"><b>${esc(n)}</b><span class="sub">${esc(v)}</span></div>`).join('') + compRows() + teamRow();
  return html ? `<div class="card comps">${html}</div>` : '';
}
function compNext() {                // næsta mót, ein lína undir fyrirsögninni
  const P = S.plan || {}, C = condOf(), t = iso(new Date()), c = [...(P.comps?.length ? P.comps : P.comp ? [P.comp] : []), ...(C?.comp ? [C.comp] : [])].filter(c => c?.date >= t).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!c) return ''; const n = Math.round((monOf(c.date) - monOf(t)) / 6048e5);
  return `${c.name || 'Mót'} ${n ? `eftir ${n} ${n === 1 ? 'viku' : 'vikur'}` : 'í þessari viku'}`;
}
function roadGoal() {                // síðasta mótið í lyftingaplaninu sem er fram undan: það sem „Leiðin að mótinu“ stefnir á
  const P = S.plan, today = iso(new Date());
  if (!P?.weeks?.length || new Set(progWeeks().filter(r => r.w.days.length).map(r => r.blk)).size < 2) return null;
  return (P.comps?.length ? P.comps : P.comp ? [P.comp] : []).filter(c => c?.date && c.date >= today).sort((a, b) => a.date.localeCompare(b.date)).pop() || null;
}
function roadCard() {                // dagbók: leiðin að mótinu. Ein stika yfir allt lyftingaplanið, skipt eftir prógrömmum, fyllt að næstu æfingu
  if (!S.plan?.weeks?.length) return '';
  const rows = progWeeks(), ni = nextIndex(), nd = nextDay(), B = []; let at = 0;
  rows.forEach(r => { const n = r.w.days.length; if (!n) return; const b = B[B.length - 1];
    if (b && b.blk === r.blk) b.len += n; else B.push({ blk: r.blk, name: r.name || S.plan.title, start: at, len: n }); at += n; });
  if (B.length < 2) return '';
  const today = iso(new Date()), goal = roadGoal(), n = goal ? Math.round((monOf(goal.date) - monOf(today)) / 6048e5) : 0;
  const st = b => ni >= b.start + b.len ? 'past' : ni >= b.start ? 'cur' : '';
  return `<div class="card road"><div class="row between"><b>Leiðin að mótinu</b>${goal ? `<span class="sub">${esc(goal.name || 'Mót')} · ${n ? `<i class="wkcd">${n}</i> ${n === 1 ? 'vika' : 'vikur'}` : 'mótsvika'}</span>` : ''}</div>
    <div class="roadbar" role="img" aria-label="${at ? Math.round(100 * Math.min(ni, at) / at) : 0} % af planinu búið">${B.map(b => `<i style="flex:${b.len}"><u style="width:${Math.round(100 * Math.max(0, Math.min(1, (ni - b.start) / b.len)))}%"></u></i>`).join('')}</div>
    ${B.map(b => { const k = st(b), v = k === 'cur' && vdOf(nd) ? ` · vika ${vdOf(nd)[0]}` : '';
      return `<div class="row between roadstep ${k}"><span><i class="pin"></i>${esc(b.name)}${v}</span><span class="sub">${k === 'past' ? 'búið' : k === 'cur' ? 'núna' : b.len + (b.len === 1 ? ' æfing' : ' æfingar')}</span></div>`; }).join('')}</div>`;
}
// Stigatafla (17.12.2026): iðkandinn borinn saman við hópinn sinn í mörgum mælikvörðum. Samtölurnar koma úr skýinu (fallið stigatafla); æfingar annarra sjást ekki.
const SB = {};   // lykill → undefined: ósótt · null: í sókn · false: tókst ekki · { hopur, folk }
const SB_M = [['aefingar', 'Æfingar skráðar'], ['lyftingar', 'Lyftingaæfingar'], ['thol', 'Þolæfingar'], ['glima', 'Glímuæfingar hakaðar'], ['vikur', 'Vikur í röð með æfingu'],
  ['magn', 'Lyft magn'], ['met', 'Ný met'], ['baeting', 'Bæting í lyftum'], ['styrkur', 'Hnébeygja á móti líkamsþyngd'], ['horft', 'Myndbönd horfð'], ['upptokur', 'Upptökur sendar'], ['tekk', 'Heilsutékk svarað']];
const sbGroups = () => ST.cloud && sky.scoreboard ? myGroups().filter(g => fidOn(g, 'stigatafla')) : [];
const sbVal = (m, k, per) => k === 'styrkur' ? m.styrkur : m.tolur?.[per]?.[k] ?? null;
const sbFmt = (k, v) => v == null ? '–' : k === 'magn' ? (v >= 1000 ? fmt(Math.round(v / 100) / 10) + ' t' : fmt(v) + ' kg') : k === 'baeting' ? (v > 0 ? '+' : '') + fmt(v) + ' %' : k === 'styrkur' ? fmt(v) + '×' : k === 'stig' ? fmt(v) + ' stig' : fmt(v);
function sbRank(folk, k, per) {      // röð í einum mælikvarða. Jafnir deila sæti. Stig: fjöldi í hópnum mínus sætið plús einn; núll eða engin gögn gefa ekkert stig.
  const rows = folk.map(m => ({ m, v: per === 'max' ? m.maxes?.[k] ?? null : per === 'rel' ? m.rel?.[k] ?? null : k === 'stig' ? m._stig : sbVal(m, k, per) }));
  rows.forEach(r => { r.has = r.v != null && (k === 'baeting' || r.v > 0); r.nr = r.has ? 1 + rows.filter(o => o.v != null && o.v > r.v).length : null; r.pts = r.has ? folk.length - r.nr + 1 : 0; });
  return rows.sort((a, b) => (a.nr ?? 1e9) - (b.nr ?? 1e9) || abc(a.m.nafn, b.m.nafn));
}
function viewScore() {
  const groups = sbGroups(), g = groups.includes(ui.sbGroup) ? ui.sbGroup : groups[0], per = ui.sbPer === 'alls' ? 'alls' : 'd30', key = g + '|' + cur().id;
  if (SB[key] === undefined) { SB[key] = null; sky.scoreboard(g, acting() ? cur().id : null).then(x => { SB[key] = x || false; render(); }).catch(e => { console.error(e); SB[key] = false; render(); }); }
  const d = SB[key];
  const lyft = ui.sbView === 'lyftur';   // einfaldur samanburður á max-tölum (18.12.2026), við hlið stiganna
  const top = (groups.length > 1 ? `<div class="chips" role="group" aria-label="Velja hóp">${groups.map(x => `<button class="chip" data-act="sbgrp" data-v="${esc(x)}" aria-pressed="${x === g}">${esc(x)}</button>`).join('')}</div>` : '') +
    `<div class="seg sbper" role="group" aria-label="Velja samanburð"><button data-act="sbview" data-v="stig" aria-pressed="${!lyft}">Stig</button><button data-act="sbview" data-v="lyftur" aria-pressed="${lyft}">Lyftur</button></div>` +
    (lyft ? '' : `<div class="seg sbper" role="group" aria-label="Tímabil"><button data-act="sbper" data-v="d30" aria-pressed="${per === 'd30'}">Síðustu 30 dagar</button><button data-act="sbper" data-v="alls" aria-pressed="${per === 'alls'}">Frá upphafi</button></div>`);
  if (!d) return top + `<div class="card sub">${d === false ? 'Tókst ekki að sækja stigatöfluna. Athugaðu netið og reyndu aftur.' : 'Sæki stigatöfluna…'}</div>`;
  const folk = d.folk || [], who = folk.find(m => m.nafn === ui.sbWho) || folk.find(m => m.eg) || null;   // sá sem er skoðaður: smellt á nafn í röðinni, annars iðkandinn sjálfur
  const whoH = (t, n, f) => `<h2 class="h" id="sbwho">${who?.eg ? t : f + ' – ' + esc(who?.nafn || '')} <span class="hn">${n}</span></h2>${who && !who.eg && folk.some(m => m.eg) ? '<button class="linkbtn" data-act="sbwho" data-v="" style="padding:0;margin:-4px 0 8px">Sýna mína stöðu</button>' : ''}`;
  if (lyft) {   // max-tala hvers í hverri lyftu, þyngst efst. Lyftur í stafrófsröð.
    const keys = [...new Set(folk.flatMap(m => Object.keys(m.maxes || {})))].filter(k => !/þyngd/i.test(k) && !hradi(k)).sort(abc), rel = ui.sbRel === true, R = Object.fromEntries(keys.map(k => [k, sbRank(folk, k, rel ? 'rel' : 'max')]));
    if (!keys.length) return top + '<div class="card"><h2>Engar max-tölur enn</h2><div class="sub">Samanburðurinn birtist þegar max-tölur eru skráðar í hópnum.</div></div>';
    const eg = k => R[k].find(r => r.m === who), sel = keys.includes(ui.sbLift) ? ui.sbLift : keys.find(k => eg(k)?.has) || keys[0], kg = v => v == null ? '–' : fmt(v) + ' kg', rx = v => v == null ? '–' : fmt(v) + '×', both = (m, k) => rel ? [rx(m.rel?.[k]), kg(m.maxes?.[k])] : [kg(m.maxes?.[k]), rx(m.rel?.[k])];
    return top + `<div class="seg sbper" role="group" aria-label="Absolute eða relative max"><button data-act="sbrel" data-v="" aria-pressed="${!rel}">Absolute max</button><button data-act="sbrel" data-v="1" aria-pressed="${rel}">Relative max</button></div>
      <div class="card"><div class="row between"><h2 class="cap">${esc(sel)}</h2><span class="sub">${esc(g)} · ${rel ? 'max ÷ líkamsþyngd' : 'max í kg'}</span></div>
      <ol class="list sblist">${R[sel].map(r => `<li class="row between sbp${r.m.eg ? ' eg' : ''}${r.m === who ? ' sel' : ''}" data-act="sbwho" data-v="${esc(r.m.nafn)}" role="button" tabindex="0" aria-pressed="${r.m === who}"><span class="sbn"><i class="sbnr">${r.nr ?? '–'}</i>${esc(r.m.nafn)}</span><span class="sbv"><b>${both(r.m, sel)[0]}</b><span class="sub">${both(r.m, sel)[1]}</span></span></li>`).join('')}</ol>
      <div class="sub" style="margin-top:8px">Relative max er max-talan deilt með síðustu skráðu líkamsþyngd. „–“ þýðir að þyngd eða max vantar.</div></div>
      ${whoH('Lyfturnar þínar', 'max og sæti', 'Lyftur')}<div class="card"><ul class="list sbmine">${keys.map(k => { const r = eg(k), n = R[k].filter(x => x.has).length;
        return `<li><button class="sbmet" data-act="sblift" data-v="${esc(k)}" aria-pressed="${k === sel}"><span class="cap">${esc(k)}</span><span class="sub">${who && (who.maxes?.[k] != null) ? kg(who.maxes[k]) + ' · ' + rx(who.rel?.[k]) : n + ' með max'}</span><b>${r?.nr ? r.nr + '.' : '–'}</b></button></li>`; }).join('')}</ul></div>`;
  }
  const ranks = Object.fromEntries(SB_M.map(([k]) => [k, sbRank(folk, k, per)]));
  folk.forEach(m => { m._stig = SB_M.reduce((n, [k]) => n + ranks[k].find(r => r.m === m).pts, 0); });
  ranks.stig = sbRank(folk, 'stig', per);
  const sel = ui.sbMet && ranks[ui.sbMet] ? ui.sbMet : 'stig', label = k => k === 'stig' ? 'Heildarstig' : SB_M.find(x => x[0] === k)[1], me = k => ranks[k].find(r => r.m === who);
  const mine = k => { const r = me(k); return `<li><button class="sbmet" data-act="sbmet" data-v="${k}" aria-pressed="${k === sel}"><span>${label(k)}</span><span class="sub">${r ? sbFmt(k, r.v) : '–'}</span><b>${r?.nr ? r.nr + '.' : '–'}</b></button></li>`; };
  return top + `<div class="card"><div class="row between"><h2>${esc(label(sel))}</h2><span class="sub">${esc(g)}</span></div>
      <ol class="list sblist">${ranks[sel].map(r => `<li class="row between sbp${r.m.eg ? ' eg' : ''}${r.m === who ? ' sel' : ''}" data-act="sbwho" data-v="${esc(r.m.nafn)}" role="button" tabindex="0" aria-pressed="${r.m === who}"><span class="sbn"><i class="sbnr">${r.nr ?? '–'}</i>${esc(r.m.nafn)}</span><b>${sbFmt(sel, r.has || sel === 'stig' ? r.v : r.v ?? null)}</b></li>`).join('')}</ol>
      ${sel === 'stig' ? `<div class="sub" style="margin-top:8px">Stig fást fyrir sæti í hverjum mælikvarða hér fyrir neðan. Efsta sæti gefur ${folk.length} stig.</div>` : ''}</div>
    ${me('stig') ? `${whoH('Staðan þín', 'sæti af ' + folk.length, 'Heildarstig')}<div class="card"><ul class="list sbmine">${mine('stig')}${SB_M.map(([k]) => mine(k)).join('')}</ul></div>` : ''}`;
}
// Glímurecord (18.12.2026): mótsglímur iðkandans úr Smoothcomp. Gögnin koma úr skýinu (fallið glimurecord); iðkandi sér aðeins sínar glímur.
const REC = {};   // auðkenni iðkanda → undefined: ósótt · null: í sókn · false: tókst ekki · { sott, tengt, glimur }
const recOn = () => ST.cloud && !!sky.matchRecord && fid('glimurecord');
function viewRecord() {
  const id = cur().id;
  if (REC[id] === undefined) { REC[id] = null; sky.matchRecord(acting() ? id : null).then(x => { REC[id] = x || false; render(); }).catch(e => { console.error(e); REC[id] = false; render(); }); }
  const d = REC[id];
  if (!d) return `<div class="card sub">${d === false ? 'Tókst ekki að sækja glímurecordið. Athugaðu netið og reyndu aftur.' : 'Sæki glímurecordið…'}</div>`;
  const all = d.glimur || [];
  if (!all.length) return `<div class="card"><h2>Engar mótsglímur enn</h2><div class="sub">${d.tengt ? 'Engar glímur fundust á Smoothcomp. Ef prófíllinn þinn þar er lokaður þarf að opna hann svo glímurnar komi hingað.' : 'Glímurnar þínar af mótum birtast hér þegar þjálfarinn hefur tengt Smoothcomp-prófílinn þinn.'}</div></div>`;
  const yrs = [...new Set(all.map(x => (x.d || '').slice(0, 4)).filter(Boolean))].sort().reverse(), gi = ['gi', 'nogi'].includes(ui.recGi) ? ui.recGi : '', yr = yrs.includes(ui.recYr) ? ui.recYr : '';
  const G = all.filter(x => (!gi || x.gi === gi) && (!yr || (x.d || '').startsWith(yr)));
  const W = G.filter(x => x.r === 'sigur'), L = G.filter(x => x.r === 'tap'), annad = G.length - W.length - L.length, pct = (a, b) => b ? Math.round(100 * a / b) : 0;
  const cnt = (A, f) => { const m = new Map(); A.forEach(x => { const k = f(x); if (k) m.set(k, (m.get(k) || 0) + 1); }); return [...m].sort((a, b) => b[1] - a[1] || abc(a[0], b[0])); };
  const bars = (A, cls) => A.length ? cnt(A, x => x.l || 'óþekkt').map(([k, n]) => `<div class="recbar"><span class="cap">${esc(k)}</span><i><u class="${cls}" style="width:${pct(n, A.length)}%"></u></i><b>${n}</b><span class="sub">${pct(n, A.length)} %</span></div>`).join('') : '<div class="sub">Ekkert enn.</div>';
  const wl = A => `${A.filter(x => x.r === 'sigur').length}–${A.filter(x => x.r === 'tap').length}`, fin = G.filter(x => /^final/i.test(x.u || '')), sub = A => A.filter(x => x.l === 'uppgjöf').length;
  const ev = []; G.forEach(x => { const k = x.m + '|' + (x.d || ''); let e = ev.find(o => o.k === k); if (!e) ev.push(e = { k, m: x.m, d: x.d, g: [] }); e.g.push(x); });
  const opp = cnt(G, x => x.a).filter(o => o[1] > 1).slice(0, 5), fo = ui.recFold ||= {};
  const tag = x => x.r === 'sigur' ? '<span class="tag pr">Sigur</span>' : x.r === 'tap' ? '<span class="tag">Tap</span>' : `<span class="tag">${esc(x.r)}</span>`;
  const seg = (act, cur, O) => `<div class="seg sbper" role="group">${O.map(([v, t]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${cur === v}">${t}</button>`).join('')}</div>`;
  return seg('recgi', gi, [['', 'Allt'], ['gi', 'Gi'], ['nogi', 'No-gi']]) +
    (yrs.length > 1 ? `<div class="chips" role="group" aria-label="Velja ár"><button class="chip" data-act="recyr" data-v="" aria-pressed="${!yr}">Öll ár</button>${yrs.map(y => `<button class="chip" data-act="recyr" data-v="${y}" aria-pressed="${y === yr}">${y}</button>`).join('')}</div>` : '') +
    `<div class="stats"><div class="stat"><b>${W.length}</b><span>${W.length === 1 ? 'sigur' : 'sigrar'}</span></div><div class="stat"><b>${L.length}</b><span>${L.length === 1 ? 'tap' : 'töp'}</span></div><div class="stat"><b>${pct(W.length, W.length + L.length)} %</b><span>sigurhlutfall</span></div></div>
    <div class="sub" style="margin:-6px 0 4px">${G.length} ${G.length === 1 ? 'glíma' : 'glímur'} á ${ev.length} ${ev.length === 1 ? 'móti' : 'mótum'}${annad ? ` · ${annad} án sigurvegara` : ''} · Úr Smoothcomp${d.sott ? ', sótt ' + dstr(String(d.sott).slice(0, 10)) : ''}</div>
    ${G.length ? `<div class="card"><h2>Svona vinnur þú</h2>${bars(W, 'w')}</div>
    <div class="card"><h2>Svona tapar þú</h2>${bars(L, 'l')}</div>
    <div class="card"><h2>Lykiltölur</h2><ul class="list recnum">
      <li class="row between"><span>Sigrar með uppgjöf</span><b>${W.length ? pct(sub(W), W.length) + ' %' : '–'}</b></li>
      <li class="row between"><span>Töp með uppgjöf</span><b>${L.length ? pct(sub(L), L.length) + ' %' : '–'}</b></li>
      <li class="row between"><span>Úrslitaglímur (sigrar–töp)</span><b>${fin.length ? wl(fin) : '–'}</b></li>
      ${gi ? '' : `<li class="row between"><span>Gi (sigrar–töp)</span><b>${wl(G.filter(x => x.gi === 'gi'))}</b></li><li class="row between"><span>No-gi (sigrar–töp)</span><b>${wl(G.filter(x => x.gi === 'nogi'))}</b></li>`}
    </ul></div>
    ${!yr && yrs.length > 1 ? `<div class="card"><h2>Eftir árum</h2><ul class="list recnum">${yrs.map(y => { const A = G.filter(x => (x.d || '').startsWith(y)), w = A.filter(x => x.r === 'sigur').length, l = A.filter(x => x.r === 'tap').length;
      return A.length ? `<li class="row between"><span>${y} <span class="sub">${A.length} ${A.length === 1 ? 'glíma' : 'glímur'}</span></span><b>${w}–${l} <span class="sub">${pct(w, w + l)} %</span></b></li>` : ''; }).join('')}</ul></div>` : ''}
    ${opp.length ? `<div class="card"><h2>Oftast mætt</h2><ul class="list recnum">${opp.map(([n, c]) => { const A = G.filter(x => x.a === n); return `<li class="row between"><span>${esc(n)} <span class="sub">${esc(A[0].c || '')}</span></span><b>${wl(A)}</b></li>`; }).join('')}</ul><div class="sub" style="margin-top:8px">Sigrar–töp á móti hverjum.</div></div>` : ''}
    <h2 class="h">Mótin <span class="hn">${ev.length}</span></h2>
    ${ev.map(e => { const op = !!fo[e.k];
      return `<details class="card grfb recev" data-rec="${esc(e.k)}" ${op ? 'open' : ''}><summary><span class="grow"><b>${esc(e.m)}</b><br><span class="sub">${e.d ? dstr(e.d) + ' ' + e.d.slice(0, 4) : 'Dagsetning óþekkt'}</span></span><b class="recwl">${wl(e.g)}</b></summary>
      ${op ? `<ul class="list recm">${e.g.map(x => `<li><div class="row between"><span><b>${esc(x.a || 'Óþekktur andstæðingur')}</b>${x.c ? ` <span class="sub">${esc(x.c)}</span>` : ''}</span>${tag(x)}</div><div class="sub">${esc([x.u, x.l, x.f].filter(Boolean).join(' · '))}</div></li>`).join('')}</ul>` : ''}</details>`; }).join('')}` : '<div class="card sub">Engar glímur passa við valið.</div>'}`;
}
function viewLog() {
  const gl = bjjLog();
  const by = exerciseStats();
  const upFail = ST.cloud && !acting() ? sky.mediaFailed().length : 0;
  const names = Object.keys(by).sort((a, b) => by[b].length - by[a].length);
  const sessions = [...S.sessions, ...gl].sort((a, b) => b.date.localeCompare(a.date));
  const shownMax = ui.logMore || 20;
  const hasProg = !!(names.length || S.plan?.weeks?.length), prog = ui.logTab === 'framfarir' && hasProg && fid('framfarir'), sbOn = sbGroups().length > 0, recTab = ui.logTab === 'record' && recOn(), sbTab = ui.logTab === 'stig' && sbOn && !recTab;
  // Endurgjöf: allt sem þjálfarinn hefur sent á einum stað, nýjast efst. Greiningarmyndbandið spilast hér; texti er aukaatriði.
  const grs = S.sessions.filter(x => grHas(x) || x.coach?.text).sort((a, b) => (b.coach?.date || b.date).localeCompare(a.coach?.date || a.date) || b.date.localeCompare(a.date)), grTab = ui.logTab === 'endurgjof' && !recTab;   // flipinn er hjá öllum (18.12.2026), líka án endurgjafar
  let body;
  if (recTab) body = viewRecord();
  else if (sbTab) body = viewScore();
  else if (grTab) {
    // Hver endurgjöf er fellispjald (18.12.2026): sú nýjasta stendur ein efst og er opin. Allar eldri fara undir „Eldri endurgjafir“. Efni lokaðs spjalds er ekki teiknað.
    const go = ui.grFold ||= {}, nyjar = grs.slice(0, 1), eldri = grs.slice(1);   // ákvörðun Eiðs 18.12.2026: endurgjöf verður „eldri“ um leið og ný kemur
    const spjald = (x, fyrst) => { const op = go[x.id] ??= !!fyrst;
      return `<details class="card grfb" data-gr="${esc(x.id)}" ${op ? 'open' : ''}><summary><span class="grow"><b>${esc(x.skipped ? 'Komst ekki á æfingu' : x.title || 'Æfing')}</b><br><span class="sub">${dstr(x.date, true)}</span></span></summary>
      ${op ? `${x.coach?.text && !x.coach.text.startsWith(GR_STD) ? `<div class="note coach"><b>${esc(fbBy(x.coach) || 'Þjálfari')}:</b> ${esc(x.coach.text)}</div>` : ''}
      ${grHas(x) ? grVideos(x, true) : ''}
      <div><button class="linkbtn" data-act="fbopen" data-id="${esc(x.id)}" style="margin-top:6px">Opna æfinguna ›</button></div>` : ''}</details>`; };
    const eo = go._eldri ??= !nyjar.length;
    body = (grs.length ? '' : '<div class="card"><h2>Engin endurgjöf enn</h2><div class="sub">Endurgjöf frá þjálfara og greiningarmyndbönd birtast hér og geymast.</div></div>') +
      nyjar.map((x, i) => spjald(x, i === 0)).join('') +
      (eldri.length ? `<details class="lgmon" data-gr="_eldri" ${eo ? 'open' : ''}><summary><h2 class="h">Eldri endurgjafir <span class="hn">${eldri.length}</span></h2></summary>${eo ? eldri.map((x, i) => spjald(x, !nyjar.length && i === 0)).join('') : ''}</details>` : '');
  }
  else if (prog) {
    const since = iso(addDays(new Date(), -30)), prs = [];
    const lifts = names.map(n => { const p = by[n]; let top = -Infinity, when = null;
      p.forEach((q, k) => { if (q.top > top) { if (k && q.date >= since) prs.push({ name: n, kg: q.top, date: q.date }); top = q.top; when = q.date; } });
      return { name: n, pts: p, best: top, when }; });
    const latest = new Map(); prs.forEach(x => latest.set(x.name, x));   // nýjasta metið í hverri lyftu
    const news = [...latest.values()].sort((a, b) => abc(a.name, b.name));
    const mx = S.profile.maxes || {};
    const keyOf = n => { n = n.toLowerCase().trim(); if (mx[n]) return n;           // hvaða max-tala á við lyftuna (aðeins aðallyftur, ekki afbrigði)
      return /^(wide-grip )?romanian deadlift$/.test(n) ? 'rúmensk réttstöðulyfta' : /^(high bar |low bar |back )?squat$/.test(n) ? 'hnébeygja' : /^(competition )?bench press$/.test(n) ? 'bekkpressa' : /^deadlift$/.test(n) ? 'réttstöðulyfta' : null; };
    const cap = k => k[0].toUpperCase() + k.slice(1);
    const maxes = Object.entries(mx).filter(([, v]) => v).sort((a, b) => abc(a[0], b[0])).map(([k, v]) => {
      const mine = lifts.filter(l => keyOf(l.name) === k).sort((a, b) => b.best - a.best)[0] || null;
      return { k, v, mine }; });
    const rest = lifts.filter(l => !mx[keyOf(l.name)]).sort((a, b) => abc(a.name, b.name));
    body = statusCard() + roadCard() + followCard(cur()) + `<h2 class="h">Maxið þitt</h2>
      ${maxes.length ? maxes.map(m => { const l = m.mine, over = l && l.best > m.v, pct = l ? Math.max(6, Math.min(100, l.best / m.v * 100)) : 0;
        return `<div class="card lcard">
          <div class="row between"><h3>${esc(cap(m.k))}</h3>${l && latest.has(l.name) ? '<span class="tag pr">Nýtt met í prógramminu</span>' : ''}</div>
          <b class="big">${fmt(m.v)}<small> kg</small></b>
          ${l ? `<div class="goal"><div class="bar"><i style="width:${pct.toFixed(0)}%"></i></div>
            <div class="row between"><span>Þyngst í prógramminu: <b>${fmt(l.best)} kg</b></span><span class="sub">${over ? 'yfir maxinu' : Math.round(l.best / m.v * 100) + ' % af maxinu'}</span></div>
            <div class="sub">${esc(l.name)}, ${dstr(l.when)}${over ? '. Þú hefur lyft meira en maxið: uppfærðu það undir „Ég“.' : ''}</div></div>`
          : `<div class="sub">Þú hefur ekki skráð þessa lyftu í dagbókina enn.</div>`}
        </div>`; }).join('')
      : `<div class="card sub">Engar max-tölur eru skráðar. Þú setur þær inn undir „Ég“.</div>`}
      ${news.length ? `<h2 class="h">Ný met í prógramminu <span class="hn">${news.length}</span></h2><div class="card"><div class="sub">Lyftur þar sem þú hefur bætt þig síðustu 30 daga.</div>
        <ul class="list maxlist">${news.map(x => `<li class="row between"><span>${esc(x.name)}</span><b>${fmt(x.kg)} kg</b></li>`).join('')}</ul></div>` : ''}
      ${rest.length ? `<details class="card more"><summary class="row between"><b>Aðrar lyftur í prógramminu</b><span class="sub">${rest.length} ›</span></summary>
        <div class="sub" style="margin-top:8px">Þyngsta þyngd sem þú hefur skráð í hverri lyftu.</div>
        <ul class="list" style="margin-top:6px">${rest.map(l => `<li class="row between"><span>${esc(l.name)}</span><b style="font-variant-numeric:tabular-nums">${fmt(l.best)} kg</b></li>`).join('')}</ul></details>` : ''}`;
  } else {
    // Fellilisti á hvern mánuð (17.12.2026): nýjasti mánuðurinn er opinn, hinir lokaðir þar til þeir eru opnaðir. Æfingar í lokuðum mánuði eru ekki teiknaðar.
    const groups = [], lm = ui.logMon ||= {}, fbK = ui.fbOpen ? sessions.find(x => x.id === ui.fbOpen)?.date.slice(0, 7) : null; if (fbK) lm[fbK] = true;
    for (const x of sessions) { const k = x.date.slice(0, 7); if (groups[groups.length - 1]?.k !== k) groups.push({ k, items: [] }); groups[groups.length - 1].items.push(x); }
    body = weekCard() + missCard() + (tekkToday() && !ui.tekk ? '' : tekkCard()) + (groups.length ? '' : '<div class="card sub">Engin æfing skráð enn. Skráðu fyrstu æfinguna undir „Prógröm“.</div>') + groups.map((g, i) => { const op = lm[g.k] ??= i === 0;
      return `<details class="lgmon" data-lm="${g.k}" ${op ? 'open' : ''}><summary><h2 class="h">${LMON[+g.k.slice(5) - 1]} ${g.k.slice(0, 4)} <span class="hn">${g.items.length}</span></h2></summary>
      ${op ? `<div class="card"><ul class="list">${g.items.map(logRow).join('')}</ul></div>` : ''}</details>`; }).join('');
  }
  const LL = [['aefingar', 'Æfingar', !prog && !grTab && !sbTab && !recTab], ...(hasProg && fid('framfarir') ? [['framfarir', 'Framfarir', prog && !sbTab && !recTab]] : []), ['endurgjof', 'Endurgjöf', grTab && !sbTab], ...(sbOn ? [['stig', 'Stigatafla', sbTab]] : []), ...(recOn() ? [['record', 'Record', recTab]] : [])];
  const lp = LL.find(x => x[2]) || LL[0], pop = popOn(); (ui.pops ||= {}).dagbok = { L: LL, p: lp[0] };
  return head('Dagbók', esc(compNext())) + (pop ? `<h2 class="progcur">${lp[1]}</h2>` : '') + `<div class="seg logseg" role="group" aria-label="Velja sýn"${pop ? ' hidden' : ''}>${LL.map(([v, t, on]) => `<button data-act="logtab" data-v="${v}" aria-pressed="${!!on}">${t}</button>`).join('')}</div>` +
    (upFail ? `<div class="card"><h3>${upFail === 1 ? 'Eitt myndband fór ekki upp' : upFail + ' skrár fóru ekki upp'}</h3><div class="sub">Æfingin er skráð. Skráin er enn í þessu tæki.</div><button class="btn block" style="margin-top:10px" data-act="upretry">Reyna aftur</button></div>` : '') + body;
}
const repV = (x, cx) => cx && x.sek == null && x.reps === parseInt(cx) ? cx : setV(x);
function summ(sets, cx) {
  const groups = [];
  for (const s of sets) { const g = groups[groups.length - 1];
    if (g && g.kg === s.kg && g.reps === s.reps && (g.sek ?? null) === (s.sek ?? null)) g.n++; else groups.push({ kg: s.kg, reps: s.reps, sek: s.sek, n: 1 }); }
  return groups.map(g => (g.reps == null && g.sek == null ? `${g.n} sett` : `${g.n}×${repV(g, cx)}`) + (g.kg != null ? ` @ ${fmt(g.kg)} kg` : '')).join(', ');
}

const TYPES = [['BJJ', 'var(--bjj)'], ['Lyftingar', 'var(--lift)'], ['Þrek', 'var(--cond)']];
function viewAttendance() {
  return head('Mæting', S.attendance.synced ? `Úr Abler · síðast uppfært ${dstr(S.attendance.synced)}` : 'Úr Abler') + attBody(S.attendance, 12) +
    (S.demo ? `<div class="demo">Sýnigögn. Raunveruleg mæting kemur úr Abler þegar samstillingin er tengd.</div>` : '');
}
function attBody(A, n) {
  if (!A.synced) return '<div class="card"><h2>Mæting ekki tengd enn</h2><div class="sub">Mætingin úr Abler birtist hér þegar samstillingin er komin í gang.</div></div>';
  const today = new Date();
  const wk0 = monday(today), weeks = [];
  for (let i = 11; i >= 0; i--) {
    const a = iso(addDays(wk0, -7 * i)), b = iso(addDays(wk0, -7 * i + 6));
    const it = A.items.filter(x => x.date >= a && x.date <= b);
    weeks.push({ a, counts: TYPES.map(([t]) => it.filter(x => x.type === t).length), n: it.length });
  }
  const thisWeek = weeks[11].n, d30 = iso(addDays(today, -30));
  const last30 = A.items.filter(x => x.date > d30).length;
  const avg = weeks.slice(0, 11).reduce((a, w) => a + w.n, 0) / 11;
  const W = 340, H = 150, top = 16, bot = 20, max = Math.max(...weeks.map(w => w.n), 1), bw = (W - 8) / 12;
  const bars = weeks.map((w, i) => {
    let y = H - bot, out = '';
    w.counts.forEach((c, k) => { if (!c) return; const h = c / max * (H - top - bot); y -= h;
      out += `<rect x="${(4 + i * bw + 3).toFixed(1)}" y="${y.toFixed(1)}" width="${(bw - 6).toFixed(1)}" height="${Math.max(h - 1.5, 1).toFixed(1)}" rx="2" fill="${TYPES[k][1]}"/>`; });
    return out + `<text x="${(4 + i * bw + bw / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-size="11" fill="var(--text)">${w.n || ''}</text>` +
      (i % 3 === 0 || i === 11 ? `<text x="${(i === 0 ? 4 : 4 + i * bw + bw / 2).toFixed(1)}" y="${H - 5}" text-anchor="${i === 0 ? 'start' : 'middle'}" font-size="10" fill="var(--muted)">${i === 11 ? 'nú' : dstr(w.a)}</text>` : '');
  }).join('');
  const recent = [...A.items].sort((a, b) => b.date.localeCompare(a.date)).slice(0, n);
  const tot = TYPES.map(([t]) => A.items.filter(x => x.type === t).length);
  return `
    <div class="stats">
      <div class="stat"><b>${thisWeek}</b><span>æfingar í þessari viku</span></div>
      <div class="stat"><b>${last30}</b><span>síðustu 30 daga</span></div>
      <div class="stat"><b>${fmt(avg)}</b><span>að meðaltali á viku</span></div>
    </div>
    <div class="card"><h2>Síðustu 12 vikur</h2><div class="sub">Fjöldi æfinga á viku</div>
      <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Fjöldi æfinga á viku síðustu 12 vikur">${bars}</svg>
      <div class="legend">${TYPES.map(([t, c], k) => `<span><i class="dot" style="background:${c}"></i>${t} · ${tot[k]}</span>`).join('')}</div>
    </div>
    <h2 class="h">Nýjustu mætingar</h2>
    <div class="card"><ul class="list">${recent.map(x => `<li class="row between"><span>${esc(x.title)}<br><span class="sub">${esc(x.type)}</span></span><span class="sub">${dstr(x.date, true)}</span></li>`).join('')}</ul></div>`;
}

const MONTHS = ['janúar', 'febrúar', 'mars', 'apríl', 'maí', 'júní', 'júlí', 'ágúst', 'september', 'október', 'nóvember', 'desember'];
// Æfing dagsins: eitt fellikort á prógramm, nafn prógrammsins efst og æfingin undir (ósk Eiðs 17.12.2026).
const sProg = (x, B) => /^K Guard/.test(x.label) ? 'K Guard & Matrix' : x.prog === 'b' ? 'Butterfly guard' : B.title;
const daySub = x => [x.tag, ...x.label.split(' · ').filter(q => !/^(K Guard|Butterfly$)/.test(q))].filter(Boolean).join(' · ');
function bjjSession(x, open, day) {
  const li = a => a.map(k => `<li>${esc(k)}</li>`).join('');
  return `<details class="${day ? 'card bjj daycard' : 'ex bjj'}" ${open ? 'open' : ''}>
    ${day ? `<summary class="row between"><span class="grow"><h2>${esc(sProg(x, day))}</h2><b class="dayname">${esc(x.title)}</b><span class="sub">${esc(daySub(x))}</span></span><span class="tag done" data-donetag ${bjjSet?.has(sCode(x)) ? '' : 'hidden'}>✓ Kláruð</span></summary>` : `<summary class="row between"><span class="grow"><h3>${esc(x.title)}</h3><span class="sub">${esc(x.label)}</span></span><span class="tag pr" data-donetag ${bjjSet?.has(sCode(x)) ? '' : 'hidden'}>Kláruð</span><span class="tag ${x.tag ? '' : x.prog === 'k' ? 'kg' : 'bf'}">${x.tag ? esc(x.tag) : x.prog === 'k' ? 'K Guard' : 'Butterfly'}</span></summary>`}
    ${day ? kortBtn(kortHluta(sProg(x, day), day)) : ''}
    ${x.focus ? `<p>${esc(x.focus)}</p>` : ''}
    ${x.watch.length ? `<div class="note"><b>${x.lite ? 'Horfa á fyrir æfinguna' : 'Horfa á fyrir lotuna'}</b><ul class="watch">${x.watch.map(v => `<li><a href="${esc(v.url)}"${gmA(v)} target="_blank" rel="noopener">${v.k ? esc(v.k) + ' · ' : ''}${esc(v.title)}</a>${bjjSet && !bjjRO ? `<button class="chip seen" data-act="bjjtick" data-code="${esc(vCode(v))}" aria-pressed="${bjjSet.has(vCode(v))}">${bjjSet.has(vCode(v)) ? '✓ Horft' : 'Búinn að horfa'}</button>` : ''}</li>`).join('')}</ul></div>` : ''}
    ${x.warm ? `<h4>Upphitun</h4><p>${esc(x.warm)}</p>` : ''}
    ${x.show ? `<h4>Sýning</h4><p>${esc(x.show)}</p>` : x.keys.length ? `<h4>${x.warm ? 'Tækni dagsins' : x.lite ? 'Mundu þetta' : 'Lyklar'}</h4><ol>${li(x.keys)}</ol>` : ''}
    ${x.drill ? `<h4>Dríll</h4><p>${esc(x.drill)}</p>` : ''}
    ${x.game ? `<h4>${x.lite ? 'Í glímu' : 'Stöðuglíma með skorðum'}</h4><p>${esc(x.game)}</p>` : ''}
    ${x.mistakes.length ? `<h4>Algeng mistök</h4><ul>${li(x.mistakes)}</ul>` : ''}
    ${x.adapt ? `<div class="note">${esc(x.adapt)}</div>` : ''}
    ${x.check ? `<div class="note coach">${esc(x.check)}</div>` : ''}
    ${bjjSet && !bjjRO ? `<button class="btn block done" style="margin-top:12px" data-act="bjjtick" data-code="${esc(sCode(x))}" aria-pressed="${bjjSet.has(sCode(x))}">${bjjSet.has(sCode(x)) ? '✓ Æfingin er kláruð' : 'Merkja æfinguna kláraða'}</button>` : ''}
  </details>`;
}
// Sérprógram iðkanda (t.d. einkatímar): ódagsett, raðað eftir vikum.
function viewBjjOwn(B, pick) {
  const weeks = {};
  B.sessions.forEach(x => (weeks[x.week] ||= []).push(x));
  bjjSet = ticks(B);
  return head('Glíma', esc(B.title)) + pick + bjjBar(B, bjjSet) + glLast(B) + `
    <div class="card"><h2>Fyrirkomulag</h2><div class="sub">${esc(B.sub)}</div>
      <table class="plan">${B.periods.map(([a, b]) => `<tr><td><b>${esc(a)}</b></td><td style="text-align:left">${esc(b)}</td></tr>`).join('')}</table></div>
    ${Object.entries(weeks).map(([w, list]) => `<div class="card"><details ${+w === 1 ? 'open' : ''}>
      <summary class="row between"><h2>Vika ${esc(w)}</h2><span class="tag">${list.length} æfingar</span></summary>
      ${list.map(x => bjjSession(x, false)).join('')}
    </details></div>`).join('')}
    <div class="sub">Þjálfarinn setur glímuprógrammið. Því er ekki hægt að breyta hér.</div>`;
}
// Fókusprógram: brautir, þrep og bitar. Hakið er geymt í þessu tæki.
const tickKey = B => `gfk-hak-${B.id}-${ST.me}`;                    // eldri hök sem voru aðeins geymd í tækinu
const bjjId = B => B.id || 'hopur';
const ticks = (B, a = cur()) => new Set([...(a.bjjDone?.[bjjId(B)] || []), ...(a === cur() && B.id ? JSON.parse(localStorage.getItem(tickKey(B)) || '[]') : [])]);
const saveTicks = (B, set) => { (cur().bjjDone ||= {})[bjjId(B)] = [...set]; if (B.id) localStorage.removeItem(tickKey(B)); persist(); };
const sCode = x => `s|${x.date || 'v' + x.week}|${x.label}`, vCode = v => `v|${v.url}`;
function bjjProg(B, set) {           // hve mikið er búið: æfingar (eða bitar og viðmið) og myndbönd
  if (B.kind === 'steps') { const all = B.tracks.flatMap(t => t.steps.flatMap(st => [...st.bits.map(b => b.code), st.code])); return { n: all.filter(c => set.has(c)).length, of: all.length, unit: 'atriði', v: 0, vof: 0 }; }
  const vids = [...new Set(B.sessions.flatMap(x => x.watch.map(vCode)))];
  return { n: B.sessions.filter(x => set.has(sCode(x))).length, of: B.sessions.length, unit: 'æfingar', v: vids.filter(c => set.has(c)).length, vof: vids.length };
}
const pct = (n, of) => of ? Math.round(n / of * 100) : 0;
function bjjBar(B, set) {
  const p = bjjProg(B, set);
  return `<div class="card bjjprog"><div class="row between"><h2>Framvinda</h2><b id="bjjn">${p.n}/${p.of} ${p.unit}</b></div>
    <div class="goal"><div class="bar"><i id="bjjbar" style="width:${pct(p.n, p.of)}%"></i></div>
      <div class="row between"><span class="sub" id="bjjp">${pct(p.n, p.of)} % búið</span>${p.vof ? `<span class="sub" id="bjjv">Myndbönd: ${p.v}/${p.vof} horfð</span>` : ''}</div></div>${Object.keys(gmVids(B)).length ? `<div class="sub" style="margin-top:8px">Þjálfarinn sér hvaða myndbönd þú opnar og hve lengi.${B.kind === 'steps' ? '' : ` Myndband merkist horft þegar þú hefur horft á ${HORFT}% af því.`}</div>` : ''}</div>`;
}
function bjjPaint(B, set, code, on) {  // hak uppfært á skjánum án þess að teikna síðuna upp á nýtt
  bjjSet = set;
  document.querySelectorAll('[data-act=bjjtick]').forEach(b => { if (b.dataset.code !== code) return;
    b.setAttribute('aria-pressed', on);
    if (code[0] === 'v') b.textContent = on ? '✓ Horft' : 'Búinn að horfa';
    if (code[0] === 's') { b.textContent = on ? '✓ Æfingin er kláruð' : 'Merkja æfinguna kláraða'; b.closest('details').querySelector('[data-donetag]').toggleAttribute('hidden', !on); } });
  const p = bjjProg(B, set); $('#bjjn').textContent = `${p.n}/${p.of} ${p.unit}`; $('#bjjbar').style.width = pct(p.n, p.of) + '%'; $('#bjjp').textContent = pct(p.n, p.of) + ' % búið';
  if ($('#bjjv')) $('#bjjv').textContent = `Myndbönd: ${p.v}/${p.vof} horfð`;
  document.querySelectorAll('[data-stt]').forEach(e => { e.hidden = !set.has(e.dataset.stt); if (e.nextElementSibling?.matches('[data-now]')) e.nextElementSibling.hidden = !e.hidden; });
  document.querySelectorAll('[data-stn]').forEach(e => { e.textContent = e.dataset.stn.split('\n').filter(c => set.has(c)).length; });
}
let bjjSet = null;                   // hök prógrammsins sem verið er að teikna (null = engir hnappar)
let bjjRO = false;                   // true: prógramm hópsins er aðeins til skoðunar hjá þessum iðkanda (engin hök, engin framvinda)
// Sérprógram með hopur: 'skoda' (30.12.2026): prógramm hópsins opnast fyrst og er aðeins til skoðunar, sérprógrammið er aukaprógram með hökum.
const hopSkoda = (a = cur()) => !!a?.bjjOwn && !a.bjjOwn.only && a.bjjOwn.hopur === 'skoda';
function viewBjjSteps(B, pick) {
  const done = ticks(B), vid = v => `<a href="${esc(v.url)}"${gmA(v)} target="_blank" rel="noopener">${esc(v.title)}</a> <span class="sub">${esc(v.meta)}</span>`;
  const box = (code, label) => `<button class="check tick" data-act="tick" data-code="${esc(code)}" aria-pressed="${done.has(code)}" aria-label="${esc(label)}">✓</button>`;
  return head('Glíma', esc(B.title)) + pick + bjjBar(B, done) + glLast(B) + `
    <div class="card bjj"><details><summary class="row between"><span><h2>Svona virkar þetta</h2><span class="sub">${esc(B.sub)}</span></span><span class="tag">${esc(B.size)}</span></summary>
      <ol>${B.how.map(x => `<li>${esc(x)}</li>`).join('')}</ol><div class="note">${esc(B.note)}</div></details></div>
    ${B.tracks.map(tr => `<h2 class="h">${esc(tr.title)}</h2><div class="sub" style="margin:4px 0 10px">${esc(tr.sub)}</div>
      <div class="card steps">${tr.steps.map((s, i) => `<details class="ex th fz fz${i % 5}" data-step="${esc(s.code)}">
        <summary class="row"><i class="fznr" aria-hidden="true">${i + 1}</i><span class="grow"><h3>${esc(s.code)} · ${esc(s.title)}</h3><span class="sub">${esc(s.focus)}</span></span><span class="tag" data-count>${s.bits.filter(b => done.has(b.code)).length}/${s.bits.length}</span></summary>
        <div class="fzin">${s.bits.map(b => `<div class="ex bjj"><div class="row between"><h3 class="grow">${esc(b.code)} · ${esc(b.title)}</h3>${box(b.code, b.title + ' búið')}</div>
          <p>▶ ${vid(b.video)}</p><ul>${b.keys.map(k => `<li>${esc(k)}</li>`).join('')}</ul>
          <div class="note"><b>Í glímu:</b> ${esc(b.game)}</div></div>`).join('')}
        <div class="ex bjj"><div class="row between"><span class="grow"><h3>Viðmið</h3><p style="margin-top:4px">${esc(s.goal)}</p></span>${box(s.code, 'Viðmið ' + s.code + ' náð')}</div>
          ${s.notes.map(([a, c]) => `<p class="sub"><b>${esc(a)}:</b> ${esc(c)}</p>`).join('')}</div></div>
      </details>`).join('')}</div>`).join('')}
    ${B.extras.groups.length ? `<h2 class="h">Aukaarmar</h2><div class="sub" style="margin:-4px 0 10px">${esc(B.extras.sub)}</div>
      ${B.extras.groups.map(g => `<div class="card bjj"><details><summary class="row between"><h2>${esc(g.title)}</h2><span class="tag">${g.items.length} armar</span></summary>
        ${g.items.map(x => `<h4>${esc(x.title)}</h4><ul>${x.videos.map(v => `<li>${vid(v)}</li>`).join('')}</ul>`).join('')}</details></div>`).join('')}` : ''}
    <div class="sub">Þjálfarinn setur glímuprógrammið. Því er ekki hægt að breyta hér.</div>`;
}
// Glímuflipinn man hvar iðkandinn var (17.12.2026): valið prógramm, dag, opna kafla og hæð á síðunni. Myndböndin opnast utan appsins og síminn getur endurræst það á meðan.
const GL_K = 'gfk-glima-stada', GL_MIN = 90 * 6e4, GO_K = 'gfk-glima-opnud';
const glOn = () => tab === 'program' && ui.prog === 'glima' && S.mode !== 'coach' && !ST.gate;
const glGet = () => { const g = lsGet(GL_K); return g.me === ST.me && Date.now() - g.t < GL_MIN ? g : null; };
const glKey = () => (cur().bjjOwn && (cur().bjjOwn.only || ui.bjj !== 'hopur') ? 'mitt' : 'hopur');
function glSave(more = {}) { if (!glOn()) return; localStorage.setItem(GL_K, JSON.stringify({ ...(glGet() || { open: {} }), me: ST.me, t: Date.now(), bjj: ui.bjj || null, day: ui.bjjDay || null, syn: ui.glSyn || null, tp: ui.glTp || null, old: ui.glOld || null, y: Math.round(window.scrollY), on: 1, ...more })); }
function glKeys() {                    // lykill á hvern fellikafla: heiti hans og kaflanna utan um hann
  const n = {}, K = new Map(), h = d => { const x = d.querySelector('summary'); return (x.querySelector('h2,h3')?.textContent || '') + '~' + (x.querySelector('.sub')?.textContent || ''); };
  document.querySelectorAll('#view details').forEach(d => { if (!d.querySelector('summary')) return; const up = d.parentElement.closest('details'); let k = (up ? K.get(up) : d.closest('[data-gday]') ? 'dagur' : glKey()) + '>' + h(d); n[k] = (n[k] || 0) + 1; if (n[k] > 1) k += '#' + n[k]; K.set(d, k); });
  return K;
}
function glRestore() {                 // eftir hverja teikningu: kaflar sem iðkandinn opnaði eða lokaði haldast þannig
  if (!glOn()) return; const g = glGet(); if (g) glKeys().forEach((k, d) => { if (k in (g.open || {})) d.open = !!g.open[k]; });
  if (ui.glY != null) { const y = ui.glY; ui.glY = null; window.scrollTo(0, y); }
}
document.addEventListener('click', ev => { const x = ev.target.closest?.('#view summary'); if (!x || !glOn() || ev.target.closest('button,a')) return; const d = x.parentElement, k = glKeys().get(d); if (k) glSave({ open: { ...(glGet()?.open || {}), [k]: d.open ? 0 : 1 } }); }, true);
document.addEventListener('click', ev => { if (ev.target.closest?.('a[data-gm]')) glSave(); }, true);
let glT; window.addEventListener('scroll', () => { clearTimeout(glT); glT = setTimeout(glSave, 250); }, { passive: true });
const glVid = v => `<li><a href="${esc(v.url)}"${gmA(v)} target="_blank" rel="noopener">${v.k ? esc(v.k) + ' · ' : ''}${esc(v.title)}</a>${bjjSet && !bjjRO ? `<button class="chip seen" data-act="bjjtick" data-code="${esc(vCode(v))}" aria-pressed="${bjjSet.has(vCode(v))}">${bjjSet.has(vCode(v)) ? '✓ Horft' : 'Búinn að horfa'}</button>` : ''}</li>`;
function glOld(B, today) {             // öll myndbönd liðinna æfinga, nýjustu fyrst, hvert einu sinni
  const seen = new Set(), days = {}; let n = 0;
  [...B.sessions].filter(x => x.date < today).sort((a, b) => b.date.localeCompare(a.date)).forEach(x => x.watch.forEach(v => { if (!seen.has(v.url)) { seen.add(v.url); (days[x.date] ||= []).push(v); n++; } }));
  if (!n) return ''; const D = Object.entries(days), show = ui.glAll ? D : D.slice(0, 8);
  return `<div class="card bjj"><details><summary class="row between"><h2>Eldri myndbönd</h2><span class="tag">${n}</span></summary>
    ${show.map(([d, L]) => `<div class="bjjdate">${dstr(d, true)}</div><ul class="watch" style="margin-top:12px">${L.map(glVid).join('')}</ul>`).join('')}
    ${show.length < D.length ? '<button class="btn block" style="margin-top:14px" data-act="glall">Sýna öll</button>' : ''}</details></div>`;
}
function glLast(B) {                   // ódagsett prógrömm: myndböndin sem voru opnuð síðast í þessu tæki
  const V = gmVids(B), L = (lsGet(GO_K)[ST.me] || []).filter(id => V[id]).slice(0, 8); if (!L.length) return '';
  return `<div class="card bjj"><details open><summary class="row between"><h2>Síðast opnuð</h2><span class="tag">${L.length}</span></summary><ul class="watch">${L.map(id => `<li><a href="https://drive.google.com/file/d/${esc(id)}/view" data-gm="${esc(id)}" target="_blank" rel="noopener">${esc(V[id].t)}</a></li>`).join('')}</ul></details></div>`;
}
// Öll þrepin á einum stað (17.12.2026): ein lína á þrep, flokkuð eftir prógrammi. Æfing tilheyrir þrepi eftir heiti þess, annars eftir merki (t.d. „Þ1/Þ3 · nogi“).
function glSteps(B, today) {
  const St = B.steps || [], byName = St.some(st => B.sessions.some(x => x.block === st.title)), used = new Set();
  const inSt = st => B.sessions.filter(x => byName ? x.block === st.title : String(x.tag || '').split(' · ')[0].split('/').includes(st.code)).map(x => (used.add(x), x));
  const span = L => L[0].date === L.at(-1).date ? dstr(L[0].date) : `${dstr(L[0].date)} – ${dstr(L.at(-1).date)}`;
  const dated = L => L.map((x, i) => `${i === 0 || L[i - 1].date !== x.date ? `<div class="bjjdate ${x.date < today ? 'past' : ''}">${dstr(x.date, true)}${x.date === today ? ' · í dag' : ''}</div>` : ''}${bjjSession(x, false)}`).join('');
  const line = (st, L, now, tick, i = 0) => `<details class="ex th fz fz${i % 5}${now ? ' now' : ''}"><summary class="row"><i class="fznr" aria-hidden="true">${i + 1}</i><span class="grow"><h3>${st.code ? esc(st.code) + ' · ' : ''}${esc(st.title)}</h3>
      <span class="sub">${L.length && bjjRO ? `${span(L)} · ${L.length} ${L.length === 1 ? 'æfing' : 'æfingar'}` : L.length ? `${span(L)} · <span data-stn="${esc(L.map(sCode).join('\n'))}">${L.filter(x => bjjSet.has(sCode(x))).length}</span>/${L.length} kláraðar` : esc(st.range || '')}</span></span>
      ${tick ? `<span class="tag done" data-stt="${esc('t|' + st.code)}" ${bjjSet.has('t|' + st.code) ? '' : 'hidden'}>✓ Náð</span>` : ''}${now ? `<span class="tag pr" data-now ${tick && bjjSet.has('t|' + st.code) ? 'hidden' : ''}>Núna</span>` : ''}</summary>
    <div class="fzin">${st.focus ? `<p class="cap">${esc(st.focus)}</p>` : ''}
    ${tick && st.goal && bjjRO ? `<div class="note"><b>Viðmið:</b> ${esc(st.goal)}</div>` : tick && st.goal ? `<div class="note row between"><span class="grow"><b>Viðmið:</b> ${esc(st.goal)}</span><button class="check tick" data-act="bjjtick" data-code="${esc('t|' + st.code)}" aria-pressed="${bjjSet.has('t|' + st.code)}" aria-label="${esc('Viðmið ' + st.code + ' náð')}">✓</button></div>` : ''}
    ${dated(L)}</div></details>`;
  const card = (title, list, tick) => { const nd = ([, L]) => L.find(x => x.date >= today)?.date || '9', now = list.filter(e => nd(e) !== '9').sort((a, b) => nd(a).localeCompare(nd(b)))[0]; return `<div class="card bjj steps"><div class="row between"><h2>${esc(title)}</h2><span class="tag">${list.length} þrep</span></div>${kortBtn(kortHluta(title, B))}${list.map((e, i) => line(e[0], e[1], e === now, tick, i)).join('')}</div>`; };
  const G = {}; St.forEach(st => (G[st.code.replace(/[\s\d]+$/, '')] ||= []).push([st, inSt(st)]));
  const own = Object.entries(G), parts = String(B.title).split(' + '), name = i => own.length === 1 ? B.title : parts.length === own.length ? parts[i] : own[i][0];
  // Æfingar sem fylgja þrepum hópsins (jólaæfingar í sérprógrammi): heiti þrepanna sótt í prógramm hópsins. Viðmiðin eru merkt þar.
  const rest = B.sessions.filter(x => !used.has(x)), H = {}, gs = B === S.bjj ? [] : S.bjj?.steps || [];
  rest.forEach(x => { const st = byName && gs.find(q => q.title === x.block); if (st) (H[st.code] ||= [st, []])[1].push(x); });
  const fromG = gs.map(st => H[st.code]).filter(Boolean), left = rest.filter(x => !fromG.some(e => e[1].includes(x)));
  // Eitt spjald í einu, valið með hnöppum efst, svo seinna prógrammið (t.d. Butterfly) sé ekki neðst á síðunni (ósk Eiðs 17.12.2026).
  const P = own.map(([, L], i) => [name(i), card(name(i), L, true)]);
  if (fromG.length) P.push(['Með hópnum', card('Með hópnum', fromG, false)]);
  if (left.length) P.push(['Aðrar æfingar', `<div class="card bjj steps"><h2>Aðrar æfingar</h2>${line({ code: '', title: 'Utan þrepa' }, left, false, false)}</div>`]);
  const at = P.some(e => e[0] === ui.glTp) ? ui.glTp : P[0][0];
  return (P.length > 1 ? `<div class="chips" role="group" aria-label="Velja prógramm">${P.map(e => `<button class="chip" data-act="gltp" data-v="${esc(e[0])}" aria-pressed="${e[0] === at}">${esc(e[0])}</button>`).join('')}</div>` : '')
    + P.map(e => `<div data-tp="${esc(e[0])}" ${e[0] === at ? '' : 'hidden'}>${e[1]}</div>`).join('');
}
// Tengslakort K guard og matrix (30.12.2026): fylgir hópprógramminu „K Guard & Matrix + …“. Flipinn „Kort“ og hnappurinn „Tengslakort“ í K Guard-hlutanum opna sama kortið (kort.html í ramma).
// Þeir sem sjá sérprógram í stað hópprógrammsins sjá hvorki flipann né hnappinn.
// Tengslakort (30.12.2026, almennt kerfi): kortin koma af Drive (mappan Tengslakort) gegnum töfluna tengslakort, svo nýtt eða breytt kort
// birtist án kóðabreytingar. Kort passar við prógram þegar "id" prógrammsins er progrom_id kortsins. Hlutar hópprógrammsins hafa ekkert
// auðkenni í gögnunum og þekkjast því á heiti hlutans (KORT_HLUTI). Kort sem passar ekki við neitt sést ekki.
let KORT;   // undefined: ósótt · null: í sókn · listi
const KORT_HLUTI = { 'kguard-matrix-14-17': 'k guard', 'butterfly-14-17': 'butterfly' };
function kortLoad() { if (KORT !== undefined || !ST.cloud) return; KORT = null; sky.cardList().then(x => { KORT = Array.isArray(x) ? x : []; if (KORT.length) render(); }).catch(() => { KORT = []; }); }
const kortB = () => { const own = cur().bjjOwn; return own && (own.only || ui.bjj !== 'hopur') ? own : S.bjj; };   // prógrammið sem er á skjánum
const kortPassar = (k, B) => !!B && (B.id === k.progrom_id || (B === S.bjj && !!KORT_HLUTI[k.progrom_id] && String(B.title || '').toLowerCase().includes(KORT_HLUTI[k.progrom_id])));
const kortMin = () => { const B = kortB(); return (KORT || []).filter(k => kortPassar(k, B)); };
const kortHluta = (heiti, B) => B && B === kortB() ? kortMin().find(k => B.id === k.progrom_id || (KORT_HLUTI[k.progrom_id] && String(heiti || '').toLowerCase().startsWith(KORT_HLUTI[k.progrom_id]))) : null;
const kortBtn = k => k ? `<button class="btn small block" style="min-height:44px;margin:8px 0" data-act="glsyn" data-v="kort" data-k="${esc(k.id)}">Tengslakort</button>` : '';
// Kortið keyrir í lokuðum ramma (kortarammi.html) og fær efnið sent. Ramminn segir til um hæð sína, svo ekki komi tvöfalt skrun.
window.addEventListener('message', e => {
  const f = [...document.querySelectorAll('iframe[data-kort]')].find(x => x.contentWindow === e.source), g = e.data; if (!f || !g || typeof g !== 'object') return;
  if (g.kort === 'tilbuid') { const k = (KORT || []).find(x => x.id === f.dataset.kort); if (k) e.source.postMessage({ kort: 'efni', html: k.html }, '*'); }
  else if (g.kort === 'haed' && g.h > 0) f.style.height = Math.min(20000, Math.max(200, Math.round(g.h))) + 'px';
});
// Gömul prógrömm (ósk Eiðs 17.12.2026): liggja í S.bjj.gomul, ódagsett, og allir sjá þau. Hvert um sig heldur eigin hökum undir eigin id.
const glOlds = () => S.bjj?.gomul || [];
const glOldB = t => t.closest?.('[data-old]') && glOlds().find(x => x.id === t.closest('[data-old]').dataset.old);
const glBtn = (v, l, on) => `<button data-act="glsyn" data-v="${v}" aria-pressed="${on}">${l}</button>`;
function viewBjjOld(top) {
  const L = glOlds(); if (!L.length) return top + '<div class="card"><h2>Engin gömul prógrömm enn</h2><div class="sub">Hér birtast eldri glímuprógrömm þegar þjálfarinn setur þau inn.</div></div>';
  const B = L.find(x => x.id === ui.glOld) || L[0], G = {}; bjjSet = ticks(B);
  B.sessions.forEach(x => (G[x.tag || 'Vika ' + x.week] ||= []).push(x));
  const part = ([tag, list], i) => {   // litir beltaborðans, einn á hvern hluta
    const p = B.periods.find(q => q[0].split(' · ')[0] === tag) || [tag, ''], m = p[1].match(/^(Vika [\d–-]+): (.*)$/s);
    return `<details class="ex th fz fz${i % 5}"><summary class="row"><i class="fznr" aria-hidden="true">${i + 1}</i><span class="grow"><h3>${esc(p[0].split(' · ').slice(1).join(' · ') || p[0])}</h3><span class="sub">${m ? esc(m[1]) + ' · ' : ''}<span data-stn="${esc(list.map(sCode).join('\n'))}">${list.filter(x => bjjSet.has(sCode(x))).length}</span>/${list.length} kláraðar</span></span></summary>
      <div class="fzin">${p[1] ? `<p class="cap">${esc(m ? m[2] : p[1])}</p>` : ''}${list.map(x => bjjSession(x, false)).join('')}</div></details>`; };
  return top + (L.length > 1 ? `<div class="chips" role="group" aria-label="Velja gamalt prógramm">${L.map(x => `<button class="chip" data-act="glold" data-v="${esc(x.id)}" aria-pressed="${x === B}">${esc(x.title)}</button>`).join('')}</div>` : '')
    + `<div data-old="${esc(B.id)}"><div class="card bjj steps"><div class="row between"><h2>${esc(B.title)}</h2><span class="tag">${esc(B.size)}</span></div><div class="sub" style="margin-bottom:12px">${esc(B.sub)}</div>${Object.entries(G).map(part).join('')}</div>${bjjBar(B, bjjSet)}</div>`;
}
function viewBjj() {
  if (!ui.bjj && hopSkoda()) ui.bjj = 'hopur';
  const own = cur().bjjOwn, showOwn = own && (own.only || ui.bjj !== 'hopur');
  const pMitt = `<button class="chip" data-act="bjjtab" data-v="mitt" aria-pressed="${showOwn}">Mitt prógram</button>`, pHop = `<button class="chip" data-act="bjjtab" data-v="hopur" aria-pressed="${!showOwn}">Hópurinn</button>`;
  const pick = own && !own.only ? `<div class="chips" role="group" aria-label="Velja glímuprógram">${hopSkoda() ? pHop + pMitt : pMitt + pHop}</div>` : '';
  // Sömu þrír flipar hjá öllum sem eru með glímuflipann (ósk Eiðs 17.12.2026): Dagatal, Þrepin og Gömul. Flipi án efnis segir frá því.
  const seg3 = on => `<div class="seg logseg" role="group" aria-label="Velja sýn">${glBtn('dagatal', 'Dagatal', on === 'dagatal')}${glBtn('threp', 'Þrepin', on === 'threp')}${glBtn('gomul', 'Gömul', on === 'gomul')}${kortMin().length ? glBtn('kort', 'Kort', on === 'kort') : ''}</div>`;
  const tom = (h, t) => `<div class="card"><h2>${h}</h2><div class="sub">${t}</div></div>`;
  if (ui.glSyn === 'gomul') return viewBjjOld(head('Glíma', 'Gömul prógrömm') + pick + seg3('gomul'));
  const km = kortMin();
  if (ui.glSyn === 'kort' && km.length) { const k = km.find(x => x.id === ui.kortId) || km[0], stutt = x => x.heiti.replace(/\s*[–-]\s*tengslakort\s*$/i, '');
    return head('Glíma', k.heiti) + pick + seg3('kort') + (km.length > 1 ? `<div class="chips" role="group" aria-label="Velja tengslakort">${km.map(x => `<button class="chip" style="min-height:44px" data-act="glsyn" data-v="kort" data-k="${esc(x.id)}" aria-pressed="${x === k}">${esc(stutt(x))}</button>`).join('')}</div>` : '')
      + `<div class="card bjj" style="padding:0;overflow:hidden"><iframe data-kort="${esc(k.id)}" src="kortarammi.html" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" title="${esc(k.heiti)}" style="display:block;width:100%;height:70vh;border:0"></iframe></div>`; }
  if (showOwn && own.kind !== 'dated') {   // ódagsett sérprógram: æfingarnar eru undir Þrepin
    if (ui.glSyn === 'dagatal' && ui.glValid) return head('Glíma', esc(own.title || '')) + pick + seg3('dagatal') + tom('Ekkert dagatal', 'Þetta prógramm er ekki sett á daga. Æfingarnar eru undir „Þrepin“.');
    return own.kind === 'steps' ? viewBjjSteps(own, pick + seg3('threp')) : viewBjjOwn(own, pick + seg3('threp')); }
  const B = showOwn ? own : S.bjj;   // dagsett sérprógram (t.d. Pin Escapes) birtist eins og prógramm hópsins
  if (!B.sessions) return viewBjjDemo(B);
  const today = iso(new Date()), nextDate = B.sessions.find(x => x.date >= today)?.date;
  const days = [...new Set(B.sessions.map(x => x.date))].sort(), day = days.includes(ui.bjjDay) ? ui.bjjDay : nextDate || days.at(-1), di = days.indexOf(day);
  const next = B.sessions.filter(x => x.date === day), dayT = day === today ? 'Æfing í dag' : day === nextDate ? 'Næsta æfing' : day < today ? 'Liðin æfing' : 'Síðar';
  const arrow = (d, l, c) => `<button class="btn small daynav" data-act="glday" data-v="${d || ''}" aria-label="${l}" ${d ? '' : 'disabled'}>${c}</button>`;
  bjjRO = !showOwn && hopSkoda(); bjjSet = bjjRO ? new Set() : ticks(B);
  const months = {}, todo = next.find(x => !bjjSet.has(sCode(x)));   // fyrsta ókláraða æfing dagsins er opin, hinar lokaðar
  if (!B.steps?.length) B.sessions.forEach(x => (months[x.date.slice(0, 7)] ||= []).push(x));
  const dated = list => list.map((x, i) => `${i === 0 || list[i - 1].date !== x.date ? `<div class="bjjdate ${x.date < today ? 'past' : ''}">${dstr(x.date, true)}${x.date === nextDate ? ' · næst' : ''}</div>` : ''}${bjjSession(x, false)}`).join('');
  // Tvær sýnir efst (ósk Eiðs 17.12.2026): dagatalið með æfingu dagsins og þrepin öll. Framvindan er undir.
  const canT = !!(B.steps?.length && B.sessions.length), thr = ui.glSyn === 'threp';
  const seg = seg3(thr ? 'threp' : 'dagatal'), bar = B.sessions.length && !bjjRO ? bjjBar(B, bjjSet) : '';
  if (thr && !canT) return head('Glíma', esc(B.title)) + pick + seg + tom('Engin þrep enn', 'Þetta prógramm er ekki sett upp í þrepum.');
  if (thr) return head('Glíma', esc(B.title)) + pick + seg + glSteps(B, today) + bar + '<div class="sub">Þjálfarinn setur glímuprógrammið. Því er ekki hægt að breyta hér.</div>';
  return head('Glíma', esc(B.title)) + pick + seg + `
    ${next.length ? `<div data-gday><div class="row between dayhead">${arrow(days[di - 1], 'Fyrri æfing', '‹')}<div class="grow" style="text-align:center"><h2>${dayT}</h2><span class="sub">${dstr(day, true)}</span></div>${arrow(days[di + 1], 'Næsta æfing á eftir', '›')}</div>
      ${next.map(x => bjjSession(x, x === todo, B)).join('')}${bjjRO ? '' : day === nextDate ? '<button class="btn block missbtn" data-act="missgo" data-k="g">Ég komst ekki á æfingu</button>' : nextDate ? '<button class="btn block" style="margin-top:12px" data-act="glday" data-v="">Aftur á næstu æfingu</button>' : ''}</div>${glOld(B, today)}` : `<div class="card"><h2>${B.sessions.length ? 'Prógrammið er búið' : 'Ekkert glímuprógram enn'}</h2><div class="sub">${B.sessions.length ? 'Allar lotur eru að baki.' : 'Þjálfarinn á eftir að setja það inn.'}</div></div>`}
    ${bar}
    ${B.steps?.length && (B.periods.length || B.info?.length) ? '<h2 class="h">Um prógrammið</h2>' : ''}
    ${B.periods.length ? `<div class="card"><h2>Fyrirkomulag</h2><div class="sub">${esc(B.sub)}</div>
      <table class="plan">${B.periods.map(([a, b]) => `<tr><td><b>${esc(a)}</b></td><td style="text-align:left">${esc(b)}</td></tr>`).join('')}</table></div>` : ''}
    ${(B.info || []).map(c => `<div class="card bjj"><details><summary class="row between"><h2>${esc(c.title)}</h2><span class="sub">›</span></summary>
      ${c.lead ? `<p>${esc(c.lead)}</p>` : ''}${c.items.length ? `<ul>${c.items.map(k => `<li>${esc(k)}</li>`).join('')}</ul>` : ''}
      ${c.links.length ? `<ul>${c.links.map(v => `<li><a href="${esc(v.url)}" target="_blank" rel="noopener">${esc(v.title)}</a></li>`).join('')}</ul>` : ''}</details></div>`).join('')}
    ${Object.entries(months).map(([m, list]) => `<div class="card"><details ${m === (nextDate || '').slice(0, 7) ? 'open' : ''}>
      <summary class="row between"><h2 class="cap">${MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)}</h2><span class="tag">${list.length} ${list.every(x => x.lite) ? 'æfingar' : 'lotur'}</span></summary>
      ${dated(list)}
    </details></div>`).join('')}
    <div class="sub">Þjálfarinn setur glímuprógrammið. Því er ekki hægt að breyta hér.</div>
    ${LOCAL?.bjj && !showOwn ? `<div class="card"><h2>Glímuprógram af tölvunni</h2><div class="sub">${esc(LOCAL.bjj.title)} · ${LOCAL.bjj.sessions.length} lotur. ${B.sessions.length ? 'Yfirskrifar það sem er í skýinu.' : 'Ekkert er komið í skýið.'}</div>
      <button class="btn block" style="margin-top:10px" data-act="impbjj">${B.sessions.length ? 'Uppfæra glímuprógrammið í skýinu' : 'Setja glímuprógrammið í skýið'}</button></div>` : ''}`;
}
function viewBjjDemo(B) {
  return head('Glíma', esc(B.title)) + B.weeks.map((w, i) => `
    <div class="card"><details ${i === 0 ? 'open' : ''}>
      <summary class="row between"><span><h2>${esc(w.theme)}</h2><span class="sub">${esc(w.label)}${i === 0 ? ' · þessi vika' : ''}</span></span><span class="tag">${w.days.length} æfingar</span></summary>
      ${w.days.map(d => `<div class="ex"><div class="row between"><h3>${esc(d.focus)}</h3><span class="sub">${esc(d.day)}</span></div>
        <ul class="sub" style="margin:6px 0 0;padding-left:18px">${d.items.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}
    </details></div>`).join('') + `<div class="demo">Sýnidæmi. Þjálfarinn setur inn raunverulegt glímuprógram hvers hóps.</div>`;
}

// ---------- Breyta lyftingaprógrammi ----------
const repsText = it => it._reps ?? it.reps ?? (it.sr || '').replace(/^\d+\s*×\s*/, '');
const wText = it => it._w ?? (it.pct ? `${fmt(it.pct)} %` : (it.w || ''));
function refFor(name) {            // hvaða max-tala á við þegar þyngd er gefin í prósentum
  const n = name.toLowerCase(), mx = S.profile.maxes;
  if (n in mx) return n;
  if (/romanian|rúmensk/.test(n) && 'rúmensk réttstöðulyfta' in mx) return 'rúmensk réttstöðulyfta';
  if (/squat|hnébeygj/.test(n)) return 'hnébeygja';
  if (/bench|bekkpress/.test(n)) return 'bekkpressa';
  if (/deadlift|réttstöðu/.test(n)) return 'réttstöðulyfta';
  return null;
}
function normPlan(plan) {
  for (const w of plan.weeks) for (const d of w.days) {
    d.items = d.items.filter(it => it.name.trim()); ssTidy(d.items);
    for (const it of d.items) {
      it.name = it.name.trim();
      if (it._sr) { const r = String(repsText(it)).trim(); it.reps = /^\d+$/.test(r) ? +r : null; it.sr = `${it.sets}×${r || '?'}`; }
      if (it._w != null) {
        const v = it._w.trim(), pm = v.match(/^(\d+(?:[.,]\d+)?)\s*%$/), km = v.match(/^(\+?)\s*(\d+(?:[.,]\d+)?)\s*(kg)?$/i), ref = pm && (it.ref || refFor(it.name));
        if (pm && ref) { it.ref = ref; it.pct = num(pm[1]); it.w = v; }
        else { it.pct = null; it.w = km ? `${km[1]}${fmt(num(km[2]))} kg` : v; }
      }
      delete it._sr; delete it._reps; delete it._w;
    }
  }
  return plan;
}
const freshDraft = () => { const d = S.draft; if (d && !d.note && !d.media?.length && !d.edited) S.draft = null; };   // drög sem iðkandinn hefur ekki snert
function planCard() {
  const E = ui.planEdit;
  if (!E) return `<div class="card"><div class="row between"><h2>Prógrammið mitt</h2>${S.plan.weeks.length ? '<button class="btn small" data-act="planedit">Breyta</button>' : ''}</div><div class="sub">${esc(S.plan.title)}</div>
      ${S.plan.edited ? `<div class="note">Þú breyttir prógramminu ${dstr(S.plan.edited)} · ${cur().planOrig ? '<button class="linkbtn" data-act="perestore">Sækja upprunalega prógrammið aftur</button>' : ''}</div>
        ${cur().planOrig ? `<details class="note orig"><summary><b>Sjá upprunalega prógrammið</b> <span class="sub">eins og þjálfarinn setti það</span></summary>
          ${cur().planOrig.weeks.map(w => { const now = S.plan.weeks.flatMap(x => x.days); return `<div class="pe-day">${esc(w.label)}</div>` + w.days.map(od => { const nd = now.find(x => x.id === od.id), diff = !nd || itemsKey(nd) !== itemsKey(od);
            return `<div class="sub" style="margin-top:8px">${esc(od.title)} ${diff ? '<span class="tag warn">Breytt</span>' : ''}</div><table class="plan">${planRows(od.items)}</table>`; }).join(''); }).join('')}</details>` : ''}` : ''}
      ${S.plan.rules?.length ? `<details class="help"><summary>Reglur prógrammsins</summary><ul class="sub" style="padding-left:18px">${S.plan.rules.map(r => `<li>${esc(r)}</li>`).join('')}</ul></details>` : ''}
    </div>`;   // vikurnar sjálfar eru undir „Prógröm“
  return `<div class="card"><h2>Breyta prógrammi</h2>
      <div class="sub">Breyttu æfingum, settum, endurtekningum og þyngd. Plúsinn milli æfinga gerir úr þeim superset. „85 %“ reiknast út frá max-tölunni þinni, „60 kg“ er föst þyngd. Þjálfarinn sér að þú breyttir. Upprunalega prógrammið geymist: þú getur alltaf skoðað það eða sótt það aftur.</div>
      ${E.weeks.map((w, wi) => `<details class="ex" data-pw="${wi}" ${ui.planWeek === wi ? 'open' : ''}><summary class="row between"><h3>${esc(w.label)}</h3><span class="sub">${w.days.length} æfingar</span></summary>
        ${w.days.map((d, di) => `<div class="pe-day">${esc(d.title)}</div>
          ${d.items.map((it, ii) => `<div class="pe${ssRole(d.items, ii) ? ' pe-ss' : ''}" data-pe="${wi},${di},${ii}">
            <input class="text" data-pf="name" value="${esc(it.name)}" placeholder="Nafn æfingar" aria-label="Nafn æfingar">
            <div class="pe-row">
              <label class="field"><input inputmode="numeric" data-pf="sets" value="${esc(it.sets)}" aria-label="Sett, ${esc(it.name)}"><span>sett</span></label>
              <label class="field"><input data-pf="reps" value="${esc(repsText(it))}" aria-label="Endurtekningar, ${esc(it.name)}"><span>×</span></label>
              <label class="field"><input data-pf="w" value="${esc(wText(it))}" placeholder="% eða kg" aria-label="Þyngd, ${esc(it.name)}"></label>
              <button class="check del" data-act="pedel" aria-label="Fjarlægja ${esc(it.name)}">×</button>
            </div></div>${ii < d.items.length - 1 ? (L => `<button class="sslink pe-link" data-act="pess" data-pe="${wi},${di},${ii}" aria-pressed="${L}" aria-label="${L ? 'Superset. Ýttu til að taka í sundur' : 'Gera superset úr þessari æfingu og þeirri næstu'}" title="${L ? 'Superset. Ýttu til að taka í sundur' : 'Gera superset'}">${L ? LINK : '+'}</button>`)(!!it.ss && it.ss === d.items[ii + 1].ss) : ''}`).join('')}
          <button class="linkbtn" data-act="peadd" data-pe="${wi},${di}">+ Bæta við æfingu</button>`).join('')}</details>`).join('')}
    </div>
    <div class="savebar"><button class="btn primary grow" data-act="pesave">Vista prógrammið</button><button class="btn" data-act="pecancel">Hætta við</button></div>`;
}

function maxRows(P) {               // max-tölur sem eiga við: þær sem eru skráðar og þær sem prógrammið reiknar út frá. Hnébeygja, bekkpressa og réttstöðulyfta aðeins þegar ekkert annað er til.
  const refs = {}; for (const it of pDays().flatMap(d => d.items || [])) if (it.ref && it.pct && it.ref !== 'líkamsþyngd' && !(it.ref in P.maxes)) refs[it.ref] = null;
  const o = { ...P.maxes, ...refs };
  return Object.keys(o).length ? o : { 'hnébeygja': null, 'bekkpressa': null, 'réttstöðulyfta': null };
}
function viewMe() {
  const P = S.profile;
  return head(esc(P.name), ST.cloud && (!THJ(ST.role) || acting()) ? '' : esc(P.group)) + `
    ${ST.cloud ? '' : `<div class="card"><label class="sub" for="mesel">Skráður inn sem</label>
      <select id="mesel" data-me style="margin-top:6px">${[...ST.athletes].sort((a, b) => abc(a.profile.name, b.profile.name)).map(a => `<option value="${esc(a.id)}" ${a.id === cur().id ? 'selected' : ''}>${esc(a.profile.name)}</option>`).join('')}</select>
      <div class="sub" style="margin-top:6px">Í frumgerðinni velur þú iðkanda hér. Í alvöru útgáfunni ræður innskráningin.</div></div>`}
    <div class="card"><h2>Max-tölur</h2><div class="sub">Þyngdir í prógramminu reiknast út frá þessum tölum.</div>
      ${Object.entries(maxRows(P)).map(([k, v]) => `<div class="set" style="grid-template-columns:1fr 110px"><span class="cap">${esc(k)}</span>
        <label class="field"><input inputmode="decimal" data-max="${esc(k)}" value="${fmt(v)}" aria-label="Max í ${esc(k)}"><span>${mxEin(k)}</span></label></div>`).join('')}
    </div>
    ${planCard()}
    ${liftTimesCard()}
    ${pushCard()}
    ${(S.attendance.synced || S.demo) && fid('maeting') ? `<h2 class="h">Mæting</h2>
    <div class="sub" style="margin:-4px 0 8px">${S.attendance.synced ? `Úr Abler · síðast uppfært ${dstr(S.attendance.synced)}` : 'Úr Abler'}</div>
    ${attBody(S.attendance, 12)}` : ''}
    ${S.demo ? `<div class="demo">Sýnigögn. Raunveruleg mæting kemur úr Abler þegar samstillingin er tengd.</div>` : ''}
    ${ST.cloud && S.mode !== 'coach' ? noticeCard('old') : ''}
    ${ST.cloud && !acting() ? importCard(ST.me) + (ST.role === 'thjalfari' ? bjjCard(ST.me) : '') : ''}
    ${ST.cloud ? (acting() ? `<div class="card"><h2>Þjálfari</h2><div class="sub">Þú ert að skoða appið sem þessi iðkandi.</div><button class="btn block" style="margin-top:10px" data-act="actstop">Hætta og fara í þjálfarasýn</button></div>` : THJ(ST.role) ? `<div class="card"><h2>Þjálfari</h2><button class="btn block" style="margin-top:10px" data-act="mode">Opna þjálfarasýn</button></div>` : '') : `<div class="card"><h2>Þjálfari</h2><div class="sub">Í frumgerðinni geta allir opnað þjálfarasýnina. Í alvöru útgáfunni sér aðeins þjálfarinn hana.</div>
      <button class="btn block" style="margin-top:10px" data-act="mode">Opna þjálfarasýn</button></div>`}
    <div class="card"><h2>Gögnin mín</h2><div class="sub">${ST.cloud ? 'Gögnin þín eru vistuð í gagnagrunni GFK. Aðeins þú og þjálfarinn sjáið þau.' : 'Í þessari frumgerð geymast gögnin aðeins í þessum vafra.'}</div>
      <div class="row" style="margin-top:10px"><button class="btn small" data-act="export">Sækja afrit</button>${ST.cloud ? (acting() ? '' : '<button class="btn small ghost" data-act="signout">Skrá út</button>') : '<button class="btn small ghost" data-act="reset">Endurstilla sýnigögn</button>'}</div>
    </div>`;
}

const head = (h, p) => { document.body.classList.toggle('nomedia', S.mode !== 'coach' && !fid('upptokur')); document.body.classList.toggle('tett', tab === 'program' && S.mode !== 'coach');   // prógrammasíðan: þéttur haus, valið fyrir neðan segir hvar maður er
  $('#top').innerHTML = `<div class="brand"><img src="gfk-logo.svg" alt="Glímufélag Kópavogs"><span class="eyebrow">${S.mode === 'coach' ? 'Þjálfari' : 'Iðkendaapp'}</span></div><div class="belti" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div><h1>${h}</h1><p>${p || ''}</p>`; return ''; };

// ---------- Þjálfarasýn ----------
// Hópar: aðeins þjálfari sér þá og setur. Í skýinu eru þeir tveir; í staðbundnu frumgerðinni ráða gögnin.
const GROUPS = () => ST.cloud ? ['9-11 ára', '12-14 ára', '15-17 ára', 'Aðrir'] : [...new Set(ST.athletes.filter(a => a.role !== 'thjalfari').map(a => a.profile.group))];
const AUKAH = () => [...new Set(ST.athletes.flatMap(a => a.profile.extra || []))].sort(abc);   // aukahópar með eigin heiti (17.12.2026), t.d. Föruneyti feitra feðra
const athletes = (coachToo = false) => ST.athletes.filter(a => coachToo || !THJ(a.role)).map(a => ({ coach: THJ(a.role), extra: a.profile.extra || [], group: a.profile.group, elite: !!a.profile.elite, code: a.code, linked: a.linked, email: a.email, id: a.id, name: a.profile.name, maxes: a.profile.maxes, sessions: a.sessions, attendance: a.attendance, plan: a.plan, cond: a.cond }));
const planDays = a => (a.plan?.weeks || []).reduce((n, w) => n + w.days.length, 0);
const daysAgo = d => Math.round((new Date(iso(new Date()) + 'T12:00') - new Date(d + 'T12:00')) / 864e5);
const agoTxt = n => n <= 0 ? 'í dag' : n === 1 ? 'í gær' : `fyrir ${n} dögum`;
const unseenCount = () => athletes().reduce((n, a) => n + a.sessions.filter(s => s.seen === false).length, 0);
function athleteSummary(a) {
  const wk = iso(monday(new Date()));
  const last = a.sessions.reduce((m, s) => !s.cond && !s.aux && !s.skipped && s.date > m ? s.date : m, '');
  return { last, since: last ? daysAgo(last) : null,
    ...(([p, w]) => ({ fol: p, week: w || {} }))(follow(a, 2)),   // síðasta heila vika og vikan núna: klárað af áætlun
    liftsWeek: a.sessions.filter(s => !s.skipped && !s.cond && !s.aux && s.date >= wk).length,
    attWeek: a.attendance.synced ? a.attendance.items.filter(x => x.date >= wk).length : null,
    done: new Set(a.sessions.filter(s => !s.skipped).map(s => s.dayId).filter(Boolean)).size,
    unseen: a.sessions.filter(s => s.seen === false).length };
}
// ---------- Æfing margra iðkenda af einni mynd ----------
const normName = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ð/g, 'd').replace(/þ/g, 'th').replace(/æ/g, 'ae').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
function matchAthlete(name, list) {   // parar nafn af mynd við iðkanda; '' ef ekkert eða fleiri en eitt passar
  const n = normName(name); if (!n) return '';
  const L = list.map(x => [x.id, normName(x.name)]);
  const one = f => { const m = L.filter(([, v]) => f(v)); return m.length === 1 ? m[0][0] : null; };
  const t = n.split(' ');
  return one(v => v === n) ?? one(v => v.startsWith(n + ' ')) ?? one(v => t.every(w => v.split(' ').some(p => p === w)))
    ?? one(v => v.split(' ')[0] === t[0] && t.slice(1).every(w => v.split(' ').slice(1).some(p => p.startsWith(w)))) ?? '';
}
function viewBatch(everyone) {
  const b = ui.batch, n = new Set(b.rows.map(r => r.aid).filter(Boolean)).size;
  return head('Æfing hópsins', 'Farðu yfir áður en þú vistar') + `
    <div class="card">
      <label class="row" style="gap:10px"><span class="sub">Dagsetning</span>
        ${dateField('data-bdate', b.date)}</label>
      ${b.note ? `<div class="note">${esc(b.note)}</div>` : ''}
    </div>
    ${b.rows.map((r, i) => `<div class="card">
      <div class="sub">Á myndinni: <b>${esc(r.name || 'ekkert nafn')}</b></div>
      <select data-brow="${i}" aria-label="Iðkandi fyrir ${esc(r.name)}" style="margin-top:6px">
        <option value="">Sleppa (vista ekki)</option>
        ${[...everyone].sort((a, b) => abc(a.name, b.name)).map(x => `<option value="${esc(x.id)}" ${x.id === r.aid ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      ${r.aid ? '' : '<div class="note">Fann ekki iðkandann. Veldu hann í listanum eða slepptu línunni.</div>'}
      ${r.exercises.map(e => `<div class="row between" style="margin-top:8px"><b>${esc(e.name)}</b><span class="sub" style="text-align:right">${esc(summ(e.sets))}${e.txt ? ` · ${esc(e.txt)}` : ''}</span></div>`).join('')}
    </div>`).join('') || '<div class="card"><div class="sub">Fann enga æfingu á myndinni.</div></div>'}
    <button class="btn primary block" data-act="batchsave" ${n ? '' : 'disabled'}>${ui.saving ? 'Vista…' : `Vista á ${n} ${n === 1 ? 'iðkanda' : 'iðkendur'}`}</button>
    <button class="btn block ghost" style="margin-top:8px" data-act="batchcancel">Hætta við</button>`;
}
// Sett lesið af mynd (23.12.2026): sekúndur fylgja með þegar æfingin er tímamæld („12 × 20 sek“), og texti í stað þyngdar („létt teygja“) fer í athugasemd lyftunnar.
const scanSet = x => ({ kg: x.kg ?? null, reps: x.sek != null ? null : x.reps ?? null, ...(x.sek != null ? { sek: x.sek } : {}), done: true });
async function scanGroup(file) {
  ui.scanning = true; render();
  try {
    const list = athletes();
    const names = [...new Set(list.flatMap(x => (x.plan?.weeks || []).flatMap(w => w.days.flatMap(d => d.items.map(it => it.name)))))];
    const r = await sky.readPhoto(await shrink(file, 2000), 'image/jpeg', names, 'hopur');
    const rows = (r.athletes || []).map(x => ({ name: (x.name || '').trim(), exercises: (x.exercises || []).filter(e => e.name && e.sets?.length) })).filter(x => x.exercises.length)
      .map(x => ({ ...x, aid: matchAthlete(x.name, list) }));
    rows.sort((a, b) => abc(a.name, b.name));
    ui.batch = { date: iso(new Date()), note: r.note || '', rows }; window.scrollTo(0, 0);
  } catch (e) { toast(e.message || 'Tókst ekki að lesa myndina'); }
  ui.scanning = false; render();
}
async function saveBatch() {
  const b = ui.batch, by = new Map();
  for (const r of b.rows) if (r.aid) by.set(r.aid, [...(by.get(r.aid) || []), ...r.exercises]);
  ui.saving = true; render();
  let n = 0; const done = new Set();
  try {
    for (const [aid, ex] of by) {
      const s = { id: `s-${Date.now()}-${n}`, date: b.date, dayId: null, title: 'Lyftingaæfing', note: '', media: [],
        entries: ex.map(e => ({ name: e.name.trim(), ...(e.txt ? { note: String(e.txt).trim().slice(0, 300) } : {}), sets: e.sets.map(scanSet) })) };
      await sky.importSessions(aid, [s]);
      ST.athletes.find(x => x.id === aid).sessions.push({ ...s, seen: true }); n++; done.add(aid);
    }
    ui.batch = null; toast(`Vistað á ${n} ${n === 1 ? 'iðkanda' : 'iðkendur'}`);
  } catch (e) { toast(n ? `Vistaði ${n}, svo kom villa. Reyndu aftur.` : 'Tókst ekki að vista'); for (const r of b.rows) if (done.has(r.aid)) r.aid = ''; }
  ui.saving = false; persist(); render();
}
// ---------- Tilkynningar þjálfara ----------
let NT;   // undefined: ósótt · null: í sókn · { list, read }
// Er iðkandi/þjálfari að skrifa texta sem er ekki vistaður jafnóðum? Þá má ekki teikna upp á nýtt (textinn þurrkast).
const writing = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '') || [...document.querySelectorAll('textarea, input[type=text], input:not([type])')].some(el => el.value && !('note' in el.dataset) && !('exnote' in el.dataset) && !el.dataset.mtext && !el.dataset.max);
const loadNT = () => { if (NT === undefined) NT = null; sky.notices().then(x => { const same = JSON.stringify(x) === JSON.stringify(NT); NT = x; if (!same && !writing()) render(); }).catch(() => { NT = NT || { list: [], read: [] }; }); };
const ntHit = (n, id, group, elite, extra = []) => n.idkandi_id ? n.idkandi_id === id : n.hopur === 'Allir' || (n.hopur === 'Afrekshópur' && elite) || n.hopur === group || extra.includes(n.hopur);   // idkandi_id: persónuleg fyrirmæli á einn iðkanda
const ntRead = (n, id) => NT.read.some(r => r.tilkynning_id === n.id && r.idkandi_id === id);
const ntDate = t => dstr(iso(new Date(t)));
const ntBody = n => n.texti ? `<p style="white-space:pre-line;margin:8px 0 0;font-size:var(--f5)">${esc(n.texti)}</p>` : '';
// Fókus vikunnar: tilkynning með fyrirsögn sem byrjar á „Fókus vikunnar“. Sú nýjasta (innan 8 daga) er sýnd sem sérstakt spjald
// með tölusettum línum og helst uppi alla vikuna, líka eftir að hún er lesin. Eldri fókus fer í listann með öðrum tilkynningum.
const FOKUS = 'Fókus vikunnar', isFocus = n => (n.titill || '').trim().toLowerCase().startsWith(FOKUS.toLowerCase());
function focusCard(n, a) {
  const L = (n.texti || '').split(/\n+/).map(x => x.replace(/^\s*(\d+[.)]|[-•*])\s*/, '').trim()).filter(Boolean), read = ntRead(n, a.id);
  return `<div class="card notice"><div class="row between"><h2>${esc(n.titill)}</h2><span class="sub">${read ? 'Lesið ✓ · ' : ''}${ntDate(n.stofnad)}</span></div>
      <ol class="focus">${L.map((x, i) => `<li><i>${i + 1}</i><span>${esc(x)}</span></li>`).join('')}</ol>
      ${read || acting() ? '' : `<button class="btn block" style="margin-top:10px" data-act="ntread" data-id="${esc(n.id)}">Lesið</button>`}</div>`;
}
// Nýtt frá þjálfara: endurgjöf síðustu 14 daga sem iðkandinn hefur ekki merkt lesna. Textinn sjálfur er sýndur, ekki bara merki á færslunni.
const FB_KEY = 'gfk-endurgjof-lesin', fbKey = s => `${s.id}|${s.coach.date}|${s.coach.text.length}`, fbRead = () => new Set(JSON.parse(localStorage.getItem(FB_KEY) || '[]'));
const fbNew = () => { const since = iso(addDays(new Date(), -14)), read = fbRead();
  return S.sessions.filter(s => s.coach?.text && s.coach.date >= since && !s.coach.read && !read.has(fbKey(s)) && !(grHas(s) && s.coach.text === GR_NT)).sort((a, b) => b.coach.date.localeCompare(a.coach.date)); };
// Ný endurgjöf birtist á undan öllu öðru þegar iðkandinn opnar appið (ósk Eiðs 17.12.2026). „Búinn að horfa“ færir hana í Dagbók → Endurgjöf; „Horfa seinna“ geymir hana á forsíðunni og hún kemur aftur við næstu opnun.
function fbGate(s, n) {
  const g = grHas(s), std = g && s.coach.text.startsWith(GR_STD);
  return head('Endurgjöf', 'Frá þjálfaranum þínum') + (acting() ? `<div class="note coach" style="margin:0 0 12px">Svona birtist endurgjöfin hjá <b>${esc(cur().profile.name)}</b> þegar appið er opnað.</div>` : '') + `<div class="card fb"><div class="row between"><b>${esc(s.skipped ? 'Komst ekki á æfingu' : s.title || 'Æfing')}</b><span class="sub">${dstr(s.date)}</span></div>
      ${std ? '' : `<p>${esc(s.coach.text)}</p>`}${g ? grVideos(s, true) : ''}
      ${acting() ? '<button class="btn primary block" style="margin-top:16px" data-act="fblater">Halda áfram</button>' : `<button class="btn primary block" style="margin-top:16px" data-act="fbread" data-id="${esc(s.id)}">${g ? 'Búinn að horfa' : 'Lesið'}</button>
      <button class="linkbtn" data-act="fblater" style="display:block;margin:10px auto 0">${g ? 'Horfa seinna' : 'Lesa seinna'}</button>`}</div>
    <div class="sub" style="text-align:center">${n > 1 ? `Endurgjöf 1 af ${n}. ` : ''}Geymist undir Dagbók → Endurgjöf.${g ? ' Þjálfarinn sér hvað þú hefur horft á mikið.' : ''}</div>`;
}
function coachCard() {
  return fbNew().slice(0, 3).map(s =>
    `<div class="card fb"><div class="row between"><b>${grHas(s) ? 'Myndbandsgreining frá þjálfara' : 'Nýtt frá þjálfara'}</b><span class="sub">${dstr(s.coach.date)}</span></div>
      ${grHas(s) && s.coach.text.startsWith(GR_STD) ? '' : `<p>${esc(s.coach.text)}</p>`}${grHas(s) ? (n => ui.grOpen === s.id ? grVideos(s, true) + `<button class="linkbtn" data-act="grtoggle" data-id="${esc(s.id)}" style="display:block;margin:6px 0 10px">Fela myndböndin</button>`
        : `<button class="btn primary block" data-act="grtoggle" data-id="${esc(s.id)}" style="margin:8px 0 10px">Horfa · ${n} ${n === 1 ? 'myndband' : 'myndbönd'}</button>`)(grMs(s).length) : ''}
      <div class="row between"><button class="linkbtn" data-act="fbopen" data-id="${esc(s.id)}">${esc(s.skipped ? 'Komst ekki á æfingu' : s.title || 'Æfing')} · ${dstr(s.date).replace(/\.$/, '')} ›</button>${acting() ? '' : `<button class="btn small" data-act="fbread" data-id="${esc(s.id)}">${grHas(s) ? 'Búinn að horfa' : 'Lesið'}</button>`}</div></div>`).join('');
}
const ntMine = () => { const a = cur(); return (NT?.list || []).filter(n => !n.fjarlaegd && ntHit(n, a.id, a.profile.group, a.profile.elite, a.profile.extra)); };
const ntFresh = () => { const a = cur(); return ntMine().filter(n => !isFocus(n) && !ntLokid(n, a)); };
// Ólesin tilkynning birtist eins og heilsutékkið (ósk Eiðs 22.12.2026): appið opnast ekki fyrr en iðkandinn hefur merkt hana lesna.
// Tilkynning tengd æfingu (28.12.2026): þjálfari tengir tilkynningu á einn iðkanda við skráða æfingu (n.aefing = { sid, condId | dayId, titill, dags, cond }).
// Iðkandinn svarar í glugganum: hleður inn mynd (m.nt = auðkenni tilkynningar) eða velur „Tók ekki mynd“ (s.ntm = { nt, g }). Vött má slá inn í leiðinni.
// Tilkynningin telst lesin þegar svarið er komið; „Lesið“ eitt dugar ekki. Finnist æfingin ekki lengur er tilkynningin venjuleg.
const ntSes = (n, L = S.sessions) => n?.aefing?.sid ? (L || []).find(x => x.id === n.aefing.sid && !x.skipped) || null : null;
const ntmSvar = (n, s) => !s ? null : (s.media || []).some(m => m.nt === n.id) ? 'mynd' : s.ntm?.nt === n.id && s.ntm.g ? 'ekki' : null;
// 29.12.2026: tilkynning tengd lyftingaæfingu getur beðið um myndband af fleiri en einni lyftu (aefing.lyftur). Hver lyfta fær sína línu og myndbandið fer
// sömu leið og önnur lyftumyndbönd (uppInput), svo það fær heiti lyftunnar. Svarið „Tók ekki upp“ geymist á æfingunni (upp[heiti].g) eins og í max-glugganum.
// 29.12.2026: greiningarmyndband í tilkynningu (aefing.greiningar = [{ sid, mid, ex, dags, drive }]). Myndbandið er líka vistað sem greining á lyftuna (s.gr),
// svo það sést áfram undir Dagbók. Spilarinn er sá sami og á greiningum (afrit úr lokuðu geymslunni), svo áhorfið mælist eins. Áhorf er ekki skilyrði fyrir að loka.
const ntGr = n => Array.isArray(n?.aefing?.greiningar) ? n.aefing.greiningar.filter(g => g && typeof g.drive === 'string' && /^[\w-]{20,80}$/.test(g.drive)) : [];
const ntGrT = g => `${g.ex || 'Myndband'}${g.dags ? ' ' + dstr(g.dags).replace(/\.$/, '') : ''}`;
function ntGrHtml(n, own) {           // iðkandi: spilari fyrir hvert myndband, með heiti lyftu og dagsetningu
  const L = ntGr(n); if (!L.length) return ''; const wait = new Date(n.stofnad).getTime() + 30 * 6e4;
  return L.map(g => `<h4 style="margin:14px 0 6px">${esc(g.ex || 'Myndband')}${g.dags ? ` <span class="sub">· ${dstr(g.dags, true)}</span>` : ''}</h4>
    <div class="grvid grwait" data-gv="${esc(g.drive)}" data-own="${esc(own)}" data-t="${esc(g.ex || 'myndband')}"${wait > Date.now() ? ` data-wait="${wait}"` : ''}></div>`).join('') + '<div class="sub" style="margin-top:8px">Geymist undir Dagbók → Endurgjöf. Þjálfarinn sér hvað þú hefur horft á mikið.</div>';
}
function ntGrRead(n) {                // tilkynningin lesin: endurgjöfin sem fylgdi henni telst þá lesin líka
  [...GVW.keys()].forEach(gvSend);
  for (const g of ntGr(n)) { const x = S.sessions.find(q => q.id === g.sid); if (x?.coach && !x.coach.read && x.coach.text === GR_NT) fbMark(x); }
}
function ntGvRows(id) {               // þjálfari: áhorf á hvert myndband tilkynningar
  const n = (NT?.list || []).find(q => q.id === id), L = ntGr(n); if (!L.length) return ''; if (!GVS) return 'Sæki áhorf …';
  return L.map(g => { const by = {}; GVS.filter(e => e.idkandi_id === n.idkandi_id && e.stadur === g.drive).forEach(e => { by[e.gogn.v] = Math.max(by[e.gogn.v] || 0, e.gogn.p); });
    const k = Object.keys(by).length, top = Math.max(0, ...Object.values(by)), af = (GAS || []).find(q => q.idkandi_id === n.idkandi_id && q.drive === g.drive);
    return `${esc(ntGrT(g))}: ${k ? `horft á ${top} %${k > 1 ? ` · ${k} sinnum` : ''}` : 'ekkert áhorf skráð'}${af?.stada === 'villa' ? '<br><span class="chg">Spilast ekki í spilara appsins: hlekkurinn er ekki opinn eða skráin yfir 50 MB.</span>' : GAS && !af && Date.now() - new Date(n.stofnad) < 6e5 ? ' · afrit á leiðinni' : ''}`; }).join('<br>');
}
const ntGrOpts = a => [...(a?.sessions || [])].filter(x => !x.skipped && !x.cond).sort((p, q) => q.date.localeCompare(p.date) || String(q.id).localeCompare(String(p.id))).slice(0, 12)
  .flatMap(x => (x.media || []).filter(m => m.kind === 'video' && !/-s$/.test(m.id)).map(m => ({ sid: x.id, mid: m.id, ex: m.ex || 'Myndband', dags: x.date, has: grL(x.gr?.[m.id]).length > 0 })));
const ntGrSave = () => { ntSvSave(); document.querySelectorAll('[data-ntgi]').forEach(r => { const g = (ui.ntGr ||= [])[+r.dataset.ntgi]; if (g) { g.k = r.querySelector('[data-ntgsel]')?.value || ''; g.link = r.querySelector('[data-ntgl]')?.value.trim() || ''; } }); ui.ntTitle = $('#nttitle')?.value || ''; ui.ntText = $('#nttext')?.value || ''; };
function ntGrForm(one) {              // þjálfari: eitt eða fleiri greiningarmyndbönd, hvert með lyftu og Drive-hlekk
  const O = ntGrOpts(one), L = ui.ntGr || [];
  return `<div class="sub" style="margin-top:12px"><b>Greiningarmyndband (valfrjálst)</b></div>${!O.length ? '<div class="sub" style="margin-top:4px">Engin myndbönd af lyftum í síðustu æfingum. Greining er tengd við myndband sem iðkandinn hlóð inn.</div>' : L.map((g, i) => `<div data-ntgi="${i}" style="margin-top:8px">
      <select data-ntgsel aria-label="Æfing og lyfta, myndband ${i + 1}"><option value="">Æfing og lyfta…</option>${O.map(o => `<option value="${esc(o.sid + '|' + o.mid)}" ${g.k === o.sid + '|' + o.mid ? 'selected' : ''}>${esc(dstr(o.dags).replace(/\.$/, '') + ' · ' + o.ex + (o.has ? ' · greining til' : ''))}</option>`).join('')}</select>
      <div class="row" style="gap:8px;margin-top:6px"><input class="text grow" data-ntgl inputmode="url" autocomplete="off" placeholder="Drive-hlekkur á greiningarmyndband" aria-label="Drive-hlekkur á greiningarmyndband ${i + 1}" value="${esc(g.link || '')}" style="height:44px;min-width:0">
      <button class="btn small" style="min-height:44px" data-act="ntgdel" data-v="${i}" aria-label="Fjarlægja myndband ${i + 1}">Fjarlægja</button></div></div>`).join('') + `
    <button class="btn small" style="min-height:44px;margin-top:8px" data-act="ntgadd">${L.length ? 'Bæta við öðru myndbandi' : 'Bæta við greiningarmyndbandi'}</button>
    ${L.length ? '<div class="sub" style="margin-top:6px">Myndbandið þarf að vera í möppu iðkandans undir „Iðkendaapp – greiningarmyndbönd“, opið öllum með hlekkinn og undir 50 MB. Annars spilast það ekki í spilara appsins.</div>' : ''}`}`;
}
// 29.12.2026: iðkandi svarar beint í tilkynningu. Reitirnir eru í aefing.svor = [{ id, t: 'max', k } | { id, t: 'texti', q }] og svörin í töflunni
// tilkynning_svor, ein lína á reit (NT.svor). Max-svar fer á sama stað og þegar iðkandinn breytir tölunni á „Ég“. Tilkynningin lokast þegar öllum reitum
// er svarað og kemur aftur þangað til. Þjálfari í iðkendasýn getur aðeins svarað fyrir prufuiðkanda.
let SVSEND = null;                     // prófun á localhost getur sett eigin sendingu
const ntSv = n => Array.isArray(n?.aefing?.svor) ? n.aefing.svor.filter(f => f && typeof f.id === 'string' && /^[a-z0-9]{1,12}$/.test(f.id) && (f.t === 'max' ? typeof f.k === 'string' && !!f.k : f.t === 'texti' && typeof f.q === 'string' && !!f.q)).slice(0, 8) : [];
const ntSvA = (n, id) => (NT?.svor || []).filter(r => r.tilkynning_id === n.id && r.idkandi_id === id);
const ntSvOf = (n, id, f) => ntSvA(n, id).find(r => r.reitur === f.id) || null;
const ntSvVantar = (n, id) => ntSv(n).filter(f => !ntSvOf(n, id, f));
const ntSvMa = () => !acting() || !!cur().prufa;
const ntUppOk = (n, L) => { const s = ntSes(n, L); return !s || (ntLyf(n, s).length ? ntlAllt(n, s) : !!ntmSvar(n, s)); };
const ntLd = n => /^\d{4}-\d\d-\d\d$/.test(n?.aefing?.lyftidagar?.vika || '') ? n.aefing.lyftidagar : null;   // 30.12.2026: beðið um lyftingadaga vikunnar (niðurtröppun, mótsvika)
const ntLdSt = (n, a) => { const q = ntLd(n); if (!q) return null; const L = ltWeek(a, new Date(q.vika + 'T12:00')); return L.hver === 'thjalfari' ? 'thj' : L.hver === 'vika' ? 'valid' : iso(new Date()) >= q.vika || !L.n ? 'lidid' : 'velja'; };   // liðið: vikan er byrjuð og föstu dagarnir gilda
const ntLokid = (n, a) => ntLd(n) && ntLdSt(n, a) !== 'thj' ? ntRead(n, a.id) || ntLdSt(n, a) !== 'velja' : !ntSv(n).length ? ntRead(n, a.id) : !ntSvVantar(n, a.id).length && (ntRead(n, a.id) || ntUppOk(n, a.sessions));   // með svarreitum: lokuð þegar öllu er svarað, líka þótt „lesið“ hafi ekki náð að vistast
const ntSvLina = (f, r) => f.t === 'max' ? `<span class="cap">${esc(f.k)}</span>: ${r ? (r.fyrra != null ? fmt(+r.fyrra) + ' → ' : '') + `<b style="color:var(--text)">${fmt(num(r.gildi))} ${mxEin(f.k)}</b>` : 'ósvarað'}` : `${esc(f.q)} ${r ? `<b style="color:var(--text)">${esc(r.gildi)}</b>` : 'ósvarað'}`;
function ntSvForm(n, ro) {             // iðkandi: reitirnir undir textanum. Max-reitur byrjar tómur og núverandi tala stendur við hliðina.
  const id = cur().id, F = ntSv(n); if (!F.length) return '';
  const V = ui.ntSvV || {}, open = F.filter(f => !ntSvOf(n, id, f));
  return `<div class="mxlist">${F.map(f => { const r = ntSvOf(n, id, f), key = n.id + '|' + f.id, now = f.t === 'max' ? S.profile.maxes?.[f.k] : null;
    return f.t === 'max' ? `<div class="mxrow"><span class="grow"><b class="cap">${esc(f.k)}</b><br><span class="sub">${r ? (r.fyrra != null ? 'Var ' + fmt(+r.fyrra) + ' ' + mxEin(f.k) : 'Svarað') : now ? 'Núna: ' + fmt(now) + ' ' + mxEin(f.k) : 'Engin tala skráð'}</span></span>${r ? `<span class="mxok">✓ ${fmt(num(r.gildi))} ${mxEin(f.k)}</span>`
        : `<label class="field" style="width:124px;flex:none"><input inputmode="decimal" autocomplete="off" data-ntsv="${esc(key)}" value="${esc(V[key] || '')}" aria-label="Rétt max í ${esc(f.k)}"${ro ? ' disabled' : ''}><span>${mxEin(f.k)}</span></label>`}</div>`
      : `<div class="mxrow gate"><span class="grow"><b>${esc(f.q)}</b></span>${r ? `<span style="width:100%"><span class="mxok">✓</span> ${esc(r.gildi)}</span>` : `<textarea data-ntsv="${esc(key)}" maxlength="500" rows="2" placeholder="Svarið þitt" aria-label="${esc(f.q)}" style="width:100%"${ro ? ' disabled' : ''}>${esc(V[key] || '')}</textarea>`}</div>`; }).join('')}</div>
    ${open.length ? `<button class="btn primary block" style="margin-top:14px" data-act="ntsvsend" data-id="${esc(n.id)}"${ro ? ' disabled' : ''}>Senda svar</button>` : ''}`;
}
const ntSvSave = () => { document.querySelectorAll('[data-ntsvi]').forEach(r => { const g = (ui.ntSv ||= [])[+r.dataset.ntsvi]; if (g) { if (g.t === 'max') g.k = r.querySelector('[data-ntsvk]')?.value || ''; else g.q = r.querySelector('[data-ntsvq]')?.value || ''; } }); };
function ntSvFormC(one) {              // þjálfari: einn eða fleiri svarreitir, max-tala (lyfta úr max-tölum iðkandans) eða stutt spurning
  const M = Object.entries(ST.athletes.find(a => a.id === one.id)?.profile.maxes || {}).filter(([k, v]) => v && !/þyngd/i.test(k)).sort((p, q) => abc(p[0], q[0])), L = ui.ntSv || [];
  return `<div class="sub" style="margin-top:12px"><b>Svar frá iðkanda (valfrjálst)</b></div>${L.map((g, i) => `<div data-ntsvi="${i}" class="row" style="gap:8px;margin-top:8px">${g.t === 'max'
      ? `<select data-ntsvk class="grow" style="min-width:0" aria-label="Max-tala, reitur ${i + 1}"><option value="">Max-tala: veldu lyftu…</option>${M.map(([k, v]) => `<option value="${esc(k)}" ${g.k === k ? 'selected' : ''}>${esc(k[0].toUpperCase() + k.slice(1) + ' · ' + fmt(v) + ' ' + mxEin(k))}</option>`).join('')}</select>`
      : `<input class="text grow" data-ntsvq maxlength="200" autocomplete="off" placeholder="Stutt spurning" aria-label="Spurning, reitur ${i + 1}" value="${esc(g.q || '')}" style="height:44px;min-width:0">`}
      <button class="btn small" style="min-height:44px" data-act="ntsvdel" data-v="${i}" aria-label="Fjarlægja reit ${i + 1}">Fjarlægja</button></div>`).join('')}
    <div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap"><button class="btn small" style="min-height:44px" data-act="ntsvadd" data-v="max"${M.length ? '' : ' disabled'}>Bæta við max-tölu</button><button class="btn small" style="min-height:44px" data-act="ntsvadd" data-v="texti">Bæta við spurningu</button></div>
    ${L.length ? '<div class="sub" style="margin-top:6px">Iðkandinn svarar í tilkynningunni. Max-svar uppfærir töluna hans á „Ég“.</div>' : M.length ? '' : '<div class="sub" style="margin-top:4px">Engar max-tölur skráðar hjá iðkandanum.</div>'}`;
}
function ntSvCollect(fyrir = []) {     // reitirnir úr forminu; null ef eitthvað vantar (og þá er sagt hvað)
  ntSvSave(); const out = [], used = new Set(fyrir.map(f => f.id)); let i = 1;
  for (const g of ui.ntSv || []) {
    if (g.t === 'max' && !g.k) { toast('Veldu lyftu eða fjarlægðu reitinn'); return null; }
    if (g.t !== 'max' && !(g.q || '').trim()) { toast('Skrifaðu spurningu eða fjarlægðu reitinn'); return null; }
    if (g.t === 'max' && [...fyrir, ...out].some(f => f.t === 'max' && f.k === g.k)) { toast('Sama max-talan er valin tvisvar'); return null; }
    let id; do { id = 'r' + i++; } while (used.has(id)); used.add(id);
    out.push(g.t === 'max' ? { id, t: 'max', k: g.k } : { id, t: 'texti', q: g.q.trim().slice(0, 200) }); }
  if (fyrir.length + out.length > 8) { toast('Mest átta svarreitir í einni tilkynningu'); return null; }
  return out;
}
const SV_K = 'gfk-svor-sed', svSed = () => localStorage.getItem(SV_K) || '';
const svNy = () => (NT?.svor || []).filter(r => r.stofnad > svSed() && r.idkandi_id !== SELF && (NT.list || []).some(n => n.id === r.tilkynning_id && !n.fjarlaegd));   // þjálfari: svör sem eru ekki merkt skoðuð í þessu tæki
const svNyN = () => new Set(svNy().map(r => r.tilkynning_id + '|' + r.idkandi_id)).size;
function svCard() {                    // Innsent hjá þjálfara: ný svör við tilkynningum
  const R = svNy(); if (!R.length) return '';
  const G = [...new Set(R.map(r => r.tilkynning_id + '|' + r.idkandi_id))].map(k => { const [nid, aid] = k.split('|'), n = NT.list.find(x => x.id === nid); return { n, a: athletes(true).find(x => x.id === aid), R: R.filter(r => r.tilkynning_id === nid && r.idkandi_id === aid) }; }).sort((p, q) => abc(p.a?.name || '', q.a?.name || ''));
  return `<div class="card"><h2>Svör við tilkynningum</h2><ul class="list">${G.map(g => `<li><div class="row between"><b>${esc(g.a?.name || 'Iðkandi')}</b><span class="sub">${ntDate(g.R[0].stofnad)}</span></div>
      <div class="sub">${esc(g.n.titill)}<br>${ntSv(g.n).filter(f => g.R.some(r => r.reitur === f.id)).map(f => ntSvLina(f, g.R.find(r => r.reitur === f.id))).join('<br>')}</div></li>`).join('')}</ul><button class="linkbtn" data-act="svsed">Merkja skoðað</button></div>`;
}
const ntLyf = (n, s) => s && !s.cond && Array.isArray(n?.aefing?.lyftur) ? n.aefing.lyftur.filter(x => typeof x === 'string' && x) : [];
// 29.12.2026: myndband telst komið þegar skráin er komin (á Drive, í geymslunni eða farin upp úr þessu tæki), ekki þegar færsla um það er til.
// Í eigin tæki telst skrá sem er að hlaðast upp líka svar. 'fast': færslan er til en skráin fór ekki upp og er ekki í tækinu, eða upphleðslan brást. 'bid': þjálfari sér færslu en enga skrá.
const vidHer = m => !!m.drive || !ST.cloud || sky.mediaSeen(m.id) || sky.mediaUp(m.id) === 'done';
const sesMin = s => (ST.athletes.find(a => a.id === SELF)?.sessions || []).includes(s);
const ntlSt = (s, name) => { const V = uppVid(s, name); if (V.some(vidHer)) return 'ok'; if (s.upp?.[name]?.g) return 'gl'; if (!V.length) return null;
  return !sesMin(s) ? 'bid' : V.some(m => sky.mediaUp(m.id) === 'wait') ? 'ok' : 'fast'; };
const ntlOk = st => st === 'ok' || st === 'gl';
const ntlAllt = (n, s) => { const L = ntLyf(n, s); return L.length > 0 && L.every(x => ntlOk(ntlSt(s, x))); };
function ntlCheck(x) {                 // eftir hvert svar: tilkynningin telst lesin þegar öllum lyftum hennar er svarað
  let k = 0; for (const n of NT?.list || []) if (!n.fjarlaegd && n.aefing?.sid === x.id && !ntRead(n, cur().id) && ntlAllt(n, x) && !ntSvVantar(n, cur().id).length) { ntDone(n); k++; } return k; }
function ntmTag(n, s) {                // staðan í lista þjálfara: [texti, vantar svar]
  const L = ntLyf(n, s);
  if (L.length) { const k = L.filter(x => ntlSt(s, x) === 'ok').length, g = L.filter(x => ntlSt(s, x) === 'gl').length;
    const b = L.filter(x => ntlSt(s, x) === 'bid').length;
    return [k === L.length ? (k > 1 ? 'Öll komin' : 'Myndband komið') : k || b ? `${k} af ${L.length} komin` : g === L.length ? 'Tók ekki upp' : 'Ósvarað', k + g < L.length]; }
  const sv = ntmSvar(n, s); return [sv === 'mynd' ? 'Mynd komin' : sv === 'ekki' ? 'Tók ekki mynd' : 'Ósvarað', !sv];
}
const ntlDef = xs => Object.keys(xs?.upp || {}).filter(n => { const V = uppVid(xs, n); return !V.length || V.every(m => mMiss.has(m.id)); });   // átti að taka upp og myndbandið vantar eða er ekki komið úr símanum
const ntlNofn = xs => [...new Set((xs?.entries || []).map(e => e.name).filter(Boolean))];
const ntmVott = (s, F = sesF(s)) => !s?.cond ? [] : F.filter(f => cfUr(f) === 'watts' || (cfUr(f) === 'maxw' && F !== COND_F));   // hámarksvött aðeins ef æfingin biður um þau
const ntmHaus = n => `<div class="note" style="margin-top:12px"><b>${esc(n.aefing.titill || 'Æfing')}</b><br><span class="sub">${n.aefing.cond ? 'Þolæfing' : 'Lyftingaæfing'} · ${n.aefing.dags ? dstr(n.aefing.dags, true) : ''}</span></div>`;
function ntmForm(n, s, ro) {          // svarhluti gluggans; sami í glugganum og á spjaldinu undir Prógröm. ro: þjálfari í iðkendasýn sér formið en getur ekki svarað
  const L = ntLyf(n, s);
  if (L.length) return ntmHaus(n) + `<div class="mxlist">${L.map(x => { const st = ntlSt(s, x);
    return `<div class="mxrow gate"><span class="grow"><b>${esc(x)}</b></span>${st === 'ok' ? '<span class="mxok">✓ Komið</span>' : st === 'gl' ? '<span class="sub">Tók ekki upp</span>' : ro ? `<span class="sub chg">${st === 'bid' ? 'Ekki komið úr síma' : 'Ósvarað'}</span>`
      : st === 'fast' ? `<span class="mxval"><span class="sub chg">Myndbandið fór ekki upp úr símanum.</span><label class="btn small primary">Hlaða inn aftur${uppInput(s.id, x)}</label><button class="btn small" data-act="upretry">Reyna aftur</button></span>`
      : `<span class="mxval"><label class="btn small primary">Hlaða inn myndbandi${uppInput(s.id, x)}</label><button class="btn small" data-act="mxno" data-id="${esc(s.id)}" data-ex="${esc(x)}">Tók ekki upp</button></span>`}</div>`; }).join('')}</div>` +
    (!ro && ntlAllt(n, s) && !ntSvVantar(n, cur().id).length ? `<button class="btn primary block" style="margin-top:14px" data-act="ntread" data-id="${esc(n.id)}">Lesið</button>` : '');   // 29.12.2026: öllum lyftum þegar svarað (myndband var til fyrir): annars er enginn hnappur og appið opnast ekki
  const V = ntmVott(s).filter(f => s.res?.[f[0]] == null || s.res[f[0]] === '' || ui.ntmW === n.id);
  return ntmHaus(n) + (V.length ? `<div class="quick" style="grid-template-columns:repeat(${V.length}, 1fr)">${V.map(f => `<label><span class="sub">${esc(f[1])}</span><input class="text" inputmode="decimal" data-ntw="${esc(f[0])}" data-sid="${esc(s.id)}" data-nt="${esc(n.id)}" value="${esc(fmt(s.res?.[f[0]]))}" placeholder="W" aria-label="${esc(f[1])}"${ro ? ' disabled' : ''}></label>`).join('')}</div>
      <div class="sub">Sláðu vöttin inn ef þú manst þau. Þau vistast strax.</div>` : '') + `
    ${ro ? '<button class="btn primary block" style="margin-top:14px" disabled>Hlaða inn mynd</button>' : `<label class="btn primary block" style="margin-top:14px">Hlaða inn mynd<input type="file" accept="image/*,video/*" data-ntmedia="${esc(s.id)}" data-nt="${esc(n.id)}" multiple hidden></label>`}
    <button class="btn block" style="margin-top:8px" data-act="ntnomynd" data-id="${esc(n.id)}"${ro ? ' disabled' : ''}>Tók ekki mynd</button>`;
}
function ntDone(n) { ntGrRead(n); if (!ntRead(n, cur().id)) NT.read.push({ tilkynning_id: n.id, idkandi_id: cur().id }); if (ui.ntmW === n.id) ui.ntmW = null; if (!acting()) sky.readNotice(n.id).catch(() => toast('Náði ekki að vista. Reyndu aftur.')); }
function ntKlar(n) { if (ntSvVantar(n, cur().id).length || !ntUppOk(n)) return false; ntDone(n); return true; }   // öllu svarað: reitum og myndböndum
function ntGate(n, k) {
  const s = ntSes(n);
  return head('Tilkynning', 'Frá þjálfaranum þínum') + (acting() ? `<div class="note coach" style="margin:0 0 12px">Svona birtist tilkynningin hjá <b>${esc(cur().profile.name)}</b> þegar appið er opnað.</div>` : '') + `<div class="card notice"><div class="row between"><h2>${esc(n.titill)}</h2><span class="sub">${n.idkandi_id ? 'Til þín · ' : ''}${ntDate(n.stofnad)}</span></div>${ntBody(n)}${ntGrHtml(n, cur().id)}${ntSvForm(n, !ntSvMa())}
    ${acting() ? (s ? ntmForm(n, s, true) : '') + '<button class="btn primary block" style="margin-top:16px" data-act="ntlater">Halda áfram</button>' : s ? ntmForm(n, s) : ntSv(n).length ? '' : `<button class="btn primary block" style="margin-top:16px" data-act="ntread" data-id="${esc(n.id)}">Lesið</button>`}</div>
    <div class="sub" style="text-align:center">${k > 1 ? `Tilkynning 1 af ${k}. ` : ''}${ntSv(n).length ? (acting() ? (ntSvMa() ? 'Prufuiðkandi: þú getur svarað hér til að prófa.' : 'Iðkandinn svarar sjálfur í reitina.') : 'Appið opnast þegar þú hefur svarað. Max-tala sem þú sendir fer líka á „Ég“.') : acting() ? (ntLyf(n, s).length ? 'Iðkandinn svarar sjálfur fyrir hverja lyftu.' : s ? 'Iðkandinn svarar sjálfur með mynd eða „Tók ekki mynd“.' : 'Iðkandinn merkir sjálfur „Lesið“.') : ntLyf(n, s).length ? `Appið opnast þegar þú hefur svarað${ntLyf(n, s).length > 1 ? ' öllum ' + ntLyf(n, s).length : ''}. Myndböndin fara í æfinguna í Dagbók.` : s ? 'Appið opnast þegar þú hefur svarað. Myndin fer í æfinguna í Dagbók.' : 'Appið opnast þegar þú hefur lesið. Geymist undir „Ég“.'}</div>`;
}
function noticeCard(part) {            // iðkandi: fókus vikunnar og ólesnar tilkynningar efst á Prógröm ('new'); eldri í lista undir „Ég“ ('old')
  const a = cur(), all = (NT?.list || []).filter(n => !n.fjarlaegd && ntHit(n, a.id, a.profile.group, a.profile.elite, a.profile.extra));
  const fk = all.find(n => isFocus(n) && Date.now() - new Date(n.stofnad) < 8 * 864e5), list = all.filter(n => n !== fk);   // listinn er nýjast fyrst
  const fresh = list.filter(n => !ntLokid(n, a) && !isFocus(n)), old = list.filter(n => ntLokid(n, a) || isFocus(n));
  const oldHtml = () => old.length ? `<details class="card notice"><summary class="row between"><h2>Tilkynningar</h2><span class="sub">${old.length}</span></summary>
      ${old.map(n => `<div class="note"><div class="row between"><b>${esc(n.titill)}</b><span class="sub">${n.idkandi_id ? 'Til þín · ' : ''}${ntDate(n.stofnad)}</span></div>${ntBody(n)}${ntGr(n).length ? `<div class="sub" style="margin-top:6px">Greining: ${esc(ntGr(n).map(ntGrT).join(' · '))}. Myndbandið er undir Dagbók → Endurgjöf.</div>` : ''}${ntSvA(n, a.id).length ? `<div class="sub" style="margin-top:6px">Svarið þitt:<br>${ntSv(n).filter(f => ntSvOf(n, a.id, f)).map(f => ntSvLina(f, ntSvOf(n, a.id, f))).join('<br>')}</div>` : ''}</div>`).join('')}</details>` : '';
  if (part === 'old') return oldHtml();
  return (fk ? focusCard(fk, a) : '') + fresh.map(n => `<details class="card notice ntny"${ntLyf(n, ntSes(n)).some(x => ntlSt(ntSes(n), x)) || ntSvA(n, a.id).length || ntLdSt(n, a) === 'velja' ? ' open' : ''}><summary><span class="grow"><b>${esc(n.titill)}</b><br><span class="sub">Tilkynning · ${n.idkandi_id ? 'til þín · ' : ''}${ntDate(n.stofnad)}</span></span><span class="tag pr">Nýtt</span></summary>${ntBody(n)}${ntLdSt(n, a) === 'thj' ? `<div class="note" style="margin-top:8px"><b>Þjálfari valdi dagana</b><br>${esc(ltText(ltWeek(a, new Date(ntLd(n).vika + 'T12:00')).d))}</div>` : ntLdSt(n, a) === 'velja' ? `<div class="sub" style="margin-top:8px">Vikan ${esc(ldWkTxt(new Date(ntLd(n).vika + 'T12:00')))}</div>` + lpForm(ntLd(n).vika, a) : ''}${ntGrHtml(n, a.id)}${ntSvForm(n, !ntSvMa())}
      ${acting() ? `<div class="sub" style="margin-top:10px">${ntLdSt(n, a) === 'velja' ? 'Tilkynningin hverfur héðan þegar dagarnir eru valdir.' : ntSv(n).length ? 'Tilkynningin hverfur héðan þegar öllum reitum er svarað.' : 'Iðkandinn merkir sjálfur „Lesið“ og þá hverfur tilkynningin héðan.'}</div>` : ntSes(n) ? ntmForm(n, ntSes(n)) : ntSv(n).length || ntLdSt(n, a) === 'velja' ? '' : `<button class="btn block" style="margin-top:10px" data-act="ntread" data-id="${esc(n.id)}">Lesið</button>`}</details>`).join('');
}
const ntGrp = () => ui.ntGroup || (ui.group === undefined ? 'Afrekshópur' : ui.group || 'Allir');   // sjálfgefið: hópurinn sem þjálfarinn er að skoða
function noticeAdmin() {               // þjálfari: senda á hóp og sjá hverjir hafa lesið
  const list = (NT?.list || []).filter(n => !n.fjarlaegd), ev = athletes().filter(x => x.email).sort((p, q) => abc(p.name, q.name)), PRU = athletes().filter(x => !x.email && ST.athletes.find(a => a.id === x.id)?.prufa), one = [...ev, ...PRU].find(x => x.id === ui.ntOne), grp = one ? one.name.split(' ')[0] : ntGrp(), who = n => n.idkandi_id ? athletes().find(x => x.id === n.idkandi_id)?.name || 'Einn iðkandi' : n.hopur;
  return `<div class="card"><div class="row between"><h2>Tilkynningar</h2><button class="btn small" data-act="sh" data-v="ntOpen">${ui.ntOpen ? 'Loka' : 'Ný tilkynning'}</button></div>
    ${!ui.ntOpen ? '' : `<div class="chips" role="group" aria-label="Hverjir fá tilkynninguna" style="margin-top:10px">${['Afrekshópur', ...AUKAH(), 'Allir', ...GROUPS()].map(x => `<button class="chip" data-act="ntgroup" data-v="${esc(x)}" aria-pressed="${!one && x === grp}">${esc(x)}</button>`).join('')}</div>
    <select data-ntone aria-label="Senda á einn iðkanda" style="margin-top:10px"><option value="">Eða einn iðkandi…</option>${ev.map(x => `<option value="${esc(x.id)}" ${x.id === one?.id ? 'selected' : ''}>${esc(x.name)}${x.elite ? ' · Afrekshópur' : ''}</option>`).join('')}${PRU.map(x => `<option value="${esc(x.id)}" ${x.id === one?.id ? 'selected' : ''}>${esc(x.name)} · prufa, aðeins þú sérð</option>`).join('')}</select>
    ${one ? (L => L.length ? `<select data-ntses aria-label="Tengja við æfingu" style="margin-top:10px"><option value="">Tengja við æfingu (valfrjálst)…</option>${L.map(x => `<option value="${esc(x.id)}" ${x.id === ui.ntSes ? 'selected' : ''}>${esc(dstr(x.date).replace(/\.$/, '') + ' · ' + (x.cond ? 'Þol' : 'Lyftingar') + ' · ' + (x.title || 'Æfing'))}</option>`).join('')}</select>
      ${(xs => !xs ? '' : xs.cond || !ntlNofn(xs).length ? '<div class="sub" style="margin-top:4px">Iðkandinn svarar með mynd eða „Tók ekki mynd“ beint í tilkynningunni.</div>'
        : `<div class="sub" style="margin-top:8px">Myndband af hvaða lyftum? Ein lína á hverja lyftu í tilkynningunni.</div><div class="chips" role="group" aria-label="Lyftur sem vantar myndband af" style="margin-top:8px;flex-wrap:wrap;overflow:visible">${ntlNofn(xs).map(x => `<button class="chip" style="min-height:44px" data-act="ntlyf" data-v="${esc(x)}" aria-pressed="${(ui.ntLyf || ntlDef(xs)).includes(x)}">${esc(x)}</button>`).join('')}</div>`)(L.find(x => x.id === ui.ntSes))}` : '')([...(one.sessions || [])].filter(x => !x.skipped).sort((p, q) => q.date.localeCompare(p.date) || String(q.id).localeCompare(String(p.id))).slice(0, 12)) + ntGrForm(one) + (ui.ntSvTo ? '' : ntSvFormC(one)) : ''}
    <input class="text" id="nttitle" value="${esc(ui.ntTitle || '')}" placeholder="Fyrirsögn" aria-label="Fyrirsögn" maxlength="120" style="width:100%;height:44px;margin-top:10px">
    <button class="linkbtn" data-act="ntfocus" style="padding:6px 0 0">Fókus vikunnar: þrír punktar, einn í hverri línu</button>
    <textarea id="nttext" placeholder="${isFocus({ titill: ui.ntTitle }) ? 'Einn punktur í hverri línu, mest þrír' : 'Texti'}" aria-label="Texti tilkynningar" maxlength="4000">${esc(ui.ntText || '')}</textarea>
    <button class="btn primary block" style="margin-top:10px" data-act="ntsend">Senda á ${esc(grp)}</button>`}
    ${list.map(n => { const A = ev.filter(x => ntHit(n, x.id, x.group, x.elite, x.extra)), U = A.filter(x => !ntRead(n, x.id)).sort((p, q) => abc(p.name, q.name));
      const xs = n.aefing?.sid && n.idkandi_id ? ntSes(n, athletes(true).find(x => x.id === n.idkandi_id)?.sessions) : null, sv = xs ? ntmSvar(n, xs) : null, vt = xs?.cond ? condF(xs).filter(f => ['watts', 'maxw'].includes(cfUr(f))).filter(f => xs.res?.[f[0]] != null && xs.res[f[0]] !== '').map(f => `${f[1].toLowerCase()} ${fmt(xs.res[f[0]])} W`).join(' · ') : '';
      const SF = n.idkandi_id ? ntSv(n) : [], SA = SF.filter(f => ntSvOf(n, n.idkandi_id, f)), svT = SF.length ? (SA.length === SF.length ? 'Svarað' : SA.length ? `${SA.length} af ${SF.length} svarað` : 'Ósvarað') : '', tgt = n.idkandi_id ? athletes(true).find(x => x.id === n.idkandi_id) : null;
      return `<details class="note"${ui.ntSvTo === n.id ? ' open' : ''}><summary class="row between"><span class="grow"><b>${esc(n.titill)}</b><br><span class="sub">${esc(who(n))} · ${ntDate(n.stofnad)}</span></span><span class="tag${(xs && ntmTag(n, xs)[1]) || SA.length < SF.length ? ' warn' : ''}">${[...new Set([xs ? ntmTag(n, xs)[0] : '', svT].filter(Boolean))].join(' · ') || (n.idkandi_id ? (U.length ? 'Ólesið' : 'Lesið') : `${A.length - U.length}/${A.length} lesið`)}</span></summary>
        ${ntBody(n)}${ntGr(n).length ? `<div class="sub" style="margin-top:8px" data-gvn="${esc(n.id)}">${ntGvRows(n.id)}</div>` : ''}${n.aefing?.sid ? `<div class="sub" style="margin-top:8px">Æfing: ${esc(n.aefing.titill || '')}${n.aefing.dags ? ' · ' + dstr(n.aefing.dags).replace(/\.$/, '') : ''}${xs ? (vt ? ' · ' + esc(vt) : '') : ' · æfingin finnst ekki lengur'}${xs && ntLyf(n, xs).length ? '<br>' + ntLyf(n, xs).map(x => esc(x) + ': ' + ({ ok: 'komið', gl: 'tók ekki upp', bid: 'ekki komið úr síma', fast: 'fór ekki upp' }[ntlSt(xs, x)] || 'ósvarað')).join(' · ') : ''}</div>` : ''}${U.length && !n.idkandi_id ? `<div class="sub" style="margin-top:8px">Ekki lesið: ${esc(U.map(x => x.name.split(' ')[0]).join(', '))}</div>` : ''}
        ${SF.length ? `<div class="sub" style="margin-top:8px">${SF.map(f => ntSvLina(f, ntSvOf(n, n.idkandi_id, f))).join('<br>')}</div>` : ''}
        ${tgt && ui.ntSvTo === n.id ? ntSvFormC(tgt) + `<button class="btn primary block" style="margin-top:10px" data-act="ntsvput" data-id="${esc(n.id)}">Vista svarreiti</button>` : ''}
        <div class="row" style="gap:16px;flex-wrap:wrap">${tgt ? (ui.ntSvTo === n.id ? `<button class="linkbtn" style="min-height:44px" data-act="ntsvto" data-id="">Hætta við</button>` : `<button class="linkbtn" style="min-height:44px" data-act="ntsvto" data-id="${esc(n.id)}">Bæta við svarreit</button>`) : ''}<button class="linkbtn" style="min-height:44px" data-act="ntdel" data-id="${esc(n.id)}">Fjarlægja</button></div></details>`; }).join('')}</div>`;
}

// Tölvuútlit (25.12.2026): á breiðum skjá (1280 punktar eða meira) sést iðkendalistinn vinstra megin við valinn iðkanda. Falið með CSS á mjórri skjám.
const teamSide = (list, a, g) => `<aside class="dlist" aria-label="Iðkendur"><div class="eyebrow">${esc(g || 'Allir')}</div><ul>${list.filter(x => !x.coach).sort((p, q) => abc(p.name, q.name)).map(x => { const n = athleteSummary(x).unseen;
  return `<li><button data-act="ath" data-id="${esc(x.id)}" ${x.id === a.id ? 'aria-current="true"' : ''}><span class="grow">${esc(x.name)}</span>${n ? `<span class="tag pr">${n}</span>` : ''}</button></li>`; }).join('')}</ul></aside>`;
// Forsíða þjálfarans (17.12.2026): Afrekshópurinn fyrst og iðkendurnir efst. Tilkynningar og umsýsla koma á eftir og opnast með hnappi.
function viewTeam() {
  const everyone = athletes(), a = everyone.find(x => x.id === ui.athlete);
  const groups = GROUPS(), extra = AUKAH(), EL = 'Afrekshópur', hasEl = ST.cloud && everyone.some(x => x.elite), want = ui.group === undefined && hasEl ? EL : ui.group;
  const g = groups.includes(want) || extra.includes(want) || (hasEl && want === EL) ? want : null, list = extra.includes(g) ? athletes(true).filter(x => x.extra.includes(g)) : g === EL ? everyone.filter(x => x.elite) : g ? everyone.filter(x => x.group === g) : everyone;
  if (a) return teamSide(list.some(x => x.id === a.id) ? list : everyone, a, list.some(x => x.id === a.id) ? g : null) + viewAthlete(a);
  if (ui.batch) return viewBatch(everyone);
  const sums = list.map(x => [x, athleteSummary(x)]).sort((p, q) => abc(p[0].name, q[0].name));
  const off = ([x]) => ST.cloud && !x.email, on = sums.filter(r => !off(r)), no = sums.filter(off);
  const chip = (v, l, n) => `<button class="chip" data-act="group" data-v="${esc(v)}" aria-pressed="${v === (g || '')}">${esc(l)} · ${n}</button>`;
  const row = ([x, s]) => { const P = !x.coach && x.plan?.weeks?.length ? pauseOf(x.plan) : null, w = s.week, quiet = !P && !x.coach && !off([x]) && planDays(x) && (s.since == null || s.since > 7);
    return `<li><button class="rowbtn" data-act="${x.coach && x.id === ST.me ? 'mode' : 'ath'}" data-id="${esc(x.id)}">
      <span class="grow"><b>${esc(x.name)}</b>${s.unseen && !x.coach ? ` <span class="tag pr">${s.unseen} nýtt</span>` : ''}<br>
        <span class="sub">${x.coach ? (x.id === ST.me ? 'Þú · ' : 'Þjálfari · ') : g ? '' : esc(x.group) + ' · '}${P ? hleTxt(P, true) : (s.last ? `Lyfti síðast ${esc(agoTxt(s.since))}` : 'Engin lyfting skráð') + (quiet || s.fol.short ? ` · <em class="late">${quiet ? 'ekkert í viku' : `vantaði ${s.fol.short} í síðustu viku`}</em>` : '')}</span></span>
      ${P ? '<span class="tag">Hlé</span>' : w.plan ? `<span class="mini"><b>${w.done}/${w.plan}</b>vikan</span>` : s.liftsWeek ? `<span class="mini"><b>${s.liftsWeek}</b>vikan</span>` : ''}
    </button></li>`; };
  return head(g ? esc(g) : 'Allir', extra.includes(g) ? `${list.length} í hópnum` : `${list.length} iðkendur`) + `
    ${groups.length > 1 ? `<div class="chips" role="group" aria-label="Velja hóp">${hasEl ? chip(EL, EL, everyone.filter(y => y.elite).length) : ''}${extra.map(x => chip(x, x, athletes(true).filter(y => y.extra.includes(x)).length)).join('')}${chip('', 'Allir', everyone.length)}${groups.map(x => chip(x, x, everyone.filter(y => y.group === x).length)).join('')}</div>` : ''}
    ${sums.length ? '' : '<div class="card"><div class="sub">Enginn iðkandi er í þessum hópi.</div></div>'}
    ${on.length ? `<div class="card"><ul class="list">${on.map(row).join('')}</ul></div>` : ''}
    ${no.length ? `<div class="card"><button class="rowbtn" data-act="sh" data-v="noAcc" aria-expanded="${!!ui.noAcc}"><b class="grow">Án aðgangs</b><span class="sub">${no.length} ${ui.noAcc ? '⌃' : '⌄'}</span></button>
      ${ui.noAcc ? `<ul class="list" style="margin-top:12px">${no.map(row).join('')}</ul>` : ''}</div>` : ''}
    ${S.demo ? '<div class="demo">Sýnigögn með tilbúnum iðkendum.</div>' : ''}
    ${ST.cloud && !isB() && (g === EL || extra.includes(g)) ? `<div class="card"><button class="rowbtn" data-act="sh" data-v="fidOpen" aria-expanded="${!!ui.fidOpen}"><span class="grow"><b>Fídusar hópsins</b><br><span class="sub">${FID.filter(([k]) => fidOn(g, k)).length} af ${FID.length} í gangi hjá ${esc(g === EL ? 'Afrekshópnum' : g)}</span></span><span class="sub">${ui.fidOpen ? '⌃' : '⌄'}</span></button>
      ${ui.fidOpen ? `<ul class="list fidlist" style="margin-top:12px">${FID.map(([k, n, t]) => `<li class="row between"><span class="grow"><b>${n}</b><br><span class="sub">${t}</span></span><button class="chip" data-act="setfid" data-g="${esc(g)}" data-v="${k}" aria-pressed="${fidOn(g, k)}" aria-label="${n}">${fidOn(g, k) ? 'Á' : 'Af'}</button></li>`).join('')}</ul>` : ''}</div>` : ''}
    ${ST.cloud ? noticeAdmin() : ''}
    ${ST.cloud && g && fidOn(g, 'lyftingatimar') && list.some(x => !x.coach) ? ldTable(list.filter(x => !x.coach).map(x => x.id)) + ldCard(list.filter(x => !x.coach).map(x => x.id), 'g:' + g, g) : ''}
    ${ST.cloud && !isB() ? `<div class="card"><button class="rowbtn" data-act="sh" data-v="adm" aria-expanded="${!!ui.adm}"><span class="grow"><b>Umsýsla</b><br><span class="sub">Bæta við iðkanda, lesa mynd af hópnum, afrit</span></span><span class="sub">${ui.adm ? '⌃' : '⌄'}</span></button></div>` : ''}
    ${ST.cloud && ui.adm && !isB() ? `<div class="card"><h2>Æfing hópsins af einni mynd</h2>
      <div class="sub">Taktu mynd af töflu eða blaði með æfingum margra iðkenda. Þú ferð yfir hvað lenti á hverjum áður en nokkuð vistast.</div>
      <label class="btn block" style="margin-top:10px" aria-busy="${!!ui.scanning}">${ui.scanning ? 'Les myndina…' : 'Lesa mynd af hópnum'}
        <input type="file" accept="image/*" data-scanall hidden ${ui.scanning ? 'disabled' : ''}></label></div>
      <div class="card"><h2>Bæta við iðkanda</h2><div class="sub">Með netfangi fær iðkandinn skráningarkóða sem þú lætur hann hafa. Hann notar kóðann og netfangið í „Fyrsta skipti“ og velur sér lykilorð. Án netfangs verður til prófíll án aðgangs; þú getur gefið aðgang seinna.</div>
      <input class="text" id="newname" placeholder="Nafn" aria-label="Nafn iðkanda" autocomplete="off" style="margin-top:10px;height:44px">
      <input class="text" id="newmail" type="email" placeholder="Netfang (má sleppa)" aria-label="Netfang iðkanda, má sleppa" autocomplete="off" style="margin-top:8px;height:44px">
      <select id="newgroup" aria-label="Hópur" style="margin-top:8px">${groups.map(x => `<option ${x === (groups.includes(g) ? g : groups[0]) ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
      <button class="btn block" style="margin-top:10px" data-act="addath">Bæta við</button></div>` + backupCard() : ''}`;
}
function backupCard() {
  const b = ui.backup;
  if (b === undefined) { sky.pulsStatus().then(x => { if (x) { ST.puls = x; if (tab === 'hopur' && !ui.athlete) render(); } }).catch(() => {}); ui.backup = null; sky.backupStatus().then(x => { ui.backup = x; if (tab === 'hopur' && !ui.athlete) render(); }).catch(() => { ui.backup = false; });
    ui.planFeed = null; sky.planFeed().then(x => { ui.planFeed = x; if (tab === 'hopur' && !ui.athlete) render(); }).catch(() => { ui.planFeed = null; });
    nidLoad(); }
  if (!b) return `<div class="card"><h2>Afrit</h2><div class="sub">${b === false ? 'Náði ekki í stöðu afrita.' : 'Sæki stöðu…'}</div></div>`;
  const stamp = t => (x => `${x.getDate()}. ${LMON[x.getMonth()].toLowerCase()} kl. ${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`)(new Date(t));
  const when = b.sidast ? stamp(b.sidast) : null;
  return `<div class="card"><h2>Afrit</h2>
    <div class="sub">Hver skráð, breytt og eydd æfing geymist í breytingasögu sem appið getur ekki eytt úr. ${b.saga} færslur${when ? `, sú síðasta ${esc(when)}` : ''}${b.eytt ? `. ${b.eytt} ${b.eytt === 1 ? 'eydd æfing er' : 'eyddar æfingar eru'} til í sögunni` : ''}.</div>
    <button class="btn block" style="margin-top:10px" data-act="bkdownload">Sækja afrit í skrá</button>
    <h3 style="margin-top:16px">Afrit á Google Drive</h3>
    <div class="sub">${b.drive ? 'Virkt: hver skráning fer sjálfkrafa í töflureikninn „Iðkendaapp – afrit æfinga“ á Drive.' : 'Ekki stillt. Settu inn slóð Google-skriftunnar (endar á /exec) og leyniorðið sem þú valdir í henni.'}</div>
    ${b.drive ? `<div class="row" style="margin-top:10px;flex-wrap:wrap"><button class="btn small" data-act="bkfull">Senda heildarafrit núna</button><button class="btn small ghost" data-act="bkoff">Slökkva</button></div>`
      : `<input class="text" id="bkurl" type="url" placeholder="https://script.google.com/macros/s/…/exec" aria-label="Slóð Google-skriftu" autocomplete="off" style="margin-top:10px;height:44px">
    <input class="text" id="bkkey" type="password" placeholder="Leyniorð skriftunnar (minnst 12 stafir)" aria-label="Leyniorð skriftunnar" autocomplete="off" style="margin-top:8px;height:44px">
    <button class="btn small" style="margin-top:10px" data-act="bkset">Kveikja á afriti á Drive</button>`}
    <h3 style="margin-top:16px">Lyftingaplön af Drive</h3>
    <div class="sub">Skrár í möppunni „Iðkendaapp – prógrömm“ á Drive fara sjálfkrafa inn sem lyftingaplan iðkandans. ${b.drive ? '' : 'Virkar þegar afrit á Drive er stillt (sama skrifta og sama leyniorð).'}</div>
    ${(ui.planFeed || []).length ? `<ul class="list" style="margin-top:8px">${ui.planFeed.map(x => `<li><div class="row between" style="gap:8px"><span><b>${esc(x.nafn || x.skra || '')}</b>${x.utgafa ? ` <span class="sub">· útgáfa ${esc(x.utgafa)}</span>` : ''}</span><span class="tag ${x.stada === 'ok' ? 'pr' : 'warn'}">${x.stada === 'ok' ? 'Komið inn' : 'Hafnað'}</span></div>
      <div class="sub">${esc(stamp(x.timi))}${x.nafn && x.skra ? ' · ' + esc(x.skra) : ''}</div>${x.villa ? `<div class="note">${esc(x.villa)}</div>` : ''}</li>`).join('')}</ul>`
      : '<div class="sub" style="margin-top:6px">Ekkert plan hefur komið af Drive enn.</div>'}${nidCard(stamp)}${pulsAdmin()}</div>`;
}
// Niðurstöður prófa af Drive (30.12.2026): skrár í „Iðkendaapp – niðurstöður“ fara í dagbók iðkandans, merktar „Skráð af þjálfara“.
// Hafi iðkandinn skráð sama hlut sama dag bíður niðurstaðan hér með báðum tölum og þjálfari velur. Færslu iðkandans er aldrei breytt.
function nidLoad() { ui.nid = null; sky.resultFeed().then(x => { ui.nid = x; if (tab === 'hopur' && !ui.athlete) render(); }).catch(() => { ui.nid = null; }); }
const nidSets = g => (Array.isArray(g) ? g : []).map(x => ({ kg: x.kg ?? null, reps: 'sek' in x ? null : x.reps ?? null, ...('sek' in x ? { sek: x.sek } : {}), done: true }));
function nidTxt(n) { const g = n.gogn || {}, L = n.lota || {};
  if (n.tegund === 'thol') return { hvad: logName(L) || 'Þolæfing', idk: condRes(L.res, condF(L)) || 'engar tölur', thj: condRes(g.gildi, condF(L)) || Object.entries(g.gildi || {}).map(([k, v]) => `${k} ${v}`).join(' · ') };
  const nm = n.tegund === 'auka' ? g.aefing : g.lyfta, e = (L.entries || []).find(x => x.name === nm);
  return { hvad: nm || '', idk: e ? summ(e.sets) : 'engar tölur', thj: summ(nidSets(g.gildi)) }; }
function nidCard(stamp) {
  const d = ui.nid; if (!d) return '';
  const A = [...(d.arekstrar || [])].sort((a, b) => (a.nafn || '').localeCompare(b.nafn || '', 'is') || a.dags.localeCompare(b.dags)), G = d.saga || [];
  if (!A.length && !G.length) return '';
  return `<h3 style="margin-top:16px">Niðurstöður prófa af Drive</h3>
    <div class="sub">Skrár í möppunni „Iðkendaapp – niðurstöður“ fara í dagbók iðkandans, merktar „Skráð af þjálfara“.</div>
    ${A.length ? `<ul class="list" style="margin-top:8px">${A.map(n => { const t = nidTxt(n); return `<li><div class="row between" style="gap:8px"><span><b>${esc(n.nafn || '')}</b> <span class="sub">· ${esc(dstr(n.dags).replace(/\.$/, ''))}</span></span><span class="tag warn">Árekstur</span></div>
      <div class="sub">${esc(t.hvad)}</div>
      <table class="plan"><tr><td>Iðkandi skráði</td><td>${esc(t.idk)}</td></tr><tr><td>Þjálfari skráði</td><td>${esc(t.thj)}</td></tr></table>
      <div class="row" style="margin-top:8px;flex-wrap:wrap;gap:8px"><button class="btn small" style="min-height:44px" data-act="nidval" data-id="${esc(n.id)}" data-v="idkandi">Halda tölu iðkanda</button><button class="btn small" style="min-height:44px" data-act="nidval" data-id="${esc(n.id)}" data-v="nidurstada">Bæta tölu þjálfara við</button></div></li>`; }).join('')}</ul>` : ''}
    ${G.length ? `<ul class="list" style="margin-top:8px">${G.map(x => `<li><div class="row between" style="gap:8px"><span><b>${esc(x.skra || '')}</b></span><span class="tag ${x.stada === 'ok' ? 'pr' : 'warn'}">${x.stada === 'ok' ? 'Komið inn' : 'Hafnað'}</span></div>
      <div class="sub">${esc(stamp(x.timi))}${x.stada === 'ok' ? ' · ' + esc([x.inn ? `${x.inn} í dagbók` : '', x.arekstrar ? `${x.arekstrar} í bið` : '', x.leidrett ? `${x.leidrett} leiðrétt` : '', x.sleppt ? `${x.sleppt} til fyrir` : ''].filter(Boolean).join(' · ')) : ''}</div>${x.villa ? `<div class="note">${esc(x.villa)}</div>` : ''}</li>`).join('')}</ul>` : ''}`;
}
function importCard(id) {
  if (!LOCAL) return '';
  const pick = sessionStorage.getItem('gfk-val-' + id) || '';
  return `<div class="card"><h2>Prógram af tölvunni</h2><div class="sub">Veldu hvaða prógram úr gögnunum á þessari tölvu á við. Það yfirskrifar prógrammið sem fyrir er.</div>
    <select data-imp="${esc(id)}" style="margin-top:10px" aria-label="Velja prógram"><option value="">Veldu…</option>${LOCAL.athletes.filter(x => x.plan.weeks.length || x.sessions.length).sort((a, b) => abc(a.profile.name, b.profile.name)).map(x =>
      `<option value="${esc(x.id)}" ${x.id === pick ? 'selected' : ''}>${esc(x.profile.name)} · ${x.plan.weeks.length} vikur · ${x.sessions.length} eldri æfingar</option>`).join('')}</select>
    <div class="row" style="margin-top:10px;flex-wrap:wrap"><button class="btn small" data-act="impplan" data-id="${esc(id)}">Setja prógram og max</button>
      <button class="btn small ghost" data-act="impses" data-id="${esc(id)}">Flytja inn eldri æfingar</button></div></div>`;
}
function bjjCard(id) {
  const own = ST.athletes.find(x => x.id === id)?.bjjOwn, list = LOCAL?.bjjExtra || [];
  if (!own && !list.length) return '';
  return `<div class="card"><h2>Sérprógram í glímu</h2><div class="sub">${own ? `${esc(own.title)} · ${esc(own.size || own.sessions.length + ' æfingar')}. ${own.only ? 'Iðkandinn sér það undir Glíma í stað prógramms hópsins.' : own.hopur === 'skoda' ? 'Prógramm hópsins opnast fyrst hjá iðkandanum, aðeins til skoðunar. Sérprógrammið er aukaprógram með hökum.' : 'Iðkandinn sér það undir Glíma, ásamt prógrammi hópsins.'}${(() => { const a = ST.athletes.find(x => x.id === id), p = bjjProg(own, ticks(own, a)); return ` Framvinda: ${p.n}/${p.of} ${p.unit}${p.vof ? `, ${p.v}/${p.vof} myndbönd` : ''}.`; })()}` : 'Ekkert. Iðkandinn sér aðeins glímuprógram hópsins.'}</div>
    ${list.length ? `<select data-impbjj="${esc(id)}" style="margin-top:10px" aria-label="Velja glímuprógram"><option value="">Veldu…</option>${list.map(x => `<option value="${esc(x.id)}">${esc(x.title)} · ${esc(x.size)}</option>`).join('')}</select>` : ''}
    <div class="row" style="margin-top:10px;flex-wrap:wrap">${list.length ? `<button class="btn small" data-act="setownbjj" data-id="${esc(id)}">Setja á iðkandann</button>` : ''}
      ${own ? `<button class="btn small ghost" data-act="delownbjj" data-id="${esc(id)}">Fjarlægja</button>` : ''}</div></div>`;
}
function viewAthlete(a) {
  const s = athleteSummary(a), by = exerciseStats(a.sessions);
  const names = Object.keys(by).sort(abc);
  const cur = names.includes(ui.exercise) ? ui.exercise : [...names].sort((x, y) => by[y].length - by[x].length)[0];
  const sessions = [...a.sessions].sort((x, y) => y.date.localeCompare(x.date));
  return head(esc(a.name), `Prógram ${s.done}/${planDays(a)} · síðasta lyftingaæfing ${s.last ? agoTxt(s.since) : 'engin'}${a.plan.edited ? ' · breytti prógramminu sínu ' + dstr(a.plan.edited) : ''}`) + `
    <div class="row between" style="margin-bottom:14px"><button class="linkbtn" data-act="back">‹ Til baka</button>${ST.cloud && !isB() ? `<button class="btn small" data-act="actas" data-id="${esc(a.id)}">Opna appið sem ${esc(a.name.split(' ')[0])}</button>` : ''}</div>
    ${(P => P ? `<div class="note" style="margin:0 0 14px">${hleTxt(P)}${P.opid ? '. Iðkandinn opnar sjálfur.' : ''}</div>` : a.plan.opnad?.at ? `<div class="note" style="margin:0 0 14px">${opnadTxt(a.plan.opnad)}.</div>` : '')(a.plan.weeks.length ? pauseOf(a.plan) : null)}
    ${(x => x ? followCard(x) : '')(ST.athletes.find(x => x.id === a.id))}
    ${hrCard(ST.athletes.find(x => x.id === a.id), true)}${isB() ? '' : hmCard(ST.athletes.find(x => x.id === a.id))}
    <h2 class="h">Síðustu æfingar</h2>
    <div class="card"><ul class="list">${sessions.slice(0, ui.sesAll ? 30 : 5).map(x => coachSession(a, x, false)).join('') || '<li class="sub">Engar æfingar skráðar.</li>'}</ul>
      ${sessions.length > 5 ? `<button class="linkbtn" data-act="sh" data-v="sesAll">${ui.sesAll ? 'Sýna færri' : 'Sýna fleiri'}</button>` : ''}</div>
    ${(x => x ? gmCard(x) : '')(ST.athletes.find(x => x.id === a.id))}
    ${(L => L.length ? `<div class="card"><h2>Heilsutékk</h2><div class="sub">Dagleg svör iðkandans, 1–5. Aðeins þjálfarar sjá þau.</div><table class="plan" style="margin-top:8px">${(ui.tekkAll ? L : L.slice(0, 3)).map(c => `<tr><td>${dstr(c.dags || c.vika, !!c.dags).replace(/\.$/, '')}${c.dags ? '' : ' (vika)'}</td><td${c.eymsli >= 4 || c.svefn <= 2 || c.orka <= 2 ? ' class="chg"' : ''}>${esc(tekkTxt(c))}</td></tr>`).join('')}</table>${L.length > 3 ? `<button class="linkbtn" data-act="sh" data-v="tekkAll">${ui.tekkAll ? 'Sýna færri' : 'Sýna fleiri'}</button>` : ''}</div>` : '')((ST.athletes.find(x => x.id === a.id)?.checkins || []).slice(-14).reverse())}
    <div class="card"><h2>Max-tölur</h2><div class="legend">${Object.entries(a.maxes).map(([k, v]) => `<span><span class="cap">${esc(k)}</span> <b style="color:var(--text)">${fmt(v)} ${mxEin(k)}</b></span>`).join('')}</div></div>
    ${cur ? `<div class="chips" role="group" aria-label="Velja lyftu">${names.map(n => `<button class="chip" data-act="ex" data-name="${esc(n)}" aria-pressed="${n === cur}">${esc(n)}</button>`).join('')}</div>
    <div class="card"><div class="row between"><h2>${esc(cur)}</h2><span class="tag pr">Best ${fmt(Math.max(...by[cur].map(p => p.top)))} kg</span></div>
      <div class="sub">Þyngsta sett á hverri æfingu</div>${lineChart(by[cur])}</div>` : ''}
    ${a.attendance.synced ? `<h2 class="h">Mæting úr Abler</h2>${attBody(a.attendance, 4)}` : ''}
    ${ST.cloud && !a.coach && fidP(ST.athletes.find(q => q.id === a.id)?.profile, 'lyftingatimar') ? ldCard([a.id], a.id, null) + ldTable([a.id]) : ''}
    ${ST.cloud && !isB() ? `<div class="card"><button class="rowbtn" data-act="sh" data-v="athSet" aria-expanded="${!!ui.athSet}"><span class="grow"><b>Stillingar</b><br><span class="sub">Hlé, hópur, innskráning, prógrömm</span></span><span class="sub">${ui.athSet ? '⌃' : '⌄'}</span></button></div>${ui.athSet ? athleteAdmin(a) : ''}` : ''}`;
}
function athleteAdmin(a) {            // stillingar iðkanda: aðeins í skýinu, opnast með hnappi neðst á síðunni hans
  return `
    ${ST.cloud && a.plan.weeks.length ? (() => { const P = pauseOf(a.plan); return `<div class="card"><h2>Hlé á lyftingum</h2>
      <div class="sub">${P ? `${P.opid ? `Í hléi þar til iðkandinn opnar sjálfur.${P.note ? ' Ástæða: ' + esc(P.note) + '.' : ''}` : `Í hléi til og með ${longDate(P.until)}.${P.note ? ' ' + esc(P.note) : ''}`} Iðkandinn sér það undir „Prógröm“.` : 'Lyftingaplanið er virkt. Í hléi sér iðkandinn skilaboð í stað næstu æfingar, og planið heldur áfram þar sem frá var horfið.'}</div>
      ${P ? `<button class="btn small" style="margin-top:10px" data-act="delpause" data-id="${esc(a.id)}">Aflétta hléi</button>` : `<label class="row" style="margin-top:10px;gap:10px"><span class="sub">Til og með</span><input class="text grow" type="date" id="pauseuntil" min="${iso(new Date())}" style="height:44px;padding:0 12px"></label>
      <input class="text" id="pausenote" placeholder="Ástæða, t.d. olnbogi (má sleppa)" aria-label="Ástæða hlés" autocomplete="off" style="margin-top:8px;height:44px">
      <div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap"><button class="btn small" data-act="setpause" data-id="${esc(a.id)}">Setja í hlé til dagsins</button>
      <button class="btn small" data-act="setpause" data-opid="1" data-id="${esc(a.id)}">Hlé þar til iðkandinn opnar</button></div>`}</div>`; })() : ''}
    ${ST.cloud ? (r => `<div class="card"><h2>Púlsól</h2><div class="sub">Iðkandi með púlsól slær ekki inn púls sjálfur. Mælingin kemur úr Polar.</div><div class="chips" style="margin-top:10px"><button class="chip" data-act="setpulsol" data-id="${esc(a.id)}" aria-pressed="${!!r?.pulsOl}">Með púlsól${r?.pulsOl ? ' ✓' : ''}</button><button class="chip" data-act="setpulssjalf" data-id="${esc(a.id)}" aria-pressed="${!!r?.pulsSjalf}">Sér eigin púls${r?.pulsSjalf ? ' ✓' : ''}</button></div><div class="sub" style="margin-top:8px">„Sér eigin púls“ er aðeins fyrir fullorðna, sem þurfa ekki samþykki forráðamanna. Þeir sjá púlsinn sinn þótt rofinn „Sýna iðkendum“ sé af.</div></div>`)(ST.athletes.find(q => q.id === a.id)) : ''}
    ${ST.cloud ? `<div class="card"><h2>Hópur</h2><div class="sub">Aðeins þjálfari sér í hvaða hópi iðkandinn er.</div>
      <div class="chips" role="group" aria-label="Hópur iðkanda" style="margin-top:10px">${GROUPS().map(x => `<button class="chip" data-act="setgroup" data-id="${esc(a.id)}" data-v="${esc(x)}" aria-pressed="${x === a.group}">${esc(x)}</button>`).join('')}</div>
      ${ST.cloud ? `<div class="sub" style="margin-top:12px">Aukahópar: iðkandinn er áfram í aldurshópnum sínum.</div>
      <div class="chips" style="margin-top:6px"><button class="chip" data-act="setelite" data-id="${esc(a.id)}" aria-pressed="${!!a.elite}">Afrekshópur${a.elite ? ' ✓' : ''}</button>${AUKAH().map(x => `<button class="chip" data-act="setextra" data-id="${esc(a.id)}" data-v="${esc(x)}" aria-pressed="${a.extra.includes(x)}">${esc(x)}${a.extra.includes(x) ? ' ✓' : ''}</button>`).join('')}</div>` : ''}</div>
    ${a.email ? '' : `<div class="card"><h2>Aðgangur</h2><div class="sub">Prófíll án aðgangs: iðkandinn getur ekki skráð sig inn. Skrifaðu netfangið hans til að gefa honum aðgang. Þá verður til skráningarkóði sem þú lætur hann hafa.</div>
      <input class="text" id="accmail" type="email" placeholder="Netfang iðkanda" aria-label="Netfang iðkanda" autocomplete="off" style="margin-top:10px;height:44px">
      <button class="btn block" style="margin-top:10px" data-act="giveaccess" data-id="${esc(a.id)}">Gefa aðgang</button></div>`}
    <div class="card" ${a.email ? '' : 'style="display:none"'}><h2>Innskráning</h2><div class="sub">${esc(a.email || '')}</div>
      ${a.code ? `<div class="note">Skráningarkóði: <b style="letter-spacing:.12em">${esc(a.code)}</b><br>Ónotaður. Láttu iðkandann hafa hann.</div>` : `<div class="sub" style="margin-top:6px">${a.linked ? 'Hefur skráð sig inn.' : 'Enginn kóði virkur.'}</div>`}
      <button class="btn small" style="margin-top:10px" data-act="resetlogin" data-id="${esc(a.id)}">${a.linked ? 'Gleymt lykilorð: nýr kóði' : 'Búa til nýjan kóða'}</button>
      <button class="btn small ghost" style="margin-top:10px" data-act="revoke" data-id="${esc(a.id)}">Taka aðgang af</button></div>
    <div class="card"><h2>Prógram</h2><div class="sub">${esc(a.plan.title)}${a.plan.weeks.length ? ` · ${a.plan.weeks.length} vikur, ${planDays(a)} æfingar` : ''}</div></div>${importCard(a.id)}${bjjCard(a.id)}` : ''}
    ${ST.cloud ? `<div class="card"><h2>Eyða prófíl</h2><div class="sub">Eyðir iðkandanum, æfingum hans, myndum og endurgjöf fyrir fullt og allt. Ekki er hægt að afturkalla það.</div>
      <button class="btn small ghost" style="margin-top:10px;color:var(--cond)" data-act="delath" data-id="${esc(a.id)}">Eyða prófíl</button></div>` : ''}`;
}
function coachSession(a, x, feed) {
  const isNew = x.seen === false;
  return `<li><details ${feed && isNew ? 'open' : ''}>
    <summary class="row between"><span class="grow"><b>${esc(feed ? a.name : x.title)}</b> ${x.cond ? '<span class="tag">Þol</span> ' : ''}${x.aux ? '<span class="tag">Auka</span> ' : ''}${x.skipped ? '<span class="tag warn">Komst ekki</span> ' : ''}${x.auto ? '<span class="tag warn">Skráð sjálfkrafa</span> ' : ''}${afThj(x) ? '<span class="tag">Skráð af þjálfara</span> ' : ''}${x.ntm?.g ? '<span class="tag">Tók ekki mynd</span> ' : ''}${isNew ? '<span class="tag pr">Nýtt</span>' : ''}${x.edited && !afThj(x) ? ' <span class="tag">Breytt eftir á</span>' : ''}${grHas(x) ? ' <span class="tag">Greining</span>' : ''}<br>
      <span class="sub">${esc((feed ? x.title + ' · ' : '') + (x.cond ? [x.plan, condRes(x.res, condF(x))].filter(Boolean).join(' · ') : x.skipped ? (x.kind ? kindTxt(x.kind) + ' · ' : '') + 'Ástæða: ' + x.reason : x.entries.map(e => e.name).join(' · ') || 'Mynd send'))}${!x.cond && x.rpe != null ? ` · RPE ${x.rpe}` : ''}${x.media?.length ? ` · 📎 ${x.media.length}` : ''}</span></span>
      <span class="sub">${dstr(x.date, true)}</span></summary>
    <table class="plan">${bwRow(x)}${ssRows(x.entries, esCell)}</table>
    ${grHas(x) ? (n => `<details class="grsee"><summary class="btn small primary">Horfa á greiningu · ${n} ${n === 1 ? 'myndband' : 'myndbönd'}</summary>${grVideos(x)}</details>${ST.cloud ? `<div data-gvs="${esc(a.id + '|' + x.id)}">${gvRows(a.id + '|' + x.id)}</div>` : ''}`)(grMs(x).length) : ''}
    ${uppList(x, false)}
    ${mediaGrid(x.media, false, null, undefined, { map: x.gr, edit: true, aid: a.id, sid: x.id })}
    ${x.media?.length ? `<button class="btn small" style="margin-top:8px" data-act="grsave" data-aid="${esc(a.id)}" data-sid="${esc(x.id)}">Vista greiningu</button><div class="sub" style="margin-top:4px">Iðkandinn sér greininguna undir myndbandinu sínu. Hlekkurinn þarf að vera deildur þannig að hann geti opnað hann.</div>` : ''}
    ${x.cond ? `<table class="plan"><tr><td>Samkvæmt prógrammi</td><td>${esc(x.plan || '')}</td></tr><tr><td>Skráð</td><td>${esc(condRes(x.res, condF(x)) || 'Engar tölur')}</td></tr></table>` : ''}
    ${x.skipped ? `<div class="note"><b>${esc(a.name)} komst ekki á æfingu${x.kind ? ' (' + esc(kindTxt(x.kind).toLowerCase()) + ')' : ''}.</b> Ástæða: ${esc(x.reason)}</div>` : ''}
    ${hlekkir(x)}
    ${hrSes(ST.athletes.find(q => q.id === a.id), x)}
    ${x.note ? `<div class="note"><b>${esc(afThj(x) ? 'Þjálfari' : a.name)}:</b> ${esc(x.note)}</div>` : ''}
    ${x.coach ? `<div class="note coach"><b>${(b => !b || b === (ST.athletes.find(q => q.id === ST.me)?.profile.name || '').split(' ')[0] ? 'Þú' : esc(b))(fbBy(x.coach))}:</b> ${esc(x.coach.text)}${ST.cloud ? `<div style="opacity:.75;font-size:var(--f3);margin-top:4px">${x.coach.read ? 'Lesið ✓ ' + dstr(x.coach.read.slice(0, 10)) : 'Ólesið'}</div>` : ''}</div>` : ''}
    <div class="row reply"><input class="text grow" data-reply placeholder="Athugasemd til iðkanda" aria-label="Athugasemd til ${esc(a.name)}">
      <button class="btn small" data-act="comment" data-aid="${esc(a.id)}" data-sid="${esc(x.id)}">Senda</button></div>
    ${isNew ? `<button class="linkbtn" data-act="seen" data-aid="${esc(a.id)}" data-sid="${esc(x.id)}">Merkja skoðað</button>` : ''}
  </details></li>`;
}
function changeRow(c) {              // æfing sem iðkandi breytti eða eyddi eftir á
  const del = c.adgerd === 'DELETE', g = c.gogn || {}, f = c.fyrir || {}, d = new Date(c.timi);
  const when = `${dstr(iso(d))} kl. ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const names = [...new Set([...(f.entries || []), ...(g.entries || [])].map(e => e.name))];
  const of = (list, n) => { const e = (list || []).find(q => q.name === n); return e ? es(e) : null; };
  const rows = del ? (g.entries || []).map(e => `<tr><td>${esc(e.name)}</td><td>${esc(es(e))}</td></tr>`)
    : names.filter(n => of(f.entries, n) !== of(g.entries, n)).map(n => `<tr><td>${esc(n)}</td><td>${esc(of(f.entries, n) ?? 'ekki skráð')} → <b>${esc(of(g.entries, n) ?? 'fjarlægt')}</b></td></tr>`);
  return `<li><details ${c.nytt ? 'open' : ''}>
    <summary class="row between"><span class="grow"><b>${esc(c.nafn)}</b> <span class="tag ${del ? 'warn' : ''}">${del ? 'Eyddi æfingu' : 'Breytti æfingu'}</span>${c.nytt ? ' <span class="tag pr">Nýtt</span>' : ''}<br>
      <span class="sub">${esc(g.title || 'Æfing')} · æfing frá ${dstr(c.dags, true)}</span></span><span class="sub">${when}</span></summary>
    ${!del && c.fyrir_dags && c.fyrir_dags !== c.dags ? `<div class="note">Dagsetningu breytt: ${dstr(c.fyrir_dags, true)} → <b>${dstr(c.dags, true)}</b></div>` : ''}
    ${rows.length ? `<div class="sub" style="margin-top:8px">${del ? 'Þetta var skráð í æfinguna:' : 'Var → er núna:'}</div><table class="plan">${rows.join('')}</table>` : ''}
    ${del && g.skipped ? `<div class="note">Færslan sagði að iðkandinn hefði ekki komist á æfingu. Ástæða: ${esc(g.reason)}</div>` : ''}
    ${del && g.note ? `<div class="note"><b>${esc(c.nafn)}:</b> ${esc(g.note)}</div>` : ''}
  </details></li>`;
}
// 29.12.2026: öll endurgjöf sem þjálfarar hafa sett á iðkendur í einum lista, nýjast efst. Þriðji hnappurinn í Innsent.
const feedChips = () => `<div class="chips" role="group" aria-label="Sía"><button class="chip" data-act="feed" data-v="nytt" aria-pressed="${ui.feed !== 'allt' && ui.feed !== 'endurgjof'}">Óskoðað</button>
      <button class="chip" data-act="feed" data-v="allt" aria-pressed="${ui.feed === 'allt'}">Allt</button><button class="chip" data-act="feed" data-v="endurgjof" aria-pressed="${ui.feed === 'endurgjof'}">Endurgjöf</button></div>`;
const fbBy = c => c?.by ? String(c.by).split(' ')[0] : '';
function viewFb() {
  const when = x => x.coach?.date || x.date;
  const all = athletes().flatMap(a => a.sessions.filter(x => x.coach?.text || grHas(x)).map(x => [a, x])).sort((p, q) => when(q[1]).localeCompare(when(p[1])) || q[1].date.localeCompare(p[1].date));
  const who = [...new Map(all.map(([a]) => [a.id, a])).values()].sort((p, q) => abc(p.name, q.name)), one = who.find(a => a.id === ui.fbWho);
  const L = one ? all.filter(([a]) => a.id === one.id) : all, n = ui.fbN || 30, show = L.slice(0, n), ol = L.filter(([, x]) => x.coach?.text && !x.coach.read).length;
  return head('Innsent', `${L.length} ${L.length === 1 ? 'endurgjöf' : 'endurgjafir'}${ol ? ` · ${ol} ólesin` : ''}`) + feedChips() + `
    ${who.length > 1 ? `<select data-fbwho aria-label="Sía á iðkanda" style="margin-top:8px"><option value="">Allir iðkendur</option>${who.map(a => `<option value="${esc(a.id)}" ${a.id === one?.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>` : ''}
    <div class="card" style="margin-top:12px">${show.length ? `<ul class="list">${show.map(([a, x]) => { const t = x.coach?.text && !x.coach.text.startsWith(GR_STD) ? x.coach.text : '', by = fbBy(x.coach);
      return `<li><button class="rowbtn" data-act="ath" data-id="${esc(a.id)}" style="align-items:flex-start;text-align:left">
        <span class="grow"><b>${esc(a.name)}</b><br><span class="sub">${esc(x.title || (x.cond ? 'Þolæfing' : 'Æfing'))} · ${dstr(x.date).replace(/\.$/, '')}${by ? ' · ' + esc(by) : ''}</span>
          ${t ? `<br><span style="white-space:pre-wrap">${esc(t)}</span>` : ''}${grHas(x) ? `<br><span class="sub">Myndbandsgreining fylgir</span>` : ''}</span>
        <span class="tag${x.coach?.text && !x.coach.read ? ' warn' : ''}">${x.coach?.text ? (x.coach.read ? 'Lesið' : 'Ólesið') : 'Greining'}</span></button></li>`; }).join('')}</ul>
      ${L.length > n ? `<button class="btn block" style="margin-top:12px" data-act="fbmore">Sýna fleiri (${L.length - n})</button>` : ''}` : '<span class="sub">Engin endurgjöf skráð enn.</span>'}</div>`;
}
function viewFeed() {
  if (ui.feed === 'endurgjof') return viewFb();
  const all = athletes().flatMap(a => a.sessions.map(x => [a, x])).sort((p, q) => q[1].date.localeCompare(p[1].date));
  const fresh = all.filter(([, x]) => x.seen === false), onlyNew = ui.feed !== 'allt';
  const show = (onlyNew ? fresh : all).slice(0, 30);
  const ch = ui.changes || [], chNew = ch.filter(c => c.nytt), chShow = onlyNew ? chNew : ch, nH = hleNy().length, nS = svNyN();   // hausinn telur það sama og merkið á flipanum
  return head('Innsent', fresh.length + chNew.length + nH + nS ? [nS ? `${nS} ${nS === 1 ? 'svar' : 'svör'} við tilkynningu` : '', fresh.length ? `${fresh.length} ${fresh.length === 1 ? 'óskoðuð færsla' : 'óskoðaðar færslur'}` : '', chNew.length ? `${chNew.length} ${chNew.length === 1 ? 'breyting' : 'breytingar'} eftir á` : '', nH ? `${nH} ${nH === 1 ? 'opnaði' : 'opnuðu'} lyftingarnar` : ''].filter(Boolean).join(' · ') : 'Allt skoðað') + `
    ${feedChips()}
    ${svCard()}
    ${(H => H.length ? `<div class="card"><h2>Lyftingar opnaðar aftur</h2><ul class="list">${H.map(a => `<li><button class="rowbtn" data-act="ath" data-id="${esc(a.id)}"><span class="grow"><b>${esc(a.name)}</b><br><span class="sub">${opnadTxt(a.plan.opnad)}</span></span></button></li>`).join('')}</ul><button class="linkbtn" data-act="hlesed">Merkja skoðað</button></div>` : '')(hleNy())}
    ${chShow.length ? `<h2 class="h">Breytt eða eytt eftir á <span class="hn">${chShow.length}</span></h2>
    <div class="card"><div class="sub">Æfingar sem iðkendur breyttu eða eyddu eftir að þær voru skráðar.</div><ul class="list">${chShow.map(changeRow).join('')}</ul>
      ${chNew.length ? '<button class="linkbtn" data-act="chseen">Merkja breytingarnar skoðaðar</button>' : ''}</div>
    <h2 class="h">Æfingar</h2>` : ''}
    <div class="card">${show.length ? `<ul class="list">${show.map(([a, x]) => coachSession(a, x, true)).join('')}</ul>` : '<span class="sub">Engar óskoðaðar færslur. Vel gert.</span>'}</div>` + (isB() ? '' : liftChangesCard() + usageCard());
}
// Notkun appsins (aðeins þjálfari): hverjir nota appið, hvað er notað mest og hvaða villur koma upp. Sótt þegar beðið er um það.
let USE;
const ACT_TXT = { ltedit: 'Breyta lyftingatímum', ltsave: 'Vista lyftingatíma', pushon: 'Kveikja á áminningum', pushoff: 'Slökkva á áminningum', condcancel: 'Hætta við þolæfingu', condfin: 'Lína: ljúka þolæfingu', finish: 'Ljúka lyftingaæfingu', condsave: 'Skrá þolæfingu', liftadd: 'Opna lyftingaæfingu', liftday: 'Skoða lyftingadag', liftfree: 'Frjáls æfing', condday: 'Skoða þolæfingu', exdone: 'Haka lyftu', check: 'Haka sett', addset: 'Bæta við setti', delset: 'Fjarlægja sett', addex: 'Bæta við lyftu', delex: 'Fjarlægja lyftu',
  sesedit: 'Breyta æfingu í dagbók', sessave: 'Vista breytta æfingu', del: 'Eyða æfingu', wkday: 'Velja dag í vikunni', wkset: 'Setja æfingu á dag', tekk: 'Svara heilsutékki', tekkedit: 'Breyta heilsutékki', rpe: 'Velja RPE', fbopen: 'Opna endurgjöf', fbread: 'Merkja endurgjöf lesna', fblater: 'Horfa á endurgjöf seinna', grtoggle: 'Opna greiningarmyndbönd', caltoggle: 'Opna dagatal', calday: 'Velja dag í dagatali',
  ntnomynd: 'Tilkynning: tók ekki mynd', prog: 'Skipta um prógramm', logtab: 'Skipta um flipa í dagbók', opengo: 'Lína: opna æfingu í gangi', condgo: 'Lína: opna þolæfingu', bjjtick: 'Haka glímu', bjjuntick: 'Taka glímuhak af', miss: 'Komst ekki á æfingu', ntread: 'Merkja tilkynningu lesna', mode: 'Skipta um sýn' };
const PG_TXT = { program: 'Prógröm', dagbok: 'Dagbók', eg: 'Ég', lyftingar: 'Lyftingar', conditioning: 'Þolæfingar', glima: 'Glíma', skra: 'skráning', aefingar: 'Æfingar', framfarir: 'Framfarir' };
function usageCard() {
  const U = USE, when = t => t ? dstr(iso(new Date(t)), true) + ' ' + new Date(t).toTimeString().slice(0, 5) : '';
  const act = a => a.tegund === 'sida' ? 'Síða: ' + a.stadur.split('/').map(x => PG_TXT[x] || x).join(' › ') : a.tegund === 'sjalfvirkt' ? 'Skráð sjálfkrafa: ' + (a.stadur === 'thol' ? 'þol' : 'lyftingar') : ACT_TXT[a.stadur] || a.stadur;
  return `<h2 class="h">Notkun appsins</h2><div class="card">${U === undefined ? `<div class="sub">Hvað strákarnir nota í appinu, hvar þeir hætta og hvaða villur koma upp. Texti sem þeir skrifa er ekki skráður.</div><button class="linkbtn" data-act="usage">Sýna síðustu 14 daga</button>`
    : U === null ? '<span class="sub">Sæki…</span>' : U.err ? '<span class="sub">Tókst ekki að sækja notkunina.</span>'
    : !U.idkendur.length ? '<span class="sub">Engin notkun skráð enn. Skráning hófst 15. des. 2026.</span>'
    : `<div class="sub">Síðustu 14 dagar.</div>
      <table class="plan use"><tr><th>Iðkandi</th><th>Síðast</th><th>Dagar</th><th>Smellir</th><th>Villur</th></tr>${U.idkendur.map(x => `<tr><td>${esc(x.nafn)}<div class="sub">${esc(x.taeki || '')}</div></td><td>${esc(when(x.sidast))}</td><td>${x.dagar}</td><td>${x.smellir}</td><td>${x.villur || ''}</td></tr>`).join('')}</table>
      <details class="help"><summary>Hvað er notað (${U.adgerdir.length})</summary><table class="plan use"><tr><th>Aðgerð</th><th>Skipti</th><th>Iðkendur</th></tr>${U.adgerdir.map(a => `<tr><td>${esc(act(a))}</td><td>${a.n}</td><td>${a.folk}</td></tr>`).join('')}</table></details>
      ${U.villur.length ? `<details class="help"><summary>Villur (${U.villur.length})</summary><table class="plan use"><tr><th>Villa</th><th>Skipti</th><th>Síðast</th></tr>${U.villur.map(v => `<tr><td>${esc(v.texti)}</td><td>${v.n}</td><td>${esc(when(v.sidast))}</td></tr>`).join('')}</table></details>` : ''}`}</div>`;
}
const TABS_COACH = [
  ['hopur', 'Hópar', '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.7-3.5 3-5.5 6.5-5.5s5.800 2 6.500 5.500"/><circle cx="17" cy="9" r="2.500"/><path d="M17.500 14.500c2.200.300 3.500 1.800 4 4"/>'],
  ['innsent', 'Innsent', '<path d="M4 13l2.500-8h11L20 13v6H4zM4 13h4.500l1 2.500h5l1-2.500H20"/>'],
  ['skipta', 'Iðkendasýn', '<path d="M7 7h11l-3-3M17 17H6l3 3"/>'],
];
const TABS_ACT = [...TABS, ['haetta', 'Hætta', '<path d="M15 6l-6 6 6 6"/>']];
const VIEWS = { program: viewProgram, dagbok: viewLog, eg: viewMe, hopur: viewTeam, innsent: viewFeed };

// Flipavísir (24.12.2026): valdi flöturinn í .seg rennur á nýja flipann í stað þess að hoppa. Gildir um alla .seg í appinu.
const segKey = (s, n) => (s.getAttribute('aria-label') || s.querySelector('button')?.dataset.act || '') + '#' + n;
function segSnap() {
  const M = new Map(), N = {};
  document.querySelectorAll('.seg').forEach(s => { const b = s.querySelector('button[aria-pressed="true"]'); if (!b) return;
    const k0 = segKey(s, 0), k = segKey(s, N[k0] = (N[k0] || 0) + 1), R = s.getBoundingClientRect(), r = b.getBoundingClientRect();
    M.set(k, { v: b.dataset.v, x: r.left - R.left, y: r.top - R.top, w: r.width, h: r.height, col: getComputedStyle(b).color }); });
  return M;
}
function segFlip(M) {
  if (!M.size || !document.body.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const N = {};
  document.querySelectorAll('.seg').forEach(s => { const b = s.querySelector('button[aria-pressed="true"]'); if (!b) return;
    const k0 = segKey(s, 0), o = M.get(segKey(s, N[k0] = (N[k0] || 0) + 1)); if (!o || o.v === b.dataset.v) return;
    const R = s.getBoundingClientRect(), r = b.getBoundingClientRect(), cs = getComputedStyle(b), bw = parseFloat(getComputedStyle(s).borderLeftWidth) || 0;
    const x = r.left - R.left - bw, y = r.top - R.top - bw, ox = o.x - bw, oy = o.y - bw; if (!r.width || !o.w) return;
    const i = document.createElement('i'); i.className = 'segind'; i.style.cssText = `left:${x}px;top:${y}px;width:${r.width}px;height:${r.height}px;background:${cs.backgroundColor};border-radius:${cs.borderRadius}`;
    const T = { duration: 200, easing: 'cubic-bezier(.3,.7,.2,1)' }, was = [...s.querySelectorAll('button')].find(q => q.dataset.v === o.v);
    s.classList.add('segmv'); s.prepend(i);
    const A = [], end = () => { i.remove(); s.classList.remove('segmv'); A.forEach(q => { try { q.cancel(); } catch {} }); };   // tímavörður: vísirinn hverfur líka þótt vafrinn hægi á hreyfingunni (flipi í bakgrunni)
    i.animate([{ transform: `translate(${ox - x}px,${oy - y}px)`, width: o.w + 'px', height: o.h + 'px' }, { transform: 'none', width: r.width + 'px', height: r.height + 'px' }], T)
      .finished.catch(() => {}).then(end); setTimeout(end, 320);
    A.push(b.animate([{ color: getComputedStyle(was || s).color }, { color: cs.color }], T));
    if (was) A.push(was.animate([{ color: o.col }, { color: getComputedStyle(was).color }], T));
  });
}

// Spjöld opnast og lokast mjúklega (24.12.2026): hæðin vex eða minnkar á 0,2 sek. í stað þess að hoppa. Gildir um alla fellihluta (<details>),
// æfingaspjöld í skráningu og spjöld með aria-expanded hnappi. Aðeins rétt eftir að notandi ýtir sjálfur; virðir „minnka hreyfingu“.
const hCalm = () => !document.body.animate || matchMedia('(prefers-reduced-motion: reduce)').matches;
let hT = 0, hPre = null;
const hDKey = (d, n) => { const s = d.dataset, k = ['ses', 'gr', 'rec', 'lm', 'pw', 'step'].find(q => s[q] != null); return k ? 'd:' + k + s[k] : 'd#' + n; };
function hList() {
  const v = $('#view'), L = []; if (!v) return L;
  v.querySelectorAll('details').forEach((d, n) => L.push([hDKey(d, n), d, 'd']));
  v.querySelectorAll('.ex[data-exi]').forEach(x => L.push(['x:' + x.dataset.exi, x, 'x']));
  v.querySelectorAll('.card').forEach((c, n) => L.push(['c#' + n, c, 'c']));
  return L;
}
function hSnap() {
  const M = new Map(), N = { d: 0, x: 0, c: 0 };
  for (const [k, el, t] of hList()) { N[t]++; M.set(k, el.offsetHeight); }
  if (hPre && performance.now() - hPre.t < 400 && M.has(hPre.k)) M.set(hPre.k, hPre.h);   // fellihluti sem vafrinn opnaði rétt áður en síðan var endurteiknuð
  return { M, N };
}
function hAnim(el, from, to) {
  if (Math.abs(from - to) < 3 || el.dataset.hmv) return;
  const o = el.style.overflow; el.dataset.hmv = 1; el.style.overflow = 'hidden';
  const an = el.animate([{ height: from + 'px' }, { height: to + 'px' }], { duration: 200, easing: 'cubic-bezier(.3,.7,.2,1)' });
  const end = () => { if (!el.dataset.hmv) return; delete el.dataset.hmv; el.style.overflow = o; try { an.cancel(); } catch {} };   // cancel: spjaldið situr aldrei fast í upphafshæð þótt vafrinn frysti hreyfinguna
  an.finished.catch(() => {}).then(end); setTimeout(end, 320);
}
function hFlip(S) {
  if (hCalm()) return; hT = 0;
  const L = hList(), N = { d: 0, x: 0, c: 0 }, C = []; for (const q of L) N[q[2]]++;
  for (const [k, el, t] of L) { if ((k[1] === '#' && N[t] !== S.N[t]) || !S.M.has(k)) continue; const h = el.offsetHeight, o = S.M.get(k); if (Math.abs(h - o) >= 3 && !C.some(c => c[0] === el)) C.push([el, o, h]); }
  for (const [el, o, h] of C) if (!C.some(c => c[0] !== el && el.contains(c[0]))) hAnim(el, o, h);   // aðeins innsta spjaldið; ytri spjöld fylgja sjálfkrafa
}
document.addEventListener('click', ev => {
  if (hCalm() || !ev.target.closest) return;
  const sm = ev.target.closest('summary'), d = sm?.parentElement;
  if (sm && d?.tagName === 'DETAILS' && $('#view')?.contains(d)) {
    if (d.dataset.hmv) return ev.preventDefault();
    hT = performance.now();
    if (!d.open) { hPre = { k: hDKey(d, [...$('#view').querySelectorAll('details')].indexOf(d)), h: d.offsetHeight, t: hT, d }; return; }
    if (ev.target.closest('button, a, input, label, select, textarea')) return;
    ev.preventDefault();                    // lokun: hæðin minnkar fyrst, svo lokast fellihlutinn
    const cs = getComputedStyle(d), to = sm.offsetHeight + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
    hAnim(d, d.offsetHeight, to); setTimeout(() => { d.open = false; }, 190);
    return;
  }
  if (ev.target.closest('[data-act][aria-expanded]')) hT = performance.now();
}, true);
document.addEventListener('toggle', ev => { const d = ev.target; if (hCalm() || !hPre || hPre.d !== d || !d.open || performance.now() - hPre.t > 400) return; hAnim(d, hPre.h, d.offsetHeight); }, true);

// Lína í neðri flipastiku (24.12.2026): mjó lína ofan á valda flipanum sem rennur á milli. Teiknuð með nav#tabs::before, svo hún lifir af endurteikningu.
// Afturköllun (25.12.2026): litlar aðgerðir spyrja ekki „ertu viss?“ heldur bjóða „Afturkalla“ í sex sekúndur. undo skilar false ef ekki er lengur hægt að afturkalla; commit lýkur aðgerðinni (t.d. eyðir skránni) þegar fresturinn er liðinn.
function udEnd() { const u = UD; if (!u) return; UD = null; clearTimeout(u.t); try { u.commit?.(); } catch (e) { console.error(e); } }
function toastUndo(msg, undo, commit, hvad) {
  udEnd(); const t = $('#toast'); clearTimeout(toast.t); t.innerHTML = `<span>${esc(msg)}</span><button type="button" id="undo">Afturkalla</button>`; t.classList.add('show', 'undo');
  UD = { undo, commit, hvad, t: setTimeout(() => { udEnd(); t.classList.remove('show', 'undo'); }, 6000) };
}
document.addEventListener('click', ev => {
  if (ev.target.id !== 'undo') return; ev.stopPropagation(); const u = UD; if (!u) return; UD = null; clearTimeout(u.t);
  let ok = false; try { ok = u.undo() !== false; } catch (e) { console.error(e); }
  if (!ok) { try { u.commit?.(); } catch (e) { console.error(e); } }
  track('afturkallad', u.hvad || ''); toast(ok ? 'Afturkallað' : 'Ekki hægt að afturkalla lengur'); render();
}, true);
addEventListener('pagehide', udEnd); document.addEventListener('visibilitychange', () => { if (document.hidden) udEnd(); });
// Hreyfð röðun (25.12.2026): þegar röð breytist renna línurnar á nýjan stað í stað þess að hoppa. Nær til æfinga í æfingu dagsins og raða í stigatöflunni.
let fT = 0;
function fSnap() {
  const M = new Map(), Q = {}, G = new Map(), C = {}; if (hCalm()) return null;
  document.querySelectorAll('#view .ex[data-fk], #view .sblist > li[data-v]').forEach(el => {
    const p = el.parentElement; if (!G.has(p)) G.set(p, G.size);
    const g = G.get(p), b = g + '|' + (el.dataset.fk ?? el.dataset.v), k = b + '#' + (C[b] = (C[b] || 0) + 1);
    M.set(k, { el, y: el.getBoundingClientRect().top + scrollY }); Q[g] = (Q[g] || '') + k + '\n';
  });
  return { M, Q };
}
function fFlip(S) {
  const N = fSnap(); if (!S || !N) return;
  N.M.forEach((v, k) => {
    const o = S.M.get(k), g = k.slice(0, k.indexOf('|')); if (!o || S.Q[g] === N.Q[g]) return;
    const dy = o.y - v.y; if (Math.abs(dy) < 3) return;
    const an = v.el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.3,.7,.2,1)' });
    const end = () => { try { an.cancel(); } catch {} }; an.onfinish = end; setTimeout(end, 320);
  });
}
document.addEventListener('click', ev => { if (ev.target.closest?.('#view [data-act]')) fT = performance.now(); }, true);
function tabInd() {
  const n = $('#tabs'), b = n?.querySelector('[aria-current="page"]'); if (!n) return;
  n.style.setProperty('--tx', (b ? b.offsetLeft : 0) + 'px'); n.style.setProperty('--tw', (b ? b.offsetWidth : 0) + 'px');
  n.style.setProperty('--ty', (b ? b.offsetTop : 0) + 'px'); n.style.setProperty('--th', (b ? b.offsetHeight : 0) + 'px');   // tölvuútlit: stikan er lóðrétt
  if (b && !n.classList.contains('indon')) requestAnimationFrame(() => n.classList.add('indon'));   // fyrsta staðsetning án hreyfingar
  if (!b) n.classList.remove('indon');
}
addEventListener('resize', tabInd);

function render() {
  bjjRO = false;
  const dl0 = $('.dlist')?.scrollTop; if (dl0) queueMicrotask(() => { const d = $('.dlist'); if (d) d.scrollTop = dl0; });   // tölvuútlit: iðkendalistinn heldur skrunstöðu
  const segM = segSnap(), hS = performance.now() - hT < 400 ? hSnap() : null, fS = performance.now() - fT < 400 ? fSnap() : null; queueMicrotask(() => { segFlip(segM); tabInd(); if (hS) hFlip(hS); if (fS) fFlip(fS); });
  drRestore();
  if (!ui.booted) { ui.booted = true; const f = new URLSearchParams(location.search).get('fjarvera');   // opnað úr áminningu: fjarveruformið með óskráðu æfingarnar valdar
    if (f != null && !ST.gate) { ui.miss = true; ui.missPre = f; tab = 'dagbok'; history.replaceState(null, '', location.pathname + '#dagbok'); }
    const aftur = f == null && !ST.gate && stadSaekja();
    const g = !aftur && f == null && !ST.gate && S.mode !== 'coach' && !acting() && ['idag', 'program', 'glima'].includes(tab) && !draftLive(S.draft) ? glGet() : null;
    if (g?.on) { tab = 'program'; ui.prog = 'glima'; ui.bjj = g.bjj || undefined; ui.bjjDay = g.day; ui.glSyn = g.syn; ui.glTp = g.tp; ui.glOld = g.old; ui.glY = g.y; history.replaceState(null, '', '#program'); } }
  cmSync(); autoLog(); remSync(); maxSync(); nidMax(); ctResume();
  const coach = S.mode === 'coach', tabs = acting() ? TABS_ACT : coach ? TABS_COACH : TABS;
  if (!coach) {                                       // eldri slóðir: Í dag, Glíma og Mæting eru nú undir Prógröm og Ég
    if (tab === 'idag') { tab = 'program'; ui.prog = 'lyftingar'; }
    else if (tab === 'glima') { tab = 'program'; ui.prog = 'glima'; }
    else if (tab === 'maeting') tab = 'eg';
  }
  if (!tabs.some(t => t[0] === tab)) tab = coach ? 'hopur' : 'program';
  { const pg = tab + (tab === 'program' ? '/' + (ui.prog || 'lyftingar') + (ui.lift === 'skra' ? '/skra' : '') : tab === 'dagbok' ? '/' + (ui.logTab || 'aefingar') : ''); if (pg !== evPage) { evPage = pg; track('sida', pg); } }
  if (tekkNeed()) { $('#view').innerHTML = tekkGate(); $('#tabs').innerHTML = ''; return; }
  // Ósvarað um myndband (appinu var lokað á skjánum eða æfingin skráðist sjálfkrafa): spurt aftur við næstu opnun, en aldrei ofan í æfingu sem er í gangi.
  if (!ui.uppAsk && !ui.uppChk && !ST.gate && !coach && !acting() && !draftLive(S.draft) && !CT) {
    const x = S.sessions.filter(q => uppMissing(q).length).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (x) { ui.uppAsk = x.id; ui.uppRe = true; } else ui.uppChk = true; }
  if (ui.bwAsk) { const x = !coach && !acting() ? S.sessions.find(q => q.id === ui.bwAsk) : null; if (x && bwDay(x.dayId)) { $('#view').innerHTML = bwGate(x); $('#tabs').innerHTML = ''; return; } ui.bwAsk = null; }
  if (ui.uppAsk) { const x = !coach && !acting() ? S.sessions.find(q => q.id === ui.uppAsk) : null; if (x && uppMissing(x).length) { $('#view').innerHTML = uppGate(x); $('#tabs').innerHTML = ''; return; } ui.uppAsk = null; }
  if (!coach && !ST.gate && !draftLive(S.draft) && !CT && !cmLive(ui.condMedia)) { const h = hmGate(); if (h) { $('#view').innerHTML = h; $('#tabs').innerHTML = ''; return; } }   // hámarkspúls: þjálfarinn bað um uppfærslu í Polar Flow
  if (!coach && !ST.gate && !ui.fbLater && !draftLive(S.draft) && !CT && !cmLive(ui.condMedia)) { const L = fbNew(); if (L.length) { $('#view').innerHTML = fbGate(L[0], L.length); $('#tabs').innerHTML = ''; hydrateGr(); return; } }
  if (!coach && !ST.gate && !draftLive(S.draft) && !CT && !cmLive(ui.condMedia)) {   // max-myndbönd og ólesnar tilkynningar: þarf að svara áður en appið opnast, en aldrei ofan í æfingu sem er í gangi
    const m = maxGate(); if (m) { $('#view').innerHTML = m; $('#tabs').innerHTML = ''; return; }
    const N = ST.cloud && !(acting() && ui.ntLater) ? ntFresh() : []; if (N.length) { $('#view').innerHTML = ntGate(N[0], N.length); $('#tabs').innerHTML = ''; hydrateGr(); return; } }
  $('#view').innerHTML = (acting() ? `<div class="note coach" style="margin:0 0 12px">Þú sérð appið eins og <b>${esc(cur().profile.name)}</b> sér það. Það sem þú skráir vistast á þann iðkanda. Ýttu á „Hætta“ neðst til að fara til baka.</div>` : '') + (!coach && tab === 'program' ? coachCard() : '') + (!coach && ST.cloud && tab === 'program' ? noticeCard('new') : '') + (!coach && tab === 'program' ? maxCard() : '') + VIEWS[tab]() + openBar(coach);
  if (ST.cloud && NT === undefined) loadNT();
  if (ST.cloud && LD === undefined) loadLD();
  if (ST.cloud && LP === undefined) loadLP();
  if (coach && ST.cloud && !isB() && ui.changes === undefined) { ui.changes = null; sky.changes().then(x => { ui.changes = x; if (S.mode === 'coach') render(); }).catch(() => { ui.changes = []; }); }
  const badge = coach ? unseenCount() + (ui.changes || []).filter(c => c.nytt).length + hleNy().length + svNyN() : 0;
  $('#tabs').innerHTML = tabs.map(([id, label, icon]) =>
    `<button ${id === 'skipta' ? 'data-act="mode"' : id === 'haetta' ? 'data-act="actstop"' : `data-tab="${id}"`} ${id === tab ? 'aria-current="page"' + (popHas(id) ? ' aria-haspopup="true" aria-expanded="false"' : '') : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg>${label}${id === 'innsent' && badge ? `<i class="badge">${badge}</i>` : ''}</button>${id === 'program' && id === tab && !coach && (ui.pops?.program?.L.length || 0) > 1 ? `<div class="navsub" role="group" aria-label="Velja prógram">${ui.pops.program.L.map(([v, l]) => `<button data-act="prog" data-v="${esc(v)}" aria-pressed="${v === ui.pops.program.p}">${progIc(v)}<span>${esc(l)}</span></button>`).join('')}</div>` : ''}`).join('');
  glRestore(); kortLoad(); hydrateMedia(); hydrateGr(); mxTick(); if (coach) { loadGvs(); loadGas(); } loadGmr(); document.querySelectorAll('[data-gms]').forEach(el => loadGms(el.dataset.gms));
}


// ---------- Innskráning (aðeins í hýstu útgáfunni) ----------
let gateMode = 'inn';      // 'inn' = skrá inn, 'nytt' = fyrsta skipti
const pwField = (id, label, auto) => `<label class="sub" for="${id}" style="display:block;margin-top:12px">${label}</label>
  <input class="text" id="${id}" type="password" autocomplete="${auto}" style="margin-top:6px;height:48px">`;
function gate() {
  const g = ST.gate, nytt = gateMode === 'nytt';
  $('#tabs').innerHTML = '';
  head(g === 'login' ? (nytt ? 'Fyrsta skipti' : 'Innskráning') : g === 'nolist' ? 'Vantar kóða' : 'Náði ekki sambandi', g === 'login' ? 'Lyftingadagbók og prógrömm iðkenda GFK' : '');
  $('#view').innerHTML = g === 'login' ? `
    <div class="chips" role="group" aria-label="Innskráning eða fyrsta skipti"><button class="chip" data-act="gmode" data-v="inn" aria-pressed="${!nytt}">Skrá inn</button><button class="chip" data-act="gmode" data-v="nytt" aria-pressed="${nytt}">Fyrsta skipti</button></div>
    <form class="card" id="gateform"><h2>${nytt ? 'Búðu til innskráningu' : 'Skráðu þig inn'}</h2>
      <div class="sub">${nytt ? 'Notaðu netfangið og skráningarkóðann sem þjálfarinn gaf þér og veldu þér lykilorð.' : 'Með netfanginu þínu og lykilorðinu sem þú valdir.'}</div>
      <label class="sub" for="email" style="display:block;margin-top:12px">Netfang</label>
      <input class="text" id="email" type="email" inputmode="email" autocomplete="username" style="margin-top:6px;height:48px">
      ${nytt ? `<label class="sub" for="code" style="display:block;margin-top:12px">Skráningarkóði frá þjálfara</label>
      <input class="text" id="code" autocomplete="off" autocapitalize="characters" spellcheck="false" style="margin-top:6px;height:48px;font-weight:800;letter-spacing:.15em;text-transform:uppercase">` : ''}
      ${pwField('pw', nytt ? 'Veldu lykilorð (minnst 8 stafir)' : 'Lykilorð', nytt ? 'new-password' : 'current-password')}
      ${nytt ? pwField('pw2', 'Lykilorðið aftur', 'new-password') : ''}
      <button class="btn primary block" style="margin-top:14px" data-act="${nytt ? 'register' : 'signin'}">${nytt ? 'Búa til og skrá inn' : 'Skrá inn'}</button>
      <div class="sub" id="gatemsg" style="margin-top:10px" role="status">${nytt ? '' : 'Gleymt lykilorð? Biddu þjálfarann um nýjan skráningarkóða.'}</div></form>`
    : g === 'nolist' ? `<form class="card" id="gateform"><h2>Sláðu inn skráningarkóðann</h2><div class="sub">Þú ert skráð(ur) inn sem ${esc(ST.email)} en innskráningin er ekki tengd við iðkanda. Sláðu inn kóðann frá þjálfaranum. Netfangið þarf að vera það sama og þjálfarinn skráði.</div>
      <input class="text" id="code" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Skráningarkóði" style="margin-top:12px;height:48px;font-weight:800;letter-spacing:.15em;text-transform:uppercase">
      <button class="btn primary block" style="margin-top:10px" data-act="link">Tengja</button>
      <div class="sub" id="gatemsg" style="margin-top:10px" role="status"></div>
      <button class="linkbtn" type="button" data-act="signout">Skrá út</button></form>`
    : `<div class="card"><h2>Eitthvað fór úrskeiðis</h2><div class="sub">${esc(ST.msg)}</div>
      <button class="btn block" style="margin-top:12px" data-act="reload">Reyna aftur</button></div>`;
}
async function gateClick(ev) {
  const act = ev.target.closest('[data-act]')?.dataset.act; if (!act) return;
  ev.preventDefault();
  const msg = $('#gatemsg'), val = id => $('#' + id)?.value ?? '';
  const BAD = 'Kóðinn eða netfangið passar ekki við það sem þjálfarinn skráði.';
  if (act === 'gmode') { gateMode = ev.target.closest('[data-act]').dataset.v; return gate(); }
  if (act === 'reload') return location.reload();
  if (act === 'signout') { await sky.signOut(); return location.reload(); }
  try {
    if (act === 'signin') {
      if (!val('email').trim() || !val('pw')) { msg.textContent = 'Skrifaðu netfang og lykilorð.'; return; }
      msg.textContent = 'Skrái inn…'; await sky.signIn(val('email').trim(), val('pw')); return location.reload();
    }
    if (act === 'register') {
      if (!/^\S+@\S+\.\S+$/.test(val('email').trim())) { msg.textContent = 'Skrifaðu gilt netfang.'; return; }
      if (!val('code').trim()) { msg.textContent = 'Sláðu inn skráningarkóðann frá þjálfaranum.'; return; }
      if (val('pw').length < 8) { msg.textContent = 'Lykilorðið þarf að vera minnst 8 stafir.'; return; }
      if (val('pw') !== val('pw2')) { msg.textContent = 'Lykilorðin eru ekki eins.'; return; }
      msg.textContent = 'Bý til innskráningu…';
      if (await sky.register(val('email').trim(), val('pw'), val('code'))) return location.reload();
      msg.textContent = BAD + ' Athugaðu netfangið og kóðann. Ef þú átt þegar aðgang skaltu velja „Skrá inn“.'; return;
    }
    if (act === 'link') {
      msg.textContent = 'Tengi…';
      if (await sky.link(val('code'))) return location.reload();
      msg.textContent = BAD;
    }
  } catch (e) {
    const m = e.message || String(e);
    msg.textContent = /invalid login/i.test(m) ? 'Rangt netfang eða lykilorð.' : /password/i.test(m) ? 'Lykilorðið er of veikt eða of stutt. Veldu annað.' : 'Tókst ekki: ' + m;
  }
}
document.addEventListener('submit', ev => { if (ev.target.id === 'gateform') ev.preventDefault(); });
sky.setErrorHandler(() => toast('Tókst ekki að vista á netið'));
// Vistun sem bregst: merki sem stendur þar til allt er komið á netið (21.12.2026), svo enginn haldi að æfingin sé vistuð þegar hún er það ekki.
sky.setStateHandler(on => { let el = $('#ovist'); if (!el) { el = document.createElement('div'); el.id = 'ovist'; el.setAttribute('role', 'status'); el.textContent = 'Óvistað · reyni aftur';
  el.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top) + 8px);transform:translateX(-50%);background:var(--ink);color:var(--paper);padding:6px 14px;border-radius:999px;font-weight:700;font-size:var(--f3);z-index:6;white-space:nowrap'; document.body.append(el); }
  el.hidden = !on; if (!on) toast('Vistað á netið'); });
// Gögn sem breyttust á netinu á meðan appið var opið (þjálfari setti nýtt prógram, max-tala skráð í öðru tæki) eru tekin inn í stað þess að skrifa yfir þau.
sky.setRemoteHandler(keys => { if (keys.includes('lotur')) { toast('Æfingar úr öðru tæki sóttar'); nidMax(); } if (keys.includes('plan') || keys.includes('maxes')) { freshDraft(); toast(keys.includes('plan') ? 'Prógrammið var uppfært' : 'Max-tölur uppfærðar'); } if (!writing()) render(); });
document.addEventListener('visibilitychange', () => { if (!ST.cloud || ST.gate) return; if (document.hidden) sky.flush(); else { sky.retryNow(); sky.refresh(ST); } });
window.addEventListener('pagehide', () => { if (ST.cloud && !ST.gate) sky.flush(); });
// Ný útgáfa (23.12.2026): appið sækir nýjar skrár aðeins við ræsingu, svo sími með appið opið í bakgrunni sat eftir á gamalli útgáfu.
// Þegar appið kemur aftur á skjáinn er athugað hvort skrárnar á þjóninum hafi breyst; þá birtist hnappur. Appið endurræsir sig aldrei sjálft.
{ const F = ['index.html', 'app.js', 'sky.js', 'data.js', 'stillingar.js', 'styles.css']; let base = null, last = 0;
  const sig = async () => (await Promise.all(F.map(async f => { const r = await fetch(f, { method: 'HEAD', cache: 'no-store' }); if (!r.ok) throw 0; const e = r.headers.get('etag'); return e ? e.replace(/"/g, '').split('-').pop() : r.headers.get('last-modified') || ''; }))).join('|');   // aðeins stærðarhluti merkisins: tímahlutinn er ólíkur milli þjóna GitHub og kallaði annars fram hnappinn að óþörfu
  const chk = async force => { if (document.getElementById('nyutg') || (!force && Date.now() - last < 60000)) return; last = Date.now();
    try { const s = await sig(); if (base == null) { base = s; return; } if (s === base) return; } catch (e) { return; }
    const el = document.createElement('button'); el.id = 'nyutg'; el.type = 'button'; el.innerHTML = '<span>Ný útgáfa af appinu</span><b>Uppfæra</b>';
    el.addEventListener('click', () => location.reload()); document.body.appendChild(el); };
  chk(true); document.addEventListener('visibilitychange', () => { if (!document.hidden) chk(); }); window.addEventListener('pageshow', () => chk()); window.__utg = chk; }
// Skrun (23.12.2026): þegar stóra fyrirsögnin er skrunuð úr augsýn sést hún lítil efst, og flipastikan minnkar á leið niður og stækkar á leið upp.
{ let y0 = 0, raf = 0;
  const mini = document.createElement('div'); mini.id = 'mini'; mini.setAttribute('aria-hidden', 'true'); document.body.appendChild(mini);
  const upd = () => { raf = 0; const y = Math.max(0, window.scrollY), h = document.querySelector('#top h1');
    const on = !!h && h.getBoundingClientRect().bottom < 8;
    if (on && mini.textContent !== h.textContent) mini.textContent = h.textContent;
    mini.classList.toggle('on', on);
    const end = y + window.innerHeight >= document.documentElement.scrollHeight - 40;
    if (y < 60 || end || y < y0 - 8) document.documentElement.classList.remove('navsm'); else if (y > y0 + 8) document.documentElement.classList.add('navsm');   // á html, því appið endurstillir klasa á body
    if (Math.abs(y - y0) > 8) y0 = y; };
  window.addEventListener('scroll', () => { raf ||= requestAnimationFrame(upd); }, { passive: true }); }
// Framvindustika (23.12.2026): sést neðst á meðan mynd eða myndband fer upp, sama hvar í appinu það var sett inn.
sky.setProgressHandler?.((m, p, i, n) => {   // ?.: tæki með eldri sky.js í skyndiminni má ekki stöðvast hér
  let el = document.getElementById('upbar');
  if (!m) return el?.remove();
  if (!el) { el = document.createElement('div'); el.id = 'upbar'; el.setAttribute('role', 'status'); el.innerHTML = '<span></span><b></b><i><u></u></i>'; document.body.appendChild(el); }
  el.children[0].textContent = n > 1 ? `${m.kind === 'video' ? 'Myndband' : 'Mynd'} ${i}/${n}` : m.kind === 'video' ? 'Myndband hleðst upp' : 'Mynd hleðst upp'; el.children[1].textContent = p + ' %'; el.querySelector('u').style.width = p + '%';
  document.querySelectorAll(`[data-uppct="${m.id}"]`).forEach(x => { x.textContent = p + ' %'; });
});
sky.setMediaHandler(n => { if (n) toast(n === 1 ? 'Myndbandið fór ekki upp. Æfingin er skráð. Reyndu aftur undir Dagbók.' : `${n} skrár fóru ekki upp. Æfingin er skráð. Reyndu aftur undir Dagbók.`); if (!/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) render(); });

// ---------- Atburðir ----------
document.addEventListener('click', async ev => {
  if (ST.gate) return gateClick(ev);
  if (ev.target.closest('a.vid')) return;   // myndbandshlekkur á heiti lyftu: opnast í nýjum flipa, opnar ekki lyftuna
  const t = ev.target.closest('[data-tab],[data-act]'); if (!t) return;
  if (t.dataset.tab && t.dataset.tab === tab && popHas()) return progPop();
  if (t.dataset.tab) { tab = t.dataset.tab; ui.athlete = null;
    if (tab === 'innsent' && ST.cloud && !isB() && ui.changes) sky.changes().then(x => { ui.changes = x; render(); }).catch(() => {});   // sækja nýjustu breytingar iðkenda
    history.replaceState(null, '', '#' + tab); window.scrollTo(0, 0); render(); if (popHas()) progPop(); return; }   // 29.12.2026: listinn opnast strax þegar komið er á flipann úr öðrum flipa
  const d = vDrog(), e = d?.entries[+t.dataset.e], act = t.dataset.act;
  if (act === 'calopen') {             // dagsetningarreitur: opna eða loka dagatalinu undir reitnum (án endurteikningar svo innsláttur haldist)
    ev.preventDefault();
    const row = t.closest('label') || t.parentElement, inp = t.previousElementSibling, open = row.nextElementSibling;
    if (open?.classList.contains('calpop')) return open.remove();
    document.querySelectorAll('.calpop').forEach(x => x.remove());
    const pop = document.createElement('div'); pop.className = 'calpop cal'; pop.innerHTML = calHtml(inp.value.slice(0, 7), inp.value, true);
    return row.after(pop);
  }
  if (act === 'calnav') { const pop = t.closest('.calpop');
    if (pop) { pop.innerHTML = calHtml(t.dataset.ym, pop.previousElementSibling.querySelector('input[type=hidden]').value, true); return; }
    ui.calYm = t.dataset.ym; return render(); }
  if (act === 'calpick') { const pop = t.closest('.calpop'), row = pop.previousElementSibling, inp = row.querySelector('input[type=hidden]');
    inp.value = t.dataset.d; row.querySelector('.datebtn').firstChild.textContent = dateTxt(inp.value); pop.remove();
    inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); return; }
  if (act === 'calday') { ui.calDay = t.dataset.d; return render(); }
  if (d && ['check', 'exdone', 'addset', 'delset', 'addex', 'exreset', 'exrestore', 'delex', 'sslink'].includes(act)) d.edited = true;
  if (act === 'check') {
    const s = e.sets[+t.dataset.s]; s.done = !s.done; persist(); return render();
  }
  if (act === 'exdone') { const all = e.sets.length > 0 && e.sets.every(x => x.done); e.sets.forEach(x => x.done = !all); if (!all && ui.openEx === +t.dataset.e) { ui.openEx = null; ui.perSet = false; } persist(); return render(); }
  if (act === 'exopen') { ui.openEx = ui.openEx === +t.dataset.e ? null : +t.dataset.e; ui.perSet = false; return render(); }
  if (act === 'perset') { ui.perSet = true; return render(); }
  if (act === 'taeki' && d && t.dataset.v in TAEKI) { const dy = pDays().find(x => x.id === d.dayId); d.taeki = t.dataset.v; ui.hrProf = false;   // sama æfing (sama id), önnur útgáfa af sprettlínunum; það sem er komið í settin helst
    for (const en of d.entries) { const it0 = dy?.items.find(x => x.name === en.name); if (hasAfb(it0)) { en.target = afb(it0, d.taeki); delete en.base; } } persist(); return render(); }
  if (act === 'hrprof') { ui.hrProf = !ui.hrProf; return render(); }
  if (act === 'hrsave' && d) { const v = num($('#hrtala')?.value); if (!(v >= 8 && v <= 50)) return toast('Sláðu inn hraðann í km/klst, t.d. 24,5');
    S.profile.maxes[hrKey(d.taeki)] = Math.round(v * 10) / 10; ui.hrProf = false; persist(); toast('Hámarkshraði skráður. Markhraðinn er kominn inn.'); return render(); }
  if (act === 'exreset') { const b = baseE(e); e.sets = Array.from({ length: b.n }, () => ({ kg: b.kg, reps: b.reps, ...(b.sek != null ? { sek: b.sek } : {}), done: true })); ui.perSet = false; toast('Sett aftur eins og prógrammið'); }
  if (act === 'exrestore') { const day = dayAny(d.dayId), fresh = makeDraft(day).entries; d.entries = fresh.map(f => d.entries.find(x => x.name === f.name) || f).concat(d.entries.filter(x => !fresh.some(f => f.name === x.name))); ui.openEx = null; }
  if (act === 'delset') { e.sets.pop(); }
  if (act === 'sslink') {              // plúsinn milli æfinga: tengir þær í superset, eða tekur í sundur ef þær eru tengdar
    if (!ssToggle(d.entries, +t.dataset.e)) return; }
  if (act === 'delex') { const kept = (d.media || []).filter(m => m.ex === e.name);   // myndir og myndbönd æfingarinnar eyðast ekki, þau færast í almenna kortið
    const ix = +t.dataset.e, ssB = d.entries.map(x => [x, x.ss]), kB = kept.map(m => [m, m.text]);
    kept.forEach(m => { if (!m.text) m.text = e.name; delete m.ex; });
    d.entries.splice(ix, 1); ssTidy(d.entries); ui.openEx = null; ui.perSet = false;
    toastUndo(kept.length ? 'Æfing fjarlægð · myndirnar eru áfram í æfingunni' : 'Æfing fjarlægð', () => { if (vDrog() !== d || d.entries.includes(e)) return false;
      d.entries.splice(Math.min(ix, d.entries.length), 0, e); ssB.forEach(([x, v]) => { if (v) x.ss = v; else delete x.ss; });
      kB.forEach(([m, tx]) => { if (!d.media?.includes(m)) return; m.ex = e.name; if (tx === undefined) delete m.text; else m.text = tx; }); persist(); }, null, 'delex'); }
  if (act === 'addset') { const l = e.sets[e.sets.length - 1]; e.sets.push({ kg: l?.kg ?? null, reps: l?.reps ?? null, ...(l?.sek != null ? { sek: l.sek } : {}), done: true }); }
  if (act === 'addex') { const name = $('#newex').value.trim(); if (!name) return toast('Skrifaðu nafn æfingar');
    const l = lastFor(name)?.sets[0]; d.entries.push({ name, target: null, sets: [{ kg: l?.kg ?? null, reps: l?.reps ?? null, ...(l?.sek != null ? { sek: l.sek } : {}), done: true }] }); ui.openEx = d.entries.length - 1; ui.perSet = false; }
  if (act === 'pick') { ui.pickDay = t.dataset.id; ui.openEx = null; ui.perSet = false; }
  if (act === 'condcancel') { const cm = ui.condMedia;
    if (cmLive(cm) && !confirm('Hætta við þessa þolæfingu?\n\nTölur og myndir sem þú settir inn eyðast.')) return;
    cm?.list.forEach(m => mediaDel(m.id)); ui.condMedia = null; cur().condDraft = null; ui.condDay = null; persist(); return render(); }
  if (act === 'ctgo') { const { C, day: d } = ctFind(t.dataset.id) || {}; if (!d) return; const old = CT; if (old && !old.done && old.id !== d.id && !confirm('Önnur klukka er í gangi. Hætta við hana?')) return;
    ctStart(C, d); const el = t.closest('.ctstart'); if (old || !el) render(); else el.outerHTML = condTimer(C, d); ctTick(); return; }
  if (act === 'ctpause' && CT) { if (CT.pause) { CT.t0 += Date.now() - CT.pause; CT.pause = null; ctAudio?.resume?.(); ctWake(); } else { CT.pause = Date.now(); ctLock?.release?.().catch(() => {}); } ctSave(); ctTick(); return; }
  if (act === 'ctback' && CT) { const { i, left } = ctPos(), S0 = CT.segs, n = S0[i]?.n; if (n == null) return; let j = S0.findIndex(x => x.n === n); if (i === j && S0[i].t - left < 4 && j > 0) j = S0.findIndex(x => x.n === S0[j - 1].n);   // byrjun æfingarinnar, eða sú á undan ef hún er rétt að byrja
    CT.hopp = j !== CT.i; CT.t0 = (CT.pause ?? Date.now()) - S0.slice(0, j).reduce((a, x) => a + x.t, 0) * 1000; CT.sec = null; ctSave(); ctTick(); return; }
  if (act === 'ctskip' && CT) { CT.hopp = true; const { i } = ctPos(), part = CT.segs[i]?.part; let j = i + 1;
    if (part === 'Byrjun' || part === 'Upphitun') { ctPre(CT); const r = CT.segs.findIndex(x => x.part === 'Aðalhluti') - 1; if (i < r) j = r; }   // beint í aðalhluta: fyrst 15 sek til að koma sér á hjólið
    CT.t0 = (CT.pause ?? Date.now()) - CT.segs.slice(0, j).reduce((a, x) => a + x.t, 0) * 1000; ctSave(); ctTick(); return; }
  if (act === 'ctmini') { ui.ctMini = !ui.ctMini; const b = document.getElementById('ctbox'); b?.classList.toggle('full', !ui.ctMini); t.textContent = ui.ctMini ? 'Stækka' : 'Minnka'; ctTick(); if (ui.ctMini) b?.scrollIntoView({ block: 'center' }); return; }
  if (act === 'ctend' && CT) { if (!CT.done && !confirm('Hætta og núllstilla klukkuna?')) return; const id = CT.id, { C, day: d } = ctFind(id) || {}, el = document.getElementById('ctbox'); ctStop(); if (el && d) el.outerHTML = condTimer(C, d); else render(); return; }
  if (act === 'condday') { const cm = cmSync();   // vörn: ekki opna aðra þolæfingu meðan önnur er hálfskráð
    if (cm && cm.id !== t.dataset.id && cmLive(cm)) { const dd = condFind(cm.id)?.day; return alert(`Þú átt eftir að ljúka ${dd ? 'Æfingu ' + dd.code + ' – ' + dd.name : 'þolæfingu'}.\n\nLjúktu henni fyrst eða hættu við hana. Hún er á línunni neðst.`); }
    ui.condDay = ui.condDay === t.dataset.id && !t.dataset.open ? null : t.dataset.id; render(); $('#condpanel')?.closest('.wk')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  if (act === 'delcondmedia') {      // aðeins myndareiturinn er teiknaður upp á nýtt, svo tölurnar sem búið er að slá inn haldist
    const L = ui.condMedia?.list || [], i = L.findIndex(m => m.id === t.dataset.id);
    if (i >= 0) { L.splice(i, 1); mediaDel(t.dataset.id); condPend(); }
    const box = $('#condmedia'); if (box) { box.innerHTML = mediaGrid(L, true, null, 'delcondmedia'); hydrateMedia(); }
    return;
  }
  if (act === 'condsave') {
    const day = condFind(t.dataset.id).day, date = $('#conddate').value, res = {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > iso(new Date())) return toast('Veldu gilda dagsetningu');
    document.querySelectorAll('[data-cond]').forEach(el => { const v = el.value.trim(); if (v) res[el.dataset.cond] = 'tm' in el.dataset ? v : num(v); });
    if (RPE_PICK === undefined) return rpeDlg(t);
    if (RPE_PICK != null) res.rpe = RPE_PICK; RPE_PICK = undefined;
    const cm = ui.condMedia?.id === day.id ? ui.condMedia : null, ses = { id: 's-' + Date.now(), date, cond: true, condId: day.id, ...condMl(day), title: `${day.week.label} · Æfing ${day.code} – ${day.name}`, plan: condPlan(day), res, note: $('#condnote').value.trim(), entries: [], media: ui.condMedia?.id === day.id ? ui.condMedia.list : [], ...(ui.condMedia?.id === day.id && ui.condMedia.read?.length ? { skjar: ui.condMedia.read.filter(x => ui.condMedia.list.some(m => m.id === x.media)) } : {}), seen: acting() };
    const put = sesPut(ses); if (cm) cm.session = put;   // lestur af skjánum sem er enn í gangi skilar sér í þessa æfingu
    const reading = !!cm?.reading;
    ui.condMedia = null; ui.condDay = null; cur().condDraft = null; persist(); toast(reading ? 'Æfing skráð 💪 Tölurnar af skjánum bætast við þegar lestri lýkur' : 'Æfing skráð 💪'); tab = 'dagbok'; history.replaceState(null, '', '#dagbok'); window.scrollTo(0, 0);
  }
  if (act === 'ldopen' || act === 'ldwk') { const ids = act === 'ldopen' ? t.dataset.ids.split(',') : ui.ld.ids, key = act === 'ldopen' ? t.dataset.k : ui.ld.key, vika = act === 'ldwk' ? t.dataset.v : iso(addDays(monday(new Date()), ltLocked() ? 7 : 0));
    ui.ld = { key, ids, vika, d: { ...(ldRow(ids[0], new Date(vika + 'T12:00'))?.dagar || {}) }, lok: { ...(ldRow(ids[0], new Date(vika + 'T12:00'))?.lokad || {}) } }; return render(); }
  if (act === 'ldtw') { ui.ldTw = t.dataset.v === '1'; return render(); }
  if (act === 'ldlok') { const i = +t.dataset.i; if (i in ui.ld.lok) delete ui.ld.lok[i]; else ui.ld.lok[i] = ''; return render(); }
  if (act === 'ldcancel') { ui.ld = null; return render(); }
  if (act === 'ldday') { const i = +t.dataset.i; if (i in ui.ld.d) delete ui.ld.d[i]; else ui.ld.d[i] = Object.values(ui.ld.d)[0] || '17:00'; return render(); }
  if (act === 'ldsave' || act === 'ldoff') { const E = ui.ld, off = act === 'ldoff', d = off ? null : Object.fromEntries(Object.entries(E.d).filter(([, v]) => /^\d\d:\d\d$/.test(v))), hop = E.key.startsWith('g:'), vk = ldWkTxt(new Date(E.vika + 'T12:00'));
    const lok = Object.fromEntries(Object.entries(E.lok).map(([i, v]) => [i, String(v || '').trim().slice(0, 60)]));
    if (!off && !Object.keys(d).length && !Object.keys(lok).length && !E.ids.some(id => ldRow(id, new Date(E.vika + 'T12:00')))) return toast('Veldu dag eða lokaðu degi');
    if (off ? !confirm(`Taka dagana af vikunni ${vk}?\n\nÞá gilda aftur dagarnir sem ${hop ? 'hver og einn' : 'iðkandinn'} valdi.`) : hop && !confirm(`Setja ${Object.keys(d).length ? ltText(d) : 'enga fasta daga'}${Object.keys(lok).length ? ' (lokað: ' + Object.keys(lok).sort().map(i => WD[+i]).join(', ') + ')' : ''} á ${E.ids.length} iðkendur í ${E.key.slice(2)}, vikuna ${vk}?`)) return;
    try { await sky.setLiftDays(E.ids, E.vika, off || !Object.keys(d).length ? null : d, off ? undefined : (Object.keys(lok).length ? lok : null)); LD = await sky.liftDays(); ui.ld = null; toast(off ? 'Dagarnir teknir af' : 'Lyftingadagar vistaðir'); } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    return render(); }
  if (act === 'ltedit') { const P = ltPend(cur()); ui.ltEdit = { ...(P?.d || ltNow(cur())) }; ui.ltFra = P?.fra || ltNextMon(); }
  if (act === 'ltcancel') ui.ltEdit = null;
  if (act === 'ltday') { const i = +t.dataset.i; if (i in ui.ltEdit) delete ui.ltEdit[i]; else ui.ltEdit[i] = Object.values(ui.ltEdit)[0] || '17:00'; }
  if (act === 'ltunpend') { const a = cur(), lp = { ...lpOf(a) }; delete lp.naest; a.weekPlan = null;
    try { await lpSet(a, lp); toast('Hætt við breytinguna'); } catch (e) { loadLP(); return toast('Tókst ekki. Reyndu aftur.'); } }
  if (act === 'ltsave') { const a = cur(), today = iso(new Date()), mn = ltMin(), fr0 = $('[data-ltfra]')?.value || ui.ltFra || ltNextMon(), fra = /^\d{4}-\d\d-\d\d$/.test(fr0) && fr0 >= mn ? fr0 : mn;
    const d = Object.fromEntries(Object.entries(ui.ltEdit).filter(([, v]) => /^\d\d:\d\d$/.test(v))), lp = { ...lpOf(a) }, nu = ltNow(a), same = (x, y) => JSON.stringify(x || {}) === JSON.stringify(y || {}); let lt;
    if (!same(nu, a.liftTimes?.d)) lt = a.liftTimes = { d: nu, breytt: a.liftTimes?.breytt || new Date().toISOString() };   // eldri breyting sem er komin í gildi verður að föstu dögunum
    try {
      if (fra <= today) { if (!same(d, nu)) lt = a.liftTimes = { d, breytt: new Date().toISOString() }; if (lp.naest) { delete lp.naest; await lpSet(a, lp, lt); } toast(same(d, nu) ? 'Engin breyting' : 'Lyftingatímar vistaðir. Þjálfarinn fær tilkynningu.'); }
      else if (same(d, nu)) { if (lp.naest) { delete lp.naest; await lpSet(a, lp, lt); } toast('Sömu dagar og þú ert með núna'); }
      else if (!same(d, lp.naest?.d) || lp.naest?.fra !== fra) { await lpSet(a, { ...lp, naest: { fra, d, sett: new Date().toISOString() } }, lt); toast(`Vistað. Gildir frá ${ltFraTxt(fra)}. Þjálfarinn fær tilkynningu.`); }
    } catch (e) { loadLP(); return toast('Náði ekki að vista. Reyndu aftur.'); }
    a.weekPlan = null; ui.ltEdit = null; }
  if (act === 'lpopen') { ui.lp = null; ui.lpOpen = true; ui.lp = { vika: t.dataset.v, d: { ...(lpOf(cur()).vikur?.[t.dataset.v]?.d || {}) } }; return render(); }
  if (act === 'lpclose') { ui.lp = null; ui.lpOpen = false; return render(); }
  if (act === 'lpday') { const v = t.closest('[data-lpv]').dataset.lpv; if (ui.lp?.vika !== v) ui.lp = { vika: v, d: {} }; const i = +t.dataset.i; if (i in ui.lp.d) delete ui.lp.d[i]; else ui.lp.d[i] = Object.values(ui.lp.d)[0] || Object.values(ltNow(cur()))[0] || '17:00'; return render(); }
  if (act === 'lpsave') { const a = cur(), v = t.closest('[data-lpv]').dataset.lpv, m = new Date(v + 'T12:00'), L = ltWeek(a, m); if (ui.lp?.vika !== v) return;
    const d = Object.fromEntries(Object.entries(ui.lp.d).filter(([i, x]) => /^\d\d:\d\d$/.test(x) && !(i in L.lok)));
    if (Object.keys(d).length !== L.n) return toast(`Veldu nákvæmlega ${dgr(L.n)}`);
    const lp = { ...lpOf(a) }, gamalt = iso(addDays(monday(new Date()), -14));
    lp.vikur = { ...Object.fromEntries(Object.entries(lp.vikur || {}).filter(([k]) => k >= gamalt)), [v]: { d, valid: new Date().toISOString() } };
    try { await lpSet(a, lp); } catch (e) { loadLP(); return toast('Náði ekki að vista. Reyndu aftur.'); }
    (NT?.list || []).filter(n => ntLd(n)?.vika === v && ntHit(n, a.id) && !ntRead(n, a.id)).forEach(n => ntDone(n));
    if (v === iso(monday(new Date()))) a.weekPlan = null;
    ui.lp = null; ui.lpOpen = false; persist(); toast('Dagarnir vistaðir'); return render(); }
  if (act === 'ltseen') { const mx = Math.max(...ui.ltCh.map(c => c.nr)); sky.liftSeen(mx).then(() => { ui.ltCh.forEach(c => { c.oskodad = false; }); render(); }).catch(() => toast('Tókst ekki')); return; }
  if (act === 'pushon') return pushOn();
  if (act === 'pushoff') return pushOff();
  if (act === 'pushtest') { sky.pushTest().then(r => toast(r?.send ? 'Prufa send. Hún á að birtast eftir augnablik.' : 'Prufan fór ekki. Slökktu og kveiktu aftur.')).catch(() => toast('Prufan fór ekki')); return; }
  if (act === 'missgo') { ui.miss = true; ui.missPre = t.dataset.k; ui.missDate = t.dataset.d || null; ui.logTab = 'aefingar'; tab = 'dagbok'; history.replaceState(null, '', '#dagbok'); render(); $('#misscard')?.scrollIntoView({ block: 'center' }); $('#misswhy')?.focus(); track('fjarvera', 'opnað úr prógrammi'); return; }
  if (act === 'missopen') { ui.miss = true; ui.missDate = null; render(); $('#misswhy')?.focus(); return; }
  if (act === 'misscancel') { ui.miss = false; ui.missPre = null; }
  if (act === 'misskind' || act === 'missall') {   // ein, tvær eða allar æfingar dagsins; ekkert endurteiknað svo ástæðan sem er verið að skrifa haldist
    const B = [...document.querySelectorAll('#misskinds [data-k]')];
    if (act === 'missall') { const on = !B.every(b => b.getAttribute('aria-pressed') === 'true'); B.forEach(b => b.setAttribute('aria-pressed', on)); }
    else t.setAttribute('aria-pressed', t.getAttribute('aria-pressed') !== 'true');
    $('[data-act=missall]').setAttribute('aria-pressed', B.every(b => b.getAttribute('aria-pressed') === 'true'));
    return;
  }
  if (act === 'misssave') {
    const why = $('#misswhy').value.trim(), date = $('#missdate').value, kinds = [...document.querySelectorAll('#misskinds [data-k][aria-pressed=true]')].map(b => b.dataset.k);
    if (!kinds.length) return toast('Veldu hvaða æfingu þú komst ekki á');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > iso(new Date())) return toast('Veldu gilda dagsetningu');
    if (why.length < 3) { toast('Skrifaðu ástæðuna'); $('#misswhy').focus(); return; }
    const fresh = kinds.filter(kind => !S.sessions.some(x => x.skipped && x.date === date && kindTxt(x.kind) === kind));   // sama æfing sama dag er ekki skráð tvisvar
    if (!fresh.length) return toast('Þetta er þegar skráð þennan dag');
    fresh.forEach((kind, i) => S.sessions.push({ id: `s-${Date.now()}-${i}`, date, title: 'Komst ekki á æfingu', skipped: true, kind, reason: why, note: '', entries: [], media: [], seen: acting() }));
    ui.miss = false; ui.missPre = null; toast(fresh.length === 1 ? 'Skráð í dagbókina' : `${fresh.length} æfingar skráðar í dagbókina`);
  }
  if (act === 'liftday') { ui.liftDay = ui.liftDay === t.dataset.id && !t.dataset.open ? null : t.dataset.id; render(); $('#liftpanel')?.closest('.wk')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  if (act === 'allwk') { ui.allWk = !ui.allWk; return render(); }
  if (act === 'liftback') { ui.liftDay = null; ui.lift = null; window.scrollTo(0, 0); }
  if (act === 'liftdrop') {            // x á „Í dag“: æfingin fer af deginum, ekkert er skráð í dagbók
    if (!d) return;
    const me = cur(), med = d.media || [], pk = ui.pickDay, lf = ui.lift;   // engin spurning: æfingin kemur aftur með „Afturkalla“, myndirnar eyðast ekki fyrr en fresturinn er liðinn
    S.draft = null; ui.pickDay = null; ui.lift = null; ui.openEx = null; persist();
    toastUndo('Æfingin er farin af deginum', () => { if (cur() !== me || me.draft) return false; me.draft = d; ui.pickDay = pk; ui.lift = lf; persist(); }, () => med.forEach(m => mediaDel(m.id)), 'liftdrop');
  }
  if (act === 'liftgo') { ui.pickDay = S.draft?.key || null; ui.lift = 'skra'; window.scrollTo(0, 0); }
  // Prógramasafn (23.12.2026)
  if (act === 'safnsrc') { ui.safnSrc = t.dataset.v; return render(); }
  if (act === 'safnaftur') { SAFN.err = false; safnLoad(); return render(); }
  if (act === 'safnopen') { ui.safnOpen = t.dataset.id; ui.safnDay = null; ui.liftDay = null; window.scrollTo(0, 0); return render(); }
  if (act === 'safnback') { ui.safnOpen = null; ui.safnDay = null; window.scrollTo(0, 0); return render(); }
  if (act === 'safnday') { ui.safnDay = ui.safnDay === t.dataset.k ? null : t.dataset.k; render(); $('#liftpanel')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
  if (act === 'safngo') { ui.pickDay = S.draft?.key || null; ui.lift = 'skra'; window.scrollTo(0, 0); return render(); }
  if (act === 'safnadd') { safnByrja(t.dataset.id); return render(); }
  if (act === 'safngateback') { ui.safnGate = null; return render(); }
  if (act === 'safnpct') { safnOpna(ui.safnGate); return render(); }
  if (act === 'safnmxsave') { const id = ui.safnGate, ny = {}; let bw = null;
    for (const el of document.querySelectorAll('[data-safnmx]')) { if (!el.value.trim()) continue; const v = num(el.value), r = el.dataset.safnmx;
      if (r === 'líkamsþyngd' ? !bwOk(v) : !(v >= 1 && v <= 600)) { el.focus(); return toast('Skrifaðu töluna í kílóum, t.d. 62,5'); }
      if (r === 'líkamsþyngd') bw = v; else ny[r] = v; }
    if (bw == null && !Object.keys(ny).length) return toast('Skráðu tölu eða veldu „Sýna %“');
    for (const r in ny) if (!S.profile.maxes[r]) S.profile.maxes[r] = ny[r];   // aðeins tölur sem vantaði: skráð max breytist aldrei hér
    safnOpna(id, bw); toast('Vistað'); return render(); }
  if (act === 'safnhlada') { const P = SAFN.prog[ui.safnOpen]; if (!P?.weeks) return; const old = S.safn?.prog, start = P.flat ? iso(monday(new Date())) : $('#safnstart')?.value; if (!/^\d{4}-\d\d-\d\d$/.test(start || '')) return;
    const iGamla = !!d && !!old && safnPD().some(x => x.id === d.key);
    if (iGamla && draftLive(d)) return toast('Ljúktu fyrst æfingunni sem er í gangi');
    if (old && !confirm(`„${P.nafn}“ kemur í stað „${old.nafn}“.\n\nÆfingar sem þú hefur skráð haldast í dagbókinni.`)) return;
    const stamp = safnYmd(start), weeks = P.weeks.map(w => ({ n: P.flat ? 0 : w.n, note: '', days: w.days.map(x => safnDagur(P, x, stamp, false)) }));
    if (iGamla) { S.draft = null; ui.pickDay = null; ui.lift = null; }   // ósnert drög úr gamla prógramminu
    S.safn = { ...(S.safn || {}), prog: { key: `safn-${safnSlug(P.id)}-${stamp}`, id: P.id, nafn: P.nafn, uppruni: P.uppruni, start, at: new Date().toISOString(), ...(P.flat ? { flat: true } : {}), weeks },
      eldri: [...(S.safn?.eldri || []), ...(old ? [{ id: old.id, nafn: old.nafn, start: old.start, lok: iso(new Date()) }] : [])].slice(-20) };
    ui.safnOpen = null; ui.safnDay = null; ui.liftDay = null; persist(); track('safn_hladid', P.id); toast('Prógrammið er komið inn'); window.scrollTo(0, 0); return render(); }
  if (act === 'safnstakur') { const P = SAFN.prog[ui.safnOpen], [wn, dn] = (ui.safnDay || '').split('|').map(Number), x = P?.weeks?.find(w => w.n === wn)?.days.find(q => q.d === dn); if (!x) return;
    const dagur = safnDagur(P, x, safnYmd(iso(new Date())), true), buid = doneIds(), K = safnSD().filter(q => !buid.has(q.id) || q.id === dagur.id);   // stakir dagar sem eru búnir víkja úr listanum; færslurnar standa í dagbókinni
    if (!K.some(q => q.id === dagur.id)) { if (K.length >= 10) return toast('Þú ert með 10 staka daga. Taktu einn út fyrst.'); K.push(dagur); }
    S.safn = { ...(S.safn || {}), stakir: K }; ui.safnOpen = null; ui.safnDay = null; persist(); track('safn_dagur', P.id);
    if (!safnByrja(dagur.id)) { ui.liftDay = dagur.id; window.scrollTo(0, 0); } return render(); }
  if (act === 'safndel') { const id = t.dataset.id, x = safnSD().find(q => q.id === id); if (!x) return;
    const me = cur(), ix = safnSD().indexOf(x), dr = d?.key === id ? d : null, med = dr?.media || [], pk = ui.pickDay, lf = ui.lift;
    if (dr) { S.draft = null; ui.pickDay = null; ui.lift = null; }
    S.safn = { ...S.safn, stakir: safnSD().filter(q => q.id !== id) }; if (ui.liftDay === id) ui.liftDay = null; persist();
    toastUndo(`„${safnHeiti(x.title)}“ tekin út`, () => { if (cur() !== me || !me.safn || safnSD().some(q => q.id === id) || (dr && me.draft)) return false;
      const L = [...safnSD()]; L.splice(Math.min(ix, L.length), 0, x); me.safn = { ...me.safn, stakir: L }; if (dr) { me.draft = dr; ui.pickDay = pk; ui.lift = lf; } persist(); }, () => med.forEach(m => mediaDel(m.id)), 'safndel');
    return render(); }
  if (act === 'safnhaetta') { const old = S.safn?.prog; if (!old) return; const iGamla = !!d && safnPD().some(x => x.id === d.key);
    if (iGamla && draftLive(d)) return toast('Ljúktu fyrst æfingunni sem er í gangi');
    if (!confirm(`Taka „${old.nafn}“ út?\n\nÆfingar sem þú hefur skráð haldast í dagbókinni.`)) return;
    if (iGamla) { S.draft = null; ui.pickDay = null; ui.lift = null; }
    S.safn = { ...S.safn, prog: null, eldri: [...(S.safn.eldri || []), { id: old.id, nafn: old.nafn, start: old.start, lok: iso(new Date()) }].slice(-20) }; ui.liftDay = null; persist(); track('safn_haett', old.id); toast('Prógrammið er farið úr Safni'); return render(); }
  if (act === 'liftadd' || act === 'liftfree') {
    const id = act === 'liftfree' ? 'frjals' : t.dataset.id;
    if (S.draft && S.draft.key !== id) {   // önnur æfing í gangi: spyrja áður en hún víkur
      const o = S.draft;
      if ((o.added || o.edited || o.note || o.media?.length) && !confirm(`Þú ert með aðra æfingu í gangi (${o.title}).\n\nEf þú opnar þessa hverfur það sem þú hefur slegið inn í hina.`)) return;
      (o.media || []).forEach(m => mediaDel(m.id)); S.draft = null;
    }
    ui.pickDay = id; ui.liftDay = null; ui.lift = 'skra'; ui.openEx = null; ui.perSet = false; window.scrollTo(0, 0);
    const nd = currentDraft(); if (act === 'liftfree') nd.added = true; persist();   // æfing úr prógramminu sést undir „Í dag“ um leið og einhverju er breytt í henni, eins og í þolæfingum er ekkert sérstakt skref
  }
  if (act === 'condfin') { const cm = ui.condMedia; if (cm && $('#condpanel') && ui.condDay === cm.id) condPend();
    if (cm && !(cm.vals?.rpe >= 1 && cm.vals.rpe <= 10) && RPE_PICK === undefined) return rpeDlg(t, n => { if (n != null) { cm.vals = { ...(cm.vals || {}), rpe: n }; cmStore(); } });
    RPE_PICK = undefined;
    if (condLog(false)) { toast('Æfing skráð 💪'); tab = 'dagbok'; history.replaceState(null, '', '#dagbok'); window.scrollTo(0, 0); } return render(); }
  if (act === 'condgo') { tab = 'program'; ui.prog = 'conditioning'; ui.condDay = ui.condMedia?.id || null; history.replaceState(null, '', '#program'); render(); $('#condpanel')?.closest('.wk')?.scrollIntoView({ block: 'start' }); return; }
  if (act === 'usage') { USE = null; render(); (sky.usage ? sky.usage(14) : Promise.reject()).then(x => { USE = x || { err: 1 }; render(); }).catch(() => { USE = { err: 1 }; render(); }); return; }
  if (act === 'opengo') { tab = 'program'; ui.prog = isSafn(S.draft?.key) ? 'safn' : 'lyftingar'; ui.pickDay = S.draft?.key || null; ui.lift = 'skra'; history.replaceState(null, '', '#program'); window.scrollTo(0, 0); return render(); }
  if (act === 'finish') {
    if (!d) return;                  // tvísmellur: æfingin er þegar vistuð
    const entries = draftEntries(d);
    const media = d.media || [];
    if (!entries.length && !media.length) return toast('Hakaðu við sett eða bættu við mynd');
    if (!acting() && maxDayOf(d.dayId) && !bwOk(d.bw)) { if (!(tab === 'program' && ui.lift === 'skra')) { tab = 'program'; ui.prog = isSafn(d.key) ? 'safn' : 'lyftingar'; ui.pickDay = d.key || null; ui.lift = 'skra'; history.replaceState(null, '', '#program'); render(); } const el = document.querySelector('[data-bw]'); el?.scrollIntoView({ block: 'center' }); el?.focus(); return toast('Skráðu líkamsþyngdina þína í dag. Hún þarf að fylgja max-æfingu.'); }
    if (d.rpe == null && RPE_PICK === undefined) return rpeDlg(t, n => { if (n != null) { d.rpe = n; d.at = Date.now(); persist(); } });
    RPE_PICK = undefined;
    const sv = sesPut({ id: 's-' + Date.now(), date: d.date, dayId: d.dayId, title: d.title, note: d.note, ...(d.bw != null ? { bw: d.bw } : {}), ...(d.rpe != null ? { rpe: d.rpe } : {}), ...(d.taeki ? { taeki: d.taeki } : {}), ...uppOf(d, entries), entries, media, seen: acting() });
    if (!acting() && sv.dayId && bwDay(sv.dayId)) ui.bwAsk = sv.id;   // æfingin er vistuð; svo er spurt um þyngdina, ef hún vantar
    const nyMax = maxFromSession(sv); if (!acting() && uppMissing(sv).length) { ui.uppAsk = sv.id; ui.uppRe = false; }   // æfingin er vistuð; næst er spurt um myndböndin sem vantar   // það sem þjálfari skráir sjálfur telst skoðað
    S.draft = null; ui.pickDay = null; ui.lift = null; ui.liftDay = null; persist(); toast(nyMax.length ? 'Max skráð. Þyngdirnar í prógramminu eru komnar inn.' : 'Æfing skráð 💪'); tab = 'dagbok'; history.replaceState(null, '', '#dagbok'); window.scrollTo(0, 0);
  }
  if (act === 'bwlater') { ui.bwAsk = null; window.scrollTo(0, 0); return render(); }
  if (act === 'bwsave') { const x = S.sessions.find(q => q.id === t.dataset.id), v = num($('#bwnow')?.value || ''); if (!x) return;
    if (!bwOk(v)) return toast('Skrifaðu þyngdina í kílóum, t.d. 62,5');
    x.bw = v; x.edited = new Date().toISOString(); ui.bwAsk = null; persist(); toast('Líkamsþyngd skráð'); window.scrollTo(0, 0); return render(); }
  if (act === 'uppgl' || act === 'uppglall') { const x = S.sessions.find(q => q.id === t.dataset.id); if (!x?.upp) return;
    for (const n of act === 'uppgl' ? [t.dataset.ex] : uppMissing(x)) if (x.upp[n] && !uppVid(x, n).length) x.upp[n].g = true;
    if (!uppMissing(x).length && ui.uppAsk) { ui.uppAsk = null; toast('Skráð'); window.scrollTo(0, 0); } persist(); return render(); }
  if (act === 'mxno') { const x = S.sessions.find(q => q.id === t.dataset.id), n = t.dataset.ex; if (!x || acting() || uppVid(x, n).length) return render();   // „Tók ekki upp myndband“: geymt á æfingunni svo þjálfarinn sjái svarið
    x.upp = { ...(x.upp || {}), [n]: { ...(x.upp?.[n] || { t: 'greining' }), g: true } }; x.seen = false; ntlCheck(x); persist(); if (!maxGate()) { toast('Skráð'); window.scrollTo(0, 0); } return render(); }
  if (act === 'mxlater') { ui.mxLater = true; window.scrollTo(0, 0); return render(); }
  if (act === 'ntlater') { ui.ntLater = true; window.scrollTo(0, 0); return render(); }
  if (act === 'upretry') { if (!ST.cloud) return; toast('Reyni aftur…'); sky.retryMedia(ST).then(n => { toast(n ? 'Myndbandið fór ekki upp. Athugaðu netið og reyndu aftur.' : 'Myndbandið er komið upp'); render(); }).catch(() => toast('Tókst ekki. Reyndu aftur.')); return; }
  if (act === 'planedit') { ui.planEdit = structuredClone(S.plan); ui.planWeek = Math.max(0, S.plan.weeks.findIndex(w => w.days.some(x => x.id === nextDay()?.id))); }
  if (act === 'pecancel') ui.planEdit = null;
  if (act === 'peadd' || act === 'pedel' || act === 'pess') {
    const [wi, di, ii] = t.closest('[data-pe]').dataset.pe.split(',').map(Number), items = ui.planEdit.weeks[wi].days[di].items;
    if (act === 'pess') ssToggle(items, ii); else if (act === 'pedel') { items.splice(ii, 1); ssTidy(items); } else items.push({ name: '', sets: 3, reps: 5, sr: '3×5', w: '', ref: null, pct: null });
    ui.planWeek = wi;
  }
  if (act === 'pesave') { const me = cur(); me.planOrig ||= me.plan; me.plan = normPlan(ui.planEdit); me.plan.edited = iso(new Date()); ui.planEdit = null; freshDraft(); toast('Prógrammið vistað'); }
  if (act === 'perestore') { if (!confirm('Sækja upprunalega prógrammið frá þjálfaranum? Breytingarnar þínar hverfa.')) return; const me = cur(), { pause: p0, opnad: o0, ...orig } = me.planOrig, { pause, opnad, hleSaga } = me.plan; me.plan = { ...orig, ...(pause ? { pause } : {}), ...(opnad ? { opnad } : {}), ...(hleSaga ? { hleSaga } : {}) }; delete me.planOrig; freshDraft(); toast('Upprunalegt prógram sótt'); }
  if (act === 'ex') { ui.exercise = t.dataset.name; if (t.classList.contains('lift')) window.scrollTo(0, 0); }
  if (act === 'megoto') { progPopClose(); const h = [...document.querySelectorAll('#view h2')].filter(x => x.offsetParent)[+t.dataset.v], el = h?.closest('.card') || h; if (el) window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - 12), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); return; }
  if (act === 'logtab') { progPopClose(); ui.logTab = t.dataset.v; ui.fbOpen = null; if (ui.logTab === 'stig') for (const k in SB) if (SB[k] === false) delete SB[k]; if (ui.logTab === 'record') for (const k in REC) if (REC[k] === false) delete REC[k]; window.scrollTo(0, 0); }
  if (act === 'sbper') ui.sbPer = t.dataset.v;
  if (act === 'sbview') ui.sbView = t.dataset.v;
  if (act === 'sbwho') { ui.sbWho = t.dataset.v || null; render(); document.getElementById('sbwho')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  if (act === 'sbrel') { ui.sbRel = !!t.dataset.v; return render(); }
  if (act === 'recgi') { ui.recGi = t.dataset.v; return render(); }
  if (act === 'recyr') { ui.recYr = t.dataset.v; return render(); }
  if (act === 'sblift') { ui.sbLift = t.dataset.v; window.scrollTo(0, 0); }
  if (act === 'sbgrp') { ui.sbGroup = t.dataset.v; ui.sbWho = null; }
  if (act === 'sbmet') { ui.sbMet = t.dataset.v; window.scrollTo(0, 0); }
  if (act === 'logmore') ui.logMore = (ui.logMore || 20) + 30;
  if (act === 'mode') { S.mode = S.mode === 'coach' ? 'athlete' : 'coach'; tab = S.mode === 'coach' ? 'hopur' : 'eg'; ui.athlete = null; history.replaceState(null, '', '#' + tab); window.scrollTo(0, 0); }
  if (act === 'ath') { if (tab !== 'hopur') { tab = 'hopur'; history.replaceState(null, '', '#hopur'); } ui.athlete = t.dataset.id; ui.exercise = null; ui.athSet = ui.sesAll = ui.tekkAll = ui.gmAll = false; window.scrollTo(0, 0); }
  if (act === 'back') ui.athlete = null;
  if (act === 'group') ui.group = t.dataset.v || null;
  if (act === 'sh') { if (t.dataset.v === 'ntOpen' && ui.ntOpen) { ui.ntTitle = $('#nttitle')?.value || ''; ui.ntText = $('#nttext')?.value || ''; } ui[t.dataset.v] = !ui[t.dataset.v]; return render(); }   // opna eða loka hluta í þjálfarasýn
  if (act === 'pauseskip') ui.pauseSkip = true;
  if (act === 'hleopna') return hleDlg();
  if (act === 'hlesed') { localStorage.setItem(HLE_K, JSON.stringify([...hleSed(), ...hleNy().map(a => a.id + '|' + a.plan.opnad.at)].slice(-200))); }
  if (act === 'bkdownload') {
    const data = { sott: new Date().toISOString(), idkendur: ST.athletes.map(a => ({ id: a.id, nafn: a.profile.name, hopur: a.profile.group, maxes: a.profile.maxes, plan: a.plan, glima: a.bjjOwn ? { id: a.bjjOwn.id, title: a.bjjOwn.title } : null, glimuhak: a.bjjDone || {}, aefingar: a.sessions })) };
    const el = document.createElement('a'); el.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })); el.download = `idkendaapp-afrit-${iso(new Date())}.json`; el.click(); URL.revokeObjectURL(el.href);
    return toast('Afrit sótt');
  }
  if (act === 'nidval') { t.disabled = true;
    try { await sky.resultPick(t.dataset.id, t.dataset.v); toast(t.dataset.v === 'idkandi' ? 'Tala iðkandans stendur' : 'Tala þjálfara komin í dagbók'); nidLoad(); }
    catch (e) { t.disabled = false; toast('Tókst ekki, reyndu aftur'); }
    return; }
  if (act === 'bkset' || act === 'bkoff' || act === 'bkfull') {
    try {
      if (act === 'bkfull') { const n = await sky.sendFullBackup(); return toast(`${n} æfingar sendar á Drive`); }
      if (act === 'bkoff') { if (!confirm('Slökkva á afriti á Drive? Breytingasagan í gagnagrunninum heldur áfram.')) return; await sky.setBackup('', ''); }
      else await sky.setBackup($('#bkurl').value.trim(), $('#bkkey').value);
    } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    ui.backup = undefined; toast(act === 'bkset' ? 'Afrit á Drive er virkt' : 'Slökkt á afriti á Drive');
  }
  if (act === 'setpause' || act === 'delpause') {
    const who = ST.athletes.find(x => x.id === t.dataset.id), until = $('#pauseuntil')?.value, { pause, ...plan } = who.plan, saga = hleLok(who.plan); if (saga.length) plan.hleSaga = saga;
    if (act === 'setpause') { const note = $('#pausenote').value.trim(); delete plan.opnad; if (t.dataset.opid) plan.pause = { opid: true, note, set: iso(new Date()) }; else { if (!until) return toast('Veldu dagsetningu'); plan.pause = { until, note, set: iso(new Date()) }; } }
    try { await sky.setPlan(who.id, who.planOrig ? { ...plan, _orig: who.planOrig } : plan, null); } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    who.plan = plan; who.draft = null; toast(act === 'setpause' ? 'Lyftingar settar í hlé' : 'Hléi aflétt');
  }
  if (act === 'hmok') { if (acting() || !cur().hrAsk) return render(); const n = cur().hrAsk; t.disabled = true;
    try { await sky.confirmMaxHr(); } catch (e) { t.disabled = false; return toast('Náði ekki að vista. Athugaðu netið og reyndu aftur.'); }
    const a = cur(); a.hrMax = n; a.hrAsk = null; a.hrAskOf = null; a.hrConf = new Date().toISOString(); toast('Takk, skráð'); window.scrollTo(0, 0); return render(); }
  if (act === 'hmlater') { ui.hmLater = true; window.scrollTo(0, 0); return render(); }
  if (act === 'hmask' || act === 'hmcancel') { const who = ST.athletes.find(x => x.id === t.dataset.id), n = act === 'hmask' ? Math.round(+String($('#hmtala')?.value || '').replace(',', '.')) : null;
    if (act === 'hmask' && !(n >= 120 && n <= 230)) return toast('Skrifaðu hámarkspúls á bilinu 120 til 230');
    const b = hmBest(who), um = n != null && b && b.max === n ? { tegund: b.type, dags: b.date } : null;
    if (n != null && !confirm(`${who.profile.name} fær glugga sem lokar appinu þar til staðfest er að ${n} sé komið í Polar Flow. Senda?`)) return;
    try { await sky.askMaxHr(who.id, n, um); } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    who.hrAsk = n; who.hrAskOf = um; toast(n != null ? 'Beiðni send' : 'Hætt við beiðnina'); return render(); }
  if (act === 'setpulssjalf') { const who = ST.athletes.find(x => x.id === t.dataset.id), on = !who.pulsSjalf;
    if (on && !confirm(`${who.profile.name} sér þá púlsgögnin sín í appinu, óháð rofanum „Sýna iðkendum“. Aðeins fyrir fullorðna. Halda áfram?`)) return;
    try { await sky.setPulsSjalf(who.id, on); } catch (e) { return toast('Tókst ekki. Reyndu aftur.'); }
    who.pulsSjalf = on; toast(on ? 'Sér nú eigin púls' : 'Sér ekki lengur eigin púls'); return render(); }
  if (act === 'setpulsol') { const who = ST.athletes.find(x => x.id === t.dataset.id), on = !who.pulsOl;
    try { await sky.setPulsOl(who.id, on); } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    who.pulsOl = on; toast(on ? 'Skráð með púlsól' : 'Púlsól tekin af'); }
  if (act === 'setpulssyn') { const on = !!t.dataset.v;
    if (on && !confirm('Sýna iðkendum púlsgögnin sín? Gerðu þetta aðeins ef skriflegt samþykki forráðamanna liggur fyrir.')) return;
    try { await sky.setPulsSyn(on); } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    ST.puls = { ...(ST.puls || {}), synilegt: on }; toast(on ? 'Iðkendur sjá nú púlsinn sinn' : 'Púlsinn er falinn fyrir iðkendum'); }
  if (act === 'batchcancel') ui.batch = null;
  if (act === 'batchsave') { if (!ui.saving) saveBatch(); return; }
  if (act === 'ntgroup') { ui.ntTitle = $('#nttitle')?.value || ''; ui.ntText = $('#nttext')?.value || ''; ui.ntGroup = t.dataset.v; ui.ntOne = null; ui.ntGr = null; ui.ntSv = null; return render(); }
  if (act === 'fbread' || act === 'fblater') [...GVW.keys()].forEach(gvSend);
  if (act === 'fbread') { const x = S.sessions.find(x => x.id === t.dataset.id); if (x?.coach) { if (!x.coach.read) fbMark(x); toast('Geymist undir Dagbók → Endurgjöf'); }
    window.scrollTo(0, 0); return render(); }
  if (act === 'fblater') { ui.fbLater = true; window.scrollTo(0, 0); return render(); }
  if (act === 'fbopen') { ui.logTab = 'aefingar'; ui.fbOpen = t.dataset.id; const her = tab === 'dagbok'; location.hash = '#dagbok'; if (her) render();   // hashchange teiknar dagbókina með færsluna opna
    setTimeout(() => document.querySelector(`details[data-ses="${CSS.escape(t.dataset.id)}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 200); return; }
  if (act === 'caltoggle') { ui.calOpen = !!t.dataset.v; ui.wkEdit = false; return render(); }
  if (act === 'wkedit') { ui.wkEdit = !ui.wkEdit; return render(); }
  if (act === 'wkgo') { tab = 'program'; ui.prog = { l: 'lyftingar', c: 'conditioning', g: 'glima' }[t.dataset.k]; history.replaceState(null, '', '#program'); window.scrollTo(0, 0); return render(); }
  if (act === 'wkday') { const i = +t.dataset.i; ui.wkDay = i; return render(); }
  if (act === 'wkset') { if (t.dataset.k === 'l' && wkCoach()) return toast('Þjálfari valdi lyftingadagana í þessari viku');
    const me = cur(), d = { ...wkPlan() }, k = t.dataset.k, wi = ui.wkDay ?? (new Date().getDay() + 6) % 7, v = d[wi] || '';
    d[wi] = v.includes(k) ? v.replace(k, '') : v + k; me.weekPlan = { vika: iso(monday(new Date())), d }; persist(); return render(); }
  if (act === 'tekkedit') { ui.tekk = { ...tekkToday() }; return render(); }
  if (act === 'tekk') {
    ui.tekk = { ...(ui.tekk || {}), [t.dataset.k]: +t.dataset.n };
    if (TEKK.every(([k]) => ui.tekk[k])) { const me = cur(), dg = iso(new Date()), key = c => c.dags || c.vika || '';   // öll þrjú komin: vista og opna appið
      me.checkins = [...(me.checkins || []).filter(c => c.dags !== dg), { dags: dg, svefn: ui.tekk.svefn, orka: ui.tekk.orka, eymsli: ui.tekk.eymsli }].sort((a, b) => key(a).localeCompare(key(b))).slice(-200);
      ui.tekk = null; persist(); toast('Heilsutékk vistað'); window.scrollTo(0, 0); }
    return render();
  }
  if (act === 'ntfocus') { ui.ntText = $('#nttext')?.value || ''; ui.ntTitle = FOKUS; render(); $('#nttext')?.focus(); return; }
  if (act === 'ntsend') {
    ntGrSave();
    const title = $('#nttitle').value.trim(), text = $('#nttext').value.trim(), one = ST.athletes.find(x => x.id === ui.ntOne), grp = one ? one.profile.name : ntGrp();
    if (!title) { toast('Skrifaðu fyrirsögn'); $('#nttitle').focus(); return; }
    // greiningarmyndbönd: hver lína þarf lyftu og Drive-hlekk á skrá; sama myndband fer ekki tvisvar
    const O = one ? ntGrOpts(one) : [], G = [];
    for (const g of (one && ui.ntGr) || []) { if (!g.k && !g.link) continue; const o = O.find(q => q.sid + '|' + q.mid === g.k), d = grLink(g.link) ? grFile(g.link) : '';
      if (!o) return toast('Veldu æfingu og lyftu fyrir hvert greiningarmyndband');
      if (!d) return toast('Hlekkurinn þarf að vera á skrá á Google Drive (https://drive.google.com/file/d/…)');
      if (G.some(q => q.mid === o.mid && q.sid === o.sid)) return toast('Sama lyfta er valin tvisvar');
      G.push({ ...o, drive: d, link: g.link }); }
    const SV = one && !ui.ntSvTo ? ntSvCollect() : []; if (!SV) return;
    if (!confirm(`Senda „${title}“ á ${grp}?${G.length ? `\n\n${G.length === 1 ? '1 greiningarmyndband fylgir' : G.length + ' greiningarmyndbönd fylgja'} og vistast líka sem greining í Dagbók.` : ''}${SV.length ? `\n\n${SV.length === 1 ? '1 svarreitur fylgir' : SV.length + ' svarreitir fylgja'}. Tilkynningin lokast hjá iðkandanum þegar öllu er svarað.` : ''}`)) return;
    const xs = one && ui.ntSes ? one.sessions.find(x => x.id === ui.ntSes) : null; let aef = xs ? { sid: xs.id, ...(xs.cond ? { condId: xs.condId || null, cond: true } : { dayId: xs.dayId || null }), titill: xs.title || 'Æfing', dags: xs.date } : null;
    if (aef && !xs.cond) { const N = ntlNofn(xs), Lf = (ui.ntLyf || ntlDef(xs)).filter(x => N.includes(x)); if (Lf.length) aef.lyftur = N.filter(x => Lf.includes(x)); }   // í röð æfingarinnar
    if (G.length) aef = { ...(aef || {}), greiningar: G.map(g => ({ sid: g.sid, mid: g.mid, ex: g.ex, dags: g.dags, drive: g.drive })) };
    if (SV.length) aef = { ...(aef || {}), svor: SV };
    try { await sky.addNotice(one ? 'Einn' : grp, title, text, one?.id || null, aef); ui.ntTitle = ui.ntText = ''; ui.ntSes = null; ui.ntLyf = null; ui.ntGr = null; ui.ntSv = null; NT = await sky.notices(); toast('Tilkynning send'); } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    if (G.length) {                    // ein skráning, tveir staðir: sama myndband vistast sem greining á lyftuna
      for (const g of G) { const x = one.sessions.find(q => q.id === g.sid); if (!x) continue;
        grAdd(x, g.mid, g.link);   // bætist við; eldri greining á sama myndbandi helst
        if (!x.coach || x.coach.text.startsWith(GR_STD)) x.coach = { text: GR_NT, date: iso(new Date()) }; else { x.coach.date = iso(new Date()); delete x.coach.read; }
        x.seen = true; }
      persist(); GVS = undefined; if (ST.cloud) { setTimeout(grCopy, 4000); setTimeout(() => { GAS = undefined; loadGas(); }, 9e4); }
    }
    return render();
  }
  if (act === 'ntdel') {
    if (!confirm('Fjarlægja tilkynninguna? Iðkendur hætta að sjá hana.')) return;
    try { await sky.removeNotice(t.dataset.id); NT = await sky.notices(); } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    return render();
  }
  if (act === 'ntsvadd') { ntGrSave(); (ui.ntSv ||= []).push(t.dataset.v === 'max' ? { t: 'max', k: '' } : { t: 'texti', q: '' }); return render(); }
  if (act === 'ntsvdel') { ntGrSave(); ui.ntSv.splice(+t.dataset.v, 1); return render(); }
  if (act === 'ntsvto') { ntGrSave(); ui.ntSvTo = t.dataset.id || null; ui.ntSv = null; return render(); }   // bæta svarreitum við tilkynningu sem er þegar send
  if (act === 'ntsvput') {
    const n = (NT?.list || []).find(q => q.id === t.dataset.id), tgt = n && ST.athletes.find(x => x.id === n.idkandi_id); if (!n || !tgt) return;
    const F = ntSvCollect(ntSv(n)); if (!F) return; if (!F.length) return toast('Bættu við max-tölu eða spurningu');
    if (!confirm(`Bæta ${F.length === 1 ? '1 svarreit' : F.length + ' svarreitum'} við „${n.titill}“ hjá ${tgt.profile.name}?\n\nTilkynningin opnast aftur hjá iðkandanum þar til öllu er svarað.`)) return;
    const aef = { ...(n.aefing || {}), svor: [...ntSv(n), ...F] };
    try { await sky.setNoticeFields(n.id, aef); n.aefing = aef; ui.ntSvTo = null; ui.ntSv = null; toast('Svarreitir komnir á tilkynninguna'); } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    return render();
  }
  if (act === 'svsed') { localStorage.setItem(SV_K, (NT?.svor || []).reduce((m, r) => r.stofnad > m ? r.stofnad : m, svSed())); return render(); }
  if (act === 'ntsvsend') {            // iðkandi sendir svör: þeir reitir sem eru útfylltir vistast, hinir bíða
    const n = (NT?.list || []).find(q => q.id === t.dataset.id); if (!n || !ntSvMa() || ui.ntSvBusy) return;
    const a = cur(), V = ui.ntSvV || {}, rows = [], big = [];
    for (const f of ntSvVantar(n, a.id)) { const key = n.id + '|' + f.id, raw = String(V[key] ?? '').trim(); if (!raw) continue;
      if (f.t === 'max') { const v = num(raw); if (!v || v <= 0 || v > 1000) return toast(`Skrifaðu tölu í reitinn, t.d. 42,5`);
        const fyrra = S.profile.maxes?.[f.k] || null, ny = Math.round(v * 10) / 10;
        if (fyrra && Math.abs(ny - fyrra) / fyrra > 0.3) big.push(`${f.k[0].toUpperCase() + f.k.slice(1)}: ${fmt(fyrra)} → ${fmt(ny)} ${mxEin(f.k)}`);
        rows.push({ reitur: f.id, gildi: String(ny), fyrra, k: f.k, ny }); }
      else rows.push({ reitur: f.id, gildi: raw.slice(0, 500), fyrra: null }); }
    if (!rows.length) return toast('Skrifaðu svar í reit');
    if (big.length && !confirm(`Þetta er mikil breyting:\n${big.join('\n')}\n\nEr talan rétt?`)) return;
    ui.ntSvBusy = true;
    try { await (SVSEND || sky.answerNotice)(n.id, a.id, rows.map(({ reitur, gildi, fyrra }) => ({ reitur, gildi, fyrra }))); } catch (e) { ui.ntSvBusy = false; loadNT(); return toast('Náði ekki að senda svarið. Reyndu aftur.'); }
    ui.ntSvBusy = false; const at = new Date().toISOString();
    for (const r of rows) { (NT.svor ||= []).push({ tilkynning_id: n.id, idkandi_id: a.id, reitur: r.reitur, gildi: r.gildi, fyrra: r.fyrra, stofnad: at }); delete V[n.id + '|' + r.reitur]; if (r.k) S.profile.maxes[r.k] = r.ny; }
    if (rows.some(r => r.k)) { freshDraft(); persist(); }   // sama leið og þegar tölunni er breytt á „Ég“: þyngdir reiknast upp á nýtt, skráðar æfingar standa
    const eftir = ntSvVantar(n, a.id).length; if (!eftir) ntKlar(n);
    toast(eftir ? `Svar sent. ${eftir === 1 ? 'Einn reitur' : eftir + ' reitir'} eftir.` : rows.some(r => r.k) ? 'Svar sent. Max-talan er uppfærð.' : 'Svar sent'); window.scrollTo(0, 0); return render();
  }
  if (act === 'ntgadd') { ntGrSave(); (ui.ntGr ||= []).push({ k: '', link: '' }); return render(); }
  if (act === 'ntgdel') { ntGrSave(); ui.ntGr.splice(+t.dataset.v, 1); return render(); }
  if (act === 'ntlyf') { const on = t.getAttribute('aria-pressed') !== 'true'; t.setAttribute('aria-pressed', on); ui.ntLyf = [...document.querySelectorAll('[data-act=ntlyf][aria-pressed=true]')].map(b => b.dataset.v); return; }   // þjálfari hakar við lyftur; ekki teiknað upp á nýtt svo textinn haldist
  if (act === 'ntnomynd') {            // tilkynning með æfingu: iðkandinn tók ekki mynd. Geymist á æfingunni og þjálfari sér það.
    const n = (NT?.list || []).find(q => q.id === t.dataset.id), x = ntSes(n); if (!n || !x || acting()) return;
    x.ntm = { nt: n.id, g: true, at: new Date().toISOString() }; x.seen = false; if (!ntSvVantar(n, cur().id).length) ntDone(n); persist(); toast('Skráð: tók ekki mynd'); window.scrollTo(0, 0); return render(); }
  if (act === 'ntread') { const id = t.dataset.id; if (ntSvVantar((NT?.list || []).find(q => q.id === id) || {}, cur().id).length) return render(); ntGrRead((NT?.list || []).find(q => q.id === id)); NT.read.push({ tilkynning_id: id, idkandi_id: cur().id }); render(); sky.readNotice(id).catch(() => toast('Náði ekki að vista. Reyndu aftur.')); return; }
  if (act === 'setfid') {
    const g = t.dataset.g, k = t.dataset.v, on = !fidOn(g, k);
    try { await sky.setGroupFeature(g, k, on); } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    GF = { ...(GF || {}), [g]: { ...(GF?.[g] || {}), [k]: on } }; toast(`${FID.find(f => f[0] === k)[1]}: ${on ? 'á' : 'af'} hjá „${g}“`);
  }
  if (act === 'setelite') {
    const who = ST.athletes.find(x => x.id === t.dataset.id), on = !who.profile.elite;
    try { await sky.setElite(who.id, on); } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    who.profile.elite = on; toast(on ? `${who.profile.name} er nú í Afrekshópnum` : `${who.profile.name} er ekki lengur í Afrekshópnum`);
  }
  if (act === 'setextra') {
    const who = ST.athletes.find(x => x.id === t.dataset.id), v = t.dataset.v, L = who.profile.extra || [], on = !L.includes(v);
    try { await sky.setExtra(who.id, v, on); } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    who.profile.extra = on ? [...L, v] : L.filter(x => x !== v); toast(on ? `${who.profile.name} er nú í „${v}“` : `${who.profile.name} er ekki lengur í „${v}“`);
  }
  if (act === 'setgroup') {
    const who = ST.athletes.find(x => x.id === t.dataset.id);
    if (who.profile.group === t.dataset.v) return;
    try { await sky.setGroup(who.id, t.dataset.v); } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    who.profile.group = t.dataset.v; toast(`${who.profile.name} er nú í „${t.dataset.v}“`);
  }
  if (act === 'feed') { ui.feed = t.dataset.v; ui.fbN = 0; }
  if (act === 'fbmore') ui.fbN = (ui.fbN || 30) + 30;
  if (act === 'chseen') {
    try { await sky.changesSeen(Math.max(...ui.changes.map(c => c.nr))); } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    ui.changes.forEach(c => { c.nytt = false; });
  }
  if (act === 'grsave') {
    const x = athletes().find(a => a.id === t.dataset.aid)?.sessions.find(s => s.id === t.dataset.sid), box = t.closest('details') || document; if (!x) return;
    const fyrir = JSON.stringify(x.gr || null), F = (x.media || []).map(m => [m, box.querySelector(`[data-grt="${CSS.escape(m.id)}"]`)?.value.trim() || '', box.querySelector(`[data-grl="${CSS.escape(m.id)}"]`)?.value.trim() || '']);
    if (F.some(([, , raw]) => raw && !grLink(raw))) return toast('Hlekkurinn þarf að vera af Google Drive (https://drive.google.com/…)');
    for (const [m, text, raw] of F) {   // nýr hlekkur bætist við sem nýjasta greining; tómur reitur eyðir engu
      if (raw) grAdd(x, m.id, raw);
      const g = x.gr?.[m.id]; if ((g?.text || '') === text) continue;
      const ny = { ...(g || {}) }; if (text) ny.text = text; else delete ny.text;
      x.gr = { ...(x.gr || {}) }; if (Object.keys(ny).length) x.gr[m.id] = ny; else delete x.gr[m.id];
    }
    if (x.gr && !Object.keys(x.gr).length) delete x.gr;
    if (JSON.stringify(x.gr || null) === fyrir) return toast(grHas(x) ? 'Ekkert breyttist' : 'Skrifaðu greiningu eða límdu inn hlekk fyrst');
    if (grHas(x) && !x.coach) x.coach = { text: 'Myndbandsgreining er komin. Hún geymist undir Dagbók → Endurgjöf.', date: iso(new Date()) };   // svo iðkandinn fái hana á forsíðuna eins og aðra endurgjöf
    else if (x.coach && grHas(x)) { x.coach.date = iso(new Date()); delete x.coach.read; }
    x.seen = true; persist(); toast('Greining vistuð'); render(); if (ST.cloud) setTimeout(grCopy, 4000); return;
  }
  if (act === 'grdel') {              // þjálfari fjarlægir staka greiningu. Myndbandið á Drive er ósnert.
    const x = athletes().find(a => a.id === t.dataset.aid)?.sessions.find(q => q.id === t.dataset.sid), m = x?.media?.find(q => q.id === t.dataset.mid), L = grL(x?.gr?.[m?.id]), i = L.findIndex(e => grK(e.link) === t.dataset.k); if (i < 0) return;
    if (!confirm(`Fjarlægja þessa greiningu${m.ex ? ' af ' + m.ex : ''}?\n${grLbl(L[i], i, L)}\n\nIðkandinn sér hana ekki lengur í appinu. Myndbandið á Drive er ósnert${L.length > 1 ? ' og aðrar greiningar haldast' : ''}.`)) return;
    grDel(x, m.id, t.dataset.k); x.seen = true; persist(); GVS = undefined; toast('Greining fjarlægð'); return render();
  }
  if (act === 'seen' || act === 'comment') {
    const x = athletes().find(a => a.id === t.dataset.aid)?.sessions.find(s => s.id === t.dataset.sid); if (!x) return;
    if (act === 'comment') { const text = t.closest('.reply').querySelector('[data-reply]').value.trim(); if (!text) return toast('Skrifaðu athugasemd fyrst');
      x.coach = { text, date: iso(new Date()) }; toast('Athugasemd send'); }
    x.seen = true;
  }
  if (act === 'sesedit') { const x = S.sessions.find(q => q.id === t.dataset.id); ui.editSes = JSON.parse(JSON.stringify(x.skipped ? { id: x.id, date: x.date, reason: x.reason || '' } : x.cond ? { id: x.id, date: x.date, note: x.note || '', res: x.res || {} } : { id: x.id, date: x.date, note: x.note || '', entries: x.entries, ...(x.bw != null ? { bw: x.bw } : {}) }));
    if (ui.editSes.entries) { ui.editSes.dayId = x.dayId && dayAny(x.dayId) ? x.dayId : null; ui.editSes.entries = ui.editSes.entries.map(e => edEntry(x, e)); ui.openEx = null; ui.perSet = false; } }
  if (act === 'bjjuntick') {        // glímuæfing úr dagbókinni: hakið tekið af í glímuprógramminu
    const me = cur(), own = me.bjjOwn, B = [own, own?.only ? null : S.bjj][+t.dataset.b], code = t.dataset.code; if (!B) return;
    const set = ticks(B); set.delete(code); saveTicks(B, set);
    toastUndo('Hakið tekið af', () => { if (cur() !== me) return false; const s2 = ticks(B); s2.add(code); saveTicks(B, s2); }, null, 'bjjuntick'); return render(); }
  if (act === 'sescancel') { ui.editSes = null; ui.openEx = null; ui.perSet = false; }
  if (act === 'sesrm') { ui.editSes.entries.splice(+t.dataset.i, 1); }
  if (act === 'sessave') {
    const E = ui.editSes, x = S.sessions.find(q => q.id === E.id);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(E.date) || E.date > iso(new Date())) return toast('Veldu gilda dagsetningu');
    if (!E.entries) {                 // þolæfing eða fjarvera
      const res = E.res && Object.fromEntries(Object.entries(E.res).filter(([, v]) => v != null && v !== ''));
      if (E.reason != null && !E.reason.trim()) return toast('Skrifaðu ástæðu');
      const was = JSON.stringify([x.date, x.note || '', x.res || null, x.reason || '']), now = JSON.stringify([E.date, E.note || '', res || x.res || null, E.reason != null ? E.reason.trim() : x.reason || '']);
      if (was !== now) { x.date = E.date; if (E.reason != null) x.reason = E.reason.trim(); else { x.note = E.note; x.res = res; } x.edited = new Date().toISOString(); delete x.auto; toast('Breytingar vistaðar'); }
      ui.editSes = null; persist(); return render();
    }
    const entries = edSave(x, E);
    if (!entries.length && !x.media?.length) return toast('Æfingin þarf að hafa minnst eina lyftu');
    if ('bw' in E && !bwOk(E.bw)) return toast('Skrifaðu þyngdina í kílóum, t.d. 62,5');
    const was = JSON.stringify([x.date, x.note || '', edNorm(x.entries), x.bw ?? null]), now = JSON.stringify([E.date, E.note, edNorm(entries), E.bw ?? x.bw ?? null]);
    if (was !== now) { x.date = E.date; x.note = E.note; x.entries = entries;
      (x.media || []).forEach(m => { if (m.ex && !entries.some(e => e.name === m.ex)) { if (!m.text) m.text = m.ex; delete m.ex; } });   // myndbönd lyftu sem var fjarlægð haldast í æfingunni
      if ('bw' in E) x.bw = E.bw; x.edited = new Date().toISOString(); delete x.auto; maxFromSession(x); toast('Breytingar vistaðar'); }
    ui.editSes = null; ui.openEx = null; ui.perSet = false;
  }
  if (act === 'del') { if (!confirm('Eyða þessari æfingu úr dagbókinni?\n\nEkki er hægt að taka það til baka. Þjálfarinn fær að vita að æfingunni var eytt.')) return; if (ui.editSes?.id === t.dataset.id) ui.editSes = null; S.sessions.find(s => s.id === t.dataset.id)?.media?.forEach(m => mediaDel(m.id));
    S.sessions = S.sessions.filter(s => s.id !== t.dataset.id); }
  if (act === 'rpe') { const n = +t.dataset.n, ax = t.closest('[data-auxbox]'), tg = ax ? ui.aux : S.draft; if (!tg) return;
    tg.rpe = tg.rpe === n ? null : n; t.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.n === tg.rpe)));
    if (ax) auxStore(); else { tg.at = Date.now(); persist(); } return; }
  if (act === 'grtoggle') { ui.grOpen = ui.grOpen === t.dataset.id ? null : t.dataset.id; return render(); }
  if (act === 'auxopen') { ui.auxOpen = t.dataset.id || null; render(); return window.scrollTo(0, 0); }
  if (act === 'auxsave') { const p = auxOf().find(x => x.id === t.dataset.id); return p ? auxSave(p) : null; }
  if (act === 'delauxmedia') { const A = ui.aux, id = t.dataset.id, ix = A ? A.media.findIndex(m => m.id === id) : -1, m = A?.media[ix];
    if (m) { A.media = A.media.filter(q => q !== m); auxStore();
      toastUndo('Skrá eytt', () => { if (ui.aux !== A || A.media.includes(m)) return false; A.media.splice(Math.min(ix, A.media.length), 0, m); auxStore(); }, () => mediaDel(id), 'delauxmedia'); }
    return render(); }
  if (act === 'delmedia') { const id = t.dataset.id, ix = d.media.findIndex(m => m.id === id), m = d.media[ix]; if (!m) return;
    d.media = d.media.filter(q => q !== m);
    toastUndo('Skrá eytt', () => { if (S.draft !== d || d.media?.includes(m)) return false; (d.media ||= []).splice(Math.min(ix, d.media.length), 0, m); persist(); }, () => mediaDel(id), 'delmedia'); }
  if (act === 'export') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ profile: S.profile, sessions: S.sessions }, null, 2)], { type: 'application/json' }));
    a.download = 'lyftingadagbok.json'; a.click(); return;
  }
  if (act === 'impplan' || act === 'impses') {
    const id = t.dataset.id, src = LOCAL.athletes.find(x => x.id === document.querySelector(`[data-imp="${id}"]`).value), who = ST.athletes.find(x => x.id === id);
    if (!src) return toast('Veldu prógram fyrst');
    try {
      if (act === 'impplan') {
        if (!src.plan.weeks.length) return toast('Ekkert prógram hjá þessum');
        if (!confirm(`Setja prógram „${src.profile.name}“ á ${who.profile.name}? Prógrammið sem fyrir er verður yfirskrifað.`)) return;
        await sky.setPlan(id, src.plan, Object.keys(src.profile.maxes).length ? src.profile.maxes : null);
      } else {
        if (!src.sessions.length) return toast('Engar eldri æfingar hjá þessum');
        if (!confirm(`Flytja ${src.sessions.length} eldri æfingar „${src.profile.name}“ inn hjá ${who.profile.name}? Þær fara í gagnagrunninn á netinu.`)) return;
        await sky.importSessions(id, src.sessions);
      }
    } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    if (id !== ST.me) sessionStorage.setItem('gfk-opna', id);
    return location.reload();
  }
  if (act === 'bjjtick') {          // klárað / búinn að horfa / viðmið náð: uppfært á staðnum svo æfingin haldist opin
    const own = cur().bjjOwn, B = glOldB(t) || (own && (own.only || ui.bjj !== 'hopur') ? own : S.bjj), set = ticks(B), code = t.dataset.code, on = !set.has(code);
    if (B === S.bjj && hopSkoda()) return;
    on ? set.add(code) : set.delete(code);
    saveTicks(B, set); bjjSet = set;
    bjjPaint(B, set, code, on);
    return;
  }
  if (act === 'tick') {             // haka við bita eða viðmið án þess að teikna allt upp á nýtt (þrepin haldast opin)
    const B = cur().bjjOwn, set = ticks(B), code = t.dataset.code, on = !set.has(code);
    on ? set.add(code) : set.delete(code);
    saveTicks(B, set);
    t.setAttribute('aria-pressed', on);
    { const p = bjjProg(B, set); $('#bjjn').textContent = `${p.n}/${p.of} ${p.unit}`; $('#bjjbar').style.width = pct(p.n, p.of) + '%'; $('#bjjp').textContent = pct(p.n, p.of) + ' % búið'; }
    const d = t.closest('details'), bits = [...d.querySelectorAll('[data-act=tick]')].slice(0, -1);
    d.querySelector('[data-count]').textContent = `${bits.filter(x => x.getAttribute('aria-pressed') === 'true').length}/${bits.length}`;
    return;
  }
  if (act === 'bjjtab') { ui.bjj = t.dataset.v; ui.bjjDay = null; if (ui.glSyn === 'gomul') ui.glSyn = null; render(); glSave(); return; }
  if (act === 'glday') { ui.bjjDay = t.dataset.v || null; render(); glSave(); return; }
  if (act === 'gltp') {
    ui.glTp = t.dataset.v;
    document.querySelectorAll('[data-act=gltp]').forEach(e => e.setAttribute('aria-pressed', e.dataset.v === ui.glTp));
    document.querySelectorAll('[data-tp]').forEach(e => { e.hidden = e.dataset.tp !== ui.glTp; });
    glSave(); return;
  }
  if (act === 'glold') { ui.glOld = t.dataset.v; render(); glSave(); return; }
  if (act === 'glsyn') { ui.glSyn = t.dataset.v; if (t.dataset.k) ui.kortId = t.dataset.k; ui.glValid = true; render(); if (ui.glSyn === 'kort') window.scrollTo(0, 0); glSave(); return; }
  if (act === 'glall') { ui.glAll = true; return render(); }
  if (act === 'tgtick' || act === 'tgall') { const p = auxOf().find(x => x.id === t.dataset.id); if (!p) return; const d = auxDraft(p), all = act === 'tgall', L = all ? p.items : [p.items[+t.dataset.i]], on = all ? !p.items.every(it => tgOk(d, it)) : !tgOk(d, L[0]);
    L.forEach(it => { (d.v[it.name] ||= {}).ok = on; }); auxStore(); if (all) return render(); t.setAttribute('aria-pressed', on); return; }
  if (act === 'teygj') { ui.teygj = t.dataset.id; return render(); }
  if (act === 'prog') { progPopClose(); if (ui.prog === 'glima' && t.dataset.v !== 'glima') glSave({ on: 0 }); ui.prog = t.dataset.v; window.scrollTo(0, 0); render(); glSave(); if (!popOn()) { const h = $('.progcur'); if (h && h.getBoundingClientRect().top > window.innerHeight * .4) h.scrollIntoView({ block: 'start' }); }   // tölvuútlit: beint að prógramminu ef tilkynningar ýta því niður
    return; }
  if (act === 'setownbjj' || act === 'delownbjj') {
    const id = t.dataset.id, who = ST.athletes.find(x => x.id === id), src = act === 'setownbjj' ? LOCAL.bjjExtra.find(x => x.id === document.querySelector(`[data-impbjj="${id}"]`).value) : null;
    if (act === 'setownbjj' && !src) return toast('Veldu prógram fyrst');
    if (!confirm(src ? `Setja „${src.title}“ á ${who.profile.name}?` : `Fjarlægja sérprógrammið í glímu hjá ${who.profile.name}?`)) return;
    try { await sky.setOwnBjj(id, src); } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    if (id !== ST.me) sessionStorage.setItem('gfk-opna', id);
    return location.reload();
  }
  if (act === 'impbjj') {
    if (!confirm('Setja glímuprógrammið af tölvunni í skýið? Allir innskráðir iðkendur sjá það.')) return;
    try { await sky.setBjj({ ...LOCAL.bjj, ...(S.bjj.gomul ? { gomul: S.bjj.gomul } : {}) }); } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    return location.reload();
  }
  if (act === 'addath') {
    const name = $('#newname').value.trim(), email = $('#newmail').value.trim();
    if (!name) return toast('Skrifaðu nafn');
    if (email && !/^\S+@\S+\.\S+$/.test(email)) return toast('Netfangið er ekki gilt. Slepptu því ef iðkandinn á ekki að fá aðgang strax.');
    try { email ? await sky.addAthlete(name, email, $('#newgroup').value) : sessionStorage.setItem('gfk-opna', await sky.addProfile(name, $('#newgroup').value)); } catch (e) { return toast(/duplicate|unique/i.test(e.message) ? 'Þetta netfang er þegar á lista' : 'Tókst ekki að bæta við'); }
    return location.reload();
  }
  if (act === 'actas' || act === 'actstop') {
    const id = act === 'actas' ? t.dataset.id : SELF, was = ST.me;
    try { await sky.setTarget(ST, id); } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    ST.me = id; ST.mode = act === 'actas' ? 'athlete' : 'coach'; tab = act === 'actas' ? 'idag' : 'hopur';
    ui = { exercise: null, pickDay: null, athlete: act === 'actas' ? null : was, feed: 'nytt' };
    history.replaceState(null, '', '#' + tab); window.scrollTo(0, 0); return render();
  }
  if (act === 'revoke') {
    const a = ST.athletes.find(x => x.id === t.dataset.id);
    if (!confirm(`Taka aðgang af ${a.profile.name}? Innskráningin og netfangið eru fjarlægð. Prófíllinn, prógrömmin og æfingarnar haldast.`)) return;
    try { await sky.revokeAccess(a.id); } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    sessionStorage.setItem('gfk-opna', a.id); return location.reload();
  }
  if (act === 'delath') {
    const a = ST.athletes.find(x => x.id === t.dataset.id);
    if (!confirm(`Eyða prófíl ${a.profile.name} fyrir fullt og allt? ${a.sessions.length === 1 ? '1 æfing' : a.sessions.length + ' æfingar'}, myndir og endurgjöf hverfa. Ekki er hægt að afturkalla þetta.`)) return;
    try { await sky.deleteAthlete(a.id, ST); } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    return location.reload();
  }
  if (act === 'giveaccess') {
    const email = $('#accmail').value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) return toast('Skrifaðu gilt netfang');
    try { await sky.giveAccess(t.dataset.id, email); } catch (e) { return toast(/duplicate|unique/i.test(e.message) ? 'Þetta netfang er þegar á lista' : 'Tókst ekki: ' + (e.message || e)); }
    sessionStorage.setItem('gfk-opna', t.dataset.id); return location.reload();
  }
  if (act === 'resetlogin') {
    const a = ST.athletes.find(x => x.id === t.dataset.id);
    if (a.linked && !confirm(`Fjarlægja innskráningu ${a.profile.name} og búa til nýjan kóða? Gögnin haldast, en lykilorðið hættir að virka.`)) return;
    try { await sky.resetLogin(a.id); } catch (e) { return toast('Tókst ekki: ' + (e.message || e)); }
    sessionStorage.setItem('gfk-opna', a.id); return location.reload();
  }
  if (act === 'signout') { if (!confirm('Skrá út úr appinu?')) return; await sky.signOut(); return location.reload(); }
  if (act === 'reset') { if (!confirm('Eyða öllu sem þú hefur skráð og byrja aftur með sýnigögn?')) return; mediaClear(); ST = await reset(); ui = { exercise: null, pickDay: null, athlete: null, feed: 'nytt' }; }
  persist(); render();
});
document.addEventListener('input', ev => {
  const t = ev.target; if (ST.gate) return;
  if ('cond' in t.dataset || t.id === 'condnote') { condPend(); return; }
  if (t.dataset.ax) { const d = ui.aux, f = t.dataset.ax, p = d && auxOf().find(x => auxKey(x) === d.k); if (!p) return;
    if (f === 'date' || f === 'note') d[f] = t.value; else { const it = p.items[+t.dataset.i]; (d.v[it.name] ||= {})[f] = num(t.value); const b = document.querySelector(`[data-act="tgtick"][data-i="${t.dataset.i}"]`); if (b) { d.v[it.name].ok = true; b.setAttribute('aria-pressed', 'true'); } }
    return auxStore(); }
  if (t.dataset.ed) {                      // reitur í „Breyta æfingu“ í dagbók; vistast ekki fyrr en ýtt er á „Vista breytingar“
    const E = ui.editSes, f = t.dataset.ed, e = E.entries?.[+t.dataset.i];
    if (f === 'date' || f === 'note' || f === 'reason') E[f] = t.value;
    else if (f === 'bw') E.bw = num(t.value);
    else if (f === 'res') E.res[t.dataset.rk] = 'tm' in t.dataset ? t.value.trim() : num(t.value);
    else if (f === 'name' || f === 'txt') e[f] = t.value;
    else if (f === 'n') { const n = Math.round(num(t.value) || 0); if (n >= 1 && n <= 30) e.sets = Array.from({ length: n }, () => ({ ...e.sets[0] })); }
    else if (t.dataset.k != null) e.sets[+t.dataset.k][f] = num(t.value);
    else e.sets.forEach(x => { x[f] = num(t.value); });
    return;
  }
  if (t.dataset.ntw) { const x = S.sessions.find(q => q.id === t.dataset.sid); if (!x || acting()) return;   // vött slegin inn í tilkynningu með æfingu
    const v = num(t.value); x.res ||= {}; if (v == null || isNaN(v)) delete x.res[t.dataset.ntw]; else x.res[t.dataset.ntw] = v; ui.ntmW = t.dataset.nt; x.seen = false; x.edited = new Date().toISOString(); persist(); return; }
  if (t.dataset.lt) { if (ui.ltEdit) ui.ltEdit[+t.dataset.lt] = t.value; return; }
  if (t.dataset.ld) { if (ui.ld) ui.ld.d[+t.dataset.ld] = t.value; return; }
  if (t.dataset.ldlok) { if (ui.ld) ui.ld.lok[+t.dataset.ldlok] = t.value; return; }
  if (t.dataset.lp) { if (ui.lp) ui.lp.d[+t.dataset.lp] = t.value; return; }
  if ('ltfra' in t.dataset) { ui.ltFra = t.value; return; }   // klukkan á lyftingadegi
  if (t.dataset.pf) {                      // reitur í „Breyta prógrammi“
    const [wi, di, ii] = t.closest('[data-pe]').dataset.pe.split(',').map(Number), it = ui.planEdit.weeks[wi].days[di].items[ii], f = t.dataset.pf;
    if (f === 'name') it.name = t.value;
    else if (f === 'sets') { const n = parseInt(t.value, 10); if (n > 0 && n <= 20) { it.sets = n; it._sr = true; } }
    else if (f === 'reps') { it._reps = t.value; it._sr = true; }
    else it._w = t.value;
    return;
  }
  if (t.dataset.f) { const W = vDrog(); W.edited = true; W.entries[+t.dataset.e].sets[+t.dataset.s][t.dataset.f] = num(t.value); persist(); const el = $('#sum-' + t.dataset.e); if (el) el.innerHTML = setsHtml(W.entries[+t.dataset.e]);
    const e = W.entries[+t.dataset.e], ch = !!e.target && changed(e); $('#chg-' + t.dataset.e)?.toggleAttribute('hidden', !ch); $('#rst-' + t.dataset.e)?.toggleAttribute('hidden', !ch); chgMark(+t.dataset.e); }
  else if (t.dataset.q) {             // ein lína á æfingu: breytingin gildir um öll settin
    const e = vDrog().entries[+t.dataset.e], q = t.dataset.q, v = num(t.value);
    if (q === 'n') { const n = Math.round(v || 0); if (n >= 1 && n <= 30) { const l = e.sets[0] || { kg: null, reps: null, done: false }; e.sets = Array.from({ length: n }, (_, k) => e.sets[k] || { kg: l.kg, reps: l.reps, ...(l.sek != null ? { sek: l.sek } : {}), done: l.done }); } }
    else e.sets.forEach(x => x[q] = v);
    persist(); const el = $('#sum-' + t.dataset.e); if (el) el.innerHTML = setsHtml(e);
    const ch = !!e.target && changed(e); $('#chg-' + t.dataset.e)?.toggleAttribute('hidden', !ch); $('#rst-' + t.dataset.e)?.toggleAttribute('hidden', !ch); chgMark(+t.dataset.e);
  }
  else if ('exnote' in t.dataset) { const e = vDrog()?.entries[+t.dataset.exnote]; if (e) { e.note = t.value; persist(); } }
  else if ('note' in t.dataset) { S.draft.note = t.value; persist(); }
  else if ('bw' in t.dataset) { S.draft.bw = num(t.value); S.draft.edited = true; persist(); }   // líkamsþyngd dagsins, fylgir æfingunni
  else if (t.dataset.mtext) { const m = ((t.dataset.sid ? S.sessions.find(x => x.id === t.dataset.sid) : S.draft)?.media || []).find(x => x.id === t.dataset.mtext) || ui.condMedia?.list.find(x => x.id === t.dataset.mtext); if (m) { m.text = t.value; persist(); } }
  else if (t.dataset.ntsv) { (ui.ntSvV ||= {})[t.dataset.ntsv] = t.value; }
  else if (t.dataset.max) { const v = num(t.value); if (v) { S.profile.maxes[t.dataset.max] = v; freshDraft(); persist(); } }
});
// Varnir á upphleðslu (26.12.2026). Skráin er dæmd af fyrstu bætunum, ekki af nafni eða tegund sem tækið gefur upp:
// skrá sem heitir mynd.jpg getur verið SVG eða HTML með kóða. Aðeins myndir og myndbönd sem appið þekkir fara áfram.
async function skraTegund(f) {
  const b = new Uint8Array(await f.slice(0, 16).arrayBuffer()), s = (i, n) => String.fromCharCode(...b.slice(i, i + n));
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return { kind: 'image', type: 'image/jpeg' };
  if (b[0] === 0x89 && s(1, 3) === 'PNG') return { kind: 'image', type: 'image/png' };
  if (s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') return { kind: 'image', type: 'image/webp' };
  if (b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3) return { kind: 'video', type: 'video/webm' };
  if (s(4, 4) === 'ftyp') { const m = s(8, 4).toLowerCase();
    if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1|avif|avis)$/.test(m)) return { kind: 'image', type: m.startsWith('avi') ? 'image/avif' : 'image/heic' };
    return { kind: 'video', type: m.startsWith('qt') ? 'video/quicktime' : 'video/mp4' }; }
  return null;
}
// Mynd er teiknuð upp á nýtt og vistuð sem ný JPEG-skrá: þá fylgir hvorki staðsetning né annað sem tækið skrifaði í skrána,
// og skrá sem er ekki raunveruleg mynd kemst ekki í gegn. Myndbönd fara óbreytt (vafrinn getur ekki endurskrifað þau).
async function nyMynd(f, max = 3200) {
  const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9)); if (!blob) throw new Error('tóm mynd');
  return new File([blob], (f.name || 'mynd').replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' });
}
// Skilar skránni sem má vista (og hvað hún er), eða null með skýringu til notandans. `adeins` = 'video' eða 'image' þegar reiturinn tekur aðeins annað.
async function orugg(f, adeins) {
  let t = null; try { t = await skraTegund(f); } catch (e) {}
  if (!t) { toast('Þessi skrá er hvorki mynd né myndband sem appið tekur við'); return null; }
  if (adeins && t.kind !== adeins) { toast(adeins === 'video' ? 'Veldu myndband' : 'Veldu mynd'); return null; }
  if (t.kind === 'video') return { kind: 'video', file: f.type.startsWith('video') ? f : new File([f], f.name, { type: t.type }) };
  try { return { kind: 'image', file: await nyMynd(f) }; } catch (e) { toast('Gat ekki lesið myndina. Prófaðu JPG eða PNG.'); return null; }
}
const midId = e => `m-${Date.now()}-${[...crypto.getRandomValues(new Uint8Array(6))].map(x => x.toString(16).padStart(2, '0')).join('')}-${e}`;   // auðkennið er líka skráarnafnið í geymslunni: handahófshluti svo ekki sé hægt að giska á það
async function shrink(file, max = 1568) {   // smækkar mynd og skilar base64 JPEG
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}
// Sex rammar úr myndbandi, jafnt dreifðir (skjár hjólsins flettir milli yfirlitsskjáa), sem base64 JPEG. Tómur listi ef vafrinn getur ekki spilað skrána.
async function videoFrames(file, max = 1600) {
  const url = URL.createObjectURL(file), v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto';
  v.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0';   // iOS afkóðar ekki myndband sem er ekki á síðunni
  document.body.appendChild(v);
  const wait = (ev, ms = 12000) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('timeout')), ms); v.addEventListener(ev, () => { clearTimeout(t); res(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); rej(new Error('video')); }, { once: true }); });
  const out = [];
  try {
    v.src = url; const ready = wait('loadeddata');
    v.play().then(() => v.pause()).catch(() => {});   // iOS hleður ekki fyrsta rammanum nema spilun sé sett af stað
    if (v.readyState < 2) await ready; else ready.catch(() => {});
    v.pause();
    const dur = isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
    for (const f of dur ? [0.08, 0.25, 0.42, 0.58, 0.75, 0.92] : [0]) {
      if (dur) { const sk = wait('seeked'); v.currentTime = Math.min(dur - 0.05, dur * f); await sk; }
      const k = Math.min(1, max / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas');
      c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
      if (!c.width || !c.height) break;
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      out.push(c.toDataURL('image/jpeg', 0.8).split(',')[1]);
    }
  } catch (e) {}
  URL.revokeObjectURL(url); v.removeAttribute('src'); v.load(); v.remove();
  return out;
}
// Les tölurnar af skjá hjólsins (mynd eða myndband) og fyllir í tóma reiti. Allt sem las geymist með æfingunni í skjar.
// Ef iðkandinn ýtir á „Ljúka æfingu“ áður en lestri lýkur fara tölurnar inn í skráðu æfinguna þegar þær koma.
async function condRead(cm, items) {
  const say = t => { const el = $('#condscan'); if (el && ui.condMedia === cm) el.textContent = t; };
  cm.reading = (cm.reading || 0) + 1;
  for (const { m, file } of items) {
    say('Les tölurnar af skjánum, það tekur um 10–20 sekúndur…');
    try {
      const frames = m.kind === 'video' ? await videoFrames(file) : [await shrink(file)];
      if (!frames.length) { say('Gat ekki lesið af myndbandinu í þessum vafra. Sláðu tölurnar inn. Myndbandið geymist samt með æfingunni.'); continue; }
      const r = await sky.readPhoto(frames[0], 'image/jpeg', [], 'hjol', frames);
      if (!cm.list.includes(m)) continue;   // skráin var fjarlægð á meðan
      const rec = { media: m.id, at: new Date().toISOString(), time: r.time ?? null, kal: r.kal ?? null, watts: r.watts ?? null, maxw: r.maxw ?? null, hr: r.hr ?? null, other: r.other || [], note: r.note || '' };
      (cm.read ||= []).push(rec);
      const got = [];
      if (cm.session) {            // æfingin er þegar skráð: tölurnar fara beint í hana
        const ses = S.sessions.find(x => x.id === cm.session.id) || cm.session; ses.res ||= {}; (ses.skjar ||= []).push(rec);
        condFill(sesF(ses), ses.skjar, ses.res, got);
        persist(); if (tab === 'dagbok') render();
        toast(got.length ? `Las af skjánum: ${got.join(', ')}` : 'Fann engar tölur á skjánum');
        continue;
      }
      if (ui.condMedia !== cm) continue;   // æfingunni var lokað án þess að skrá
      { const dg = condFind(cm.id)?.day, F = condF(dg), els = Object.fromEntries(F.map(f => [f[0], [...document.querySelectorAll('[data-cond]')].find(el => el.dataset.cond === f[0])]));
        const nu = Object.fromEntries(F.filter(f => els[f[0]]?.value.trim()).map(f => [f[0], cfTm(f) ? els[f[0]].value.trim() : num(els[f[0]].value)])), fyrir = { ...nu };
        condFill(F, cm.read.filter(x => cm.list.some(q => q.id === x.media)), nu, got);
        for (const f of F) { const el = els[f[0]], v = nu[f[0]]; if (el && v != null && v !== fyrir[f[0]]) el.value = cfTm(f) ? String(v) : String(v).replace('.', ','); } }
      const extra = (r.other || []).length;
      say((got.length ? `Las af skjánum: ${got.join(', ')}. Farðu yfir tölurnar.` : 'Fann engar tölur fyrir tómu reitina.') + (extra ? ` ${extra} ${extra === 1 ? 'önnur tala' : 'aðrar tölur'} af skjánum ${extra === 1 ? 'geymist' : 'geymast'} með æfingunni.` : '') + (r.note ? ' ' + r.note : ''));
    } catch (e) { cm.session ? toast('Tókst ekki að lesa tölurnar af skjánum') : say((e.message || 'Tókst ekki að lesa af skjánum') + '. Sláðu tölurnar inn.'); }
  }
  cm.reading--;
  if (ui.condMedia === cm) condPend();   // lesnu tölurnar geymast með æfingunni sem bíður
}
async function scanPhoto(file) {
  const d = currentDraft();
  ui.scanning = true; ui.scanNote = ''; render();
  try {
    const names = [...new Set([...allDays().flatMap(x => x.items.map(it => it.name)), ...d.entries.map(e => e.name)])];
    const r = await sky.readPhoto(await shrink(file), 'image/jpeg', names);
    const found = (r.exercises || []).filter(x => x.name && x.sets?.length);
    for (const x of found) {
      const sets = x.sets.map(scanSet), txt = x.txt ? String(x.txt).trim().slice(0, 300) : '';
      const e = d.entries.find(e => e.name.toLowerCase() === x.name.trim().toLowerCase());
      if (timedIt(e?.target)) sets.forEach(z => { if (z.reps != null) { z.sek = z.reps; z.reps = null; } });   // talan á töflunni er sekúndur þegar lyftan er á tíma
      if (e) { e.sets = sets; if (txt && !e.note) e.note = txt; } else d.entries.push({ name: x.name.trim(), target: null, sets, ...(txt ? { note: txt } : {}) });
    }
    if (found.length) {   // myndin fylgir æfingunni svo þjálfari sjái frumritið
      const id = midId('s'), o = await orugg(file, 'image'); d.media ||= [];
      if (o) try { await mediaPut(id, o.file); d.media.push({ id, kind: 'image', name: o.file.name }); } catch (e) {}
    }
    ui.scanNote = r.note || ''; persist();
    toast(found.length ? `Las ${found.length} ${found.length === 1 ? 'æfingu' : 'æfingar'} · farðu yfir tölurnar` : 'Fann enga æfingu á myndinni');
  } catch (e) { toast(e.message || 'Tókst ekki að lesa myndina'); }
  ui.scanning = false; render();
}
document.addEventListener('change', async ev => {
  const t = ev.target; if (ST.gate) return;
  if ('fbwho' in t.dataset) { ui.fbWho = t.value || null; ui.fbN = 0; return render(); }   // endurgjafarlisti þjálfara: sía á iðkanda
  if ('ntone' in t.dataset) { ui.ntTitle = $('#nttitle')?.value || ''; ui.ntText = $('#nttext')?.value || ''; ui.ntOne = t.value || null; ui.ntSes = null; ui.ntLyf = null; ui.ntGr = null; ui.ntSv = null; return render(); }   // tilkynning á einn iðkanda
  if ('ntses' in t.dataset) { ntGrSave(); ui.ntTitle = $('#nttitle')?.value || ''; ui.ntText = $('#nttext')?.value || ''; ui.ntSes = t.value || null; ui.ntLyf = null; return render(); }   // tilkynningin tengd skráðri æfingu hans
  if ('ntmedia' in t.dataset) {        // mynd sem svar við tilkynningu: fer í æfinguna eins og mynd sem er hlaðið inn í æfingunni sjálfri
    const x = S.sessions.find(q => q.id === t.dataset.ntmedia), n = (NT?.list || []).find(q => q.id === t.dataset.nt); if (!x || !n || !t.files.length || acting()) return;
    const added = []; let k = 0;
    for (const f0 of t.files) {
      const max0 = maxMb(f0); if (f0.size > max0 * 1024 * 1024) { toast(`Skráin er of stór (hámark ${max0} MB)`); continue; }
      const o = await orugg(f0); if (!o) continue; const f = o.file, id = midId('n' + k++);
      try { await mediaPut(id, f); const m = { id, kind: o.kind, name: f.name, nt: n.id, ...big(f) }; (x.media ||= []).push(m); added.push({ m, file: f }); }
      catch (e) { toast('Tókst ekki að vista skrána. Reyndu aftur.'); }
    }
    t.value = ''; if (!added.length) return;
    delete x.ntm; x.seen = false; x.edited = new Date().toISOString(); if (!ntSvVantar(n, cur().id).length) ntDone(n); persist(); toast('Mynd komin 💪'); window.scrollTo(0, 0);
    if (ST.cloud && x.cond) condRead({ id: x.condId, list: x.media, session: x }, added);   // tölur af skjánum fylla í tóma reiti æfingarinnar
    return render();
  }
  if (t.dataset.imp) return sessionStorage.setItem('gfk-val-' + t.dataset.imp, t.value);
  if ('me' in t.dataset) { ST.me = t.value; ui = { exercise: null, pickDay: null, athlete: null, feed: 'nytt' }; persist(); return render(); }
  if ('exsel' in t.dataset) { ui.exercise = t.value; return render(); }
  if ('date' in t.dataset) { if (t.value && t.value <= iso(new Date())) { S.draft.date = t.value; S.draft.dateSet = true; persist(); } else t.value = S.draft.date; return; }
  if ('scanall' in t.dataset) { if (t.files.length) scanGroup(t.files[0]); return; }
  if ('bdate' in t.dataset) { if (t.value && t.value <= iso(new Date())) ui.batch.date = t.value; else t.value = ui.batch.date; return; }
  if ('brow' in t.dataset) { ui.batch.rows[+t.dataset.brow].aid = t.value; return render(); }
  if ('scan' in t.dataset) { if (t.files.length) scanPhoto(t.files[0]); return; }
  if ('condmedia' in t.dataset) {
    if (!t.files.length) return;
    const L = condMedia(t.dataset.condmedia);
    let n = 0;
    const added = [];
    for (const f0 of t.files) {
      const max0 = maxMb(f0); if (f0.size > max0 * 1024 * 1024) { toast(`Skráin er of stór (hámark ${max0} MB)`); continue; }
      const o = await orugg(f0); if (!o) continue; const f = o.file;
      const id = midId('c' + n++);
      try { await mediaPut(id, f); const m = { id, kind: o.kind, name: f.name, ...big(f) }; L.push(m); added.push({ m, file: f }); }
      catch (e) { toast('Tókst ekki að vista skrána'); }
    }
    t.value = '';
    const box = $('#condmedia'); if (box) { box.innerHTML = mediaGrid(L, true, null, 'delcondmedia'); hydrateMedia(); }
    condPend();
    if (ST.cloud && added.length) condRead(ui.condMedia, added);
    return;
  }
  if ('uppvid' in t.dataset) {         // myndband á lyftu í æfingu sem er þegar skráð
    const x = S.sessions.find(q => q.id === t.dataset.uppvid), name = t.dataset.ex; if (!x || !t.files.length) return;
    let k = 0;
    for (const f0 of t.files) {
      const o = await orugg(f0, 'video'); if (!o) continue; const f = o.file;
      const max = maxMb(f); if (f.size > max * 1024 * 1024) { toast(`Myndbandið er of stórt (hámark ${max} MB). Klipptu það styttra og reyndu aftur.`); continue; }
      const id = midId('u' + k++);
      try { await mediaPut(id, f); (x.media ||= []).push({ id, kind: 'video', name: f.name, ex: name, ...big(f) }); if (x.upp?.[name]) delete x.upp[name].g; }
      catch (e) { toast('Tókst ekki að vista myndbandið. Reyndu aftur.'); }
    }
    t.value = ''; if (k && document.getElementById('maxgate') && !maxGate()) { toast('Myndband komið 💪'); window.scrollTo(0, 0); }
    if (ui.uppAsk && !uppMissing(x).length) { ui.uppAsk = null; toast('Myndband komið 💪'); window.scrollTo(0, 0); }
    if (k && ntlCheck(x)) { toast('Myndband komið 💪'); window.scrollTo(0, 0); }   // síðasta svarið við tilkynningu sem bað um myndbönd
    persist(); return render();
  }
  if (!('media' in t.dataset) || !t.files.length) return;
  const axp = 'aux' in t.dataset ? auxOf().find(x => x.id === t.dataset.aux) : null; if ('aux' in t.dataset && !axp) return;
  const d = axp ? auxDraft(axp) : S.draft; d.media ||= [];
  const exName = axp ? axp.items[+t.dataset.axi]?.name : t.dataset.ex != null ? d.entries[+t.dataset.ex]?.name : null;
  let i = 0;
  const adeins = t.accept === 'video/*' ? 'video' : null;
  for (const f0 of t.files) {
    const max0 = maxMb(f0); if (f0.size > max0 * 1024 * 1024) { toast(`Skráin er of stór (hámark ${max0} MB)`); continue; }
    const o = await orugg(f0, adeins); if (!o) continue; const f = o.file;
    const id = midId(i++);
    try { await mediaPut(id, f); d.media.push({ id, kind: o.kind, name: f.name, ...(exName ? { ex: exName } : {}), ...big(f) }); }
    catch (e) { toast('Tókst ekki að vista skrána'); }
  }
  if (axp) auxStore();
  persist(); render();
});
// Draga æfingu upp eða niður í æfingu dagsins: haldið í stafinn vinstra megin við nafnið.
let drag = null;
document.addEventListener('pointerdown', ev => {
  const g = ev.target.closest?.('[data-grip]'); if (!g || !vDrog() || drag) return;
  const el = g.closest('.ex'), box = el.parentElement, items = [...box.children].filter(x => x.matches('.ex[data-exi]')), from = items.indexOf(el);
  if (items.length < 2) return;
  const top0 = el.getBoundingClientRect().top; box.classList.add('exdrag');   // opnar æfingar og plúsar fela sig á meðan
  ev.preventDefault(); try { g.setPointerCapture(ev.pointerId); } catch (e) {}
  const R = items.map(x => x.getBoundingClientRect());
  drag = { el, box, items, from, to: from, id: ev.pointerId, y0: ev.clientY + scrollY + (R[from].top - top0), tops: R.map(r => r.top + scrollY), hs: R.map(r => r.height) };
  el.classList.add('exmove'); el.style.transform = `translateY(${top0 - R[from].top}px)`;
});
document.addEventListener('pointermove', ev => {
  const D = drag; if (!D || ev.pointerId !== D.id) return;
  const dy = ev.clientY + scrollY - D.y0, c = D.tops[D.from] + dy + D.hs[D.from] / 2; let to = D.from;
  D.items.forEach((x, i) => { const mid = D.tops[i] + D.hs[i] / 2; if (i < D.from && c < mid) to = Math.min(to, i); if (i > D.from && c > mid) to = Math.max(to, i); });
  D.to = to; D.el.style.transform = `translateY(${dy}px)`;
  D.items.forEach((x, i) => { if (i !== D.from) x.style.transform = i >= to && i < D.from ? `translateY(${D.hs[D.from]}px)` : i <= to && i > D.from ? `translateY(${-D.hs[D.from]}px)` : ''; });
  if (ev.clientY < 90) scrollBy(0, -14); else if (ev.clientY > innerHeight - 130) scrollBy(0, 14);
});
const dragEnd = ev => {
  const D = drag; if (!D || ev.pointerId !== D.id) return; drag = null; fT = performance.now();
  const E = vDrog()?.entries || [], open = E[ui.openEx];
  if (D.to !== D.from && ev.type === 'pointerup' && E.length === D.items.length) { const [m] = E.splice(D.from, 1); E.splice(D.to, 0, m);
    const a = E[D.to - 1], b = E[D.to + 1]; if (a?.ss && a.ss === b?.ss) m.ss = a.ss; else delete m.ss;   // sleppt inni í supersetti: æfingin verður hluti af því
    ssTidy(E); vDrog().edited = true; persist(); }
  ui.openEx = open ? E.indexOf(open) : null; render();
};
document.addEventListener('pointerup', dragEnd); document.addEventListener('pointercancel', dragEnd);
document.addEventListener('focusin', ev => { if (ev.target.matches('.field input')) ev.target.select(); });
document.addEventListener('toggle', ev => { const k = ev.target.dataset?.lm; if (!k || !ui.logMon || ui.logMon[k] === ev.target.open) return; ui.logMon[k] = ev.target.open; if (ev.target.open) { ui.fbOpen = null; render(); } }, true);
document.addEventListener('toggle', ev => { const k = ev.target.dataset?.gr; if (!k || !ui.grFold || ui.grFold[k] === ev.target.open) return; ui.grFold[k] = ev.target.open; if (ev.target.open) render(); }, true);
document.addEventListener('toggle', ev => { const k = ev.target.dataset?.rec; if (!k || !ui.recFold || !!ui.recFold[k] === ev.target.open) return; ui.recFold[k] = ev.target.open; if (ev.target.open) render(); }, true);
document.addEventListener('toggle', ev => { const w = ev.target.dataset?.pw; if (w != null && ev.target.open) ui.planWeek = +w; }, true);
window.addEventListener('hashchange', () => { if (ST.gate) return; tab = location.hash.slice(1) || 'idag'; render(); });

ST.gate ? gate() : render();

document.addEventListener('visibilitychange', () => { if (!document.hidden && ST.cloud && NT) loadNT(); if (!document.hidden && ST.cloud && LD) loadLD(); if (!document.hidden && ST.cloud && LP) loadLP(); });
document.addEventListener('click', ev => { const t = ev.target.closest?.('[data-act]'); if (t) track('smellur', t.dataset.act, t.dataset.v || t.dataset.k ? { v: String(t.dataset.v || t.dataset.k).slice(0, 30) } : null); }, true);
window.addEventListener('error', ev => track('villa', ev.message || 'villa'));
window.addEventListener('unhandledrejection', ev => track('villa', String(ev.reason?.message || ev.reason || 'villa')));
document.addEventListener('visibilitychange', () => { if (document.hidden) { [...GVW.keys()].forEach(gvSend); flushEv(); } }); window.addEventListener('pagehide', () => { [...GVW.keys()].forEach(gvSend); flushEv(); }); setInterval(flushEv, 20000);
track('opna', ((navigator.standalone || matchMedia('(display-mode: standalone)').matches) ? 'app' : 'vafri') + ' · ' + ((navigator.userAgent.match(/iPhone|iPad|Android|Macintosh|Windows/) || ['annað'])[0]), { w: innerWidth });
let uppHid = 0;   // app sem hefur legið í bakgrunni í hálftíma telst opnað aftur
document.addEventListener('visibilitychange', () => { if (document.hidden) { uppHid = Date.now(); return; } if (uppHid && Date.now() - uppHid > 18e5 && !ui.uppAsk) { ui.uppChk = false; if (!ST.gate && S.mode !== 'coach' && S.sessions.some(x => uppMissing(x).length) && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) render(); } });
const autoTick = () => { try { if (!document.hidden && autoLog()) render(); } catch {} };
document.addEventListener('visibilitychange', autoTick); setInterval(autoTick, 300000);   // sækja nýjar tilkynningar þegar appið er opnað aftur

// Ný útgáfa: appið athugar hvort skrárnar á þjóninum hafi breyst og endurhleður sig þá sjálft, svo enginn sitji fastur í gamalli útgáfu.
// Aldrei í miðri notkun: ekki á meðan klukka gengur, æfing er í skráningu, eitthvað er óvistað eða nýbúið er að snerta skjáinn. Þá bíður hún
// þar til appið kemur næst úr bakgrunni eða hefur staðið ósnert í nokkrar mínútur. Eftir endurhleðslu opnast appið á sama stað (stadGeyma).
(() => {
  const F = ['app.js', 'sky.js', 'data.js', 'stillingar.js', 'styles.css'], tag = async f => { const r = await fetch(f, { method: 'HEAD', cache: 'no-cache' }); return r.ok ? (r.headers.get('etag') || r.headers.get('last-modified') || '').replace(/^W\//, '').replace(/-gzip/, '') : ''; };
  const KYRRT = 180000, HLE = 15 * 60000;            // ósnert í 3 mín telst kyrrt; eftir endurhleðslu líða 15 mín áður en sú næsta kemur til greina (þjónninn getur svarað með gömlu og nýju á víxl rétt eftir birtingu)
  let base = null, busy = false, snert = Date.now(), ny = false, bid = null;
  ['pointerdown', 'keydown', 'touchstart'].forEach(e => document.addEventListener(e, () => { snert = Date.now(); }, { capture: true, passive: true }));
  const upptekid = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') || [...document.querySelectorAll('[data-cond], #condnote')].some(el => el.value) || writing() || (ST.cloud && sky.pending())
    || (CT && !CT.done) || draftLive(S.draft) || cmLive(ui.condMedia) || !!ui.saving || !!ui.scanning;
  const reyna = ur => {                              // ur: appið var að koma úr bakgrunni
    if (!ny || document.hidden) return;
    const sidast = +sessionStorage.getItem('gfk-uppfaert') || 0;
    if (!upptekid() && Date.now() - sidast > HLE && (ur || Date.now() - snert > KYRRT)) { sessionStorage.setItem('gfk-uppfaert', Date.now()); stadGeyma(); return location.reload(); }
    clearTimeout(bid); bid = setTimeout(reyna, 30000);
  };
  const check = async ur => {
    if (document.hidden) return; if (ny) return reyna(ur); if (busy) return; busy = true;
    try {
      const now = (await Promise.all(F.map(tag))).join('|');
      if (base == null) base = now;
      else if (now && now !== base) { ny = true; reyna(ur); }
    } catch { /* án nets: reynt aftur næst */ }
    busy = false;
  };
  check(); document.addEventListener('visibilitychange', () => check(true)); setInterval(check, 180000);
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.__uppf = { ny: () => { ny = true; }, reyna, upptekid, kyrrt: () => { snert = 0; }, ui: () => ui };
})();

if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) { window.__nt = x => { NT = x; render(); }; window.__svsend = f => { SVSEND = f; }; window.__ntget = () => NT; window.__st = () => ST; window.__kort = x => { if (x !== undefined) { KORT = x; render(); } return KORT; }; window.__ld = x => { if (x !== undefined) { LD = x; render(); } return LD; }; window.__ltw = (a, m) => ltWeek(a, m); window.__lp = x => { if (x !== undefined) { LP = x; render(); } return LP; }; window.__lpsend = f => { LPSEND = f; }; window.__rem = () => remCalc(); window.__wk = () => wkPlan(); window.__hlutverk = r => { ST.role = r; render(); }; window.__skra = { orugg, skraTegund, midId }; window.__hle = { follow, hleSpans, iHlei, hleLok, dayItems }; window.__sky = sky; window.__safn = { SAFN, safnBuild, safnItem, safnVantar, safnOk, ui: () => ui }; window.__gt = { maxVant, mxSvarad, ntFresh, hrSes, hrKind, hmBest, cur: () => S }; window.__rem = remCalc; window.__ser = SERSTOK; window.__ses = { sesPut, makeDraft, autoDlg, persist, condF, condFill, condRes, condMark }; window.__ct = { ctMain, ctSegs, ctSec, get: () => CT, set: f => f(CT) }; window.__mx = { maxLocked, maxFromSession, targetText, planDays: pDays, baseOf, bwDay }; window.__fol = follow; window.__team = x => { TEAM = x; render(); }; }   // aðeins við prófun á eigin tölvu: setja inn prufutilkynningar án þess að senda neitt
