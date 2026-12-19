/*
  Маэстроның дайын анимациялық сызбалары (физика).
  Модель {"do":"show","kind":"pendulum"} деп таңдайды, сызба осы жерде салынады:
  сапасы тұрақты, біздің стильде, скрипт жоқ (тек SVG/SMIL анимация).
  Жаңа сызба қосу: VIZ-ке kind: { title, svg } қос және maestro функциясындағы тізімге атын жаз.
*/
(function () {
  const B = '#2F6BD8', Y = '#C98A1B', G = '#3A8A4C', R = '#D0583A', L = '#7A5BC7';
  const arrow = (id, c) => `<marker id="${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${c}"/></marker>`;
  const T = (x, y, s, c = 'currentColor', a = 'middle') => `<text x="${x}" y="${y}" font-size="13" fill="${c}" text-anchor="${a}">${s}</text>`;
  const ground = (y = 180) => `<line x1="10" y1="${y}" x2="310" y2="${y}" stroke="currentColor" stroke-width="2"/>` +
    Array.from({ length: 15 }, (_, i) => `<line x1="${18 + i * 20}" y1="${y}" x2="${10 + i * 20}" y2="${y + 8}" stroke="currentColor" stroke-width="1" opacity=".4"/>`).join('');

  const VIZ = {
    pendulum: {
      title: 'Математикалық маятник',
      svg: `<defs>${arrow('vp', R)}</defs>
        <line x1="110" y1="20" x2="210" y2="20" stroke="currentColor" stroke-width="3"/>
        <line x1="160" y1="20" x2="160" y2="160" stroke="currentColor" stroke-dasharray="4 4" opacity=".35"/>
        <path d="M118 141 A 140 140 0 0 0 202 141" fill="none" stroke="${L}" stroke-dasharray="3 5" opacity=".6"/>
        <g><animateTransform attributeName="transform" type="rotate" values="-22 160 20;22 160 20;-22 160 20" dur="2.4s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1"/>
          <line x1="160" y1="20" x2="160" y2="150" stroke="currentColor" stroke-width="2"/>
          <circle cx="160" cy="158" r="13" fill="${B}"/>
          <line x1="160" y1="172" x2="160" y2="196" stroke="${R}" stroke-width="2" marker-end="url(#vp)"/>
        </g>
        ${T(175, 90, 'L')}${T(185, 196, 'mg', R, 'start')}${T(250, 40, 'T = 2π√(L/g)', L)}`,
    },
    spring: {
      title: 'Серіппедегі жүк (гармоникалық тербеліс)',
      svg: `<line x1="40" y1="20" x2="40" y2="180" stroke="currentColor" stroke-width="3"/>
        <line x1="40" y1="150" x2="300" y2="150" stroke="currentColor" opacity=".4"/>
        <g><animateTransform attributeName="transform" type="translate" values="-40 0;40 0;-40 0" dur="2s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1"/>
          <rect x="170" y="100" width="50" height="50" rx="6" fill="${Y}"/>${T(195, 130, 'm', '#fff')}
        </g>
        <path fill="none" stroke="currentColor" stroke-width="2" d="M40 125 L60 125 L70 110 L85 140 L100 110 L115 140 L130 110 L145 140 L160 125 L170 125">
          <animate attributeName="d" dur="2s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1"
            values="M40 125 L60 125 L66 110 L78 140 L90 110 L102 140 L114 110 L126 140 L130 125 L130 125;M40 125 L60 125 L74 110 L92 140 L110 110 L128 140 L146 110 L164 140 L200 125 L210 125;M40 125 L60 125 L66 110 L78 140 L90 110 L102 140 L114 110 L126 140 L130 125 L130 125"/>
        </path>
        ${T(195, 80, 'x = A·cos ωt')}${T(195, 175, 'T = 2π√(m/k)', L)}`,
    },
    projectile: {
      title: 'Көкжиекке бұрыш жасай лақтырылған дене',
      svg: `<defs>${arrow('vj', B)}</defs>${ground(175)}
        <path id="traj" d="M30 175 Q 160 -15 290 175" fill="none" stroke="${L}" stroke-dasharray="4 5"/>
        <line x1="30" y1="175" x2="80" y2="125" stroke="${B}" stroke-width="2" marker-end="url(#vj)"/>${T(70, 150, 'v₀', B)}
        <circle r="9" fill="${R}"><animateMotion dur="2.6s" repeatCount="indefinite" keyPoints="0;1" keyTimes="0;1" calcMode="linear"><mpath href="#traj"/></animateMotion></circle>
        <line x1="160" y1="80" x2="160" y2="175" stroke="currentColor" stroke-dasharray="3 4" opacity=".4"/>${T(172, 130, 'h max', 'currentColor', 'start')}
        ${T(160, 196, 'L — ұшу қашықтығы')}`,
    },
    fall: {
      title: 'Еркін түсу',
      svg: `<defs>${arrow('vf', R)}</defs>${ground(185)}
        <g><animateTransform attributeName="transform" type="translate" values="0 0;0 140" keyTimes="0;1" dur="1.6s" repeatCount="indefinite" calcMode="spline" keySplines=".55 0 1 1"/>
          <circle cx="120" cy="30" r="12" fill="${B}"/><line x1="120" y1="44" x2="120" y2="70" stroke="${R}" stroke-width="2" marker-end="url(#vf)"/>${T(128, 66, 'mg', R, 'start')}
        </g>
        ${[0, 1, 2, 3, 4].map((i) => `<line x1="190" y1="${30 + i * i * 5.6}" x2="215" y2="${30 + i * i * 5.6}" stroke="${L}" stroke-width="2"/>`).join('')}
        ${T(225, 60, 'тең уақыт сайын', 'currentColor', 'start')}${T(225, 78, 'жол ұзарады', 'currentColor', 'start')}
        ${T(250, 140, 'h = g·t²/2', L)}`,
    },
    wave: {
      title: 'Көлденең толқын',
      svg: `<defs>${arrow('vw', R)}</defs><line x1="10" y1="100" x2="310" y2="100" stroke="currentColor" opacity=".3"/>
        <path fill="none" stroke="${B}" stroke-width="3">
          <animate attributeName="d" dur="1.6s" repeatCount="indefinite"
            values="${[0, 1, 2, 3, 4].map((k) => 'M10 100 ' + Array.from({ length: 61 }, (_, i) => `L${10 + i * 5} ${(100 - 45 * Math.sin((i * 5) * Math.PI / 50 - k * Math.PI / 2)).toFixed(1)}`).join(' ')).join(';')}"/>
        </path>
        <line x1="70" y1="40" x2="170" y2="40" stroke="currentColor" opacity=".6"/><line x1="70" y1="34" x2="70" y2="46" stroke="currentColor"/><line x1="170" y1="34" x2="170" y2="46" stroke="currentColor"/>
        ${T(120, 30, 'λ')}<line x1="230" y1="180" x2="300" y2="180" stroke="${R}" stroke-width="2" marker-end="url(#vw)"/>${T(265, 172, 'v = λ·ν', R)}`,
    },
    circular: {
      title: 'Шеңбер бойымен бірқалыпты қозғалыс',
      svg: `<defs>${arrow('vc1', B)}${arrow('vc2', R)}</defs>
        <circle cx="160" cy="100" r="70" fill="none" stroke="currentColor" stroke-dasharray="4 5" opacity=".5"/><circle cx="160" cy="100" r="3" fill="currentColor"/>
        <g><animateTransform attributeName="transform" type="rotate" from="0 160 100" to="360 160 100" dur="4s" repeatCount="indefinite"/>
          <line x1="160" y1="100" x2="160" y2="30" stroke="currentColor" opacity=".5"/>
          <circle cx="160" cy="30" r="10" fill="${Y}"/>
          <line x1="172" y1="30" x2="225" y2="30" stroke="${B}" stroke-width="2" marker-end="url(#vc1)"/>
          <line x1="160" y1="42" x2="160" y2="70" stroke="${R}" stroke-width="2" marker-end="url(#vc2)"/>
        </g>
        ${T(268, 60, 'v — жанама', B)}${T(268, 80, 'a — центрге', R)}${T(268, 160, 'a = v²/R', L)}`,
    },
    incline: {
      title: 'Көлбеу жазықтықтағы күштер',
      svg: `<defs>${arrow('vi1', R)}${arrow('vi2', B)}${arrow('vi3', G)}</defs>
        <path d="M30 180 L290 180 L30 60 Z" fill="${Y}" fill-opacity=".15" stroke="currentColor" stroke-width="2"/>
        <g transform="rotate(24.8 130 106)"><rect x="105" y="72" width="50" height="34" rx="4" fill="${B}" fill-opacity=".85"/></g>
        <line x1="123" y1="90" x2="123" y2="160" stroke="${R}" stroke-width="2" marker-end="url(#vi1)"/>${T(131, 156, 'mg', R, 'start')}
        <line x1="123" y1="90" x2="102" y2="44" stroke="${B}" stroke-width="2" marker-end="url(#vi2)"/>${T(94, 40, 'N', B)}
        <line x1="123" y1="90" x2="78" y2="69" stroke="${G}" stroke-width="2" marker-end="url(#vi3)"><animate attributeName="opacity" values="1;.3;1" dur="1.6s" repeatCount="indefinite"/></line>${T(74, 60, 'F үйк', G, 'end')}
        ${T(255, 170, 'α')}`,
    },
    circuit: {
      title: 'Тұйық тізбек: Ом заңы',
      svg: `<path id="loop" d="M60 50 H260 V160 H60 Z" fill="none" stroke="currentColor" stroke-width="2"/>
        <line class="bgs" x1="60" y1="90" x2="60" y2="120" stroke-width="6"/><line x1="48" y1="95" x2="72" y2="95" stroke="currentColor" stroke-width="3"/><line x1="53" y1="115" x2="67" y2="115" stroke="currentColor" stroke-width="3"/>${T(30, 109, 'U')}
        <rect class="bgf" x="135" y="40" width="50" height="20" rx="3" stroke="${Y}" stroke-width="2"/>${T(160, 30, 'R', Y)}
        <circle class="bgf" cx="260" cy="105" r="16" stroke="${B}" stroke-width="2"/>${T(260, 110, 'A', B)}
        ${[0, 1, 2, 3, 4, 5].map((i) => `<circle r="4" fill="${R}"><animateMotion dur="3s" begin="-${i / 2}s" repeatCount="indefinite"><mpath href="#loop"/></animateMotion></circle>`).join('')}
        ${T(160, 190, 'I = U / R', L)}`,
    },
    lens: {
      title: 'Жинағыш линза: кескін',
      svg: `<defs>${arrow('vl', R)}</defs>
        <line x1="10" y1="110" x2="310" y2="110" stroke="currentColor" opacity=".45"/>
        <path d="M160 30 Q 178 110 160 190 Q 142 110 160 30 Z" fill="${B}" fill-opacity=".18" stroke="${B}" stroke-width="2"/>
        <circle cx="110" cy="110" r="3" fill="currentColor"/><circle cx="210" cy="110" r="3" fill="currentColor"/>${T(110, 128, 'F')}${T(210, 128, 'F')}
        <line x1="60" y1="110" x2="60" y2="62" stroke="${G}" stroke-width="3" marker-end="url(#vl)"/>${T(60, 52, 'зат', G)}
        <path d="M60 62 L160 62 L260 158" fill="none" stroke="${Y}" stroke-width="2" stroke-dasharray="200" stroke-dashoffset="200"><animate attributeName="stroke-dashoffset" values="200;0;0" keyTimes="0;.6;1" dur="3s" repeatCount="indefinite"/></path>
        <path d="M60 62 L260 158" fill="none" stroke="${L}" stroke-width="2" stroke-dasharray="230" stroke-dashoffset="230"><animate attributeName="stroke-dashoffset" values="230;0;0" keyTimes="0;.6;1" dur="3s" repeatCount="indefinite"/></path>
        <line x1="260" y1="110" x2="260" y2="156" stroke="${R}" stroke-width="3" marker-end="url(#vl)" opacity="0"><animate attributeName="opacity" values="0;0;1;1" keyTimes="0;.55;.65;1" dur="3s" repeatCount="indefinite"/></line>
        ${T(285, 175, 'кескін', R)}${T(160, 20, '1/F = 1/d + 1/f', L)}`,
    },
    magnet: {
      title: 'Тұрақты магниттің өріс сызықтары',
      svg: `<g opacity=".9">${[26, 46, 66, 86].map((k, i) => `<path d="M120 100 C ${120 - k} ${100 - k * 1.3}, ${200 + k} ${100 - k * 1.3}, 200 100" fill="none" stroke="${L}" stroke-width="1.6" stroke-dasharray="6 6"><animate attributeName="stroke-dashoffset" from="24" to="0" dur="${1 + i * .2}s" repeatCount="indefinite"/></path><path d="M120 100 C ${120 - k} ${100 + k * 1.3}, ${200 + k} ${100 + k * 1.3}, 200 100" fill="none" stroke="${L}" stroke-width="1.6" stroke-dasharray="6 6"><animate attributeName="stroke-dashoffset" from="24" to="0" dur="${1 + i * .2}s" repeatCount="indefinite"/></path>`).join('')}</g>
        <rect x="110" y="88" width="50" height="24" rx="3" fill="${R}"/><rect x="160" y="88" width="50" height="24" rx="3" fill="${B}"/>
        ${T(135, 105, 'N', '#fff')}${T(185, 105, 'S', '#fff')}
        <g><animateTransform attributeName="transform" type="rotate" values="-8 160 30;8 160 30;-8 160 30" dur="3s" repeatCount="indefinite"/><path d="M146 30 L160 26 L174 30 L160 34 Z" fill="${R}"/><path d="M146 30 L160 34 L160 26 Z" fill="${B}"/></g>
        ${T(160, 192, 'сызықтар N-нен шығып, S-ке кіреді')}`,
    },
    gas: {
      title: 'Газ молекулаларының жылулық қозғалысы',
      svg: `<rect x="40" y="25" width="240" height="150" rx="8" fill="${Y}" fill-opacity=".08" stroke="currentColor" stroke-width="2"/>
        ${Array.from({ length: 14 }, (_, i) => {
          const r = (n) => ((Math.sin(i * 97.3 + n * 13.7) + 1) / 2);
          const pts = Array.from({ length: 5 }, (_, k) => `${(52 + r(k) * 216).toFixed(0)},${(37 + r(k + 7) * 126).toFixed(0)}`);
          return `<circle r="5" fill="${i % 3 ? B : R}"><animateMotion dur="${(2.2 + r(3) * 2).toFixed(1)}s" repeatCount="indefinite" path="M${pts.join(' L')} Z"/></circle>`;
        }).join('')}
        ${T(160, 192, 'T артса, молекулалар жылдамырақ қозғалады', L)}`,
    },
  };

  /* ---------- Маэстроның өз сызбасы: қарапайым «сахна» тілі ----------
     {"do":"draw","title":"…","items":[{"t":"ball","at":[160,40],"r":10,"color":"blue","anim":{"move":[0,120],"dur":1.5}}, …]}
     Координаттар 320×200 аймақта. Түрлер: line, arrow, ball, circle, box, text, curve, wave, spring, ground, group. */
  const COL = { ink: 'currentColor', blue: B, red: R, green: G, yellow: Y, purple: L, gray: 'currentColor' };
  const n = (v, d = 0) => { const x = Number(v); return Number.isFinite(x) ? Math.max(-400, Math.min(720, x)) : d; };
  const pt = (a, d = [0, 0]) => (Array.isArray(a) && a.length >= 2 ? [n(a[0], d[0]), n(a[1], d[1])] : d);
  const col = (c) => COL[c] || (/^#[0-9a-f]{3,6}$/i.test(c || '') ? c : 'currentColor');
  const txt = (s) => String(s ?? '').slice(0, 40).replace(/[<>&"]/g, '');
  let uid = 0;

  function anim(a, it) {
    if (!a || typeof a !== 'object') return '';
    const dur = Math.max(.3, Math.min(20, n(a.dur, 2))) + 's';
    const back = a.back !== false;
    const ease = back ? ' calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1"' : '';
    if (a.move) { const [dx, dy] = pt(a.move); return `<animateTransform attributeName="transform" type="translate" values="0 0;${dx} ${dy}${back ? ';0 0' : ''}" dur="${dur}" repeatCount="indefinite"${back ? ease : ''}/>`; }
    if (a.rotate) { const r = Array.isArray(a.rotate) ? a.rotate.map((v) => n(v)) : []; if (r.length < 4) return ''; return `<animateTransform attributeName="transform" type="rotate" values="${r[2]} ${r[0]} ${r[1]};${r[3]} ${r[0]} ${r[1]}${back ? `;${r[2]} ${r[0]} ${r[1]}` : ''}" dur="${dur}" repeatCount="indefinite"${back ? ease : ''}/>`; }
    if (a.spin) { const [cx, cy] = pt(a.spin); return `<animateTransform attributeName="transform" type="rotate" from="0 ${cx} ${cy}" to="${a.ccw ? -360 : 360} ${cx} ${cy}" dur="${dur}" repeatCount="indefinite"/>`; }
    if (Array.isArray(a.path) && a.path.length > 1) {
      const o = pt(it.at || it.from || [0, 0]);
      const ps = a.path.slice(0, 30).map((p) => pt(p)).map(([x, y]) => `${x - o[0]} ${y - o[1]}`);
      return `<animateMotion dur="${dur}" repeatCount="indefinite" path="M${ps.join(' L')}${a.loop ? ' Z' : ''}"/>`;
    }
    if (a.pulse) return `<animate attributeName="opacity" values="1;.25;1" dur="${dur}" repeatCount="indefinite"/>`;
    if (a.grow) return `<animateTransform attributeName="transform" type="scale" values="1;${n(a.grow, 1.3)};1" dur="${dur}" repeatCount="indefinite"/>`;
    return '';
  }

  function item(it, depth = 0) {
    if (!it || typeof it !== 'object' || depth > 2) return '';
    const c = col(it.color), w = Math.max(1, Math.min(6, n(it.w, 2))), dash = it.dash ? ' stroke-dasharray="5 5"' : '';
    const label = it.label ? txt(it.label) : '';
    let out = '';
    switch (it.t) {
      case 'line': case 'arrow': {
        const [x1, y1] = pt(it.from), [x2, y2] = pt(it.to, [x1, y1]);
        let m = '';
        if (it.t === 'arrow') { const id = 'dm' + (++uid); out += `<defs>${arrow(id, c === 'currentColor' ? 'currentColor' : c)}</defs>`; m = ` marker-end="url(#${id})"`; }
        out += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${w}"${dash}${m}/>`;
        if (label) out += T((x1 + x2) / 2 + 8, (y1 + y2) / 2 - 6, label, c, 'start');
        break;
      }
      case 'ball': { const [x, y] = pt(it.at, [160, 100]); const r = Math.max(2, Math.min(60, n(it.r, 10))); out += `<circle cx="${x}" cy="${y}" r="${r}" fill="${c === 'currentColor' ? B : c}"/>`; if (label) out += T(x, y + 4, label, '#fff'); break; }
      case 'circle': { const [x, y] = pt(it.at, [160, 100]); const r = Math.max(2, Math.min(150, n(it.r, 40))); out += `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${c}" stroke-width="${w}"${dash}/>`; if (label) out += T(x, y - r - 6, label, c); break; }
      case 'box': { const [x, y] = pt(it.at, [160, 100]); const [bw, bh] = pt(it.size, [40, 30]); out += `<rect x="${x - bw / 2}" y="${y - bh / 2}" width="${bw}" height="${bh}" rx="4" fill="${c === 'currentColor' ? Y : c}"${it.angle ? ` transform="rotate(${n(it.angle)} ${x} ${y})"` : ''}/>`; if (label) out += T(x, y + 4, label, '#fff'); break; }
      case 'text': { const [x, y] = pt(it.at, [160, 100]); out += `<text x="${x}" y="${y}" font-size="${Math.max(9, Math.min(20, n(it.size, 13)))}" fill="${c}" text-anchor="${it.align === 'start' || it.align === 'end' ? it.align : 'middle'}">${txt(it.text)}</text>`; break; }
      case 'curve': { const ps = (Array.isArray(it.points) ? it.points : []).slice(0, 40).map((p) => pt(p)); if (ps.length < 2) break; let d = `M${ps[0][0]} ${ps[0][1]}`; for (let i = 1; i < ps.length; i++) { const [x0, y0] = ps[i - 1], [x1, y1] = ps[i]; d += ` Q${x0} ${y0} ${(x0 + x1) / 2} ${(y0 + y1) / 2}`; } d += ` L${ps[ps.length - 1][0]} ${ps[ps.length - 1][1]}`; out += `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"${dash}/>`; break; }
      case 'wave': {
        const [x1, y] = pt(it.from, [20, 100]), [x2] = pt(it.to, [300, 100]); const A = n(it.amp, 30), len = Math.max(20, n(it.len, 80));
        const path = (k) => 'M' + Array.from({ length: 61 }, (_, i) => { const x = x1 + (i * (x2 - x1)) / 60; return `${x.toFixed(1)} ${(y - A * Math.sin(((x - x1) / len) * 2 * Math.PI - k * Math.PI / 2)).toFixed(1)}`; }).join(' L');
        out += `<path d="${path(0)}" fill="none" stroke="${c === 'currentColor' ? B : c}" stroke-width="${w + 1}">${it.move === false ? '' : `<animate attributeName="d" dur="${Math.max(.4, n(it.dur, 1.6))}s" repeatCount="indefinite" values="${[0, 1, 2, 3, 4].map(path).join(';')}"/>`}</path>`;
        break;
      }
      case 'spring': { const [x1, y1] = pt(it.from), [x2, y2] = pt(it.to, [x1 + 100, y1]); const k = 10, dx = (x2 - x1) / k, dy = (y2 - y1) / k, L2 = Math.hypot(dx, dy) || 1, nx = -dy / L2 * 9, ny = dx / L2 * 9; let d = `M${x1} ${y1}`; for (let i = 1; i < k; i++) d += ` L${(x1 + dx * i + (i % 2 ? nx : -nx)).toFixed(1)} ${(y1 + dy * i + (i % 2 ? ny : -ny)).toFixed(1)}`; out += `<path d="${d} L${x2} ${y2}" fill="none" stroke="${c}" stroke-width="2"/>`; break; }
      case 'ground': out += ground(n(it.y, 180)); break;
      case 'group': out += (Array.isArray(it.items) ? it.items.slice(0, 20) : []).map((x) => item(x, depth + 1)).join(''); break;
      default: return '';
    }
    const a = anim(it.anim, it);
    return a ? `<g>${a}${out}</g>` : out;
  }

  window.groowinDraw = function (scene) {
    if (!scene || !Array.isArray(scene.items) || !scene.items.length) return '';
    const body = scene.items.slice(0, 40).map((x) => item(x)).join('');
    if (!body) return '';
    const cap = txt(scene.title || '');
    return `<figure class="m-fig m-viz"><svg class="m-svg" viewBox="0 0 320 200" role="img" aria-label="${cap}">${body}</svg>${cap ? `<figcaption>${cap}</figcaption>` : ''}</figure>`;
  };

  window.GROOWIN_VIZ = VIZ;
  window.groowinViz = function (kind, caption) {
    const v = VIZ[kind];
    if (!v) return '';
    const cap = String(caption || v.title).replace(/[<>&"]/g, '');
    return `<figure class="m-fig m-viz"><svg class="m-svg" viewBox="0 0 320 200" role="img" aria-label="${cap}">${v.svg}</svg><figcaption>${cap}</figcaption></figure>`;
  };
})();
