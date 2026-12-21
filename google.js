/*
  Google-ға рұқсатсыз екі жол (Google терезесі, токен, тексеру керек емес):
  calLink — Google Calendar-да толтырылған оқиға ашылады, қолданушы тек «Сақтау» басады;
  docFile — құжат .doc файл болып жүктеледі (Word, Google Docs ашады).
  Gmail мен Drive-ты тікелей қосу алынып тасталған: Google оған ақылы тексеру талап етеді.
*/
(function () {
  // Бұрынғы қосылымнан қалған токендер мен кэшті өшіреміз
  ['groowin-google', 'groowin-google-want', 'groowin-google-note', 'groowin-google-pending', 'groowin-google-return', 'groowin-google-cal', 'groowin-google-mail'].forEach((k) => { try { localStorage.removeItem(k); } catch (e) {} });
  const pad = (n) => String(n).padStart(2, '0');
  const mdHtml = (text) => String(text || '').slice(0, 60000)
    .replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .split('\n').map((l) => (/^#{1,3}\s/.test(l) ? `<h2>${l.replace(/^#+\s/, '')}</h2>` : /^\s*[-•]\s/.test(l) ? `<li>${l.replace(/^\s*[-•]\s/, '')}</li>` : `<p>${l}</p>`)).join('');
  const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Almaty'; } catch (e) { return 'Asia/Almaty'; } })();

  window.groowinGoogle = {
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
  };
})();
