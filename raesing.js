// Ræsing appsins. Var áður innbyggð í index.html; flutt í eigin skrá 27.12.2026 svo öryggisreglan (CSP) í index.html geti bannað innbyggðar skriftur.
// Sækir nýjustu útgáfu í hvert sinn sem appið er opnað: vafrinn spyr þjóninn hvort skrárnar hafi breyst
// í stað þess að nota allt að 10 mínútna gamalt afrit. Án nets er afritið í vafranum notað.
const skrar = ['app.js', 'sky.js', 'data.js', 'stillingar.js', 'styles.css'];
await Promise.all(skrar.map(f => fetch(f, { cache: 'no-cache' }).catch(() => null)));
await new Promise(buid => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'styles.css'; l.onload = l.onerror = buid; document.head.append(l); });
// Varaskjár (21.12.2026): ef appið opnast ekki (villa í ræsingu eða ekkert net) sést það, með hnappi til að reyna aftur, í stað auðs blaðs.
const vara = () => { const v = document.querySelector('#view'); if (v.childElementCount || document.querySelector('#top').childElementCount) return;
  v.innerHTML = '<div style="padding:56px 24px;text-align:center;font-family:Archivo,system-ui,sans-serif"><p style="font-weight:800;font-size:1.15rem;margin:0 0 8px">Appið náði ekki að opnast</p><p style="margin:0 0 20px">Athugaðu netið og reyndu aftur.</p><button type="button" id="varareyna" style="font:inherit;font-weight:700;padding:12px 22px;border-radius:999px;border:0;background:#1d1d1b;color:#f4f1ea">Reyna aftur</button></div>';
  document.querySelector('#varareyna').addEventListener('click', () => location.reload()); };
setTimeout(vara, 20000);
try { await import('./app.js'); } catch (e) { console.error(e); vara(); }
