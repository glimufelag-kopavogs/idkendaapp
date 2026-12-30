// Tengslakort K guard og matrix (strákaútgáfa, 30.12.2026). Skriftan er orðrétt úr KGuard_Matrix_tengslakort_idkendur.html á Drive; hún er í eigin skrá því öryggisregla appsins leyfir ekki innbyggðar skriftur.
const H=34;
const N=[
["cg","Closed guard",40,10,160,"inn",1,"","Þekkt staða. Ógn á efri líkama (armbar, triangle) neyðir hann til að verja búkinn, og þá gefur hann fæturna."],
["cs","Collar sleeve",260,10,160,"inn",1,"","Fjögur frames: fætur á öxlum, kragi og ermi. Hér byrja scissor sweep, setup 2 og jafnvægisdrílarnir."],
["sit","Hann situr á rassi",480,10,160,"inn",0,"4.5 · lota 53","Dead feet: ekkert gat milli neðri og efri hluta fótar, svo það þarf aðra innkomu en wedgie grip."],
["ogn","Ógn: olnbogi út",40,80,116,"inn",1,"1.1, 1.9 · lota 1–2","Toga olnbogann frá líkamanum. Hann verður að mold-a hann aftur, og til þess setur hann þyngdina á fæturna. „I do one, they give me the other.“"],
["hunch","Hunch → hæll fer",161,80,116,"inn",1,"1.9–1.10 · lota 2","Ýtt aftur → hann kryppar bakið → olnboginn losnar → hann posture-ar upp til að tengja hann → hællinn fer undan rassi og fóturinn er í tveimur hlutum. Gikkurinn að underhook."],
["scis","Scissor sweep",282,80,116,"inn",1,"1.3, 1.5 · lota 22, 24","Regla 1: ekkert út fyrir rassinn og olnboginn molded → hann fellur til hliðar."],
["drag","Collar drag",403,80,116,"inn",1,"1.4, 1.6 · lota 23, 25","Regla 2a: hann ver scissor með því að opna hnén → hann vantar stoð fram → draga kragann niður."],
["aftur","Ýta aftur",524,80,116,"inn",1,"1.4, 1.7 · lota 23, 26","Regla 2b: hann ver scissor með hælana út fyrir rass → loka hnjánum og ýta kraganum aftur."],
["s1","Setup 1: wedgie",40,150,116,"inn",0,"4.1 · lota 49–50","Úr closed guard gegn live feet: láta hann rísa og ýta honum aftur fyrir hæla. Hann kemur fram á hnén til að detta ekki og gatið opnast fyrir wedgie grip."],
["s2","Setup 2: olnbogi",161,150,116,"inn",1,"4.2 · lota 4","Úr collar sleeve: toga olnbogann út → hann rís á hnén → hip escape á horn → underhook. Höfuðið hans fer fram fyrir hnén."],
["s3","Setup 3: opna hné",282,150,116,"inn",0,"4.3 · lota 51","Hann situr aftur: olnbogi opnar hnéð og hnéð tekur svo við af olnboganum. Hann verður að velja: hunch (triangle/omoplata) eða posture (underhook)."],
["s4","Setup 4: scissor",403,150,116,"inn",0,"4.4 · lota 52","Hann lokar hnjánum gegn setup 3 → loka þeim meira → scissor sweep. Vörnin hans (opna hné og pósta) skilar K guard."],
["s5","Dead feet: hné",524,150,116,"inn",0,"4.5 · lota 53","Ekkert gat: grípa um hnéð og ýta honum aftur (sweep-ógn). Hann verður að opna hnén og taka þyngdina af rassinum."],
["tri","Triangle / omoplata",40,220,160,"inn",1,"","Hinn heimurinn. Ver hann fæturna opnast olnboginn og triangle/omoplata kemur. Ver hann þær kemur fóturinn."],
["ug","Underhook á fæti",260,220,160,"kg",1,"2.2 · lota 1","Markmiðið: fingur inn í hnésbótina, svo allur handleggurinn. Gengur aðeins þegar fóturinn er ekki molded."],
["kg","K guard staðan",480,220,160,"kg",1,"2.3–2.5 · lota 3, 30–32","Fort fyrst: horn á mjöðm, sköflungur grafinn á ASIS, aftari fótur á handarkrika eða krókur á öxl. ASIS-frame-ið stöðvar backstep."],
["spine","Kriki eða háls",40,290,160,"kg",0,"2.7 · lota 34","Spine manipulation. Opinn handarkriki → ýta undir hann. Lokaður → hálsinn hreyfist → ýta hálsinum. Annað virkar alltaf."],
["thy","Þyngd á aftari fót",260,290,160,"kg",0,"2.6 · lota 33","Digital scale: þegar hryggurinn færist fer þyngdin á aftari fótinn og fremri fóturinn (sá underhook-aði) verður léttur."],
["lesa","Lesa fót + þyngd",480,290,160,"kg",0,"2.9, 3.5–3.8 · lota 36, 44–48","Þrjár fótategundir og tveir þyngdarheimar. Þyngd á rassi → hnéð fyrst. Þyngd á hné → hæll eða tær fyrst."],
["live1","Live: ýta á tær",40,360,116,"kg",0,"2.10 · lota 37","Krókurinn ýtir mjöðminni aftur → öll þyngd á tærnar → hnéð lyftist → moka því á öxlina."],
["live2","Live: hæll fyrst",161,360,116,"kg",0,"2.11 · lota 38","Hnéð þungt → hæll að rassi fyrst (mold-ar fótinn) → svo kemur hnéð upp."],
["dead1","Dead: hné létt",282,360,116,"kg",0,"3.1 · lota 40","Hann situr á rassi, hnéð er létt → lyfta hnénu og setja öxlina undir strax."],
["dead2","Dead: snúa tám",403,360,116,"kg",0,"3.2 · lota 41","Þyngd fram á hné → grípa hælinn, framhandleggur sem vogarstöng, snúa tánum rólega → fóturinn verður side/live."],
["side","Side → dead/live",524,360,116,"kg",0,"3.3–3.4 · lota 42–43","Þyngd á rassi = vinna eins og dead foot. Þyngd á hné = snúa hælnum og breyta í live foot."],
["fot","Fótur á líkama · wedge",200,430,280,"kg",0,"2.8 · lota 35","Hné á öxl, two-on-one á neðri hluta, innra hnéð fleygar undir. Fóturinn kemst ekki aftur niður. Héðan: sweep eða matrix."],
["h1h2","Tveir heimar viðbragða",40,510,280,"sw2",0,"5.2 · lota 56","Hann ver K guard á tvo vegu: búkur fram og sprawl (heimur 1), eða posture og deadlift (heimur 2)."],
["snua","Snúa að hæl, ekki tám",360,510,280,"mx",1,"6.1–6.2 · lota 5","Eina markmið matrix. Chop-a tærnar í eina átt (eins og í DLR) svo hryggurinn hans fer úr línu og hann getur ekki snúið að þér."],
["h1","Heimur 1: fram",40,580,135,"sw2",0,"5.3 · lota 57","Hann leggst fram og stillir hrygginn í línu við þinn. Þyngdin er á búknum, svo fóturinn léttist þegar honum er hlaðið til hliðar."],
["h2","Heimur 2: deadlift",185,580,135,"sw2",0,"5.6 · lota 60","Hann posture-ar og setur þyngd á fæturna. Hælinn fer af ASIS og passhætta myndast."],
["upp","Uppsetning",360,580,135,"mx",1,"6.4 · lota 7, 16","Gable grip → fótur tekur við í hnésbót → buxnagrip lófi upp → chop á tær → hnefi á ASIS."],
["io","Inside → outside",505,580,135,"mx",1,"6.5 · lota 6","Underhook er góð stjórn en lokar á hinn fótinn. Til að ná bakinu fer höndin út fyrir legginn."],
["pil","Pillow grip",40,650,135,"sw2",0,"5.3–5.4 · lota 57–58","Hné undir úlnliðinn sem heldur gripinu, knees to chest, öxl í gólf, hlaða til hliðar. Armpit- og háls-útgáfur."],
["arm","Arm-in sweep",185,650,135,"sw2",0,"5.6 · lota 60","Anchoring: fara á öxlina að honum, sköflungur sem slá, grípa ermi innri handar, líta frá honum → sweep."],
["hk1","Hook leið 1",360,650,135,"mx",1,"6.6 · lota 8","Aftari fótur krækir aftari legginn og togar rassinn að þér → hnéð snýst inn og tærnar fara inn."],
["hk2","Hook leið 2",505,650,135,"mx",1,"6.7 · lota 9","Þegar leið 1 er varin: stíga í gólf og ganga hringinn á öxlinni þar til þú snýrð að rassinum. Hreyfir þig, ekki hann."],
["yfir","Fótur yfir höfuð",40,720,135,"sw2",0,"5.5 · lota 59","Hné yfir hálsinn í stað undir úlnliðinn. Armur inni → omoplata. Olnbogi grafinn → þyngd á háls, fóturinn opnast."],
["flank","Flanking",185,720,135,"sw2",0,"5.8 · lota 62","Armurinn utan seilingar: ganga í kringum fótinn á öxlinni og grípa tá eða hæl. Góð leið inn í matrix."],
["X","X: hnéð inn",360,720,280,"mx",1,"7.1 · lota 10","Seinni krókurinn utan á hnénu styrkir matrix hookið. X-ið lyftir og stýrir leggnum í öllu posting-trénu."],
["lyf","Ver sweep → lyfta",40,790,280,"sw2",0,"5.7 · lota 61","Ver hann sweepið setur hann þyngd fram á búkinn. Fæturnir léttast og þú lyftir fætinum beint aftur upp."],
["std","Stendur",360,790,135,"mx",1,"7.2 · lota 11","Póstar ekki: X lyftir, hönd út fyrir legginn aftan á lærið, grip um báðar mjaðmir → basic babybolo."],
["hne","Á hné → hæll út",505,790,135,"mx",1,"7.3 · lota 12","Olnboginn ýtir hælnum út fyrir rassinn svo hann getur ekki sest → split og bakið."],
["sop","Sópað → ofan á",40,860,280,"sw2",0,"5.6 · lota 60–64","Eftir sweep: koma ofan á, eða fara í fótalás eða underhook. Tappa snemma."],
["sest","Sest á hendur",360,860,135,"mx",1,"7.4 · lota 13","Hann notar hendurnar til að setjast → flytja alla þyngdina á hendurnar, setjast upp og klifra."],
["frm","Fremri hönd",505,860,135,"mx",1,"7.5 · lota 14","Póstar fremri hendi: eins og berimbolo. X-ið setur alla þyngd á póstinn, lófinn undir mjöðmina eins og bakki."],
["fl","Fótalás · hægt",40,930,280,"kg",0,"","Live foot 1 endar í innkomu í fótalás. Í keppni má aðeins beinn ökklalás (straight footlock). Alltaf hægt og með stjórn, tappa snemma."],
["bad","Báðar hendur",360,930,135,"mx",1,"8.1 · lota 17","Algengasta viðbragðið. Draga rassinn ofan á þig, mjaðmir við mjaðmir. Baráttan er höfuðið þitt á móti olnboganum hans."],
["aft","Aftari hönd",505,930,135,"mx",1,"8.5 · lota 19","Hann lokar hnénu og snertir hookið: merkið um að skipta um leið."],
["klif","Klifur · twister",360,1000,135,"mx",1,"8.2–8.4 · lota 17–18","Hnefagrip undir hné og olnbogi wedge-aður undir hann → klifra að fjær öxl. Twister aðeins sem millistöð, aldrei lokun."],
["duck","Duck under",505,1000,135,"mx",1,"8.5 · lota 19","Olnbogi aftur fyrir líkamann, technical stand-up, öxl við öxl (ekki olnboga) → bakið."],
["bak","Bakið",360,1070,280,"mx",1,"","Snúa að hælum, stjórna báðum mjöðmum, höfuðið yfir höfuð hans."]
];
const E=[
["cg","ogn","m","Ógn á efri líkama úr closed guard"],["cs","ogn","m","Ógn á efri líkama úr collar sleeve"],["cg","s1","m","Setup 1 byrjar í closed guard"],["cs","scis","m","Scissor sweep úr collar sleeve"],["cs","s2","m","Setup 2 byrjar í collar sleeve"],["sit","s5","m","Gegn dead feet þarf setup 5"],
["ogn","hunch","m","Hann ver olnbogann og kryppar bakið"],["ogn","tri","m","Ver hann ekki olnbogann kemur triangle/omoplata"],["hunch","ug","m","Hællinn fer undan rassi → hönd inn í hnésbót"],
["scis","drag","m","Vörn: opnar hnén → fellur fram"],["scis","aftur","m","Vörn: hælar út → fellur aftur"],
["s1","ug","m","Gatið opnast → underhook"],["s2","ug","m","Hann rís á hnén → underhook"],["s3","ug","m","Hann posture-ar → underhook"],["s3","tri","m","Hann kryppar → triangle/omoplata"],["s4","kg","m","„Every time you do a scissor sweep they give you the K guard“"],["s5","ug","m","Hann opnar hnén → underhook"],
["ug","kg","m","Underhook + frames = K guard staðan"],["kg","spine","m","Úr stöðunni: færa hrygginn"],["spine","thy","m","Hryggurinn færist → þyngd á aftari fót"],["thy","lesa","m","Léttur fótur → lesa hvernig hann stendur"],
["lesa","live1","m",""],["lesa","live2","m",""],["lesa","dead1","m",""],["lesa","dead2","m",""],["lesa","side","m",""],
["live1","fot","m","Hné á öxl → wedge"],["live2","fot","m","Hné á öxl → wedge"],["dead1","fot","m","Öxl undir hné → wedge"],["dead2","fot","m","Breytt í side/live → lyfta"],["side","fot","m","Breytt → lyfta"],
["fot","h1h2","m","Hann ver K guard á einn af tveimur vegum"],["fot","snua","m","Leggurinn ofan á þér er upphafsstaða matrix"],
["h1h2","h1","m",""],["h1h2","h2","m",""],["h1","pil","m","Svar við heimi 1"],["h1","yfir","m","Valkostur innan pillow-fjölskyldunnar"],["h2","arm","m","Svar við heimi 2"],["h2","flank","m","Armurinn utan seilingar"],
["arm","lyf","m","Hann ver sweepið"],["arm","sop","m","Sweepið tekst"],["live1","fl","m","Endastaða live foot 1"],
["snua","upp","m",""],["upp","hk1","m",""],["upp","hk2","m",""],["hk1","hk2","m","Leið 1 varin → leið 2"],["hk1","X","m",""],["hk2","X","m",""],["io","std","m","Höndin út fyrir legginn í basic babybolo"],
["X","std","m",""],["X","hne","m",""],["X","frm","m",""],["X","bad","m",""],["X","aft","m",""],["hne","sest","m","Mótleikur hans við 7.3"],
["std","bak","m",""],["hne","bak","m",""],["sest","bak","m",""],["frm","bak","m",""],["bad","klif","m","Hann lætur axlirnar falla"],["klif","bak","m",""],["aft","duck","m",""],["duck","bak","m",""],
["scis","s4","x","Setup 4 er sami scissor sweep og í lotu 24"],["drag","s3","x","Opin hné án stoðar fram = sama tripod og í setup 3"],["aftur","s1","x","Höfuð aftur fyrir hæla: sama jafnvægisregla og wedgie grip"],
["hunch","hne","x","Hæll undir rassi = getur sest, hæll út = getur það ekki. Sama regla úr V1 í babybolo"],
["tri","ug","x","Tveir heimar: ver hann annað gefur hann hitt"],["tri","yfir","x","Armur inni → omoplata úr pillow-fjölskyldunni"],
["spine","pil","x","Pillow grip hefur armpit- og háls-útgáfu, sama regla"],["spine","yfir","x","Kriki opinn = omoplata, olnbogi grafinn = háls"],
["thy","lyf","x","Digital scale: þyngd fram á búk = léttir fætur"],["thy","sest","x","Notar hann hendurnar → öll þyngdin þangað"],["thy","frm","x","Electric scale: þyngd á póstinn, léttir fætur"],["thy","bad","x","Þyngd á báðar hendur → X lyftir"],
["h1","h2","x","Heimarnir loka hvor öðrum: ver hann annan lendir hann í hinum"],["flank","snua","x","Flanking er góð leið inn í matrix"],["h1h2","snua","x","Ver hann sweep → matrix, ver hann matrix → sweep (lota 63, 67)"],
["kg","h2","x","Deadlift losar fótinn af ASIS: fort-ið er í hættu"],["lyf","fot","x","Lyftan skilar þér aftur í fót á líkama"],["pil","fot","x","Sweep-ógnin léttir fótinn → leggurinn á bringuna"],
["sit","dead1","x","Situr á rassi = dead feet = hnéð létt"],["s5","dead1","x","Sama lesning: rassinn í gólfi, hnéð létt"],["kg","upp","x","Fist á ASIS í matrix er sama frame og í K guard"],["fot","klif","x","Wedge: fleygja svo hann komist ekki niður, bæði á fæti og á öxl"]
];
const P=[
["Tveir heimar",["ogn","tri","ug","h1h2","h1","h2","spine","lyf"],"„I do one, they give me the other.“ Efri líkami á móti fótum, kriki á móti hálsi, rass á móti hnjám, heimur 1 á móti 2."],
["Molding",["hunch","scis","live2","hne","ug"],"Það sem er tengt líkamanum verður eitt stykki. Olnbogi við síðu, hæll undir rassi. Losnar það opnast leiðin."],
["Jafnvægi á hnjám",["scis","drag","aftur","s1","s2","s3","s5","hne","sest"],"Til hliðar, fram, aftur, og rass á móti hnjám. Sömu reglurnar keyra setups og babybolo."],
["Fort fyrst",["kg","h2","arm","upp"],"Stjórn fyrst, árás svo. Sterkustu frames: ASIS og handarkriki."],
["Kriki eða háls",["spine","pil","yfir","lesa"],"Opinn kriki → ýta undir. Lokaður → ýta hálsi. Sama í drílum, pillow grip og fót yfir höfuð."],
["Digital scale",["thy","live1","lyf","sest","frm","bad"],"Þyngdin fer þangað sem hann póstar. Þar sem hún er ekki er auðvelt að lyfta."],
["Wedge",["fot","live1","klif","tri"],"Fleygja svo að hann komist ekki aftur: fótur á líkama, olnbogi undir í klifri, olnbogi frá síðu í collar sleeve."],
["Limur tekur við",["upp","pil","yfir","s3"],"Fótur eða hné tekur við verki handar svo höndin losnar."],
["Horn, ekki square",["s1","s2","kg","scis","flank","hk1"],"Aldrei í línu við hrygginn hans. Hip escape, á mjöðm, á öxl."],
["Lesa, ekki þvinga",["lesa","h1h2","aft","std","hne","sest","frm","bad"],"Athugun fyrst, svo svar. Posting-tréð og heimarnir tveir eru ákvarðanatré."]
];
const DT={"cg": "", "cs": "", "tri": "", "sit": "2027-03-15", "ogn": "2026-11-09", "hunch": "2026-11-11", "scis": "2026-12-21", "drag": "2026-12-22", "aftur": "2026-12-22", "s1": "2027-03-01", "s2": "2026-11-16", "s3": "2027-03-08", "s4": "2027-03-10", "s5": "2027-03-15", "ug": "2026-11-09", "kg": "2026-11-13", "spine": "2027-01-13", "thy": "2027-01-11", "lesa": "2027-01-18", "live1": "2027-01-20", "live2": "2027-01-22", "dead1": "2027-01-27", "dead2": "2027-02-01", "side": "2027-02-03", "fot": "2027-01-15", "h1h2": "2027-03-24", "snua": "2026-11-18", "h1": "2027-03-31", "h2": "2027-04-12", "upp": "2026-11-23", "io": "2026-11-20", "pil": "2027-03-31", "arm": "2027-04-12", "hk1": "2026-11-25", "hk2": "2026-11-27", "yfir": "2027-04-07", "flank": "2027-04-19", "X": "2026-11-30", "lyf": "2027-04-14", "std": "2026-12-02", "hne": "2026-12-04", "sop": "2027-04-12", "sest": "2026-12-07", "frm": "2026-12-09", "fl": "2027-01-20", "bad": "2026-12-15", "aft": "2026-12-17", "klif": "2026-12-15", "duck": "2026-12-17", "bak": "2026-12-02"};const TODAY=new Date().toISOString().slice(0,10);
function fd(d){const [y,m,dd]=d.split('-');return (+dd)+'.'+(+m)+'.'}
const ns="http://www.w3.org/2000/svg",M={};N.forEach(n=>{const dt=DT[n[0]];const done=!dt||dt<=TODAY;M[n[0]]={id:n[0],l:n[1],x:n[2],y:n[3],w:n[4],g:n[5],d:done,s:dt?(done?'Kennt '+fd(dt):'Kemur '+fd(dt)):'Grunnur',t:n[8]}});
function pth(a,b){a=M[a];b=M[b];const ax=a.x+a.w/2,bx=b.x+b.w/2;
if(Math.abs(a.y-b.y)<5){const l=a.x<b.x;const x1=l?a.x+a.w:a.x,x2=l?b.x:b.x+b.w,y=a.y+H/2;return`M${x1} ${y} L${x2} ${y}`}
if(b.y>a.y){const y1=a.y+H,y2=b.y,m=(y1+y2)/2;return`M${ax} ${y1} C${ax} ${m} ${bx} ${m} ${bx} ${y2}`}
const cx=Math.max(8,Math.min(a.x,b.x)-30);return`M${a.x} ${a.y+H/2} C${cx} ${a.y+H/2} ${cx} ${b.y+H/2} ${b.x} ${b.y+H/2}`}
const eg=document.getElementById('eg'),ng=document.getElementById('ng');
E.forEach(e=>{const p=document.createElementNS(ns,'path');p.setAttribute('d',pth(e[0],e[1]));p.setAttribute('class','e'+(e[2]=='x'?' x':''));p.dataset.a=e[0];p.dataset.b=e[1];eg.appendChild(p)});
N.forEach(n=>{const o=M[n[0]],g=document.createElementNS(ns,'g');g.setAttribute('class','nd '+o.g);g.dataset.id=o.id;
const r=document.createElementNS(ns,'rect');r.setAttribute('x',o.x);r.setAttribute('y',o.y);r.setAttribute('width',o.w);r.setAttribute('height',H);r.setAttribute('rx',6);g.appendChild(r);
const t=document.createElementNS(ns,'text');t.setAttribute('x',o.x+o.w/2);t.setAttribute('y',o.y+H/2);t.textContent=o.l;g.appendChild(t);
if(o.d){const c=document.createElementNS(ns,'circle');c.setAttribute('cx',o.x+o.w-7);c.setAttribute('cy',o.y+7);c.setAttribute('r',3.5);c.setAttribute('fill','#1D9E75');g.appendChild(c)}
g.addEventListener('click',ev=>{ev.stopPropagation();sel(o.id)});ng.appendChild(g)});
const pn=document.getElementById('pn'),pnb=document.getElementById('pnb'),pnh=document.getElementById('pnh'),wrap=document.getElementById('wrap'),svg=document.getElementById('mm');
function reset(){document.querySelectorAll('.nd').forEach(g=>g.classList.remove('dim','hl'));document.querySelectorAll('path.e').forEach(p=>p.classList.remove('on','off'));document.querySelectorAll('.chip').forEach(c=>c.classList.remove('on'));pn.style.display='none'}
document.getElementById('pnx').addEventListener('click',e=>{e.stopPropagation();reset()});
function place(x,y){const maxX=Math.max(0,wrap.clientWidth-pn.offsetWidth),maxY=Math.max(0,wrap.clientHeight-40);pn.style.left=Math.min(Math.max(0,x),maxX)+'px';pn.style.top=Math.min(Math.max(0,y),maxY)+'px'}
function show(o,html){pnb.innerHTML=html;pn.style.display='block';const s=svg.clientWidth/680;
 if(o){let x=(o.x+o.w/2)*s-pn.offsetWidth/2;place(x,(o.y+H)*s+8)}else place(0,0)}
let dr=null;
pnh.addEventListener('pointerdown',e=>{if(e.target.id=='pnx')return;dr={sx:e.clientX,sy:e.clientY,x:pn.offsetLeft,y:pn.offsetTop};pnh.setPointerCapture(e.pointerId);pnh.classList.add('drag')});
pnh.addEventListener('pointermove',e=>{if(!dr)return;place(dr.x+e.clientX-dr.sx,dr.y+e.clientY-dr.sy)});
['pointerup','pointercancel'].forEach(t=>pnh.addEventListener(t,()=>{dr=null;pnh.classList.remove('drag')}));
pn.addEventListener('click',e=>e.stopPropagation());
function links(id){const li=[];E.forEach(e=>{if(e[0]==id||e[1]==id){const k=e[0]==id?e[1]:e[0];li.push((e[0]==id?'→ ':'← ')+M[k].l+(e[3]?': '+e[3]:'')+(e[2]=='x'?' (þvertenging)':''))}});return li}
function prin(id){return P.filter(p=>p[1].includes(id)).map(p=>p[0])}
function sel(id){reset();const o=M[id],nb=new Set([id]);
document.querySelectorAll('path.e').forEach(p=>{const a=p.dataset.a,b=p.dataset.b;if(a==id||b==id){p.classList.add('on');nb.add(a==id?b:a)}else p.classList.add('off')});
document.querySelectorAll('.nd').forEach(g=>{if(!nb.has(g.dataset.id))g.classList.add('dim');if(g.dataset.id==id)g.classList.add('hl')});
const pr=prin(id);
show(o,`<h4>${o.l}</h4><div class="src">${o.s}${pr.length?' · lögmál: '+pr.join(', '):''}</div>${o.t}<ul>${links(id).map(x=>'<li>'+x+'</li>').join('')}</ul>`)}
const ch=document.getElementById('chips');
P.forEach(p=>{const b=document.createElement('button');b.className='chip';b.textContent=p[0];b.onclick=e=>{e.stopPropagation();const was=b.classList.contains('on');reset();if(was)return;b.classList.add('on');
document.querySelectorAll('.nd').forEach(g=>{if(!p[1].includes(g.dataset.id))g.classList.add('dim');else g.classList.add('hl')});
document.querySelectorAll('path.e').forEach(e=>{if(p[1].includes(e.dataset.a)&&p[1].includes(e.dataset.b))e.classList.add('on');else e.classList.add('off')});
show(null,`<h4>${p[0]}</h4>${p[2]}<div class="src" style="margin-top:6px">Birtist í: ${p[1].map(x=>M[x].l).join(' · ')}</div>`)};ch.appendChild(b)});
svg.addEventListener('click',reset);
const G=[["inn","Innkoma"],["kg","K guard og fætur"],["sw2","Sweeps"],["mx","Matrix og bakið"]];
let h='<h2>Allir kassar og tengingar</h2><div class="s">'+document.querySelector('.foot').textContent+'</div>';G.forEach(g=>{h+='<h3>'+g[1]+'</h3>';N.filter(n=>n[5]==g[0]).forEach(n=>{const o=M[n[0]],pr=prin(o.id);h+=`<div class="it"><b>${o.l}</b> <span class="s">· ${o.s}${pr.length?' · '+pr.join(', '):''}</span><br>${o.t}<ul>${links(o.id).map(x=>'<li>'+x+'</li>').join('')}</ul></div>`})});
h+='<h3>Lögmálin</h3>';P.forEach(p=>{h+=`<div class="it"><b>${p[0]}</b>: ${p[2]} <span class="s">Birtist í: ${p[1].map(x=>M[x].l).join(' · ')}</span></div>`});
document.getElementById('listi').innerHTML=h;
