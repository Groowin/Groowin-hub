/*
  Google қосылымы: Calendar (оқиға қосу, алдағы оқиғаларды көру) және Drive (Маэстро жасаған құжатты сақтау).
  Кіру Supabase арқылы (account.js): Google рұқсат сұрайды, қайтқанда provider_token береді.
  Токен 1 сағат жұмыс істейді, сосын бір батырмамен қайта қосылады (Google рұқсатты есте сақтайды).
  Рұқсаттар ең аз: drive.file (тек Groowin жасаған файлдар), calendar.events (оқиғалар).
  Рұқсат әр қызметке бөлек сұралады (Calendar не Drive).

  Тікелей қосылым Google тексеруін талап етеді. Оған дейін Google рұқсатсыз жолы бар:
  calLink — Google Calendar-да толтырылған оқиға ашылады, қолданушы тек «Сақтау» басады;
  docFile — құжат .doc файл болып жүктеледі (Word, Google Docs ашады).
*/
(function () {
  const KEY = 'groowin-google';
  const SC = { cal: 'https://www.googleapis.com/auth/calendar.events', drive: 'https://www.googleapis.com/auth/drive.file' };
  const SCOPES = SC.drive + ' ' + SC.cal;
  const pad = (n) => String(n).padStart(2, '0');
  const mdHtml = (text) => String(text || '').slice(0, 60000)
    .replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .split('\n').map((l) => (/^#{1,3}\s/.test(l) ? `<h2>${l.replace(/^#+\s/, '')}</h2>` : /^\s*[-•]\s/.test(l) ? `<li>${l.replace(/^\s*[-•]\s/, '')}</li>` : `<p>${l}</p>`)).join('');
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Almaty'; } catch (e) { return 'Asia/Almaty'; } })();

  const g = {
    SCOPES,
    // Бір рет қосылған ба (токен ескірсе де): Маэстро «қайта қосу» ұсынады
    linked: () => !!store.get(KEY, null),
    token() { const t = store.get(KEY, null); return t && t.token && t.exp > Date.now() + 60e3 ? t.token : null; },
    ready() { return !!this.token(); },
    // Осы қызметке (cal | drive) тікелей рұқсат бар ма
    has(kind) { const t = store.get(KEY, null); return this.ready() && (!t.kinds || t.kinds.includes(kind)); },
    linkedTo(kind) { const t = store.get(KEY, null); return !!t && (!t.kinds || t.kinds.includes(kind)); },
    save(token, sec) {
      if (!token) return;
      const old = store.get(KEY, {}) || {};
      const want = store.get('groowin-google-want', null);
      const kinds = [...new Set([...(old.kinds || []), ...(want || ['cal', 'drive'])])];
      localStorage.removeItem('groowin-google-want');
      store.set(KEY, { token, kinds, exp: Date.now() + Math.min(Number(sec) || 3600, 3600) * 1000 - 120e3, at: Date.now() });
      document.dispatchEvent(new CustomEvent('groowin:google'));
    },
    forget() { localStorage.removeItem(KEY); localStorage.removeItem('groowin-google-cal'); document.dispatchEvent(new CustomEvent('groowin:google')); },
    // kind: 'cal' | 'drive' — тек керек рұқсат сұралады (бұрын берілгені сақталады)
    connect(kind) {
      if (SC[kind]) { const t = store.get(KEY, null); store.set('groowin-google-want', [...new Set([...((t && t.kinds) || []), kind])]); }
      if (window.groowinAccount) return window.groowinAccount.connectGoogle(SC[kind] || SCOPES);
      return Promise.reject(new Error('Аккаунт модулі жоқ'));
    },

    /* Рұқсатсыз жол: толтырылған Google Calendar оқиғасының сілтемесі */
    calLink(a) {
      const title = String(a.title || 'Оқиға').slice(0, 200);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(a.date || '')) return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(title);
      const d = a.date.replace(/-/g, '');
      let dates;
      if (/^\d{1,2}:\d{2}$/.test(a.time || '')) {
        const [h, m] = a.time.split(':').map(Number);
        const s = new Date(`${a.date}T${pad(h)}:${pad(m)}:00`);
        const e = new Date(s.getTime() + Math.max(5, Math.min(600, Number(a.minutes) || 45)) * 60e3);
        const f = (x) => `${x.getFullYear()}${pad(x.getMonth() + 1)}${pad(x.getDate())}T${pad(x.getHours())}${pad(x.getMinutes())}00`;
        dates = f(s) + '/' + f(e);
      } else {
        const n = new Date(a.date + 'T12:00:00'); n.setDate(n.getDate() + 1);
        dates = d + '/' + `${n.getFullYear()}${pad(n.getMonth() + 1)}${pad(n.getDate())}`;
      }
      const q = new URLSearchParams({ action: 'TEMPLATE', text: title, dates, ctz: tz });
      if (a.note) q.set('details', String(a.note).slice(0, 1500));
      return 'https://calendar.google.com/calendar/render?' + q;
    },

    /* Рұқсатсыз жол: құжатты .doc файл етіп жүктеу */
    docFile(a) {
      const title = String(a.title || 'Маэстро құжаты').slice(0, 120);
      const html = '<html><head><meta charset="utf-8"><title>' + title.replace(/[<&]/g, '') + '</title></head><body style="font-family:Arial">' + mdHtml(a.text) + '</body></html>';
      const app = window.GroowinApp;
      if (app && app.shareDoc) { app.shareDoc(title, html); return; }
      const url = URL.createObjectURL(new Blob(['\ufeff' + html], { type: 'application/msword' }));
      const el = document.createElement('a');
      el.href = url; el.download = title.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.doc';
      document.body.appendChild(el); el.click(); el.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    },

    async api(url, opt = {}) {
      const token = this.token();
      if (!token) throw Object.assign(new Error('Google қосылымының мерзімі бітті'), { code: 'auth' });
      const r = await fetch(url, { ...opt, headers: { Authorization: 'Bearer ' + token, ...(opt.headers || {}) } });
      if (r.status === 401) { const t = store.get(KEY, {}); t.exp = 0; store.set(KEY, t); throw Object.assign(new Error('Google қайта қосуды сұрайды'), { code: 'auth' }); }
      if (r.status === 403) {
        const d = await r.json().catch(() => ({}));
        const m = (d.error && d.error.message) || '';
        throw Object.assign(new Error(/not been used|disabled/i.test(m) ? 'Google Cloud-та бұл API қосылмаған (Calendar API / Drive API).' : 'Google рұқсат бермеді: ' + m.slice(0, 120)), { code: 'forbidden' });
      }
      if (!r.ok) throw new Error('Google қатесі: ' + r.status);
      return r.status === 204 ? null : r.json();
    },

    /* Алдағы 7 күндегі оқиғалар (10 минут кэш) */
    async upcoming(days = 7, fresh = false) {
      const c = store.get('groowin-google-cal', null);
      if (!fresh && c && Date.now() - c.at < 10 * 60e3) return c.items;
      const now = new Date(), end = new Date(Date.now() + days * 864e5);
      const q = new URLSearchParams({ timeMin: now.toISOString(), timeMax: end.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '25' });
      const d = await this.api('https://www.googleapis.com/calendar/v3/calendars/primary/events?' + q);
      const items = (d.items || []).map((e) => ({ title: e.summary || '(атаусыз)', start: (e.start && (e.start.dateTime || e.start.date)) || '', allDay: !!(e.start && e.start.date) }));
      store.set('groowin-google-cal', { at: Date.now(), items });
      return items;
    },
    cached() { const c = store.get('groowin-google-cal', null); return c ? c.items : []; },

    /* {title, date: YYYY-MM-DD, time: HH:MM (бос болса — бүкіл күн), minutes, note, remind: минут} */
    async addEvent(a) {
      const title = String(a.title || '').slice(0, 200).trim();
      if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(a.date || '')) throw new Error('Оқиғаның атауы мен күні керек');
      const ev = { summary: title, description: a.note ? String(a.note).slice(0, 2000) : undefined };
      if (/^\d{1,2}:\d{2}$/.test(a.time || '')) {
        const [h, m] = a.time.split(':').map(Number);
        const s = new Date(`${a.date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`);
        const e = new Date(s.getTime() + Math.max(5, Math.min(600, Number(a.minutes) || 45)) * 60e3);
        const f = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:00`;
        ev.start = { dateTime: f(s), timeZone: tz };
        ev.end = { dateTime: f(e), timeZone: tz };
      } else {
        const next = new Date(a.date + 'T12:00:00'); next.setDate(next.getDate() + 1);
        ev.start = { date: a.date };
        ev.end = { date: `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}` };
      }
      const rm = Number(a.remind);
      if (Number.isFinite(rm) && rm >= 0) ev.reminders = { useDefault: false, overrides: [{ method: 'popup', minutes: Math.min(10080, rm) }] };
      const d = await this.api('https://www.googleapis.com/calendar/v3/calendars/primary/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ev) });
      localStorage.removeItem('groowin-google-cal');
      return { title, link: d.htmlLink };
    },

    /* Мәтінді Google Docs құжаты ретінде сақтау. {title, text} */
    async saveDoc(a) {
      const title = String(a.title || 'Маэстро құжаты').slice(0, 120);
      const html = '<html><body>' + mdHtml(a.text) + '</body></html>';
      const b = 'groowin' + Math.random().toString(36).slice(2);
      const body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: title, mimeType: 'application/vnd.google-apps.document' })}\r\n--${b}\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n${html}\r\n--${b}--`;
      const d = await this.api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink,name', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body });
      return { title: d.name, link: d.webViewLink };
    },
  };
  window.groowinGoogle = g;
})();
