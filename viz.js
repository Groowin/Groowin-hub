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
  };

  window.GROOWIN_VIZ = VIZ;
  window.groowinViz = function (kind, caption) {
    const v = VIZ[kind];
    if (!v) return '';
    const cap = String(caption || v.title).replace(/[<>&"]/g, '');
    return `<figure class="m-fig m-viz"><svg class="m-svg" viewBox="0 0 320 200" role="img" aria-label="${cap}">${v.svg}</svg><figcaption>${cap}</figcaption></figure>`;
  };
})();
