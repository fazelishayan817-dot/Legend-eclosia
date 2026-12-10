'use strict';
/* ============================================================
   Intérieurs : garde-fous et petits détails
   - aucun personnage ne peut apparaître dans un mur ou un meuble (il est replacé sur la case libre la plus proche)
   - le joueur n'arrive jamais sur une case bloquée (vieilles sauvegardes, points de retour)
   - les PNJ qui se promènent ne bloquent pas le paillasson de sortie
   - quelques mots quand on examine les nouveaux meubles
   ============================================================ */
(function () {
  const PERSON = n => !n.kind || n.kind === 'npc' || n.kind === 'trainer';
  const floorOk = (m, x, y) => x >= 0 && y >= 0 && x < m.w && y < m.h && !SOLID.has(m.t[y][x]) && m.t[y][x] !== '~';
  // case libre la plus proche (recherche en largeur, sans traverser les meubles)
  function nearestFree(m, x, y, taken) {
    x = Math.max(0, Math.min(m.w - 1, x)); y = Math.max(0, Math.min(m.h - 1, y));
    const seen = new Set(), q = [[x, y]], key = (a, b) => a + ',' + b;
    seen.add(key(x, y));
    while (q.length) {
      const [a, b] = q.shift();
      if (floorOk(m, a, b) && !taken.has(key(a, b))) return [a, b];
      for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
        const na = a + dx, nb = b + dy; if (na < 0 || nb < 0 || na >= m.w || nb >= m.h || seen.has(key(na, nb))) continue;
        seen.add(key(na, nb)); q.push([na, nb]);
      }
    }
    return null;
  }
  function fixInterior(m) {
    if (!m || m.kind !== 'int' || !m.t) return m;
    const taken = new Set();
    for (const w of m.warps) { taken.add(w.x + ',' + w.y); taken.add(w.x + ',' + (w.y + 1)); }
    for (const [a, b] of (m.reserved || [])) taken.add(a + ',' + b);
    if (m.entry) taken.add(m.entry[0] + ',' + m.entry[1]);
    for (const n of m.npcs) {
      if (!PERSON(n) || n.x == null) continue;
      if (!floorOk(m, n.x, n.y) || taken.has(n.x + ',' + n.y)) {
        const p = nearestFree(m, n.x, n.y, taken); if (p) { n.x = p[0]; n.y = p[1]; }
      }
      // le personnel derrière un comptoir ne se promène pas
      if (n.script === 'nurse' || n.script === 'shop') n.wander = 0;
    }
    m._intFixed = true;
    return m;
  }
  /* ---------- Sols selon le bâtiment ---------- */
  const FLOOR_OF = { center: 'carrelage', lab: 'carrelage', shop: 'carrelage', factory: 'beton', office: 'moquette', mall: 'marbre', mall2: 'marbre', home: 'bois' };
  function floorFor(id, sub) {
    if (FLOOR_OF[sub]) return FLOOR_OF[sub];
    if (sub === 'house' || sub === 'res') return ['bois', 'clair', 'tomette', 'sombre'][(hashStr(id + ':sol') >>> 0) % 4];
    return null;
  }

  /* ---------- Grand centre commercial : rez-de-chaussée et étage ---------- */
  // 0 portant, 5 banc, 6 fontaine, 7 escalator, 8 vitrine, 9 enseigne ; boutiques en alcôves, fontaine au centre de l'atrium
  const MALL_RDC = [
    'wwwwwwwwwwwwwwwwwwwwwwwww',
    'w9999w9999w@www9999w9999w',
    'w0o00wHoHHwo7pwvovvwBoBBw',
    'wccoowccoowo7pwccoowccoow',
    'w0oo0wooHowo7pwoo8owooBow',
    'ooooooooooooooooooooooooo',
    'ooooooooooooooooooooooooo',
    'oKKKKooooo' + 'p5o5p' + 'oooooooooo',
    'ZooooKoooo' + 'o666o' + 'ooo8oo8ooo',
    'occccooooo' + 'o666o' + 'oooooooooo',
    'oooooooooo' + 'p5o5p' + 'oooooooooo',
    'ohthohthoo' + 'ooooo' + 'oooccccooo',
    'oooooooooo' + 'ooooo' + 'oooooooooo',
    'ohthohthoo' + 'ooooo' + 'oo55oo55oo',
    'pyoooooooooooooooooooooyp',
    'poooooooooookooooooooooop',
  ];
  const MALL_ETG = [
    'wwwwwwwwwwwwwwwwwwwwwwwww',
    'w99999999ww@wwww99999999w',
    'wIoIvvvvowpo7ppwIIoIIoIIw',
    'wcccooooowoo7powoooooooow',
    'woooooooowoo7powIoIIoIIow',
    'wEEooooEEwooooowoooooooow',
    'ooooooooooooooooooooooooo',
    'ooooooooooooooooooooooooo',
    'oHHoHHoHHo' + 'pooop' + 'oKKZoooooo',
    'oooooooooo' + 'ooooo' + 'oooooooooo',
    'oHHoHHocco' + 'ooooo' + 'occcohthoo',
    'oooooooooo' + 'ooooo' + 'oooooooooo',
    'oooooooooo' + 'ooooo' + 'ohthoohtho',
    'o55oo55ooo' + 'op7po' + 'oooooooooo',
    'oooooooooo' + 'op7po' + 'oooooooooo',
    'pooooooooo' + 'op7po' + 'ooooooooop',
  ];
  const MALL_E2 = [
    'wwwwwwwwwwwwwwwwwwwwwwwww',
    'w99999999ww@wwww99999999w',
    'w' + 'KoKZKoKK' + 'w' + 'poopp' + 'w' + 'IoIoIoIo' + 'w',
    'wccccccccwooooowoooooooow',
    'woooooooowooooowoIoIoIoow',
    'wohthohthwooooowoooooooow',
    'ooooooooooooooooooooooooo',
    'ooooooooooooooooooooooooo',
    'ohthohthoo' + 'ooooo' + 'ohthohthoo',
    'ooooooooooooooooooooooooo',
    'ohthohthoo' + 'pooop' + 'ohthohthoo',
    'ooooooooooooooooooooooooo',
    'oo55oo55oo' + 'ooooo' + 'oo55oo55oo',
    'oooooooooo' + 'op7po' + 'oooooooooo',
    'oooooooooo' + 'op7po' + 'oooooooooo',
    'pooooooooo' + 'op7po' + 'ooooooooop',
  ];
  function genMall(id, def, level) {
    const upper = level > 0;
    const town = TOWNS[def.parent], reg = town.reg || REGION_OF[def.parent], R = rng(hashStr(id)), base = def.name || ('Galeries de ' + town.name);
    const P = i => NPC_PALS[(hashStr(id) + i * 3) % NPC_PALS.length], lines = typeof CITY_LINES !== 'undefined' ? CITY_LINES : ["Il y a toujours du monde ici le samedi."];
    const rows = [MALL_RDC, MALL_ETG, MALL_E2][level], t = rows.map(r => r.split('')), W = 25, H = 16, npcs = [];
    const say = (x, y, dir, sp, text, wander, i, extra) => npcs.push(Object.assign({ kind: 'npc', x, y, dir, pal: P(i), speaker: sp, text, wander: wander || 0 }, extra || {}));
    let warps, entry;
    if (!upper) {
      say(2, 2, 'down', 'Boutique de mode', "La nouvelle collection vient d'arriver : des capes en tissu de Soiéclos, légères et chaudes. Et elles résistent au feu !", 0, 1);
      npcs.push({ kind: 'npc', x: 7, y: 2, dir: 'down', pal: PALS.clerk, script: 'shop', speaker: 'Vendeur' });
      say(16, 2, 'down', 'Électronique', "Les nouveaux écrans affichent la météo de toutes les régions en direct. On en a même installé au Centre de Soin.", 0, 2);
      npcs.push({ kind: 'npc', x: 21, y: 2, dir: 'down', pal: PALS.clerk, script: 'shop', speaker: 'Pharmacienne' });
      say(2, 8, 'down', 'Crêperie', "Crêpe aux baies Ceriz ou au miel de Butinelle ? Les Éclos adorent celle au miel !", 0, 3);
      say(19, 10, 'down', 'Accueil', `Bienvenue aux ${base} ! Au rez-de-chaussée : mode, boutique, électronique, pharmacie et crêperie. À l'étage par l'escalator : cinéma, salle d'arcade, jouets et café.`, 0, 4);
      say(4, 6, 'up', null, pick(R, lines), 2, 5);
      say(12, 11, 'up', null, "Maman dit que si on jette une pièce dans la fontaine, notre Éclos évoluera plus vite. Je crois pas que ça marche, mais j'essaie quand même.", 1, 6);
      say(20, 12, 'left', null, pick(rng(hashStr(id) + 2), lines), 2, 7);
      say(8, 12, 'right', null, "Je viens manger ici tous les midis. Le bruit de la fontaine me repose du bureau.", 1, 8);
      warps = [{ x: 12, y: 15, to: def.parent, tx: def.door[0], ty: def.door[1] + 1, dir: 'down', exit: true }, { x: 12, y: 2, to: def.parent + '~mall2', tx: 12, ty: 12, dir: 'up' }];
      entry = [12, 14];
    } else if (level === 2) {
      say(2, 2, 'down', 'Restaurant', "Spécialité du jour : gratin de racines de Mandracine. Ça a l'air bizarre, mais c'est délicieux.", 0, 1);
      say(6, 2, 'down', 'Pizzeria', "Notre four est chauffé par un Brasille à la retraite. Il adore ça, et les pizzas sont parfaites.", 0, 2);
      say(19, 3, 'down', 'Salle de sport', "Ici, dresseurs et Éclos s'entraînent ensemble. Courir à côté de son partenaire, ça crée des liens !", 0, 3);
      say(21, 5, 'left', null, "Je fais du tapis de course pendant que mon Éclos fait des pompes. Enfin, il essaie.", 1, 4);
      say(4, 9, 'up', null, pick(R, lines), 2, 5);
      say(19, 11, 'left', null, "Du dernier étage, on voit toute la ville. Le soir, les lumières des Galeries se reflètent dans la fontaine.", 1, 6);
      warps = [{ x: 12, y: 15, to: def.parent + '~mall2', tx: 12, ty: 5, dir: 'down' }];
      entry = [12, 12];
    } else {
      say(2, 2, 'down', 'Cinéma', "Ce soir : « La Nuit de la Germination », en version restaurée. Les places du fond sont réservées aux Éclos géants.", 0, 1);
      say(19, 3, 'down', "Salle d'arcade", "Le record du jeu de combat est détenu par une certaine Nova. Personne n'arrive à le battre.", 0, 2);
      say(17, 5, 'up', null, "Encore une partie ! Juste une !", 1, 3);
      say(8, 9, 'down', 'Magasin de jouets', "Les peluches d'Éclos se vendent mieux que tout. Celle de Feuillon est en rupture depuis des semaines.", 0, 4);
      say(17, 9, 'down', 'Café', "Un chocolat chaud ? Les Éclos ont droit à leur tasse aussi, c'est la maison qui offre.", 0, 5);
      say(5, 7, 'right', null, pick(R, lines), 2, 6);
      say(21, 11, 'left', null, "D'ici, on voit tout l'atrium. J'aime regarder les gens passer.", 1, 7);
      say(11, 10, 'down', null, pick(rng(hashStr(id) + 5), lines), 2, 8);
      warps = [{ x: 12, y: 15, to: def.parent + '~mall', tx: 12, ty: 5, dir: 'down' }, { x: 12, y: 2, to: def.parent + '~mall3', tx: 12, ty: 12, dir: 'up' }];
      entry = [12, 12];
    }
    const map = { id, name: base + ' · ' + LEVEL_NAME(level), kind: 'int', reg, pal: 'int:marbre', w: W, h: H, t, border: 'w', buildings: [], warps, npcs, signs: {}, gates: {}, guards: [], enc: {}, music: reg === 'brumaire' ? 'town2' : 'town1', outdoor: false, env: 'indoor', parent: def.parent, sub: ['mall', 'mall2', 'mall3'][level] };
    map.entry = entry;
    const ids = [def.parent + '~mall', def.parent + '~mall2', def.parent + '~mall3'];
    map.lift = { ex: 11, ids, level }; map.reserved = [[11, 2], [12, 5], [12, 12]];
    return map;
  }
  /* ---------- Étages : escaliers et ascenseurs ---------- */
  // # escalier qui monte, % escalier qui descend, @ ascenseur (on l'appelle avec A)
  const LEVEL_NAME = j => j === 0 ? 'Rez-de-chaussée' : j === 1 ? '1er étage' : j + 'e étage';
  const STOREYS = {
    home: { n: () => 2, stairs: true }, house: { n: () => 2, stairs: true }, res: { n: () => 2, stairs: true },
    shop: { n: () => 2, stairs: true, sx: 3 }, factory: { n: () => 2, stairs: true, sx: 2 },
    center: { n: () => 2, ex: 1 }, lab: { n: () => 2, ex: 3 },
    office: { n: id => /office2$/.test(id) ? 5 : 3, stairs: true, sx: 6, ex: 5 },
  };
  const FLOORISH = c => !SOLID.has(c) && c !== '#' && c !== '%' && c !== '7' && c !== 'k';
  const floorId = (base, j) => j ? base + '@' + j : base;
  function addStoreys(m, id) {
    const cfg = STOREYS[m.sub]; if (!cfg || /@\d+$/.test(id)) return;
    const n = cfg.n(id); if (n < 2) return;
    const t = m.t, W = m.w, st = { n, base: id };
    if (cfg.ex != null) { st.ex = cfg.ex; t[1][st.ex] = '@'; if (!FLOORISH(t[2][st.ex])) t[2][st.ex] = 'o'; }
    if (cfg.stairs) {
      let sx = cfg.sx;
      if (sx == null) for (let x = 1; x < W - 1 && sx == null; x++) if (t[2][x] === 'o' && FLOORISH(t[3][x]) && x !== st.ex) sx = x;
      if (sx != null) {
        let ux = W - 1 - sx; for (const c of [ux, sx + 2, sx - 2, sx + 3, sx - 3]) { if (c > 0 && c < W - 1 && Math.abs(c - sx) >= 2 && c !== st.ex) { ux = c; break; } }
        st.sx = sx; st.ux = ux; t[2][sx] = '#'; if (!FLOORISH(t[3][sx])) t[3][sx] = 'o';
        m.warps.push({ x: sx, y: 2, to: floorId(id, 1), tx: sx, ty: 3, dir: 'down', stairs: 1 });
      }
    }
    m.storey = st; m.storey.level = 0;
    if (st.ex != null) m.lift = { ex: st.ex, ids: Array.from({ length: n }, (_, j) => floorId(id, j)), level: 0 };
    m.reserved = (m.reserved || []).concat(st.sx != null ? [[st.sx, 3]] : [], st.ex != null ? [[st.ex, 2]] : []);
  }
  // plans des étages (même largeur et hauteur que le rez-de-chaussée)
  const UP = {
    house: [
      ['wwwwwwwww', 'wWwwwwwWw', 'YpBoooBpY', 'ooooooooo', 'ooooJoooo', 'oEEooovoo', 'pooooooop'],
      ['wwwwwwwww', 'wwWwwwWww', 'YoYoopBoY', 'ooooooooo', 'ohthoJJoo', 'ooooooooo', 'pooooooEE'],
    ],
    home: [['wwwwwwwww', 'wWwwwwwWw', 'YoooovoCB', 'ooooooooo', 'oooJJoooo', 'ooooooooo', 'pooooooop']],
    shop: [['wwwwwwwwwww', 'wWwwwwwwwWw', 'XXoXXoHHHoX', 'ooooooooooo', 'oHHoXXoHHoo', 'ooooooooooo', 'XXoooooooXX', 'ooooooooooo']],
    center: [['wwwwwwwwwww', 'wwwWwwwWwww', 'oovYoYoYoYp', 'ooooooooooo', 'oEEooJooEEo', 'ooooooooooo', 'phthoooohtp', 'ooooooooooo']],
    lab: [['wwwwwwwwwww', 'wWwwwwwwwWw', 'BBBoBBBoBBB', 'ooooooooooo', 'oIoopppooIo', 'ooooooooooo', 'ottoooootto', 'ooooooooooo', 'pCoooooooCp', 'ooooooooooo']],
    factory: [['wwwwwwwwwwwww', 'wWwWwwwWwWwww', 'ooCCCoooCCCoo', 'ooooooooooooo', 'oIIoohthoooIo', 'ooooooooooooo', 'oCtoEEoooXXXo', 'ooooooooooooo', 'pooooooooooop']],
    office: [
      ['wwwwwwwwwww', 'wWwWwwwWwWw', 'pCoooooooCp', 'ooooooooooo', 'tCotCotCotC', 'ooooooooooo', 'CtoCtoCtoCt', 'ooooooooooo', 'pooyoooooop'],
      ['wwwwwwwwwww', 'wWwWwwwWwWw', 'pBoooooooBp', 'ooooooooooo', 'oohtttthooo', 'ooohhhhoooo', 'ooooooooooo', 'EEoooyooovo', 'ooooooooooo'],
    ],
    officeTop: [['wwwwwwwwwww', 'wWWWwwwWWWw', 'pBBoooooBBp', 'ooooooooooo', 'oooocccoooo', 'ooooooooooo', 'oEEooJooEEo', 'ooooooooooo', 'pooooooooop']],
  };
  const UP_LINES = {
    house: ["Ma chambre est à l'étage. D'ici, on voit toute la rue.", "Chut, le bébé fait la sieste.", "Mon Éclos dort au pied de mon lit. Il ronfle un peu.", "J'ai rangé ma chambre ! Bon, presque."],
    shop: ["La réserve. On reçoit les cartons de Sphères chaque matin.", "Si tu cherches quelque chose qui n'est pas en rayon, c'est sûrement ici."],
    center: ["Les dresseurs de passage peuvent se reposer ici. Les lits sont gratuits.", "Je dors ici avant de reprendre la route demain. Mes Éclos sont déjà soignés."],
    lab: ["La bibliothèque du labo : toutes les observations du Prof. Sauge depuis vingt ans.", "Ces plantes poussent seulement quand un Éclos Flore leur chante quelque chose."],
    factory: ["La salle de contrôle. D'ici, on surveille chaque machine de l'usine.", "Les plans de la nouvelle chaîne de montage. Elle consommera moitié moins d'énergie."],
    office: ["Encore une réunion... Je crois que je passe plus de temps ici qu'à mon bureau.", "La machine à café est la vraie cheffe de cet étage.", "On prépare le budget du nouveau parc de la ville.", "Les échanges entre les deux continents explosent. On ne chôme pas."],
  };
  function genUpper(id, def) {
    const base = getMap(def.baseId), st = base.storey, j = def.level, kind = base.sub;
    const key = kind === 'res' ? 'house' : kind === 'office' && j === st.n - 1 ? 'officeTop' : kind, pool = UP[key] || UP.house, R = rng(hashStr(id));
    const t = pool[(hashStr(id) >>> 0) % pool.length].map(r => r.split(''));
    const W = base.w, H = base.h, warps = [], reserved = [];
    while (t.length < H) t.push(new Array(W).fill('o'));
    const sxj = k => (k % 2 === 0 ? st.sx : st.ux);   // escalier entre l'étage k et k+1
    if (st.sx != null) {
      const dn = sxj(j - 1); t[2][dn] = '%'; if (!FLOORISH(t[3][dn])) t[3][dn] = 'o'; reserved.push([dn, 3]);
      warps.push({ x: dn, y: 2, to: floorId(def.baseId, j - 1), tx: dn, ty: 3, dir: 'down', stairs: 1 });
      if (j < st.n - 1) { const up = sxj(j); t[2][up] = '#'; if (!FLOORISH(t[3][up])) t[3][up] = 'o'; reserved.push([up, 3]);
        warps.push({ x: up, y: 2, to: floorId(def.baseId, j + 1), tx: up, ty: 3, dir: 'down', stairs: 1 }); }
    }
    if (st.ex != null) { t[1][st.ex] = '@'; if (!FLOORISH(t[2][st.ex])) t[2][st.ex] = 'o'; reserved.push([st.ex, 2]); }
    const npcs = [], P = i => NPC_PALS[(hashStr(id) + i * 5) % NPC_PALS.length], L = UP_LINES[key === 'officeTop' ? 'office' : key === 'home' ? 'house' : key] || UP_LINES.house;
    const spots = [];
    for (let y = 3; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (FLOORISH(t[y][x]) && !reserved.some(([a, b]) => a === x && b === y)) spots.push([x, y]);
    const take = () => spots.splice(Math.floor(R() * spots.length), 1)[0];
    if (key === 'officeTop') npcs.push({ kind: 'npc', x: 5, y: 3, dir: 'down', pal: P(1), speaker: 'Direction', text: `Bienvenue au dernier étage. D'ici, on voit toute la ville. Les décisions qui la font grandir se prennent autour de cette table.` });
    if (kind !== 'home') { const cnt = kind === 'office' || kind === 'center' ? 2 : 1; for (let i = 0; i < cnt; i++) { const p = take(); if (p) npcs.push({ kind: 'npc', x: p[0], y: p[1], dir: 'down', pal: P(i + 2), text: pick(R, L), wander: 1 }); } }
    const map = { id, name: base.name + ' · ' + LEVEL_NAME(j), kind: 'int', reg: base.reg, pal: base.pal, w: W, h: H, t, border: 'w', buildings: [], warps, npcs, signs: {}, gates: {}, guards: [], enc: {}, music: base.music, outdoor: false, env: 'indoor', parent: base.parent, sub: kind, level: j, storey: st, reserved };
    map.entry = st.sx != null ? [sxj(j - 1), 3] : [st.ex, 2];
    if (st.ex != null) map.lift = { ex: st.ex, ids: base.lift.ids, level: j };
    return map;
  }

  const _genIntMall = genInterior;
  genInterior = function (id, def) {
    if (def && (def.kind === 'mall' || def.kind === 'mall2' || def.kind === 'mall3')) return genMall(id, def, def.kind === 'mall3' ? 2 : def.kind === 'mall2' ? 1 : 0);
    if (def && def.level) return genUpper(id, def);
    const m = _genIntMall(id, def);
    if (m && (m.pal === 'int' || !m.pal)) { const f = floorFor(id, m.sub); if (f) m.pal = 'int:' + f; }
    if (m) addStoreys(m, id);
    return m;
  };
  // l'étage existe dès qu'on en a besoin (même si une sauvegarde y commence)
  function ensureMall2(id) {
    let mm = /^(.*~mall)([23])$/.exec(id), base, extra;
    if (mm) { base = mm[1]; extra = { kind: 'mall' + mm[2] }; }
    else if ((mm = /^(.*)@(\d+)$/.exec(id))) { base = mm[1]; extra = { level: +mm[2], baseId: base }; }
    else return;
    if (INT[id]) return;
    if (!INT[base]) getMap(id.split('~')[0]);
    const d = INT[base]; if (d) INT[id] = Object.assign({}, d, extra);
  }

  const _getMapInt = getMap;
  getMap = function (id) {
    ensureMall2(String(id));
    const m = _getMapInt(id);
    if (m && m.kind === 'int' && !m._intFixed) fixInterior(m);
    return m;
  };
  // des PNJ ajoutés plus tard (histoire, événements) passent aussi par le contrôle
  const _refreshInt = refreshNpcs;
  refreshNpcs = function () {
    if (RT.map && RT.map.kind === 'int') { RT.map._intFixed = false; fixInterior(RT.map); }
    return _refreshInt();
  };
  if (typeof buildNpcs === 'function') {
    const _buildInt = buildNpcs;
    buildNpcs = function () {
      if (RT.map && RT.map.kind === 'int') { RT.map._intFixed = false; fixInterior(RT.map); }
      return _buildInt.apply(this, arguments);
    };
  }
  // le joueur n'arrive jamais dans un mur ou un meuble
  const _enterInt = enterMap;
  enterMap = async function (id, x, y, ...rest) {
    const m = getMap(id);
    if (m && m.kind === 'int' && x != null && y != null && !floorOk(m, x, y)) {
      const p = nearestFree(m, x, y, new Set()); if (p) [x, y] = p;
    }
    return _enterInt(id, x, y, ...rest);
  };
  // les promeneurs évitent le paillasson et la case juste devant
  const _blockedInt = blockedFor;
  blockedFor = function (x, y, who) {
    if (who !== 'player' && RT.map && RT.map.kind === 'int') {
      const m = RT.map;
      if (m.warps.some(w => w.x === x && Math.abs(w.y - y) <= 1)) return true;
      if ((m.reserved || []).some(([a, b]) => a === x && b === y)) return true;
    }
    return _blockedInt(x, y, who);
  };
  // examiner le mobilier
  const LOOK = {
    Y: ["Un lit bien fait. La couverture sent la lessive.", "Un lit douillet. Tu résistes à l'envie de t'y allonger."],
    K: ["Une cuisine bien rangée. Une casserole mijote doucement.", "L'évier brille. Quelqu'un vient de faire la vaisselle."],
    Z: ["Le réfrigérateur ronronne. Des baies, du lait, et un gâteau entamé.", "Sur la porte du frigo, un dessin d'Éclos aimanté."],
    E: ["Un canapé moelleux. Il garde la forme de la dernière personne assise."],
    v: ["À la télévision : « ...et la météo des Quatre Terres annonce du soleil sur toutes les régions. »", "À la télévision, un reportage sur les dresseurs de la Ligue."],
    h: ["Une chaise en bois, poussée contre la table."],
    Q: ["La machine de soin. Six logements pour six Sphères, et une douce lumière rose."],
    H: ["Des rayons bien garnis : Baumes, Sphères, Encens, et quelques friandises pour Éclos.", "Les étiquettes sont alignées au millimètre."],
    X: ["Des caisses prêtes à partir. Une étiquette indique une ville d'un autre continent.", "Une caisse en bois, bien clouée."],
    U: ["Le tapis roulant avance sans bruit. Des pièces défilent les unes après les autres."],
    I: ["Une machine bourdonne. Ses voyants clignotent au rythme du travail.", "Un appareil de mesure. Les chiffres changent trop vite pour être lus."],
    y: ["Un distributeur de boissons fraîches. Jus de baie, eau pétillante, lait de Meuhrine."],
    W: ["Par la fenêtre, on aperçoit la rue et les passants."],
    0: ["Des vêtements de toutes les couleurs. Une étiquette indique : « Taille Éclos géant ».", "Une veste imperméable, parfaite pour les marais de Brumaire."],
    5: ["Un banc. Quelqu'un y a oublié un ticket de cinéma."],
    6: ["L'eau de la fontaine scintille. Des pièces brillent au fond du bassin."],
    8: ["Une vitrine bien éclairée. Les articles tournent lentement sur un présentoir.", "Une vitrine : les derniers modèles de Sphères, en édition limitée."],
    9: ["Une enseigne lumineuse. Les lettres clignotent doucement."],
  };
  async function rideLift(L) {
    const names = L.ids.map((_, j) => LEVEL_NAME(j) + (j === L.level ? ' (ici)' : ''));
    const r = await ask("L'ascenseur arrive. Quel étage ?", names.concat(['Annuler']), { speaker: 'Ascenseur', w: 130 });
    if (r < 0 || r >= L.ids.length || r === L.level) return;
    sfx('door'); await fade(true, 260); await enterMap(L.ids[r], L.ex, 2, 'down'); await fade(false, 260);
  }
  const _interactInt = interact;
  interact = async function () {
    if (RT.map && RT.map.kind === 'int') {
      const [fx, fy] = facing(), t = tileAt(fx, fy);
      const hasNpc = RT.npcs.some(n => n.x === fx && n.y === fy);
      if (t === '@' && RT.map.lift) return rideLift(RT.map.lift);
      if (!hasNpc && LOOK[t]) return say(pick(Math.random, LOOK[t]));
    }
    return _interactInt();
  };
})();
