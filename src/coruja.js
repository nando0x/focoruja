// A marca do Focoruja na página: o mascote em quatro poses e o nome em curvas. Global YTKCORUJA.
// Desenhado com createElementNS (o YouTube exige Trusted Types). Cores em .ytk (--ytk-owl muda no tema escuro).
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const AMBAR = '#ffb31a';
  const NOITE = '#1e2547';
  const CREME = '#fff8ea';
  const CORAL = '#ff6b3d';
  const CORPO = 'M40 520C46 440 52 360 52 276 52 208 60 148 75 96c5-17 21-22 35-13 42 27 92 41 146 41s104-14 146-41c14-9 30-4 35 13 15 52 23 112 23 180 0 84 6 164 12 244z';

  function el(tag, attrs, ...kids) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
    n.append(...kids);
    return n;
  }
  const circle = (cx, cy, r, fill) => el('circle', { cx, cy, r, fill });
  const line = (d, w = 38) => el('path', { d, fill: 'none', stroke: CREME, 'stroke-width': w, 'stroke-linecap': 'round' });

  // cada olho é um grupo com classe, para poder animar (piscar, mirar)
  function openEye(x, y, r, dx = 6, dy = 0) {
    const px = x + dx * 1.7;
    const py = y + dy * 1.7;
    return el('g', { class: 'ytk-owl-eye' },
      circle(x, y, r, CREME), circle(x + dx, y + dy, r * 0.7, AMBAR), circle(px, py, r * 0.42, NOITE), circle(px + r * 0.16, py - r * 0.16, r * 0.14, CREME));
  }
  const happyEye = (x, y, w = 54) => el('g', { class: 'ytk-owl-eye' }, line(`M${x - w} ${y + 20}Q${x} ${y - 64} ${x + w} ${y + 20}`));
  const sleepEye = (x, y, w = 62) => el('g', { class: 'ytk-owl-eye' }, line(`M${x - w} ${y}Q${x} ${y + 44} ${x + w} ${y}`, 32));
  const beak = (x, y) => el('path', { d: `M${x} ${y - 46}c11 0 42 36 42 50 0 17-31 58-42 58s-42-41-42-58c0-14 31-50 42-50z`, fill: AMBAR });
  const openBeak = (x, y) => el('g', null,
    el('path', { d: `M${x - 48} ${y - 6}c0-18 34-42 48-42s48 24 48 42c0 14-96 14-96 0z`, fill: AMBAR }),
    el('path', { d: `M${x - 36} ${y + 18}h72c0 26-20 48-36 48s-36-22-36-48z`, fill: CORAL }));
  const star = (x, y, r, fill) => {
    const k = r * 0.18;
    return el('path', { class: 'ytk-owl-star', fill, d: `M${x} ${y - r}Q${x + k} ${y - k} ${x + r} ${y}Q${x + k} ${y + k} ${x} ${y + r}Q${x - k} ${y + k} ${x - r} ${y}Q${x - k} ${y - k} ${x} ${y - r}z` });
  };

  const POSES = {
    // durante a aula e na marca
    foco: () => [openEye(172, 274, 100), happyEye(364, 276), beak(266, 382)],
    // módulo concluído, conquista, meta batida
    festa: () => [happyEye(160, 276, 62), happyEye(352, 276, 62), openBeak(256, 372), star(470, 70, 44, CORAL), star(26, 120, 30, AMBAR), star(452, 170, 20, AMBAR)],
    // intervalo, nada para hoje
    pausa: () => [sleepEye(160, 276), sleepEye(352, 276), beak(256, 372),
      el('path', { class: 'ytk-owl-z', d: 'M452 60h52l-52 60h52M428-14h34l-34 40h34', fill: 'none', stroke: AMBAR, 'stroke-width': 20, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })],
    // convite, tela vazia: olha para o lado (para o texto)
    volta: () => [openEye(158, 272, 88, -16, 4), openEye(354, 272, 88, -16, 4), beak(256, 388)]
  };

  // owl('festa', 72): só enfeite, então fica fora do leitor de tela (o texto ao lado diz tudo).
  function owl(pose = 'foco', size = 64) {
    const svg = el('svg', { viewBox: '-30 -30 580 542', width: size, height: Math.round(size * 542 / 580), 'aria-hidden': 'true', focusable: 'false', class: `ytk-owl ytk-owl-${POSES[pose] ? pose : 'foco'}` });
    svg.append(el('path', { class: 'ytk-owl-body', d: CORPO }), ...(POSES[pose] || POSES.foco)());
    return svg;
  }

  // O ícone: a coruja no quadro âmbar.
  let clips = 0;
  function mark(size = 28) {
    const id = 'ytk-owl-clip-' + ++clips;
    return el('svg', { viewBox: '0 0 512 512', width: size, height: size, 'aria-hidden': 'true', focusable: 'false', class: 'ytk-mark' },
      el('clipPath', { id }, el('rect', { width: 512, height: 512, rx: 116 })),
      el('g', { 'clip-path': `url(#${id})` }, el('rect', { width: 512, height: 512, fill: AMBAR }), el('path', { d: CORPO, fill: NOITE }), ...POSES.foco()));
  }

  // O nome em curvas (letra Gabarito, licença OFL). O primeiro "o" é o olho da coruja.
  const LETRAS = [[0,"M162 -244L162 -401L441 -401L441 -244L162 -244ZM213 -0L51 -0L51 -681L489 -681L489 -524L152 -524L213 -595L213 -0Z"],[1049,"M271 13Q196 13 139 -20Q83 -53 51 -112Q19 -171 19 -246Q19 -320 51 -378Q83 -436 139 -469Q196 -503 271 -503Q356 -503 417 -462Q478 -421 504 -352L359 -286Q346 -314 326 -330Q306 -345 273 -345Q234 -345 208 -318Q181 -291 181 -246Q181 -199 208 -172Q234 -146 273 -146Q306 -146 326 -161Q346 -176 359 -203L504 -139Q478 -70 416 -28Q355 13 271 13Z"],[1551,"M279 13Q202 13 144 -20Q86 -53 53 -111Q20 -169 20 -244Q20 -320 53 -378Q86 -436 144 -469Q202 -503 279 -503Q357 -503 415 -469Q474 -436 507 -378Q539 -320 539 -244Q539 -169 507 -111Q474 -53 415 -20Q357 13 279 13ZM279 -145Q321 -145 348 -173Q375 -200 375 -245Q375 -290 348 -318Q321 -345 279 -345Q238 -345 211 -318Q184 -290 184 -245Q184 -201 211 -173Q238 -145 279 -145Z"],[2106,"M168 -490L210 -353L210 -0L48 -0L48 -490L168 -490ZM172 -258L146 -269L146 -397L156 -408Q168 -426 192 -448Q215 -470 245 -486Q276 -503 309 -503Q325 -503 338 -500Q351 -498 358 -493L358 -345L325 -345Q263 -345 224 -325Q186 -304 172 -258Z"],[2480,"M217 13Q163 13 129 -3Q94 -19 75 -46Q56 -74 48 -111Q41 -147 41 -189L41 -490L203 -490L203 -207Q203 -170 218 -158Q232 -145 255 -145Q273 -145 290 -151Q308 -157 326 -169Q343 -181 360 -200L394 -120L344 -120L344 -490L507 -490L507 -0L387 -0L354 -101L413 -94Q389 -67 358 -42Q327 -18 291 -2Q256 13 217 13Z"],[3035,"M54 196Q27 196 10 191Q-7 187 -12 185L-12 48Q-6 49 0 51Q7 52 20 52Q37 52 47 38Q57 24 57 0L57 -490L219 -490L219 36Q219 78 202 114Q186 151 149 173Q113 196 54 196ZM45 -645Q45 -688 70 -713Q96 -739 138 -739Q181 -739 206 -713Q231 -688 231 -645Q231 -604 206 -578Q181 -553 138 -553Q96 -553 70 -578Q45 -604 45 -645Z"],[3303,"M196 13Q144 13 104 -8Q64 -28 41 -65Q19 -103 19 -151Q19 -203 43 -240Q68 -276 109 -295Q149 -315 198 -315Q271 -315 317 -281Q363 -248 377 -183L311 -198L311 -309Q311 -334 293 -352Q275 -370 237 -370Q210 -370 175 -363Q140 -356 101 -337L55 -452Q99 -474 152 -488Q205 -503 262 -503Q331 -503 379 -478Q426 -453 450 -407Q474 -362 474 -300L474 -0L338 -0L307 -97L377 -119Q362 -58 317 -22Q273 13 196 13ZM251 -97Q279 -97 296 -112Q313 -127 313 -151Q313 -174 296 -189Q279 -204 251 -204Q221 -204 205 -189Q188 -174 188 -151Q188 -127 205 -112Q221 -97 251 -97Z"]];
  function wordmark(height = 22) {
    const w = 3816;
    const x = 773;
    const svg = el('svg', { viewBox: `0 -760 ${w} 980`, height, width: Math.round(height * w / 980), role: 'img', 'aria-label': 'Focoruja', class: 'ytk-wordmark', fill: 'currentColor' });
    svg.append(...LETRAS.map(([tx, d]) => el('path', { transform: `translate(${tx})`, d })),
      el('circle', { cx: x, cy: -245, r: 262 }), circle(x, -245, 172, AMBAR), circle(x + 16, -245, 98, NOITE), circle(x + 48, -279, 30, CREME));
    return svg;
  }

  // Símbolo e nome lado a lado.
  function brand(size = 28) {
    return YTKUI.h('span', { class: 'ytk-brand' }, mark(size), wordmark(Math.round(size * 0.82)));
  }

  globalThis.YTKCORUJA = { owl, mark, wordmark, brand, poses: Object.keys(POSES) };
})();
