/*
  Сурет іздеу: Wikimedia Commons (негізгі) + Openverse (қосымша). Тек ашық лицензиялы суреттер.
  Қолдану: кез келген бетке <div class="pics" data-pics="x-ray tube"></div> қой, өзі толады.
  Іздеу сөзі ағылшынша болса жақсы табады. Сурет басылса, оның бастапқы беті ашылады (автор, лицензия сонда).
*/
(function () {
  const cache = new Map();
  const BAD = /\.(pdf|djvu|tiff?|webm|ogv|ogg|mp3|wav|stl)$/i;

  async function commons(q, n) {
    const u = 'https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({
      action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: q, gsrnamespace: '6',
      gsrlimit: String(n * 2), prop: 'imageinfo', iiprop: 'url|mime', iiurlwidth: '640',
    });
    const d = await fetch(u, { signal: AbortSignal.timeout(8000) }).then((r) => r.json());
    return Object.values((d.query && d.query.pages) || {})
      .sort((a, b) => (a.index || 0) - (b.index || 0))
      .map((p) => (p.imageinfo || [])[0])
      .filter((i) => i && i.thumburl && /^image\//.test(i.mime || '') && !BAD.test(i.url || ''))
      .map((i) => ({ src: i.thumburl, page: i.descriptionurl || i.url }));
  }
  async function openverse(q, n) {
    const u = 'https://api.openverse.org/v1/images/?' + new URLSearchParams({ q, page_size: String(n), mature: 'false' });
    const d = await fetch(u, { signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.json() : { results: [] }));
    return (d.results || []).filter((x) => x.thumbnail).map((x) => ({ src: x.thumbnail, page: x.foreign_landing_url || x.url }));
  }

  // [{src, page}]: алдымен Commons, жетпесе Openverse
  async function find(q, n = 6) {
    q = String(q || '').trim().slice(0, 80);
    if (!q) return [];
    const k = q.toLowerCase() + '|' + n;
    if (cache.has(k)) return cache.get(k);
    let out = await commons(q, n).catch(() => []);
    if (out.length < n) out = out.concat(await openverse(q, n - out.length).catch(() => []));
    out = out.filter((x) => /^https:\/\//.test(x.src) && /^https:\/\//.test(x.page)).slice(0, n);
    cache.set(k, out);
    return out;
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  async function fill(el) {
    if (el.dataset.picsDone) return;
    el.dataset.picsDone = '1';
    const n = Math.max(1, Math.min(8, parseInt(el.dataset.picsN, 10) || 4));
    el.classList.add('is-loading');
    const list = await find(el.dataset.pics, n);
    el.classList.remove('is-loading');
    if (!list.length) { el.innerHTML = '<p class="pics-none">Сурет табылмады</p>'; return; }
    el.innerHTML = list.map((x) => `<a href="${esc(x.page)}" target="_blank" rel="noopener noreferrer"><img src="${esc(x.src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></a>`).join('');
    // Ашылмаған суретті жасырамыз (hotlink тыйымы, жойылған файл)
    el.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => img.parentElement.remove(), { once: true }));
  }
  function scan(root) { (root.querySelectorAll ? root : document).querySelectorAll('[data-pics]:not([data-pics-done])').forEach(fill); }

  window.groowinPics = { find, fill, scan };
  new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.nodeType === 1) { if (n.matches('[data-pics]')) fill(n); scan(n); } })))
    .observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState !== 'loading') scan(document); else document.addEventListener('DOMContentLoaded', () => scan(document));
})();
