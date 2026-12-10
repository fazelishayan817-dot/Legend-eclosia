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
    for (const w of m.warps) taken.add(w.x + ',' + w.y);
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
  const _getMapInt = getMap;
  getMap = function (id) {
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
      if (m.warps.some(w => w.x === x && (w.y === y || w.y - 1 === y))) return true;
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
  };
  const _interactInt = interact;
  interact = async function () {
    if (RT.map && RT.map.kind === 'int') {
      const [fx, fy] = facing(), t = tileAt(fx, fy);
      const hasNpc = RT.npcs.some(n => n.x === fx && n.y === fy);
      if (!hasNpc && LOOK[t]) return say(pick(Math.random, LOOK[t]));
    }
    return _interactInt();
  };
})();
