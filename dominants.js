'use strict';
/* ============================================================
   ÉCLOS — Éclos Dominants
   Des créatures géantes montent la garde dans des antres de lumière
   rouge, près de chaque chemin balisé du monde ouvert.
   - aura dominante : toutes ses statistiques augmentent dès le début
   - deux fois plus de PV, plus grande, plus maligne
   - à mi-vie, elle dresse un bouclier : chaque coup en retire une couche
     (deux si c'est super efficace) ; brisé, il fait chuter ses défenses
   - une fois blessée, elle peut attaquer deux fois dans le même tour
     et effacer d'une onde les bonus de ton équipe
   - 12 tours pour la vaincre, sinon elle disparaît
   - on ne peut pas la capturer tant qu'elle tient debout : une fois
     K.O., une seule Sphère, une seule chance
   - les antres se rallument chaque jour avec une autre créature
   ============================================================ */
(function () {
  const HPX = 2, TURNS = 12;
  const today = () => (typeof todayKey === 'function' ? todayKey() : new Date().toISOString().slice(0, 10));
  const beaten = key => G.flags['dom:' + key] === today();

  /* ---------- Placement : un antre près de chaque chemin ---------- */
  const WALK = new Set(['.', '"', 'f', 's']), TRAV = new Set(['.', '"', 'f', 's', ',', '=']);
  function placeDens(m) {
    if (!m.arches || !m.encAt) return;
    const t = m.t, W = m.w, H = m.h;
    const busy = new Set(m.npcs.filter(n => n.x != null).map(n => n.x + ',' + n.y));
    for (const w of m.warps) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) busy.add((w.x + dx) + ',' + (w.y + dy));
    Object.keys(m.arches).forEach((rid, k) => {
      const def = ROUTES[rid]; if (!def || !def.enc) return;
      const [ax, ay] = m.arches[rid];
      // cases praticables proches de l'arche, joignables à pied
      const seen = new Set([ax + ',' + ay]), q = [[ax, ay, 0]], cand = [];
      while (q.length) {
        const [x, y, d] = q.shift();
        if (d >= 5 && d <= 24 && WALK.has(t[y][x])) cand.push([x, y, d]);
        if (d >= 24) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy, kk = nx + ',' + ny;
          if (nx < 3 || ny < 3 || nx >= W - 3 || ny >= H - 3 || seen.has(kk) || !TRAV.has(t[ny][nx])) continue;
          seen.add(kk); q.push([nx, ny, d + 1]);
        }
      }
      // pas dans un couloir : les huit voisins praticables, et rien autour
      const free = (x, y) => WALK.has(t[y][x]) && !busy.has(x + ',' + y);
      const open8 = ([x, y]) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!free(x + dx, y + dy)) return false; return true; };
      // l'antre ne doit jamais couper un passage : il faut pouvoir en faire le tour
      const open4 = ([x, y]) => free(x, y) && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => free(x + dx, y + dy)) && [[1, 1], [-1, 1], [1, -1], [-1, -1]].filter(([dx, dy]) => free(x + dx, y + dy)).length >= 3;
      let good = cand.filter(open8); if (!good.length) good = cand.filter(open4); if (!good.length) return;
      const R = rng(hashStr(m.id + ':antre:' + rid));
      const [x, y] = good[Math.floor(R() * good.length)];
      for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) busy.add((x + dx) + ',' + (y + dy));   // un antre par coin
      const key = m.id + ':' + rid;
      m.npcs.push({ kind: 'dominant', x, y, dir: 'down', wander: 0, domKey: key, domRoute: rid, cond: () => !beaten(key), draw: (g, sx, sy) => drawDen(g, sx, sy, key) });
      m.dens = (m.dens || []).concat([{ key, x, y, rid }]);
    });
  }
  const _genWorldDom = genWorld;
  genWorld = function (id) {
    const m = _genWorldDom(id);
    try { placeDens(m); } catch (e) { console.error(e); }
    return m;
  };

  /* ---------- Qui garde l'antre aujourd'hui ---------- */
  function teamLevel() { const l = G.party.map(m => m.lvl).sort((a, b) => b - a).slice(0, 3); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : 5; }
  const INFO = {};
  function denInfo(key) {
    const day = today(), ck = key + '|' + day;
    if (INFO[ck]) return INFO[ck];
    const [mid, rid] = key.split(':'), def = ROUTES[rid] || {};
    const m = MAPS[mid], den = m && m.dens ? m.dens.find(d => d.key === key) : null;
    const enc = (m && den && m.encAt ? m.encAt(den.x, den.y) : def.enc) || def.enc || {};
    const table = enc.grass || enc.cave || enc.surf || Object.values(enc)[0] || [['rongeot', 3, 5, 1]];
    const R = rng(hashStr(ck));
    let tot = 0; for (const e of table) tot += e[3] || 1;
    let r = R() * tot, e0 = table[0]; for (const e of table) { r -= e[3] || 1; if (r <= 0) { e0 = e; break; } }
    const top = Math.max(...table.map(e => e[2] || e[1]));
    const lvl = Math.max(5, Math.min(100, Math.round(Math.max(top + 6, teamLevel() + 2))));
    const info = { sp: evolveForLevel(e0[0], lvl), lvl, shiny: R() < 1 / 48 };
    INFO[ck] = info;
    return info;
  }

  /* ---------- Dessin de l'antre ---------- */
  function drawDen(x, sx, sy, key) {
    const f = RT.frame, info = denInfo(key), cx = sx + 8, cy = sy + 12;
    // anneau de pierres
    x.fillStyle = 'rgba(0,0,0,.28)'; x.beginPath(); x.ellipse(cx, cy + 1, 13, 5, 0, 0, 7); x.fill();
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; x.fillStyle = i % 2 ? '#6e6a74' : '#8a8690'; x.fillRect(Math.round(cx + Math.cos(a) * 11) - 2, Math.round(cy + Math.sin(a) * 4) - 1, 4, 3); }
    // colonne de lumière rouge
    const p = 0.5 + 0.5 * Math.sin(f / 9);
    const g = x.createLinearGradient(0, sy - 28, 0, cy);
    g.addColorStop(0, 'rgba(255,40,80,0)'); g.addColorStop(1, `rgba(255,40,80,${0.55 + 0.3 * p})`);
    x.fillStyle = g; x.fillRect(cx - 7, sy - 28, 14, cy - sy + 28);
    // la créature, immense, entourée de son aura
    const bob = Math.sin(f / 18) * 1.5;
    const ag = x.createRadialGradient(cx, sy - 2, 4, cx, sy - 2, 20);
    ag.addColorStop(0, `rgba(255,90,110,${0.25 + 0.15 * p})`); ag.addColorStop(1, 'rgba(255,90,110,0)');
    x.fillStyle = ag; x.fillRect(cx - 20, sy - 22, 40, 40);
    try { x.globalAlpha = 0.95; x.drawImage(monSprite(info.sp, info.shiny), sx - 12, sy - 26 + bob, 40, 40); } catch (e) { }
    x.globalAlpha = 1;
    for (let i = 0; i < 4; i++) { const life = ((f / 50) + i / 4) % 1; x.fillStyle = `rgba(255,150,170,${1 - life})`; x.fillRect(cx - 8 + ((i * 37) % 16), cy - life * 30, 1, 1); }
  }

  /* ---------- La rencontre ---------- */
  const _talkDom = talk;
  talk = async function (n) {
    if (n && n.kind === 'dominant') return denEvent(n);
    return _talkDom(n);
  };
  async function denEvent(n) {
    const info = denInfo(n.domKey), name = SP[info.sp].n;
    sfx('exclaim');
    await say(`Une colonne de lumière rouge jaillit de l'antre. Un ${name} dominant, deux fois plus grand que d'habitude, monte la garde. Son aura fait trembler l'air.`);
    const r = await ask(`Affronter ${name} dominant (N.${info.lvl}) ?`);
    if (r !== 0) return say("Tu recules doucement. Le colosse ne te quitte pas des yeux.");
    if (!G.party.some(m => m.hp > 0)) return say("Tes créatures sont trop épuisées pour se battre.");
    const foe = makeMon(info.sp, info.lvl, { goodIv: true, shiny: info.shiny });
    foe._boss = HPX; foe.hp = maxHp(foe);
    const res = await runBattle({ kind: 'wild', foes: [foe], env: envHere(), music: 'boss', boss: { key: n.domKey, turn: 0, shield: 0, shieldUsed: false, extra: false, intro: false } });
    delete foe._boss;
    if (res === 'lose') { await whiteout(); return; }
    if (res === 'fled') { await say("L'antre est encore chaud. Le colosse reviendra s'y poser : tu peux retenter ta chance."); return; }
    if (res !== 'win') return;
    G.flags['dom:' + n.domKey] = today();
    G.flags.domWins = (G.flags.domWins || 0) + 1;
    await catchPhase(foe);
    await rewards(foe);
    refreshNpcs();
  }

  // une seule Sphère, une seule chance
  function ballChance(it) {
    let m = ITEMS[it].m;
    if (m === 'night') m = timeOfDay() === 'night' ? 3 : 1;
    return Math.min(0.95, 0.35 * m);
  }
  async function catchPhase(foe) {
    const name = SP[foe.sp].n;
    await say(`${name} dominant s'effondre. Son aura s'éteint d'un coup. C'est le moment : tu n'auras qu'une seule tentative !`);
    const balls = Object.keys(G.bag).filter(k => ITEMS[k] && ITEMS[k].k === 'ball' && G.bag[k] > 0);
    if (!balls.length) return say(`Tu n'as plus une seule Sphère... ${name} se relève et disparaît dans la lumière.`);
    const items = balls.map(k => ({ label: ITEMS[k].n, right: '×' + G.bag[k] })).concat([{ label: 'Le laisser partir' }]);
    const i = await menu(items, { title: 'Quelle Sphère ?', w: 120, x: 116, y: 4, cancel: false });
    if (i < 0 || i >= balls.length) return say(`Tu laisses ${name} partir. Il te salue d'un grondement grave avant de s'évanouir.`);
    const it = balls[i];
    G.bag[it]--; if (!G.bag[it]) delete G.bag[it];
    sfx('throw');
    await say(`Tu lances une ${ITEMS[it].n} !`, { auto: 700 });
    const ok = Math.random() < ballChance(it);
    for (let s = 0; s < (ok ? 3 : 1 + Math.floor(Math.random() * 3)); s++) { sfx('shake'); await wait(450); }
    if (!ok) return say(`Oh non ! ${name} se libère et s'envole dans un éclair rouge.`);
    sfx('caught');
    healMon(foe);
    const isNew = !G.caught[foe.sp];
    const boxed = giveMon(foe);
    await say(`Et voilà ! ${name} dominant est capturé ! Il garde ses gènes d'exception.`);
    if (isNew && G.keys.codex) await say(`Les données de ${name} sont ajoutées au Codex.`);
    if (boxed) await say(`${name} est envoyé dans la boîte du PC.`);
  }
  async function rewards(foe) {
    const R = rng(hashStr(foe.sp + today()));
    const n = 1 + Math.floor(foe.lvl / 30);
    const extra = pick(R, ['superbaume', 'hyperbaume', 'hypersphere', 'rappel', 'maxibaume', 'bonbonmax']);
    addItem('bonbon', n); addItem(extra, 1); sfx('item');
    await say(`Dans l'antre, tu trouves ${n} ${n > 1 ? ITEMS.bonbon.n.replace(/^(\S+)/, '$1s') : ITEMS.bonbon.n} et 1 ${ITEMS[extra].n} !`);
  }

  /* ---------- Règles du combat ---------- */
  const isBoss = () => B && B.boss && fm();
  const _maxHpDom = maxHp;
  maxHp = function (m) { const v = _maxHpDom(m); return m && m._boss ? v * m._boss : v; };
  const _nmDom = nm;
  nm = function (side) { if (side === 'f' && isBoss()) return `${powName(fm())} dominant`; return _nmDom(side); };
  const _bsayDom = bsay;
  bsay = function (text, ms) {
    if (isBoss() && typeof text === 'string' && / sauvage apparaît/.test(text)) text = `${monName(fm())} dominant surgit dans une colonne de lumière rouge !${fm().shiny ? ' Il brille étrangement !' : ''}`;
    return _bsayDom(text, ms);
  };
  // une IA de dresseur chevronné
  const _aiDom = aiMove;
  aiMove = function () {
    if (!isBoss()) return _aiDom();
    const L = B.legend; B.legend = '_dominant';
    try { return _aiDom(); } finally { B.legend = L; }
  };
  // pas de Sphère tant qu'il tient debout
  const _throwDom = throwBall;
  throwBall = async function (item) {
    if (isBoss() && fm().hp > 0) { await bsay(`L'aura de ${nm('f')} repousse la Sphère ! Mets-le K.O. d'abord.`, 1600); return false; }
    return _throwDom(item);
  };
  // le bouclier encaisse
  const _calcDom = calcDamage;
  calcDamage = function (user, tgt, M, side, crit) {
    const r = _calcDom(user, tgt, M, side, crit);
    if (isBoss() && side === 'p' && tgt === fm() && B.boss.shield > 0) {
      r.dmg = Math.max(1, Math.floor(r.dmg * 0.2));
      B.boss.hit = (B.boss.hit || 0) + (r.eff > 1 ? 2 : 1);
    }
    return r;
  };
  const shieldsFor = lvl => Math.min(5, 2 + Math.floor(lvl / 30));
  const _doMoveDom = doMove;
  doMove = async function (side, id) {
    const ended = await _doMoveDom(side, id);
    if (ended || !isBoss()) return ended;
    const f = fm(), D = B.boss;
    if (f.hp <= 0) return null;
    if (D.hit) {
      const was = D.shield; D.shield = Math.max(0, D.shield - D.hit); D.hit = 0;
      if (was > 0 && D.shield === 0) {
        sfx('super'); await tween(300, k => { B.screenFlash = 0.5 * Math.sin(k * Math.PI); }); B.screenFlash = 0;
        B.fs.def = Math.max(-6, B.fs.def - 2); B.fs.spd = Math.max(-6, B.fs.spd - 2);
        await bsay(`Le bouclier de ${nm('f')} vole en éclats ! Sa Défense et sa Défense Spéciale chutent !`, 1500);
      } else if (was > 0) await bsay(`Le bouclier encaisse le coup ! Il reste ${D.shield} couche${D.shield > 1 ? 's' : ''}.`, 1000);
    }
    if (!D.shieldUsed && f.hp <= maxHp(f) / 2) {
      D.shieldUsed = true; D.shield = shieldsFor(f.lvl);
      sfx('stat'); await tween(400, k => { B.spr.f.flash = k; }); B.spr.f.flash = 0;
      await bsay(`${nm('f')} se met en colère et dresse un bouclier d'énergie de ${D.shield} couches !`, 1500);
    }
    // blessé, il peut frapper deux fois
    if (side === 'f' && D.shieldUsed && !D.extra && pm() && pm().hp > 0 && Math.random() < 0.4) {
      D.extra = true;
      await bsay(`${nm('f')} déchaîne sa puissance et attaque encore !`, 1100);
      return await doMove('f', aiMove());
    }
    return null;
  };
  // début de tour : aura, puis ondes qui effacent les bonus
  const _foePowerDom = foePower;
  foePower = async function () {
    await _foePowerDom();
    if (!isBoss()) return;
    const D = B.boss, f = fm();
    if (!D.intro) {
      D.intro = true;
      B.spr.f.scale = 1.25;
      sfx('stat'); await tween(500, k => { B.screenFlash = 0.35 * Math.sin(k * Math.PI); }); B.screenFlash = 0;
      for (const k of ['atk', 'def', 'spa', 'spd', 'spe']) B.fs[k] = Math.min(6, B.fs[k] + 1);
      await bsay(`L'aura de ${nm('f')} s'embrase ! Toutes ses statistiques augmentent !`, 1500);
      await bsay(`Tu as ${TURNS} tours pour le mettre K.O. avant qu'il ne disparaisse.`, 1300);
      return;
    }
    if (D.shieldUsed && f.hp > 0 && Object.values(B.ps).some(v => v > 0) && Math.random() < 0.3) {
      for (const k in B.ps) if (B.ps[k] > 0) B.ps[k] = 0;
      sfx('weak'); await bsay(`${nm('f')} émet une onde rouge : les bonus de ${monName(pm())} disparaissent !`, 1400);
    }
  };
  // compte des tours
  const _eotDom = endOfTurn;
  endOfTurn = async function () {
    const r = await _eotDom(); if (r || !isBoss()) return r;
    const D = B.boss; if (fm().hp <= 0) return null;
    D.turn++; D.extra = false;
    const left = TURNS - D.turn;
    if (left <= 0) {
      await tween(500, k => { B.spr.f.a = 1 - k; }); B.spr.f.vis = false; B.spr.f.a = 1;
      await bsay(`L'énergie se dissipe... ${nm('f')} disparaît dans un éclair rouge !`, 1700);
      return 'fled';
    }
    if (left <= 3) await bsay(`L'aura vacille... Plus que ${left} tour${left > 1 ? 's' : ''} !`, 900);
    return null;
  };
  // nom en rouge dans la barre de vie
  const _hudDom = renderHud;
  renderHud = function (side, hpv) {
    _hudDom(side, hpv);
    if (side === 'foe' && isBoss() && B.ui && B.ui.foe) { const s = B.ui.foe.querySelector('.hn span'); if (s) s.style.color = '#ff7a8a'; }
  };
  // aura, compteur de tours et couches du bouclier
  const _drawDom = drawBattle;
  drawBattle = function (x) {
    _drawDom(x);
    if (!isBoss() || !B.spr.f.vis) return;
    const D = B.boss, f = RT.frame, cx = 178, cy = 44;
    x.save();
    const pu = 0.5 + 0.5 * Math.sin(f / 7);
    const g = x.createRadialGradient(cx, cy + 6, 8, cx, cy + 6, 62);
    g.addColorStop(0, `rgba(255,40,80,${0.10 + 0.06 * pu})`); g.addColorStop(0.65, `rgba(230,30,70,${0.22 + 0.08 * pu})`); g.addColorStop(1, 'rgba(230,30,70,0)');
    x.fillStyle = g; x.beginPath(); x.ellipse(cx, cy + 6, 62, 56, 0, 0, 7); x.fill();
    x.fillStyle = `rgba(200,20,60,${0.25 + 0.1 * pu})`; x.beginPath(); x.ellipse(cx, cy + 38, 44, 7, 0, 0, 7); x.fill();
    for (let i = 0; i < 14; i++) { const life = ((f / 60) + i / 14) % 1, px = cx - 44 + ((i * 53) % 88) + Math.sin(f / 15 + i) * 2; x.fillStyle = `rgba(255,${60 + (i % 3) * 40},${90 + (i % 2) * 40},${(1 - life) * 0.95})`; x.fillRect(px, cy + 36 - life * 74, 2, 2); }
    x.restore();
    if (D.intro) {
      x.font = 'bold 7px system-ui, sans-serif'; x.textAlign = 'right';
      const left = Math.max(0, TURNS - D.turn);
      x.fillStyle = 'rgba(20,10,20,.6)'; x.fillRect(196, 2, 42, 11);
      x.fillStyle = left <= 3 ? '#ff8a8a' : '#ffe0e6'; x.fillText(`${left} tour${left > 1 ? 's' : ''}`, 235, 10);
      x.textAlign = 'left';
    }
    if (D.shield > 0) {
      for (let i = 0; i < D.shield; i++) {
        const sx = 230 - i * 9, sy = 20;
        x.fillStyle = '#ffd0dc'; x.beginPath(); x.moveTo(sx, sy - 4); x.lineTo(sx + 4, sy); x.lineTo(sx, sy + 4); x.lineTo(sx - 4, sy); x.closePath(); x.fill();
        x.fillStyle = '#e0405e'; x.beginPath(); x.moveTo(sx, sy - 2.5); x.lineTo(sx + 2.5, sy); x.lineTo(sx, sy + 2.5); x.lineTo(sx - 2.5, sy); x.closePath(); x.fill();
      }
      x.strokeStyle = `rgba(255,170,190,${0.45 + 0.2 * Math.sin(f / 5)})`; x.lineWidth = 1.5;
      x.beginPath(); x.ellipse(cx, cy + 4, 46, 40, 0, 0, 7); x.stroke();
    }
  };

  window.DOMINANTS = { placeDens, denInfo, beaten, TURNS, HPX, ballChance, shieldsFor };
})();
