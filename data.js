// Gagnalag appsins. Í frumgerðinni eru gögnin sýnigögn sem geymast í vafranum (localStorage).
// Þegar bakendi (innskráning + gagnagrunnur) bætist við er aðeins þessari skrá skipt út:
// load() og save() tala þá við þjóninn í stað localStorage.

import * as sky from './sky.js';
const KEY = 'gfk-idkendaapp-v3';

export const iso = d => {
  const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
  return x.toISOString().slice(0, 10);
};
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const monday = d => { const x = new Date(d); x.setHours(12, 0, 0, 0); return addDays(x, -((x.getDay() + 6) % 7)); };

const L = (name, sets, reps, ref, pct, note) => ({ name, sets, reps, ref: ref || null, pct: pct || null, note: note || '' });

function samplePlan() {
  const week = (n, p, label, note) => ({
    n, label, note: note || '',
    days: [
      { id: `v${n}d1`, title: `Vika ${n} · dagur 1`, items: [
        L('Hnébeygja', 5, 5, 'hnébeygja', p),
        L('Split squat', 4, 8, null, null, 'á hvora hlið, sama þyngd og síðast'),
        L('Þríhöfðarétta', 3, 12, null, null, 'aðeins þyngra en síðast'),
        L('Copenhagen planki', 3, 30, null, null, 'sek á hvora hlið') ] },
      { id: `v${n}d2`, title: `Vika ${n} · dagur 2`, items: [
        L('Réttstöðulyfta', 5, 5, 'réttstöðulyfta', p - 5),
        L('Þröng bekkpressa', 4, 8, 'bekkpressa', p - 15),
        L('Niðurtog með beina arma', 3, 12, null, null, 'krefjandi þyngd') ] },
      { id: `v${n}d3`, title: `Vika ${n} · dagur 3`, items: [
        L('Bekkpressa', 5, 5, 'bekkpressa', p),
        L('Upphífingar', 4, 8, null, null, 'líkamsþyngd'),
        L('Stangarróður', 4, 8, 'bekkpressa', p - 20),
        L('Tvíhöfðakreppa', 3, 10, null, null, 'krefjandi þyngd') ] },
    ],
  });
  return {
    title: 'Styrktarblokk 1 (sýnidæmi)',
    rules: ['Þyngdir reiknast út frá max-tölunum þínum og sléttast í næstu 2,5 kg.',
      'Ef þú missir æfingu heldurðu áfram þar sem þú varst. Ekki taka tvær æfingar sama dag.',
      'Í mótsviku eru bara tvær lyftingaæfingar.'],
    weeks: [week(1, 70, 'Vika 1'), week(2, 72.5, 'Vika 2'), week(3, 75, 'Vika 3'),
      week(4, 65, 'Vika 4 · mótsvika', 'Mót um helgina. Bara dagur 1 og 2 þessa viku, aukaæfingar með helmingi færri sett.')],
  };
}

function sampleBjj() {
  return {
    title: 'Glímuprógram · desember',
    weeks: [
      { label: 'Vika 1', theme: 'Verja guardið', days: [
        { day: 'Mánudagur', focus: 'Halda fjarlægð með fótum', items: ['Upphitunarleikur: fætur á mjöðmum, andstæðingur reynir að komast framhjá', 'Rammi og mjaðmaflótti þegar passið er hálfnað', 'Stöðuglímur úr opnu guardi, 5 × 3 mín'] },
        { day: 'Miðvikudagur', focus: 'Endurheimta guard', items: ['Leikur: byrja í hálfkláruðu passi, botn vinnur ef hann nær fæti inn', 'Hné–olnbogi tenging', 'Frjáls glíma, 4 × 5 mín'] },
        { day: 'Föstudagur', focus: 'Keppnisglímur', items: ['Glímur með stigum, 6 mín', 'Yfirferð með þjálfara eftir hverja glímu'] } ] },
      { label: 'Vika 2', theme: 'Sóp úr opnu guardi', days: [
        { day: 'Mánudagur', focus: 'Koma andstæðingi úr jafnvægi', items: ['Leikur: botn vinnur ef toppur setur hönd í gólf', 'Grip á ermi og kraga, toga og ýta', 'Stöðuglímur, 5 × 3 mín'] },
        { day: 'Miðvikudagur', focus: 'Klára sópið og lenda ofan á', items: ['Leikur: byrja með andstæðing úr jafnvægi, klára upp', 'Fylgja upp í pass strax eftir sóp', 'Frjáls glíma, 4 × 5 mín'] },
        { day: 'Föstudagur', focus: 'Keppnisglímur', items: ['Glímur með stigum, 6 mín', 'Byrja í guardi í annarri hverri glímu'] } ] },
      { label: 'Vika 3', theme: 'Mótsundirbúningur', days: [
        { day: 'Mánudagur', focus: 'Byrjun glímu', items: ['Standandi: fyrsta grip og guard pull eða fella', 'Fyrstu 30 sekúndurnar, 8 × 30 sek'] },
        { day: 'Miðvikudagur', focus: 'Leikáætlun', items: ['Þín A-leið úr guardi og af toppi', 'Glímur þar sem þú byrjar í þinni bestu stöðu'] },
        { day: 'Föstudagur', focus: 'Létt', items: ['Stutt, tæknileg æfing', 'Engar harðar glímur'] } ] },
    ],
  };
}

function sampleHistory(today) {
  const sessions = [];
  const base = { 'Hnébeygja': 70, 'Bekkpressa': 52.5, 'Réttstöðulyfta': 90 };
  // Eldri æfingar, 9 vikur aftur í tímann
  for (let w = 11; w >= 3; w--) {
    const m = monday(addDays(today, -7 * w));
    Object.keys(base).forEach((name, i) => {
      const kg = base[name] + (11 - w) * 2.5;
      sessions.push({ id: `eldri-${w}-${i}`, date: iso(addDays(m, i * 2)), dayId: null, title: 'Lyftingaæfing',
        entries: [{ name, sets: Array.from({ length: 5 }, () => ({ kg, reps: 5, done: true })) }], note: '' });
    });
  }
  return sessions;
}

function sampleAttendance(today, seed = 7, miss = 0.22) {
  const items = [];
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const start = monday(addDays(today, -7 * 11));
  const week = [['BJJ', 'Afrekshópur – glíma'], ['BJJ', 'Afrekshópur – glíma'], ['Lyftingar', 'Lyftingaæfing'],
    ['BJJ', 'Afrekshópur – glíma'], ['BJJ', 'Opin glíma'], ['Lyftingar', 'Lyftingaæfing'], null];
  for (let d = new Date(start); d < today; d = addDays(d, 1)) {
    const slot = week[(d.getDay() + 6) % 7];
    if (slot && rnd() > miss) items.push({ date: iso(d), type: slot[0], title: slot[1] });
    if (d.getDay() === 2 && rnd() > 0.6) items.push({ date: iso(d), type: 'Þrek', title: 'Assault bike' });
  }
  return { synced: iso(addDays(today, -1)), items };
}

// Tilbúnir iðkendur fyrir þjálfarasýnina (ekki raunverulegt fólk).
function sampleTeam(today, plan) {
  const mx = (h, b, r) => ({ 'hnébeygja': h, 'bekkpressa': b, 'réttstöðulyfta': r });
  const defs = [
    ['a1', 'Ari', mx(140, 95, 170), 6, 1, 11, 0.15, 'Hnéð aðeins aumt í síðasta settinu í hnébeygju.'],
    ['a2', 'Bjarki', mx(100, 70, 130), 4, 2, 23, 0.25, ''],
    ['a3', 'Kári', mx(125, 90, 160), 2, 10, 37, 0.5, 'Var veikur, byrja aftur á mánudag.'],
    ['a4', 'Tómas', mx(110, 75, 145), 7, 0, 51, 0.2, 'Bekkurinn fór létt upp, má ég þyngja?'],
  ];
  const days = plan.weeks.flatMap(w => w.days);
  return defs.map(([id, name, maxes, k, lastAgo, sd, miss, note]) => ({
    id, name, maxes, attendance: sampleAttendance(today, sd, miss),
    sessions: days.slice(0, k).map((day, i) => {
      const last = i === k - 1;
      return { id: `${id}-${day.id}`, date: iso(addDays(today, -(lastAgo + (k - 1 - i) * 2))), dayId: day.id, title: day.title,
        note: last ? note : '', seen: !(last && lastAgo < 7),
        entries: day.items.map(it => ({ name: it.name,
          sets: Array.from({ length: it.sets }, () => ({ kg: targetKg(it, maxes), reps: it.reps, done: true })) })) };
    }),
  }));
}

function seed() {
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const plan = samplePlan();
  const sessions = sampleHistory(today);
  const s = {
    demo: true, mode: 'athlete',
    profile: { name: 'Sýnisiðkandi', group: 'Afrekshópur',
      maxes: { 'hnébeygja': 120, 'bekkpressa': 85, 'réttstöðulyfta': 150 } },
    plan, sessions, draft: null,
    attendance: sampleAttendance(today),
    bjj: sampleBjj(),
  };
  s.team = sampleTeam(today, plan);
  // Vika 1 öll og vika 2 dagur 1 þegar skráð
  const done = [...plan.weeks[0].days, plan.weeks[1].days[0]];
  done.forEach((day, i) => {
    sessions.push({ id: 's-' + day.id, date: iso(addDays(today, -9 + i * 2)), dayId: day.id, title: day.title, note: '',
      entries: day.items.map(it => ({ name: it.name,
        sets: Array.from({ length: it.sets }, () => ({ kg: targetKg(it, s.profile.maxes), reps: it.reps, done: true })) })) });
  });
  sessions[sessions.length - 1].coach = { text: 'Flott vinna. Haltu sömu þyngd í split squat í næstu viku.', date: iso(today) };
  return s;
}

export const round25 = x => Math.round(x / 2.5) * 2.5;
export function targetKg(item, maxes) {
  if (!item.ref || !item.pct) return null;
  const max = maxes[item.ref];
  return max ? round25(max * item.pct / 100) : null;
}

// Staðan: { mode, me, athletes: [{ id, profile, plan, sessions, draft, attendance }], bjj, demo, dataVersion }
// gogn.json er búin til með tools/byggja_gogn.py úr lyftingagögnunum á Drive. Ef hún er ekki til eru notuð sýnigögn.
function fromDemo() {
  const s = seed();
  return { demo: true, mode: 'athlete', me: 'me', dataVersion: null, bjj: s.bjj, athletes: [
    { id: 'me', profile: s.profile, plan: s.plan, sessions: s.sessions, draft: null, attendance: s.attendance },
    ...s.team.map(t => ({ id: t.id, profile: { name: t.name, group: 'Afrekshópur', maxes: t.maxes }, plan: s.plan, sessions: t.sessions, draft: null, attendance: t.attendance })) ] };
}
function fromReal(real, old) {
  const st = { demo: false, mode: old?.mode || 'athlete', me: old?.me, dataVersion: real.version, bjj: real.bjj || sampleBjj(),
    athletes: real.athletes.map(a => ({ ...a, draft: null })) };
  for (const a of st.athletes) {           // halda því sem skráð var í appinu þegar ný gögn koma af Drive
    const o = old?.athletes?.find(x => x.id === a.id); if (!o) continue;
    const prev = new Map(o.sessions.map(s => [s.id, s]));
    a.sessions.forEach(s => { const p = prev.get(s.id); if (p) { if (p.coach) s.coach = p.coach; if ('seen' in p) s.seen = p.seen; } });
    a.sessions.push(...o.sessions.filter(s => !s.imported));
    a.draft = o.draft || null;
    if (o.plan?.edited) { a.planOrig = a.plan; a.plan = o.plan; }   // iðkandinn breytti prógramminu sínu: halda hans útgáfu
  }
  if (!st.athletes.some(a => a.id === st.me)) st.me = st.athletes[0].id;
  return st;
}
export async function load() {
  let real = null, st = null;
  try { const r = await fetch('gogn.json', { cache: 'no-store' }); if (r.ok) real = await r.json(); } catch (e) { /* engin gögn: sýnigögn */ }
  // Skýið er notað þegar engin staðbundin gagnaskrá fylgir (hýsta útgáfan), eða með ?sky í slóðinni.
  if (sky.configured && (!real || new URLSearchParams(location.search).has('sky'))) return loadCloud();
  try { st = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* skemmd gögn: byrja upp á nýtt */ }
  if (st && st.dataVersion === (real ? real.version : null)) return st;
  const fresh = real ? fromReal(real, st && !st.demo ? st : null) : fromDemo();
  save(fresh); return fresh;
}
async function loadCloud() {            // { gate } = skjár í stað appsins: innskráning, ekki á lista eða villa
  try {
    const ses = await sky.session();
    if (!ses) return { gate: 'login' };
    return (await sky.pull()) || { gate: 'nolist', email: ses.user.email };
  } catch (e) { console.error(e); return { gate: 'error', msg: String(e.message || e) }; }
}
export function save(state) { if (state.cloud) return sky.push(state); localStorage.setItem(KEY, JSON.stringify(state)); }
export function reset() { localStorage.removeItem(KEY); return load(); }

// ---------- Myndir og myndbönd ----------
// Skrárnar sjálfar fara í IndexedDB (localStorage ræður ekki við myndbönd); færslan geymir aðeins auðkenni.
const MEDIA_DB = 'gfk-idkendaapp-media';
const mdb = () => new Promise((res, rej) => {
  const r = indexedDB.open(MEDIA_DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore('m');
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const tx = async (mode, fn) => { const d = await mdb(); return new Promise((res, rej) => {
  const t = d.transaction('m', mode); const q = fn(t.objectStore('m'));
  t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
// Skrá sem er valin í þessari lotu er líka geymd í minni (23.12.2026): á nýjum iPhone fór skrá sem var lesin aftur úr geymslu tækisins tóm upp.
const live = new Map();
export const mediaPut = (id, blob) => { live.set(id, blob); return tx('readwrite', s => s.put(blob, id)).catch(e => { live.delete(id); throw e; }); };
export const mediaGet = async id => live.get(id) ?? tx('readonly', s => s.get(id));
export const mediaDel = id => { live.delete(id); return tx('readwrite', s => s.delete(id)); };
export const mediaClear = () => tx('readwrite', s => s.clear());

// Sýnidæmi um conditioning-prógramm (sama snið og þjálfari setur á iðkanda í skýinu).
export const DEMO_COND = {"title": "Þolprógramm · 6 vikur á assault bike", "sub": "3 æfingar á viku: A, B og C. Hver æfing er mest 30 mín með upphitun og rólegum lokum.", "weeks": [{"n": 1, "label": "Vika 1", "days": [{"id": "thol6-v1a", "code": "A", "name": "Stuttir sprettir", "main": "6 × 30 sek / 90 sek", "rpe": "7", "mainTime": "10:30", "total": "22:30", "tip": "Hvíld = stíga mjög létt (RPE 2), ekki stoppa alveg."}, {"id": "thol6-v1b", "code": "B", "name": "Miðlungs lotur og pýramídi", "main": "5 × 60 sek / 60 sek", "rpe": "6–7", "mainTime": "9:00", "total": "21:00", "tip": "Jafnt álag innan lotu. Ekki byrja of hratt."}, {"id": "thol6-v1c", "code": "C", "name": "Lengri lotur", "main": "3 × 3 mín / 2 mín", "rpe": "5–6", "mainTime": "13:00", "total": "25:00"}]}, {"n": 2, "label": "Vika 2", "days": [{"id": "thol6-v2a", "code": "A", "name": "Stuttir sprettir", "main": "8 × 30 sek / 90 sek", "rpe": "7", "mainTime": "14:30", "total": "26:30", "tip": "Hvíld = stíga mjög létt (RPE 2), ekki stoppa alveg."}, {"id": "thol6-v2b", "code": "B", "name": "Miðlungs lotur og pýramídi", "main": "6 × 60 sek / 60 sek", "rpe": "6–7", "mainTime": "11:00", "total": "23:00", "tip": "Jafnt álag innan lotu. Ekki byrja of hratt."}, {"id": "thol6-v2c", "code": "C", "name": "Lengri lotur", "main": "4 × 3 mín / 1:30", "rpe": "6", "mainTime": "16:30", "total": "28:30"}]}, {"n": 3, "label": "Vika 3", "days": [{"id": "thol6-v3a", "code": "A", "name": "Stuttir sprettir", "main": "8 × 30 sek / 60 sek", "rpe": "7–8", "mainTime": "11:00", "total": "23:00", "tip": "Hvíld = stíga mjög létt (RPE 2), ekki stoppa alveg."}, {"id": "thol6-v3b", "code": "B", "name": "Miðlungs lotur og pýramídi", "main": "Pýramídi 30-60-90-120-90-60-30 sek, 60 sek hvíld á milli", "rpe": "7", "mainTime": "14:00", "total": "26:00", "tip": "Jafnt álag innan lotu. Ekki byrja of hratt."}, {"id": "thol6-v3c", "code": "C", "name": "Lengri lotur", "main": "3 × 4 mín / 1:30", "rpe": "6–7", "mainTime": "15:00", "total": "27:00"}]}, {"n": 4, "label": "Vika 4", "days": [{"id": "thol6-v4a", "code": "A", "name": "Stuttir sprettir", "main": "10 × 30 sek / 60 sek", "rpe": "7–8", "mainTime": "14:00", "total": "26:00", "tip": "Hvíld = stíga mjög létt (RPE 2), ekki stoppa alveg."}, {"id": "thol6-v4b", "code": "B", "name": "Miðlungs lotur og pýramídi", "main": "8 × 60 sek / 60 sek", "rpe": "7", "mainTime": "15:00", "total": "27:00", "tip": "Jafnt álag innan lotu. Ekki byrja of hratt."}, {"id": "thol6-v4c", "code": "C", "name": "Lengri lotur", "main": "2 × 7 mín / 2 mín", "rpe": "6", "mainTime": "16:00", "total": "28:00"}]}, {"n": 5, "label": "Vika 5", "days": [{"id": "thol6-v5a", "code": "A", "name": "Stuttir sprettir", "main": "8 × 40 sek / 60 sek", "rpe": "8", "mainTime": "12:20", "total": "24:20", "tip": "Hvíld = stíga mjög létt (RPE 2), ekki stoppa alveg."}, {"id": "thol6-v5b", "code": "B", "name": "Miðlungs lotur og pýramídi", "main": "6 × 90 sek / 60 sek", "rpe": "7", "mainTime": "14:00", "total": "26:00", "tip": "Jafnt álag innan lotu. Ekki byrja of hratt."}, {"id": "thol6-v5c", "code": "C", "name": "Lengri lotur", "main": "3 × 5 mín / 1 mín", "rpe": "7", "mainTime": "17:00", "total": "29:00"}]}, {"n": 6, "label": "Vika 6 (létt)", "days": [{"id": "thol6-v6a", "code": "A", "name": "Stuttir sprettir", "main": "6 × 30 sek / 60 sek", "rpe": "7", "mainTime": "8:00", "total": "20:00", "tip": "Hvíld = stíga mjög létt (RPE 2), ekki stoppa alveg."}, {"id": "thol6-v6b", "code": "B", "name": "Miðlungs lotur og pýramídi", "main": "5 × 60 sek / 60 sek", "rpe": "6", "mainTime": "9:00", "total": "21:00", "tip": "Jafnt álag innan lotu. Ekki byrja of hratt."}, {"id": "thol6-v6c", "code": "C", "name": "Próf", "main": "10 mín jafnt álag, sem flestar kaloríur. Skráðu kal og meðal-RPM eða vött.", "rpe": "8", "mainTime": "10:00", "total": "22:00", "tip": "Prófið er endurtekið síðar á sama hjóli til að mæla framför."}]}], "info": [{"title": "Ákefð: RPE og talpróf", "note": "RPE ræður alltaf. RPM eru gróf viðmið og einstaklingsbundin. Þú mátt skrá meðalvött eða kaloríur í hverri lotu í viku 1 og nota sem eigið viðmið næstu vikur.", "head": ["RPE", "Tilfinning", "Talpróf", "Gróft RPM"], "rows": [["3–4", "Létt", "Spjallar eðlilega", "40–50"], ["5–6", "Hóflegt", "Heilar setningar, en móður", "50–60"], ["7", "Erfitt", "Stuttar setningar", "60–70"], ["8", "Mjög erfitt", "Örfá orð", "70–80"], ["9–10", "Hámark", "Getur ekki talað. Aldrei markmið hér.", "80+"]]}, {"title": "Upphitun og róleg lok (allar æfingar, á hjólinu)", "head": ["Hluti", "Innihald", "Tími"], "rows": [["Upphitun", "3 mín létt (RPE 3–4) · 2 mín aðeins hraðar (RPE 5) · 2 × (20 sek RPE 7 / 40 sek létt)", "7 mín"], ["Róleg lok", "4 mín mjög létt (RPE 2–3), róleg öndun gegnum nef · 1 mín léttar teygjur (læri, mjaðmir, kálfar)", "5 mín"]]}, {"title": "Röðun með lyftingum", "list": ["Ekki þolæfingu sama dag og D1/D3 (hnébeygja) eða D2 (réttstöðulyfta). A og B ekki heldur daginn fyrir þá daga.", "Best: frídagar frá lyftingum, eða sama dag og D4 (bekkur). Lyfta fyrst, þol eftir.", "Æfing C (rólegust) má vera daginn fyrir lyftingadag.", "Forðast að setja A eða B á sama dag og hörð glímuæfing eða sparr.", "Dæmi (lyft mán/þri/fim/fös): C mið · A fös (eftir D4) · B lau."]}, {"title": "Eftir veikindi", "list": ["Byrja aðeins ef hitalaus í a.m.k. 24 klst og einkenni að mestu horfin.", "Ef æfing er erfiðari en uppgefið RPE: endurtaka vikuna í stað þess að fara áfram.", "Hætta strax við brjóstverk, svima, hjartsláttaróþægindi eða óeðlilega mæði, og láta þjálfara vita.", "Drekka vel og sofa vel. Þol, lyftingar og glíma saman eru mikið álag."]}]};
