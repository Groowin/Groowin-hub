/*
  Қоңырау ішіндегі хабарламалар және профильдегі «Хабарландыру» жолы.

  Android қосымшасы жіберген әр хабарламаның мәтіні Inbox.kt-де сақталады, осында көрсетіледі.
  Хабарландыруды басқанда #inbox=<id> келеді: қоңырау сол жазбасымен ашылады.
  Телефон күйі (Wake.kt → notifHealth): рұқсат, батарея, автоқосылу, уақыт белдеуі. Бәрі орнында болса, артық ештеңе көрсетпейміз.
*/
(function () {
  const A = window.GroowinApp && window.GroowinApp.inbox ? window.GroowinApp : null;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const json = (f, d) => { try { return JSON.parse(f()) ?? d; } catch (e) { return d; } };
  const FIX = 'groowin-nfix';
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
    box.innerHTML = alert() + (
      list.length ? `<ul class="inbox-list">${list.slice(0, limit).map((x) => `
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

  /* ---------- Телефон баптауы ---------- */

  const pressed = () => json(() => localStorage.getItem(FIX), {});
  const health = {
    read: () => (A && A.notifHealth ? json(() => A.notifHealth(), null) : null),
    /** Қолданушы қосуы керек баптаулар: [кілт, атауы]. Бәрі орнында болса, бос */
    steps(h) {
      const out = [], log = (h.log || []).filter((x) => x.k !== 'a:test'), p = pressed().autostart || 0;
      // Google белгісі жетіп тұрса, батарея мен автоқосылуды сұрамаймыз
      const lastMiss = Math.max(0, ...log.filter((x) => x.s === 'miss').map((x) => x.t || x.at));
      const missed = log.some((x) => x.s === 'miss' && x.at > p);
      // Xiaomi автоқосылуының күйін оқу мүмкін емес: бір рет ашқан соң сұрамаймыз, хабарлама тағы келмей қалса ғана қайта шығады.
      // Соңғы үш дабыл өздігінен уақытында жетсе де, керегі жоқ
      const fine = log.length >= 3 && log.slice(0, 3).every((x) => x.s === 'ok' || x.s === 'push');
      const good = fine || (h.push && h.pushAt > lastMiss);
      if (!h.notif) out.push(['notif', 'Хабарландыруға рұқсат']);
      else if (h.off && h.off.length) out.push(['notif', `Өшіп тұр: ${h.off.join(', ')}`]);
      if (!h.exact) out.push(['exact', 'Дәл уақыт']);
      if (h.limited || (!good && (!h.power || (h.xiaomi && p && missed)))) out.push(['battery', 'Батарея шектеусіз']);
      if (h.xiaomi && !good && (!p || missed)) out.push(['autostart', 'Автоқосылу: тізімнен Groowin-ді қос']);
      return out;
    },
    /** Соңғы сынақтың нәтижесі: телефон Groowin жабық тұрғанда жеткізді ме */
    test(h) {
      const at = pressed().test || 0, r = (h.log || []).find((x) => x.k === 'a:test' && x.at >= at - 1000);
      if (!at || Date.now() - at > 864e5) return null;
      if (r) return r.s === 'ok' || r.s === 'push' || r.s === 'late' ? ['ok', 'Сынақ хабарландыруы келді.'] : r.s === 'block' ? ['bad', 'Сынақ шықпады: хабарландыруға рұқсат жоқ.'] : ['bad', 'Сынақ келмеді: телефон Groowin-ді фонда тоқтатып тұр.'];
      return at > Date.now() ? ['wait', `Groowin-ді жауып, ${clock(at)}-ге дейін күт. Хабарландыру келуі керек.`] : null;
    },
    /** Белдеу дұрыс болса, ештеңе айтпаймыз */
    zone(h) {
      if (KZ.test(h.tz) && h.tzMin !== 300) return `Телефон белдеуі UTC${h.tzMin >= 0 ? '+' : ''}${h.tzMin / 60}, Қазақстанда UTC+5`;
      return h.tzMin !== -new Date().getTimezoneOffset() ? 'Телефон мен браузер белдеуі әртүрлі' : '';
    },
  };

  /** «Күнделікті» мен қоңыраудың басында: хабарландыру келмей тұрса ғана, түзететін батырмалар */
  function alert() {
    const h = health.read();
    if (!h) return '';
    const steps = health.steps(h), t = health.test(h);
    if (!steps.length && !t) return '';
    const bad = steps.length || (t && t[0] === 'bad');
    return `<div class="n-alert${bad ? '' : ' ok'}">${steps.length ? `<b>Телефон хабарландыруды жеткізбей тұр</b><ul class="conn-steps">${steps.map(([k, x]) => `<li><span>${esc(x)}</span><button type="button" class="conn-btn" data-nfix="${k}">Қосу</button></li>`).join('')}</ul>` : ''}
      ${t ? `<p role="status">${esc(t[1])}</p>` : ''}${t && t[0] === 'wait' ? '' : '<button type="button" class="conn-btn" data-ntest>Сынап көру</button>'}</div>`;
  }

  /** Профильдегі «Хабарландыру» жолы. Ескі қосымшада null */
  function row(icon) {
    const h = health.read();
    if (!h) return null;
    const steps = health.steps(h), z = health.zone(h);
    return `<li class="conn-row conn-health"><span class="conn-ic">${icon}</span>
      <span class="conn-txt"><b>Хабарландыру</b><small>${steps.length ? 'Мына баптауды қос' : 'Маэстро уақытында хабарлайды'}</small></span>
      ${steps.length ? '<span></span>' : '<span class="conn-on">қосулы</span>'}
      ${steps.length || z ? `<div class="conn-more">${steps.length ? `<ul class="conn-steps">${steps.map(([k, t]) => `<li><span>${esc(t)}</span><button type="button" class="conn-btn" data-nfix="${k}">Қосу</button></li>`).join('')}</ul>` : ''}${z ? `<p class="conn-bad">${esc(z)}</p>` : ''}</div>` : ''}</li>`;
  }

  document.addEventListener('click', (e) => {
    const t = (s) => e.target.closest(s);
    const go = t('[data-inbox-go]'), fix = t('[data-nfix]');
    if (go) {
      document.getElementById('news').close();
      if (go.dataset.inboxGo[0] === '#') location.hash = go.dataset.inboxGo; else location.href = go.dataset.inboxGo;
    } else if (t('[data-inbox-more]')) { limit += PAGE; render(); }
    else if (t('[data-inbox-clear]')) { if (confirm('Барлық хабарлама мәтіні өшсін бе?')) { A.inboxClear(); render(); } }
    else if (t('[data-ntest]')) {
      const d = new Date(Date.now() + 90e3); d.setSeconds(0, 0); if (d - Date.now() < 45e3) d.setMinutes(d.getMinutes() + 1);
      const p = (n) => String(n).padStart(2, '0');
      const r = json(() => A.setAlarm(JSON.stringify({ id: 'test', title: 'Хабарландыру жұмыс істеп тұр', text: 'Groowin жабық тұрса да келді.', at: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}` })), {});
      if (r.ok) try { localStorage.setItem(FIX, JSON.stringify({ ...pressed(), test: d.getTime() })); } catch (x) {}
      repaint();
    } else if (fix) {
      if (fix.dataset.nfix === 'autostart') try { localStorage.setItem(FIX, JSON.stringify({ ...pressed(), autostart: Date.now() })); } catch (e) {}
      if (fix.dataset.nfix === 'notif' && !(health.read() || {}).notif) A.askNotify(); else A.notifFix(fix.dataset.nfix);
    }
  });

  // «Күнделікті» мен қоңыраудағы ескертуді жаңарту
  function repaint() {
    const news = document.getElementById('news'), day = document.getElementById('m-day');
    if (news && news.open) render();
    if (day && !day.hidden && window.groowinRoutines && !(window.groowinRoutines.editing && window.groowinRoutines.editing())) window.groowinRoutines.render();
  }
  function refresh() {
    if (window.groowinBell) window.groowinBell.paint();
    repaint();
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
    render, row, hash, alert,
  };
  window.addEventListener('hashchange', hash);
})();
