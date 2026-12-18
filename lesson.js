/*
  Сабақ режимі: зертхана үлкен экранда, жанында QR-код.
  Оқушылар QR-ды сканерлеп, сол бетті өз телефонынан ашады.
  Ашу: lesson.html?u=<сілтеме>&t=<атауы>&p=<жоба id>
*/
(function () {
  const $ = (id) => document.getElementById(id);
  const q = new URLSearchParams(location.search);
  const url = q.get('u') || '';
  const projects = window.GROOWIN_PROJECTS || [];
  const p = projects.find((x) => x.id === q.get('p'));
  const title = q.get('t') || (p && p.title) || 'Зертхана';

  // Тек Groowin беттері
  let ok = false;
  try { ok = new URL(url).hostname === 'groowin.github.io'; } catch (e) {}
  if (!ok) { location.replace('./'); return; }

  document.title = 'Сабақ: ' + title;
  $('title').textContent = title;
  $('project').textContent = p ? p.title : 'Groowin';
  $('qr-big-title').textContent = title;
  if (p) $('art').innerHTML = window.groowinArt(p.icon, p.title, p.color);
  $('frame').src = url;

  function qrSvg(text) {
    const qr = window.qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" role="img" aria-label="QR: ${title.replace(/"/g, '')}"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#111"/></svg>`;
  }
  $('qr').innerHTML = qrSvg(url);
  $('qr-lg').innerHTML = $('qr').innerHTML;

  $('qr-open').addEventListener('click', () => { $('qr-big').hidden = false; });
  $('qr-big').addEventListener('click', () => { $('qr-big').hidden = true; });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') $('qr-big').hidden = true;
    if (e.key.toLowerCase() === 'q' && !e.ctrlKey && !e.metaKey) $('qr-big').hidden = !$('qr-big').hidden;
  });

  $('full').addEventListener('click', () => {
    const el = $('frame');
    (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el);
  });

  $('copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(url); $('copy').textContent = 'Көшірілді'; }
    catch (e) { $('copy').textContent = 'Көшіру мүмкін болмады'; }
    setTimeout(() => { $('copy').textContent = 'Сілтемені көшіру'; }, 2000);
  });

  // Тарихта бар болса, артқа қайтамыз (хабтың күйі сақталады)
  $('back').addEventListener('click', (e) => {
    if (document.referrer && new URL(document.referrer).pathname === location.pathname.replace(/lesson\.html$/, '')) {
      e.preventDefault();
      history.back();
    }
  });
})();
