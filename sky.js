// Skýjatenging: innskráning með netfangi og lykilorði (skráningarkóði frá þjálfara í fyrsta skipti), sækja og vista gögn í Supabase.
// Appið vinnur áfram með sömu stöðu (ST) og áður; hér er hún sótt við ræsingu og breytingar sendar upp.
import { SUPABASE_URL, SUPABASE_KEY } from './stillingar.js';
import { mediaGet, mediaPut } from './data.js';

export const configured = !!(SUPABASE_URL && SUPABASE_KEY);
const BUCKET = 'midlar', MODE_KEY = 'gfk-sky-mode', UP_KEY = 'gfk-sky-midlar';
const EMPTY_PLAN = { title: 'Ekkert prógram skráð', rules: [], weeks: [] };
const EMPTY_BJJ = { title: 'Ekkert glímuprógram skráð', sub: '', periods: [], sessions: [] };

const THJ = r => r === 'thjalfari' || r === 'thjalfari_b';   // þjálfaraaðgangur A eða B
let sb = null, selfId = null, myId = null, role = null, synced = null, onError = () => {};
let stada = new Map(), tidied = 0;   // staða miðla: á leið á Drive, komnir þangað eða eyddir úr geymslunni
export const mediaInfo = id => stada.get(id) || null;
export const setErrorHandler = fn => { onError = fn; };
let onState = () => {}, onRemote = () => {};
export const setStateHandler = fn => { onState = fn; };     // true: vistun bregst og er reynd aftur · false: komin í lag
export const setRemoteHandler = fn => { onRemote = fn; };   // dálkar sem voru sóttir nýir af netinu (breytt í öðru tæki eða af þjálfara)

async function client() {
  if (!sb) {
    const { createClient } = await import('./sb-supabase-supabase-js-2.121.0.js')   // föst útgáfa (22.12.2026): ný útgáfa af safninu kemst ekki í appið óprófuð;
    sb = createClient(SUPABASE_URL, SUPABASE_KEY);
  }
  return sb;
}
const ok = r => { if (r.error) throw r.error; return r.data; };

// ---------- Innskráning ----------
export async function session() { return ok(await (await client()).auth.getSession()).session; }
export async function signIn(email, password) { ok(await (await client()).auth.signInWithPassword({ email, password })); }
// Fyrsta skipti: stofnar innskráningu með lykilorði sem iðkandinn velur og tengir hana við röðina hans með kóða frá þjálfara.
export async function register(email, password, code) {
  const c = await client();
  // Aðgangurinn er stofnaður í þjónsfalli sem krefst þess að netfang og kóði passi (24.12.2026), svo ókunnugir geti ekki stofnað aðgang.
  const f = await c.functions.invoke('nyskraning', { body: { email, password, kodi: code } }), st = f.error?.context?.status;
  let r;
  if (f.error && st === 404) {   // fallið er ekki komið upp: eldri leiðin
    r = await c.auth.signUp({ email, password });
    if (r.error && /already|registered|exists/i.test(r.error.message)) r = await c.auth.signInWithPassword({ email, password });
  } else if (f.error && st !== 403 && st !== 400) throw new Error('Ekki náðist samband við skráninguna. Reyndu aftur eftir smástund.');
  else {   // stofnað, til fyrir, eða hafnað: sá sem er þegar tengdur kemst inn með lykilorðinu sínu, aðrir fá „passar ekki“
    r = await c.auth.signInWithPassword({ email, password });
    if (r.error && f.error) return null;
  }
  ok(r);
  if (!r.data.session) throw new Error('Ekki tókst að skrá þig inn. Ef þú átt þegar aðgang skaltu velja „Skrá inn“ og nota lykilorðið þitt. Annars gæti þurft að staðfesta netfangið: athugaðu tölvupóstinn og reyndu svo aftur.');
  return link(code);
}
export async function link(code) { return ok(await (await client()).rpc('tengja_med_koda', { kodi: code })); }   // null = kóði eða netfang passar ekki
export async function addAthlete(name, email, group) { return ok(await (await client()).rpc('nyr_idkandi', { p_nafn: name, p_netfang: email, p_hopur: group })); }
export async function addProfile(name, group) { return ok(await (await client()).rpc('nyr_profill', { p_nafn: name, p_hopur: group })); }   // prófíll án aðgangs
export async function giveAccess(id, email) { return ok(await (await client()).rpc('gefa_adgang', { p_id: id, p_netfang: email })); }
export async function revokeAccess(id) { ok(await (await client()).rpc('taka_adgang', { p_id: id })); }
// Eyðir myndum iðkandans úr geymslunni og svo prófílnum með æfingum og endurgjöf.
export async function deleteAthlete(id, st) {
  const c = await client(), a = st.athletes.find(x => x.id === id);
  const files = a.sessions.flatMap(s => (s.media || []).flatMap(m => pathsOf(id, m)));
  if (files.length) ok(await c.storage.from(BUCKET).remove(files));
  ok(await c.rpc('eyda_idkanda', { p_id: id }));
}
// Þjálfari skráir fyrir iðkanda: breytingar sem bíða eru sendar fyrst, svo vísar samstillingin á þann iðkanda (eða aftur á þjálfarann).
export async function setTarget(st, id) {
  clearTimeout(timer); await running; await sync(st);
  myId = id; synced = snapshot(st);
}
export async function setElite(id, on) { ok(await (await client()).rpc('setja_afrek', { p_id: id, p_afrek: on })); }   // Afrekshópur, aukahópur við hlið aldurshópsins
export async function setExtra(id, name, on) { ok(await (await client()).rpc('setja_aukahop', { p_id: id, p_heiti: name, p_i: on })); }   // aukahópur með eigin heiti
export async function setPulsOl(id, on) { ok(await (await client()).rpc('setja_puls_ol', { p_id: id, p_a: on })); }   // iðkandi með púlsól: handvirki púlsreiturinn hverfur
export async function setPulsSjalf(id, on) { ok(await (await client()).rpc('setja_puls_sjalfur', { p_id: id, p_a: on })); }   // fullorðinn: sér eigin púls óháð rofanum
export async function askMaxHr(id, n, um) { ok(await (await client()).rpc('bidja_um_hamarkspuls', { p_id: id, p_tala: n, p_um: um || null })); }   // þjálfari biður iðkanda að uppfæra hámarkspúls í Polar Flow (n = null: hætt við)
export async function confirmMaxHr() { return ok(await (await client()).rpc('stadfesta_hamarkspuls')); }   // iðkandi staðfestir
export async function setPulsSyn(on) { ok(await (await client()).rpc('setja_puls_synilegt', { p_a: on })); }      // mega iðkendur sjá púlsgögnin sín?
export async function pulsStatus() { return ok(await (await client()).rpc('puls_stada')); }
export async function setGroup(id, group) { ok(await (await client()).rpc('setja_hop', { p_id: id, p_hopur: group })); }
export async function setPlan(id, plan, maxes) { ok(await (await client()).rpc('setja_program', { p_id: id, p_plan: plan, p_maxes: maxes || null })); }
// Æfingar sem iðkendur breyttu eða eyddu eftir á (úr breytingasögunni). Aðeins þjálfari.
export async function setCond(id, cond) { ok(await (await client()).rpc('setja_threk', { p_id: id, p_threk: cond })); }
export async function changes() { return ok(await (await client()).rpc('breytingar')) || []; }
export async function changesSeen(nr) { ok(await (await client()).rpc('breytingar_skodadar', { p_nr: nr })); }
// Afrit: staða breytingasögunnar, stilling á sendingu á Drive og heildarafrit. Aðeins þjálfari.
export async function backupStatus() { return ok(await (await client()).rpc('afrit_stada')); }
export async function resultFeed() { return ok(await (await client()).rpc('nidurstodur_stada')) || { saga: [], arekstrar: [] }; }   // niðurstöður prófa af Drive: síðustu skrár og árekstrar í bið
export async function cardList() { return ok(await (await client()).rpc('tengslakort_listi')) || []; }   // tengslakort af Drive (30.12.2026)
export async function resultPick(id, val) { ok(await (await client()).rpc('nidurstada_velja', { p_id: id, p_val: val })); }
export async function planFeed() { return ok(await (await client()).rpc('program_stada')) || []; }   // síðustu plön sem komu af Drive
export async function setBackup(url, key) { ok(await (await client()).rpc('setja_afrit', { p_slod: url, p_lykill: key })); }
export async function sendFullBackup() { return ok(await (await client()).rpc('senda_heildarafrit')); }
export async function setOwnBjj(id, bjj) { ok(await (await client()).rpc('setja_glimu', { p_id: id, p_glima: bjj })); }   // sérprógram í glímu á einn iðkanda; null fjarlægir
export async function importSessions(id, sessions) { return ok(await (await client()).rpc('flytja_inn_lotur', { p_id: id, p_lotur: sessions })); }
export async function setBjj(bjj) { ok(await (await client()).from('glimuprogram').upsert({ id: 1, gogn: bjj, uppfaert: new Date().toISOString() })); }
// Staðbundna gagnaskráin (gogn.json) er aðeins til á tölvu þjálfarans; þaðan flytur hann prógrömm inn í skýið.
export async function localData() { try { const r = await fetch('gogn.json', { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch (e) { return null; } }
export async function readPhoto(image, mime, names, mode, images) {   // les æfingu af mynd með fallinu lesa-mynd (images: rammar úr myndbandi af hjólaskjá)
  const r = await (await client()).functions.invoke('lesa-mynd', { body: { image, images, mime, names, mode } });
  if (r.error) { let msg = null; try { msg = (await r.error.context.json()).error; } catch (e) {} throw new Error(msg || 'Náði ekki sambandi við myndalesturinn'); }
  return r.data;
}
// Tilkynningar þjálfara til hóps; iðkandi merkir lesið.
export async function notices() { const c = await client(); const [list, read] = await Promise.all([c.from('tilkynningar').select('*').order('stofnad', { ascending: false }).limit(60).then(ok), c.from('tilkynning_lesin').select('tilkynning_id,idkandi_id').then(ok)]);
  const svor = await c.from('tilkynning_svor').select('tilkynning_id,idkandi_id,reitur,gildi,fyrra,stofnad').then(r => r.error ? [] : r.data || [], () => []);   // 29.12.2026: svör í tilkynningu; taflan ekki til enn: engin svör
  return { list, read, svor }; }
export async function addNotice(group, title, text, athleteId, aefing) { ok(await (await client()).from('tilkynningar').insert({ hopur: group, titill: title, texti: text, idkandi_id: athleteId || null, ...(aefing ? { aefing } : {}) })); }   // athleteId: aðeins sá iðkandi sér hana
export async function removeNotice(id) { ok(await (await client()).from('tilkynningar').update({ fjarlaegd: new Date().toISOString() }).eq('id', id)); }
export async function readNotice(id) { ok(await (await client()).from('tilkynning_lesin').upsert({ tilkynning_id: id, idkandi_id: selfId }, { onConflict: 'tilkynning_id,idkandi_id', ignoreDuplicates: true })); }
export async function answerNotice(id, athleteId, rows) { ok(await (await client()).from('tilkynning_svor').insert(rows.map(r => ({ tilkynning_id: id, idkandi_id: athleteId, reitur: r.reitur, gildi: r.gildi, fyrra: r.fyrra ?? null })))); }   // iðkandi svarar reitum tilkynningar
export async function setNoticeFields(id, aefing) { ok(await (await client()).from('tilkynningar').update({ aefing }).eq('id', id)); }   // þjálfari bætir svarreitum við senda tilkynningu
export async function readFeedback(id) { ok(await (await client()).rpc('endurgjof_lesin', { p_lota: id })); }   // iðkandi merkir endurgjöf lesna
// Notkunarskráning: atburðir iðkandans sjálfs (síða, hnappur, villa). Aldrei texti sem hann skrifar. Aðeins þjálfari les yfirlitið.
export async function logEvents(rows) { if (!selfId || !rows.length) return; ok(await (await client()).from('atburdir').insert(rows.map(r => ({ ...r, idkandi_id: selfId })))); }
// Greiningarmyndbönd: slóð á afritið í lokuðu geymslunni (gildir í 4 tíma) og áhorf iðkenda (aðeins þjálfari les).
export async function grUrl(path) { return ok(await (await client()).storage.from(BUCKET).createSignedUrl(path, 4 * 3600)).signedUrl; }
export async function grFetch() { const r = await (await client()).functions.invoke('saekja-greiningar', { body: {} }); if (r.error) throw r.error; return r.data; }   // þjónninn sækir afrit sem vantar af Drive (mest 2 í einu)
export async function grStatus() { return ok(await (await client()).rpc('greining_afrit_stada')) || []; }   // þjálfari: staða afrita, án innihalds
export async function grViews() { return ok(await (await client()).from('atburdir').select('idkandi_id,stadur,timi,gogn').eq('tegund', 'ahorf').order('timi', { ascending: false }).limit(1000)) || []; }
export async function gmSlod(id) { const r = await (await client()).functions.invoke('glimu-slod', { body: id ? { id } : {} }); if (r.error) throw r.error; return r.data; }   // glímumyndbönd í lokuðu geymslunni: listi eða tímabundin slóð
export async function gmViews(id) { return ok(await (await client()).from('atburdir').select('stadur,timi,gogn').eq('tegund', 'glimumynd').eq('idkandi_id', id).order('timi', { ascending: false }).limit(1000)) || []; }   // glímumyndbönd sem iðkandi opnaði
// Prógramasafn (23.12.2026): listinn og eitt prógram í einu. Þjónninn skilar engu hjá þeim sem hafa ekki aðgang.
export async function safnList() { return ok(await (await client()).rpc('safn_listi')) || []; }
export async function safnProg(id) { return ok(await (await client()).rpc('safn_program', { p_id: id })); }
export async function usage(days) { return ok(await (await client()).rpc('atburdir_yfirlit', { p_dagar: days })); }
// Áminningar í símann: opinberi lykill sendinganna, áskrift þessa tækis og prufusending.
export async function pushKey() { return ok(await (await client()).rpc('push_opinber')); }
export async function pushSave(sub) { const c = await client(); await c.from('push_askrift').delete().eq('endpoint', sub.endpoint); ok(await c.from('push_askrift').insert({ endpoint: sub.endpoint, idkandi_id: selfId, p256dh: sub.keys.p256dh, auth: sub.keys.auth })); }
export async function pushRemove(endpoint) { ok(await (await client()).from('push_askrift').delete().eq('endpoint', endpoint)); }
export async function pushTest() { const r = await (await client()).functions.invoke('senda-aminningar', { body: { profa: true } }); if (r.error) throw r.error; return r.data; }
// Lyftingadagar sem þjálfari setur á viku (30.12.2026). Taflan ekki til enn: engir dagar. „Tekið af“ er lína með dagar = null, engu er eytt.
export async function liftDays() { const c = await client(), fra = new Date(Date.now() - 8 * 864e5).toISOString().slice(0, 10), q = cols => c.from('lyftidagar_thjalfara').select(cols).gte('vika', fra);
  const r = await q('idkandi_id,vika,dagar,lokad').then(x => x, () => ({ error: true })); if (!r.error) return r.data || [];
  return q('idkandi_id,vika,dagar').then(x => x.error ? [] : x.data || [], () => []); }   // dálkurinn lokad ekki til enn: aðeins dagar
export async function setLiftDays(ids, vika, dagar, lokad) { return ok(await (await client()).from('lyftidagar_thjalfara').upsert(ids.map(id => ({ idkandi_id: id, vika, dagar, ...(lokad === undefined ? {} : { lokad }), sett: new Date().toISOString() })), { onConflict: 'idkandi_id,vika' })); }
// Dagar iðkandans sjálfs (30.12.2026): idkendur.lyftidagar = { naest, vikur }. Dálkurinn ekki til enn: ekkert. Iðkandi sér sína röð, þjálfari allar.
export async function liftPlans() { const c = await client(); return c.from('idkendur').select('id,lyftidagar').not('lyftidagar', 'is', null).then(r => r.error ? {} : Object.fromEntries((r.data || []).map(x => [x.id, x.lyftidagar || {}])), () => ({})); }
export async function setLiftPlan(id, v, lt) { return ok(await (await client()).from('idkendur').update({ lyftidagar: v && Object.keys(v).length ? v : null, ...(lt ? { lyftitimar: lt } : {}) }).eq('id', id)); }
export async function liftChanges() { return ok(await (await client()).rpc('lyftitimar_breytingar')) || []; }   // þjálfari: breytingar iðkenda á lyftingatímum
export async function liftSeen(nr) { ok(await (await client()).rpc('lyftitimar_skodad', { p_nr: nr })); }
export async function scoreboard(group, as) { return ok(await (await client()).rpc('stigatafla', { p_hopur: group, ...(as ? { p_sem: as } : {}) })); }   // stigatafla hóps: samtölur hvers og eins, engar æfingar
export async function matchRecord(as) { return ok(await (await client()).rpc('glimurecord', as ? { p_sem: as } : {})); }   // glímurecord: mótsglímur iðkandans (18.12.2026)
export async function teamWeekOf(group) { return ok(await (await client()).rpc('hopur_vikan_hops', { p_hopur: group })); }   // vikan hjá hópi, án nafna
export async function groupFeatures() { return Object.fromEntries((ok(await (await client()).from('hopa_fidusar').select('hopur, fidusar')) || []).map(r => [r.hopur, r.fidusar || {}])); }   // fídusar hópa (18.12.2026)
export async function setGroupFeature(group, key, on) { return ok(await (await client()).rpc('setja_fidus', { p_hopur: group, p_fidus: key, p_a: on })); }
export async function teamWeek() { return ok(await (await client()).rpc('hopur_vikan')); }   // samtölur Afrekshópsins þessa viku, án nafna
export async function resetLogin(id) { return ok(await (await client()).rpc('endurstilla_innskraningu', { p_id: id })); }
export async function signOut() { await (await client()).auth.signOut(); localStorage.removeItem(MODE_KEY); }

// ---------- Sækja ----------
const RODUN = { hamarkspuls_saga: ['id'], hjartslattur: ['exercise_id'], idkendur: ['id'], lotur: ['idkandi_id', 'id'], endurgjof: ['idkandi_id', 'lota_id'], midlar_stada: ['midill'] };   // föst röð, svo síðuflettingin sleppi hvorki röð né tvítaki hana
async function all(table) {            // Supabase skilar mest 1000 röðum í einu
  const c = await client(), rows = [];
  for (let from = 0; ; from += 1000) {
    const part = ok(await (RODUN[table] || []).reduce((q, k) => q.order(k), c.from(table).select('*')).range(from, from + 999));
    rows.push(...part); if (part.length < 1000) return rows;
  }
}
const strip = s => { const { coach, seen, gr, ...rest } = s; return 'seen' in s ? { ...rest, seen: false } : rest; };   // endurgjöf þjálfara er í sér töflu
const fbOf = s => JSON.stringify([s.coach?.text || null, s.seen === true, s.gr || null]);
// Hver dálkur sér: aðeins það sem breyttist hér er sent. Annars skrifar opið app með eldra plani yfir plan sem þjálfarinn setti á meðan.
const rowOf = a => ({ maxes: JSON.stringify(a.profile.maxes), plan: JSON.stringify(a.planOrig ? { ...a.plan, _orig: a.planOrig } : a.plan), drog: JSON.stringify(a.draft || null), glimuhak: JSON.stringify(a.bjjDone || {}), stodutekk: JSON.stringify(a.checkins || []), vikuplan: JSON.stringify(a.weekPlan || null), tholdrog: JSON.stringify(a.condDraft || null), aminningar: JSON.stringify(a.reminders || null), lyftitimar: JSON.stringify(a.liftTimes || null), safn: JSON.stringify(a.safn || null) });
function snapshot(st) {
  const me = st.athletes.find(a => a.id === myId), fb = new Map();
  st.athletes.forEach(a => a.sessions.forEach(s => fb.set(a.id + '|' + s.id, fbOf(s))));
  return { row: rowOf(me), lot: new Map(me.sessions.map(s => [s.id, JSON.stringify(strip(s))])), fb };
}

// Skilar stöðu appsins, eða null ef netfangið er ekki á lista þjálfarans.
export async function pull() {
  const c = await client();
  myId = selfId = ok(await c.rpc('tengja_mig'));
  if (!myId) return null;
  const [rows, lotur, endurgjof, glima, ms, puls, pst, hms] = await Promise.all([all('idkendur'), all('lotur'), all('endurgjof'),
    c.from('glimuprogram').select('gogn').maybeSingle().then(ok), all('midlar_stada').catch(e => { console.error(e); return []; }),
    all('hjartslattur').catch(e => { console.error(e); return []; }), c.rpc('puls_stada').then(ok).catch(e => { console.error(e); return null; }), all('hamarkspuls_saga').catch(e => { console.error(e); return []; })]);   // púls úr Polar: iðkandi fær aðeins sínar línur og aðeins þegar þjálfari hefur kveikt á sýnileika
  // 29.12.2026: þjálfaraaðgangur B les ekki töfluna idkendur (netföng og kóðar eru þar), aðeins sína eigin línu. Hina fær hann úr fallinu idkendur_b með völdum dálkum.
  if (rows.find(r => r.id === myId)?.hlutverk === 'thjalfari_b') for (const b of ok(await c.rpc('idkendur_b')) || []) if (b.id !== myId) rows.push({ ...b, netfang: b.med_adgang ? '(falið)' : null, user_id: b.tengdur ? 'tengdur' : null });
  stada = new Map(ms.map(x => [x.midill, x]));
  const fb = new Map(endurgjof.map(x => [x.idkandi_id + '|' + x.lota_id, x]));
  const athletes = rows.sort((a, b) => a.nafn.localeCompare(b.nafn, 'is')).map(r => {
    const { _orig, ...plan } = r.plan || EMPTY_PLAN;
    return { id: r.id, role: r.hlutverk, email: r.netfang, code: r.skraningarkodi || null, linked: !!r.user_id, profile: { name: r.nafn, group: r.hopur, elite: !!r.afrek, extra: r.aukahopar || [], maxes: r.maxes || {} },
      pulsOl: !!r.puls_ol, pulsSjalf: !!r.puls_sjalfur, hrMax: r.hamarkspuls ?? null, hrAsk: r.hamarkspuls_beidni ?? null, hrAskOf: r.hamarkspuls_um || null, hrConf: r.hamarkspuls_stadfest || null, hrSaga: hms.filter(h => h.idkandi_id === r.id).map(h => ({ n: h.tala, at: h.timi })), hr: puls.filter(h => h.idkandi_id === r.id).map(h => ({ id: h.exercise_id, date: h.dags, start: h.upphaf, type: h.tegund, sport: h.polar_ithrott, sec: h.lengd_s, avg: h.puls_medal, max: h.puls_max, zones: h.svaedi, laps: h.lotur, diff: h.munur })),
      plan, ...(_orig ? { planOrig: _orig } : {}), bjjOwn: r.glima || null, cond: r.threk || null, auka: r.auka || null, bjjDone: r.glimuhak || {}, draft: r.drog || null, checkins: r.stodutekk || [], weekPlan: r.vikuplan || null, condDraft: r.tholdrog || null, reminders: r.aminningar || null, liftTimes: r.lyftitimar || null, safn: r.safn || null, prufa: !!r.prufa, attendance: r.maeting || { synced: null, items: [] },
      sessions: lotur.filter(l => l.idkandi_id === r.id).map(l => {
        const s = { ...l.gogn, id: l.id, date: l.dags }, f = fb.get(r.id + '|' + l.id);
        if (f) { s.seen = f.sed; if (f.greining && Object.keys(f.greining).length) s.gr = f.greining; if (f.texti) s.coach = { text: f.texti, date: f.uppfaert.slice(0, 10), read: f.lesid || null, by: f.hofundur_nafn || null }; }
        return s;
      }) };
  });
  role = athletes.find(a => a.id === myId).role;
  const st = { cloud: true, demo: false, role, me: myId, dataVersion: 'sky',
    mode: THJ(role) ? (localStorage.getItem(MODE_KEY) || 'coach') : 'athlete',
    bjj: glima?.gogn || EMPTY_BJJ, puls: pst || { synilegt: false }, athletes };
  synced = snapshot(st);
  // Myndband sem er komið á Drive: færslan geymir Drive-auðkennið. Sett eftir að staðan er tekin, svo færsla sem vantar það sendist upp með næstu breytingu.
  for (const a of athletes) for (const s of a.sessions) for (const m of s.media || []) { const d = stada.get(m.id)?.drive_id; if (d && m.drive !== d) m.drive = d; }
  setTimeout(() => retryMedia(st, true).catch(e => console.error(e)), 5000);
  return st;
}

// ---------- Vista ----------
const uploaded = () => new Set(JSON.parse(localStorage.getItem(UP_KEY) || '[]'));
// Skrá sem fer ekki upp stöðvar aldrei vistun æfingarinnar: hún er merkt, iðkandinn látinn vita og reynt aftur seinna (16.12.2026).
const failed = new Set(), gone = new Set(); let onMedia = () => {};   // gone: skráin er hvorki komin upp né til í þessu tæki
export const setMediaHandler = fn => { onMedia = fn; };
export const mediaUp = id => uploaded().has(id) ? 'done' : failed.has(id) ? 'fail' : gone.has(id) ? 'gone' : 'wait';
export const mediaSeen = id => stada.has(id);   // skráin fannst í geymslunni (á leið á Drive eða komin þangað)
export const mediaFailed = () => [...failed];
// Stór myndbönd fara upp í bútum (16.12.2026), því geymslan tekur mest 50 MB á skrá. m.bitar = fjöldi búta; Google-skriftan setur þá saman á Drive.
export const PART = 10 * 1024 * 1024;   // margfeldi af 256 KB, sem Drive krefst
export const partsFor = f => f.type.startsWith('video') && f.size > 2 * PART ? { bitar: Math.ceil(f.size / PART) } : {};
const pathsOf = (owner, m) => m.bitar ? Array.from({ length: m.bitar }, (_, i) => `${owner}/${m.id}.p${String(i).padStart(3, '0')}`) : [`${owner}/${m.id}`];
const pcts = new Map();
export const mediaPct = id => pcts.get(id) ?? null;
// Framvinda upphleðslu (23.12.2026): appið fær (skrá, prósenta) á meðan skrá fer upp og (null) þegar röðin er tóm.
let onProg = () => {}, upN = 0, upI = 0, upTot = 0;   // upI/upTot: hvar í röðinni skráin er (t.d. 1 af 8), núllast þegar röðin tæmist
export const setProgressHandler = fn => { onProg = fn; };
const prog = (m, p) => { const v = Math.max(0, Math.min(100, Math.round(p))); pcts.set(m.id, v); try { onProg(m, v, upI, Math.max(upTot, upI)); } catch (e) {} };
// Ein skrá eða einn bútur upp í geymsluna. Skráin er lesin í minni og send sem hrá gögn: iPhone sendi tóma sendingu (0 bæti, „No content provided“)
// þegar skrá úr geymslu tækisins fór sem form. XHR í stað fetch svo framvindan sjáist.
async function put(c, path, part, type, onp) {
  const buf = await part.arrayBuffer();
  if (!buf.byteLength) throw new Error('Skráin er tóm í tækinu');
  const tok = (await c.auth.getSession()).data?.session?.access_token; if (!tok) throw new Error('Ekki innskráð(ur)');
  await new Promise((res, rej) => {
    const x = new XMLHttpRequest(); x.open('POST', `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`);
    x.setRequestHeader('Authorization', 'Bearer ' + tok); x.setRequestHeader('apikey', SUPABASE_KEY); x.setRequestHeader('x-upsert', 'false');
    x.setRequestHeader('Content-Type', type || 'application/octet-stream'); x.setRequestHeader('Cache-Control', 'max-age=3600');
    x.upload.onprogress = e => { if (e.lengthComputable) onp(e.loaded / e.total); };
    x.onload = () => x.status < 300 || x.status === 409 || /exists|duplicate/i.test(x.responseText || '') ? res() : rej(new Error(`${x.status} ${(x.responseText || '').slice(0, 200)}`));
    x.onerror = () => rej(new Error('Netið datt út')); x.onabort = x.onerror; x.send(buf);
  });
}
// Prófun á upphleðslunni sjálfri (aðeins kallað úr prófunarkrók á localhost): sama leið og raunveruleg skrá fer.
export async function putTest(path, blob, kind) { const c = await client(), m = { id: 'profun', kind }; try { await put(c, path, blob, blob.type, f => prog(m, f * 100)); } finally { pcts.delete('profun'); onProg(null); } }
async function uploadMedia(c, s, owner, quiet) {
  const done = uploaded(), mark = k => { done.add(k); localStorage.setItem(UP_KEY, JSON.stringify([...done])); }; let bad = 0, nytt = false;
  for (const m of s.media || []) {
    if (done.has(m.id)) continue;
    try {
      const blob = await mediaGet(m.id); if (!blob) { if (!gone.has(m.id)) { gone.add(m.id); nytt = true; } upTot--; continue; }
      upI++;
      const paths = pathsOf(owner, m), type = blob.type || (m.kind === 'video' ? 'video/mp4' : 'image/jpeg');   // geymslan tekur aðeins við myndum og myndböndum (24.12.2026): skrá sem tækið gefur enga tegund fær tegund eftir því hvað hún er í appinu
      for (const [i, path] of paths.entries()) {
        const k = m.bitar ? path.split('/')[1] : m.id; if (done.has(k)) continue;   // bútur sem er kominn upp er ekki sendur aftur
        prog(m, i / paths.length * 100);
        await put(c, path, m.bitar ? blob.slice(i * PART, (i + 1) * PART, type) : blob, type, f => prog(m, (i + f) / paths.length * 100));
        mark(k);
      }
      mark(m.id); failed.delete(m.id); pcts.delete(m.id);
      if (m.bitar) { paths.forEach(p => done.delete(p.split('/')[1])); localStorage.setItem(UP_KEY, JSON.stringify([...done])); onMedia(0); }
    } catch (e) { console.error(e); failed.add(m.id); pcts.delete(m.id); bad++; }
  }
  if (bad && !quiet) onMedia(bad); else if (nytt) onMedia(0);   // teikna upp á nýtt: lína í tilkynningu getur þurft að biðja um myndbandið aftur
  return bad;
}
// Upphleðslur fara í eigin röð, ein í einu, svo langt myndband tefji aldrei vistun æfinga.
let upq = Promise.resolve();
const upLeft = s => { const d = uploaded(); return (s.media || []).filter(m => !d.has(m.id)).length; };
const upEnd = () => { if (!--upN) { upI = upTot = 0; try { onProg(null); } catch (e) {} } };
const queueUp = (fn, s) => { upN++; if (s) upTot += upLeft(s); const p = upq.then(fn); upq = p.catch(e => console.error(e)).then(upEnd); return p; };
// Reynir aftur við skrár sem eru í þessu tæki en ekki komnar upp (síðustu 30 dagar). Skilar fjölda sem fór ekki.
export async function retryMedia(st, quiet) {
  const c = await client(), owner = myId, me = st.athletes.find(a => a.id === owner), cut = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  let bad = 0; const L = (me?.sessions || []).filter(s => s.date >= cut && s.media?.length);
  upN++; upTot += L.reduce((n, s) => n + upLeft(s), 0);   // öll röðin talin strax, svo stikan sýni t.d. 1/8 en ekki 1/2 og svo 3/4
  try { for (const s of L) bad += await queueUp(() => uploadMedia(c, s, owner, true)); } finally { upEnd(); }
  if (bad && !quiet) onMedia(bad);
  tidied = 0; setTimeout(() => tidyMedia(st).catch(e => console.error(e)), 2000);
  return bad;
}
// Áður en skrifað er (21.12.2026): röðin er lesin og borin saman við það sem þetta tæki sótti síðast. Hafi annað tæki eða þjálfarinn
// breytt dálki á meðan er sú breyting tekin inn í stað þess að skrifa yfir hana. Max-tölur, prógram og glímuhök sameinast lið fyrir lið
// (það sem breyttist hér gildir, annað kemur af netinu); heilsutékk sameinast dag fyrir dag. Drög eru áfram þau sem eru í þessu tæki.
const COLS = ['maxes', 'plan', 'drog', 'glimuhak', 'stodutekk', 'vikuplan', 'tholdrog', 'aminningar', 'lyftitimar', 'safn'];
const DEF = { maxes: {}, plan: EMPTY_PLAN, glimuhak: {}, stodutekk: [] }, MERGE = ['maxes', 'plan', 'glimuhak', 'stodutekk'], LOCAL = ['drog', 'tholdrog'];
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const canon = v => JSON.stringify(v, (k, x) => isObj(x) ? Object.fromEntries(Object.keys(x).sort().map(q => [q, x[q]])) : x);
function setCol(a, k, v) {
  if (k === 'maxes') a.profile.maxes = v; else if (k === 'glimuhak') a.bjjDone = v; else if (k === 'stodutekk') a.checkins = v; else if (k === 'vikuplan') a.weekPlan = v;
  else if (k === 'aminningar') a.reminders = v; else if (k === 'lyftitimar') a.liftTimes = v; else if (k === 'safn') a.safn = v;
  else if (k === 'plan') { const { _orig, ...plan } = v; a.plan = plan; if (_orig) a.planOrig = _orig; else delete a.planOrig; }
}
function merge3(k, base, mine, theirs) {
  if (k === 'stodutekk') { if (!Array.isArray(mine) || !Array.isArray(theirs)) return mine; const key = x => String(x?.dags || x?.vika || canon(x)), was = new Set((base || []).map(key)), have = new Set(mine.map(key));
    return [...mine, ...theirs.filter(x => !have.has(key(x)) && !was.has(key(x)))].sort((a, b) => key(a).localeCompare(key(b))); }
  if (!isObj(mine) || !isObj(theirs)) return mine;
  const b = isObj(base) ? base : {}, out = { ...theirs };
  for (const q of new Set([...Object.keys(b), ...Object.keys(mine)])) if (canon(mine[q]) !== canon(b[q])) { if (q in mine) out[q] = mine[q]; else delete out[q]; }
  return out;
}
async function reconcile(c, me, now) {
  const row = ok(await c.from('idkendur').select(COLS.join(',')).eq('id', myId).maybeSingle()); if (!row) return [];
  const got = [];
  for (const k of COLS) {
    const theirs = row[k] ?? DEF[k] ?? null, base = JSON.parse(synced.row[k]); if (canon(theirs) === canon(base)) continue;
    const local = now.row[k] !== synced.row[k];
    if (LOCAL.includes(k) || (local && !MERGE.includes(k))) continue;
    setCol(me, k, local ? merge3(k, base, JSON.parse(now.row[k]), theirs) : theirs); got.push(k);
    if (!local) synced.row[k] = rowOf(me)[k];   // ekkert að senda: þetta er það sem er á netinu
  }
  return got;
}
async function sync(st) {
  const c = await client(), me = st.athletes.find(a => a.id === myId); let now = snapshot(st);
  const got = await reconcile(c, me, now); if (got.length) { try { onRemote(got); } catch (e) { console.error(e); } now = snapshot(st); }
  if (THJ(role) && myId === selfId) localStorage.setItem(MODE_KEY, st.mode);
  const diff = Object.keys(now.row).filter(k => now.row[k] !== synced.row[k]);
  if (diff.length) {
    ok(await c.from('idkendur').update({ ...Object.fromEntries(diff.map(k => [k, JSON.parse(now.row[k])])), uppfaert: new Date().toISOString() }).eq('id', myId));
    synced.row = now.row;
  }
  for (const s of me.sessions) {
    const j = now.lot.get(s.id); if (synced.lot.get(s.id) === j) continue;
    ok(await c.from('lotur').upsert({ idkandi_id: myId, id: s.id, dags: s.date, gogn: JSON.parse(j), uppfaert: new Date().toISOString() }));
    synced.lot.set(s.id, j);
    if (s.media?.length) { const owner = myId; queueUp(() => uploadMedia(c, s, owner), s).then(() => { tidied = 0; return tidyMedia(st); }).catch(e => console.error(e)); }   // æfingin er vistuð á undan myndböndunum
  }
  for (const [id, j] of [...synced.lot]) {
    if (now.lot.has(id)) continue;
    ok(await c.from('lotur').delete().eq('idkandi_id', myId).eq('id', id));
    const files = (JSON.parse(j).media || []).flatMap(m => pathsOf(myId, m));
    if (files.length) await c.storage.from(BUCKET).remove(files);
    synced.lot.delete(id);
  }
  if (THJ(role)) for (const a of st.athletes) for (const s of a.sessions) {
    const k = a.id + '|' + s.id, j = now.fb.get(k);
    if (synced.fb.get(k) === j || (!s.coach && s.seen !== true && !s.gr)) continue;
    const was = JSON.parse(synced.fb.get(k) || '[null]'), fresh = was[0] !== (s.coach?.text || null) || JSON.stringify(was[2] || null) !== JSON.stringify(s.gr || null);   // nýr eða breyttur texti: iðkandinn á eftir að lesa hann
    ok(await c.from('endurgjof').upsert({ idkandi_id: a.id, lota_id: s.id, texti: s.coach?.text || null, greining: s.gr || null, sed: s.seen === true, uppfaert: new Date().toISOString(), ...(fresh ? { lesid: null } : {}) }));
    synced.fb.set(k, j);
  }
}
let timer = null, running = Promise.resolve(), aftur = null, tilraunir = 0, sidast = null, bidur = false, igangi = 0;
const run = st => { bidur = false; igangi++; running = running.then(() => sync(st)).then(() => { if (tilraunir) onState(false); tilraunir = 0; clearTimeout(aftur); }).catch(e => {
  console.error(e); if (!tilraunir) { onError(e); onState(true); }   // vistun sem bregst er reynd aftur þar til hún tekst (21.12.2026): eftir 15 sek, 30 sek ... mest 2 mín á milli, og um leið og netið kemur aftur
  tilraunir++; clearTimeout(aftur); aftur = setTimeout(() => push(st), Math.min(15000 * tilraunir, 120000)); }).finally(() => { igangi--; }); };
export function push(st) {             // kallað við hverja breytingu; sendir upp eftir stutta bið
  clearTimeout(timer); sidast = st; bidur = true;
  timer = setTimeout(() => run(st), 700);
}
export const pending = () => bidur || igangi > 0 || tilraunir > 0;   // er eitthvað óvistað eða á leiðinni?
export function flush() { if (bidur && sidast) { clearTimeout(timer); run(sidast); } }   // appið fer af skjánum: senda strax það sem beið
export function retryNow() { if (sidast && tilraunir && !bidur) push(sidast); }
// Appið kemur aftur á skjáinn: sækja það sem breyttist á netinu á meðan (nýtt prógram, max-tala úr öðru tæki), án þess að endurhlaða.
// Æfingar iðkandans sem voru skráðar eða lagaðar í öðru tæki (síðustu 60 dagar). Aðeins bætt við og uppfært það sem er ósnert í þessu tæki; engu er eytt.
async function nyjarLotur(c, me, now) {
  const fra = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10), rows = ok(await c.from('lotur').select('id,dags,gogn').eq('idkandi_id', myId).gte('dags', fra)), nyt = [];
  for (const l of rows) {
    const s = { ...l.gogn, id: l.id, date: l.dags }, i = me.sessions.findIndex(x => x.id === l.id), var_ = synced.lot.get(l.id);
    if (i < 0 ? var_ != null : now.lot.get(l.id) !== var_ || canon(JSON.parse(var_)) === canon(strip(s))) continue;   // eytt eða breytt hér, eða eins og það var
    nyt.push([i, s]);
  }
  if (!nyt.length) return null;
  const fb = new Map(ok(await c.from('endurgjof').select('*').eq('idkandi_id', myId).in('lota_id', nyt.map(x => x[1].id))).map(f => [f.lota_id, f]));
  for (const [i, s] of nyt) {
    const f = fb.get(s.id); if (f) { s.seen = f.sed; if (f.greining && Object.keys(f.greining).length) s.gr = f.greining; if (f.texti) s.coach = { text: f.texti, date: f.uppfaert.slice(0, 10), read: f.lesid || null, by: f.hofundur_nafn || null }; }
    if (i < 0) me.sessions.push(s); else me.sessions[i] = s;
    synced.lot.set(s.id, JSON.stringify(strip(s))); synced.fb.set(myId + '|' + s.id, fbOf(s));
  }
  return nyt.some(x => x[0] < 0) ? 'lotur' : 'lotur-lagad';   // nýjar æfingar eða aðeins lagfærðar
}
export function refresh(st) {
  if (!synced || !myId || pending()) return;
  igangi++; running = running.then(async () => { const c = await client(), me = st.athletes.find(a => a.id === myId), got = await reconcile(c, me, snapshot(st));
    try { const k = await nyjarLotur(c, me, snapshot(st)); if (k) got.push(k); } catch (e) { console.error(e); }
    if (got.length) { onRemote(got); push(st); } }).catch(e => console.error(e)).finally(() => { igangi--; });
}
if (typeof window !== 'undefined') window.addEventListener('online', retryNow);

// Tiltekt í geymslunni (ákvörðun Eiðs 15.12.2026). Myndbönd úr lyftingaæfingum: beðið um flutning á Drive þjálfara og eytt héðan þegar hann er staðfestur.
// Myndir og myndbönd af skjá hjólsins og töflumyndir sem æfing var lesin af: eytt 7 dögum eftir æfinguna. Gagnagrunnurinn ræður hvort eyða má (midill_eyda).
async function tidyMedia(st) {
  if (Date.now() - tidied < 6e5) return; tidied = Date.now();
  const c = await client(), ago = t => Date.now() - new Date(t).getTime();
  const cut = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  for (const a of role === 'thjalfari' ? st.athletes : st.athletes.filter(x => x.id === selfId)) for (const s of a.sessions) for (const m of s.media || []) {   // aðeins A tekur til hjá öðrum: gagnagrunnurinn hafnar B hvort eð er
    try {
      const row = stada.get(m.id), vid = m.kind === 'video' && !/-s$/.test(m.id), text = !vid && (!!s.cond || /-s$/.test(m.id)), paths = pathsOf(a.id, m);
      if (row?.eytt && ago(row.eytt) > 2 * 864e5) continue;
      const drop = async () => {
        if (!ok(await c.rpc('midill_eyda', { p_idkandi: a.id, p_lota: s.id, p_midill: m.id }))) return;
        const r = await c.storage.from(BUCKET).remove(paths); if (r.error) throw r.error;
        stada.set(m.id, { ...(row || { midill: m.id, tegund: 'texti' }), eytt: row?.eytt || new Date().toISOString() });
      };
      if (text) { if (s.date >= '2026-12-15' && s.date <= cut) await drop(); }
      else if (vid) {
        if (row?.tegund === 'texti') continue;   // eldra: þegar eytt eftir 7 daga
        if (row?.flutt) { if (ago(row.flutt) > 36e5) await drop(); }
        else if (!row || ago(row.bedid) > 5 * 864e5) {   // slóðin gildir í viku; beðið aftur ef ekkert gerðist í 5 daga
          const u = await c.storage.from(BUCKET).createSignedUrls(paths, 7 * 86400); if (u.error || !u.data?.length || u.data.some(x => x.error || !x.signedUrl)) continue;   // ekki komið upp enn
          const up = m.ex ? s.upp?.[m.ex] : null;   // flokkur ræður möppu á Drive: Lyftingar › Upptökur › Banki | Greining | Þol | Aukaprógröm
          const [flokkur, heiti] = s.cond ? ['thol', s.condId || 'thol'] : s.aux ? ['auka', [s.auxId, m.ex].filter(Boolean).join('_')]
            : up ? [up.t === 'banki' ? 'banki' : 'greining', m.ex + (up.t !== 'banki' && up.pct ? `_${up.pct}%` : '')]
            : ['annad', [m.ex || s.title || 'Lyftingar', m.text].filter(Boolean).join(' – ')];
          if (ok(await c.rpc('midill_a_drive', { p_idkandi: a.id, p_lota: s.id, p_midill: m.id, p_slod: u.data[0].signedUrl, p_heiti: heiti, p_flokkur: flokkur, ...(m.bitar ? { p_bitar: u.data.map(x => x.signedUrl) } : {}) }))) stada.set(m.id, { midill: m.id, tegund: 'drive', bedid: new Date().toISOString() });
        }
      }
    } catch (e) { console.error(e); }
  }
}

// Mynd eða myndband sem er ekki til í þessu tæki: sótt úr lokuðu geymslunni.
export async function fetchMedia(id, st) {
  if (stada.get(id)?.eytt) return null;
  if (st.athletes.some(a => a.sessions.some(s => s.media?.some(m => m.id === id && m.bitar)))) return null;   // í bútum: horft á það á Drive
  const owner = st.athletes.find(a => a.sessions.some(s => s.media?.some(m => m.id === id)))?.id || myId;
  const r = await (await client()).storage.from(BUCKET).download(`${owner}/${id}`);
  if (r.error) return null;
  mediaPut(id, r.data).catch(() => {});
  return r.data;
}
