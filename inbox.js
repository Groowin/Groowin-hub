/*
  Қоңырау ішіндегі хабарламалар және «неге келмей жатыр» тексеруі.

  Android қосымшасы жіберген әр хабарламаның мәтіні Inbox.kt-де сақталады, осында көрсетіледі.
  Хабарландыруды басқанда #inbox=<id> келеді: қоңырау сол жазбасымен ашылады.
  Тексеру (Wake.kt → notifHealth): рұқсат, батарея, автоқосылу, уақыт белдеуі, соңғы дабылдар күнделігі.
*/
(function () {
  const A = window.GroowinApp && window.GroowinApp.inbox ? window.GroowinApp : null;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const json = (f, d) => { try { return JSON.parse(f()) ?? d; } catch (e) { return d; } };
  const TEST = 'groowin-ntest';
  const WEEK = 7 * 864e5;
  const KZ = /^Asia\/(Almaty|Qyzylorda|Qostanay|Aqtobe|Aqtau|Atyrau|Oral)$/;
  const GO = /^(#(plan|evening|maestro)|#(routine|job)=[\w.-]+|english\/)$/;
  const PAGE = 12;
  const months = ['қаңтар', 'ақпан', 'наурыз', 'сәуір', 'мамыр', 'маусым', 'шілде', 'тамыз', 'қыркүйек', 'қазан', 'қараша', 'желтоқсан'];
  const clock = (t) => new Date(t).toTimeString().slice(0, 5);
  function when(t) {
    const d = new Date(t), n = new Date(), y = new Date(); y.setDate(y.getDate() - 1);
    const day = d.toDateString() === n.toDateString() ? 'Бүгін' : d.toDateString() === y.toDateString() ? 'Кеше' : `${d.getDate()} ${months[d.getMonth()]}`;
    return `${day}, ${clock(t)}`;
  }

  /* ---------- Хабарламалар ---------- */

  const items = () => (A ? json(() => A.inbox(), []) : []);
  let limit = PAGE;

  function render(target) {
    const box = document.getElementById('inbox');
    if (!box) return;
    if (!A) { box.innerHTML = ''; return; }
    const list = items();
    if (target) { const k = list.findIndex((x) => x.id === target); if (k >= limit) limit = k + 1; }
    box.innerHTML = (health.steps().length ? '<p class="inbox-warn">Телефон хабарламаны тоқтатып қалуы мүмкін. <button type="button" class="conn-link" data-health>Баптауды тексеру</button></p>' : '') +
      (list.length ? `<ul class="inbox-list">${list.slice(0, limit).map((x) => `
        <li class="inbox-item${x.id === target ? ' is-target' : ''}" data-id="${esc(x.id)}">
          <div class="inbox-top"><b>${esc(x.title)}</b>${x.seen ? '' : '<span class="flag">Жаңа</span>'}</div>
          <time datetime="${esc(new Date(x.at).toISOString())}">${when(x.at)}</time>
          ${x.links && x.links.length
            ? `<ul class="inbox-links">${x.links.filter((l) => /^https:\/\//.test(l.u)).map((l) => `<li><a href="${esc(l.u)}" target="_blank" rel="noopener">${esc(l.t)}<small>${esc(l.s || '')}</small></a></li>`).join('')}</ul>`
            : `<p>${esc(x.text)}</p>`}
          ${GO.test(x.go || '') ? `<button type="button" class="conn-btn" data-inbox-go="${esc(x.go)}">Ашу</button>` : ''}
        </li>`).join('')}</ul>
        <div class="inbox-acts">${list.length > limit ? '<button type="button" class="conn-btn" data-inbox-more>Тағы көрсету</button>' : ''}<button type="button" class="conn-btn" data-inbox-clear>Тазалау</button></div>`
        : '<p class="inbox-empty">Әзірге бос. Таңғы шолу, күнделікті істер мен ескертулердің мәтіні осында сақталады.</p>');
    const el = target && box.querySelector('.is-target');
    if (el) el.scrollIntoView({ block: 'center' });
  }

  function hash() {
    const m = /^#inbox=([\w.-]+)$/.exec(location.hash);
    if (!m) return;
    history.replaceState(null, '', location.pathname + location.search);
    if (window.groowinBell) window.groowinBell.open(m[1]);
  }

  /* ---------- Неге келмей жатыр ---------- */

  const health = {
    read: () => (A && A.notifHealth ? json(() => A.notifHealth(), null) : null),
    test: () => json(() => localStorage.getItem(TEST), null),
    /** Сынақтың нәтижесі: wait | ok | miss | block | null */
    result(h) {
      const t = this.test();
      if (!t) return null;
      const e = (h.log || []).find((x) => x.k === 'a:test' && x.at === t.at);
      return { at: t.at, s: e ? (e.s === 'late' ? 'miss' : e.s) : Date.now() < t.at + 9e4 ? 'wait' : 'miss' };
    },
    missed: (h) => (h.log || []).filter((x) => x.s === 'miss' && x.k !== 'a:test' && x.at > Date.now() - WEEK),
    /** Қолданушы жасауы керек қадамдар: [баптау, мәтін, батырма] */
    steps(h = this.read()) {
      if (!h) return [];
      const out = [];
      // Автоқосылудың күйін оқу мүмкін емес. Дәлел: соңғы келмей қалғаннан кейін кемі үш нақты дабыл уақытында жетсе.
      // Бір минуттық сынақ дәлел емес: қосымша ол кезде әлі жадта тұруы мүмкін
      const real = (h.log || []).filter((x) => x.k !== 'a:test').sort((a, b) => b.at - a.at);
      const miss = real.findIndex((x) => x.s !== 'ok');
      const proven = (miss < 0 ? real.length : miss) >= 3;
      if (!h.notif) out.push(['notif', 'Хабарландыруға рұқсат берілмеген', 'Рұқсат']);
      else if (h.off && h.off.length) out.push(['notif', `Телефон баптауында өшіп тұр: ${h.off.join(', ')}`, 'Қосу']);
      if (!h.exact) out.push(['exact', 'Дәл уақыттағы дабылға рұқсат жоқ, хабарлама кешігеді', 'Рұқсат']);
      if (!h.power || h.limited || (h.xiaomi && !proven)) out.push(['battery', h.power && !h.limited ? 'Батарея: Groowin-ге «Шектеусіз» таңда' : 'Батарея үнемдегіш Groowin-ді тоқтатуы мүмкін', h.power && !h.limited ? 'Ашу' : 'Рұқсат']);
      if (h.xiaomi && !proven) out.push(['autostart', 'Автоқосылу (Автозапуск): тізімнен Groowin-ді қос. Онсыз Xiaomi дабылды өшіріп тастайды', 'Ашу']);
      return out;
    },
    zone(h) {
      const n = h.tzMin / 60, u = `UTC${n >= 0 ? '+' : ''}${n}`;
      if (KZ.test(h.tz) && h.tzMin !== 300) return { bad: true, text: `Телефон белдеуі ${u}, Қазақстанда UTC+5 болуы керек. Баптау → Күн мен уақыт бөлімінен түзет` };
      if (h.tzMin !== -new Date().getTimezoneOffset()) return { bad: true, text: `Телефон белдеуі ${u}, ал браузердікі басқа. Android System WebView қосымшасын жаңарт` };
      return { bad: false, text: `Уақыт телефон сағатымен жүреді: ${u}` };
    },
  };

  /** Профильдегі «Хабарландыру» жолы. Ескі қосымшада null */
  function row(icon) {
    const h = health.read();
    if (!h) return null;
    const steps = health.steps(h), z = health.zone(h), r = health.result(h), miss = health.missed(h).length;
    const tests = !r ? 'Сынақты бас, Groowin-ді соңғы қосымшалар тізімінен сырғытып жап та, экранды өшір. Бір минуттан кейін хабарлама келуі керек.'
      : r.s === 'wait' ? `Groowin-ді соңғы қосымшалар тізімінен сырғытып жап та, экранды өшір. Хабарлама ${clock(r.at)}-де келуі керек.`
      : r.s === 'ok' ? `Сынақ ${when(r.at)}: хабарлама уақытында келді.`
      : r.s === 'block' ? `Сынақ ${when(r.at)}: дабыл келді, бірақ хабарландыруға рұқсат жоқ.`
      : `Сынақ ${when(r.at)}: уақытында келмеді. Телефон Groowin-ді фонда тоқтатқан.`;
    return `<li class="conn-row conn-health"><span class="conn-ic">${icon}</span>
      <span class="conn-txt"><b>Хабарландыру</b><small>${steps.length ? 'Уақытында келуі үшін мына баптауларды тексер' : 'Рұқсат берілген, дабылдар қойылған'}${miss ? `. Соңғы 7 күнде уақытында келмегені: ${miss}` : ''}</small></span>
      ${steps.length ? '<span class="conn-off">баптау керек</span>' : '<span class="conn-on">қосулы</span>'}
      <div class="conn-more">
        ${steps.length ? `<ol class="conn-steps">${steps.map(([k, t, b]) => `<li><span>${esc(t)}</span><button type="button" class="conn-btn" data-nfix="${k}">${b}</button></li>`).join('')}</ol>` : ''}
        <div class="conn-test"><span>${tests}</span><button type="button" class="conn-btn" data-ntest>${r ? 'Қайта сынау' : 'Сынау'}</button></div>
        <p class="${z.bad ? 'conn-bad' : ''}">${esc(z.text)}</p>
      </div></li>`;
  }

  function startTest() {
    const at = Date.now() + 60e3;
    const r = json(() => A.setAlarm(JSON.stringify({ id: 'test', title: 'Сынақ хабарлама', text: 'Хабарландыру жұмыс істеп тұр.', at })), {});
    if (r.ok) try { localStorage.setItem(TEST, JSON.stringify({ at })); } catch (e) {}
    window.groowinRenderConn && window.groowinRenderConn();
  }

  function openHealth() {
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    document.getElementById('account-open').click();
    setTimeout(() => { const el = document.querySelector('.conn-health'); if (el) el.scrollIntoView({ block: 'center' }); }, 80);
  }

  document.addEventListener('click', (e) => {
    const t = (s) => e.target.closest(s);
    const go = t('[data-inbox-go]'), fix = t('[data-nfix]');
    if (go) {
      document.getElementById('news').close();
      if (go.dataset.inboxGo[0] === '#') location.hash = go.dataset.inboxGo; else location.href = go.dataset.inboxGo;
    } else if (t('[data-inbox-more]')) { limit += PAGE; render(); }
    else if (t('[data-inbox-clear]')) { if (confirm('Барлық хабарлама мәтіні өшсін бе?')) { A.inboxClear(); render(); } }
    else if (t('[data-health]')) openHealth();
    else if (fix) { if (fix.dataset.nfix === 'notif' && !(health.read() || {}).notif) A.askNotify(); else A.notifFix(fix.dataset.nfix); }
    else if (t('[data-ntest]')) startTest();
  });

  function refresh() {
    if (window.groowinBell) window.groowinBell.paint();
    const acc = document.getElementById('account');
    // Уақыт өрісін толтырып жатса, астынан ауыстырмаймыз
    if (acc && acc.open && window.groowinRenderConn && !acc.contains(document.activeElement?.closest?.('input'))) window.groowinRenderConn();
  }
  if (A) {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { refresh(); setTimeout(refresh, 5000); } });
    setTimeout(refresh, 5000); // келмей қалған хабарламаның мәтіні фонда жиналып жатуы мүмкін
  }

  window.groowinInbox = {
    can: () => !!A,
    unread: () => items().some((x) => !x.seen),
    seen() { if (A) try { A.inboxSeen(); } catch (e) {} },
    render, row, hash,
    steps: () => health.steps(),
  };
  window.addEventListener('hashchange', hash);
})();
