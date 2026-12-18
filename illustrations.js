/*
  Қолмен салынған иллюстрациялар.
  Сия сызығы — currentColor, жуу (wash) дағы — var(--wash).
  Дақ сызықтан сәл ығысып тұрады: баспа сияқты әсер.
*/
window.GROOWIN_ART = {
  /* Қолданушы өз жобасына таңдайтын иконкалар */
  book: `
    <path class="wash" d="M26 40c18-8 52-8 68 0 6 16 6 42 0 56-18 6-50 6-68 0-6-16-6-42 0-56z"/>
    <g class="ink">
      <path d="M60 36c-12-8-28-10-40-6v62c12-4 28-2 40 6 12-8 28-10 40-6V30c-12-4-28-2-40 6z"/>
      <path d="M60 36v62"/>
      <path class="accent" d="M30 48c8-2 16-1 22 2M30 60c8-2 16-1 22 2M68 50c8-3 16-3 22-1"/>
    </g>`,

  flask: `
    <path class="wash" d="M34 66c10-6 44-8 54 0 8 10 8 30-4 36-14 6-38 6-50 0-10-8-8-28 0-36z"/>
    <g class="ink">
      <path d="M48 18h24M54 18v28L32 90c-3 7 2 12 9 12h38c7 0 12-5 9-12L66 46V18"/>
      <path class="accent" d="M40 76c10-5 20 4 40-1"/>
      <circle class="fill-accent" cx="54" cy="88" r="3.5"/>
      <circle class="fill-accent" cx="68" cy="84" r="2.5"/>
      <path d="M84 24l4-4M92 34h6M88 14v-4"/>
    </g>`,

  star: `
    <path class="wash" d="M30 44c12-16 50-20 64-4s8 46-14 54-48 2-54-16-4-24 4-34z"/>
    <g class="ink">
      <path d="M60 16l12 26 28 3-21 19 6 28-25-14-25 14 6-28-21-19 28-3z"/>
      <path class="accent" d="M96 82l4 4M102 72h6M20 84l-4 4"/>
      <circle class="fill-accent" cx="60" cy="56" r="5"/>
    </g>`,

  flag: `
    <path class="wash" d="M40 28c18-8 44 4 52 16s0 30-18 34-38-4-40-20 0-24 6-30z"/>
    <g class="ink">
      <path d="M34 106V18"/>
      <path d="M34 22c18-8 30 8 50 0v38c-20 8-32-8-50 0"/>
      <path class="accent" d="M44 34c8-3 14 2 24 1M44 46c8-3 14 2 24 1"/>
      <path d="M22 106h26"/>
    </g>`,

  bulb: `
    <path class="wash" d="M36 30c14-14 44-12 54 4s2 38-12 46-34 4-42-10-8-30 0-40z"/>
    <g class="ink">
      <path d="M60 16c-18 0-30 14-30 30 0 12 8 20 12 26 2 4 2 8 2 12h32c0-4 0-8 2-12 4-6 12-14 12-26 0-16-12-30-30-30z"/>
      <path d="M46 94h28M50 104h20"/>
      <path class="accent" d="M50 64l5-10 5 10 5-10 5 10"/>
      <path d="M100 24l6-4M104 44h7M16 44h-6M20 24l-6-4"/>
    </g>`,

  rocket: `
    <path class="wash" d="M40 30c12-12 36-12 44 4s6 48-10 56-34 4-38-12-6-36 4-48z"/>
    <g class="ink">
      <path d="M60 12c16 12 22 34 16 60H44c-6-26 0-48 16-60z"/>
      <path d="M44 60L30 80h16M76 60l14 20H74"/>
      <circle class="accent" cx="60" cy="42" r="7"/>
      <path class="accent" d="M52 80c2 10 6 16 8 24 2-8 6-14 8-24"/>
    </g>`,

  heart: `
    <path class="wash" d="M28 40c10-16 30-14 34-2 6-12 28-14 34 2s-6 34-34 50c-30-16-42-34-34-50z"/>
    <g class="ink">
      <path d="M60 100C30 80 18 62 20 44c2-14 14-22 26-20 8 1 12 6 14 12 2-6 6-11 14-12 12-2 24 6 26 20 2 18-10 36-40 56z"/>
      <path class="accent" d="M78 36c5 2 8 6 9 11"/>
      <path d="M102 20l4-4M108 30h5"/>
    </g>`,

  target: `
    <path class="wash" d="M28 46c8-20 44-26 60-8s6 50-18 54-46-8-46-26c0-8 2-14 4-20z"/>
    <g class="ink">
      <circle cx="58" cy="62" r="40"/>
      <circle cx="58" cy="62" r="25"/>
      <circle class="fill-accent" cx="58" cy="62" r="9"/>
      <path d="M58 62l40-40M90 18l8 4 4 8"/>
    </g>`,

  music: `
    <path class="wash" d="M34 36c16-10 46-10 56 6s4 42-16 50-44 4-48-14 0-32 8-42z"/>
    <g class="ink">
      <path d="M46 88V30l42-10v56"/>
      <path class="accent" d="M46 42l42-10"/>
      <ellipse class="fill-ink" cx="37" cy="89" rx="10" ry="7.5"/>
      <ellipse class="fill-ink" cx="79" cy="77" rx="10" ry="7.5"/>
    </g>`,

  board: `
    <path class="wash" d="M24 30c22-6 62-6 78 2 4 14 4 34 0 46-20 6-58 6-78 0-4-14-4-34 0-48z"/>
    <g class="ink">
      <path d="M18 24c28-3 58-3 84 0 2 18 2 36 0 54-26 3-56 3-84 0-2-18-2-36 0-54z"/>
      <path d="M40 80l-10 28M80 80l10 28M60 80v14"/>
      <path class="accent" d="M30 64l14-13 10 7 20-20"/>
      <path class="accent" d="M66 37l8 1-1 8"/>
      <path d="M84 56l4 4 8-11"/>
      <path d="M84 68h10"/>
      <path d="M52 12c4-4 12-4 16 0M60 8v4"/>
    </g>`,

  atom: `
    <path class="wash" d="M38 34c18-10 46-6 54 14s-2 44-24 50-44-6-48-26 2-30 18-38z"/>
    <g class="ink">
      <path d="M24 66c-6-12 14-30 38-38s42-6 46 6c4 11-13 28-37 37S30 78 24 66z"/>
      <path d="M40 22c11-6 30 11 39 34s9 45-2 50c-11 6-29-10-38-33S29 28 40 22z"/>
      <circle class="fill-ink" cx="62" cy="60" r="6.5"/>
      <circle class="fill-accent" cx="103" cy="49" r="3.6"/>
      <path d="M96 22l3 6M104 18l-1 7M90 16l4 5"/>
    </g>`,

  jar: `
    <path class="wash" d="M30 52c4-6 52-8 58-2 8 9 8 44 0 54s-50 10-58 0-6-44 0-52z"/>
    <g class="ink">
      <path d="M36 40c10-3 40-3 50 0M34 40l1-10c12-3 40-3 52 0l1 10"/>
      <path d="M36 42c-9 8-11 46-3 58 9 8 47 9 56 0 8-12 6-50-3-58"/>
      <path d="M44 78c8 4 26 4 34 0"/>
      <ellipse class="fill-accent" cx="61" cy="12" rx="9" ry="9.5"/>
      <path d="M59 8v8M63 8v8" style="stroke: var(--paper)"/>
      <path d="M48 6l-4-3M75 6l4-3M47 18l-5 1M76 18l5 1"/>
      <path d="M61 25v8" stroke-dasharray="2 4"/>
    </g>`,

  baton: `
    <path class="wash" d="M28 46c14-16 50-18 64 0s6 48-18 54-48-6-50-24 0-22 4-30z"/>
    <g class="ink">
      <path d="M24 102L84 34"/>
      <path d="M20 106c2-6 6-9 10-8 2 3 0 8-6 10-3 1-5 0-4-2z" class="fill-ink"/>
      <path d="M84 34c2-3 5-4 6-3"/>
      <path d="M92 60c6 2 10 9 12 16M100 52c8 4 13 14 14 24"/>
      <path d="M50 22v20c0 4-8 5-9 1s6-6 9-4M50 22c5-1 9 1 11 5"/>
      <path class="fill-accent" d="M100 18l2 7 7 1-6 4 2 7-5-5-6 4 2-7-6-3 7-1z"/>
    </g>`,

  speech: `
    <path class="wash" d="M26 32c16-12 56-12 66 4s4 40-16 46-48 2-54-14-4-28 4-36z"/>
    <g class="ink">
      <path d="M22 30c2-8 46-10 56-4 8 6 8 30 0 36-6 4-22 4-30 4l-14 12 3-12c-8 0-14-2-15-6-3-8-3-22 0-30z"/>
      <path class="accent" d="M36 54l7-20 7 20M39 47h8"/>
      <path class="accent" d="M64 44c-2-4-9-4-10 1s3 8 7 6 3-3 3-7v9"/>
      <path d="M84 52c10 0 18 2 19 8 2 8 1 20-2 24-2 3-6 3-10 3l2 10-10-9c-8 0-16 0-18-4"/>
      <path d="M84 68c4-2 8-2 10 0M82 75c5-1 9 0 12 1"/>
    </g>`,

  monogram: (letter) => `
    <path class="wash" d="M34 32c16-12 48-10 58 8s4 46-16 54-44 0-50-18 0-34 8-44z"/>
    <g class="ink">
      <path d="M60 18c24-1 42 16 42 40s-16 44-42 44-42-18-42-42c0-22 16-40 40-42 3 0 6 1 8 3"/>
      <text x="60" y="74" text-anchor="middle" class="mono">${letter}</text>
    </g>`,
};

/* Әр иллюстрацияның түсі (projects.js → color арқылы ауыстыруға болады) */
const GROOWIN_COLORS = { board: 'ochre', atom: 'blue', jar: 'green', baton: 'lilac', speech: 'coral' };
const GROOWIN_PALETTE = ['ochre', 'blue', 'green', 'lilac', 'coral'];

window.groowinArt = function (icon, title, color) {
  const c = color || GROOWIN_COLORS[icon] || GROOWIN_PALETTE[[...(title || '')].reduce((a, ch) => a + ch.charCodeAt(0), 0) % GROOWIN_PALETTE.length];
  const art = window.GROOWIN_ART[icon];
  const body = typeof art === 'string'
    ? art
    : window.GROOWIN_ART.monogram((title || '?').trim().charAt(0).toUpperCase());
  return `<svg class="art" viewBox="0 0 120 120" aria-hidden="true" focusable="false" style="--wash: var(--wash-${c}); --accent: var(--accent-${c})">${body}</svg>`;
};
