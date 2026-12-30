// Rammi utan um tengslakort (30.12.2026). Appið opnar þessa síðu í lokuðum ramma (sandbox án allow-same-origin) og sendir henni kortið
// sem texta. Kortið kemur af Drive og er ein HTML-skrá með eigin skriftu. Síðan hefur eigin öryggisreglu sem leyfir skriftu úr blob:,
// svo regla appsins sjálfs er óbreytt. Ramminn kemst hvorki í innskráningu né gögn appsins og nær ekki út á netið.
(() => {
  let buid = false;
  const haed = () => { const b = document.body, s = getComputedStyle(b); parent.postMessage({ kort: 'haed', h: Math.ceil(b.getBoundingClientRect().height + parseFloat(s.marginTop) + parseFloat(s.marginBottom)) }, '*'); };
  addEventListener('message', e => {
    if (e.source !== parent || buid || !e.data || e.data.kort !== 'efni' || typeof e.data.html !== 'string') return;
    buid = true;
    const d = new DOMParser().parseFromString(e.data.html, 'text/html');
    const skriftur = [...d.querySelectorAll('script')].map(s => { s.remove(); return s.src ? '' : s.textContent; }).filter(Boolean);
    d.querySelectorAll('meta, base, link, iframe, object, embed').forEach(x => x.remove());
    if (d.documentElement.lang) document.documentElement.lang = d.documentElement.lang;
    d.head.querySelectorAll('style').forEach(s => document.head.appendChild(document.importNode(s, true)));
    document.body.className = d.body.className;
    document.body.replaceChildren(...[...d.body.childNodes].map(n => document.importNode(n, true)));
    const keyra = i => {
      if (i >= skriftur.length) return haed();
      const u = URL.createObjectURL(new Blob([skriftur[i]], { type: 'text/javascript' })), s = document.createElement('script');
      s.onload = s.onerror = () => { URL.revokeObjectURL(u); keyra(i + 1); };
      s.src = u; document.body.appendChild(s);
    };
    keyra(0);
    try { new ResizeObserver(haed).observe(document.body); } catch (x) {}
    addEventListener('load', haed); addEventListener('resize', haed);
  });
  parent.postMessage({ kort: 'tilbuid' }, '*');
})();
