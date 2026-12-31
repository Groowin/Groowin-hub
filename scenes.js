/*
  Тірі көріністер: хабтың артында жүріп тұратын 3D әлем (Пойыз, Кеме, Әуе шары).
  Кітапханасыз, таза WebGL2: тек көрініс қосулы кезде theme.js жүктейді, сондықтан қосылмаса салмағы нөл.

  Күндізгі/кешкі жарық тақырыптан келеді (Ақ, Сүтті: күндіз; Қара: кеш), ауысқанда баяу көшеді.
  Координата: x оңға, y жоғары, s алға. Әлем s бойымен L метр сайын қайталанады, сондықтан жол бітпейді.
  Батарея: 30 кадр, бет жасырын не терезе ашық тұрса тоқтайды, телефон үлгермесе сапа өзі түседі.
*/
(function () {
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mix = (a, b, k) => a + (b - a) * k;
  const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const seeded = (n) => () => { n = (n + 0x6D2B79F5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  /* ---------- Пішін: төбелер тізімі [x y s | нормаль | түс+белгі | якорь] ---------- */

  const N = 11;
  function shape() {
    const v = [];
    const put = (p, n, c, a) => v.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], c[3] || 0, a || 0);
    const nor = (a, b, c) => {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1;
      return n.map((x) => x / l);
    };
    const o = {
      v, put,
      tri(a, b, c, col, an, flip) { let n = nor(a, b, c); if (flip) n = n.map((x) => -x); put(a, n, col, an); put(b, n, col, an); put(c, n, col, an); },
      quad(a, b, c, d, col, an, flip) { o.tri(a, b, c, col, an, flip); o.tri(a, c, d, col, an, flip); },
      box(x, y, s, w, h, l, col, an) {
        const X = [x - w / 2, x + w / 2], Y = [y, y + h], Z = [s - l / 2, s + l / 2], q = (i, j, k) => [X[i], Y[j], Z[k]];
        const f = (a, b, c, d, n) => [a, b, c, a, c, d].forEach((p) => put(p, n, col, an));
        f(q(0, 0, 0), q(1, 0, 0), q(1, 1, 0), q(0, 1, 0), [0, 0, -1]); f(q(0, 0, 1), q(1, 0, 1), q(1, 1, 1), q(0, 1, 1), [0, 0, 1]);
        f(q(0, 0, 0), q(0, 0, 1), q(0, 1, 1), q(0, 1, 0), [-1, 0, 0]); f(q(1, 0, 0), q(1, 0, 1), q(1, 1, 1), q(1, 1, 0), [1, 0, 0]);
        f(q(0, 1, 0), q(1, 1, 0), q(1, 1, 1), q(0, 1, 1), [0, 1, 0]);
      },
      /** Қималарды жалғап тегіс бет жасау: rings[i][j] = нүкте, center = нормаль бағыты үшін */
      loft(rings, col, close) {
        const R = rings.length, C = rings[0].length, get = (i, j) => rings[clamp(i, 0, R - 1)][close ? (j + C) % C : clamp(j, 0, C - 1)];
        const n = (i, j) => { const a = get(i + 1, j), b = get(i - 1, j), c = get(i, j + 1), d = get(i, j - 1); return nor([0, 0, 0], [a[0] - b[0], a[1] - b[1], a[2] - b[2]], [c[0] - d[0], c[1] - d[1], c[2] - d[2]]); };
        for (let i = 0; i < R - 1; i++) for (let j = 0; j < (close ? C : C - 1); j++) {
          const c = typeof col === 'function' ? col(i, j) : col, q = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]];
          [0, 1, 2, 0, 2, 3].forEach((k) => put(get(...q[k]), n(...q[k]), c, 0));
        }
      },
    };
    return o;
  }

  /** Шырша: қат-қат конус, етегі тісті. Биіктігі 1 */
  function fir(tiers, sides) {
    const g = shape();
    g.box(0, 0, 0, .035, .2, .035, [.16, .12, .1, 0]);
    for (let t = 0; t < tiers; t++) {
      const k = t / tiers, y0 = .1 + k * .74, y1 = y0 + .36 * (1 - k * .45), r = .205 * (1 - k * .8);
      for (let i = 0; i < sides; i++) {
        const a = (j) => { const an = (j / sides) * TAU + t * .7, rr = r * (j % 2 ? .78 : 1.08), dy = j % 2 ? .03 : 0; return [Math.cos(an) * rr, y0 + dy, Math.sin(an) * rr]; };
        const p = a(i), q = a((i + 1) % sides);
        const m = [(p[0] + q[0]) / 2, .1, (p[2] + q[2]) / 2], l = Math.hypot(m[0], m[2]) || 1, n = [m[0] / l * .85, .52, m[2] / l * .85];
        g.put([0, Math.min(1, y1), 0], n, [0, 0, 0, k + .3]); g.put(p, n, [0, 0, 0, k]); g.put(q, n, [0, 0, 0, k]);
      }
    }
    return g.v;
  }

  /* ---------- Шейдерлердің ортақ бөлігі ---------- */

  const HEAD = `#version 300 es
precision highp float;
uniform mat4 uVP; uniform vec3 uCam; uniform float uT, uN, uH, uTan; uniform vec2 uR; uniform mat3 uInv; uniform vec4 uP;
const float TAU = 6.28318531;
float h1(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/* s бойымен m ұяшық сайын қайталанатын шу: әлем оралғанда секірмейді */
float vn(vec2 p, float m){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  float a = mod(i.y, m), b = mod(i.y + 1., m);
  return mix(mix(h1(vec2(i.x, a)), h1(vec2(i.x + 1., a)), f.x), mix(h1(vec2(i.x, b)), h1(vec2(i.x + 1., b)), f.x), f.y); }
float dither(){ return (h1(FC.xy + fract(uT) * 61.) - .5) / 160.; }
`;
  const VARY = (io) => `${io} vec3 vR, vNr; ${io} vec4 vC; ${io} float vS, vY;`;
  const WRAP = 'float wr(float v){ return mod(v + B, L) - B; }';
  const OUT = 'gl_Position = uVP * vec4(vR.x, vR.y, -vR.z, 1.);';

  const vStatic = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aC; layout(location=3) in float aA;
${VARY('out')}
void main(){ vR = vec3(aP.x - uCam.x, aP.y - uCam.y, wr(aA - uCam.z) + aP.z); vNr = aN; vC = aC; vS = aA + aP.z; vY = aP.y; ${OUT} }`;
  const vTree = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aC; layout(location=4) in vec4 iP; layout(location=5) in vec4 iQ;
${VARY('out')}
void main(){ float c = cos(iQ.x), n = sin(iQ.x); mat2 m = mat2(c, n, -n, c); vec3 p = aP * iP.w; p.xz = m * p.xz * iQ.z;
  p.x += sin(uT * 1.3 + iP.x + iP.z) * .012 * p.y * aP.y;
  vR = vec3(iP.x + p.x - uCam.x, iP.y + p.y - uCam.y, wr(iP.z - uCam.z) + p.z); vNr = aN; vNr.xz = m * aN.xz; vC = vec4(iQ.y, aP.y, iQ.w, aC.a); vS = iP.z; vY = aP.y; ${OUT} }`;
  const vSky = `out vec3 vD; void main(){ vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); vec3 d = uInv * vec3(p.x * uTan * uR.x / uR.y, p.y * uTan + uP.w, -1.); vD = vec3(d.x, d.y, -d.z); gl_Position = vec4(p, 1., 1.); }`;
  // Жарық дағы: көзге қарап тұратын шаршы
  const vGlow = `uniform vec4 uG[32], uGc[32]; out vec2 vU; out vec4 vG;
void main(){ vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vec4 g = uG[gl_InstanceID]; vG = uGc[gl_InstanceID]; vU = q;
  vec4 c = uVP * vec4(g.x, g.y, -g.z, 1.); c.xy += q * g.w * vec2(uR.y / uR.x, 1.) / uTan; gl_Position = c; }`;
  const fGlow = `in vec2 vU; in vec4 vG; out vec4 o; void main(){ float r = length(vU); if (r > 1.) discard; float k = vG.a > 0. ? pow(1. - r, 2.6) : pow(1. - r, 2.) * .6; o = vec4(vG.rgb * k, 0.); }`;
  // Көкжиектегі ұсақ шамдар: a = азимут, y, өлшем, реңк
  const vLamp = `layout(location=0) in vec4 aP; out vec3 vL; void main(){
  float tw = .72 + .28 * sin(uT * (1.2 + fract(aP.w * 7.) * 2.6) + aP.w * 60.);
  vec4 c = uVP * vec4(sin(aP.x) * 1280., aP.y - uCam.y, -cos(aP.x) * 1280., 1.); gl_Position = c; gl_PointSize = max(1.6, aP.z * uR.y / 420.);
  vL = mix(vec3(1., .72, .38), vec3(1., .93, .78), fract(aP.w * 13.)) * tw * uN; }`;
  const fLamp = `in vec3 vL; out vec4 o; void main(){ float r = length(gl_PointCoord - .5) * 2.; o = vec4(vL * smoothstep(1., 0., r) * 1.5, 0.); }`;
  // Алыс жоталар: азимут бойынша лента
  const vRidge = `layout(location=0) in vec4 aP; out vec4 vG; out vec3 vD; void main(){ float a = aP.x; vec3 r = vec3(sin(a) * aP.z, aP.y - uCam.y, cos(a) * aP.z); vD = r; vG = aP; gl_Position = uVP * vec4(r.x, r.y, -r.z, 1.); }`;

  /** Азимут лентасы. top(a) метрмен биіктігі */
  function ridge(rad, n, layer, top, base) {
    const v = [];
    for (let i = 0; i < n; i++) {
      const a0 = (i / n - .5) * 3.6, a1 = ((i + 1) / n - .5) * 3.6, t0 = top(a0), t1 = top(a1);
      v.push(a0, base, rad, layer, a1, base, rad, layer, a1, t1, rad, layer + .9, a0, base, rad, layer, a1, t1, rad, layer + .9, a0, t0, rad, layer + .9);
    }
    return v;
  }

  /* ================= 1. ПОЙЫЗ ================= */

  const L1 = 1200;
  const tx = (s) => { const a = TAU * s / L1; return 62 * Math.sin(a) + 21 * Math.sin(2 * a + 1); };
  const slope = (s) => (tx(s + 1) - tx(s - 1)) / 2;
  const hillH = (d, s) => {
    const a = TAU * s / L1, m = Math.abs(d);
    const near = smooth(5, 30, m) * (.9 * Math.sin(a * 9 + d * .06) + .7 * Math.sin(a * 5 - d * .045 + 2));
    const left = d < 0 ? smooth(14, 300, m) * (30 + 12 * Math.sin(a * 3 + 1) + 7 * Math.sin(a * 5 + d * .02)) : 0;
    const right = d > 0 ? smooth(70, 420, m) * (24 + 12 * Math.sin(a * 2 + 4) + 6 * Math.sin(a * 5 - d * .017)) : 0;
    return near + left + right;
  };

  const TRAIN = HEAD + `const float L = ${L1}., B = 60.;
${WRAP}
float tx(float s){ float a = TAU * s / L; return 62. * sin(a) + 21. * sin(2. * a + 1.); }
const vec3 SUN = vec3(-.82, .34, -.46);
const float LEN = 133.;
vec3 sky(vec3 d){
  float e = d.y / length(d), x = d.x / length(d);
  vec3 a = mix(vec3(.945,.905,.855), vec3(.845,.880,.905), smoothstep(-.01, .10, e)); a = mix(a, vec3(.655,.775,.885), smoothstep(.08, .46, e));
  vec3 n = mix(vec3(1.,.70,.43), vec3(.80,.43,.35), smoothstep(-.01, .045, e)); n = mix(n, vec3(.40,.20,.33), smoothstep(.035, .11, e));
  n = mix(n, vec3(.115,.085,.27), smoothstep(.095, .20, e)); n = mix(n, vec3(.018,.028,.15), smoothstep(.17, .34, e));
  n += vec3(.20,.09,.03) * exp(-pow((x - .1) * 2.2, 2.)) * smoothstep(.16, .0, e);
  return mix(a, n, uN); }
vec3 fogc(){ return mix(vec3(.835,.865,.89), vec3(.085,.085,.225), uN); }
/* Пойыздың қарға түсетін жарығы мен көлеңкесі */
vec3 lamp(vec3 r, float up){
  float s = r.z + uCam.z, x = r.x + uCam.x, d = abs(x - tx(s)), a = uH - s;
  float on = smoothstep(-6., 5., a) * smoothstep(LEN + 8., LEN - 4., a);
  float rib = .9 + .1 * sin(a * TAU / 2.6);
  vec3 c = vec3(1.,.66,.28) * on * rib * exp(-max(d - 1.6, 0.) / 5.2) * .95 * exp(-up * .22);
  float f = s - uH, k = (tx(uH) - tx(uH - 8.)) / 8., q = x - (tx(uH) + k * f), w = 1.6 + f * .17;
  c += vec3(1.,.86,.62) * smoothstep(0., 7., f) * exp(-f / 62.) * exp(-q * q / (w * w)) * 1.15 * exp(-up * .12);
  return c * uN; }
vec3 fin(vec3 c, vec3 r){ float z = length(r); float f = 1. - exp(-pow(z / mix(760., 640., uN), 1.7)); return mix(c, fogc(), clamp(f, 0., 1.)) + dither(); }
`;

  const train = {
    speed: 27, L: L1,
    make(R) {
      const rnd = seeded(7), g = shape();
      // Жер: жолға қатысты енімен, сондықтан рельс жол сызығына дәл түседі
      const cols = [-460, -330, -240, -180, -135, -100, -76, -58, -44, -33, -25, -18, -12, -7, -3, 3, 7, 12, 18, 25, 33, 44, 58, 76, 100, 135, 180, 240, 330, 460], st = 12;
      const nrm = (d, s) => { const x = (hillH(d + 1, s) - hillH(d - 1, s)) / 2, z = (hillH(d, s + 1) - hillH(d, s - 1)) / 2, l = Math.hypot(x, 1, z); return [-x / l, 1 / l, -z / l]; };
      for (let s = 0; s < L1; s += st) for (let i = 0; i < cols.length - 1; i++) {
        const p = (d, k) => g.put([tx(s + k) + d, hillH(d, s + k), k], nrm(d, s + k), [d, 0, 0, 0], s);
        const a = cols[i], b = cols[i + 1];
        p(a, 0); p(b, 0); p(b, st); p(a, 0); p(b, st); p(a, st);
      }
      const ground = R.mesh(g.v);

      // Орман: сол жағы қалың, оң жағында ашық алаң мен жеке шыршалар
      const inst = [], shade = shape();
      const add = (d, s, h, lone) => {
        const x = tx(s) + d, y = hillH(d, s);
        inst.push(x, y - .2, s, h, rnd() * TAU, rnd(), .92 + rnd() * .3, 0);
        if (!lone && rnd() > .45) return;
        // Көлеңке: үшбұрыш, жердің бедерімен жатады
        const len = h * 1.9, dir = [.872, .489], w = h * .23, seg = 5, pt = (t, o) => { const q = d + dir[0] * len * t - dir[1] * o, z = s + dir[1] * len * t + dir[0] * o; return [tx(z) + q + (tx(s) - tx(z)) * 1, hillH(q + tx(s) - tx(z), z) + .16, z - s]; };
        for (let i = 0; i < seg; i++) { const t0 = i / seg, t1 = (i + 1) / seg, w0 = w * (1 - t0), w1 = w * (1 - t1), c = [0, t0, 0, 0]; shade.quad(pt(t0, -w0), pt(t0, w0), pt(t1, w1), pt(t1, -w1), c, s); }
      };
      const edgeL = (s) => 20 + 7 * Math.sin(TAU * s / L1 * 4) + 5 * Math.sin(TAU * s / L1 * 7 + 1);
      const edgeR = (s) => 78 + 26 * Math.sin(TAU * s / L1 * 3 + 2) + 12 * Math.sin(TAU * s / L1 * 8);
      for (let i = 0; i < 2300; i++) { const s = rnd() * L1; add(-(edgeL(s) + Math.pow(rnd(), 1.7) * 300), s, 8 + rnd() * 9, false); }
      for (let i = 0; i < 1150; i++) { const s = rnd() * L1; add(edgeR(s) + Math.pow(rnd(), 1.4) * 300, s, 8 + rnd() * 9, false); }
      for (let i = 0; i < 46; i++) { const s = rnd() * L1; add(27 + rnd() * 48, s, 7 + rnd() * 8, true); }
      const trees = R.mesh(fir(4, 7), inst), shadows = R.mesh(shade.v);

      // Байланыс желісінің бағандары
      const m = shape();
      for (let s = 0; s < L1; s += 50) {
        const x = tx(s) + 4.6, c = [.17, .17, .2, 0], z = [.1, .1, .13, 0];
        m.box(x, -.2, 0, .32, 8.6, .32, c, s); m.box(x - 2.3, 7.6, 0, 5, .2, .2, c, s); m.box(x - 4.4, 6.7, 0, .14, 1, .14, c, s);
        for (let k = 0; k < 50; k += 10) { const a = [tx(s + k) + .1, 6.7, k], b = [tx(s + k + 10) + .1, 6.7, k + 10], w = .035; m.quad([a[0] - w, a[1], a[2]], [a[0] + w, a[1], a[2]], [b[0] + w, b[1], b[2]], [b[0] - w, b[1], b[2]], z, s); }
      }
      const masts = R.mesh(m.v);

      // Вагондар: p = [ені, биіктігі, басынан қашықтығы]
      const t = shape(), CAR = 26, GAP = .7;
      const prof = [[-1.45, .55], [-1.56, 1.1], [-1.56, 2.7], [-1.42, 3.45], [-1.05, 3.92], [-.45, 4.12], [.45, 4.12], [1.05, 3.92], [1.42, 3.45], [1.56, 2.7], [1.56, 1.1], [1.45, .55]];
      for (let c = 0; c < 5; c++) {
        const from = c * (CAR + GAP), rings = [];
        const at = c ? [0, .25, 3, 6, 10, 14, 18, 22, 25.7, 26] : [0, .5, 1.4, 2.8, 4.6, 6.8, 9.5, 13, 18, 22, 25.7, 26];
        at.forEach((q) => {
          const e = c ? (q === 0 || q === 26 ? .93 : 1) : (q === 26 ? .93 : 1);
          const n = c ? 1 : smooth(-1.2, 9.5, q), w = c ? e : e * mix(.3, 1, Math.sqrt(n)), h = c ? 1 : mix(.28, 1, Math.pow(n, .8));
          rings.push(prof.map(([x, y]) => [x * w, .55 + (y - .55) * h * (e < 1 ? .97 : 1), from + q]));
        });
        t.loft(rings, () => [c, 0, 0, 0]);
        const cap = (r, f) => { for (let j = 1; j < r.length - 1; j++) t.tri(r[0], r[j], r[j + 1], [c, 1, 0, 0], 0, f); };
        cap(rings[0]); cap(rings[rings.length - 1], true);
        if (c < 4) t.box(0, .8, from + CAR + GAP / 2, 2.3, 2.8, GAP + .1, [c, 1, 0, 0]);
      }
      const cars = R.mesh(t.v);

      const low = (a) => 34 + 13 * Math.sin(a * 4.3 + 2) + 8 * Math.sin(a * 9.1 + 1);
      const hills = R.strip(ridge(1500, 260, 0, (a) => 62 + 26 * Math.sin(a * 3.1 + .6) + 14 * Math.sin(a * 7.3) + 3.2 * Math.abs(Math.sin(a * 190)) + 2.4 * Math.abs(Math.sin(a * 413)), -60)
        .concat(ridge(1300, 420, 1, (a) => low(a) + 4.5 * Math.abs(Math.sin(a * 230 + Math.sin(a * 40))) + 3 * Math.abs(Math.sin(a * 517)), -60)));
      const L = [];
      for (let i = 0; i < 1500; i++) { const a = (rnd() + rnd() + rnd() - 1.5) * 1.7 + .1 * Math.sin(i); L.push(a, low(a) + 9 - Math.pow(rnd(), 1.9) * 40, 1 + Math.pow(rnd(), 4) * 3.6, rnd()); }
      const lamps = R.strip(L);
      const S = []; for (let i = 0; i < 260; i++) S.push(rnd(), rnd(), rnd(), rnd());
      const flakes = R.strip(S);

      const P = {
        sky: R.prog(TRAIN + vSky, TRAIN + `in vec3 vD; out vec4 o; void main(){ vec3 d = normalize(vD), c = sky(d);
          vec2 q = vec2(atan(d.x, d.z) * 90., d.y * 90.), i = floor(q); float r = h1(i + 7.); vec2 f = fract(q) - .5 - (vec2(h1(i), h1(i + 3.)) - .5) * .7;
          c += uN * step(.94, r) * smoothstep(.09, .0, length(f)) * smoothstep(.14, .3, d.y) * (.35 + .35 * sin(uT * 2. + r * 400.)); o = vec4(c + dither(), 1.); }`),
        hills: R.prog(TRAIN + vRidge, TRAIN + `in vec4 vG; in vec3 vD; out vec4 o; void main(){ float l = floor(vG.w), k = vG.w - l;
          vec3 a = mix(vec3(.80,.835,.865), vec3(.665,.72,.755), l), n = mix(vec3(.13,.10,.25), vec3(.055,.06,.165), l);
          vec3 c = mix(a, n, uN); c += uN * vec3(.95,.52,.24) * smoothstep(.72, 1., k / .9) * l * .30; c = mix(c, sky(vec3(vD.x, 0., vD.z)), mix(.25, .10, uN) * (1. - l * .6)); o = vec4(c + dither(), 1.); }`),
        ground: R.prog(TRAIN + vStatic, TRAIN + VARY('in') + `out vec4 o; void main(){
          float d = vC.x, z = length(vR); vec3 n = normalize(vNr);
          float w = vn(vec2(d * .11 + 40., vS / 24.), 50.), g = vn(vec2(d * .55, vS / 5.), 240.); n = normalize(n + vec3((w - .5) * .30, 0., (g - .5) * .16));
          float li = clamp(dot(n, SUN) * 1.5 + .34, 0., 1.);
          vec3 a = mix(vec3(.665,.755,.875), vec3(.965,.965,.960), li);
          /* Пойыз көлеңкесі: күнге қарай жол сызығына дейінгі биіктік вагоннан аласа болса */
          float ds = max(d - 1.2, 0.), hit = uH - (vS0() - ds * .56), hh = ds * .30;
          float sh = step(0., d - 1.) * smoothstep(4.3, 3.6, hh) * smoothstep(-2., 6., hit) * smoothstep(LEN + 3., LEN - 1., hit);
          a = mix(a, vec3(.555,.675,.835), sh * .82);
          vec3 m = mix(vec3(.050,.072,.235), vec3(.150,.200,.470), clamp(n.y * .9 + (w - .5) * .5 + (g - .5) * .2 - .12, 0., 1.));
          vec3 c = mix(a, m, uN);
          /* Жол: төсем, шпал, екі рельс */
          float aa = fwidth(d) + .02, bed = smoothstep(2.5, 1.7, abs(d) + (g - .5) * .8);
          float sl = smoothstep(.30, .2, abs(fract(vS / .8) - .5)) * smoothstep(1.35, 1.25, abs(d)) * smoothstep(90., 20., z);
          c = mix(c, c * mix(vec3(.70,.70,.72), vec3(.55), uN), bed * .75); c = mix(c, c * .55, sl);
          float ra = 1. - smoothstep(.07, .07 + aa, abs(abs(d) - .78)); c = mix(c, mix(vec3(.26,.26,.29), vec3(.05,.05,.12), uN), ra * mix(.9, .8, uN) * smoothstep(700., 250., z));
          float ed = smoothstep(.0, .5, abs(d) - 1.8) * smoothstep(4.4, 2.6, abs(d)); c *= 1. - ed * .10;
          vec3 q = lamp(vR, 0.); c += q * (.40 + .85 * c) * mix(1., .8, bed) + ra * q * .5;
          o = vec4(fin(c, vR), 1.); }`.replace('vS0()', '(vR.z + uCam.z)')),
        shade: R.prog(TRAIN + vStatic, TRAIN + VARY('in') + `out vec4 o; void main(){ float z = length(vR); float a = (1. - vC.y) * .34 * (1. - uN) * exp(-z / 420.); o = vec4(vec3(.36,.50,.70), a); }`),
        trees: R.prog(TRAIN + vTree, TRAIN + VARY('in') + `out vec4 o; void main(){ vec3 n = normalize(vNr); float li = clamp(dot(n, SUN) * .9 + .35, 0., 1.), k = fract(vC.a);
          vec3 a = mix(vec3(.115,.160,.170), vec3(.325,.405,.375), li * (.55 + .45 * vC.x)); a *= .55 + .55 * smoothstep(0., .5, vC.y);
          float sn = smoothstep(.50, .15, fract(vC.y * 5.2 + vC.x)) * smoothstep(.3, .9, li); a = mix(a, vec3(.88,.91,.94), sn * .32);
          vec3 m = mix(vec3(.010,.014,.052), vec3(.040,.055,.145), clamp(n.y * .5 + n.x * .35 + .2, 0., 1.)) * (.6 + .6 * vC.y); m += vec3(.10,.045,.035) * smoothstep(.4, 1., n.z) * .35 * vC.y;
          vec3 c = mix(a, m, uN); vec3 q = lamp(vR, vR.y + uCam.y); c += q * vec3(.42,.40,.36) * (.25 + .65 * clamp(.5 + n.x * .5 * sign(uCam.x - vR.x), 0., 1.));
          o = vec4(fin(c, vR), 1.); }`),
        solid: R.prog(TRAIN + vStatic, TRAIN + VARY('in') + `out vec4 o; void main(){ vec3 c = vC.rgb * mix(1.25 + .8 * max(dot(vNr, SUN), 0.), .22, uN); c += lamp(vR, vY) * .30; o = vec4(fin(c, vR), 1.); }`),
        cars: R.prog(TRAIN + `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aC; ${VARY('out')} out vec3 vP;
          void main(){ float s = uH - aP.z, k = (tx(s + 1.) - tx(s - 1.)) * .5, l = sqrt(1. + k * k); vec2 r = vec2(1., -k) / l; vP = aP;
            float sh = sin(uT * 9. + aC.x * 2.) * .012; vR = vec3(tx(s) + r.x * aP.x - uCam.x, aP.y + .35 + sh - uCam.y, s + r.y * aP.x - uCam.z);
            vNr = normalize(vec3(aN.x * r.x + aN.z * k / l, aN.y, -aN.z / l + aN.x * r.y)); vC = aC; vS = s; vY = aP.y; ${OUT} }`,
          TRAIN + VARY('in') + `in vec3 vP; out vec4 o; void main(){ vec3 n = normalize(vNr), v = normalize(-vR); if (dot(n, v) < 0.) n = -n;
            float u = vP.z - vC.x * 26.7, li = clamp(dot(n, SUN), 0., 1.), side = smoothstep(.80, .92, abs(n.x) + abs(n.z) * .3) * (1. - vC.y);
            float nose = vC.x < .5 ? smoothstep(9., 7.4, u) : 0.;
            vec3 red = mix(vec3(.60,.055,.075), vec3(.74,.10,.11), li), roof = mix(vec3(.38,.045,.065), vec3(.62,.085,.10), li);
            vec3 body = mix(red, roof, smoothstep(3.2, 3.7, vP.y)); body = mix(body, vec3(.93,.93,.94), smoothstep(.10, .04, abs(vP.y - 1.42)) * side); body = mix(body, vec3(.16,.16,.19), smoothstep(1.0, .85, vP.y));
            float hat = smoothstep(.86, .98, n.y); body = mix(body, vec3(.80,.36,.37), hat * .35);
            float aa = fwidth(vP.y) + .02, bw = 1. - smoothstep(.46, .46 + aa, abs(vP.y - 2.32));
            float f = abs(fract(u / 2.6) - .5), ax = fwidth(u) / 2.6 + .01, win = bw * (1. - smoothstep(.36, .36 + ax, f)) * smoothstep(1.6, 2.2, u) * smoothstep(24.6, 24., u) * side * (1. - nose);
            float strip = bw * side * (1. - nose) * smoothstep(.8, 1.2, u) * smoothstep(25.4, 25., u);
            float glass = nose * smoothstep(.0, .25, vP.y - 1.9) * smoothstep(3.3, 5.8, u) * smoothstep(8.4, 7.6, u) * (1. - vC.y);
            vec3 r = reflect(-v, n), env = sky(vec3(r.x, abs(r.y), r.z)); float fr = pow(1. - max(dot(n, v), 0.), 4.);
            vec3 a = body * (.60 + .62 * li + .15 * n.y) + env * (.05 + .30 * fr); a = mix(a, vec3(.075,.085,.115) + env * .16, max(strip * .9, glass)); a = mix(a, vec3(.12,.14,.18) + env * .24, win); a *= 1. - vC.y * .8;
            vec3 m = mix(vec3(.050,.035,.060), vec3(.17,.105,.115), clamp(n.y, 0., 1.)) + env * (.05 + .28 * fr); m = mix(m, vec3(.03,.03,.055) + env * .12, glass); m += vec3(1.,.55,.22) * .16 * side * smoothstep(3.4, 1.4, abs(vP.y - 2.3));
            float per = .82 + .18 * sin(floor(u / 2.6) * 4.7 + vC.x * 9.); m = mix(m, vec3(1.,.80,.46) * 1.12 * per, win); m *= 1. - vC.y * .85;
            float hl = nose * smoothstep(1.3, .2, u) * smoothstep(.5, 0., abs(vP.y - 1.05)); m += vec3(1.,.93,.78) * hl; a += vec3(1.,.95,.85) * hl * .7;
            o = vec4(fin(mix(a, m, uN), vR), 1.); }`),
        lamps: R.prog(TRAIN + vLamp, TRAIN + fLamp), glow: R.prog(TRAIN + vGlow, TRAIN + fGlow),
        flakes: R.prog(TRAIN + `layout(location=0) in vec4 aP; out float vA; void main(){ vec3 b = vec3(70., 34., 90.); vec3 p = aP.xyz * b; p.y -= uT * (1.6 + aP.w * 1.6); p.x += sin(uT * .7 + aP.w * 40.) * 1.2 - uT * 1.1; p.z -= uCam.z * 1.; p = mod(p, b); 
            vec3 r = vec3(p.x - 35., p.y - 20., p.z + 6.); gl_Position = uVP * vec4(r.x, r.y, -r.z, 1.); gl_PointSize = clamp(uR.y * .11 / r.z, 1., 7.); vA = smoothstep(6., 14., r.z) * smoothstep(96., 60., r.z) * (.35 + .5 * aP.w); }`,
          TRAIN + `in float vA; out vec4 o; void main(){ float r = length(gl_PointCoord - .5) * 2.; o = vec4(mix(vec3(1.), vec3(.55,.62,.95), uN), smoothstep(1., .2, r) * vA * mix(.85, .5, uN)); }`),
      };
      return { P, ground, trees, shadows, masts, cars, hills, lamps, flakes };
    },
    view(t, wide) {
      const head = t * 27, back = wide ? 97 : 98, cs = head - back;
      const x = tx(cs) + (wide ? 21 : 17) + Math.sin(t * .31) * .7, yaw = Math.atan2(tx(head) - x, back) - (wide ? .10 : .012); // пойыздың басы кадрдан шықпайды
      return { head: ((head % L1) + L1) % L1, x, y: (wide ? 14.5 : 18) + Math.sin(t * .23) * .6, s: (((head % L1) + L1) % L1) - back, yaw, pitch: wide ? -.165 : -.148, fov: wide ? 34 : 43 };
    },
    glows(v, n) {
      const g = [], at = (a, up, lat) => { const s = v.head - a, k = slope(s); return [tx(s) + lat - v.x, up - v.y, s - k * lat - v.s]; };
      for (let i = 0; i < 10; i++) g.push([...at(6 + i * 13.3, 2.7, 1.2), 7.5, 1, .55, .2, .15 * n]);
      g.push([...at(-1, 1.6, 0), 4.6, 1, .84, .55, .85 * n], [...at(-10, 1.8, 0), 12, 1, .8, .55, .22 * n]);
      return g;
    },
    draw(R, o, v) {
      R.sky(o.P.sky); R.draw(o.P.hills, o.hills); R.add(o.P.lamps, o.lamps, 'POINTS');
      R.draw(o.P.ground, o.ground); R.blend(o.P.shade, o.shadows); R.draw(o.P.cars, o.cars); R.draw(o.P.solid, o.masts); R.draw(o.P.trees, o.trees);
      R.glow(o.P.glow, this.glows(v, R.n)); R.blend(o.P.flakes, o.flakes, 'POINTS');
    },
  };

  /* ================= 2. КЕМЕ ================= */

  const SEA = HEAD + `
const vec3 SUND = normalize(vec3(-.62, .30, .72)), MOON = normalize(vec3(-.765, .082, .640));
float fbm(vec2 p){ float a = .5, r = 0.; for (int i = 0; i < 4; i++) { r += a * vn(p, 4096.); p = p * 2.03 + 11.; a *= .5; } return r; }
vec3 grad(float e){
  vec3 a = mix(vec3(.93,.90,.84), vec3(.74,.86,.91), smoothstep(-.02, .10, e)); a = mix(a, vec3(.36,.62,.82), smoothstep(.08, .50, e));
  vec3 n = mix(vec3(.98,.62,.48), vec3(.62,.33,.44), smoothstep(-.01, .06, e)); n = mix(n, vec3(.21,.16,.36), smoothstep(.04, .16, e)); n = mix(n, vec3(.022,.060,.150), smoothstep(.12, .36, e));
  return mix(a, n, uN); }
vec3 sky(vec3 d, float hi){
  vec3 c = grad(d.y), l = mix(SUND, MOON, uN); float m = max(dot(d, l), 0.);
  if (hi > .5 && d.y > .004) {
    vec2 q = d.xz / (d.y + .10) * .95 + vec2(uT * .006, 0.); float f = smoothstep(.50, .80, fbm(q + 30.)) * smoothstep(.0, .10, d.y);
    c = mix(c, mix(vec3(.985,.975,.955), mix(vec3(.86,.45,.44), vec3(.16,.14,.30), smoothstep(.02, .22, d.y)), uN), f * mix(.72, .55, uN));
    vec2 s = vec2(atan(d.x, d.z) * 90., d.y * 90.), i = floor(s); float r = h1(i + 7.); vec2 g = fract(s) - .5 - (vec2(h1(i), h1(i + 3.)) - .5) * .7;
    c += uN * (1. - f) * step(.94, r) * smoothstep(.09, 0., length(g)) * smoothstep(.12, .3, d.y) * (.4 + .3 * sin(uT * 2. + r * 400.));
    c = mix(c, vec3(1.,.93,.80), uN * smoothstep(.99968, .99977, m) * .98);
  }
  c += mix(vec3(1.,.93,.78) * (pow(m, 14.) * .20 + pow(m, 220.) * .55), vec3(1.,.80,.66) * (pow(m, 60.) * .10 + pow(m, 700.) * .34), uN);
  return c; }
vec3 fogc(vec3 r){ return grad(.012) * mix(1., .80, uN); }
vec3 fin(vec3 c, vec3 r){ float f = 1. - exp(-pow(length(r) / 900., 1.6)); return mix(c, fogc(r), clamp(f, 0., 1.)) + dither(); }
const float LS = 600.;
/* Толқын: x бойымен еркін, s бойымен қайталанатын синустар мен ұсақ шу. Қайтаратыны: еңістік */
vec2 wave(vec2 p, float z){
  float w = TAU / LS; vec2 g = vec2(0.);
  g += vec2(.45, .89) * .075 * cos(w * dot(p, vec2(7., 14.)) + uT * .85);
  g += vec2(-.60, .80) * .085 * cos(w * dot(p, vec2(-17., 23.)) + uT * 1.3) * exp(-z / 900.);
  g += vec2(.93, .37) * .085 * cos(w * dot(p, vec2(40., 16.)) + uT * 1.7) * exp(-z / 520.);
  g += vec2(-.24, .97) * .085 * cos(w * dot(p, vec2(-17., 70.)) - uT * 2.2) * exp(-z / 260.);
  vec2 q = p * .9 + vec2(uT * .5, uT * .36); float e = .35, a = vn(q, 540.), b = vn(q + vec2(e, 0.), 540.), c = vn(q + vec2(0., e), 540.); g += vec2(b - a, c - a) * .62 * exp(-z / 130.);
  q = p * 2.4 + vec2(-uT * .8, uT * .9); a = vn(q, 1440.); b = vn(q + vec2(e, 0.), 1440.); c = vn(q + vec2(0., e), 1440.); g += vec2(b - a, c - a) * .75 * exp(-z / 60.);
  return g; }
/* Кеменің шайқалуы */
mat3 sway(){ float r = sin(uT * .8) * .045 + .05, p = sin(uT * .63 + 1.) * .030; float c = cos(r), s = sin(r), k = cos(p), n = sin(p); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.) * mat3(1., 0., 0., 0., k, n, 0., -n, k); }
float heave(){ return sin(uT * .9) * .22; }
`;
  const LANT = [[1.9, 3.6, -7.6], [1.5, 3.1, .4], [.3, 3.7, 9.4]];

  const sea = {
    make(R) {
      const g = shape(), wood = [.42, .27, .17, 2], hull = [.10, .16, .24, 0];
      // Корпус: көлденең қималар, тұмсыққа қарай сүйірленеді
      const beam = (z) => 2.75 * Math.pow(clamp(1 - Math.pow(Math.max(0, (z + 1) / 11), 2.4), 0, 1), .8) * mix(.74, 1, smooth(-9, -4, z));
      const sheer = (z) => 1.75 + .0135 * (z + 1) * (z + 1), keel = (z) => -1.7 + 1.9 * Math.pow(Math.max(0, (z - 4) / 6), 2) + 1.5 * smooth(-6, -9.4, z);
      const Z = [-9, -8.6, -7.5, -6, -4, -2, 0, 2, 4, 5.5, 7, 8, 9, 9.7, 10], K = [-1, -.985, -.93, -.80, -.48, 0, .48, .80, .93, .985, 1];
      const rings = Z.map((z) => K.map((k) => { const y = mix(keel(z), sheer(z), Math.pow(Math.abs(k), 2.6)); return [Math.sign(k) * beam(z) * Math.pow(Math.abs(k), .62) * (.90 + .10 * Math.abs(k)), y, z]; }));
      g.loft(rings, () => hull);
      for (let j = 0; j < K.length - 1; j++) g.tri([0, .6, -9], rings[0][j], rings[0][j + 1], hull);
      for (let i = 0; i < Z.length - 1; i++) { const a = rings[i], b = rings[i + 1], d = (p) => [p[0] * .95, p[1] - .28, p[2]]; const q = [d(a[0]), d(a[10]), d(b[10]), d(b[0])]; [0, 1, 2, 0, 2, 3].forEach((k) => g.put(q[k], [0, 1, 0], [.62, .45, .30, 2])); }
      g.box(0, 1.5, -5.6, 2.9, 1.5, 4.2, [.86, .82, .74, 5]); g.box(0, 3, -5.6, 3.2, .16, 4.6, wood); g.box(0, 1.5, 2.6, 1.8, .9, 2.4, [.86, .82, .74, 5]); g.box(0, 2.4, 2.6, 2, .12, 2.6, wood);
      // Діңгектер мен арқалықтар
      const pole = (a, b, w) => { const n = 5, r = [a, b].map((p, i) => Array.from({ length: n }, (_, j) => { const q = j / n * TAU, k = w * (i ? .6 : 1); return Math.abs(b[1] - a[1]) > Math.abs(b[2] - a[2]) ? [p[0] + Math.cos(q) * k, p[1], p[2] + Math.sin(q) * k] : [p[0] + Math.cos(q) * k, p[1] + Math.sin(q) * k, p[2]]; })); g.loft(r, () => wood, true); };
      pole([0, 1, -2.2], [0, 20.5, -3], .19); pole([0, 1, 4], [0, 18, 3.4], .17); pole([0, 2.3, 8.6], [0, 4.9, 15], .15);
      pole([0, 3.3, -2.3], [0, 3.8, -10.6], .11); pole([0, 13.2, -2.7], [0, 16.4, -8], .09); pole([0, 3.1, 3.9], [0, 3.4, -1.6], .10); pole([0, 12, 3.6], [0, 14.4, -.6], .08);
      // Желкен: төрт бұрышы мен желден иілген беті
      const sail = (A, B, C, D, bow) => { const n = 7, r = []; for (let i = 0; i <= n; i++) { const u = i / n, row = []; for (let j = 0; j <= n; j++) { const v = j / n, p = [0, 1, 2].map((k) => mix(mix(A[k], B[k], u), mix(D[k], C[k], u), v)); p[0] += Math.sin(u * Math.PI) * Math.sin(Math.min(1, v * 1.15) * Math.PI * .86) * bow; row.push(p); } r.push(row); } g.loft(r, (i, j) => [i / n, j / n, 0, 1]); };
      sail([0, 3.6, -2.6], [0, 4, -10.3], [0, 16.1, -7.8], [0, 13, -2.95], -1.5);
      sail([0, 3.4, 3.7], [0, 3.6, -1.4], [0, 14.1, -.5], [0, 12, 3.35], -1.2);
      sail([0, 13.6, -3], [0, 16.6, -7.6], [0, 19.6, -3.15], [0, 19.5, -3.1], -.5);
      sail([0, 4.2, 5.3], [0, 4.9, 14.6], [0, 17, 3.7], [0, 16.8, 3.65], -1.1);
      sail([0, 4.4, 4.7], [0, 3.6, 10.6], [0, 13.6, 3.85], [0, 13.4, 3.8], -.9);
      { const r = []; for (let i = 0; i <= 8; i++) r.push([[0, 20.4 - i * .055, -3 - i * .42], [0, 19.5 + i * .045, -3 - i * .42]]); g.loft(r, (i) => [i / 8, 0, 0, 4]); }
      LANT.forEach(([x, y, z]) => g.box(x * .86, y - .2, z, .26, .38, .26, [1, .8, .45, 3]));
      const ship = R.mesh(g.v);

      const b = shape();
      for (let i = 0; i < 6; i++) { const c = (w) => [i, w, 0, 0]; [-1, 1].forEach((k) => { b.tri([0, 0, .16], [k * .55, 0, .05], [0, 0, -.2], c(.45)); b.tri([k * .55, 0, .10], [k * 1.35, 0, -.22], [k * .5, 0, -.16], c(1)); }); b.tri([0, .02, .42], [.09, 0, -.3], [-.09, 0, -.3], c(0)); }
      const birds = R.mesh(b.v);
      const hills = R.strip(ridge(2200, 240, 0, (a) => 30 + 60 * Math.pow(Math.max(0, Math.sin(a * 2.2 + 3.6)), 1.5) + 34 * Math.max(0, Math.sin(a * 5.1 + 1.2)) + 9 * Math.sin(a * 13), -20)
        .concat(ridge(1500, 300, 1, (a) => 62 * Math.pow(Math.max(0, Math.sin(a * 3 + 5.05)), 1.3) + 12 * Math.max(0, Math.sin(a * 11 + 2)) * smooth(.1, .5, Math.sin(a * 3 + 5.05)) - 4, -20)));
      const P = {
        sky: R.prog(SEA + vSky, SEA + `in vec3 vD; out vec4 o; void main(){ vec3 d = normalize(vD);
          if (d.y > -.0004) { o = vec4(sky(d, 1.) + dither(), 1.); return; }
          float z = uCam.y / -d.y; vec3 r = d * z; vec2 p = r.xz + uCam.xz; vec2 gr = wave(p, z);
          /* Кеме ізі: екі қанат толқын мен көбікті жолақ */
          float a = -p.y + uH - 8.5, x = p.x, foam = 0., ax = abs(x), nz = vn(p * vec2(1.1, .8), 480.), nf = vn(p * vec2(3.1, 2.2), 1320.);
          float arm = ax - a * .27 - 1.6; foam += smoothstep(1.6 + a * .035, 0., abs(arm)) * smoothstep(-14., 2., a) * exp(-max(a, 0.) / 38.) * .75;
          foam += smoothstep(1.7 + a * .045, .3, ax) * smoothstep(-1., 2., a) * exp(-max(a, 0.) / 34.) * .95;
          float zz = p.y - uH, hb = 2.85 * pow(clamp(1. - pow(max(0., (zz + 1.) / 11.), 2.4), 0., 1.), .8); foam += smoothstep(1.15, 0., abs(ax - hb)) * step(-9.5, zz) * smoothstep(10.8, 9.5, zz) * .85;
          foam *= smoothstep(.30, .72, nz * .55 + nf * .55 + foam * .12);
          vec3 n = normalize(vec3(-gr.x, 1., -gr.y)); vec3 v = -d; float fr = .02 + .98 * pow(1. - max(dot(n, v), 0.), 5.); fr *= mix(1., .80, uN); fr = mix(fr, min(fr, .74), smoothstep(100., 900., z));
          vec3 rf = reflect(d, n); rf.y = abs(rf.y) + .015; rf = normalize(rf);
          float up = clamp(gr.x * 1.4 - gr.y * .7 + .35, 0., 1.);
          vec3 deep = mix(mix(vec3(.010,.215,.330), vec3(.050,.420,.500), up), mix(vec3(.030,.050,.130), vec3(.085,.110,.235), up), uN);
          vec3 c = mix(deep, sky(rf, 0.), fr);
          vec3 l = mix(SUND, MOON, uN); float s = max(dot(rf, l), 0.); c += mix(vec3(1.,.96,.86) * (pow(s, 420.) * 1.9 + pow(s, 50.) * .10), vec3(1.,.82,.66) * (pow(s, 420.) * 1.5 + pow(s, 60.) * .08), uN);
          vec3 w = vec3(1.,.62,.26) * uN;
          ${LANT.map(([lx, ly, lz]) => `{ vec3 q = vec3(${lx.toFixed(2)}, ${ly.toFixed(2)}, uH + (${lz.toFixed(2)})) - vec3(p.x, 0., p.y); float m = length(q); c += w * (pow(max(dot(rf, q / m), 0.), 90.) * 1.1 / (1. + m * .035) + .10 * exp(-m / 5.)); }`).join('\n          ')}
          c = mix(c, mix(vec3(.95,.975,.98), vec3(.42,.43,.58), uN), clamp(foam, 0., 1.) * .88);
          o = vec4(fin(c, r), 1.); }`),
        hills: R.prog(SEA + vRidge, SEA + `in vec4 vG; in vec3 vD; out vec4 o; void main(){ float l = floor(vG.w); vec3 d = normalize(vD); if (vD.y < -uCam.y) discard;
          vec3 c = mix(mix(vec3(.62,.73,.80), vec3(.47,.60,.66), l), mix(vec3(.40,.25,.42), vec3(.20,.14,.30), l), uN); c = mix(c, grad(.02), mix(.40, .22, l) + .30 * exp(-(vD.y + uCam.y) / 14.)); o = vec4(c + dither(), 1.); }`),
        ship: R.prog(SEA + `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aC; ${VARY('out')} out vec3 vP;
          void main(){ mat3 m = sway(); vec3 p = aP; if (aC.a > 3.5) p.x += sin(uT * 7. - aC.x * 6.) * .5 * aC.x; if (aC.a > .5 && aC.a < 1.5) p.x += sin(uT * 2.1 + aP.y * .5) * .05;
            p = m * p; p.y += heave(); vP = aP; vNr = m * aN; vY = p.y; if (uP.x > .5) { p.y = -p.y * .94; vNr.y = -vNr.y; }
            vR = vec3(p.x - uCam.x, p.y - uCam.y, p.z + uH - uCam.z); vC = aC; vS = aP.z; ${OUT} if (uP.x > .5) gl_Position.x += sin(vY * 1.7 + uT * 2.4) * .0038 * gl_Position.w * min(vY * .3, 1.); }`,
          SEA + VARY('in') + `in vec3 vP; out vec4 o; void main(){ if (vY < .12) discard;
            vec3 n = normalize(vNr), v = normalize(-vR); if (dot(n, v) < 0.) n = -n; float li = clamp(dot(n, SUND) * .8 + .2, 0., 1.), k = vC.a; vec3 a, m;
            vec3 low = vec3(1.,.58,.24) * exp(-max(vP.y - 3., 0.) / 5.5);
            if (k < .5) { float st = smoothstep(.10, .05, abs(vP.y - (1.32 + .0135 * (vP.z + 1.) * (vP.z + 1.)))); float wl = smoothstep(.62, .52, vP.y); vec3 b = mix(vec3(.075,.155,.255), vec3(.56,.13,.10), wl); b = mix(b, vec3(.93,.90,.83), st);
              a = b * (.72 + .7 * li) + grad(.1) * .07; m = b * vec3(.30,.27,.42) + vec3(.02,.018,.045); }
            else if (k < 1.5) { float seam = smoothstep(.035, .0, abs(fract(vC.y * 6.) - .5) - .465 + .035) * 0.; float bk = clamp(dot(-n, SUND) * .5 + .5, 0., 1.);
              a = mix(vec3(.80,.80,.80), vec3(1.,.985,.945), li) * (.90 + .13 * bk); a *= 1. - .055 * smoothstep(.46, .5, abs(fract(vC.y * 6.) - .5));
              m = mix(vec3(.25,.20,.36), vec3(.56,.40,.50), clamp(vP.y / 20., 0., 1.)) * (.75 + .35 * li) + low * .62; m *= 1. - .08 * smoothstep(.46, .5, abs(fract(vC.y * 6.) - .5)); }
            else if (k < 2.5) { a = vC.rgb * (.62 + .75 * li); m = vC.rgb * vec3(.32,.28,.42) + low * .30 * vC.rgb; }
            else if (k < 3.5) { a = vec3(.95,.80,.52); m = vec3(1.25,.98,.62); }
            else if (k < 4.5) { a = vec3(.02,.60,.72) * (.7 + .4 * li); m = a * .42; }
            else { float f = abs(fract((vP.z + .2) / 1.05) - .5), w = step(f, .24) * step(abs(vP.y - 2.28), .30) * step(.9, abs(n.x) + .25); a = mix(vC.rgb * (.66 + .5 * li), vec3(.10,.16,.22), w); m = mix(vC.rgb * vec3(.34,.29,.42) + low * .2, vec3(1.2,.86,.45), w); }
            vec3 c = mix(a, m, uN); if (uP.x > .5) { o = vec4(mix(c, mix(vec3(.02,.24,.34), vec3(.02,.04,.10), uN), .38), (.46 * exp(-vY / 11.)) * (.66 + .34 * sin(vY * 5. + vS * .6 + uT * 3.))); return; }
            o = vec4(fin(c, vR), 1.); }`),
        birds: R.prog(SEA + `layout(location=0) in vec3 aP; layout(location=2) in vec4 aC; out float vK; void main(){ float i = aC.x, a = uT * (.16 + .02 * i) + i * 2.1, fl = sin(uT * (5.2 + i * .4) + i) * smoothstep(-.3, .6, sin(uT * .7 + i * 1.7));
            vec3 p = aP * 1.15; p.y += abs(aP.x) * fl * .75 * aC.y; vec2 f = vec2(-sin(a), cos(a) * .7); f = normalize(f); p.xz = mat2(f.y, -f.x, f.x, f.y) * p.xz;
            vec3 w = vec3(cos(a) * (13. + i * 3.) - 2., 15. + i * 1.7 + sin(uT * .4 + i) * 1.4, uH + sin(a) * (9. + i * 2.) + 2.) + p - uCam; vK = aC.y; gl_Position = uVP * vec4(w.x, w.y, -w.z, 1.); }`,
          SEA + `in float vK; out vec4 o; void main(){ o = vec4(mix(mix(vec3(.97), vec3(.46,.52,.58), smoothstep(.7, 1., vK)), vec3(.16,.12,.24), uN), 1.); }`),
        glow: R.prog(SEA + vGlow, SEA + fGlow),
      };
      return { P, ship, birds, hills };
    },
    view(t, wide) {
      const head = (t * 6) % 600, x = wide ? 76 : 74, back = wide ? 52 : 49, y = (wide ? 9.5 : 12.5) + Math.sin(t * .5) * .35;
      return { head, x, y, s: head - back, yaw: -Math.atan2(x, back) + (wide ? -.20 : .006) + Math.sin(t * .11) * .015, pitch: wide ? -.150 : -.105, fov: wide ? 34 : 42 };
    },
    glows(v, n, t) {
      const r = Math.sin(t * .8) * .045 + .05, hv = Math.sin(t * .9) * .22;
      const g = LANT.map(([x, y, z]) => [x * .86 - y * r - v.x, y + hv + x * r - v.y, v.head + z - v.s, 2.6, 1, .66, .30, .55 * n]);
      const f = Math.pow(Math.max(0, Math.sin(t * 1.05)), 14); g.push([-1180, 62, 900, 60 + 60 * f, 1, .86, .62, (.25 + .9 * f) * n]);
      return g;
    },
    draw(R, o, v, t) {
      R.sky(o.P.sky); R.draw(o.P.hills, o.hills);
      const gl = R.gl; R.u.p = [1, 0, 0, 0]; gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); R.draw(o.P.ship, o.ship); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT); R.u.p = [0, 0, 0, 0];
      R.draw(o.P.ship, o.ship); R.draw(o.P.birds, o.birds); R.glow(o.P.glow, this.glows(v, R.n, t));
    },
  };

  /* ================= 3. ӘУЕ ШАРЫ ================= */

  const L3 = 2400, CELL = 30;
  const hash2 = (i, j) => { let n = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const pn = (x, s, m) => { const i = Math.floor(x), j = Math.floor(s), f = x - i, g = s - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), w = (q) => ((q % m) + m) % m; return mix(mix(hash2(i, w(j)), hash2(i + 1, w(j)), u), mix(hash2(i, w(j + 1)), hash2(i + 1, w(j + 1)), u), v); };
  const river = (s) => 90 * Math.sin(TAU * s / L3 * 2) + 50 * Math.sin(TAU * s / L3 * 5 + 1);
  const landH = (x, s) => {
    let r = 0, a = 1; [6, 12, 24, 48].forEach((m, i) => { const w = L3 / m, n = 1 - Math.abs(pn(x / w + i * 17, s / w, m) * 2 - 1); r += Math.pow(n, 1.7) * a; a *= .46; });
    const d = Math.abs(x - river(s)), v = smooth(110, 640, d);
    return -9 + smooth(24, 125, d) * 17 + v * r * 215 + (1 - v) * r * 5;
  };
  // Шарлар камераға қатысты тұрады: [x, y, алға, өлшем, өрнек]
  const BALL = [[12, -1, 108, 9.6, 0], [-34, 5, 190, 9, 1], [62, 13, 260, 9, 2], [-95, -6, 330, 9, 3], [-15, -32, 300, 9, 4], [130, 14, 470, 9, 5], [-26, 34, 540, 9, 2], [-190, 26, 620, 9, 0], [215, 46, 760, 9, 1]];

  const AIR = HEAD + `const float L = ${L3}., B = 120.;
${WRAP}
const vec3 SUN = normalize(vec3(-.70, .46, .30));
vec3 sky(vec3 d){ float e = d.y / length(d), x = d.x / length(d);
  vec3 a = mix(vec3(.985,.895,.775), vec3(.865,.905,.915), smoothstep(-.02, .12, e)); a = mix(a, vec3(.475,.700,.880), smoothstep(.08, .46, e));
  vec3 n = mix(vec3(1.,.735,.505), vec3(.93,.470,.430), smoothstep(-.02, .05, e)); n = mix(n, vec3(.46,.275,.470), smoothstep(.03, .14, e)); n = mix(n, vec3(.125,.140,.360), smoothstep(.11, .25, e)); n = mix(n, vec3(.035,.060,.190), smoothstep(.22, .40, e));
  vec3 c = mix(a, n, uN); c += mix(vec3(.12,.07,.01), vec3(.16,.07,.03), uN) * exp(-pow((x + .45) * 1.7, 2.)) * smoothstep(.35, 0., e); return c; }
vec3 fogc(vec3 r){ return mix(mix(vec3(.80,.860,.895), vec3(.93,.885,.810), smoothstep(.5, -.6, r.x / length(r))), mix(vec3(.300,.225,.420), vec3(.560,.330,.440), smoothstep(.4, -.6, r.x / length(r))), uN); }
vec3 fin(vec3 c, vec3 r){ float z = length(r), y = r.y + uCam.y; float f = 1. - exp(-pow(z / 1150., 1.5)); f = max(f, (1. - exp(-z / 620.)) * .62 * exp(-max(y, 0.) / 46.)); return mix(c, fogc(r), clamp(f, 0., 1.)) + dither(); }
float burn(float i){ return smoothstep(.55, .95, sin(uT * (.55 + i * .07) + i * 2.4)) * (.86 + .14 * sin(uT * 31. + i)); }
vec3 where(vec4 b, float i){ return vec3(0., uP.z, 0.) + vec3(b.x + sin(uT * .050 + i * 1.9) * (2.5 + b.z * .035), b.y + sin(uT * .21 + i * 2.7) * (.9 + b.z * .012), b.z + sin(uT * .037 + i) * (3. + b.z * .03)); }
`;

  const air = {
    make(R) {
      const rnd = seeded(21), g = shape(), n = L3 / CELL, H = [];
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) H.push(landH(-1200 + i * CELL, (j % n) * CELL));
      const y = (i, j) => H[j * (n + 1) + i];
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = -1200 + i * CELL, p = (a, b) => [x + a * CELL, y(i + a, j + b), b * CELL], c = [rnd(), 0, 0, 0], e = [rnd(), 0, 0, 0], s = j * CELL;
        if ((i + j) & 1) { g.tri(p(0, 0), p(0, 1), p(1, 1), c, s); g.tri(p(0, 0), p(1, 1), p(1, 0), e, s); } else { g.tri(p(0, 0), p(0, 1), p(1, 0), c, s); g.tri(p(1, 0), p(0, 1), p(1, 1), e, s); }
      }
      const land = R.mesh(g.v), inst = [];
      for (let k = 0; k < 9000 && inst.length < 2300 * 8; k++) {
        const x = (rnd() - .5) * 1500, s = rnd() * L3, h = landH(x, s);
        if (h < 5 || h > 125 || pn(x / 60, s / 60, 40) < .46) continue;
        inst.push(x, h - 1.5, s, 11 + rnd() * 9, rnd() * TAU, rnd(), 1.1, 0);
      }
      const trees = R.mesh(fir(3, 6), inst);
      // Шар: тамшы пішінді күмбез, бөліктері сәл томпақ
      const b = shape(), rings = [], C = 32, M = 15;
      for (let i = 0; i <= M; i++) {
        const u = i / M, an = u * Math.PI * .70, r0 = u < .82 ? Math.sin(an / .82 * .92) : 0, k = smooth(.62, 1, u);
        const yy = mix(Math.cos(u * Math.PI * .80), -1.42, k * k), rr = Math.max(.015, mix(Math.sin(Math.min(u * Math.PI * .80, Math.PI)), .17, k));
        rings.push(Array.from({ length: C }, (_, j) => { const q = j / C * TAU, w = rr * (1 + .035 * Math.abs(Math.sin(q * 8)) * Math.sin(u * Math.PI)); return [Math.cos(q) * w, yy, Math.sin(q) * w]; }));
      }
      b.loft(rings, (i, j) => [j / C, i / M, 0, 0], true);
      b.box(0, -2.13, 0, .34, .26, .34, [.45, .29, .17, 1]); b.box(0, -1.885, 0, .37, .035, .37, [.25, .16, .10, 1]); b.box(0, -1.60, 0, .06, .07, .06, [.3, .3, .3, 2]); b.box(0, -1.625, 0, .29, .022, .29, [.2, .15, .12, 1]);
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([p, q]) => { const w = .02; b.quad([p * .16 - w, -1.88, q * .16], [p * .16 + w, -1.88, q * .16], [p * .12 + w, -1.40, q * .12], [p * .12 - w, -1.40, q * .12], [.2, .15, .12, 1]); });
      const balls = R.mesh(b.v, BALL.flatMap(([x, yy, z, k, id], i) => [x, yy, z, k, i * 1.1, id, i, 0]));
      const hills = R.strip(ridge(2350, 200, 0, (a) => 150 + 90 * Math.abs(Math.sin(a * 4.1 + .7)) + 60 * Math.abs(Math.sin(a * 9.7)) + 30 * Math.abs(Math.sin(a * 23)), -40));
      const P = {
        sky: R.prog(AIR + vSky, AIR + `in vec3 vD; out vec4 o; void main(){ vec3 d = normalize(vD), c = sky(d); vec2 p = d.xz / (abs(d.y) + .16); float f = 0., a = .5; vec2 q = p * vec2(.7, 1.6) + vec2(uT * .004, 50.); for (int i = 0; i < 4; i++) { f += a * vn(q, 4096.); q = q * 2.1 + 9.; a *= .5; }
          f = smoothstep(.52, .86, f) * smoothstep(.02, .14, d.y); c = mix(c, mix(vec3(1.,.985,.96), mix(vec3(.96,.50,.46), vec3(.30,.22,.46), smoothstep(.05, .28, d.y)), uN), f * mix(.75, .55, uN));
          vec2 s = vec2(atan(d.x, d.z) * 90., d.y * 90.), i = floor(s); float r = h1(i + 7.); vec2 g = fract(s) - .5 - (vec2(h1(i), h1(i + 3.)) - .5) * .7; c += uN * step(.95, r) * smoothstep(.09, 0., length(g)) * smoothstep(.17, .34, d.y) * .6; o = vec4(c + dither(), 1.); }`),
        hills: R.prog(AIR + vRidge, AIR + `in vec4 vG; in vec3 vD; out vec4 o; void main(){ vec3 c = mix(vec3(.66,.75,.83), vec3(.27,.20,.40), uN); float y = vD.y + uCam.y; c = mix(c, vec3(.93,.945,.96), smoothstep(190., 260., y + sin(vG.x * 90.) * 18.) * .55 * (1. - uN)); c = mix(c, fogc(vD), .50 + .40 * exp(-max(y, 0.) / 130.)); o = vec4(c + dither(), 1.); }`),
        land: R.prog(AIR + vStatic, AIR + VARY('in') + `out vec4 o; void main(){ vec3 n = normalize(vNr); if (n.y < 0.) n = -n; float li = clamp(dot(n, SUN) * 1.25 + .08, 0., 1.), t = vC.x, x = vR.x + uCam.x;
          float g = vn(vec2(x, vS) / 12., 200.), sn = smoothstep(168., 186., vY + t * 34. + g * 10. - (1. - n.y) * 60.), ro = smoothstep(.80, .62, n.y + g * .08);
          vec3 b = mix(mix(vec3(.43,.545,.270), vec3(.58,.605,.300), t), vec3(.39,.49,.26), g * .5); b = mix(b, mix(vec3(.50,.465,.435), vec3(.60,.545,.490), t), max(ro, smoothstep(85., 150., vY))); b = mix(b, vec3(.965,.970,.985), sn);
          vec3 a = b * mix(vec3(.52,.60,.76), vec3(1.10,1.02,.90), li);
          vec3 m = b * mix(vec3(.215,.225,.540), vec3(.720,.470,.660), li * .9 + .05);
          vec3 c = mix(a, m, uN);
          if (vY < 0.) { vec3 v = normalize(vR); float w = (vn(vec2(x * .10, vS * .06 + uT * .25), 144.) - .5) * .06; vec3 r = vec3(v.x + w, abs(v.y) + .02, v.z); c = mix(mix(vec3(.10,.34,.42), vec3(.06,.09,.22), uN), sky(r), .62); }
          o = vec4(fin(c, vR), 1.); }`),
        trees: R.prog(AIR + vTree, AIR + VARY('in') + `out vec4 o; void main(){ vec3 n = normalize(vNr); float li = clamp(dot(n, SUN) + .2, 0., 1.); vec3 a = mix(vec3(.105,.205,.165), vec3(.36,.47,.23), li * (.6 + .4 * vC.x)), m = mix(vec3(.035,.045,.130), vec3(.21,.135,.21), li); o = vec4(fin(mix(a, m, uN) * (.7 + .4 * vC.y), vR), 1.); }`),
        balls: R.prog(AIR + `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aC; layout(location=4) in vec4 iP; layout(location=5) in vec4 iQ; ${VARY('out')} flat out vec2 vI; out vec3 vP;
          void main(){ float a = iQ.x + uT * .035, c = cos(a), s = sin(a); mat2 m = mat2(c, s, -s, c); vec3 p = aP; float t = sin(uT * .5 + iQ.z * 2.) * .025; p.x -= p.y * t; p.xz = m * p.xz; vNr = aN; vNr.xz = m * aN.xz; vP = aP;
            vR = where(iP, iQ.z) + p * iP.w; vC = aC; vI = iQ.yz; vS = aC.x; vY = aP.y; ${OUT} }`,
          AIR + VARY('in') + `flat in vec2 vI; in vec3 vP; out vec4 o; void main(){ vec3 n = normalize(vNr), v = normalize(-vR); if (dot(n, v) < 0.) n = -n; float li = clamp(dot(n, SUN) * .75 + .32, 0., 1.), fl = burn(vI.y), k = vC.a;
            float q = atan(vP.z, vP.x) / TAU + .5, y = vP.y; vec3 A, S, G = vec3(.985,.745,.235); int id = int(vI.x + .5);
            if (id == 0) { A = vec3(.02,.56,.70); S = vec3(.97,.955,.91); } else if (id == 1) { A = vec3(.86,.22,.17); S = vec3(.985,.79,.30); } else if (id == 2) { A = vec3(.96,.55,.16); S = vec3(.98,.93,.82); } else if (id == 3) { A = vec3(.42,.28,.66); S = vec3(.95,.62,.60); } else if (id == 4) { A = vec3(.12,.50,.36); S = vec3(.97,.88,.55); } else { A = vec3(.87,.33,.44); S = vec3(.98,.94,.88); }
            float g = step(.5, fract(q * 8.)); vec3 c = mix(A, S, g);
            /* Белдеу: тұмарша өрнегі */
            float bd = smoothstep(.27, .25, abs(y - .06)); float tr = fract(q * 16.) - .5, z = (y + .19) / .5; float tri = step(abs(tr), .46 * (1. - z)) * step(0., z) , ti = step(abs(tr), .22 * (1. - z * 1.6)) * step(.08, z);
            c = mix(c, mix(mix(A * .62, G, tri), A * .62, ti), bd); c = mix(c, G, smoothstep(.045, .03, abs(abs(y - .06) - .29))); c = mix(c, A, smoothstep(.90, .92, y)); c = mix(c, A * .7, smoothstep(-1.22, -1.26, y));
            c *= 1. - .16 * smoothstep(.10, .0, abs(fract(q * 16. + .5) - .5));
            vec3 a = c * mix(vec3(.60,.62,.76), vec3(1.10,1.04,.95), li) + pow(1. - max(dot(n, v), 0.), 3.) * vec3(.10,.12,.14);
            float in_ = smoothstep(1.05, -1.3, y) * .75 + .35; vec3 m = c * mix(vec3(.16,.14,.30), vec3(.46,.30,.38), li) + c * vec3(1.18,.70,.36) * in_ * (.74 + .60 * fl);
            if (k > .5) { a = vC.rgb * (.65 + .6 * li); m = vC.rgb * vec3(.40,.30,.36) + vC.rgb * vec3(1.,.55,.25) * fl * .8; if (k > 1.5) { a += vec3(1.,.70,.25) * fl; m = vec3(1.2,.85,.45); } }
            o = vec4(fin(mix(a, m, uN), vR * mix(1., .62, uN)), 1.); }`),
        glow: R.prog(AIR + vGlow, AIR + fGlow),
      };
      return { P, land, trees, balls, hills };
    },
    view(t, wide) {
      const s = (t * 7) % L3;
      return { head: 0, x: river(s + 200) * .35 + Math.sin(t * .05) * 10, y: 128 + Math.sin(t * .13) * 5, s, yaw: Math.sin(t * .045) * .06 + (wide ? -.10 : .02), pitch: wide ? -.150 : -.120, fov: wide ? 36 : 44, p: [0, 0, wide ? 5 : 0, 0] };
    },
    glows(v, n, t) {
      return BALL.slice(0, 8).map(([x, y, z, k], i) => {
        const f = smooth(.55, .95, Math.sin(t * (.55 + i * .07) + i * 2.4));
        return [x + Math.sin(t * .050 + i * 1.9) * (2.5 + z * .035), y + Math.sin(t * .21 + i * 2.7) * (.9 + z * .012) - k * .75 + v.p[2], z + Math.sin(t * .037 + i) * (3 + z * .03), k * 2, 1, .56, .24, (.10 + .22 * f) * n];
      });
    },
    draw(R, o, v, t) { R.sky(o.P.sky); R.draw(o.P.hills, o.hills); R.draw(o.P.land, o.land); R.draw(o.P.trees, o.trees); R.draw(o.P.balls, o.balls); R.glow(o.P.glow, this.glows(v, R.n, t)); },
  };

  const SCENES = { train, sea, air };

  /* ---------- WebGL ---------- */

  function renderer(cv) {
    const gl = cv.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'low-power', stencil: false });
    if (!gl) return null;
    const R = { gl, n: 0, u: {} };
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    R.prog = (v, f) => { const p = gl.createProgram(), fc = (src, d) => src.replace('es\n', 'es\n#define FC ' + d + '\n'), a = sh(gl.VERTEX_SHADER, fc(v, 'vec4(0.)')), b = sh(gl.FRAGMENT_SHADER, fc(f, 'gl_FragCoord')); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); return { p, a, b, u: {} }; };
    // Қатені тек соңында тексереміз: компиляция қатар жүреді
    R.check = (list) => list.forEach((x) => { if (!gl.getProgramParameter(x.p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('shader: ' + (gl.getShaderInfoLog(x.a) || '') + (gl.getShaderInfoLog(x.b) || '') + (gl.getProgramInfoLog(x.p) || '')); });
    const buf = (data) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); };
    R.mesh = (v, inst) => {
      const a = gl.createVertexArray(); gl.bindVertexArray(a); buf(v);
      [[0, 3, 0], [1, 3, 3], [2, 4, 6], [3, 1, 10]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, N * 4, o * 4); });
      if (inst) { buf(inst); [[4, 0], [5, 4]].forEach(([l, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, o * 4); gl.vertexAttribDivisor(l, 1); }); }
      gl.bindVertexArray(null);
      return { a, n: v.length / N, i: inst ? inst.length / 8 : 0 };
    };
    R.strip = (v) => { const a = gl.createVertexArray(); gl.bindVertexArray(a); buf(v); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); return { a, n: v.length / 4, i: 0 }; };
    const none = gl.createVertexArray();
    const use = (x) => {
      gl.useProgram(x.p);
      const at = (k) => (k in x.u ? x.u[k] : (x.u[k] = gl.getUniformLocation(x.p, k))), u = R.u;
      gl.uniformMatrix4fv(at('uVP'), false, u.vp); gl.uniformMatrix3fv(at('uInv'), false, u.inv); gl.uniform3fv(at('uCam'), u.cam); gl.uniform2fv(at('uR'), u.r); gl.uniform4fv(at('uP'), u.p);
      gl.uniform1f(at('uT'), u.t); gl.uniform1f(at('uN'), R.n); gl.uniform1f(at('uH'), u.h); gl.uniform1f(at('uTan'), u.tan);
      return at;
    };
    const go = (m, mode) => { gl.bindVertexArray(m.a); if (m.i) gl.drawArraysInstanced(gl[mode || 'TRIANGLES'], 0, m.n, m.i); else gl.drawArrays(gl[mode || 'TRIANGLES'], 0, m.n); };
    R.draw = (x, m) => { use(x); go(m); };
    R.sky = (x) => { gl.disable(gl.DEPTH_TEST); use(x); gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST); };
    R.blend = (x, m, mode) => { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); use(x); go(m, mode); gl.depthMask(true); gl.disable(gl.BLEND); };
    R.add = (x, m, mode) => { if (R.n < .02) return; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); use(x); go(m, mode); gl.depthMask(true); gl.disable(gl.BLEND); };
    R.glow = (x, list) => {
      list = list.filter((g) => g[7] > .004 && g[2] > 1).slice(0, 32);
      if (!list.length) return;
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
      const at = use(x);
      gl.uniform4fv(at('uG'), list.flatMap((g) => g.slice(0, 4))); gl.uniform4fv(at('uGc'), list.flatMap((g) => [g[4] * g[7], g[5] * g[7], g[6] * g[7], 1]));
      gl.bindVertexArray(none); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, list.length);
      gl.depthMask(true); gl.disable(gl.BLEND);
    };
    R.camera = (v, w, h, t) => {
      const T = Math.tan(v.fov * Math.PI / 360), near = 2, far = 2600, cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = -Math.sin(v.pitch);
      // Әлем (x, y, -s) → көз: алдымен бұрылыс (yaw оңға), сосын еңкею
      const V = [cy, sp * sy, -cp * sy, 0, 0, cp, sp, 0, sy, -sp * cy, cp * cy, 0, 0, 0, 0, 1]; // бағандармен
      const a = w / h, P = [1 / (T * a), 0, 0, 0, 0, 1 / T, 0, 0, 0, 0, -(far + near) / (far - near), -1, 0, 0, -2 * far * near / (far - near), 0];
      const M = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) M[c * 4 + r] = P[r] * V[c * 4] + P[4 + r] * V[c * 4 + 1] + P[8 + r] * V[c * 4 + 2] + P[12 + r] * V[c * 4 + 3];
      const inv = new Float32Array([V[0], V[4], V[8], V[1], V[5], V[9], V[2], V[6], V[10]]);
      R.u = { vp: M, inv, cam: [v.x, v.y, v.s], r: [w, h], t, h: v.head || 0, tan: T, p: v.p || [0, 0, 0, 0] };
    };
    return R;
  }

  /* ---------- Іске қосу ---------- */

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const DPR = [1.5, 1.15, .8];
  let cv = null, veil = null, R = null, cur = '', obj = null, night = 0, raf = 0, last = 0, T = 40, W = 0, H = 0, q = 0, slow = 0, seen = 0, frozen = false;

  function size(force) {
    const w = innerWidth, h = innerHeight;
    if (!force && w === W && Math.abs(h - H) < 130) return false; // телефонда мекенжай жолағы жасырынғанда қайта құрмаймыз
    W = w; H = h;
    const k = Math.min(DPR[q], devicePixelRatio || 1);
    cv.width = Math.round(w * k); cv.height = Math.round(h * k); cv.style.height = h + 'px';
    R.gl.viewport(0, 0, cv.width, cv.height);
    return true;
  }
  function paint() {
    if (!R || !obj || R.gl.isContextLost()) return;
    const sc = SCENES[cur], v = sc.view(T, W > H);
    R.camera(v, cv.width, cv.height, T % 3600);
    const gl = R.gl; gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT);
    sc.draw(R, obj, v, T % 3600);
  }
  const busy = () => document.hidden || !!document.querySelector('dialog[open]');
  function step(t) {
    raf = requestAnimationFrame(step);
    const dt = (t - last) / 1000;
    if (dt < .030) return; // 30 кадр жетеді
    last = t;
    // Терезе ашық кезде қозғалыс тоқтайды, бірақ күн мен түннің ауысуы көрінеді
    const rest = busy();
    if (rest) { seen = 0; slow = 0; if (R.n === night || document.hidden) return; }
    if (R.n !== night) { R.n = R.n < night ? Math.min(night, R.n + dt / 1.1) : Math.max(night, R.n - dt / 1.1); }
    if (!rest) T += Math.min(dt, .1);
    paint();
    if (rest) return;
    // Телефон үлгермесе: алдымен нүкте азаяды, сосын шыны бұлдырлығы, соңында сурет қатады
    if (++seen > 25) slow = slow * .95 + (dt > .055 ? .05 : 0);
    if (slow > .6) {
      slow = 0; seen = 0;
      if (q < DPR.length - 1) { q++; size(true); if (q === 2) document.documentElement.dataset.lite = ''; } else { frozen = true; run(); }
    }
  }
  function run() {
    cancelAnimationFrame(raf); raf = 0;
    if (!R || !obj) return;
    if (calm.matches || frozen) { R.n = night; paint(); return; }
    last = performance.now(); seen = 0; raf = requestAnimationFrame(step);
  }
  function build(name) {
    cur = name; obj = SCENES[name].make(R); R.check(Object.values(obj.P));
  }

  function stop() {
    cancelAnimationFrame(raf); raf = 0;
    if (R) { const x = R.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
    if (cv) cv.remove();
    if (veil) veil.remove();
    cv = veil = R = obj = null; cur = ''; W = H = 0;
  }
  // Төмен жылжытқанда көрініс тұманға оранады: мәтін оқылып тұрады
  function shroud() { if (veil) veil.style.setProperty('--k', clamp(scrollY / (innerHeight * .55), 0, 1).toFixed(2)); }
  addEventListener('scroll', shroud, { passive: true });
  function start(name, dark) {
    if (!SCENES[name]) return stop();
    night = dark ? 1 : 0;
    if (cur === name) { if (!raf) run(); return; }
    stop();
    cv = document.createElement('canvas'); cv.className = 'scene'; cv.setAttribute('aria-hidden', 'true');
    R = renderer(cv);
    if (!R) { cv = null; return; } // WebGL жоқ: CSS-тегі түс қалады
    R.n = night;
    try { build(name); } catch (e) { console.warn(e.message); stop(); return; }
    const me = cv;
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (me === cv) { cancelAnimationFrame(raf); raf = 0; } });
    cv.addEventListener('webglcontextrestored', () => { if (me !== cv) return; const n = cur, k = night; stop(); start(n, k); });
    veil = document.createElement('div'); veil.className = 'scene-veil'; veil.setAttribute('aria-hidden', 'true'); shroud();
    size(true); document.body.prepend(cv, veil); paint(); requestAnimationFrame(() => me.classList.add('on')); run();
  }
  addEventListener('resize', () => { if (R && obj && size()) paint(); });
  document.addEventListener('visibilitychange', () => { if (R && obj && !document.hidden) { last = performance.now(); seen = 0; } });
  calm.addEventListener('change', run);

  window.groowinScenes = { start, stop, at(t, n) { cancelAnimationFrame(raf); raf = 0; if (n != null) R.n = night = n; T = t; paint(); }, info: () => ({ cur, T, n: R && R.n, q, raf: !!raf, w: cv && cv.width }) };
})();
