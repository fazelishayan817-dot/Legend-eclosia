'use strict';
/* ============================================================
   ÉCLOSIA — Casinos
   Chaque cité a son casino, dans le bas du vieux centre :
   - le guichet vend des jetons (et en offre quelques-uns à la première visite)
   - des machines à sous « Graine d'Or » (1, 3 ou 5 lignes)
   - une table de vingt-et-un, avec des cartes aux couleurs des quatre éléments
   - une roulette (rouge, noir, pair, impair, douzaines, numéro plein)
   - un comptoir des lots : objets rares et Éclos à échanger contre des jetons
   - l'hôtesse offre des jetons une fois par jour
   Les jetons sont gardés dans G.flags.jetons (donc dans la sauvegarde).
   ============================================================ */
(function () {
  const JET_MAX = 99999;
  const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const jetons = () => (G && G.flags && G.flags.jetons) | 0;
  const addJetons = n => { G.flags.jetons = Math.max(0, Math.min(JET_MAX, jetons() + n)); };
  const fmtJ = n => n.toLocaleString('fr-FR').replace(/ | /g, ' ');
  const jetTxt = n => fmtJ(n) + (n > 1 ? ' jetons' : ' jeton');
  const today = () => (typeof todayKey === 'function' ? todayKey() : new Date().toISOString().slice(0, 10));

  /* ============================================================
     1. Le bâtiment dans la ville
     ============================================================ */
  const CW = 9, CH = 3;
  function lotOk(m, bx, by) {
    const t = m.t, dx = bx + (CW >> 1), fy = by + CH;
    if (bx < 2 || by < 2 || bx + CW > m.w - 2 || fy > m.h - 3) return false;
    const fronts = new Set(m.warps.filter(w => w.enter).map(w => w.x + ',' + (w.y + 1)));
    for (let y = by; y < by + CH; y++) for (let x = bx; x < bx + CW; x++) {
      const c = t[y][x];
      if (c !== '.' && c !== 'f' && c !== 'T') return false;
      if (fronts.has(x + ',' + y) || m.warps.some(w => w.x === x && w.y === y)) return false;
    }
    const fc = t[fy][dx];
    if (fc !== '.' && fc !== ',' && fc !== 'f') return false;
    if (m.warps.some(w => w.x === dx && w.y === fy)) return false;
    return true;
  }
  function placeCasino(id, m) {
    if (!m || m.kind !== 'town' || typeof isCity !== 'function' || !isCity(id) || m.buildings.some(b => b.kind === 'casino')) return;
    // en bas du vieux centre, entre la place et les nouveaux lotissements ; sinon, le terrain libre le plus proche
    let spot = [[16, 19], [17, 19], [15, 19], [18, 19], [16, 18], [17, 18]].find(([x, y]) => lotOk(m, x, y));
    if (!spot) {
      let bd = 1e9;
      for (let y = 2; y < m.h - CH - 3; y++) for (let x = 2; x < m.w - CW - 2; x++) {
        const d = Math.abs(x - 16) + Math.abs(y - 19) * 1.5;
        if (d < bd && lotOk(m, x, y)) { bd = d; spot = [x, y]; }
      }
    }
    if (!spot) return;
    const [bx, by] = spot, dx = bx + (CW >> 1), dy = by + CH - 1, t = m.t;
    for (let y = by; y < by + CH; y++) for (let x = bx; x < bx + CW; x++) t[y][x] = 'x';
    t[dy][dx] = 'D'; t[dy + 1][dx] = ',';
    const name = `Casino de ${TOWNS[id].name}`, intId = `${id}~casino`;
    m.buildings.push({ kind: 'casino', x: bx, y: by, w: CW, h: CH, door: [dx, dy], flat: 1, floors: 2.3, side: '#4a1e3a', name });
    INT[intId] = { kind: 'casino', parent: id, door: [dx, dy], sub: 'casino', name };
    m.warps.push({ x: dx, y: dy, to: intId, enter: true });
    // personne ne reste coincé dans les murs ou devant la porte
    m.npcs = m.npcs.filter(n => n.x == null || !((n.x >= bx && n.x < bx + CW && n.y >= by && n.y < by + CH) || (n.x === dx && n.y === dy + 1)));
    const sx = bx - 1, sy = dy + 1;
    if (t[sy] && t[sy][sx] === '.') { t[sy][sx] = 'S'; m.signs[sx + ',' + sy] = `${name} : machines à sous, vingt-et-un et roulette. Lots à gagner au comptoir. Joue pour le plaisir !`; }
  }
  const _genTownCas = genTown;
  genTown = function (id) {
    const m = _genTownCas(id);
    try { placeCasino(id, m); } catch (e) { console.warn('casino', e); }
    return m;
  };

  /* ---------- Façade ---------- */
  const _drawBuildingCas = drawBuilding;
  drawBuilding = function (x, b) {
    if (b.kind !== 'casino') return _drawBuildingCas(x, b);
    const X = b.x * TS, Y = b.y * TS, W = b.w * TS, H = b.h * TS, DX = b.door[0] * TS, ol = '#1a1020';
    const RR = (rx, ry, w, h, c, r) => { x.fillStyle = c; x.beginPath(); x.roundRect(rx, ry, w, h, r || 0); x.fill(); };
    x.fillStyle = 'rgba(0,0,0,0.25)'; x.beginPath(); x.ellipse(X + W / 2 + 2, Y + H, W / 2 + 3, 4, 0, 0, 7); x.fill();
    RR(X + 1, Y + 1, W - 2, H - 1, ol, 3);
    const g = x.createLinearGradient(0, Y, 0, Y + H); g.addColorStop(0, '#6a2a52'); g.addColorStop(1, '#3e1632');
    RR(X + 2, Y + 2, W - 4, H - 3, g, 2);
    // corniche dorée
    RR(X + 1, Y + 1, W - 2, 3, '#e0b84a', 2); x.fillStyle = '#9a7424'; x.fillRect(X + 1, Y + 4, W - 2, 1);
    // marquise lumineuse avec ampoules
    const mx = X + 10, my = Y + 6, mw = W - 20, mh = 13;
    RR(mx, my, mw, mh, '#2a0e1e', 2); RR(mx + 1, my + 1, mw - 2, mh - 2, '#b8203a', 2);
    for (let i = 0; i <= 18; i++) { const px = mx + 2 + i * (mw - 4) / 18; x.fillStyle = i % 2 ? '#fff4c0' : '#ffd24a'; x.beginPath(); x.arc(px, my + 1.6, 0.9, 0, 7); x.arc(px, my + mh - 1.6, 0.9, 0, 7); x.fill(); }
    x.font = '700 8px "Pixelify Sans", monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#5a0a1a'; x.fillText('CASINO', X + W / 2 + 0.6, my + mh / 2 + 0.9);
    x.fillStyle = '#ffe08a'; x.fillText('CASINO', X + W / 2, my + mh / 2 + 0.3);
    x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    // symboles de chaque côté de l'enseigne : jeton et carte
    x.fillStyle = '#ffd24a'; x.beginPath(); x.arc(X + 6, my + mh / 2, 3.2, 0, 7); x.fill(); x.fillStyle = '#b8203a'; x.beginPath(); x.arc(X + 6, my + mh / 2, 1.6, 0, 7); x.fill();
    RR(X + W - 9, my + 2, 5, 8, '#f6f0e4', 1); x.fillStyle = '#d8452a'; x.beginPath(); x.arc(X + W - 6.5, my + 6, 1.4, 0, 7); x.fill();
    // fenêtres et colonnes
    for (let wx = X + 6; wx < X + W - 10; wx += 11) {
      if (Math.abs(wx + 3 - (DX + 8)) < 14) continue;
      RR(wx, Y + 23, 7, 9, '#2a0e1e', 1); RR(wx + 1, Y + 24, 5, 7, '#a8c0f4'); x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(wx + 1.5, Y + 24.5, 1, 5);
      RR(wx + 8, Y + 21, 1.6, H - 22, '#e0b84a');
    }
    // entrée : auvent doré, portes vitrées et tapis rouge
    RR(DX - 6, Y + H - 21, 28, 3, '#e0b84a', 1);
    RR(DX - 3, Y + H - 18, 22, 18, ol, 1);
    RR(DX - 2, Y + H - 17, 20, 17, '#9fd8ec'); x.fillStyle = '#c9a24a'; x.fillRect(DX + 7.5, Y + H - 17, 1, 17);
    x.fillStyle = 'rgba(255,230,160,.35)'; x.fillRect(DX - 2, Y + H - 17, 20, 4);
    RR(DX + 2, Y + H - 2, 12, 2, '#b8203a');
  };

  /* ============================================================
     2. La salle de jeu
     ============================================================ */
  // 1 machine à sous, 2 table de vingt-et-un, 3 roue de la roulette, 4 tapis de la roulette
  ['1', '2', '3', '4'].forEach(c => SOLID.add(c));
  if (typeof MPAL !== 'undefined') MPAL['int:casino'] = Object.assign({}, MPAL.int, { fs: 'casino', g: '#7a1e2e', g2: '#661826', g3: '#c9a24a', tr: '#3e1632', tr2: '#2e0e24', tr3: '#5a2448', trk: '#1e0a18' });
  if (typeof FLOORS !== 'undefined') FLOORS.casino = function (x, P, v) {
    R1(x, 0, 0, 16, 16, P.g);
    for (let i = 0; i < 16; i++) { P1(x, i, (i + 8) % 16, P.g2); P1(x, i, (24 - i) % 16, P.g2); }
    P1(x, 8, 0, P.g3); P1(x, 0, 8, P.g3); if (v % 2) P1(x, 8, 8, P.g3);
  };
  const _paintTileCas = paintTile;
  paintTile = function (x, ch, P, v, f, palKey) {
    if (ch !== '1' && ch !== '2' && ch !== '3' && ch !== '4') return _paintTileCas(x, ch, P, v, f, palKey);
    _paintTileCas(x, 'o', P, v, f, palKey);
    if (ch === '1') {   // machine à sous
      R1(x, 2, 0, 12, 16, '#2a0e1e'); R1(x, 3, 0, 10, 15, '#a8203a'); R1(x, 3, 0, 10, 2, '#ffd24a'); P1(x, 4, 0, '#fff4c0'); P1(x, 8, 0, '#fff4c0'); P1(x, 11, 0, '#fff4c0');
      R1(x, 4, 3, 8, 5, '#1e1a24'); R1(x, 5, 4, 2, 3, '#f6f0e4'); R1(x, 7, 4, 2, 3, '#f6f0e4'); R1(x, 9, 4, 2, 3, '#f6f0e4');
      const pip = ['#e9c43a', '#58b35a', '#e05a4a', '#4a8fe0'];
      P1(x, 5, 5, pip[v % 4]); P1(x, 7, 5, pip[(v + 1) % 4]); P1(x, 9, 5, pip[(v + 2) % 4]);
      R1(x, 3, 9, 10, 2, '#e0b84a'); P1(x, 5, 9, '#e05050'); P1(x, 7, 9, '#58e08a'); P1(x, 9, 9, '#4a8fe0');
      R1(x, 4, 12, 8, 3, '#6a1424'); R1(x, 5, 13, 6, 1, '#2a0e1e');
      R1(x, 14, 3, 1, 6, '#b0b4bc'); R1(x, 13, 2, 2, 2, '#e05050');
    } else if (ch === '2' || ch === '4') {   // tapis vert, bord en bois
      R1(x, 0, 2, 16, 13, '#5a2e16'); R1(x, 0, 3, 16, 11, '#1f7a46'); R1(x, 0, 3, 16, 1, '#2f9a5a'); R1(x, 0, 14, 16, 1, '#3a1a0c');
      if (ch === '2') {
        R1(x, 3, 6, 4, 5, '#f6f0e4'); R1(x, 9, 6, 4, 5, '#f6f0e4'); P1(x, 4, 7, '#d8452a'); P1(x, 11, 9, '#2a6ad8');
        P1(x, 7, 12, '#ffd24a'); P1(x, 8, 12, '#e05050'); P1(x, 8, 11, '#ffd24a');
      } else {
        for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) R1(x, 1 + i * 4, 5 + j * 3, 3, 2, (i + j + v) % 2 ? '#c82a3a' : '#1e1a24');
        P1(x, 6, 12, '#ffd24a');
      }
    } else {   // roue de roulette
      R1(x, 0, 2, 16, 13, '#5a2e16'); R1(x, 0, 3, 16, 11, '#1f7a46');
      circ(x, 8, 8.5, 6.5, (xx, yy, d) => { const a = Math.atan2(yy - 8, xx - 8); P1(x, xx, yy, d > 5.6 ? '#7a4a1e' : d < 1.6 ? '#e0b84a' : (Math.floor((a + 7) * 3) % 2 ? '#c82a3a' : '#1e1a24')); });
      P1(x, 8, 4, '#ffffff');
    }
  };

  const _genInteriorCas = genInterior;
  genInterior = function (id, def) {
    if (!def || def.kind !== 'casino') return _genInteriorCas(id, def);
    const town = TOWNS[def.parent], reg = town.reg || REGION_OF[def.parent];
    const t = ['wwwwwwwwwwwwwww', 'w9w9wwWwWww9w9w', 'ooo1o1o1o1o18o8', 'cccoooooooooccc', 'ooooooooooooooo',
      'oo222oooo344ooo', 'ooooooooooooooo', 'p1o1oooooo1o1op', 'ooooooooooooooo', 'oooooookooooooo'].map(r => r.split(''));
    const P = i => NPC_PALS[(hashStr(id) + i * 3) % NPC_PALS.length];
    const dealer = { h: '#2a2024', s: '#f0c8a0', c: '#1e1a24', p: '#2a2a30' };
    const npcs = [
      { kind: 'npc', x: 1, y: 2, dir: 'down', pal: PALS.clerk, script: 'casCaisse', speaker: 'Guichet', wander: 0 },
      { kind: 'npc', x: 13, y: 2, dir: 'down', pal: PALS.clerk, script: 'casLots', speaker: 'Comptoir des lots', wander: 0 },
      { kind: 'npc', x: 3, y: 4, dir: 'down', pal: dealer, script: 'casVingt', speaker: 'Croupier', wander: 0 },
      { kind: 'npc', x: 10, y: 4, dir: 'down', pal: dealer, script: 'casRoulette', speaker: 'Croupière', wander: 0 },
      { kind: 'npc', x: 9, y: 8, dir: 'left', pal: P(1), script: 'casHotesse', speaker: 'Hôtesse', wander: 0 },
      { kind: 'npc', x: 5, y: 3, dir: 'up', pal: P(2), text: "Allez, la Graine d'Or... Trois sur la ligne du milieu et je m'achète un Bonbon Stellaire.", wander: 0 },
      { kind: 'npc', x: 1, y: 8, dir: 'up', pal: P(3), text: "Astuce : en misant 5 jetons, tu joues 5 lignes à la fois. Ça ne gagne pas plus souvent en moyenne, mais ça bouge plus !", wander: 0 },
      { kind: 'npc', x: 12, y: 6, dir: 'up', pal: P(4), text: "À la roulette, le zéro est vert : rouge ou noir, tout le monde perd. C'est comme ça que la maison gagne.", wander: 1 },
      { kind: 'npc', x: 6, y: 6, dir: 'down', pal: P(5), text: pick(rng(hashStr(id)), [
        "Mon Éclos me regarde jouer avec un air inquiet. Je crois qu'il compte mes jetons mieux que moi.",
        "Je me fixe une limite en entrant. Quand elle est atteinte, je vais au parc. Le parc est gratuit.",
        `On dit que le casino de ${town.name} a ouvert quand la ville est devenue une cité. Les touristes adorent.`,
        "Au vingt-et-un, on double sur 10 ou 11 quand le croupier montre une petite carte. C'est ce que dit ma tante.",
      ]), wander: 2 },
    ];
    const map = { id, name: def.name || `Casino de ${town.name}`, kind: 'int', reg, pal: 'int:casino', w: 15, h: 10, t, border: 'w', buildings: [], warps: [], npcs, signs: {}, gates: {}, guards: [], enc: {}, music: 'town1', outdoor: false, env: 'indoor', parent: def.parent, sub: 'casino' };
    const [dx, dy] = def.door;
    map.warps.push({ x: 7, y: 9, to: def.parent, tx: dx, ty: dy + 1, dir: 'down', exit: true });
    map.entry = [7, 8];
    map.reserved = [[7, 8]];
    return map;
  };

  // examiner les jeux = jouer
  const _interactCas = interact;
  interact = async function () {
    if (RT.map && RT.map.sub === 'casino') {
      const [fx, fy] = facing(), t = tileAt(fx, fy);
      if (!RT.npcs.some(n => n.x === fx && n.y === fy)) {
        if (t === '1') return playSlots();
        if (t === '2') return playVingt();
        if (t === '3' || t === '4') return playRoulette();
        if (t === '8') return say("Une vitrine : un Bonbon Stellaire et une Écharpe Vive tournent lentement sur un présentoir doré. Ils s'échangent au comptoir des lots.");
        if (t === '9') return say("Une enseigne lumineuse : « Jouez pour le plaisir. Le casino ferme quand vous le décidez. »");
      }
    }
    return _interactCas();
  };

  /* ============================================================
     3. Interface commune
     ============================================================ */
  let cssDone = false;
  function casCSS() {
    if (cssDone) return; cssDone = true;
    const s = document.createElement('style');
    s.textContent = `
#ui .panel.casp { background: radial-gradient(ellipse at 50% 35%, #2a6a44 0%, #12341f 75%, #0b2014 100%); color: #f6ecd2; border: calc(var(--px) * 1.2) solid #c9a24a; box-sizing: border-box; padding: calc(var(--px) * 3) calc(var(--px) * 5); display: flex; flex-direction: column; align-items: center; gap: calc(var(--px) * 1.5); font-size: calc(var(--px) * 7); }
#ui .casp .ch { width: 100%; display: flex; justify-content: space-between; align-items: baseline; color: #ffe08a; }
#ui .casp .ch b { font-size: calc(var(--px) * 8); letter-spacing: .02em; }
#ui .casp .cj { background: rgba(0,0,0,.35); border: 1px solid rgba(255,224,138,.5); border-radius: 99px; padding: 0 calc(var(--px) * 5); }
#ui .casp canvas { width: calc(var(--px) * 228); height: calc(var(--px) * 108); border-radius: calc(var(--px) * 3); image-rendering: auto; }
#ui .casp .cm { min-height: calc(var(--px) * 10); text-align: center; font-weight: 600; }
#ui .casp .ck { font-size: calc(var(--px) * 5.5); opacity: .8; text-align: center; }
#ui .casp .cm.win { color: #ffe08a; }
#ui .casp .cm.lose { color: #f0a8a0; }`;
    document.head.appendChild(s);
  }
  function casPanel(title) {
    casCSS();
    const p = el('panel casp', 0, 0, 240, 160);
    p.innerHTML = `<div class="ch"><b>${esc(title)}</b><span class="cj"></span></div><canvas width="456" height="216"></canvas><div class="cm"></div><div class="ck"></div>`;
    const cv = p.querySelector('canvas'), g = cv.getContext('2d'); g.scale(2, 2);
    const o = {
      p, g,
      jet() { p.querySelector('.cj').textContent = 'Jetons : ' + fmtJ(jetons()); },
      msg(text, cls) { const m = p.querySelector('.cm'); m.textContent = text || ''; m.className = 'cm' + (cls ? ' ' + cls : ''); },
      keys(text) { p.querySelector('.ck').textContent = text; },
    };
    o.jet();
    return o;
  }
  // boucle d'animation + touches, jusqu'à ce que le jeu appelle done()
  function casGame(panel, draw, press) {
    return new Promise(res => {
      let alive = true;
      const loop = now => { if (!alive) return; try { draw(now); } catch (e) { console.warn(e); } requestAnimationFrame(loop); };
      const h = { press(b) { press(b, done); } };
      function done() { if (!alive) return; alive = false; uiPop(h); panel.p.remove(); res(); }
      uiPush(h); requestAnimationFrame(loop);
    });
  }
  async function needJetons(n) {
    if (jetons() >= n) return true;
    await say(`Il te faut au moins ${jetTxt(n)} pour jouer. Le guichet, au fond à gauche, en vend contre des écus.`);
    return false;
  }
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const easeBack = t => { const c = 1.4; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

  /* ============================================================
     4. Machines à sous « Graine d'Or »
     ============================================================ */
  const SL_BASE = ['baie', 'sphere', 'feuillon', 'baie', 'brasille', 'clapotin', 'baie', 'sphere', 'graine', 'feuillon', 'baie', 'brasille', 'sphere', 'clapotin', 'baie', 'feuillon', 'sphere', 'brasille', 'baie', 'clapotin'];
  const SL_STRIPS = [SL_BASE, SL_BASE.slice(7).concat(SL_BASE.slice(0, 7)).reverse(), SL_BASE.slice(13).concat(SL_BASE.slice(0, 13))];
  const SL_PAY3 = { graine: 150, feuillon: 20, brasille: 20, clapotin: 20, sphere: 12, baie: 8 };
  const SL_LINES = [[1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0]];   // rangée par rouleau (0 haut, 1 milieu, 2 bas)
  const SL_BETS = [1, 3, 5];
  const slotWindow = (r, pos) => { const S = SL_STRIPS[r], N = S.length, i = ((pos % N) + N) % N; return [S[(i + 1) % N], S[i], S[(i - 1 + N) % N]]; };
  function linePay(a, b, c) {
    if (a === b && b === c) return SL_PAY3[a];
    if (a === 'baie' && b === 'baie') return 3;
    if (a === 'baie') return 1;
    return 0;
  }
  function slotResult(stops, nLines) {
    const win = stops.map((p, r) => slotWindow(r, p)), lines = [];
    let total = 0;
    for (let l = 0; l < nLines; l++) { const L = SL_LINES[l], pay = linePay(win[0][L[0]], win[1][L[1]], win[2][L[2]]); if (pay) { total += pay; lines.push(l); } }
    const jackpot = lines.some(l => SL_LINES[l].every((row, r) => win[r][row] === 'graine'));
    return { total, lines, jackpot };
  }
  function drawSym(g, s, cx, cy, k) {
    k = k || 1;
    g.save(); g.translate(cx, cy); g.scale(k, k);
    if (s === 'graine') {
      const gr = g.createRadialGradient(-3, -4, 1, 0, 0, 12); gr.addColorStop(0, '#fff4c0'); gr.addColorStop(0.5, '#ffd24a'); gr.addColorStop(1, '#b07a14');
      g.fillStyle = gr; g.beginPath(); g.ellipse(0, 2, 8, 10, 0, 0, 7); g.fill();
      g.strokeStyle = '#7a520a'; g.lineWidth = 1; g.stroke();
      g.strokeStyle = '#3a9a48'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(0, -7); g.quadraticCurveTo(1, -11, 5, -12); g.stroke();
      g.fillStyle = '#58c45a'; g.beginPath(); g.ellipse(5, -12, 3.2, 1.8, -0.5, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.ellipse(-3, -2, 1.6, 3, 0.3, 0, 7); g.fill();
    } else if (s === 'sphere') {
      g.fillStyle = '#e04a4a'; g.beginPath(); g.arc(0, 0, 10, Math.PI, 0); g.fill();
      g.fillStyle = '#f6f0e4'; g.beginPath(); g.arc(0, 0, 10, 0, Math.PI); g.fill();
      g.fillStyle = '#1e1a24'; g.fillRect(-10, -1.2, 20, 2.4); g.beginPath(); g.arc(0, 0, 3.6, 0, 7); g.fill();
      g.fillStyle = '#f6f0e4'; g.beginPath(); g.arc(0, 0, 2, 0, 7); g.fill();
      g.strokeStyle = '#1e1a24'; g.lineWidth = 1; g.beginPath(); g.arc(0, 0, 10, 0, 7); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(-4, -5, 2.4, 1.4, -0.6, 0, 7); g.fill();
    } else if (s === 'baie') {
      g.strokeStyle = '#3a7a2a'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(-4, -1); g.quadraticCurveTo(-1, -9, 2, -10); g.moveTo(5, 1); g.quadraticCurveTo(4, -6, 2, -10); g.stroke();
      g.fillStyle = '#58b35a'; g.beginPath(); g.ellipse(5, -9, 4, 2, 0.3, 0, 7); g.fill();
      for (const [bx, by] of [[-4, 4], [5, 5]]) {
        g.fillStyle = '#8a2ab0'; g.beginPath(); g.arc(bx, by, 5.4, 0, 7); g.fill();
        g.fillStyle = '#b85ad8'; g.beginPath(); g.arc(bx - 1.2, by - 1.4, 2.6, 0, 7); g.fill();
        g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(bx - 2, by - 2.4, 1, 0, 7); g.fill();
      }
    } else if (SP[s]) {
      const im = monSprite(s);
      g.drawImage(im, -14, -16, 28, 28);
    }
    g.restore();
  }
  async function playSlots() {
    if (!(await needJetons(1))) return;
    const pn = casPanel("Machine à sous · Graine d'Or"), g = pn.g;
    let betI = Math.min(G.flags.casBet | 0, 2), state = 'idle', reels = [0, 1, 2].map(r => ({ pos: Math.floor(Math.random() * 20), spin: false, stop: null })), res = null, next = 0, lastStop = 0, flash = 0;
    const idleKeys = () => pn.keys('A : lancer · Haut / Bas : mise · B : quitter');
    pn.msg('Choisis ta mise et lance les rouleaux !'); idleKeys();
    const RX = i => 12 + i * 42, TOP = 10, CELL = 30, MID = 55;
    const draw = now => {
      // caisse de la machine
      const bg = g.createLinearGradient(0, 0, 0, 108); bg.addColorStop(0, '#6a1424'); bg.addColorStop(1, '#3a0a16');
      g.fillStyle = bg; g.fillRect(0, 0, 228, 108);
      // rouleaux
      for (let r = 0; r < 3; r++) {
        const R = reels[r], S = SL_STRIPS[r], N = S.length;
        if (R.spin && !R.stop) R.pos += 0.42;
        if (R.stop) { const k = Math.min(1, (now - R.stop.t0) / R.stop.dur); R.pos = R.stop.from + (R.stop.to - R.stop.from) * easeBack(k); if (k >= 1) { R.pos = R.stop.to; R.stop = null; R.spin = false; R.done = true; sfx('bump'); } }
        const x0 = RX(r);
        g.fillStyle = '#2a0e1e'; g.fillRect(x0 - 2, TOP - 2, 40, 94);
        const rg = g.createLinearGradient(0, TOP, 0, TOP + 90); rg.addColorStop(0, '#c8c0b0'); rg.addColorStop(0.15, '#fbf6ec'); rg.addColorStop(0.85, '#fbf6ec'); rg.addColorStop(1, '#c8c0b0');
        g.fillStyle = rg; g.fillRect(x0, TOP, 36, 90);
        g.save(); g.beginPath(); g.rect(x0, TOP, 36, 90); g.clip();
        const base = Math.floor(R.pos), fr = R.pos - base;
        for (let k = -2; k <= 2; k++) {
          const j = base + k, yc = MID + (fr - k) * CELL;
          drawSym(g, S[((j % N) + N) % N], x0 + 18, yc, 0.95);
        }
        g.restore();
      }
      // lignes jouées
      const nL = SL_BETS[betI];
      for (let l = 0; l < 5; l++) {
        // lignes 1 à 3 numérotées à gauche, diagonales (4 et 5) à droite
        const on = l < nL, ys = SL_LINES[l].map(row => TOP + 15 + row * CELL), lx = l < 3 ? 5 : 137, ly = l < 3 ? ys[0] : ys[2];
        g.fillStyle = on ? '#ffd24a' : 'rgba(255,255,255,.18)'; g.beginPath(); g.arc(lx, ly, 2.8, 0, 7); g.fill();
        g.fillStyle = on ? '#3a0a16' : 'rgba(0,0,0,.4)'; g.font = '700 4.5px ' + SANS; g.textAlign = 'center'; g.fillText(String(l + 1), lx, ly + 1.6);
      }
      if (res && res.lines.length) {
        const blink = Math.floor(now / 220) % 2;
        for (const l of res.lines) {
          const ys = SL_LINES[l].map(row => TOP + 15 + row * CELL);
          g.strokeStyle = blink ? '#ffd24a' : '#ffffff'; g.lineWidth = 2; g.globalAlpha = 0.85;
          g.beginPath(); g.moveTo(RX(0) - 2, ys[0]); for (let r = 0; r < 3; r++) g.lineTo(RX(r) + 18, ys[r]); g.lineTo(RX(2) + 38, ys[2]); g.stroke(); g.globalAlpha = 1;
        }
      }
      // table des gains
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(140, 6, 84, 96);
      g.textAlign = 'left'; g.fillStyle = '#ffe08a'; g.font = '700 6.5px ' + SANS; g.fillText('Gains par ligne', 145, 15);
      const rows = [['graine', '× 3', '150'], ['feuillon', '× 3', '20'], ['sphere', '× 3', '12'], ['baie', '× 3', '8'], ['baie', '× 2', '3'], ['baie', '× 1', '1']];
      rows.forEach(([s, n, p], i) => { const y = 27 + i * 12.5; drawSym(g, s, 151, y - 2, 0.42); g.fillStyle = '#f6ecd2'; g.font = '600 6px ' + SANS; g.fillText(n, 160, y); g.textAlign = 'right'; g.fillStyle = '#ffe08a'; g.fillText(p, 218, y); g.textAlign = 'left'; });
      g.fillStyle = 'rgba(246,236,210,.75)'; g.font = '500 4.8px ' + SANS; g.fillText('Éclos × 3 : les trois identiques', 144, 100);
      // mise
      g.fillStyle = '#ffe08a'; g.font = '700 7px ' + SANS; g.textAlign = 'left'; g.fillText(`Mise : ${SL_BETS[betI]}`, 14, 106);
      g.textAlign = 'right'; g.fillText(`${nL} ligne${nL > 1 ? 's' : ''}`, 134, 106); g.textAlign = 'left';
      if (flash && now < flash) { g.fillStyle = `rgba(255,220,100,${0.35 * (Math.floor(now / 90) % 2)})`; g.fillRect(0, 0, 228, 108); }
      // arrêt automatique si on n'appuie pas
      if (state === 'spin' && next < 3 && now - lastStop > 2400) stopNext(now);
      if (state === 'spin' && reels.every(R => R.done)) finish();
    };
    function stopNext(now) {
      const R = reels[next], N = SL_STRIPS[next].length;
      let d = (((R.target - R.pos) % N) + N) % N; if (d < 3) d += N;
      R.stop = { from: R.pos, to: R.pos + d, t0: now, dur: 520 }; next++; lastStop = now;
    }
    function finish() {
      state = 'idle';
      const stops = reels.map(R => Math.round(R.pos));
      res = slotResult(stops, SL_BETS[betI]);
      if (res.total) {
        addJetons(res.total); G.flags.casGain = (G.flags.casGain | 0) + res.total;
        if (res.jackpot) { flash = performance.now() + 1800; sfx('badge'); pn.msg(`GRAINE D'OR ! Tu gagnes ${jetTxt(res.total)} !`, 'win'); G.flags.casJackpot = (G.flags.casJackpot | 0) + 1; }
        else { sfx('item'); pn.msg(`Gagné : ${jetTxt(res.total)} !`, 'win'); }
      } else pn.msg('Perdu... Les rouleaux sont capricieux.', 'lose');
      pn.jet(); idleKeys();
    }
    await casGame(pn, draw, (b, done) => {
      if (state === 'idle') {
        if (b === 'up' || b === 'right') { betI = (betI + 1) % 3; G.flags.casBet = betI; sfx('move'); }
        else if (b === 'down' || b === 'left') { betI = (betI + 2) % 3; G.flags.casBet = betI; sfx('move'); }
        else if (b === 'b') { sfx('cancel'); done(); }
        else if (b === 'a') {
          const bet = SL_BETS[betI];
          if (jetons() < bet) { sfx('bump'); pn.msg(jetons() ? 'Pas assez de jetons pour cette mise.' : 'Plus de jetons ! Le guichet en vend.', 'lose'); return; }
          addJetons(-bet); G.flags.casGain = (G.flags.casGain | 0) - bet; pn.jet(); sfx('select');
          res = null; next = 0; lastStop = performance.now(); state = 'spin';
          reels.forEach(R => { R.spin = true; R.done = false; R.stop = null; R.target = Math.floor(Math.random() * 20); });
          pn.msg('Les rouleaux tournent...'); pn.keys('A : arrêter un rouleau');
        }
      } else if (state === 'spin' && b === 'a' && next < 3 && reels.slice(0, next).every(R => !R.stop || performance.now() - R.stop.t0 > 120)) stopNext(performance.now());
    });
  }

  /* ============================================================
     5. Vingt-et-un
     ============================================================ */
  // quatre couleurs aux éléments d'Éclosia : Feu, Eau, Flore, Foudre
  const SUITS = [{ n: 'Feu', c: '#d8452a' }, { n: 'Eau', c: '#2a6ad8' }, { n: 'Flore', c: '#2f9a4a' }, { n: 'Foudre', c: '#d89a14' }];
  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'V', 'D', 'R'];
  const cardVal = c => c.r === 0 ? 11 : c.r >= 9 ? 10 : c.r + 1;
  function handVal(h) {
    let v = 0, aces = 0;
    for (const c of h) { v += cardVal(c); if (c.r === 0) aces++; }
    while (v > 21 && aces) { v -= 10; aces--; }
    return { v, soft: aces > 0 };
  }
  const isBJ = h => h.length === 2 && handVal(h).v === 21;
  let shoe = [];
  function draw1() {
    if (shoe.length < 20) { shoe = []; for (let d = 0; d < 4; d++) for (let s = 0; s < 4; s++) for (let r = 0; r < 13; r++) shoe.push({ s, r }); for (let i = shoe.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [shoe[i], shoe[j]] = [shoe[j], shoe[i]]; } }
    return Object.assign({ t0: performance.now() }, shoe.pop());
  }
  function suitIcon(g, s, cx, cy, k) {
    g.save(); g.translate(cx, cy); g.scale(k, k); g.fillStyle = SUITS[s].c; g.beginPath();
    if (s === 0) { g.moveTo(0, -6); g.bezierCurveTo(2, -3, 5, -1, 4, 2.5); g.bezierCurveTo(3.4, 5.4, -3.4, 5.4, -4, 2.5); g.bezierCurveTo(-4.6, 0, -2.4, -1, -1.6, -3); g.bezierCurveTo(-0.6, -1.6, 0.4, -3, 0, -6); g.fill(); g.fillStyle = '#ffd24a'; g.beginPath(); g.ellipse(0, 2.6, 1.6, 2.2, 0, 0, 7); }
    else if (s === 1) { g.moveTo(0, -6); g.bezierCurveTo(2.5, -2.5, 4.4, 0, 4.4, 2); g.arc(0, 2, 4.4, 0, Math.PI); g.bezierCurveTo(-4.4, 0, -2.5, -2.5, 0, -6); }
    else if (s === 2) { g.ellipse(0, 0, 3.4, 5.8, 0.7, 0, 7); g.fill(); g.strokeStyle = '#d8f0c8'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(-3, 3.4); g.lineTo(3, -3.4); g.stroke(); g.beginPath(); }
    else { g.moveTo(1.6, -6); g.lineTo(-3.4, 0.8); g.lineTo(-0.4, 0.8); g.lineTo(-1.6, 6); g.lineTo(3.4, -0.8); g.lineTo(0.4, -0.8); g.closePath(); }
    g.fill(); g.restore();
  }
  function drawCard(g, c, x, y, hidden, now) {
    const k = Math.min(1, (now - (c.t0 || 0)) / 220), ox = (1 - easeOut(k)) * 60, oy = -(1 - easeOut(k)) * 30;
    x += ox; y += oy;
    g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.roundRect(x + 1, y + 1.5, 22, 31, 2.5); g.fill();
    if (hidden) {
      g.fillStyle = '#7a1e2e'; g.beginPath(); g.roundRect(x, y, 22, 31, 2.5); g.fill();
      g.strokeStyle = '#e0b84a'; g.lineWidth = 0.8; g.beginPath(); g.roundRect(x + 2, y + 2, 18, 27, 1.5); g.stroke();
      for (let i = 0; i < 5; i++) for (let j = 0; j < 7; j++) if ((i + j) % 2) { g.fillStyle = 'rgba(224,184,74,.45)'; g.fillRect(x + 3.5 + i * 3.2, y + 3.5 + j * 3.6, 1.4, 1.4); }
      return;
    }
    g.fillStyle = '#fbf6ec'; g.beginPath(); g.roundRect(x, y, 22, 31, 2.5); g.fill();
    g.strokeStyle = '#c8bca3'; g.lineWidth = 0.6; g.stroke();
    g.fillStyle = SUITS[c.s].c; g.font = '700 7px ' + SANS; g.textAlign = 'left'; g.fillText(RANKS[c.r], x + 2, y + 7.5);
    g.textAlign = 'right'; g.fillText(RANKS[c.r], x + 20, y + 29); g.textAlign = 'left';
    suitIcon(g, c.s, x + 11, y + 16, 1.15);
  }
  const VB = [5, 10, 25, 50, 100, 250];
  async function playVingt() {
    if (!(await needJetons(VB[0]))) return;
    const pn = casPanel('Vingt-et-un'), g = pn.g;
    let state = 'bet', betI = Math.min(G.flags.casVB | 0, VB.length - 1), bet = 0, ph = [], dh = [], hideHole = true, act = 0, acts = [], busy = false;
    const fitBet = () => { while (betI > 0 && VB[betI] > jetons()) betI--; };
    fitBet();
    const betKeys = () => { pn.keys('Haut / Bas : mise · A : distribuer · B : quitter'); };
    pn.msg('Le croupier tire jusqu\'à 17. Le vingt-et-un d\'entrée paie 3 contre 2.'); betKeys();
    const draw = now => {
      g.fillStyle = '#1f6a3e'; g.fillRect(0, 0, 228, 108);
      const fg = g.createRadialGradient(114, 10, 10, 114, 30, 140); fg.addColorStop(0, 'rgba(255,255,255,.12)'); fg.addColorStop(1, 'rgba(0,0,0,.25)'); g.fillStyle = fg; g.fillRect(0, 0, 228, 108);
      g.strokeStyle = 'rgba(255,224,138,.55)'; g.lineWidth = 0.8; g.beginPath(); g.arc(114, -60, 128, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke();
      g.fillStyle = 'rgba(255,224,138,.7)'; g.font = '600 5.5px ' + SANS; g.textAlign = 'center'; g.fillText('LE CROUPIER TIRE À 16 ET RESTE À 17', 114, 62);
      // mains
      const lay = (h, y, hide) => h.forEach((c, i) => drawCard(g, c, 114 - (h.length * 14 + 8) / 2 + i * 14, y, hide && i === 1, now));
      lay(dh, 6, hideHole); lay(ph, 68, false);
      g.textAlign = 'left'; g.font = '700 7px ' + SANS;
      if (dh.length) { const v = hideHole ? cardVal(dh[0]) : handVal(dh).v; g.fillStyle = '#ffe08a'; g.fillText(`Croupier : ${v}${hideHole ? ' + ?' : ''}`, 6, 12); }
      if (ph.length) { const hv = handVal(ph); g.fillStyle = '#ffe08a'; g.fillText(`Toi : ${hv.v}${hv.soft && hv.v < 21 ? ' (souple)' : ''}`, 6, 104); }
      // jetons misés
      if (bet) { for (let i = 0; i < Math.min(6, Math.ceil(bet / 25) + 1); i++) { g.fillStyle = i % 2 ? '#c82a3a' : '#ffd24a'; g.beginPath(); g.ellipse(212, 90 - i * 2.2, 8, 3.2, 0, 0, 7); g.fill(); g.strokeStyle = '#2a0e1e'; g.lineWidth = 0.5; g.stroke(); } g.fillStyle = '#ffe08a'; g.textAlign = 'center'; g.fillText(String(bet), 212, 104); }
      if (state === 'bet') { g.fillStyle = '#ffe08a'; g.font = '700 9px ' + SANS; g.textAlign = 'center'; g.fillText(`Mise : ${VB[betI]} jetons`, 114, 48); }
      if (state === 'play') {
        acts.forEach((a, i) => {
          const bx = 150 + 0, by = 66 + i * 12, sel = i === act;
          g.fillStyle = sel ? '#ffd24a' : 'rgba(0,0,0,.4)'; g.beginPath(); g.roundRect(bx, by, 44, 10, 3); g.fill();
          g.fillStyle = sel ? '#3a0a16' : '#f6ecd2'; g.font = '700 6px ' + SANS; g.textAlign = 'center'; g.fillText(a.l, bx + 22, by + 7);
        });
      }
      g.textAlign = 'left';
    };
    const pause = ms => new Promise(r => setTimeout(r, ms));
    function setActs() { acts = [{ k: 'hit', l: 'Tirer' }, { k: 'stand', l: 'Rester' }]; if (ph.length === 2 && jetons() >= bet) acts.push({ k: 'double', l: 'Doubler' }); act = Math.min(act, acts.length - 1); }
    async function settle(outcome) {
      hideHole = false;
      let pay = 0, text, cls = 'win';
      if (outcome === 'bj') { pay = bet + Math.floor(bet * 1.5); text = `Vingt-et-un ! Tu gagnes ${jetTxt(pay - bet)}.`; sfx('badge'); }
      else if (outcome === 'win') { pay = bet * 2; text = `Gagné ! +${jetTxt(bet)}.`; sfx('item'); }
      else if (outcome === 'push') { pay = bet; text = 'Égalité : ta mise t\'est rendue.'; cls = ''; sfx('select'); }
      else { text = outcome === 'bust' ? `Tu dépasses 21 : perdu (${jetTxt(bet)}).` : `Le croupier gagne (${jetTxt(bet)}).`; cls = 'lose'; sfx('cancel'); }
      addJetons(pay); G.flags.casGain = (G.flags.casGain | 0) + pay; pn.jet(); pn.msg(text, cls);
      state = 'bet'; bet = 0; fitBet();
      if (jetons() < VB[0]) { pn.msg(text + ' Plus assez de jetons pour rejouer.', cls); pn.keys('B : quitter'); } else betKeys();
    }
    async function dealerTurn() {
      busy = true; hideHole = false; await pause(500);
      while (handVal(dh).v < 17) { dh.push(draw1()); sfx('move'); await pause(520); }
      const p = handVal(ph).v, d = handVal(dh).v;
      busy = false;
      settle(d > 21 || p > d ? 'win' : p === d ? 'push' : 'lose');
    }
    async function deal() {
      busy = true; state = 'deal'; ph = []; dh = []; hideHole = true; pn.msg(''); pn.keys('');
      for (const h of [ph, dh, ph, dh]) { h.push(draw1()); sfx('move'); await pause(260); }
      busy = false;
      const pbj = isBJ(ph), dbj = isBJ(dh);
      if (pbj || dbj) return settle(pbj && dbj ? 'push' : pbj ? 'bj' : 'lose');
      state = 'play'; act = 0; setActs(); pn.keys('Haut / Bas : choisir · A : valider');
    }
    await casGame(pn, draw, async (b, done) => {
      if (busy) return;
      if (state === 'bet') {
        if (b === 'b') { sfx('cancel'); return done(); }
        if (jetons() < VB[0]) return;
        if (b === 'up' || b === 'right') { if (betI < VB.length - 1 && VB[betI + 1] <= jetons()) { betI++; sfx('move'); } else sfx('bump'); G.flags.casVB = betI; }
        else if (b === 'down' || b === 'left') { if (betI > 0) { betI--; sfx('move'); } G.flags.casVB = betI; }
        else if (b === 'a') { bet = VB[betI]; addJetons(-bet); G.flags.casGain = (G.flags.casGain | 0) - bet; pn.jet(); sfx('select'); deal(); }
      } else if (state === 'play') {
        if (b === 'up' || b === 'left') { act = (act - 1 + acts.length) % acts.length; sfx('move'); }
        else if (b === 'down' || b === 'right') { act = (act + 1) % acts.length; sfx('move'); }
        else if (b === 'a') {
          const k = acts[act].k; sfx('select');
          if (k === 'hit') { ph.push(draw1()); setActs(); const v = handVal(ph).v; if (v > 21) { busy = true; await pause(450); busy = false; settle('bust'); } else if (v === 21) { state = 'deal'; dealerTurn(); } }
          else if (k === 'stand') { state = 'deal'; dealerTurn(); }
          else if (k === 'double') { addJetons(-bet); G.flags.casGain = (G.flags.casGain | 0) - bet; bet *= 2; pn.jet(); ph.push(draw1()); state = 'deal'; busy = true; await pause(450); busy = false; if (handVal(ph).v > 21) settle('bust'); else dealerTurn(); }
        }
      }
    });
  }

  /* ============================================================
     6. Roulette
     ============================================================ */
  const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
  const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
  const colorOf = n => n === 0 ? 'vert' : REDS.has(n) ? 'rouge' : 'noir';
  const RBETS = [
    { l: 'Rouge', p: 2, ok: n => colorOf(n) === 'rouge' }, { l: 'Noir', p: 2, ok: n => colorOf(n) === 'noir' },
    { l: 'Pair', p: 2, ok: n => n > 0 && n % 2 === 0 }, { l: 'Impair', p: 2, ok: n => n % 2 === 1 },
    { l: 'Manque (1-18)', p: 2, ok: n => n >= 1 && n <= 18 }, { l: 'Passe (19-36)', p: 2, ok: n => n >= 19 },
    { l: '1re douzaine', p: 3, ok: n => n >= 1 && n <= 12 }, { l: '2e douzaine', p: 3, ok: n => n >= 13 && n <= 24 }, { l: '3e douzaine', p: 3, ok: n => n >= 25 },
    { l: 'Numéro plein', p: 36, num: true },
  ];
  const rbetWins = (bt, num, n) => bt.num ? n === num : bt.ok(n);
  async function playRoulette() {
    if (!(await needJetons(VB[0]))) return;
    const pn = casPanel('Roulette'), g = pn.g;
    let state = 'type', ti = G.flags.casRT | 0, num = G.flags.casRN | 0, betI = Math.min(G.flags.casRB | 0, VB.length - 1), spin = null, last = [], wheelA = 0;
    const fitBet = () => { while (betI > 0 && VB[betI] > jetons()) betI--; };
    fitBet();
    const keysFor = () => pn.keys(state === 'type' ? 'Haut / Bas : pari · A : choisir · B : quitter' : state === 'num' ? 'Haut / Bas : numéro (Gauche / Droite : ±10) · A : valider · B : retour' : state === 'amt' ? 'Haut / Bas : mise · A : lancer la bille · B : retour' : '');
    pn.msg('Faites vos jeux !'); keysFor();
    const CX = 54, CY = 54, R = 48, seg = 2 * Math.PI / 37;
    const draw = now => {
      g.fillStyle = '#1f6a3e'; g.fillRect(0, 0, 228, 108);
      let ball = null;
      if (spin) {
        const k = Math.min(1, (now - spin.t0) / spin.dur), e = easeOut(k);
        wheelA = spin.a0 + (spin.a1 - spin.a0) * e;
        const bA = -Math.PI / 2 - (1 - e) * spin.ballTurns * 2 * Math.PI, bR = R * (0.86 - 0.16 * Math.min(1, e * 1.3));
        ball = [CX + Math.cos(bA) * bR, CY + Math.sin(bA) * bR];
        if (k >= 1) { const s = spin; spin = null; land(s); }
      } else if (last.length) { const a = -Math.PI / 2; ball = [CX + Math.cos(a) * R * 0.7, CY + Math.sin(a) * R * 0.7]; }
      // roue
      g.fillStyle = '#5a2e16'; g.beginPath(); g.arc(CX, CY, R + 4, 0, 7); g.fill();
      g.fillStyle = '#e0b84a'; g.beginPath(); g.arc(CX, CY, R + 1.2, 0, 7); g.fill();
      for (let i = 0; i < 37; i++) {
        const a0 = wheelA + i * seg - Math.PI / 2 - seg / 2, n = WHEEL[i];
        g.fillStyle = n === 0 ? '#2f9a4a' : REDS.has(n) ? '#c82a3a' : '#1e1a24';
        g.beginPath(); g.moveTo(CX, CY); g.arc(CX, CY, R, a0, a0 + seg); g.closePath(); g.fill();
        const am = a0 + seg / 2;
        g.save(); g.translate(CX + Math.cos(am) * R * 0.86, CY + Math.sin(am) * R * 0.86); g.rotate(am + Math.PI / 2);
        g.fillStyle = '#f6ecd2'; g.font = '600 4px ' + SANS; g.textAlign = 'center'; g.fillText(String(n), 0, 1.4); g.restore();
      }
      g.fillStyle = '#7a4a1e'; g.beginPath(); g.arc(CX, CY, R * 0.62, 0, 7); g.fill();
      g.fillStyle = '#5a3414'; g.beginPath(); g.arc(CX, CY, R * 0.5, 0, 7); g.fill();
      g.save(); g.translate(CX, CY); g.rotate(wheelA); g.fillStyle = '#e0b84a'; for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); g.fillRect(-1, -R * 0.5, 2, R * 0.48); } g.beginPath(); g.arc(0, 0, 5, 0, 7); g.fill(); g.restore();
      // repère
      g.fillStyle = '#ffd24a'; g.beginPath(); g.moveTo(CX - 3.5, CY - R - 6); g.lineTo(CX + 3.5, CY - R - 6); g.lineTo(CX, CY - R + 1); g.closePath(); g.fill();
      if (ball) { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(ball[0], ball[1], 2.4, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.arc(ball[0] + 0.6, ball[1] + 0.8, 1, 0, 7); g.fill(); }
      // résultat au centre
      if (!spin && last.length) { const n = last[0]; g.fillStyle = n === 0 ? '#2f9a4a' : REDS.has(n) ? '#c82a3a' : '#1e1a24'; g.beginPath(); g.arc(CX, CY, 11, 0, 7); g.fill(); g.strokeStyle = '#e0b84a'; g.lineWidth = 1; g.stroke(); g.fillStyle = '#ffffff'; g.font = '700 10px ' + SANS; g.textAlign = 'center'; g.fillText(String(n), CX, CY + 3.6); }
      // panneau des paris
      const px = 112;
      g.fillStyle = 'rgba(0,0,0,.32)'; g.fillRect(px, 4, 112, 100);
      g.textAlign = 'left';
      const vis = 6, top = Math.max(0, Math.min(RBETS.length - vis, ti - 3));
      for (let i = top; i < top + vis; i++) {
        const bt = RBETS[i], y = 8 + (i - top) * 11.5, sel = i === ti;
        if (sel) { g.fillStyle = state === 'type' ? '#ffd24a' : 'rgba(255,210,74,.35)'; g.beginPath(); g.roundRect(px + 3, y, 106, 10, 2.5); g.fill(); }
        g.fillStyle = sel && state === 'type' ? '#3a0a16' : '#f6ecd2'; g.font = '700 6px ' + SANS;
        g.fillText(bt.num ? `Numéro plein : ${num}` : bt.l, px + 7, y + 7);
        g.textAlign = 'right'; g.fillText(`× ${bt.p}`, px + 105, y + 7); g.textAlign = 'left';
      }
      g.fillStyle = '#ffe08a'; g.font = '700 7px ' + SANS;
      g.fillText(state === 'amt' || state === 'spin' ? `Mise : ${VB[betI]} jetons` : state === 'num' ? `Choisis un numéro : ${num}` : 'Choisis un pari', px + 5, 92);
      g.font = '600 5px ' + SANS; g.fillStyle = 'rgba(246,236,210,.8)';
      g.fillText('Derniers : ' + last.slice(0, 7).join(' · '), px + 5, 101);
    };
    function land(s) {
      const n = s.n; last.unshift(n); if (last.length > 12) last.pop();
      const bt = RBETS[ti], won = rbetWins(bt, num, n);
      const nm = `${n} ${colorOf(n)}`;
      if (won) { const pay = s.bet * bt.p; addJetons(pay); G.flags.casGain = (G.flags.casGain | 0) + pay; sfx(bt.num ? 'badge' : 'item'); pn.msg(`${nm} : gagné ! +${jetTxt(pay - s.bet)}`, 'win'); }
      else { sfx('cancel'); pn.msg(`${nm} : perdu (${jetTxt(s.bet)}).`, 'lose'); }
      pn.jet(); fitBet();
      state = jetons() >= VB[0] ? 'amt' : 'type';
      if (jetons() < VB[0]) pn.keys('Plus assez de jetons · B : quitter'); else keysFor();
    }
    await casGame(pn, draw, (b, done) => {
      if (state === 'spin') return;
      if (state === 'type') {
        if (b === 'up') { ti = (ti - 1 + RBETS.length) % RBETS.length; sfx('move'); }
        else if (b === 'down') { ti = (ti + 1) % RBETS.length; sfx('move'); }
        else if (b === 'b') { sfx('cancel'); return done(); }
        else if (b === 'a') { if (jetons() < VB[0]) { sfx('bump'); return; } sfx('select'); G.flags.casRT = ti; state = RBETS[ti].num ? 'num' : 'amt'; keysFor(); }
      } else if (state === 'num') {
        if (b === 'up') num = (num + 1) % 37; else if (b === 'down') num = (num + 36) % 37;
        else if (b === 'right') num = Math.min(36, num + 10); else if (b === 'left') num = Math.max(0, num - 10);
        else if (b === 'b') { sfx('cancel'); state = 'type'; keysFor(); return; }
        else if (b === 'a') { sfx('select'); G.flags.casRN = num; state = 'amt'; keysFor(); return; }
        sfx('move');
      } else if (state === 'amt') {
        if (b === 'up' || b === 'right') { if (betI < VB.length - 1 && VB[betI + 1] <= jetons()) { betI++; sfx('move'); } else sfx('bump'); }
        else if (b === 'down' || b === 'left') { if (betI > 0) { betI--; sfx('move'); } }
        else if (b === 'b') { sfx('cancel'); state = 'type'; keysFor(); }
        else if (b === 'a') {
          const bet = VB[betI]; if (jetons() < bet) { sfx('bump'); return; }
          G.flags.casRB = betI; addJetons(-bet); G.flags.casGain = (G.flags.casGain | 0) - bet; pn.jet(); sfx('select');
          const idx = Math.floor(Math.random() * 37), turns = 3 + Math.floor(Math.random() * 2);
          // la case gagnante finit sous le repère (en haut)
          const base = wheelA - (wheelA % (2 * Math.PI)), a1 = base + turns * 2 * Math.PI + (2 * Math.PI - idx * seg);
          spin = { t0: performance.now(), dur: 3600, a0: wheelA, a1, n: WHEEL[idx], bet, ballTurns: 4 };
          state = 'spin'; pn.msg('Rien ne va plus !'); pn.keys('');
        }
      }
    });
  }

  /* ============================================================
     7. Guichet, lots, hôtesse, croupiers
     ============================================================ */
  async function jetBox() { return el('menu money', 4, 4, 80, 18, `<div class="mi"><span>Jetons</span><b>${fmtJ(jetons())}</b></div>`); }
  SCRIPTS.casCaisse = async function () {
    if (!G.flags.casWelcome) {
      G.flags.casWelcome = 1; addJetons(20); sfx('item');
      await say("Bienvenue au casino ! Première visite ? La maison t'offre 20 jetons pour découvrir les jeux.", { speaker: 'Guichet' });
    }
    while (true) {
      const mb = await jetBox(), mm = el('menu money', 108, 4, 128, 18, `<div class="mi"><span>Argent</span><b>${fmtMoney(G.money)}</b></div>`);
      const packs = [[50, 1000], [250, 5000], [500, 10000]];
      const r = await ask('Combien de jetons veux-tu ? 20 écus le jeton.', packs.map(([j, e]) => `${j} jetons · ${fmtJ(e)} écus`).concat(['Rien']), { speaker: 'Guichet', w: 120 });
      mb.remove(); mm.remove();
      if (r < 0 || r >= packs.length) return say("À bientôt ! Et souviens-toi : on joue pour le plaisir.", { speaker: 'Guichet' });
      const [j, e] = packs[r];
      if (G.money < e) { sfx('bump'); await say("Tu n'as pas assez d'écus pour ça.", { speaker: 'Guichet' }); continue; }
      if (jetons() + j > JET_MAX) { sfx('bump'); await say("Ta boîte à jetons est pleine !", { speaker: 'Guichet' }); return; }
      G.money -= e; addJetons(j); sfx('item');
      await say(`Voici ${jetTxt(j)}. Bonne chance !`, { speaker: 'Guichet' });
    }
  };
  const LOTS = [
    { k: 'bonbon', p: 100 }, { k: 'ether', p: 80 }, { k: 'clochedouce', p: 150 }, { k: 'echarpevive', p: 250 },
    { k: 'amulettevitale', p: 350 }, { k: 'talismansavant', p: 400 }, { k: 'pierre_dragon', p: 500 }, { k: 'bonbonmax', p: 900 },
    { sp: 'lucibulle', lvl: 20, p: 1500 }, { sp: 'felinuit', lvl: 20, p: 2500 }, { sp: 'flocinel', lvl: 20, p: 3500 }, { sp: 'dracolin', lvl: 22, p: 5000 },
    { shiny: ['lucibulle', 'felinuit', 'flocinel', 'dracolin'], lvl: 25, p: 20000 },
  ];
  const lotOkK = L => L.k ? !!ITEMS[L.k] : L.sp ? !!SP[L.sp] : L.shiny.every(s => SP[s]);
  const lotName = L => L.k ? ITEMS[L.k].n : L.sp ? `${SP[L.sp].n} (niv. ${L.lvl})` : 'Éclos chromatique';
  SCRIPTS.casLots = async function () {
    const list = LOTS.filter(lotOkK);
    await say("Le comptoir des lots ! Tes jetons contre des objets rares ou des Éclos qu'on ne trouve pas facilement.", { speaker: 'Comptoir des lots' });
    let sel = 0;
    while (true) {
      const mb = await jetBox();
      const r = await menu(list.map(L => ({ label: lotName(L), right: fmtJ(L.p) })).concat([{ label: 'Partir' }]), { w: 148, x: 88, y: 4, rows: 9, sel, title: 'Lots' });
      mb.remove();
      if (r < 0 || r >= list.length) return say("Reviens quand tu veux !", { speaker: 'Comptoir des lots' });
      sel = r; const L = list[r];
      if (jetons() < L.p) { sfx('bump'); await say(`Il te faut ${jetTxt(L.p)} pour ce lot.`, { speaker: 'Comptoir des lots' }); continue; }
      const what = L.k ? ITEMS[L.k].d : L.sp ? `Un ${SP[L.sp].n} de niveau ${L.lvl}, élevé par la pension du casino.` : 'Un Éclos aux couleurs rares, choisi au hasard parmi les lots. On n\'en voit presque jamais !';
      const c = await ask(`${lotName(L)} : ${what} L'échanger contre ${jetTxt(L.p)} ?`, ['Oui', 'Non'], { speaker: 'Comptoir des lots' });
      if (c !== 0) continue;
      addJetons(-L.p); sfx('item');
      if (L.k) { addItem(L.k, 1); await say(`Tu reçois : ${ITEMS[L.k].n} !`); }
      else {
        const sp = L.sp || L.shiny[Math.floor(Math.random() * L.shiny.length)];
        const m = makeMon(sp, L.lvl, { goodIv: true, shiny: !!L.shiny });
        const boxed = giveMon(m);
        await say(`Tu reçois ${SP[sp].n}${L.shiny ? ' chromatique' : ''} !${boxed ? ' Ton équipe est complète : il part dans ta boîte.' : ''}`);
      }
    }
  };
  SCRIPTS.casHotesse = async function () {
    const d = today();
    if (G.flags.casDaily === d) {
      const net = G.flags.casGain | 0;
      return say(`Tu as déjà reçu tes jetons du jour. Depuis ta première visite, ton bilan au casino est de ${net >= 0 ? '+' : ''}${fmtJ(net)} jetons. Reviens demain !`, { speaker: 'Hôtesse' });
    }
    G.flags.casDaily = d; addJetons(30); sfx('item');
    return say("Bonjour et bienvenue ! Voici 30 jetons offerts par la maison, comme chaque jour. Machines à sous au fond, vingt-et-un et roulette au centre.", { speaker: 'Hôtesse' });
  };
  SCRIPTS.casVingt = async function () {
    const r = await ask('Une partie de vingt-et-un ? Approche-toi le plus possible de 21 sans dépasser. Le croupier tire jusqu\'à 17.', ['Jouer', 'Non merci'], { speaker: 'Croupier' });
    if (r === 0) return playVingt();
  };
  SCRIPTS.casRoulette = async function () {
    const r = await ask('Faites vos jeux ! Couleur, parité, douzaine ou numéro plein, à toi de voir.', ['Jouer', 'Non merci'], { speaker: 'Croupière' });
    if (r === 0) return playRoulette();
  };

  // pour les tests
  window.CASINO = { placeCasino, slotResult, linePay, SL_STRIPS, SL_LINES, handVal, RBETS, rbetWins, WHEEL, jetons, addJetons, LOTS, playSlots, playVingt, playRoulette };
})();
