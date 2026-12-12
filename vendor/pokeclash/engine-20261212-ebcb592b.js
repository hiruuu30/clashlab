// Liga Veridia — motor de batalha 6v6 (canvas)
(function () {
  const { TYPES, ROLES, SPECIES, MOVES, TACTICS, atkType, atkEff } = window.GD; const MV = u => { const m = window.GD.moveOf(u.id, u.aT || u.type); return u.hb && u.hb.mty && u.aT === u.hb.mty ? [m[0], 'Techno Blast'].concat(m.slice(2)) : m; }; // u.aT = the type it attacks the foe with; Genesect's Drive: Techno Blast
  const W = 800, H = 500; // wide shot: a big stadium with the field in the middle
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // Clash Arena: the rolls that decide a battle come from a seed, so the server can replay it (visual effects keep Math.random)
  const seeded = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  // ---------- sprites ----------
  const IMG = {};
  window.SPRITES = window.SPRITES || {};
  const waiting = {};
  window.SPR = function (id, anims) {
    window.SPRITES[id] = { anims };
    IMG[id] = {};
    const ps = [];
    for (const a in anims) { const im = new Image(); im.src = anims[a].src; IMG[id][a] = im; ps.push(im.decode ? im.decode().catch(() => {}) : Promise.resolve()); }
    Promise.all(ps).then(() => { (waiting[id] || []).forEach(f => f()); delete waiting[id]; });
  };
  // Shiny: "0025*" draws Pikachu with its Shiny colors. The colors come from the SpriteCollab Shiny sheets (shiny.js: normal → shiny
  // palette per species), applied to the same frames, so the animation, frames and offsets never change.
  let shinyLoad = null;
  function shinyData() {
    if (window.SHINY) return Promise.resolve(window.SHINY); if (shinyLoad) return shinyLoad;
    return (shinyLoad = new Promise(res => { const sc = document.createElement('script'); sc.src = 'shiny.js'; sc.onload = () => res(window.SHINY || null); sc.onerror = () => res(null); document.head.appendChild(sc); }));
  }
  function recolor(im, pal) {
    const c = document.createElement('canvas'); c.width = im.naturalWidth || im.width; c.height = im.naturalHeight || im.height;
    const g = c.getContext('2d'); g.drawImage(im, 0, 0); if (!pal) return c;
    const d = g.getImageData(0, 0, c.width, c.height), px = d.data, hex = n => n.toString(16).padStart(2, '0'), cache = {};
    for (let k = 0; k < px.length; k += 4) { if (!px[k + 3]) continue; const key = hex(px[k]) + hex(px[k + 1]) + hex(px[k + 2]); let to = cache[key]; if (to === undefined) { const v = pal[key]; to = cache[key] = v ? [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)] : null; } if (to) { px[k] = to[0]; px[k + 1] = to[1]; px[k + 2] = to[2]; } }
    g.putImageData(d, 0, 0); return c;
  }
  function buildShiny(sid) {
    const id = sid.slice(0, -1); if (IMG[sid]) return Promise.resolve();
    return Promise.all([ensure([id]), shinyData()]).then(([, SH]) => {
      if (!window.SPRITES[id] || !IMG[id]) return; const pal = (SH && SH.pal[id]) || (window.FORM_PAL || {})[id]; // a held-item form has its own Shiny colours (forms.js)
      const ims = {}; for (const a in IMG[id]) ims[a] = recolor(IMG[id][a], pal); IMG[sid] = ims; window.SPRITES[sid] = window.SPRITES[id];
    });
  }
  const loading = {};
  function ensure(ids) {
    const sh = ids.filter(id => String(id).endsWith('*')); if (sh.length) return Promise.all([ensure(ids.filter(id => !String(id).endsWith('*'))), ...[...new Set(sh)].map(buildShiny)]);
    return Promise.all([...new Set(ids)].map(id => {
      if (window.SPRITES[id] && IMG[id]) return Promise.resolve();
      return new Promise(res => {
        (waiting[id] = waiting[id] || []).push(res);
        if (!loading[id]) {
          loading[id] = 1;
          const sc = document.createElement('script'); sc.src = 'sp/' + id + '.js';
          sc.onerror = () => { (waiting[id] || []).forEach(f => f()); delete waiting[id]; delete loading[id]; sc.remove(); }; // a failed load may be tried again later
          document.head.appendChild(sc);
        }
        setTimeout(res, 8000);
      });
    }));
  }
  function loadSprites() { return Promise.resolve(); }
  function animInfo(id, anim) {
    if (!window.SPRITES[id]) return { _total: 30, d: [30], fw: 1, fh: 1, rows: 1, ax: 0, ay: 0 };
    const S = window.SPRITES[id].anims;
    const A = S[anim] || S.Idle;
    if (!A._total) A._total = A.d.reduce((a, b) => a + b, 0);
    return A;
  }
  // a move's timing (how long it lasts, when it lands): the Clash Arena's server sends the frame lengths of the battle's sprites in
  // window.SPRITE_T, the same ones its replay reads, so a sprite the browser could not load never changes the fight (Nov 12 fix)
  function tInfo(id, anim) {
    const T = window.SPRITE_T && window.SPRITE_T[id], A = T && (T[anim] || T.Idle); if (!A || !Array.isArray(A.d)) return animInfo(id, anim);
    if (!A._total) A._total = A.d.reduce((a, b) => a + b, 0); return A;
  }
  function animLen(id, anim) { return tInfo(id, anim)._total / 60; }
  function hitTime(id, anim) {
    const A = tInfo(id, anim);
    if (A.hit == null) return A._total / 60 * 0.45;
    let s = 0; for (let i = 0; i < A.hit && i < A.d.length; i++) s += A.d[i];
    return s / 60;
  }
  function drawSprite(ctx, id, anim, t, dir, x, y, loop = true, sc = 1) {
    if (!window.SPRITES[id] || !IMG[id]) return;
    const S = window.SPRITES[id].anims;
    const key = S[anim] ? anim : 'Idle';
    const A = animInfo(id, key), im = IMG[id][key];
    if (!im || (im.complete === false)) return;
    let tick = Math.floor(t * 60);
    tick = loop ? tick % A._total : Math.min(tick, A._total - 1);
    let f = 0, acc = 0;
    for (; f < A.d.length; f++) { acc += A.d[f]; if (tick < acc) break; }
    if (f >= A.d.length) f = A.d.length - 1;
    const row = Math.min(dir, A.rows - 1);
    ctx.drawImage(im, f * A.fw, row * A.fh, A.fw, A.fh, Math.round((x - A.ax * sc) * 2) / 2, Math.round((y - A.ay * sc) * 2) / 2, A.fw * sc, A.fh * sc);
  }
  function dirFrom(dx, dy) {
    const k = ((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8;
    return (10 - k) % 8;
  }

  // ---------- treinador (pixel art original) ----------
  const TRAINER = [
    '...cccc...',
    '..cccccc..',
    '.ccccccvv.',
    '..ssssss..',
    '..sesses..',
    '..ssssss..',
    '...ssss...',
    '..jjjjjj..',
    '.jjjjjjjj.',
    '.sjjjjjjs.',
    '.sjjjjjjs.',
    '..pppppp..',
    '..pp..pp..',
    '..pp..pp..',
    '..kk..kk..'
  ];
  function drawTrainer(ctx, x, y, cap, jacket, back) {
    const pal = { c: cap, v: shade(cap, -0.35), s: '#f2c79a', e: '#2a1d1a', j: jacket, p: '#2c3150', k: '#16182a' };
    const rows = back ? TRAINER.map((r, i) => (i >= 3 && i <= 5) ? r.replace(/[se]/g, i === 3 ? 'c' : 'h') : r) : TRAINER;
    const P = Object.assign({ h: '#3a2416' }, pal);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath(); ctx.ellipse(x, y + 1, 8, 3, 0, 0, Math.PI * 2); ctx.fill();
    for (let r = 0; r < rows.length; r++) for (let c = 0; c < 10; c++) {
      const ch = rows[r][c]; if (ch === '.') continue;
      ctx.fillStyle = P[ch]; ctx.fillRect(x - 10 + c * 2, y - 30 + r * 2, 2, 2);
    }
  }
  function shade(hex, p) {
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const f = v => clamp(Math.round(p < 0 ? v * (1 + p) : v + (255 - v) * p), 0, 255);
    return '#' + ((1 << 24) + (f(r) << 16) + (f(g) << 8) + f(b)).toString(16).slice(1);
  }

  // ---------- estádio pré-renderizado ----------
  const FIELD = {
    grama: { a: '#5bab4c', b: '#4f9c42', line: 'rgba(255,255,255,.85)' },
    agua: { a: '#5bab4c', b: '#4f9c42', line: 'rgba(255,255,255,.85)', pool: true },
    fogo: { a: '#7a4a36', b: '#6c3f2e', line: 'rgba(255,220,180,.7)', crack: '#ff6a2a' },
    gelo: { a: '#bfe6f2', b: '#aed9ea', line: 'rgba(60,120,180,.65)', shine: true },
    terra: { a: '#c8a468', b: '#b8945a', line: 'rgba(255,255,255,.75)', rocks: true },
    metal: { a: '#8a92a6', b: '#7c8498', line: 'rgba(255,214,60,.85)', plates: true },
    roxo: { a: '#5a4a7a', b: '#4e406c', line: 'rgba(230,210,255,.7)' },
    pedra: { a: '#555a6c', b: '#4a4f60', line: 'rgba(255,255,255,.6)', bricks: true }
  };
  const THEME = { normal: 'grama', planta: 'grama', inseto: 'grama', voador: 'grama', fada: 'grama', agua: 'agua', fogo: 'fogo', gelo: 'gelo',
    terra: 'terra', pedra: 'terra', lutador: 'terra', eletrico: 'metal', aco: 'metal', fantasma: 'roxo', psiquico: 'roxo', veneno: 'roxo', sombrio: 'roxo', dragao: 'pedra' };
  const FY0 = 172, FY1 = H - 92, MY = (FY0 + FY1) / 2;
  function makeArena(type, scene) {
    if (scene === 'open') return makeOpenField(type);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d'), F = FIELD[THEME[type] || 'grama'], tint = TYPES[type] ? TYPES[type].c : '#888';
    let s = 17; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    // stands: stepped tiers behind and in front of the field, darker as they go back
    g.fillStyle = '#1a1d33'; g.fillRect(0, 0, W, H);
    CROWD_ROWS.top.forEach((y, i) => { const k = i / (CROWD_ROWS.top.length - 1); g.fillStyle = shadeHex('#4a3470', -0.45 + k * 0.45); g.fillRect(0, y - 20, W, 24); g.fillStyle = shadeHex('#2a1e44', -0.3 + k * 0.3); g.fillRect(0, y + 2, W, 3); g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(0, y - 20, W, 1); });
    CROWD_ROWS.bot.forEach((y, i) => { g.fillStyle = i % 2 ? '#3a2a5a' : '#4a3470'; g.fillRect(0, y - 24, W, 26); g.fillStyle = '#2a1e44'; g.fillRect(0, y - 24, W, 3); });
    // stairs cutting through the stands, and the roof edge with floodlights
    for (const x of [W * 0.25, W * 0.5, W * 0.75]) { g.fillStyle = '#2a2f45'; g.fillRect(x - 7, 0, 14, FY0 - 22); g.fillRect(x - 7, FY1 + 22, 14, H); g.fillStyle = 'rgba(255,255,255,.08)'; for (let y = 4; y < FY0 - 22; y += 6) g.fillRect(x - 7, y, 14, 1); }
    g.fillStyle = '#0d0f1f'; g.fillRect(0, 0, W, 6); for (let x = 30; x < W; x += 110) { g.fillStyle = '#2a2f45'; g.fillRect(x, 0, 26, 9); g.fillStyle = '#fff6cf'; g.fillRect(x + 3, 2, 20, 4); }
    // placas de publicidade
    const ads = ['#e3350d', '#ffcb05', '#2e64c8', '#f4f4f8', '#3fae5a'];
    for (let x = 0, k = 0; x < W; x += 80, k++) {
      for (const y of [FY0 - 16, FY1 + 4]) {
        g.fillStyle = '#0d0f1f'; g.fillRect(x, y, 80, 12); g.fillStyle = '#1c2038'; g.fillRect(x + 1, y + 1, 78, 10);
        g.fillStyle = ads[k % ads.length]; g.fillRect(x + 1, y + 1, 3, 10); g.fillRect(x + 76, y + 1, 3, 10);
        g.fillStyle = ads[k % ads.length] === '#f4f4f8' ? '#ffcb05' : ads[k % ads.length];
        g.font = 'bold 7px monospace'; g.textAlign = 'center'; g.fillText(k % 2 ? 'POKECLASH LEAGUE' : '★ BADGE QUEST ★', x + 40, y + 8.5);
      }
    }
    // pit around the raised arena: dark steel with blue guide lights
    g.fillStyle = '#1c2038'; g.fillRect(0, FY0, W, FY1 - FY0);
    g.fillStyle = '#262b4a'; for (let x = 0; x < W; x += 24) g.fillRect(x, FY0, 1, FY1 - FY0); for (let y = FY0; y < FY1; y += 24) g.fillRect(0, y, W, 1);
    // the raised octagonal arena (stadium style), field material by type
    const X0 = 22, X1 = W - 22, Y0 = FY0 + 6, Y1 = FY1 - 6, CUT = 34;
    const oct = () => { g.beginPath(); g.moveTo(X0 + CUT, Y0); g.lineTo(X1 - CUT, Y0); g.lineTo(X1, Y0 + CUT); g.lineTo(X1, Y1 - CUT); g.lineTo(X1 - CUT, Y1); g.lineTo(X0 + CUT, Y1); g.lineTo(X0, Y1 - CUT); g.lineTo(X0, Y0 + CUT); g.closePath(); };
    g.save(); g.translate(0, 6); oct(); g.fillStyle = 'rgba(0,0,0,.45)'; g.fill(); g.restore();
    g.save(); g.translate(0, 4); oct(); g.fillStyle = '#8e8aa4'; g.fill(); g.restore();
    g.save(); oct(); g.clip();
    for (let x = 0; x < W; x += 32) { g.fillStyle = (x / 32) % 2 ? F.a : F.b; g.fillRect(x, FY0, 32, FY1 - FY0); }
    for (let i = 0; i < 900; i++) { g.fillStyle = 'rgba(0,0,0,.06)'; g.fillRect(r() * W | 0, FY0 + r() * (FY1 - FY0) | 0, 2, 1); }
    if (F.pool) {
      for (const [px, py] of [[W * 0.24, FY0 + 54], [W * 0.76, FY1 - 54]]) { g.fillStyle = '#2f7ad8'; g.beginPath(); g.ellipse(px, py, 60, 22, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#5aa0f0'; g.beginPath(); g.ellipse(px - 8, py - 4, 36, 10, 0, 0, Math.PI * 2); g.fill(); }
    }
    if (F.crack) { g.strokeStyle = F.crack; g.lineWidth = 2; for (let i = 0; i < 14; i++) { let x = r() * W, y = FY0 + 10 + r() * (FY1 - FY0 - 20); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += r() * 24 - 12; y += r() * 14 - 7; g.lineTo(x, y); } g.stroke(); } }
    if (F.shine) { g.fillStyle = 'rgba(255,255,255,.55)'; for (let i = 0; i < 40; i++) g.fillRect(r() * W | 0, FY0 + r() * (FY1 - FY0) | 0, 6, 1); }
    if (F.rocks) { for (let i = 0; i < 26; i++) { const x = r() * W, y = FY0 + 6 + r() * (FY1 - FY0 - 12); g.fillStyle = '#8a7656'; g.fillRect(x, y, 6, 4); g.fillStyle = '#a8946e'; g.fillRect(x, y, 4, 2); } }
    if (F.plates) { g.strokeStyle = 'rgba(0,0,0,.2)'; g.lineWidth = 1; for (let x = 0; x < W; x += 40) for (let y = FY0; y < FY1; y += 40) { g.strokeRect(x + .5, y + .5, 40, 40); } }
    if (F.bricks) { g.fillStyle = 'rgba(0,0,0,.18)'; for (let y = FY0; y < FY1; y += 16) for (let x = (y / 16) % 2 ? 0 : 16; x < W; x += 32) g.fillRect(x, y, 1, 16); for (let y = FY0; y < FY1; y += 16) g.fillRect(0, y, W, 1); }
    // field lines: inner octagon, halfway line, centre circle, side boxes
    g.strokeStyle = F.line; g.lineWidth = 2;
    g.beginPath(); g.moveTo(W / 2, Y0); g.lineTo(W / 2, Y1); g.stroke();
    g.beginPath(); g.moveTo(X0 + 60, MY - 50); g.lineTo(W / 2 - 80, MY - 50); g.moveTo(X0 + 60, MY + 50); g.lineTo(W / 2 - 80, MY + 50); g.moveTo(X1 - 60, MY - 50); g.lineTo(W / 2 + 80, MY - 50); g.moveTo(X1 - 60, MY + 50); g.lineTo(W / 2 + 80, MY + 50); g.stroke();
    g.beginPath(); g.arc(W / 2, MY, 58, 0, Math.PI * 2); g.stroke();
    g.restore();
    // stone rim of the arena, with corner lights
    oct(); g.strokeStyle = '#e6e3ec'; g.lineWidth = 6; g.stroke(); oct(); g.strokeStyle = '#a8a4b8'; g.lineWidth = 2; g.stroke();
    for (const x of [W * 0.25, W * 0.5, W * 0.75]) for (const y of [Y0, Y1]) { g.fillStyle = '#0d0f1f'; g.fillRect(x - 5, y - 3, 10, 6); g.fillStyle = '#ff7a3a'; g.fillRect(x - 4, y - 2, 8, 4); g.fillStyle = '#ffd0a0'; g.fillRect(x - 3, y - 2, 3, 1); }
    // league emblem in the centre circle (our star medal, not a ball)
    g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.arc(W / 2, MY, 44, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f4f0e2'; g.beginPath(); g.arc(W / 2, MY, 40, 0, Math.PI * 2); g.fill();
    g.fillStyle = tint; g.beginPath(); g.arc(W / 2, MY, 34, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffcb05'; g.beginPath();
    for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? 11 : 26; g.lineTo(W / 2 + Math.cos(a) * rr, MY + Math.sin(a) * rr); }
    g.closePath(); g.fill(); g.strokeStyle = '#0d0f1f'; g.lineWidth = 2; g.stroke();
    // blue guide lights in the pit
    for (let x = 12; x < W; x += 48) for (const y of [FY0 + 3, FY1 - 3]) { g.fillStyle = '#6fb8ff'; g.fillRect(x, y - 1, 6, 2); }
    // refletores
    for (const [x, y] of [[20, FY0], [W - 20, FY0], [20, FY1], [W - 20, FY1]]) { const gr = g.createRadialGradient(x, y, 2, x, y, 150); gr.addColorStop(0, 'rgba(255,250,220,.35)'); gr.addColorStop(1, 'rgba(255,250,220,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
    return cv;
  }
  // the crowd: the GBA trainer sprites, facing the field from the stands
  const CROWD_ROWS = { top: [34, 58, 82, 106, 130, 152], bot: [FY1 + 50, FY1 + 74, FY1 + 98] };
  const shadeHex = (hex, p) => { const n = parseInt(hex.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(p < 0 ? v * (1 + p) : v + (255 - v) * p))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
  let PPL = null;
  const people = () => PPL || (PPL = (window.PEOPLE || []).map(src => { const i = new Image(); i.src = src; return i; }));
  // open field: a park pitch on a raised stone platform, trees and a small wooden stand behind it (quick battles).
  // Drawn at half resolution and scaled up 2x, so every pixel matches the sprites' pixel size.
  const ENV = {
    park: { sky: ['#6cc0f8', '#8fd0ff', '#b8e4ff'], hill: '#9ad0a0', g: ['#4e9a42', '#5aa84c', '#43893a'], blade: '#6cbc5a', tree: ['#1e4a22', '#2f6b2a', '#3b8233', '#5aa84c'], trunk: '#6a4426', flower: ['#ffffff', '#ffcb05', '#ff6aa8'] },
    snow: { sky: ['#9cc8e8', '#b8dcf2', '#dcf0fb'], hill: '#e6f2fa', g: ['#e8f2fa', '#f6fbff', '#d0e2f0'], blade: '#c4d8ea', tree: ['#163a32', '#24564a', '#2e6a5a', '#ffffff'], trunk: '#5a3a26', flower: ['#ffffff', '#9cd8ff', '#ffffff'], pine: true },
    dusk: { sky: ['#ff8a5a', '#ffae6a', '#ffd08a'], hill: '#c08a5a', g: ['#8a8a3e', '#9a9a48', '#7a7a36'], blade: '#aaa452', tree: ['#3a2a1a', '#5a4a24', '#6e5e2a', '#8a7a34'], trunk: '#4a2e1a', flower: ['#ffcb05', '#ff6a2a', '#ffffff'] },
    night: { sky: ['#1c1838', '#2e2458', '#4a3470'], hill: '#3a3060', g: ['#2e5a4a', '#386a56', '#264c40'], blade: '#4a7a62', tree: ['#10201c', '#1a3a30', '#24483c', '#3a6a52'], trunk: '#3a2a2a', flower: ['#b57bff', '#6fe3ff', '#ffffff'], stars: true, pine: true }
  };
  const ENV_OF = { gelo: 'snow', fogo: 'dusk', roxo: 'night' };
  const SURF = {
    grama: { a: '#5bab4c', b: '#4f9c42', line: '#ffffff', tuft: '#6cbc5a' },
    agua: { a: '#5bab4c', b: '#4f9c42', line: '#ffffff', tuft: '#6cbc5a', pool: true },
    fogo: { a: '#5a3a30', b: '#4e3228', line: '#ffd8a8', lava: true },
    gelo: { a: '#c4e8f4', b: '#b4dcee', line: '#4a8ec0', ice: true },
    terra: { a: '#d8b878', b: '#ccaa6a', line: '#ffffff', pebble: true },
    metal: { a: '#8a92a6', b: '#7e869a', line: '#ffd23c', plates: true },
    roxo: { a: '#5a4a7a', b: '#52446e', line: '#e6d2ff', runes: true },
    pedra: { a: '#6a6e80', b: '#5e6274', line: '#ffffff', bricks: true }
  };
  const TOP = [{ y: 150, n: 7 }, { y: 166, n: 6 }], BENCH = 456;
  function makeOpenField(type) {
    const PW = W / 2, PH = H / 2, pc = document.createElement('canvas'); pc.width = PW; pc.height = PH;
    const g = pc.getContext('2d'), E = ENV[ENV_OF[THEME[type]] || 'park'], F = SURF[THEME[type] || 'grama'], tint = TYPES[type] ? TYPES[type].c : '#888';
    let s = 23; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x | 0, y | 0, w, h); };
    const O = '#1b1830', fy0 = FY0 / 2, fy1 = FY1 / 2, my = MY / 2, cx = PW / 2;
    // sky in bands with a dithered seam, a few clouds (or stars at night)
    const bands = [0, 10, 20, 34];
    for (let i = 0; i < 3; i++) { R(0, bands[i], PW, bands[i + 1] - bands[i], E.sky[i]); if (i) for (let x = i % 2; x < PW; x += 2) R(x, bands[i] - 1, 1, 1, E.sky[i]); }
    if (E.stars) for (let i = 0; i < 40; i++) R(r() * PW, r() * 26, 1, 1, r() < 0.3 ? '#fff6c4' : '#ffffff');
    else for (const [x0, y0, w0] of [[40, 6, 22], [150, 12, 30], [270, 5, 18], [340, 14, 26]]) {
      R(x0, y0 + 2, w0, 4, '#ffffff'); R(x0 + 3, y0, w0 - 8, 2, '#ffffff'); R(x0 + w0 * 0.4, y0 - 2, w0 * 0.35, 2, '#ffffff'); R(x0 + 1, y0 + 6, w0 - 2, 1, '#d8ecf8');
    }
    // far hills
    for (let x = 0; x < PW; x++) { const h = 8 + Math.round(Math.sin(x / 23) * 3 + Math.sin(x / 9 + 1) * 1.5); R(x, 38 - h, 1, h + 4, E.hill); }
    // ground with speckles and blades of grass
    R(0, 38, PW, PH - 38, E.g[0]);
    for (let i = 0; i < 1400; i++) R(r() * PW, 38 + r() * (PH - 38), 1, 1, r() < 0.5 ? E.g[1] : E.g[2]);
    for (let i = 0; i < 160; i++) { const x = r() * PW | 0, y = 40 + r() * (PH - 40) | 0; R(x, y, 1, 2, E.blade); R(x + 2, y + 1, 1, 1, E.blade); }
    // trees: round ones and pines, outlined and lit from the top left
    const tree = (x, by, sz, dark) => {
      const [o, d, m, l] = E.tree, k = dark ? 0.82 : 1, sh = c => dark ? shadeHex(c, k - 1) : c;
      if (E.pine) {
        R(x - 1, by - 4, 3, 4, E.trunk);
        for (let t = 0; t < 3; t++) { const top = by - 4 - (t + 1) * sz * 0.55, w = sz * (1 - t * 0.25);
          for (let yy = 0; yy < sz * 0.75; yy++) { const hw = Math.round(w * yy / (sz * 0.75)); R(x - hw - 1, top + yy, hw * 2 + 3, 1, sh(o)); R(x - hw, top + yy, hw * 2 + 1, 1, sh(m)); R(x, top + yy, hw + 1, 1, sh(d)); if (yy < 2) R(x - hw, top + yy, hw * 2 + 1, 1, sh(l)); } }
        return;
      }
      R(x - 1, by - 5, 3, 5, E.trunk); R(x - 1, by - 5, 1, 5, shadeHex(E.trunk, -0.3));
      const ry = sz * 0.85, cy = by - 5 - ry;
      for (let yy = -ry; yy <= ry; yy++) for (let xx = -sz; xx <= sz; xx++) {
        const q = (xx / sz) ** 2 + (yy / ry) ** 2; if (q > 1) continue;
        const edge = (Math.abs(xx) + 1.2) ** 2 / sz ** 2 + (yy / ry) ** 2 > 1 || ((xx / sz) ** 2 + ((Math.abs(yy) + 1.2) / ry) ** 2 > 1);
        let c = edge ? o : xx + yy < -sz * 0.6 ? l : xx + yy > sz * 0.35 ? d : m;
        if (!edge && ((xx * 7 + yy * 13) & 15) === 0) c = c === m ? d : m;
        R(x + xx, cy + yy, 1, 1, sh(c));
      }
    };
    for (let x = -4; x < PW + 8; x += 13) tree(x + (r() * 5 | 0), 44 + (r() * 3 | 0), 7 + (r() * 3 | 0), true);
    for (const [x, by, sz] of [[14, 74, 13], [44, 66, 10], [76, 60, 8], [PW - 14, 74, 13], [PW - 44, 66, 10], [PW - 76, 60, 8]]) tree(x, by, sz, false);
    // wooden stand behind the pitch, with bunting and the two team flags
    const B0 = 112, B1 = PW - 112;
    R(B0 + 2, 86, B1 - B0, 3, 'rgba(0,0,0,.25)');
    R(B0, 56, B1 - B0, 31, O); R(B0 + 1, 57, B1 - B0 - 2, 8, '#7a4a2a');
    for (let x = B0 + 1; x < B1 - 1; x += 12) R(x, 57, 1, 8, '#5a341c');
    for (const [y, h] of [[65, 7], [76, 7]]) { R(B0 + 1, y, B1 - B0 - 2, h, '#6a3e22'); R(B0 + 1, y, B1 - B0 - 2, 1, '#4a2a16'); }
    for (const y of [72, 83]) { R(B0 + 1, y, B1 - B0 - 2, 1, '#e8b880'); R(B0 + 1, y + 1, B1 - B0 - 2, 3, '#b8784a'); R(B0 + 1, y + 3, B1 - B0 - 2, 1, '#8a5432'); }
    for (let x = B0 + 6; x < B1 - 4; x += 22) R(x, 84, 2, 3, '#4a2a16');
    for (const [px, c] of [[B0 - 6, '#3d7dff'], [B1 + 5, '#e83a30']]) {
      R(px, 30, 2, 57, '#8a93ad'); R(px, 30, 1, 57, '#e6ecf5'); R(px - 1, 28, 4, 2, '#ffcb05');
      const dir = px < cx ? 1 : -1;
      for (let x = 0; x < 14; x++) for (let y = 0; y < 9; y++) { const wv = Math.round(Math.sin(x / 2.2) * 1); const edge = y === 0 || y === 8 || x === 13; R(px + (dir > 0 ? 2 + x : -1 - x), 31 + y + wv, 1, 1, edge ? O : x > 9 ? '#ffcb05' : c); }
    }
    const cols = ['#e83a30', '#ffcb05', '#3d7dff', '#36c766', '#ffffff', '#b57bff'];
    for (let x = B0 - 4, i = 0; x < B1 + 4; x += 7, i++) {
      const sag = Math.round(Math.sin((x - B0 + 4) / (B1 - B0 + 8) * Math.PI) * 4);
      R(x, 50 + sag, 7, 1, '#e6ecf5');
      for (let y = 0; y < 4; y++) R(x + 1 + y / 2, 51 + sag + y, 5 - y, 1, cols[i % cols.length]);
    }
    // the raised pitch: shadow, brick side face, light stone rim, then the playing surface
    const X0 = 30, X1 = PW - 30, Y0 = fy0 + 3, Y1 = fy1 - 2, IX0 = X0 + 3, IX1 = X1 - 3, IY0 = Y0 + 3, IY1 = Y1 - 1;
    R(X0 + 3, Y1 + 2, X1 - X0, 8, 'rgba(0,0,0,.28)');
    R(X0 - 1, Y0 - 1, X1 - X0 + 2, Y1 - Y0 + 8, O);
    R(X0, Y1, X1 - X0, 6, '#8e8aa4');
    for (let x = X0; x < X1; x += 8) { R(x + ((x / 8) % 2 ? 4 : 0), Y1, 1, 3, '#6a6488'); R(x + ((x / 8) % 2 ? 0 : 4), Y1 + 3, 1, 3, '#6a6488'); }
    R(X0, Y1 + 3, X1 - X0, 1, '#6a6488'); R(X0, Y1 + 5, X1 - X0, 1, '#5a5478');
    R(X0, Y0, X1 - X0, Y1 - Y0, '#c9c6d4'); R(X0, Y0, X1 - X0, 1, '#f4f2f8'); R(X0, Y0, 1, Y1 - Y0, '#e6e3ec');
    for (let x = X0 + 10; x < X1; x += 20) { R(x, Y0, 1, 3, '#aba7ba'); R(x, Y1 - 1, 1, 1, '#aba7ba'); }
    R(IX0 - 1, IY0 - 1, IX1 - IX0 + 2, IY1 - IY0 + 2, '#8e8aa4');
    for (let x = IX0; x < IX1; x += 16) R(x, IY0, Math.min(16, IX1 - x), IY1 - IY0, ((x - IX0) / 16) % 2 ? F.a : F.b);
    const inF = (x, y) => x >= IX0 && x < IX1 && y >= IY0 && y < IY1;
    for (let i = 0; i < 500; i++) { const x = IX0 + r() * (IX1 - IX0) | 0, y = IY0 + r() * (IY1 - IY0) | 0; R(x, y, 1, 1, shadeHex(F.a, r() < 0.5 ? -0.08 : 0.06)); }
    if (F.tuft) for (let i = 0; i < 70; i++) { const x = IX0 + r() * (IX1 - IX0 - 3) | 0, y = IY0 + 1 + r() * (IY1 - IY0 - 3) | 0; R(x, y, 1, 2, F.tuft); R(x + 2, y, 1, 2, F.tuft); R(x + 1, y + 1, 1, 1, shadeHex(F.b, -0.2)); }
    if (F.pool) for (const [px, py] of [[IX0 + 52, IY0 + 22], [IX1 - 52, IY1 - 22]]) {
      for (let yy = -9; yy <= 9; yy++) for (let xx = -28; xx <= 28; xx++) { const q = (xx / 28) ** 2 + (yy / 9) ** 2; if (q > 1) continue; R(px + xx, py + yy, 1, 1, q > 0.8 ? '#e8d8a8' : q > 0.6 ? '#5aa0f0' : yy < -2 ? '#4a90e8' : '#2f7ad8'); }
      R(px - 14, py - 3, 8, 1, '#a6d4ff'); R(px + 4, py + 2, 10, 1, '#a6d4ff'); R(px - 4, py - 5, 4, 1, '#ffffff');
    }
    if (F.lava) for (let i = 0; i < 12; i++) {
      let x = IX0 + 8 + r() * (IX1 - IX0 - 16), y = IY0 + 6 + r() * (IY1 - IY0 - 12); const path = [];
      for (let k = 0; k < 12; k++) { if (inF(x, y)) { path.push([x, y]); R(x - 1, y - 1, 3, 3, '#2e1a14'); } x += r() * 4 - 1.5; y += r() * 3 - 1.5; }
      path.forEach(([px, py], k) => R(px, py, 1, 1, k % 3 ? '#ff6a2a' : '#ffcb05'));
    }
    if (F.ice) {
      for (let i = 0; i < 10; i++) { let x = IX0 + r() * (IX1 - IX0), y = IY0 + r() * (IY1 - IY0); for (let k = 0; k < 14; k++) { if (inF(x, y)) R(x, y, 1, 1, '#ffffff'); x += r() < 0.6 ? 1 : 0; y += r() < 0.5 ? 1 : -1; } }
      for (let i = 0; i < 26; i++) { const x = IX0 + r() * (IX1 - IX0) | 0, y = IY0 + r() * (IY1 - IY0) | 0; R(x, y, 3, 1, '#eaf8ff'); }
      for (let i = 0; i < 10; i++) { const x = IX0 + 4 + r() * (IX1 - IX0 - 8) | 0, y = IY0 + 3 + r() * (IY1 - IY0 - 6) | 0; R(x - 1, y, 3, 1, '#ffffff'); R(x, y - 1, 1, 3, '#ffffff'); }
    }
    if (F.pebble) for (let i = 0; i < 40; i++) { const x = IX0 + r() * (IX1 - IX0 - 3) | 0, y = IY0 + r() * (IY1 - IY0 - 2) | 0; R(x, y, 3, 2, '#9a7e52'); R(x, y, 2, 1, '#e8d0a0'); }
    if (F.plates) { for (let x = IX0; x < IX1; x += 20) R(x, IY0, 1, IY1 - IY0, '#5e6678'); for (let y = IY0; y < IY1; y += 20) R(IX0, y, IX1 - IX0, 1, '#5e6678'); for (let x = IX0 + 3; x < IX1; x += 20) for (let y = IY0 + 3; y < IY1; y += 20) { R(x, y, 1, 1, '#c4cad8'); R(x + 14, y, 1, 1, '#c4cad8'); R(x, y + 14, 1, 1, '#c4cad8'); R(x + 14, y + 14, 1, 1, '#c4cad8'); }
      for (let x = IX0; x < IX1; x += 4) { R(x, IY0, 2, 2, (x / 4) % 2 ? '#ffcb05' : O); R(x, IY1 - 2, 2, 2, (x / 4) % 2 ? O : '#ffcb05'); } }
    if (F.runes) for (let i = 0; i < 18; i++) { const x = IX0 + 6 + r() * (IX1 - IX0 - 12) | 0, y = IY0 + 4 + r() * (IY1 - IY0 - 8) | 0; R(x, y, 1, 3, '#b57bff'); R(x - 1, y + 1, 3, 1, '#b57bff'); R(x, y + 1, 1, 1, '#f0e0ff'); }
    if (F.bricks) for (let y = IY0; y < IY1; y += 8) { R(IX0, y, IX1 - IX0, 1, shadeHex(F.b, -0.25)); for (let x = IX0 + ((y - IY0) / 8 % 2 ? 0 : 8); x < IX1; x += 16) R(x, y, 1, 8, shadeHex(F.b, -0.25)); }
    // pitch lines: boundary, halfway line, centre circle and the two trainer boxes
    const L = F.line, LX0 = IX0 + 6, LX1 = IX1 - 7, LY0 = IY0 + 5, LY1 = IY1 - 6;
    R(LX0, LY0, LX1 - LX0 + 1, 1, L); R(LX0, LY1, LX1 - LX0 + 1, 1, L); R(LX0, LY0, 1, LY1 - LY0, L); R(LX1, LY0, 1, LY1 - LY0, L);
    R(cx, LY0, 1, LY1 - LY0, L);
    for (const sd of [0, 1]) { const bx = sd ? LX1 - 30 : LX0, w = 30; R(bx, my - 26, w + 1, 1, L); R(bx, my + 26, w + 1, 1, L); R(sd ? bx : bx + w, my - 26, 1, 53, L); R(sd ? LX1 - 14 : LX0 + 14, my, 1, 1, L); }
    for (let a = 0; a < 360; a += 2) { const t = a * Math.PI / 180; R(cx + Math.round(Math.cos(t) * 24), my + Math.round(Math.sin(t) * 20), 1, 1, L); }
    // league medal in the centre: outlined disc in the type colour with a gold star
    for (let yy = -15; yy <= 15; yy++) for (let xx = -15; xx <= 15; xx++) { const d = Math.hypot(xx, yy); if (d > 15.5) continue; R(cx + xx, my + yy, 1, 1, d > 14.5 ? O : d > 12.5 ? (yy < 0 ? '#ffffff' : '#e6e3ec') : d > 11.5 ? O : xx + yy < -6 ? shadeHex(tint, 0.25) : tint); }
    const star = []; for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? 4 : 10; star.push([Math.cos(a) * rr, Math.sin(a) * rr]); }
    const inStar = (x, y) => { let c = false; for (let i = 0, j = 9; i < 10; j = i++) { const [xi, yi] = star[i], [xj, yj] = star[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
    for (let yy = -11; yy <= 9; yy++) for (let xx = -11; xx <= 11; xx++) { if (!inStar(xx, yy)) continue; const e = !inStar(xx - 1, yy) || !inStar(xx + 1, yy) || !inStar(xx, yy - 1) || !inStar(xx, yy + 1); R(cx + xx, my + yy, 1, 1, e ? O : yy < -1 ? '#fff0a0' : '#ffcb05'); }
    // corner flags in team colours
    for (const [fx, fyy, c] of [[X0 + 1, Y0, '#3d7dff'], [X0 + 1, Y1 - 1, '#3d7dff'], [X1 - 2, Y0, '#e83a30'], [X1 - 2, Y1 - 1, '#e83a30']]) {
      R(fx, fyy - 12, 1, 13, '#ffffff'); R(fx + 1, fyy - 12, 1, 13, '#aba7ba');
      const dir = fx < cx ? 1 : -1; for (let y = 0; y < 5; y++) R(dir > 0 ? fx + 2 : fx - 5 + y, fyy - 12 + y, 5 - y, 1, c);
    }
    // front of the park: a low white fence, flower beds, benches and two trees at the edges
    for (let x = 0; x < PW; x += 6) { R(x, 214, 2, 8, O); R(x, 214, 1, 7, '#ffffff'); R(x + 1, 215, 1, 6, '#d8d4e0'); }
    R(0, 216, PW, 1, '#ffffff'); R(0, 217, PW, 1, '#aba7ba'); R(0, 219, PW, 1, '#ffffff'); R(0, 220, PW, 1, '#aba7ba');
    for (let x = 0; x < PW; x += 3) { const c = E.flower[(r() * 3) | 0]; if (r() < 0.55) { R(x, 223 + (r() * 2 | 0), 1, 1, c); } R(x, 224, 2, 2, shadeHex(E.g[0], -0.25)); }
    for (const bx of [96, PW - 132]) { R(bx, BENCH / 2 - 4, 36, 2, '#e8b880'); R(bx, BENCH / 2 - 2, 36, 2, '#a86a3a'); R(bx + 3, BENCH / 2, 2, 5, '#5a341c'); R(bx + 31, BENCH / 2, 2, 5, '#5a341c'); R(bx, BENCH / 2 - 10, 36, 2, '#c8884a'); R(bx + 3, BENCH / 2 - 8, 2, 4, '#5a341c'); R(bx + 31, BENCH / 2 - 8, 2, 4, '#5a341c'); }
    tree(10, 248, 12, false); tree(PW - 10, 248, 12, false);
    // scale up 2x with hard pixels
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const G = cv.getContext('2d');
    G.imageSmoothingEnabled = false; G.drawImage(pc, 0, 0, W, H);
    return cv;
  }
  // the open field's light: a soft vignette plus a tint for the time of day
  function makeLight(env) {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
    const v = g.createRadialGradient(W / 2, MY, H * 0.35, W / 2, MY, W * 0.62); v.addColorStop(0, 'rgba(12,10,32,0)'); v.addColorStop(1, `rgba(12,10,32,${env === 'night' ? 0.5 : 0.28})`);
    g.fillStyle = v; g.fillRect(0, 0, W, H);
    const top = { park: 'rgba(255,250,210,.16)', snow: 'rgba(220,240,255,.18)', dusk: 'rgba(255,150,80,.26)', night: 'rgba(120,90,220,.18)' }[env];
    const t = g.createLinearGradient(0, 0, 0, H * 0.7); t.addColorStop(0, top); t.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = t; g.fillRect(0, 0, W, H);
    if (env === 'dusk') { g.fillStyle = 'rgba(255,120,60,.07)'; g.fillRect(0, 0, W, H); }
    if (env === 'night') { g.fillStyle = 'rgba(30,30,90,.14)'; g.fillRect(0, 0, W, H); }
    return cv;
  }
  // floating bits: snowflakes, embers, fireflies or petals
  function makeAmbience(env) {
    const out = []; let s = 7; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const n = { snow: 70, dusk: 26, night: 22, park: 14 }[env];
    for (let i = 0; i < n; i++) {
      const p = { x: r() * W, y: r() * H, ph: r() * 6, f: 0.5 + r(), sw: 6 + r() * 10, s: 2, a: 0.9 };
      if (env === 'snow') Object.assign(p, { vx: -6 - r() * 8, vy: 22 + r() * 22, c: '#ffffff', s: r() < 0.3 ? 4 : 2, a: 0.85 });
      else if (env === 'dusk') Object.assign(p, { vx: 4 + r() * 6, vy: -14 - r() * 16, c: r() < 0.5 ? '#ffcb05' : '#ff6a2a', a: 0.8 });
      else if (env === 'night') Object.assign(p, { vx: r() * 8 - 4, vy: r() * 8 - 4, c: '#d8ff7a', blink: true, sw: 18 });
      else Object.assign(p, { vx: 14 + r() * 10, vy: 8 + r() * 8, c: r() < 0.5 ? '#ffffff' : '#ffb8d8', a: 0.85 });
      out.push(p);
    }
    return out;
  }
  function makeFewFans() {
    const ppl = []; let s = 11; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const n = Math.max(1, (window.PEOPLE || []).length);
    // seated on the stand behind the pitch, then a few on the benches and along the fence
    TOP.forEach(({ y, n: k }, ri) => { for (let i = 0; i < k; i++) ppl.push({ x: 248 + ri * 26 + i * 52 + (r() * 8 | 0), y, i: (r() * n) | 0, row: 0, ph: r() * 6, dim: ri ? 0 : 0.12 }); });
    for (const x of [214, 246, 556, 590]) ppl.push({ x: x + (r() * 6 | 0), y: BENCH, i: (r() * n) | 0, row: 3, ph: r() * 6, dim: 0 });
    for (const x of [360, 440]) ppl.push({ x: x + (r() * 10 | 0), y: BENCH + 14, i: (r() * n) | 0, row: 3, ph: r() * 6, dim: 0 });
    return ppl.sort((a, b) => a.y - b.y);
  }
  function makeCrowd() {
    const ppl = []; let s = 5; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const n = Math.max(1, (window.PEOPLE || []).length);
    CROWD_ROWS.top.forEach((y, ri) => { for (let x = 4 + (ri % 2) * 11; x < W; x += 22) { if (r() < 0.1 || [0.25, 0.5, 0.75].some(f => Math.abs(x - W * f) < 14)) continue; ppl.push({ x: x + (r() * 4 | 0), y, i: (r() * n) | 0, row: 0, ph: r() * 6, dim: 0.42 - ri * 0.07 }); } });
    CROWD_ROWS.bot.forEach((y, ri) => { for (let x = 8 + (ri % 2) * 11; x < W; x += 22) { if (r() < 0.12 || [0.25, 0.5, 0.75].some(f => Math.abs(x - W * f) < 14)) continue; ppl.push({ x: x + (r() * 4 | 0), y, i: (r() * n) | 0, row: 3, ph: r() * 6, dim: 0 }); } });
    return ppl;
  }
  function drawFan(g, p, cheer, t) {
    if (p.ow != null && window.GBA && GBA.ow) { const jump = cheer ? ((t * 6 | 0) % 2) * 3 : 0; GBA.draw(g, p.ow, p.x, p.y - jump, 1, 0, cheer ? 1 + ((t * 6 | 0) % 2) : 0); return; }
    const im = people()[p.i];
    if (!im || !im.complete || !im.naturalWidth) { TR.crowdPerson(g, p.x, p.y - 4, { skin: '#f8d0b0', hair: '#5a3a28', top: '#3d7dff' }, cheer, t); return; }
    const jump = cheer ? ((t * 6 | 0) % 2) * 3 : 0, fr = cheer ? 1 + ((t * 6 | 0) % 2) * 2 : 0;
    g.drawImage(im, fr * 32, p.row * 32, 32, 32, Math.round(p.x - 16), Math.round(p.y - 30 - jump), 32, 32);
    if (p.dim > 0) { g.fillStyle = `rgba(16,14,36,${p.dim})`; g.fillRect(Math.round(p.x - 16), Math.round(p.y - 30 - jump), 32, 32); }
  }

  // ---------- the themed arena's crowd and floating bits ----------
  const CROWD_H = 150;
  function makeArenaCrowd() {
    const ppl = []; let s = 5; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const n = Math.max(1, (window.PEOPLE || []).length), rows = ARENA.CROWD_Y;
    rows.forEach((y, ri) => { for (let x = 6 + (ri % 2) * 11; x < W; x += 22) { if (r() < 0.12 || [200, 400, 600].some(a => Math.abs(x - a) < 16)) continue; ppl.push({ x: x + (r() * 4 | 0), y, i: (r() * n) | 0, row: 0, ph: r() * 6, dim: 0.4 - ri * 0.08 }); } });
    return ppl;
  }
  // the Clash Arena hall: the GBA trainers sit in the stands facing the field
  function makeHallCrowd() {
    const ppl = []; let s = 9; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const n = window.GBA ? GBA.N : 1;
    ARENA.HALL_Y.forEach((y, ri) => { for (let x = 10 + (ri % 2) * 13; x < W - 6; x += 26) { if (r() < 0.14) continue; ppl.push({ x: x + (r() * 4 | 0), y, ow: (r() * n) | 0, ph: r() * 6 }); } });
    return ppl;
  }
  function makeArenaAmb(A) {
    const out = []; let s = 7; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const k = A.amb.k;
    for (let i = 0; i < A.amb.n; i++) {
      const p = { x: r() * W, y: r() * H, ph: r() * 6, f: 0.5 + r(), sw: 6 + r() * 10, s: 2, a: 0.85, vx: 0, vy: 0, c: '#ffffff' };
      if (k === 'ember') Object.assign(p, { vx: r() * 10 - 5, vy: -22 - r() * 26, c: r() < 0.5 ? '#ffcb05' : '#ff6a2a' });
      else if (k === 'wisp') Object.assign(p, { vx: 6 + r() * 6, vy: -4 - r() * 6, c: r() < 0.5 ? '#b8c8ff' : '#9cffd8', s: 4, blink: true, sw: 22 });
      else if (k === 'sparkle') Object.assign(p, { vx: r() * 6 - 3, vy: -6 - r() * 6, c: r() < 0.5 ? '#ffffff' : '#e0c8ff', blink: true });
      else if (k === 'spark') Object.assign(p, { vx: 30 + r() * 30, vy: 70 + r() * 40, c: '#ffe680', a: 0.9 });
      else if (k === 'petal') Object.assign(p, { vx: 14 + r() * 10, vy: 8 + r() * 8, c: r() < 0.5 ? '#ffffff' : '#ffb8d8' });
      else if (k === 'mote') Object.assign(p, { vx: r() * 6 - 3, vy: -3 - r() * 4, c: '#fff0c8', a: 0.55, blink: true });
      else if (k === 'snow') Object.assign(p, { vx: -6 - r() * 8, vy: 22 + r() * 22, s: r() < 0.3 ? 4 : 2 });
      else if (k === 'glint') Object.assign(p, { y: 170 + r() * 320, c: '#ffffff', blink: true, sw: 0, f: 1 + r() * 2 });
      else if (k === 'dust') Object.assign(p, { vx: 30 + r() * 30, vy: r() * 6 - 3, c: '#e8d0a0', a: 0.5, s: r() < 0.3 ? 4 : 2 });
      else if (k === 'spore') Object.assign(p, { vx: r() * 8 - 4, vy: -8 - r() * 8, c: '#d8ff7a', blink: true, sw: 14 });
      out.push(p);
    }
    return out;
  }
  // ---------- pixelfx (MIT, github.com/patch-gg/pixelfx; bundled in pfx.js and loaded with the first battle) ----------
  // Effects draw into a half-resolution frame (one pixel = one sprite pixel): colour on one canvas, glow added on top.
  let pfxLoad = null;
  function pfxReady() {
    if (window.PFX) return Promise.resolve(window.PFX);
    return pfxLoad || (pfxLoad = new Promise(res => { const sc = document.createElement('script'); sc.src = 'pfx.js'; sc.onload = () => res(window.PFX || null); sc.onerror = () => res(null); document.head.appendChild(sc); }));
  }
  const FW = W / 2, FH = H / 2;
  function makeLayer() {
    const c = document.createElement('canvas'), l = document.createElement('canvas'); c.width = l.width = FW; c.height = l.height = FH;
    const g = c.getContext('2d'), gl = l.getContext('2d');
    return { c, l, g, gl, ic: g.createImageData(FW, FH), il: gl.createImageData(FW, FH), f: PFX.createFrame(FW, FH) };
  }
  function paintLayer(g, L) {
    new Uint32Array(L.ic.data.buffer).set(L.f.color); L.g.putImageData(L.ic, 0, 0);
    const src = L.f.light, dst = new Uint32Array(L.il.data.buffer); let any = false;
    for (let i = 0; i < src.length; i++) { const v = src[i] & 0xffffff; if (v) { dst[i] = (v | 0xff000000) >>> 0; any = true; } else dst[i] = 0; }
    g.drawImage(L.c, 0, 0, W, H);
    if (any) { L.gl.putImageData(L.il, 0, 0); g.globalCompositeOperation = 'lighter'; g.drawImage(L.l, 0, 0, W, H); g.globalCompositeOperation = 'source-over'; }
  }
  // a dark-to-bright ramp from a type colour, to recolour an effect
  const ramp = c => [shade(c, -0.82), shade(c, -0.62), shade(c, -0.38), c, shade(c, 0.32), shade(c, 0.62), '#ffffff'];
  // each type's big move: the effect on the target. at: 'feet' (on the floor) or 'body'; pre: seconds skipped at the start; sp: speed; life: then it fades
  const TFX = {
    normal: { id: 'explosions/cartoon-pow', at: 'body', pre: 0.1, life: 1 },
    fogo: { id: 'fire/flame-pillar', at: 'feet', pre: 0.9, sp: 1.3, life: 1.5 },
    agua: { id: 'water/geyser', at: 'feet', pre: 0.95, sp: 1.3, life: 1.5 },
    planta: { id: 'nature/thorns', at: 'feet', pre: 0.35, sp: 1.2, life: 1.4, dir: 1, dx: -40 },
    eletrico: { id: 'lightning/lightning-strike', at: 'feet', pre: 0.75, sp: 1.2, life: 1.2 },
    gelo: { id: 'ice/freeze', at: 'feet', pre: 0.45, sp: 1.2, life: 1.6 },
    lutador: { id: 'impacts/ground-slam', at: 'feet', life: 1.3 },
    veneno: { id: 'nature/acid-splash', at: 'feet', pre: 0.6, life: 1.4 },
    terra: { id: 'nature/earth-spike', at: 'feet', pre: 0.85, sp: 1.2, life: 1.4, dir: 1 },
    voador: { id: 'nature/tornado', at: 'feet', sp: 1.4, life: 1.3 },
    psiquico: { id: 'arcane/mana-burst', at: 'body', pre: 0.3, life: 1.3, tint: true },
    inseto: { id: 'nature/spore-burst', at: 'feet', pre: 0.6, sp: 1.2, life: 1.5 },
    pedra: { id: 'impacts/ground-slam', at: 'feet', life: 1.3, tint: true },
    fantasma: { id: 'shadow/shadow-tendrils', at: 'feet', pre: 0.55, sp: 1.2, life: 1.5 },
    dragao: { id: 'explosions/plasma-explosion', at: 'body', life: 1.2, tint: true },
    sombrio: { id: 'shadow/dark-explosion', at: 'feet', pre: 0.9, sp: 1.2, life: 1.5 },
    aco: { id: 'impacts/crit-hit', at: 'body', life: 0.9, tint: true },
    fada: { id: 'holy/feather-burst', at: 'body', life: 1.5, tint: true }
  };
  // GBA move effects (gba-art.js): [normal hit, special, extra layer on a special]
  const GBAFX = { normal: ['star', 'boom'], fogo: ['fire', 'fire', 'ring'], agua: ['water', 'water'], planta: ['leaf', 'vine'], eletrico: ['bolt', 'bolt', 'star'], gelo: ['ice', 'ice'],
    lutador: ['fist', 'fist', 'star'], veneno: ['sludge', 'sludge'], terra: ['rock', 'rock', 'boom'], voador: ['slash', 'slash'], psiquico: ['ring', 'beam'], inseto: ['claw', 'web'],
    pedra: ['rock', 'rock'], fantasma: ['ghost', 'ghost'], dragao: ['comet', 'comet', 'boom'], sombrio: ['claw', 'ghost'], aco: ['claw', 'slash', 'star'], fada: ['star', 'star'] };
  // a normal hit: a spark in the attacker's type colour (electric types crackle, water splashes, heavy types thud)
  const HFX = { eletrico: 'lightning/zap-hit', agua: 'water/splash', lutador: 'impacts/blunt-hit', pedra: 'impacts/blunt-hit', terra: 'impacts/blunt-hit', normal: 'impacts/blunt-hit' };

  // ---------- batalha 6v6 (um contra um, com trocas) ----------
  const SC = 2; // escala dos sprites
  const QS = { back: 0.25, gap: 0.1, enter: 0.45 }; // a PvP swap (opt.swapCd), quicker than a send-out after a faint
  class Battle {
    constructor(canvas, opt) {
      // opt: {teams:[[{id,lv,abLv}],[..]], names:[a,b], plans:[{tactic,swap},{..}], type, ai:[bool,bool], onEvent}
      this.cv = canvas; this.ctx = canvas ? canvas.getContext('2d') : null;
      this.opt = opt; this.sr = opt.seed != null ? seeded(opt.seed) : null; this.tick = 0; // opt.sim: no canvas, no art (the server's replay)
      // themed 3/4 arenas (arena.js): stands on top, the floor in perspective, a walkway for each trainer
      this.A = !opt.sim && window.ARENA ? ARENA.build(opt.arena || opt.type || 'normal') : null; this.hype = 0; this.throwT = [0, 0];
      if (this.A) { this.arena = this.A.bg; this.crowd = this.A.gba ? makeHallCrowd() : makeArenaCrowd(); this.light = this.A.light; this.amb = makeArenaAmb(this.A); this.dustC = this.A.dust; this.introT = 0; }
      else if (!opt.sim) {
        this.arena = makeArena(opt.type || 'normal', opt.scene);
        this.crowd = opt.scene === 'open' ? makeFewFans() : makeCrowd();
        const env = ENV_OF[THEME[opt.type || 'normal']] || 'park';
        this.dustC = { snow: '#ffffff', dusk: '#a88a6a', night: '#8a9ab0', park: '#eef4dc' }[env];
        if (opt.scene === 'open') { this.light = makeLight(env); this.amb = makeAmbience(env); }
      }
      const seedOf = s => { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 233280; return h; };
      // a battle that names no trainers gets two GBA ones from the League's set by the names (Nov 14, owner's pick: no built trainers)
      const N = window.GBA ? GBA.N : 0, h0 = seedOf(opt.names[0] || 'a');
      this.looks = [0, 1].map(s => (opt.looks && opt.looks[s]) || (N ? { ow: (seedOf(opt.names[s] || s) * 7 + s * 9973 + 1 + (s ? h0 : 0)) % N } : null));
      this.vfx = []; this.lower = null; if (!opt.sim) pfxReady().then(P => { if (P) this.pf = { back: makeLayer(), front: makeLayer() }; });
      if (this.cv) { this.cv.width = W * 2; this.cv.height = H * 2; }
      this.fx = []; this.gfx = []; this.texts = []; this.proj = []; this.bubbles = [null, null];
      this.t = 0; this.shake = 0; this.trauma = 0; this.stopT = 0; this.flashT = 0; this.paused = false; this.over = false;
      this.plans = opt.plans.map(p => Object.assign({}, p)); this.hold = opt.hold || [false, false];
      this.read = [TACTICS[this.plans[0].tactic].beats === this.plans[1].tactic, TACTICS[this.plans[1].tactic].beats === this.plans[0].tactic];
      this.sides = [0, 1].map(s => ({
        team: opt.teams[s].map((m, i) => this.makeMon(m, s, i)),
        active: null, wait: 0.6 + s * 0.25, pending: null, aiSwaps: 1, meter: 0
      }));
    }
    // same-type team (PvP only): 3 of the six with the attacker's type = +5%, 4 = +8%, 5 = +12%, 6 = +15%
    // the type u attacks foe f with: the better of its two types against that foe (Nov 13), its first type with no foe
    aT(u, f, sp) { if (sp && u.hb && u.hb.mty) return u.hb.mty; return f ? atkType(u.types || [u.type], f.types || [f.type]) : u.type; } // sp: its big move (a Drive sets Techno Blast's type)
    tyTeam(u) { const n = this.sides[u.side].team.filter(m => (m.types || [m.type]).includes(u.type)).length; return 1 + ([0, 0, 0, 0.05, 0.08, 0.12, 0.15][n] || 0); }
    emit(e, d) { this.opt.onEvent && this.opt.onEvent(e, d); }
    rp() { return this.sr ? this.sr() : Math.random(); }
    rr(a, b) { return a + this.rp() * (b - a); }
    log(s, k) { this.emit('log', { s, k }); }
    makeMon(m, side, i) {
      const sp = SPECIES[m.id], k = 1 + 0.05 * (m.lv - 1);
      const max = Math.round(sp.hp * k);
      const hb = m.hb && typeof m.hb === 'object' ? m.hb : null, ty = hb && Array.isArray(hb.ty) && hb.ty.length ? hb.ty : null; // held item in battle (Nov 18); ty: Arceus's plate
      const st = hb && hb.st, fm = !this.opt.sim && hb && window.FORMS && window.FORMS[m.id] && window.FORMS[m.id][hb.k], fs = fm ? fm.id + (m.shiny && (window.FORM_PAL || {})[fm.id] ? '*' : '') : null; // a held-item form (Nov 18): its sprite once loaded, an Origin Forme's stats
      const u = { sp, id: m.id, sh: !!m.shiny, sid: fs && window.SPRITES[fs] ? fs : m.shiny ? m.id + '*' : m.id, fs, mega: !!(m.mega && window.GD.MEGA_SP && window.GD.MEGA_SP[m.id]), megaF: m.mega === 2 ? 2 : 1, side, slot: i, lv: m.lv, abLv: m.abLv || 1, ab: sp.ab, role: sp.role, type: ty ? ty[0] : sp.type,
        types: ty || sp.types, ranged: ROLES[sp.role].ranged, hp: max, max, atk: (st ? st.atk : sp.atk) * k, def: (st ? st.def : sp.def) * k, spd: st ? st.spd : sp.spd, ko: false, sk: m.sk || [], hb };
      // Dec 7: hbM = the held item's effect once it Mega Evolves (a Choice Specs that only works on Mega Garchomp Z; null = it stops working), megaEvo swaps it in;
      // mm = its trainer turned auto Mega off: it Mega Evolves only on a MEGA tap
      if (m.hbM !== undefined) u.hbM = m.hbM && typeof m.hbM === 'object' ? m.hbM : null; if (m.mm) u.mm = 1;
      if (fs && u.sid !== fs) ensure([fs]).then(() => { if (!u.isMega && window.SPRITES[fs]) u.sid = fs; }).catch(() => {});
      return u;
    }
    // TM skills: level 0..3 of skill k on unit u
    skl(u, k) { const x = (u.sk || []).find(s => s.k === k); return x ? x.lv : 0; }
    homeX(s) { return s === 0 ? Math.round(W * 0.37) : W - Math.round(W * 0.37); }
    // escolhe o próximo a entrar
    nextFor(s) {
      const side = this.sides[s], alive = side.team.filter(m => !m.ko && m !== side.active);
      if (!alive.length) return null;
      const foe = this.sides[1 - s].active || this.sides[1 - s].team.find(m => !m.ko);
      if (this.plans[s].swap === 'vantagem' && foe) {
        const score = m => atkEff(m.types, foe.types) * 2 - atkEff(foe.types, m.types) + m.hp / m.max * 0.3;
        return alive.slice().sort((a, b) => score(b) - score(a))[0];
      }
      return alive[0];
    }
    send(s, mon, quick) {
      const side = this.sides[s];
      const u = Object.assign(mon, {
        x: this.homeX(s), y: MY + 10 + this.rr(-20, 20), state: 'enter', st: quick ? QS.enter : 0.7, st0: quick ? QS.enter : 0.7, at: 0, dir: s === 0 ? 2 : 6, cd: this.rr(0.6, 1.1),
        specT: { agressivo: 5, equilibrado: 7, defensivo: 8.5 }[this.plans[s].tactic] + this.rr(-0.5, 0.5),
        healT: 5, flash: 0, alpha: 1, scale: 0.1, onT: 0, pend: null, wob: this.rr(0, 6), dodgeT: 0, gx: 0, gy: 0,
        fury: mon.ab === 'grito' ? 1 + [0.10, 0.14, 0.18][mon.abLv - 1] : 1, metN: 0, lfT: 5
      });
      side.active = u;
      if (u.hb && u.hb.ph && !u.phUsed) { u.phUsed = true; if (this.opt.meter) side.meter = Math.min(1, (side.meter || 0) + 0.5); else u.specT = 0.6; } // Power Herb: the first big move comes at once
      const tx = s === 0 ? -12 : W + 12;
      this.fx.push({ k: 'cap', x: tx, y: MY + 20, x2: u.x, y2: u.y - 20, life: 0.55, t: 0, c: '#ffffff' }); this.throwT[s] = 0.6; this.hype = Math.max(this.hype, 1.2);
      this.say(s, `Go, ${u.sp.name}!`);
      this.log(`${this.opt.names[s]} sent out ${u.sp.name} (Lv ${u.lv}).`, 'send');
      const SN = window.SKILL_N || {}, R = ['', 'I', 'II', 'III'], ks = (u.sk || []).map(x => SN[x.k] ? `${SN[x.k]} ${R[x.lv] || ''}`.trim() : null).filter(Boolean);
      if (ks.length || u.sp.abN) this.log(`${u.sp.name}: ${ks.join(', ')}${ks.length && u.sp.abN ? ' · ' : ''}${u.sp.abN ? 'ability ' + u.sp.abN : ''}${u.hb && u.hb.n ? ' · holds ' + u.hb.n : ''}`, 'info');
      this.emit('send', { side: s, mon: u });
    }
    say(s, txt) { this.bubbles[s] = { txt, t: 0 }; }
    // play a pixelfx effect at logical (x, y). o: the effect's options plus pre (seconds skipped), sp (speed), life (then it fades)
    vfxAt(id, x, y, o = {}) {
      if (!this.pf || !window.PFX || !PFX.fx[id] || !this.cv.isConnected) return null; // battles simulated off screen skip the effects
      const { pre = 0, sp = 1, life = Infinity, ...rest } = o;
      const e = PFX.createFx(PFX.fx[id], Object.assign({ seed: (Math.random() * 1e6) | 0 }, rest, { x: Math.round(x / 2), y: Math.round(y / 2) }));
      if (pre > 0) e.update(pre);
      this.vfx.push({ e, sp, life, t: 0 }); return e;
    }
    recall(s, mon) {
      // troca no meio da luta
      const side = this.sides[s], u = side.active;
      if (!u || u.ko || u.state === 'enter' || u.state === 'recall' || !mon || mon.ko || mon === u) return false;
      u.state = 'recall'; u.st = u.st0 = this.opt.swapCd ? QS.back : 0.45; u.at = 0; u.pend = null;
      side.pending = mon;
      this.say(s, `${u.sp.name}, come back!`);
      this.log(`${this.opt.names[s]} withdrew ${u.sp.name}.`, 'send');
      const tx = s === 0 ? -12 : W + 12;
      this.fx.push({ k: 'beam', x: tx, y: MY + 20, x2: u.x, y2: u.y - 20, life: 0.45, t: 0, c: '#ff7a6a' }); this.throwT[s] = 0.5;
      return true;
    }
    // Clash Arena: the trainer swaps to bench slot i, once every opt.swapCd seconds
    swapTo(s, i) { const side = this.sides[s], m = side.team[i]; if (!this.opt.swapCd || (side.swapT || 0) > 0 || !m || m.ko || !this.recall(s, m)) return false; side.swapT = this.opt.swapCd; return true; }
    // Clash Arena: one fixed 1/60 s step, the same in the browser and in the server's replay. cmds = the trainer's taps on this tick; the saved rival fires its special a moment after the meter fills
    // opt.duel (the live League, Nov 10): cmds1 = the other player's taps on this tick; nobody fires by itself
    // Mega (Nov 15, owner's pick): on every side the first Mega of the six Mega Evolves on its own 1.2 s after it comes out, as in rival battles;
    // a MEGA tap does it sooner. Before, the League and the trainer's side of the Arena Mega Evolved only on a tap (players thought it was broken)
    // 'g' = surrender (Nov 15, owner's ask): that side loses on this tick (the same tick on both screens and in the server's copy)
    step(cmds, cmds1) {
      if (this.over) return;
      const run = (s, list) => { for (const c of list || []) { if (this.over) return; if (c[0] === 'f') this.fire(s); else if (c[0] === 's') this.swapTo(s, c[1]); else if (c[0] === 'm') this.megaEvo(s); else if (c[0] === 'g') this.giveUp(s); } };
      const autoMega = s => { const f = this.sides[s].active; if (f && f.mega && !f.mm && !this.sides[s].megaDone && f.state !== 'enter' && (f.onT || 0) >= 1.2) this.megaEvo(s); };
      run(0, cmds);
      if (this.opt.duel) run(1, cmds1);
      if (this.over) return;
      if (this.opt.duel) { autoMega(0); autoMega(1); }
      else {
        autoMega(0); autoMega(1); // the saved rival too, 1.2 s after its Mega comes out
        if (this.sides[1].meter >= 1) { if (this.foeAt == null) this.foeAt = this.t + 0.6 + this.rp() * 2.2; else if (this.t >= this.foeAt && this.fire(1)) this.foeAt = null; } else this.foeAt = null;
      }
      this.tick++; this.update(1 / 60);
      if (!this.over && this.opt.maxTicks && this.tick >= this.opt.maxTicks) {
        if (this.opt.duel) { // time is up: more Pokémon standing wins, then more HP left; else a draw
          const up = s => this.sides[s].team.filter(m => !m.ko).length, hp = s => this.sides[s].team.reduce((t, m) => t + (m.ko ? 0 : Math.max(0, m.hp) / (m.max || 1)), 0);
          const d = up(0) - up(1), e = hp(0) - hp(1), w = d ? (d > 0 ? 0 : 1) : Math.abs(e) > 1e-6 ? (e > 0 ? 0 : 1) : -1;
          this.over = true; this.winner = w; this.log(w < 0 ? 'Time is up. A draw.' : `Time is up. ${this.opt.names[w]} has more Pokémon standing.`, 'end'); this.emit('end', { winner: w, time: true }); return;
        }
        this.over = true; this.winner = 1; this.log('Time is up. The rival holds the arena.', 'end'); this.emit('end', { winner: 1 });
      }
    }
    // surrender: the other side wins at once
    giveUp(s) {
      if (this.over) return false; this.over = true; this.winner = 1 - s; this.gaveUp = s;
      this.log(`${this.opt.names[s]} surrendered. ${this.opt.names[1 - s]} wins!`, 'end'); this.emit('end', { winner: 1 - s, gaveUp: s }); return true;
    }
    // PvP controls: unleash the charged special now / block the next hit for a few seconds
    fire(s) {
      const side = this.sides[s], u = side.active;
      if (this.opt.meter) { if (!u || u.ko || u.forceSp || side.meter < 1 || u.state === 'enter' || u.state === 'recall' || u.state === 'faint') return false; side.meter = 0; u.forceSp = true; this.say(s, `${u.sp.name}, now!`); return true; }
      if (!u || u.ko || u.specT > 0) return false; u.fireNow = true; return true;
    }
    // Mega Evolution (Nov 9): once a battle per side, the Pokémon on the field whose Mega Stone the trainer holds. Its stats, types and
    // sprite become the Mega's, HP keeps its share, and it hits 10% harder on top. Moves, ability and timing stay its species' own;
    // its role decides melee or ranged from here on (Dec 2: Mewtwo X comes in close, Raichu Y shoots; MEGA_ROLE in data.js).
    canMega(s) { const side = this.sides[s], u = side.active; return !!(u && u.mega && !u.isMega && !side.megaDone && !u.ko && u.state !== 'enter' && u.state !== 'recall' && u.state !== 'faint'); }
    megaEvo(s) {
      if (!this.canMega(s)) return false;
      const side = this.sides[s], u = side.active, M = window.GD.megaOf(u.id, u.megaF), k = 1 + 0.05 * (u.lv - 1), max = Math.round(M.hp * k), from = u.sp.name;
      u.hp = Math.max(1, Math.round(u.hp / u.max * max)); u.max = max; u.atk = M.atk * k; u.def = M.def * k; u.spd = M.spd;
      u.sp = M; u.role = M.role; u.ranged = ROLES[M.role].ranged; u.type = M.type; u.types = M.types; u.sid = M.sid === u.id ? u.sid : M.sid; u.isMega = true; u.megaMul = 1.1; if (u.ranged) { u.backT = 0; u.dash = null; } if (u.hbM !== undefined) u.hb = u.hbM; if (!this.opt.megaAll) side.megaDone = true; // megaAll (the Kanto Tournament): every Mega of the six evolves // sid: a Mega with no battle sprites yet keeps its species' one (Nov 19)
      this.say(s, `${from}, Mega Evolve!`); this.log(`${this.opt.names[s]}'s ${from} Mega Evolved into ${M.name}!`, 'send');
      if (!this.opt.sim) { this.flashT = 0.35; this.trauma = Math.min(1, this.trauma + 0.5); this.ring(u.x, u.y - 24, '#ffffff', 46); this.ring(u.x, u.y - 24, '#c27bff', 70); this.hype = Math.max(this.hype, 2); u.flash = 0.6; this.lower = { side: s, move: 'Mega Evolution', name: M.name, c: '#c27bff', t: 0 }; }
      this.emit('mega', { side: s, mon: u }); return true;
    }
    guard(s, t = 2.5) { const u = this.sides[s].active; if (!u || u.ko || u.state === 'enter' || u.state === 'recall') return false; u.grdT = t; this.ring(u.x, u.y - 20, '#ffcb05', 30); this.say(s, `${u.sp.name}, guard!`); return true; }
    setTactic(s, tac) {
      this.plans[s].tactic = tac;
      this.read = [TACTICS[this.plans[0].tactic].beats === this.plans[1].tactic, TACTICS[this.plans[1].tactic].beats === this.plans[0].tactic];
    }
    atkOf(u) {
      const p = this.plans[u.side].tactic;
      let a = u.atk * u.fury * (u.megaMul || 1) * (p === 'agressivo' ? 1.15 : p === 'defensivo' ? 0.92 : 1);
      if (this.read[u.side]) a *= 1.15;
      if (u.ab === 'sangue' && u.hp / u.max < 0.35) a *= 1 + [0.25, 0.35, 0.45][u.abLv - 1];
      if (u.ab === 'truant') a *= window.GD.ABIL.truant.k[u.abLv - 1]; // Slaking loafs around (Nov 12): it hit as hard as Mewtwo as an Epic
      a *= 1 + [0, 0.12, 0.18, 0.25][this.skl(u, 'sd')];
      if (u.hb) a *= (u.hb.dmg || 1) * (u.wpMul || 1);
      return a;
    }
    defOf(u) { const p = this.plans[u.side].tactic; return u.def * (p === 'defensivo' ? 1.15 : p === 'agressivo' ? 0.9 : 1) * (1 + [0, 0.12, 0.18, 0.25][this.skl(u, 'id')]); }
    // a GBA move-effect sprite on the target: big for a special, small for a normal hit
    gbaFx(src, tgt, kind, crit, away) {
      if (!window.GBA || !GBA.fx || this.opt.fast || !window.PKC_PVP) return; // private test: only where PvP is on
      const m = MV(src), G = m[3] ? [m[3], m[4], m[5]] : (GBAFX[src.aT || src.type] || GBAFX.normal), k = kind === 'special' ? G[1] : G[0], big = kind === 'special';
      this.gfx.push({ k, t: 0, life: big ? 0.75 : 0.36, x: tgt.x + (away ? -6 : 6) * (big ? 0 : 1), y: tgt.y - (big ? 30 : 34), sc: big ? 2.6 : crit ? 1.7 : 1.3, flip: !away, loop: big ? 2 : 1 });
      if (big && G[2]) this.gfx.push({ k: G[2], t: -0.15, life: 0.6, x: tgt.x, y: tgt.y - 10, sc: 2, flip: away });
    }
    hit(src, tgt, mult, kind) {
      if (!tgt || tgt.ko || tgt !== this.sides[tgt.side].active || tgt.state === 'recall') return;
      const miss = () => { if (src.hb && src.hb.met) src.metN = 0; }; // Dec 12: Metronome counts hits in a row, so a dodged, guarded or blocked one starts it over
      if (tgt.prot === undefined) tgt.prot = [0, 1, 2, 3][this.skl(tgt, 'pr')];
      if (tgt.grdT > 0) { tgt.grdT = 0; this.text(tgt.x, tgt.y - 70, 'GUARD!', '#ffcb05', 1.3); this.ring(tgt.x, tgt.y - 20, '#ffcb05', 40); this.vfxAt('impacts/shield-block', tgt.x + (src.x < tgt.x ? -10 : 10), tgt.y, { flip: src.x < tgt.x, life: 0.9 }); this.log(`${tgt.sp.name} guarded${kind === 'special' ? ` ${src.sp.name}'s ${MV(src)[1]}` : ''}!`, 'miss'); this.emit('guarded', { u: tgt, kind }); miss(); return; }
      if (tgt.prot > 0) { tgt.prot--; this.text(tgt.x, tgt.y - 70, 'PROTECT', '#8ab8ff'); this.ring(tgt.x, tgt.y - 20, '#8ab8ff', 34); this.vfxAt('impacts/shield-block', tgt.x + (src.x < tgt.x ? -10 : 10), tgt.y, { flip: src.x < tgt.x, life: 0.9 }); if (kind === 'special') this.log(`${tgt.sp.name} protected itself!`, 'miss'); miss(); return; }
      let dodge = (this.plans[tgt.side].tactic === 'defensivo' ? 0.08 : 0) + (tgt.ab === 'esquiva' ? [0.12, 0.17, 0.22][tgt.abLv - 1] : 0) + [0, 0.05, 0.08, 0.12][this.skl(tgt, 'dt')] + (tgt.hb && tgt.hb.eva ? tgt.hb.eva / 100 : 0);
      if (kind === 'special') dodge *= 0.5;
      if (src.hb && src.hb.acc) dodge = Math.max(0, 1 - (1 - dodge) * src.hb.acc); // Wide Lens / Zoom Lens: the foe dodges less
      if (this.rp() < dodge) {
        this.text(tgt.x, tgt.y - 70, 'DODGE', '#d8dcf0'); tgt.dodgeT = 0.3; tgt.gy = this.rp() < 0.5 ? -40 : 40;
        if (kind === 'special') this.log(`${tgt.sp.name} dodged the attack!`, 'miss');
        miss(); return;
      }
      const aT = src.aT = this.aT(src, tgt, kind === 'special'), e = atkEff([aT], tgt.types || [tgt.type]);
      if (tgt.hb && tgt.hb.ball && !tgt.popped && aT === 'terra') { this.text(tgt.x, tgt.y - 70, 'AIR BALLOON', '#8ab8ff'); if (kind === 'special') this.log(`${tgt.sp.name} floats on its Air Balloon!`, 'miss'); miss(); return; }
      let A = this.atkOf(src); // Dec 12: Quick Draw's first hit is spent only by a hit that lands (it was spent on a move the Air Balloon stopped)
      if (src.firstHit !== false) { if (src.ab === 'mira') A *= 1 + [0.4, 0.55, 0.7][src.abLv - 1]; src.firstHit = false; }
      // move power from the card: the basic move for normal hits, the big move for specials
      const b0 = Math.max(20, Math.round(src.sp.atk * 0.55 / 5) * 5), pw = kind === 'special' ? Math.sqrt(Math.round(b0 * 2.1 / 10) * 10 / 95) : Math.sqrt(b0 / 45);
      let dmg = A * mult * pw * 1.25 * (120 / (120 + this.defOf(tgt))) * e * this.rr(0.9, 1.1);
      const sh = src.hb, th = tgt.hb;
      if (sh) { dmg *= (sh.tdm && sh.tdm[aT]) || 1; if (e > 1 && sh.se) dmg *= sh.se; if (kind !== 'special' && sh.basic) dmg *= sh.basic; if (sh.met) dmg *= 1 + Math.min(sh.metMax || 100, sh.met * (src.metN || 0)) / 100; }
      if (th) { if (th.taken) dmg *= th.taken; if (th.vsR && src.ranged) dmg *= th.vsR; }
      const crit = this.rp() < 0.06 + (src.ab === 'certeiro' ? [0.12, 0.18, 0.24][src.abLv - 1] : 0) + [0, 0.06, 0.1, 0.15][this.skl(src, 'fe')] + (sh && sh.crit ? sh.crit / 100 : 0);
      if (crit) dmg *= src.ab === 'certeiro' ? 1.8 : 1.5;
      if (tgt.ab === 'pele') dmg *= 1 - [0.10, 0.15, 0.20][tgt.abLv - 1];
      if (this.opt.meter) dmg *= this.tyTeam(src); // PvP only (Nov 9, owner's pick): a team built around one type hits harder
      dmg = Math.max(1, Math.round(dmg));
      if (this.opt.fate) dmg = this.fated(src, tgt, dmg);
      if (tgt.hp - dmg <= 0 && th && th.band && tgt.hp > 1 && this.rp() < th.band / 100) { dmg = tgt.hp - 1; this.text(tgt.x, tgt.y - 90, 'FOCUS BAND', '#ffcb05'); this.log(`${tgt.sp.name} hung on using its Focus Band!`, 'super'); }
      if (tgt.hp - dmg <= 0 && !tgt.endured && this.skl(tgt, 'en')) { tgt.endured = true; dmg = Math.max(0, tgt.hp - 1); this.text(tgt.x, tgt.y - 90, 'ENDURE', '#ffcb05'); this.log(`${tgt.sp.name} endured the hit!`, 'super'); }
      const took = Math.min(dmg, tgt.hp); // Dec 12: healing and the meter go by the HP the hit took, not by the overkill (500 on a foe with 10 HP left gave 500's worth)
      tgt.hp = Math.max(0, tgt.hp - dmg); tgt.flash = 0.22; tgt.sq = 0.2;
      if (this.opt.meter && kind !== 'special') { const a = this.sides[src.side], b = this.sides[tgt.side], ch = 1 + [0, 0.15, 0.25, 0.35][this.skl(src, 'ch')]; a.meter = Math.min(1, (a.meter || 0) + took / tgt.max * 0.22 * ch); b.meter = Math.min(1, (b.meter || 0) + took / tgt.max * 0.14); }
      this.juice(kind === 'special' ? 'large' : crit ? 'medium' : e > 1 ? 'small+' : 'small');
      // reaction: the target is shoved back, harder on big moves and crits; a shooter's hits shove much less, so melee Pokémon can close in
      tgt.pv = (tgt.x >= src.x ? 1 : -1) * (src.ranged ? (kind === 'special' ? 150 : crit ? 60 : 30) : kind === 'special' ? 300 : crit ? 190 : 110);
      const away = tgt.x >= src.x;
      this.gbaFx(src, tgt, kind, crit, away);
      if (kind === 'special') {
        const F = TFX[aT] || TFX.normal, o = { pre: F.pre, sp: F.sp, life: F.life, flip: F.dir ? !away : false };
        if (F.tint) o.palette = ramp(TYPES[aT].c);
        this.vfxAt(F.id, tgt.x + (F.dx ? (away ? F.dx : -F.dx) : 0), F.at === 'feet' ? tgt.y + 2 : tgt.y - 26, o);
      } else if (crit) this.vfxAt('impacts/crit-hit', tgt.x, tgt.y - 26, { flip: !away, life: 0.8 });
      else { const id = HFX[aT] || 'impacts/hit-spark', o = { flip: !away, life: 0.7 }; if (id === 'impacts/hit-spark' && aT !== 'fogo') o.palette = ramp(TYPES[aT].c); this.vfxAt(id, tgt.x + (away ? -8 : 8), id === 'water/splash' ? tgt.y + 2 : tgt.y - 26, o); }
      if (tgt.endured === true && tgt.hp === 1) { const lv = this.skl(tgt, 'en'), v = Math.round(tgt.max * [0, 0, 0.1, 0.2][lv]); if (v) tgt.hp += v; tgt.endured = 'done'; }
      const gd = this.skl(src, 'gd'); if (gd && src.hp > 0) { const v = Math.round(took * [0, 0.08, 0.12, 0.16][gd]); if (v > 0) { src.hp = Math.min(src.max, src.hp + v); this.text(src.x, src.y - 78, '+' + v, '#3ddc84'); } }
      if (sh || th) this.heldAfter(src, tgt, took, kind, e);
      if (tgt.hp > 0 && tgt.hp / tgt.max < 0.3 && !tgt.lowSaid) { tgt.lowSaid = true; if (!this.bubbles[tgt.side]) this.say(tgt.side, `Hang in there, ${tgt.sp.name}!`); }
      const rc = this.skl(tgt, 'rc'); if (rc && !tgt.recovered && tgt.hp > 0 && tgt.hp / tgt.max < 0.3) { tgt.recovered = true; const v = Math.round(tgt.max * [0, 0.25, 0.35, 0.45][rc]); tgt.hp = Math.min(tgt.max, tgt.hp + v); this.text(tgt.x, tgt.y - 92, 'RECOVER +' + v, '#3ddc84'); this.log(`${tgt.sp.name} used Recover!`, 'send'); }
      this.text(tgt.x + rnd(-8, 8), tgt.y - 72, (crit ? 'CRIT ' : '') + dmg, crit ? '#ffd84a' : e > 1 ? '#ffb070' : '#ffffff', crit || kind === 'special' ? 1.35 : 1);
      this.burst(tgt.x, tgt.y - 24, TYPES[aT].c, kind === 'special' ? 34 : 10, kind === 'special' ? 2.4 : 1.2);
      if (crit || kind === 'special') this.hype = Math.max(this.hype, 1.5);
      if (kind === 'special') {
        this.log(`${src.sp.name} used ${MV(src)[1]}!${e > 1 ? " It's super effective!" : e < 1 ? " It's not very effective..." : ''}${crit ? ' A critical hit!' : ''}`, e > 1 ? 'super' : 'move');
      } else if (e > 1 && Math.random() < 0.25) this.log(`${src.sp.name}'s ${MV(src)[0]} is super effective!`, 'super');
      this.emit('hit', { src, tgt, dmg, crit, eff: e, kind });
      if (tgt.ab === 'contra' && tgt.hp > 0 && kind !== 'contra' && this.rp() < [0.15, 0.2, 0.25][tgt.abLv - 1]) {
        const back = Math.round(dmg * 0.5); src.hp = Math.max(0, src.hp - back); src.flash = 0.2;
        this.text(src.x, src.y - 72, 'COUNTER ' + back, '#ff8f8f');
        if (src.hp <= 0) this.faint(src);
      }
      if (src.hp <= 0 && !src.ko) this.faint(src); // Life Orb recoil, a Rocky Helmet
      if (tgt.hp <= 0) this.faint(tgt);
      else if (tgt.state === 'idle' || (tgt.state === 'walk' && kind !== 'shot')) { tgt.state = 'hurt'; tgt.st = kind === 'shot' ? 0.12 : 0.25; tgt.at = 0; } // a shot never stops a Pokémon on its way in
    }
    // held items after a hit lands (Nov 18): what the games do, scaled to our real-time battles
    heldAfter(src, tgt, dmg, kind, e) {
      const sh = src.hb, th = tgt.hb;
      if (th && th.ball && dmg > 0 && !tgt.popped) { tgt.popped = true; this.text(tgt.x, tgt.y - 84, 'POP!', '#ff8f8f'); }
      if (sh) {
        if (sh.met) src.metN = (src.metN || 0) + 1;
        if (sh.drain && src.hp > 0) { const v = Math.round(dmg * sh.drain / 100); if (v > 0) { src.hp = Math.min(src.max, src.hp + v); this.text(src.x, src.y - 78, '+' + v, '#3ddc84'); } }
        if (sh.rec && src.hp > 0) { const v = Math.max(1, Math.round(src.max * sh.rec / 100 * (kind === 'special' ? 3 : 1))); src.hp = Math.max(0, src.hp - v); src.flash = 0.15; this.text(src.x, src.y - 66, '-' + v, '#ff8f8f', 0.9); }
        if (sh.fl && tgt.hp > 0 && this.rp() < sh.fl / 100) { tgt.cd = Math.max(0, tgt.cd) + 1; this.text(tgt.x, tgt.y - 84, 'FLINCH', '#d8dcf0'); }
      }
      // Dec 12: the Rocky Helmet hurts a melee attacker on the hit that knocks its holder out too (it waited for the holder to survive)
      if (th && th.helm && !src.ranged && (kind === 'melee' || kind === 'special') && src.hp > 0) { const v = Math.max(1, Math.round(src.max * th.helm / 100)); src.hp = Math.max(0, src.hp - v); src.flash = 0.2; this.text(src.x, src.y - 72, 'HELMET ' + v, '#ff8f8f'); }
      if (th && tgt.hp > 0) {
        if (th.berry && !tgt.ate && tgt.hp / tgt.max < th.berry[0] / 100) { tgt.ate = true; const v = Math.round(tgt.max * th.berry[1] / 100); tgt.hp = Math.min(tgt.max, tgt.hp + v); this.text(tgt.x, tgt.y - 96, (th.n || 'BERRY').toUpperCase() + ' +' + v, '#3ddc84'); this.log(`${tgt.sp.name} ate its ${th.n || 'Berry'}!`, 'send'); }
        if (th.wp && e > 1 && !tgt.wpMul) { tgt.wpMul = th.wp; this.text(tgt.x, tgt.y - 96, 'WEAKNESS POLICY', '#ffcb05'); this.log(`${tgt.sp.name}'s Weakness Policy sharply raised its attack!`, 'super'); }
        if (th.ej && !tgt.ejDone && e > 1) { const nx = this.benchOf(tgt.side); if (nx) { tgt.ejDone = true; this.text(tgt.x, tgt.y - 96, 'EJECT BUTTON', '#8ab8ff'); this.recall(tgt.side, nx); } }
        if (th.rc && !tgt.rcDone && src.hp > 0 && src === this.sides[src.side].active) { const nx = this.benchOf(src.side); if (nx) { tgt.rcDone = true; this.text(src.x, src.y - 96, 'RED CARD', '#ff6a5c'); this.recall(src.side, nx); } }
      }
    }
    benchOf(s) { const side = this.sides[s]; return side.team.find(m => !m.ko && m !== side.active) || null; } // the next one in the order
    // game feel: tiered feedback (trauma shake that decays smoothly + a short hit-stop on big moments)
    juice(tier) {
      const T = { small: [0.12, 0], 'small+': [0.2, 0], medium: [0.38, 0.06], large: [0.6, 0.13], ko: [0.75, 0.16] }[tier] || [0.1, 0];
      this.trauma = Math.min(1, this.trauma + T[0]); this.stopT = Math.max(this.stopT, T[1]);
    }
    // the server already decided this fight (opt.fate = { w: the side that wins, m: how much harder it hits, from the gap in team power }): hits are bent so it plays out that way
    fated(src, tgt, dmg) {
      const F = this.opt.fate, left = s => this.sides[s].team.reduce((t, u) => t + (u.ko ? 0 : u.hp / u.max), 0), m = F.m * (1 + Math.max(0, left(1 - F.w) - left(F.w))); // one Pokémon behind = twice as hard
      if (src.side !== F.w) return Math.max(1, Math.round(dmg / m));
      return Math.max(1, Math.round(Math.max(dmg * m, tgt.max * 0.04 * (1 + Math.max(0, this.t - 120) / 20)))); // a floor that grows with time: even Shuckle against a healer finishes the fight
    }
    faint(u) {
      if (u.ko) return;
      if (this.opt.fate && u.side === this.opt.fate.w && this.sides[u.side].team.filter(m => !m.ko).length === 1) { u.hp = 1; return; } // the last Pokémon of the winner hangs on
      this.juice('ko');
      u.ko = true; u.hp = 0; u.state = 'faint'; u.st = 1.4; u.at = 0; u.pend = null;
      this.log(`${this.opt.names[u.side]}'s ${u.sp.name} fainted!`, 'ko');
      this.hype = 3;
      this.emit('ko', { u });
    }
    text(x, y, s, c, big = 1) { if (this.opt.sim) return; this.texts.push({ x, y, s, c, big, t: 0 }); }
    burst(x, y, c, n, sp = 1) {
      if (this.opt.sim) return;
      for (let i = 0; i < n; i++) { const a = rnd(0, Math.PI * 2), v = rnd(25, 80) * sp; this.fx.push({ k: 'dot', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.3, 0.65), t: 0, c, s: rnd(2, 4) }); }
    }
    dust(x, y, n, sp) { if (this.opt.sim) return; for (let i = 0; i < n; i++) { const a = i % 2 ? rnd(-0.5, 0.5) : Math.PI + rnd(-0.5, 0.5); this.fx.push({ k: 'puff', x: x + rnd(-6, 6), y: y + rnd(-2, 2), vx: Math.cos(a) * rnd(20, 60) * sp, vy: -rnd(4, 14) * sp, life: rnd(0.35, 0.6), t: 0, c: this.dustC }); } }
    ring(x, y, c, r) { this.fx.push({ k: 'ring', x, y, r, life: 0.5, t: 0, c }); }
    nebula(x, y, c, r = 80) {
      this.fx.push({ k: 'neb', x, y, r, life: 1.1, t: 0, c });
      for (let i = 0; i < 16; i++) this.fx.push({ k: 'spark', x: x + rnd(-r, r), y: y + rnd(-r * 0.6, r * 0.6), vx: 0, vy: -rnd(5, 15), life: rnd(0.6, 1.1), t: 0, c: '#ffffff' });
    }
    foeOf(u) { const f = this.sides[1 - u.side].active; return f && !f.ko && f.state !== 'enter' && f.state !== 'recall' ? f : null; }
    update(dt) {
      if (this.paused || this.over) return;
      this.trauma = Math.max(0, this.trauma - dt * 1.6); this.tt = (this.tt || 0) + dt;
      if (this.stopT > 0) { this.stopT -= dt; for (const s2 of this.texts) s2.t += dt * 0.3; return; }
      for (const v of this.vfx) { v.t += dt; v.e.update(dt * v.sp); if (v.t > v.life) v.e.stop(); }
      this.vfx = this.vfx.filter(v => !v.e.done());
      for (const q of this.gfx) q.t += dt; this.gfx = this.gfx.filter(q => q.t < q.life);
      if (this.opt.swapCd) for (const sd of this.sides) sd.swapT = Math.max(0, (sd.swapT || 0) - dt);
      if (this.opt.meter) for (const sd of this.sides) { const a = sd.active; if (a && !a.ko && a.state !== 'enter') sd.meter = Math.min(1, (sd.meter || 0) + dt / 26 * (1 + [0, 0.15, 0.25, 0.35][this.skl(a, 'ch')])); } // Dec 12: Charge fills the meter faster (it only sped up the old timed specials, which meter battles never use)
      if (this.lower) { this.lower.t += dt; if (this.lower.t > 1.9) this.lower = null; }
      if (this.introT != null) this.introT += dt;
      this.t += dt; this.shake = Math.max(0, this.shake - dt); this.flashT = Math.max(0, this.flashT - dt); this.hype = Math.max(0, this.hype - dt); this.throwT = this.throwT.map(v => Math.max(0, v - dt));
      this.bubbles.forEach((b, i) => { if (b) { b.t += dt; if (b.t > 1.6) this.bubbles[i] = null; } });
      for (let s = 0; s < 2; s++) {
        const side = this.sides[s], u = side.active;
        if (!u) {
          side.wait -= dt;
          if (side.wait <= 0) { const sw = !!side.pending && !!this.opt.swapCd, n = side.pending || this.nextFor(s); side.pending = null; if (n) this.send(s, n, sw); }
          continue;
        }
        if (u.state !== 'enter') u.onT = (u.onT || 0) + dt;
        this.unit(u, dt);
      }
      this.aiThink();
      for (const p of this.proj) this.stepProj(p, dt);
      this.proj = this.proj.filter(p => !p.done);
      for (const f of this.fx) { f.t += dt; if (f.vx != null) { f.x += f.vx * dt; f.y += f.vy * dt; if (f.grav) f.vy += f.grav * dt; } }
      this.fx = this.fx.filter(f => f.t < f.life);
      for (const s2 of this.texts) { s2.t += dt; s2.y -= 22 * dt; }
      this.texts = this.texts.filter(s2 => s2.t < 0.95);
      // fim
      for (let s = 0; s < 2; s++) {
        const side = this.sides[s];
        if (side.team.every(m => m.ko) && (!side.active || side.active.dead)) {
          this.over = true; this.winner = 1 - s;
          this.log(`${this.opt.names[s]} is out of usable Pokémon. ${this.opt.names[1 - s]} wins!`, 'end');
          this.emit('end', { winner: 1 - s });
          return;
        }
      }
    }
    aiThink() {
      for (let s = 0; s < 2; s++) {
        if (!this.opt.ai[s]) continue;
        const side = this.sides[s], u = side.active, f = this.sides[1 - s].active;
        if (!u || !f || u.ko || f.ko || side.aiSwaps <= 0 || this.plans[s].swap !== 'vantagem' || u.state !== 'idle') continue;
        if (atkEff(f.types, u.types) > 1 && u.hp / u.max > 0.5 && this.rp() < 0.01) {
          const n = this.nextFor(s);
          if (n && atkEff(f.types, n.types) <= 1 && atkEff(n.types, f.types) >= 1) { side.aiSwaps--; this.recall(s, n); }
        }
      }
    }
    unit(u, dt) {
      const side = this.sides[u.side];
      const sw = u.state === 'attack' && u.anim === 'Attack' && u.hb && u.hb.spd ? u.hb.spd : 1; // a melee swing plays at the held item's speed too (Dec 7, Choice Scarf)
      u.at += dt * sw; u.flash = Math.max(0, u.flash - dt); u.sq = Math.max(0, (u.sq || 0) - dt); if (u.grdT > 0) u.grdT -= dt;
      if (u.pv) { u.x = clamp(u.x + u.pv * dt, W * 0.2, W * 0.8); u.pv *= Math.pow(0.002, dt); if (Math.abs(u.pv) < 6) u.pv = 0; }
      if (u.dash) { if ((u.trT = (u.trT || 0) - dt) <= 0) { u.trT = 0.03; (u.trail = u.trail || []).push({ x: u.x, y: u.y, t: 0.22 }); } }
      if (u.trail) { for (const q of u.trail) q.t -= dt; u.trail = u.trail.filter(q => q.t > 0); }
      if (u.state === 'enter') { u.st -= dt; u.scale = Math.min(1, 1 - u.st / (u.st0 || 0.7) + 0.1); if (u.st <= 0) { u.state = 'idle'; u.scale = 1; u.at = 0; this.dust(u.x, u.y, 10, 1); } return; }
      if (u.state === 'recall') {
        u.st -= dt; u.scale = Math.max(0.05, u.st / (u.st0 || 0.45));
        if (u.st <= 0) { side.active = null; side.wait = this.opt.swapCd ? QS.gap : 0.35; }
        return;
      }
      if (u.state === 'faint') {
        u.st -= dt; if (u.st < 0.5) { if (!u.poofed) { u.poofed = true; this.vfxAt('spawn/poof', u.x, u.y - 14, { life: 1.2 }); } u.alpha = Math.max(0, u.st / 0.5); }
        if (u.st <= 0) { u.dead = true; side.active = null; side.wait = 0.9; }
        return;
      }
      if (u.ab === 'cura') { u.healT -= dt; if (u.healT <= 0) { u.healT = 5; const v = Math.round(Math.min(u.max - u.hp, u.max * [0.06, 0.08, 0.10][u.abLv - 1])); if (v > 0) { u.hp += v; this.text(u.x, u.y - 78, '+' + v, '#7dff8a'); this.ring(u.x, u.y, '#9dffb0', 34); } } }
      if (u.hb && u.hb.regen) { u.lfT -= dt; if (u.lfT <= 0) { u.lfT = 5; const v = Math.round(Math.min(u.max - u.hp, u.max * u.hb.regen / 100)); if (v > 0) { u.hp += v; this.text(u.x, u.y - 78, '+' + v, '#7dff8a'); } } } // Leftovers
      // ispd: the held item's speed (Choice Scarf ×1.3, Power items ×0.9). Dec 7 fix (a player's report "the speed buff simply isn't there"): it only sped up the
      // cooldown, but a melee Pokémon is held back by its walk in and its step back after every swing, so a Scarf gave it +0.8% hits; now its walk, its step back and its swing (sw above) go faster too: +18% hits a second, ranged +26–29%
      const ispd = u.hb && u.hb.spd ? u.hb.spd : 1, spdMul = (1 + (u.ab === 'troca' ? [0.12, 0.18, 0.24][u.abLv - 1] : 0) + [0, 0.15, 0.22, 0.3][this.skl(u, 'ag')]) * ispd;
      u.cd -= dt * spdMul; u.specT -= dt * (1 + [0, 0.15, 0.25, 0.35][this.skl(u, 'ch')]); if (this.opt.meter) u.specT = u.forceSp ? 0 : 99;
      if (u.state === 'attack' || u.state === 'special' || u.state === 'hurt') {
        u.st -= dt * sw;
        if (u.pend && u.at >= u.pend.t) { const p = u.pend; u.pend = null; this.resolve(u, p); }
        if (u.dash) { const k = Math.min(1, u.at / 0.18); u.x = u.dash.x0 + (u.dash.x1 - u.dash.x0) * k; u.y = u.dash.y0 + (u.dash.y1 - u.dash.y0) * k; }
        if (u.st <= 0) { u.state = 'idle'; u.at = 0; u.dash = null; if (!u.ranged) u.backT = Math.min(0.5, Math.max(0.12, u.cd * 0.35)); } // Dec 12: the step back lasts at most what the cooldown leaves (it was 0.5 s whatever the Speed)
        return;
      }
      const f = this.foeOf(u);
      // posição desejada
      let tx, ty;
      const home = this.homeX(u.side), dirSign = u.side === 0 ? 1 : -1, rc = f ? f.reach || 0 : 0; // f.reach: a huge foe's body (the Overlord), so melee Pokémon stop at its edge; 0 in every other battle
      u.wob += dt;
      if (!f) { tx = home; ty = MY + Math.sin(u.wob) * 10; }
      else if (u.ranged) { tx = home; ty = f.y + Math.sin(u.wob * 0.9) * 50; } // shooters hold their spot: no backing off when a foe comes close
      else if (u.backT > 0) { u.backT -= dt * ispd; tx = f.x - dirSign * (130 + rc); ty = u.y + (u.role === 'FUR' ? Math.sin(u.wob * 2) * 30 : 0); }
      else if (u.cd <= 0.25 || u.specT <= 0) { tx = f.x - dirSign * (46 + rc); ty = f.y + (u.role === 'FUR' ? (u.slot % 2 ? 30 : -30) : 0); }
      else { tx = f.x - dirSign * (110 + rc); ty = f.y + Math.sin(u.wob * 1.3) * 26; }
      if (u.dodgeT > 0) { u.dodgeT -= dt; ty = u.y + u.gy; }
      ty = ty * 0.8 + (MY + 10) * 0.2; tx = clamp(tx, W * 0.2, W - W * 0.2); ty = clamp(ty, FY0 + 52, FY1 - 16);
      const dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy);
      const mv = (60 + u.spd * 0.9) * ispd * (u.dodgeT > 0 ? 2.4 : 1) * (!u.ranged && f && !(u.backT > 0) && u.cd <= 0.25 ? 1.6 : 1); // Dec 12: a melee Pokémon whose next swing is ready runs back in
      if (d > 4) { u.x += dx / d * Math.min(d, mv * dt); u.y += dy / d * Math.min(d, mv * dt); if ((u.dustT = (u.dustT || 0) - dt) <= 0) { u.dustT = 0.18; this.dust(u.x - dx / d * 10, u.y, 1, 0.4); } if (u.state !== 'walk') { u.state = 'walk'; u.at = 0; } }
      else if (u.state !== 'idle') { u.state = 'idle'; u.at = 0; }
      if (f) u.dir = dirFrom(f.x - u.x, f.y - u.y);
      if (!f) return;
      const dist = Math.hypot(f.x - u.x, f.y - u.y) - rc;
      if (this.opt.meter) { // PvP: the special comes only from the trainer's meter (B.fire), with any Pokémon on the field
        if (u.forceSp && (u.ranged || dist < 70)) { u.forceSp = false; this.special(u, f, 1.3); return; }
      } else if (u.specT <= 0) {
        // PvP v1 (semi-idle): a held side waits for its trainer's tap, and fires by itself after autoFire seconds
        if (!u.readyEm) { u.readyEm = true; u.readyT = 0; this.emit('ready', { u }); }
        const held = this.hold[u.side] && !u.fireNow && (u.readyT += dt) < (Array.isArray(this.opt.autoFire) ? this.opt.autoFire[u.side] : this.opt.autoFire || 4);
        if (!held && (u.ranged || dist < 70)) { u.fireNow = false; u.readyEm = false; this.special(u, f); return; }
      }
      // a melee Pokémon steps back after every swing before the next one (Nov 12 fix: the fastest ones, Aerodactyl and Persian above all,
      // got their cooldown back while still in reach and swung again at once, 2.5x as often as any other melee Pokémon)
      // Dec 12 fix (players: Mega Camerupt and Mega Dragonite "walk backwards and never attack"): a melee Pokémon that Mega Evolved into a ranged form
      // during its step back kept that step forever (only the melee branch counts it down), and a step back blocked every shot
      if (u.cd <= 0 && !(!u.ranged && u.backT > 0) && (u.ranged ? dist < 300 : dist < 62)) {
        // Dec 12 (players: "melee and ranged hit at different paces with the same Speed", Mewtwo X half as often as Mewtwo Y): a melee Pokémon's pace was
        // its walk back and in after each swing (~43-47 swings a minute whatever its Speed), so Speed only counted for shooters. Now its step back is cut to
        // the cooldown and its cooldown is ×1.25 (shooters ×1.5): the same Speed gives about the same pace (Mewtwo X 47 → 57 a minute, Mewtwo Y 59)
        u.cd = (1.7 - u.spd * 0.008) * (u.ranged ? 1.5 : 1.25);
        if (u.hb && u.hb.qc && this.rp() < u.hb.qc / 100) { u.cd = 0.3; this.text(u.x, u.y - 84, 'QUICK CLAW', '#ffcb05', 0.8); } // it moves first: the next swing comes at once
        const anim = u.ranged ? 'Shoot' : 'Attack';
        u.state = 'attack'; u.at = 0; u.st = animLen(u.id, anim); u.anim = anim; u.aT = this.aT(u, f);
        u.pend = { t: hitTime(u.id, anim), tgt: f, kind: u.ranged ? 'shot' : 'melee' };
        if (!u.ranged) u.dash = { x0: u.x, y0: u.y, x1: f.x - dirSign * (30 + rc), y1: f.y };
      }
    }
    special(u, f, boost) {
      u.specT = 9 + this.rr(-1, 1);
      u.state = 'special'; u.at = 0; u.anim = 'Special'; u.aT = this.aT(u, f, true);
      const style = MV(u)[2];
      u.st = Math.max(0.9, animLen(u.id, 'Special'));
      u.pend = { t: 0.5, tgt: f, kind: 'special', style, boost: boost || 1 };
      this.say(u.side, `${u.sp.name}, ${MV(u)[1]}!`);
      this.ring(u.x, u.y, TYPES[u.aT].c, 30);
      this.lower = { side: u.side, move: MV(u)[1], name: u.sp.name, c: TYPES[u.aT].c, t: 0 };
      this.vfxAt('arcane/spell-charge', u.x, u.y - 22, { palette: ramp(TYPES[u.aT].c), life: 0.55 });
      for (let i = 0; i < 10; i++) { const a = rnd(0, Math.PI * 2); this.fx.push({ k: 'dot', x: u.x + Math.cos(a) * 40, y: u.y - 24 + Math.sin(a) * 40, vx: -Math.cos(a) * 80, vy: -Math.sin(a) * 80, life: 0.5, t: 0, c: TYPES[u.aT].c, s: 3 }); }
      this.emit('special', { u });
    }
    resolve(u, p) {
      const t = p.tgt, c = TYPES[u.aT || u.type].c, ty = u.aT || u.type;
      if (p.kind === 'melee') { this.hit(u, t, 1, 'melee'); this.fx.push({ k: 'star', x: t.x, y: t.y - 26, life: 0.25, t: 0, c: '#fff' }); return; }
      if (p.kind === 'shot') { this.proj.push({ k: 'orb', src: u, tg: t, sx: u.x, sy: u.y - 26, t: 0, dur: 0.38, c, mult: 0.9, kind: 'shot', type: ty }); return; }
      const mult = (p.boost || 1) * 2.1 * (u.ab === 'explosao' ? 1 + [0.2, 0.35, 0.5][u.abLv - 1] : 1) * (1 + [0, 0.2, 0.3, 0.4][this.skl(u, 'gi')]);
      const st = p.style;
      if (st === 'beam') this.proj.push({ k: 'beam', src: u, tg: t, t: 0, dur: 0.7, c, mult, kind: 'special', type: ty });
      else if (st === 'bolt') { this.proj.push({ k: 'bolt', src: u, tg: t, t: 0, dur: 0.35, c, mult, kind: 'special' }); }
      else if (st === 'rain') this.proj.push({ k: 'rain', src: u, tg: t, t: 0, dur: 0.8, c, mult, kind: 'special', type: ty, n: 0 });
      else if (st === 'orb') this.proj.push({ k: 'bigorb', src: u, tg: t, sx: u.x, sy: u.y - 30, t: 0, dur: 0.75, c, mult, kind: 'special' });
      else if (st === 'punch') { u.dash = { x0: u.x, y0: u.y, x1: t.x - (u.side ? -28 : 28) - (u.side ? -1 : 1) * (t.reach || 0), y1: t.y }; u.at = 0; this.proj.push({ k: 'delay', src: u, tg: t, t: 0, dur: 0.2, c, mult, kind: 'special' }); }
    }
    stepProj(p, dt) {
      p.t += dt; const k = Math.min(1, p.t / p.dur), tg = p.tg;
      if (p.k === 'orb') {
        p.x = p.sx + (tg.x - p.sx) * k; p.y = p.sy + (tg.y - 26 - p.sy) * k - Math.sin(k * Math.PI) * 22;
        this.fx.push({ k: 'dot', x: p.x + rnd(-3, 3), y: p.y + rnd(-3, 3), vx: rnd(-10, 10), vy: rnd(-10, 10), life: 0.25, t: 0, c: p.c, s: 3 });
      } else if (p.k === 'beam') {
        const sx = p.src.x, sy = p.src.y - 26;
        for (let i = 0; i < 4; i++) { const q = Math.random() * Math.min(1, k * 1.6); this.fx.push({ k: 'dot', x: sx + (tg.x - sx) * q + rnd(-6, 6), y: sy + (tg.y - 26 - sy) * q + rnd(-6, 6), vx: rnd(-20, 20), vy: rnd(-20, 20), life: 0.3, t: 0, c: Math.random() < 0.3 ? '#ffffff' : p.c, s: rnd(3, 6) }); }
        p.x = tg.x; p.y = tg.y;
      } else if (p.k === 'bolt') {
        if (!p.drawn) { p.drawn = 1; this.fx.push({ k: 'bolt', x: tg.x, y: tg.y - 20, life: 0.35, t: 0, c: p.c }); this.flashT = 0.15; }
      } else if (p.k === 'rain') {
        if (Math.random() < 0.8) this.fx.push({ k: (p.type === 'pedra' || p.type === 'terra') ? 'rock' : 'shard', x: tg.x + rnd(-40, 40), y: 40, vx: rnd(-20, 20), vy: 420, life: (tg.y - 40) / 420, t: 0, c: p.c });
      } else if (p.k === 'bigorb') {
        const g = Math.min(1, p.t / 0.35), m = Math.max(0, (p.t - 0.35) / 0.4);
        p.x = p.sx + (tg.x - p.sx) * m; p.y = p.sy + (tg.y - 26 - p.sy) * m; p.r = 6 + g * 10;
      }
      if (k >= 1 && !p.done) {
        p.done = true;
        if (p.kind === 'special') { if (!this.pf) this.nebula(tg.x, tg.y - 20, p.c, 70); this.ring(tg.x, tg.y, p.c, 60); }
        this.hit(p.src, tg, p.mult, p.kind);
      }
    }
    draw() {
      const g = this.ctx;
      g.setTransform(2, 0, 0, 2, 0, 0); g.imageSmoothingEnabled = false;
      if (this.trauma > 0) { const k = this.trauma * this.trauma, t = (this.tt || 0) * 30; g.translate(Math.round(10 * k * Math.sin(t * 1.7)), Math.round(7 * k * Math.sin(t * 2.3))); }
      g.drawImage(this.arena, 0, 0);
      const now = performance.now() / 1000, A = this.A;
      if (A) this.drawArenaLife(g, now);
      if (A && this.hype <= 0 && this.crowdBake()) g.drawImage(this.crowdC, 0, 0, W, CROWD_H);
      else for (const p of this.crowd) drawFan(g, p, this.hype > 0 && Math.sin(now * 3 + p.ph) > -0.3, now + p.ph);
      if (A) this.drawTrainers(g, now);
      // trainers stand off-screen: only their side markers show at the edges
      if (!A) [[0, '#3d7dff', '#9cc0ff'], [1, '#e83a30', '#ffa59a']].forEach(([sd, c, lc]) => {
        const lit = this.throwT[sd] > 0 || !!this.bubbles[sd], x = sd === 0 ? 0 : W - 6;
        g.fillStyle = c; g.globalAlpha = lit ? 0.95 : 0.45; g.fillRect(x, MY - 60, 6, 120); g.globalAlpha = 1;
        g.font = '16px "VT323", monospace'; const nm = (this.opt.names[sd] || '').toUpperCase(), w = g.measureText(nm).width + 14;
        const nx = sd === 0 ? 6 : W - 6 - w, ny = H - 26;
        g.fillStyle = '#0d0f1f'; g.fillRect(nx - 2, ny - 2, w + 4, 20); g.fillStyle = '#1c2038'; g.fillRect(nx, ny, w, 16); g.fillStyle = c; g.fillRect(sd === 0 ? nx : nx + w - 3, ny, 3, 16);
        g.fillStyle = lc; g.textAlign = sd === 0 ? 'left' : 'right'; g.textBaseline = 'middle'; g.fillText((sd === 0 ? '◀ ' : '') + nm + (sd === 0 ? '' : ' ▶'), sd === 0 ? nx + 6 : nx + w - 6, ny + 8);
        g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      });
      // fundo de efeitos
      for (const f of this.fx) if (f.k === 'neb') {
        const k = f.t / f.life, a = Math.sin(k * Math.PI) * 0.55;
        const gr = g.createRadialGradient(f.x, f.y, 4, f.x, f.y, f.r);
        gr.addColorStop(0, `rgba(255,240,255,${a})`); gr.addColorStop(0.5, hexA(f.c, a * 0.6)); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.beginPath(); g.ellipse(f.x, f.y, f.r * 1.4, f.r * 0.85, 0, 0, Math.PI * 2); g.fill();
      }
      const fxOn = this.pf && this.vfx.length;
      if (fxOn) { for (const L of [this.pf.back, this.pf.front]) PFX.clearFrame(L.f); for (const v of this.vfx) { v.e.draw(this.pf.back.f, 'back'); v.e.draw(this.pf.front.f, 'front'); } paintLayer(g, this.pf.back); }
      if (this.under) this.under(g, now); // the Overlord's own layer under the Pokémon (boss.js)
      const list = [this.sides[0].active, this.sides[1].active].filter(u => u && !u.dead).sort((a, b) => a.y - b.y);
      for (const u of list) {
        const Z = SC * (u.big || 1), zb = u.big || 1, uz = u.z || 0, uy = u.y - uz, zs = uz ? Math.max(0.35, 1 - uz / 420) : 1; // u.big: a Pokémon drawn larger (the Overlord); u.z: its height off the ground (a leap, a dodge hop); every other battle draws at SC on the ground
        if (u.trail && u.trail.length) { // after-images on a dash
          const an = u.state === 'attack' || u.state === 'special' ? u.anim : 'Idle';
          for (const q of u.trail) { g.globalAlpha = q.t / 0.22 * 0.35 * u.alpha; drawSprite(g, u.sid || u.id, an, u.at, u.dir, q.x, q.y, false, Z); }
          g.globalAlpha = 1;
        }
        g.globalAlpha = u.alpha;
        g.fillStyle = 'rgba(10,8,30,.3)'; g.beginPath(); g.ellipse(u.x, u.y + 2, 22 * u.scale * zb * zs, 7 * u.scale * zb * zs, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = u.side === 0 ? 'rgba(60,120,240,.18)' : 'rgba(240,70,60,.18)'; g.beginPath(); g.ellipse(u.x, u.y + 2, 28 * u.scale * zb, 10 * u.scale * zb, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = u.side === 0 ? 'rgba(110,175,255,.9)' : 'rgba(255,110,95,.9)'; g.lineWidth = 2; g.setLineDash([8, 5]); g.lineDashOffset = -now * 18 * (u.side ? -1 : 1);
        g.beginPath(); g.ellipse(u.x, u.y + 2, 28 * u.scale * zb, 10 * u.scale * zb, 0, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
        const anim = u.state === 'walk' ? 'Walk' : u.state === 'attack' || u.state === 'special' ? u.anim : u.state === 'hurt' ? 'Hurt' : u.state === 'faint' ? 'Faint' : 'Idle';
        if (u.flash > 0 && ((u.flash * 40) | 0) % 2) g.globalAlpha = u.alpha * 0.4;
        if (u.state === 'enter' || u.state === 'recall') {
          g.globalAlpha = 0.5 + 0.5 * u.scale;
          drawSprite(g, u.sid || u.id, 'Idle', u.at, u.dir, u.x, uy, true, Z * u.scale);
          g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 - u.scale;
          drawSprite(g, u.sid || u.id, 'Idle', u.at, u.dir, u.x, uy, true, Z * u.scale);
          g.globalCompositeOperation = 'source-over';
        } else if (u.sq > 0) { const k = u.sq / 0.2, sx = 1 + 0.22 * k, sy = 1 - 0.16 * k; g.save(); g.translate(u.x, uy); g.scale(sx, sy); drawSprite(g, u.sid || u.id, anim, u.at, u.dir, 0, 0, !(u.state === 'attack' || u.state === 'special' || u.state === 'faint'), Z); g.restore(); }
        else drawSprite(g, u.sid || u.id, anim, u.at, u.dir, u.x, uy, !(u.state === 'attack' || u.state === 'special' || u.state === 'faint'), Z);
        if (u.sh && (u.state === 'enter' || u.shT < 1.2)) { u.shT = (u.shT || 0) + 1 / 60; const k = Math.min(1, u.shT / 1.2); // the classic Shiny sparkle when it comes out
          g.save(); g.globalAlpha = 1 - k; g.fillStyle = '#fff6b0'; for (let j = 0; j < 6; j++) { const an = j / 6 * Math.PI * 2 + k * 2, r = (14 + 30 * k) * u.scale * SC / 2, px = u.x + Math.cos(an) * r, py = u.y - 22 * SC * u.scale / 2 + Math.sin(an) * r * 0.8, z = 2 + 3 * (1 - k);
            g.fillRect(px - z / 2, py - z * 1.5, z, z * 3); g.fillRect(px - z * 1.5, py - z / 2, z * 3, z); } g.restore(); }
        g.globalAlpha = 1;
        if (u.grdT > 0 && !u.ko) { // GUARD: a pixel shield dome while it lasts
          const k = Math.min(1, u.grdT / 0.3), r = 34; g.save(); g.globalAlpha = 0.35 + 0.25 * k; g.strokeStyle = '#ffcb05'; g.lineWidth = 3;
          g.beginPath(); g.ellipse(u.x, u.y - 22, r, r * 1.05, 0, Math.PI, 0); g.lineTo(u.x + r, u.y + 2); g.ellipse(u.x, u.y + 2, r, 10, 0, 0, Math.PI); g.closePath(); g.stroke();
          g.fillStyle = '#fff2a0'; g.globalAlpha = 0.12 * k + 0.06; g.fill(); g.restore(); }
        if (!u.ko && u.state !== 'enter' && u.state !== 'recall' && !u.noBar) {
          const bw = 44, bx = Math.round(u.x - bw / 2), by = Math.round(uy - 92);
          g.fillStyle = '#10131f'; g.fillRect(bx - 1, by - 1, bw + 2, 6);
          const pct = u.hp / u.max;
          g.fillStyle = pct > 0.5 ? '#46d65a' : pct > 0.22 ? '#f0c23a' : '#ea4a3a'; g.fillRect(bx, by, Math.round(bw * pct), 4);
          if (u.specT < 1.2) { g.fillStyle = '#fff'; g.fillRect(bx + bw + 4, by - 10, 8, 13); g.fillStyle = '#e83a3a'; g.fillRect(bx + bw + 6, by - 8, 4, 6); g.fillRect(bx + bw + 6, by, 4, 2); }
        }
      }
      for (const p of this.proj) {
        if (p.k === 'orb') { g.fillStyle = '#fff'; g.beginPath(); g.arc(p.x, p.y, 5, 0, Math.PI * 2); g.fill(); g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, 3.5, 0, Math.PI * 2); g.fill(); }
        if (p.k === 'bigorb' && p.x != null) { g.fillStyle = hexA(p.c, 0.5); g.beginPath(); g.arc(p.x, p.y, p.r + 5, 0, Math.PI * 2); g.fill(); g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(p.x - 2, p.y - 2, p.r * 0.35, 0, Math.PI * 2); g.fill(); }
        if (p.k === 'beam') { const sx = p.src.x, sy = p.src.y - 26, k = Math.min(1, p.t / p.dur * 1.6); g.strokeStyle = hexA(p.c, 0.85); g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + (p.tg.x - sx) * k, sy + (p.tg.y - 26 - sy) * k); g.stroke(); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 3; g.stroke(); }
      }
      for (const f of this.fx) {
        const k = f.t / f.life;
        if (f.k === 'dot') { g.globalAlpha = 1 - k; g.fillStyle = f.c; const s = f.s || 3; g.fillRect(f.x - s / 2, f.y - s / 2, s, s); }
        else if (f.k === 'spark') { g.globalAlpha = Math.sin(k * Math.PI); g.fillStyle = f.c; g.fillRect(f.x - 0.5, f.y - 4, 1.5, 9); g.fillRect(f.x - 4, f.y - 0.5, 9, 1.5); }
        else if (f.k === 'ring') { g.globalAlpha = 1 - k; g.strokeStyle = f.c; g.lineWidth = 3; g.beginPath(); g.ellipse(f.x, f.y, f.r * (0.4 + k), f.r * (0.4 + k) * 0.45, 0, 0, Math.PI * 2); g.stroke(); }
        else if (f.k === 'cap') { const x = f.x + (f.x2 - f.x) * k, y = f.y + (f.y2 - f.y) * k - Math.sin(k * Math.PI) * 60; if (k < 0.85) { g.globalAlpha = 1; g.fillStyle = '#1a1420'; g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill(); g.fillStyle = '#ffcb05'; g.beginPath(); g.arc(x, y, 4.5, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.fillRect(x - 2, y - 3, 2, 2); } else { g.globalAlpha = (1 - k) * 6; g.fillStyle = '#fff'; g.beginPath(); g.arc(f.x2, f.y2, 26 * (k - 0.7) * 4, 0, Math.PI * 2); g.fill(); } }
        else if (f.k === 'beam') { g.globalAlpha = 1 - k; g.strokeStyle = f.c; g.lineWidth = 4; g.beginPath(); g.moveTo(f.x, f.y); g.lineTo(f.x2, f.y2); g.stroke(); }
        else if (f.k === 'star') { g.globalAlpha = 1 - k; g.fillStyle = f.c; const r = 10 + k * 10; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * 0.4 : r; g.lineTo(f.x + Math.cos(a) * rr, f.y + Math.sin(a) * rr); } g.closePath(); g.fill(); }
        else if (f.k === 'bolt') { g.globalAlpha = 1 - k; g.strokeStyle = '#fff8b0'; g.lineWidth = 4; g.beginPath(); let x = f.x + rnd(-10, 10); g.moveTo(x, 30); for (let y = 30; y < f.y; y += 22) { x = f.x + rnd(-16, 16); g.lineTo(x, y); } g.lineTo(f.x, f.y); g.stroke(); g.strokeStyle = f.c; g.lineWidth = 2; g.stroke(); }
        else if (f.k === 'shard') { g.globalAlpha = 1; g.fillStyle = '#e8fbff'; g.fillRect(f.x - 2, f.y - 8, 4, 12); g.fillStyle = f.c; g.fillRect(f.x - 1, f.y - 6, 2, 8); }
        else if (f.k === 'puff') { g.globalAlpha = (1 - k) * 0.75; g.fillStyle = f.c; const s = Math.round(2 + k * 5) * 2; g.fillRect(Math.round(f.x / 2) * 2 - s / 2, Math.round(f.y / 2) * 2 - s / 2, s, s); }
        else if (f.k === 'rock') { g.globalAlpha = 1; g.fillStyle = '#7a6a50'; g.fillRect(f.x - 6, f.y - 6, 12, 10); g.fillStyle = '#a8946e'; g.fillRect(f.x - 4, f.y - 6, 7, 4); }
      }
      if (fxOn) paintLayer(g, this.pf.front);
      // GBA move-effect sprites (gba-art.js) over the Pokémon
      if (this.gfx.length && window.GBA && GBA.fx) for (const q of this.gfx) { const n = GBA.fxN(q.k); if (!n) continue; const f = Math.min(n - 1, Math.floor(q.t / q.life * n * (q.loop || 1)) % n); GBA.fxDraw(g, q.k, f, q.x, q.y + (q.vy || 0) * q.t, q.sc, q.flip, Math.min(1, (q.life - q.t) / 0.12)); }
      if (A && A.fog) this.drawFog(g, now);
      if (this.amb) for (const p of this.amb) {
        const x = ((p.x + now * p.vx + Math.sin(now * p.f + p.ph) * p.sw) % W + W) % W, y = ((p.y + now * p.vy) % H + H) % H;
        g.globalAlpha = p.blink ? 0.35 + 0.65 * Math.max(0, Math.sin(now * p.f * 2 + p.ph)) : p.a; g.fillStyle = p.c; g.fillRect(Math.round(x / 2) * 2, Math.round(y / 2) * 2, p.s, p.s);
      }
      if (this.light) { g.globalAlpha = 1; g.drawImage(this.light, 0, 0); }
      g.globalAlpha = 1; g.textAlign = 'center';
      for (const s2 of this.texts) {
        g.globalAlpha = 1 - Math.max(0, (s2.t - 0.55) / 0.4);
        const k = Math.min(1, s2.t / 0.18), back = 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2), sc = 0.4 + 0.6 * back;
        const fs = Math.round(9 * s2.big), x = Math.round(s2.x), y = Math.round(s2.y);
        g.save(); g.translate(x, y); g.scale(sc, sc); g.font = `${fs}px "Press Start 2P", monospace`; g.textBaseline = 'middle';
        g.fillStyle = '#0d0f1f'; for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-2, -2], [2, 2], [-2, 2], [2, -2], [0, 3], [2, 3], [-2, 3]]) g.fillText(s2.s, dx, dy);
        g.fillStyle = s2.c; g.fillText(s2.s, 0, 0); g.globalAlpha *= 0.55; g.fillStyle = '#ffffff'; g.fillRect(-1, -fs / 2, 1, 1); g.restore();
      }
      g.globalAlpha = 1;
      // trainer commands, shouted from off-screen
      this.bubbles.forEach((b, sd) => {
        if (!b) return;
        g.font = '18px "VT323", monospace'; g.textBaseline = 'middle';
        const tw = g.measureText(b.txt).width, w = tw + 22, hgt = 26, slide = Math.min(1, b.t * 6), fade = Math.min(1, (1.6 - b.t) * 4);
        const x = sd === 0 ? 10 - (1 - slide) * (w + 20) : W - 10 - w + (1 - slide) * (w + 20), y = A ? ARENA.TRAINER_AT[sd][1] - 104 : 18;
        g.globalAlpha = fade;
        g.fillStyle = '#0d0f1f'; g.fillRect(x - 2, y - 2, w + 4, hgt + 4);
        g.fillStyle = '#fff8e0'; g.fillRect(x, y, w, hgt); g.fillStyle = '#e8dcb8'; g.fillRect(x, y + hgt - 3, w, 3);
        g.fillStyle = sd === 0 ? '#3d7dff' : '#e83a30'; g.fillRect(sd === 0 ? x : x + w - 4, y, 4, hgt);
        // tail points to the screen edge, where the trainer stands
        if (A) { const tx = ARENA.TRAINER_AT[sd][0] - 4; g.fillStyle = '#0d0f1f'; g.fillRect(tx - 2, y + hgt, 12, 8); g.fillStyle = '#fff8e0'; g.fillRect(tx, y + hgt - 2, 8, 6); }
        else { g.fillStyle = '#0d0f1f'; if (sd === 0) { g.fillRect(x - 8, y + 9, 8, 8); g.fillStyle = '#fff8e0'; g.fillRect(x - 4, y + 11, 6, 4); } else { g.fillRect(x + w, y + 9, 8, 8); g.fillStyle = '#fff8e0'; g.fillRect(x + w - 2, y + 11, 6, 4); } }
        g.fillStyle = '#2b2410'; g.textAlign = 'left'; g.fillText(b.txt, x + (sd === 0 ? 12 : 8), y + hgt / 2);
        g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.globalAlpha = 1;
      });
      if (A) this.drawLower(g);
      if (this.flashT > 0) { g.fillStyle = `rgba(255,255,230,${this.flashT * 3})`; g.fillRect(0, 0, W, H); }
      g.setTransform(1, 0, 0, 1, 0, 0);
    }
    // a seated crowd is drawn once and reused; it is drawn live only while it cheers
    crowdBake() {
      if (this.crowdC) return true;
      if (this.A && this.A.gba) { if (!window.GBA || !GBA.ow) return false; }
      else { const ims = people(); if (!ims.length || !ims.every(i => i.complete && i.naturalWidth)) return false; }
      const c = document.createElement('canvas'); c.width = W * 2; c.height = CROWD_H * 2; const g = c.getContext('2d'); g.setTransform(2, 0, 0, 2, 0, 0); g.imageSmoothingEnabled = false;
      for (const p of this.crowd) drawFan(g, p, false, 0);
      return !!(this.crowdC = c);
    }
    // the arena's own motion: flickering lights, lava bubbles, a rune circle in the crystal hall
    drawArenaLife(g, now) {
      const A = this.A;
      g.globalCompositeOperation = 'lighter';
      A.lights.forEach((l, i) => {
        const a = 0.2 + 0.07 * Math.sin(now * 7 + i * 1.7) + 0.04 * Math.sin(now * 13 + i);
        const gr = g.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r); gr.addColorStop(0, hexA(l.c, a)); gr.addColorStop(1, hexA(l.c, 0));
        g.fillStyle = gr; g.fillRect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
      });
      if (A.runes) {
        const cx = W / 2, cy = MY + 14, a = now * 0.4;
        g.fillStyle = 'rgba(200,170,255,.35)';
        for (let k = 0; k < 48; k++) { const t = a + k / 48 * Math.PI * 2; if (k % 6 === 5) continue; g.fillRect(Math.round((cx + Math.cos(t) * 150) / 2) * 2, Math.round((cy + Math.sin(t) * 52) / 2) * 2, 2, 2); }
        for (let k = 0; k < 6; k++) { const t = -a * 1.5 + k / 6 * Math.PI * 2; g.fillRect(Math.round((cx + Math.cos(t) * 112) / 2) * 2 - 2, Math.round((cy + Math.sin(t) * 38) / 2) * 2 - 2, 4, 4); }
      }
      g.globalCompositeOperation = 'source-over';
      A.spots.forEach(([x, y], i) => { // lava bubbles: swell, then pop
        const k = ((now * 0.6 + i * 0.37) % 1.6); if (k > 1) return;
        const r = Math.round(1 + k * 3) * 2; g.fillStyle = k > 0.85 ? '#fff3a6' : '#ffb030'; g.fillRect(Math.round(x / 2) * 2 - r / 2, Math.round(y / 2) * 2 - r, r, r);
        if (k > 0.85) { g.fillStyle = '#ffe26a'; g.fillRect(Math.round(x / 2) * 2 - r, Math.round(y / 2) * 2 - r - 4, 2, 2); g.fillRect(Math.round(x / 2) * 2 + r - 2, Math.round(y / 2) * 2 - r - 6, 2, 2); }
      });
    }
    // low mist rolling over the graveyard floor
    drawFog(g, now) {
      for (let i = 0; i < 7; i++) {
        const x = ((i * 157 + now * (10 + i * 3)) % (W + 320)) - 160, y = 200 + i * 42 + Math.sin(now * 0.5 + i) * 8;
        const gr = g.createRadialGradient(x, y, 0, x, y, 150); gr.addColorStop(0, 'rgba(200,210,240,.13)'); gr.addColorStop(1, 'rgba(200,210,240,0)');
        g.save(); g.translate(x, y); g.scale(1, 0.32); g.translate(-x, -y); g.fillStyle = gr; g.fillRect(x - 150, y - 150, 300, 300); g.restore();
      }
    }
    // the two trainers on their walkways, a name plate under each; the throw pose when they send a Pokémon out
    drawTrainers(g, now) {
      if (!window.TR) return;
      [0, 1].forEach(sd => {
        const [x, y] = ARENA.TRAINER_AT[sd], L = this.looks[sd]; if (!L) return;
        const pose = this.throwT[sd] > 0 ? 2 : ((now * 1.6 + sd) | 0) % 2;
        TR.draw(g, L, x, y, 2, pose, { view: 'side', flip: sd === 1 });
        const c = sd === 0 ? '#3d7dff' : '#e83a30', lc = sd === 0 ? '#9cc0ff' : '#ffa59a';
        g.font = '14px "VT323", monospace'; const nm = (this.opt.names[sd] || '').toUpperCase().slice(0, 12), w = Math.max(40, g.measureText(nm).width + 10), nx = Math.round(clamp(x - w / 2, 4, W - 4 - w)), ny = y + 4;
        g.fillStyle = '#0d0f1f'; g.fillRect(nx - 2, ny - 2, w + 4, 18); g.fillStyle = '#1c2038'; g.fillRect(nx, ny, w, 14); g.fillStyle = c; g.fillRect(nx, ny + 12, w, 2);
        g.fillStyle = lc; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(nm, nx + w / 2, ny + 6); g.textBaseline = 'alphabetic';
      });
    }
    // lower third: the arena's name when the battle starts, then each big move by name
    drawLower(g) {
      let L = this.lower, intro = false;
      if (!L && this.introT != null && this.introT < 2.4) { L = { side: 0, move: this.A.name, name: 'Arena', c: '#ffcb05', t: this.introT, len: 2.4 }; intro = true; }
      if (!L) return;
      const len = L.len || 1.9, k = Math.min(1, L.t / 0.16), out = Math.max(0, (L.t - len + 0.25) / 0.25), e = 1 - Math.pow(1 - k, 3);
      g.font = '18px "Press Start 2P", monospace'; const mw = g.measureText(L.move.toUpperCase()).width;
      const w = Math.round(mw + 40), h = 46, left = L.side === 0, x0 = left ? 0 : W - w, slide = (1 - e + out) * (w + 10), x = left ? x0 - slide : x0 + slide, y = H - 70;
      g.globalAlpha = 1 - out;
      g.fillStyle = '#0d0f1f'; g.fillRect(x, y, w, h); g.fillStyle = '#1c2038'; g.fillRect(x, y + 2, w, h - 4);
      g.fillStyle = L.c; g.fillRect(left ? x : x + w - 6, y, 6, h); g.fillRect(x, y + h - 4, w, 2);
      g.textAlign = left ? 'left' : 'right'; const tx = left ? x + 18 : x + w - 18;
      g.font = '14px "VT323", monospace'; g.fillStyle = '#9aa2c8'; g.textBaseline = 'top'; g.fillText((intro ? L.name : L.name + ' used').toUpperCase(), tx, y + 5);
      g.font = '18px "Press Start 2P", monospace'; g.fillStyle = '#0d0f1f'; g.fillText(L.move.toUpperCase(), tx + 2, y + 22); g.fillStyle = intro ? '#ffcb05' : '#ffffff'; g.fillText(L.move.toUpperCase(), tx, y + 20);
      g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.globalAlpha = 1;
    }
  }
  function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }

  // miniatura da arena (para os cards do site)
  function arenaThumb(type) { return (window.ARENA ? ARENA.build(type).bg : makeArena(type)).toDataURL(); }

  // ---------- mapa da ilha ----------
  const MAP_W = 120, MAP_H = 240;
  const NODES = [
    { x: 40, y: 212 }, { x: 84, y: 186 }, { x: 34, y: 152 }, { x: 78, y: 122 },
    { x: 36, y: 94 }, { x: 82, y: 66 }, { x: 40, y: 38 }, { x: 74, y: 14 }
  ];
  function drawMap(cv) {
    cv.width = MAP_W; cv.height = MAP_H;
    const g = cv.getContext('2d');
    let s = 11; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const cx = y => 60 + 22 * Math.sin(y / 34 + 0.6);
    const hw = y => 40 + 7 * Math.sin(y / 19 + 1.3);
    const biome = y => clamp(Math.floor((MAP_H - y) / (MAP_H / 8)), 0, 7);
    const BIO = [
      ['#5cbf55', '#4fae4a'], ['#66c65c', '#58b450'], ['#7fbf62', '#6da957'], ['#c8b685', '#b9a674'],
      ['#8a6e5c', '#a06a52'], ['#e4e8f4', '#d2d8ee'], ['#6c5a8c', '#5d4d7c'], ['#4c536a', '#5c6480']
    ];
    for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
      const d = Math.abs(x - cx(y)) - hw(y) + (r() * 3 - 1.5);
      if (y < 4 || y > MAP_H - 6) { g.fillStyle = ((x + y) % 7 === 0) ? '#3a72d0' : '#2c5fbc'; g.fillRect(x, y, 1, 1); continue; }
      if (d > 7) g.fillStyle = (r() < 0.06) ? '#4f8ce0' : (r() < 0.5 ? '#2c5fbc' : '#2a5ab4');
      else if (d > 3) g.fillStyle = r() < 0.5 ? '#6fb2ee' : '#7cc0f2';
      else if (d > 0) g.fillStyle = r() < 0.5 ? '#f0e2b0' : '#e6d6a0';
      else { const b = BIO[biome(y)]; g.fillStyle = r() < 0.5 ? b[0] : b[1]; }
      g.fillRect(x, y, 1, 1);
    }
    // detalhes
    const inside = (x, y) => Math.abs(x - cx(y)) < hw(y) - 4;
    for (let i = 0; i < 520; i++) {
      const x = (r() * MAP_W) | 0, y = (r() * MAP_H) | 0; if (!inside(x, y)) continue;
      const b = biome(y);
      if (b <= 2 && r() < 0.8) { g.fillStyle = '#2f7a35'; g.fillRect(x, y, 3, 3); g.fillStyle = '#3f9a42'; g.fillRect(x, y, 2, 2); g.fillStyle = '#5a3a20'; g.fillRect(x + 1, y + 3, 1, 1); }
      else if (b === 3) { g.fillStyle = '#9a8e80'; g.fillRect(x, y, 2, 2); }
      else if (b === 4 && r() < 0.5) { g.fillStyle = r() < 0.5 ? '#e0603a' : '#3a2a26'; g.fillRect(x, y, 1, 1); }
      else if (b === 5) { g.fillStyle = '#ffffff'; g.fillRect(x, y, 2, 1); }
      else if (b === 6 && r() < 0.4) { g.fillStyle = '#3a2e52'; g.fillRect(x, y, 2, 3); }
      else if (b === 7 && r() < 0.5) { g.fillStyle = '#8a92b0'; g.fillRect(x, y, 2, 2); }
    }
    // montanhas
    const mount = (x, y, w, h, c, snow) => { for (let i = 0; i < h; i++) { const ww = Math.round(w * (i + 1) / h); g.fillStyle = (i % 3 === 0) ? shade(c, -0.12) : c; g.fillRect(x - ww / 2, y - h + i, ww, 1); if (snow && i < h * 0.3) { g.fillStyle = '#fff'; g.fillRect(x - ww / 2, y - h + i, ww, 1); } } };
    mount(80, 132, 26, 18, '#a8a4a0', false);
    mount(40, 104, 30, 22, '#7c6a64', false); g.fillStyle = '#e0603a'; g.fillRect(37, 82, 6, 2);
    mount(84, 76, 28, 22, '#c8cde4', true);
    mount(76, 26, 30, 24, '#626a86', true);
    // caminho
    g.fillStyle = '#8a6a44';
    for (let i = 0; i < NODES.length - 1; i++) {
      const a = NODES[i], b = NODES[i + 1];
      for (let k = 0; k <= 40; k++) { const x = a.x + (b.x - a.x) * k / 40, y = a.y + (b.y - a.y) * k / 40; g.fillRect(Math.round(x), Math.round(y), 2, 2); }
    }
    // construções simples
    const box = (x, y, w, h, c, roof) => { g.fillStyle = shade(c, -0.3); g.fillRect(x - w / 2, y - h, w, h + 1); g.fillStyle = c; g.fillRect(x - w / 2, y - h, w - 1, h); g.fillStyle = roof; g.fillRect(x - w / 2 - 1, y - h - 2, w + 2, 2); g.fillStyle = '#ffe680'; for (let i = 2; i < w - 2; i += 3) g.fillRect(x - w / 2 + i, y - h + 3, 1, 1); };
    box(NODES[0].x, NODES[0].y - 4, 14, 8, '#bfeedd', '#ffffff');
    box(NODES[1].x, NODES[1].y - 4, 12, 6, '#d84a3a', '#2a6ad0');
    box(NODES[2].x, NODES[2].y - 4, 14, 9, '#8a8f9e', '#e8c33f');
    box(NODES[6].x, NODES[6].y - 4, 12, 10, '#4a3a62', '#2a1f3a');
    return { nodes: NODES.map(n => ({ x: n.x / MAP_W * 100, y: n.y / MAP_H * 100 })) };
  }

  window.VE = { loadSprites, ensure, shinyData, Battle, drawSprite, animInfo, drawMap, arenaThumb, W, H, dirFrom };
})();
