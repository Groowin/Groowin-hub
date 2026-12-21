/*
  Google қосылымы: Calendar (оқиға қосу, алдағы оқиғаларды көру) және Drive (Маэстро жасаған құжатты сақтау).
  Кіру Supabase арқылы (account.js): Google рұқсат сұрайды, қайтқанда provider_token береді.
  Токен 1 сағат жұмыс істейді, сосын бір батырмамен қайта қосылады (Google рұқсатты есте сақтайды).
  Рұқсаттар ең аз: drive.file (тек Groowin жасаған файлдар), calendar.events (оқиғалар), gmail.readonly (тек оқу: хат санаттары).
  Gmail мен Drive бір терезеде бірге сұралады, Calendar бөлек. Берілген рұқсат Google-дан тексеріледі (tokeninfo).

  Тікелей қосылым Google тексеруін талап етеді. Оған дейін Google рұқсатсыз жолы бар:
  calLink — Google Calendar-да толтырылған оқиға ашылады, қолданушы тек «Сақтау» басады;
  docFile — құжат .doc файл болып жүктеледі (Word, Google Docs ашады).
*/
(function () {
  const KEY = 'groowin-google';
  const SC = { cal: 'https://www.googleapis.com/auth/calendar.events', drive: 'https://www.googleapis.com/auth/drive.file', mail: 'https://www.googleapis.com/auth/gmail.readonly', docs: 'https://www.googleapis.com/auth/drive.readonly' };
  const NAMES = { cal: 'Күнтізбе', drive: 'Drive', mail: 'Gmail', docs: 'Drive' };
  const WANT = 'groowin-google-want', NOTE = 'groowin-google-note';
  const PROBE = { mail: 'https://gmail.googleapis.com/gmail/v1/users/me/profile', docs: 'https://www.googleapis.com/drive/v3/files?pageSize=1&fields=files(id)' };
  const API_OFF = /not been used|is disabled|accessNotConfigured|SERVICE_DISABLED/i;
  // Токенде нақты қандай рұқсат бар: тізім, 'bad' (жарамсыз) не null (тексере алмадық)
  async function scopesOf(token) {
    for (let i = 0; i < 2; i++) {
      try {
        const r = await fetch('https://oauth2.googleapis.com/tokeninfo', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'access_token=' + encodeURIComponent(token) });
        if (r.ok) return String((await r.json()).scope || '').split(/\s+/);
        if (r.status === 400) return 'bad';
      } catch (e) { /* қайталаймыз */ }
      await new Promise((f) => setTimeout(f, 800));
    }
    return null;
  }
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
    // Бір рет қосылған ба (токен ескірсе де): Маэстро «қайта қосу» ұсынады
    linked: () => !!store.get(KEY, null),
    token() { const t = store.get(KEY, null); return t && t.token && t.exp > Date.now() + 60e3 ? t.token : null; },
    ready() { return !!this.token(); },
    // Осы қызметке (cal | drive | mail | docs) нақты рұқсат бар ма және ол қызмет істеп тұр ма
    has(kind) { const t = store.get(KEY, null); return this.ready() && (!t.kinds || t.kinds.includes(kind)) && !(t.err && t.err[kind]); },
    linkedTo(kind) { const t = store.get(KEY, null); return !!t && (!t.kinds || t.kinds.includes(kind)); },
    // Бір қызметтің күйі: ok | off (API өшірулі) | bad (басқа қате) | expired | none
    state(kind) {
      const t = store.get(KEY, null);
      if (!t || (t.kinds && !t.kinds.includes(kind))) return 'none';
      if (!this.token()) return 'expired';
      return (t.err && t.err[kind]) || 'ok';
    },
    // Қосу басталды, бірақ Google-дан жауап келген жоқ (мысалы, «Access blocked» беті кері қайтармайды)
    pending() { const w = store.get(WANT, null); return !!w && Date.now() - (w.at || 0) < 60 * 60e3 && Date.now() - (w.at || 0) > 4000; },
    note: () => store.get(NOTE, null),
    say(text, bad) { if (text) store.set(NOTE, { text, bad: !!bad, at: Date.now() }); else localStorage.removeItem(NOTE); document.dispatchEvent(new CustomEvent('groowin:google')); },

    /* Токен тек Google-дан жаңа қайтқанда (адрестегі #provider_token) келеді. Сессияда сақталған ескі кіру токені қабылданбайды:
       оның Gmail/Drive рұқсаты жоқ. Не берілгенін Google-дың өзінен сұраймыз, өйткені терезеде белгі қойылмай қалуы мүмкін. */
    async save(token, sec) {
      if (!token) return;
      const w = store.get(WANT, null);
      const want = (w && Array.isArray(w.kinds) && w.kinds) || [];
      const old = store.get(KEY, null) || {};
      const sc = await scopesOf(token);
      let kinds;
      if (sc === 'bad') { localStorage.removeItem(WANT); if (want.length) this.say('Google жіберген рұқсат жарамсыз болып шықты. Қайта «Қосу» бас.', true); return; }
      if (sc) kinds = Object.keys(SC).filter((k) => sc.includes(SC[k]) || (k === 'mail' && sc.includes('https://mail.google.com/')) || ((k === 'drive' || k === 'docs') && sc.includes('https://www.googleapis.com/auth/drive')));
      else kinds = want; // тексеру мүмкін болмады (желі): сұралғанын аламыз, төмендегі сынақ нақтылайды
      localStorage.removeItem(WANT);
      if (!kinds.length) { if (want.length) this.say('Google кіргізді, бірақ рұқсат берілмеді. «Қосу» бас та, Google терезесінде Gmail мен Drive тұсындағы белгілерді қойып, «Жалғастыру» бас.', true); return; }
      const same = old.kinds && old.kinds.every((k) => kinds.includes(k));
      if (!same) { localStorage.removeItem('groowin-google-cal'); localStorage.removeItem('groowin-google-mail'); }
      store.set(KEY, { token, kinds, exp: Date.now() + Math.min(Number(sec) || 3600, 3600) * 1000 - 120e3, at: Date.now() });
      const miss = want.filter((k) => !kinds.includes(k));
      this.say(miss.length ? 'Мынаған белгі қойылмаған: ' + [...new Set(miss.map((k) => NAMES[k]))].join(', ') + '. Керек болса, «Қосу» бас та, Google терезесінде белгісін қой.' : '', true);
      await this.probe();
    },
    /* Рұқсат бар болса да, Google Cloud-та API өшірулі болуы мүмкін: әр қызметке бір жеңіл сұрау жіберіп көреміз */
    async probe() {
      const t = store.get(KEY, null);
      if (!t || !this.token()) return;
      const err = {};
      await Promise.all(Object.keys(PROBE).filter((k) => !t.kinds || t.kinds.includes(k)).map(async (k) => {
        try {
          const r = await fetch(PROBE[k], { headers: { Authorization: 'Bearer ' + t.token } });
          if (r.ok) return;
          const m = r.status === 403 ? await r.text() : '';
          err[k] = API_OFF.test(m) ? 'off' : r.status === 403 ? 'bad' : null;
        } catch (e) { /* желі жоқ: қосылымды бұзбаймыз */ }
      }));
      const now = store.get(KEY, null);
      if (!now || now.token !== t.token) return;
      now.err = Object.fromEntries(Object.entries(err).filter(([, v]) => v));
      store.set(KEY, now);
      document.dispatchEvent(new CustomEvent('groowin:google'));
    },
    // Google не Supabase қатемен қайтарды (#error=…)
    failed(code, desc) {
      localStorage.removeItem(WANT);
      const d = String(desc || '').slice(0, 160);
      this.say(/access_denied/.test(code + d) ? 'Рұқсат берілмеді: Google терезесі жабылды не «Бас тарту» басылды. Қайта «Қосу» басып, соңына дейін өт.' : 'Google қатесі: ' + (d || code || 'белгісіз') + '. Қайта көр.', true);
    },
    forget() { [KEY, WANT, NOTE, 'groowin-google-cal', 'groowin-google-mail'].forEach((k) => localStorage.removeItem(k)); document.dispatchEvent(new CustomEvent('groowin:google')); },
    // Gmail мен Drive бір терезеде бірге сұралады (екі рет өтпеу үшін). Күнтізбе бөлек.
    connect(kind) {
      const kinds = kind === 'cal' ? ['cal'] : ['mail', 'docs', 'drive'];
      const t = store.get(KEY, null);
      const again = !!t && Array.isArray(t.kinds) && kinds.every((k) => t.kinds.includes(k));
      store.set(WANT, { kinds, at: Date.now() });
      localStorage.removeItem(NOTE);
      if (window.groowinAccount) return window.groowinAccount.connectGoogle(kinds.map((k) => SC[k]).join(' '), again);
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
      if (!token) throw Object.assign(new Error('Google қосылымының мерзімі бітті (Google 1 сағатқа ғана береді): «Жаңарту» бас'), { code: 'auth' });
      const r = await fetch(url, { ...opt, headers: { Authorization: 'Bearer ' + token, ...(opt.headers || {}) } });
      if (r.status === 401) { const t = store.get(KEY, {}); t.exp = 0; store.set(KEY, t); throw Object.assign(new Error('Google қайта қосуды сұрайды'), { code: 'auth' }); }
      if (r.status === 403) {
        const d = await r.json().catch(() => ({}));
        const m = (d.error && d.error.message) || '';
        if (/insufficient/i.test(m)) { const t = store.get(KEY, {}); t.exp = 0; store.set(KEY, t); throw Object.assign(new Error('Google рұқсаты жетпейді: Профиль → Қосылымдар → «Жаңарту» бас'), { code: 'auth' }); }
        throw Object.assign(new Error(API_OFF.test(m) ? 'Google Cloud-та бұл қызметтің API-і қосылмаған: Профиль → Қосылымдар' : 'Google рұқсат бермеді: ' + m.slice(0, 120)), { code: 'forbidden' });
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

    /* Gmail (тек оқу): соңғы күндердегі хаттарды санаттап қорытындылаймыз. Хат мәтіні оқылмайды, тек тақырып, жіберуші, санат.
       Google санаттары: Жарнама (Promotions), Әлеуметтік, Хабарламалар (Updates), Форумдар, Негізгі. */
    async inbox(days = 7, fresh = false) {
      const c = store.get('groowin-google-mail', null);
      if (!fresh && c && c.days === days && Date.now() - c.at < 10 * 60e3) return c.sum;
      const q = new URLSearchParams({ q: 'newer_than:' + Math.max(1, Math.min(30, days)) + 'd -in:chats', maxResults: '80' });
      const list = await this.api('https://gmail.googleapis.com/gmail/v1/users/me/messages?' + q);
      const ids = (list.messages || []).map((m) => m.id);
      const out = [];
      for (let i = 0; i < ids.length; i += 10) {
        const part = await Promise.all(ids.slice(i, i + 10).map((id) => this.api(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=List-Unsubscribe`).catch(() => null)));
        out.push(...part.filter(Boolean));
      }
      const CAT = { CATEGORY_PROMOTIONS: 'Жарнама', CATEGORY_SOCIAL: 'Әлеуметтік желі', CATEGORY_UPDATES: 'Хабарламалар (чек, тапсырыс, жүйе)', CATEGORY_FORUMS: 'Форумдар, тізімдер' };
      const H = (m, n) => ((m.payload && m.payload.headers) || []).find((h) => h.name.toLowerCase() === n.toLowerCase());
      const sender = (v) => { const s = String(v || '').replace(/"/g, ''); const m = s.match(/^(.*?)\s*<([^>]+)>/); return m ? (m[1].trim() || m[2]) : s; };
      const byCat = {}, bySender = {};
      const important = [];
      let unread = 0;
      out.forEach((m) => {
        const L = m.labelIds || [];
        const cat = Object.keys(CAT).find((k) => L.includes(k));
        const name = cat ? CAT[cat] : 'Негізгі (жеке хаттар)';
        byCat[name] = (byCat[name] || 0) + 1;
        const from = sender(H(m, 'From') && H(m, 'From').value);
        const s = bySender[from] || (bySender[from] = { n: 0, cat: name, unsub: false });
        s.n++; if (H(m, 'List-Unsubscribe')) s.unsub = true;
        if (L.includes('UNREAD')) unread++;
        if (!cat && important.length < 12) important.push({ from, subject: String((H(m, 'Subject') || {}).value || '(тақырыпсыз)').slice(0, 120), unread: L.includes('UNREAD'), important: L.includes('IMPORTANT'), date: new Date(Number(m.internalDate)).toISOString().slice(0, 16).replace('T', ' ') });
      });
      const top = Object.entries(bySender).sort((a, b) => b[1].n - a[1].n).slice(0, 10).map(([from, x]) => ({ from, count: x.n, category: x.cat, canUnsubscribe: x.unsub }));
      const sum = { days, total: out.length, unread, byCategory: byCat, topSenders: top, personal: important };
      store.set('groowin-google-mail', { at: Date.now(), days, sum });
      return sum;
    },

    /* Drive-ты оқу (drive.readonly): файл іздеу. query бос болса — соңғы өзгерген файлдар */
    async driveFind(query) {
      const q = String(query || '').trim().slice(0, 100).replace(/\\/g, '').replace(/'/g, "\\'");
      const p = new URLSearchParams({ pageSize: '12', fields: 'files(id,name,mimeType,modifiedTime,webViewLink)', q: (q ? `(name contains '${q}' or fullText contains '${q}') and ` : '') + 'trashed=false' });
      if (!q) p.set('orderBy', 'modifiedTime desc');
      const d = await this.api('https://www.googleapis.com/drive/v3/files?' + p);
      return (d.files || []).map((f) => ({ id: f.id, name: f.name, type: f.mimeType.replace('application/vnd.google-apps.', 'google-'), modified: String(f.modifiedTime || '').slice(0, 10), link: f.webViewLink }));
    },
    /* Файл мәтіні: Google Docs/Slides — мәтін, Sheets — CSV, қарапайым мәтін файлы — өзі */
    async driveRead(id) {
      if (!/^[\w-]{10,}$/.test(String(id || ''))) throw new Error('Файл id қате');
      const f = await this.api(`https://www.googleapis.com/drive/v3/files/${id}?fields=name,mimeType,webViewLink`);
      const EX = { 'application/vnd.google-apps.document': 'text/plain', 'application/vnd.google-apps.presentation': 'text/plain', 'application/vnd.google-apps.spreadsheet': 'text/csv' };
      const token = this.token();
      let url;
      if (EX[f.mimeType]) url = `https://www.googleapis.com/drive/v3/files/${id}/export?mimeType=${encodeURIComponent(EX[f.mimeType])}`;
      else if (/^text\/|json|csv|markdown/.test(f.mimeType)) url = `https://www.googleapis.com/drive/v3/files/${id}?alt=media`;
      else return { name: f.name, link: f.webViewLink, error: 'Бұл файл түрін оқи алмаймын (' + f.mimeType + '). Тек Google Docs, Sheets, Slides және мәтін файлдары.' };
      const r = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
      if (!r.ok) throw new Error('Drive файлын оқу қатесі: ' + r.status);
      const text = await r.text();
      return { name: f.name, link: f.webViewLink, text: text.slice(0, 12000), cut: text.length > 12000 };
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
