'use strict';
/* ============================================================
   RÉALISME : ambiance sonore, option de qualité 3D, sécurités de plan
   - sons d'ambiance générés (WebAudio) selon le lieu, l'heure et la météo :
     vagues et mouettes au port, rumeur des grandes villes, vent en montagne,
     oiseaux le jour, grillons la nuit, pluie
   - Options > Graphismes 3D : basse / moyenne / haute
   - les plans des cités varient : personne ne reste coincé dans un mur
   ============================================================ */

/* ---------- Sécurité : jamais coincé dans un mur ou sur un PNJ ---------- */
(function () {
  const walk = (m, x, y) => { const row = m.t[y]; const c = row && row[x]; return c != null && !SOLID.has(c) && c !== '~'; };
  function freeSpot(m, x, y) {
    if (walk(m, x, y)) return [x, y];
    for (let r = 1; r < 12; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (walk(m, x + dx, y + dy) && !m.warps.some(w => w.x === x + dx && w.y === y + dy)) return [x + dx, y + dy];
    }
    return [x, y];
  }
  const _gen = genTown;
  genTown = function (id) {
    const m = _gen(id);
    try { if (m && m.npcs) for (const n of m.npcs) if (n.x != null && !walk(m, n.x, n.y)) { const [fx, fy] = freeSpot(m, n.x, n.y); n.x = fx; n.y = fy; } } catch (e) { }
    return m;
  };
  const _enter = enterMap;
  enterMap = async function (id, x, y, dir, opts) {
    try { const m = getMap(id); if (m && m.t && x != null && !(RT.P && RT.P.surf) && !walk(m, x, y) && !m.warps.some(w => w.x === x && w.y === y)) [x, y] = freeSpot(m, x, y); } catch (e) { }
    return _enter.call(this, id, x, y, dir, opts);
  };
})();

/* ---------- Passants : des habitants qui marchent sur les trottoirs des cités ---------- */
const PASSANT_LINES = [
  "Pardon, je suis pressé, j'ai un rendez-vous au quartier d'affaires !",
  "Je fais le tour du parc tous les matins. Mon Éclos adore ça.",
  "Tu as vu la place du Marché ? Le samedi, on ne peut plus y circuler.",
  "Je rentre du travail. Encore une journée à l'usine...",
  "Avec tous ces nouveaux quartiers, je me perds dans ma propre ville !",
  "Je vais aux Galeries. Il paraît qu'il y a des soldes sur les Sphères.",
  "Bonjour ! Belle journée pour une promenade, non ?",
  "Mon Éclos me tire toujours vers le bassin. Il veut nager.",
  "On dit qu'un dresseur très fort est passé en ville hier.",
  "J'habite dans les lotissements de l'Est. C'est calme, le soir.",
];
(function () {
  const PATH = c => c === ',';
  const _gen = genTown;
  genTown = function (id) {
    const m = _gen(id);
    try {
      if (m && m.kind === 'town' && m.w >= 90) {
        const R = rng(hashStr(id + ':passants')), cells = [];
        for (let y = 2; y < m.h - 2; y++) for (let x = 2; x < m.w - 2; x++) if (PATH(m.t[y][x]) && !m.warps.some(w => w.x === x && w.y === y) && !m.npcs.some(n => n.x === x && n.y === y)) cells.push([x, y]);
        const N = Math.min(m.passMax != null ? m.passMax : 26, Math.floor(cells.length / 70)), LN = m.passLines || PASSANT_LINES;
        for (let i = 0; i < N && cells.length; i++) {
          const [x, y] = cells.splice(Math.floor(R() * cells.length), 1)[0];
          m.npcs.push({ kind: 'npc', x, y, dir: ['up', 'down', 'left', 'right'][Math.floor(R() * 4)], pal: NPC_PALS[Math.floor(R() * NPC_PALS.length)], text: LN[Math.floor(R() * LN.length)], walk: 1, pace: 0.5 + R() * 0.5 });
        }
      }
    } catch (e) { console.warn('passants', e); }
    return m;
  };
  const OPP_D = { up: 'down', down: 'up', left: 'right', right: 'left' };
  const _upd = updateNpcs;
  updateNpcs = function () {
    _upd();
    if (RT.busy || (UI.stack && UI.stack.length) || !RT.map) return;
    const m = RT.map;
    for (const n of RT.npcs) {
      if (!n.walk || n.mv) continue;
      if (n.pause > 0) { n.pause--; continue; }
      if (Math.random() > 0.35 * (n.pace || 1)) continue;
      const ok = d => { const [dx, dy] = DXY[d], x = n.x + dx, y = n.y + dy, row = m.t[y]; return row && PATH(row[x]) && !m.warps.some(w => w.x === x && w.y === y) && !blockedFor(x, y, 'npc'); };
      const dirs = ['up', 'down', 'left', 'right'].filter(ok);
      if (!dirs.length) { n.pause = 30; continue; }
      let d = n.dir;
      const side = dirs.filter(x => x !== n.dir && x !== OPP_D[n.dir]);
      if (!ok(d) || (side.length && Math.random() < 0.18)) d = side.length ? side[Math.floor(Math.random() * side.length)] : dirs.includes(d) ? d : dirs[0];
      if (Math.random() < 0.02) { n.pause = 60 + Math.floor(Math.random() * 120); continue; }   // petite pause, on regarde autour
      npcStep(n, d);
    }
  };
})();

/* ---------- Ambiance sonore ---------- */
const AMB = { on: true, nodes: null, last: 0, gullT: 0, birdT: 0, crT: 0 };
try { AMB.on = localStorage.getItem('eclosia_amb') !== '0'; } catch (e) { }
(function () {
  function buf(kind) {
    const ctx = SND.ctx, n = ctx.sampleRate * 2, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); let last = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
    return b;
  }
  function bed(kind, type, freq, q) {
    const ctx = SND.ctx, s = ctx.createBufferSource(); s.buffer = AMB.bufs[kind]; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; if (q) f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(AMB.out); s.start(); return { g, f };
  }
  function setup() {
    if (AMB.nodes || !SND.ctx || !SND.sfxGain) return !!AMB.nodes;
    const ctx = SND.ctx; AMB.out = ctx.createGain(); AMB.out.gain.value = 0.55; AMB.out.connect(SND.sfxGain);
    AMB.bufs = { white: buf('white'), brown: buf('brown') };
    AMB.nodes = { waves: bed('brown', 'lowpass', 520), hum: bed('brown', 'lowpass', 260), wind: bed('white', 'bandpass', 420, 0.6), rain: bed('white', 'highpass', 2600), leaves: bed('white', 'bandpass', 1800, 0.4) };
    return true;
  }
  const level = (node, v, t) => node.g.gain.setTargetAtTime(v, SND.ctx.currentTime, t || 1.2);
  function chirp(f0, f1, dur, vol, type) {
    const ctx = SND.ctx, t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g); g.connect(AMB.out); o.start(t); o.stop(t + dur + 0.05);
  }
  function context() {
    const m = typeof RT !== 'undefined' && RT.map; if (!m) return null;
    const outdoor = m.kind !== 'int' && m.kind !== 'cave' && m.outdoor !== false;
    let water = 0; const P = RT.P, px = P ? P.x : 0, py = P ? P.y : 0;
    for (let y = py - 9; y <= py + 9; y++) { const row = m.t[y]; if (!row) continue; for (let x = px - 11; x <= px + 11; x++) if (row[x] === '~') water++; }
    const pal = m.palAt ? m.palAt(px, py) : m.pal, bio = m.biomeAt ? m.biomeAt(px, py) : null;
    const mountain = /neige|montagne|roc/.test(pal || '') || bio === 'neige' || bio === 'montagne';
    const tod = typeof timeOfDay === 'function' ? timeOfDay() : 'day', night = tod === 'night' || tod === 'evening';
    const wx = (window.H3D && window.H3D.weather) || 'clair';
    return { m, outdoor, water: Math.min(1, water / 60), city: m.kind === 'town' && m.w >= 54, town: m.kind === 'town', mountain, night, rain: wx === 'pluie', cave: m.kind === 'cave' };
  }
  function tick() {
    const run = AMB.on && G && G.opts && G.opts.sfx !== false && SND.ctx && SND.ctx.state === 'running';
    if (!run) { if (AMB.nodes) for (const k in AMB.nodes) level(AMB.nodes[k], 0, 0.3); return; }
    if (!setup()) return;
    const c = context(); if (!c) return; const N = AMB.nodes, busy = typeof BS !== 'undefined' && BS && BS.b;
    const o = c.outdoor && !busy ? 1 : 0;
    level(N.waves, o * c.water * 0.5);
    N.waves.f.frequency.setTargetAtTime(380 + 260 * (0.5 + 0.5 * Math.sin(performance.now() / 2600)), SND.ctx.currentTime, 0.8);   // la houle monte et descend
    level(N.hum, o * (c.city ? 0.32 : c.town ? 0.12 : 0) * (c.night ? 0.5 : 1));
    level(N.wind, (c.cave ? 0.06 : o * (c.mountain ? 0.38 : 0.06)) * (1 + 0.5 * Math.sin(performance.now() / 3700)));
    level(N.rain, o * (c.rain ? 0.32 : 0));
    level(N.leaves, o * (!c.town && !c.mountain && !c.rain ? 0.05 : 0));
    const now = performance.now() / 1000;
    if (o && c.water > 0.2 && !c.night && now > AMB.gullT) { AMB.gullT = now + 4 + Math.random() * 9; const f = 1500 + Math.random() * 400; chirp(f, f * 0.62, 0.32, 0.05, 'triangle'); setTimeout(() => chirp(f * 1.05, f * 0.6, 0.38, 0.045, 'triangle'), 380); }
    if (o && !c.night && !c.rain && !c.mountain && c.water < 0.4 && now > AMB.birdT) { AMB.birdT = now + 2 + Math.random() * 6; const f = 2600 + Math.random() * 1600; for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) setTimeout(() => chirp(f, f * 1.25, 0.07, 0.025), i * 110); }
    if (o && c.night && !c.rain && !c.city && now > AMB.crT) { AMB.crT = now + 0.9 + Math.random() * 1.5; for (let i = 0; i < 3; i++) setTimeout(() => chirp(4300, 4200, 0.04, 0.018, 'square'), i * 70); }
  }
  setInterval(() => { try { tick(); } catch (e) { } }, 400);
})();

/* ---------- Options : graphismes 3D et ambiance ---------- */
(function () {
  const _opts = optionsScreen;
  const QN = { basse: 'Basse', moyenne: 'Moyenne', haute: 'Haute' }, QO = ['basse', 'moyenne', 'haute'];
  optionsScreen = async function () {
    let sel = 0;
    while (true) {
      const H = window.H3D;
      const items = [
        { label: 'Réglages du jeu' },
        { label: 'Graphismes 3D', right: H && H.quality ? QN[H.quality] : '-' },
        { label: "Sons d'ambiance", right: AMB.on ? 'Oui' : 'Non' },
        { label: 'Retour' },
      ];
      const r = await menu(items, { x: 96, y: 4, w: 140, sel });
      if (r < 0 || r === 3) return;
      sel = r;
      if (r === 0) await _opts();
      else if (r === 1 && H && H.setQuality) H.setQuality(QO[(QO.indexOf(H.quality) + 1) % 3]);
      else if (r === 2) { AMB.on = !AMB.on; try { localStorage.setItem('eclosia_amb', AMB.on ? '1' : '0'); } catch (e) { } }
    }
  };
})();
