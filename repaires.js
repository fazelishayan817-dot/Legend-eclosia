'use strict';
/* ============================================================
   ÉCLOSIA — Repaires sous les casinos
   Dans certaines cités, le casino sert de façade à une faction :
   - Quatre Terres : les restes de l'Ordre Éclipse (comme à Cité Néon, vingt ans plus tôt)
   - Éclosia : l'Ordre Racine
   - Terres voisines : la Chaîne de l'armateur Morne
   Une machine « hors service », gardée par un faux vigile, cache un escalier.
   En bas : des sbires, un lieutenant, puis le chef du repaire (qui peut devenir colossal).
   ============================================================ */
(function () {
  const NO_LAIR = new Set(['t0', 't9', 'u9']);
  const FAC = {
    eclipse: {
      label: "l'Ordre Éclipse", cls: 'somnis', lcls: 'admin', bcls: 'repchef_e', pal: () => PALS.grunt, bpal: () => PALS.admin, types: ['ombre', 'toxine', 'esprit'],
      chefs: ['Vespéra', 'Corvin', 'Lysandre', 'Morgane', 'Séverin', 'Nocturne'],
      intro: ["Un soleil noir sous la moquette rouge. Tu ne t'attendais pas à ça, hein ?", "Chaque jeton perdu là-haut paie le retour de l'Éclipse !", "Nox est tombé. Nous, on est encore debout. Et on compte les mises."],
      lose: ["Le chef va me faire compter les jetons à la main pendant un mois...", "Tch. Le soleil noir se rallumera.", "D'accord, passe. Mais le chef ne perd jamais."],
      lieut: "Tu as trouvé l'escalier ? Personne ne trouve l'escalier. Bon. Puisque tu es là, je vais devoir te mettre à la porte moi-même.",
      chefIntro: c => `Je suis ${c}. Il y a vingt ans, à Cité Néon, l'Éclipse se cachait déjà derrière des machines à sous. On ne change pas une recette qui marche. La maison gagne toujours, petit·e.`,
      chefLose: "La maison... a perdu ? Très bien. Prends le coffre. L'Éclipse a toujours su quitter une table à temps.",
      chefAfter: "Nox voulait un monde où personne ne meurt pour rien. Nous, on voulait surtout ne plus être pauvres. Je ne sais plus lequel de nous deux avait raison.",
      vigile: ["Circulez. Cette machine est... en panne. Depuis longtemps. Très longtemps.", "Pas touche à la machine du milieu ! Elle est à... l'entretien."],
      rumor: "Tu as vu le vigile près de la machine du milieu ? Il ne joue jamais. Il porte un petit soleil noir sous sa cravate.",
    },
    racine: {
      label: "l'Ordre Racine", cls: 'racine', lcls: 'commandant', bcls: 'repchef_r', pal: () => PALS.racine, bpal: () => PALS.epine || PALS.racine, types: ['flore', 'toxine', 'roc'],
      chefs: ['Ortie', 'Chardon', 'Mandragore', 'Belladone', 'Sylvanor', 'Ronceraie'],
      intro: ["Les racines boivent tout. Même l'argent des joueurs.", "Ce casino paie nos pelles et nos foreuses. Tu veux qu'on creuse avec les mains ?", "Maître Ronce n'est plus là, mais la Racine pousse encore. Sous tes pieds."],
      lose: ["Une racine coupée en fait pousser trois. Souviens-t'en.", "Bon... je retourne arroser les plantes du hall.", "Le chef va être furieux."],
      lieut: "Les Sceaux ne se brisent pas tout seuls. Il faut des foreuses, des pelles, des salaires. Ce casino, c'est notre sève. Tu ne la couperas pas.",
      chefIntro: c => `${c}, de l'Ordre Racine. Là-haut, les gens misent pour gagner. Ici, on mise pour que la Graine-Monde reprenne tout. Je joue la partie la plus longue du monde.`,
      chefLose: "Tu as coupé la sève. Prends le coffre. Une graine attend toujours la bonne saison.",
      chefAfter: "Ronce disait qu'il faut laisser la mer décider. Moi, j'ai laissé le casino décider. Il a choisi toi.",
      vigile: ["Cette machine est réservée. Aux clients... spéciaux.", "Hé, recule. La machine du milieu a des racines. Je veux dire, des soucis."],
      rumor: "Le vigile près de la machine du milieu a de la terre sous les ongles. Drôle de métier pour un vigile.",
    },
    chaine: {
      label: 'la Chaîne', cls: 'chaine', lcls: 'chaine', bcls: 'repchef_c', pal: () => (typeof PAL4 !== 'undefined' && PAL4.chaine) || PALS.grunt, bpal: () => (typeof PAL4 !== 'undefined' && PAL4.morne) || PALS.boss, types: ['acier', 'ombre', 'eau'],
      chefs: ['Baron Cuivre', 'Dame Fortune', 'Fortunat', 'Grisaille', 'Monsieur Usure', 'Lady Mise'],
      intro: ["La Chaîne ne vole personne. Elle prête. À des taux que personne ne lit.", "Ici, tout s'achète. Même ta défaite.", "Tu es entré·e sans payer. Ça va te coûter cher."],
      lose: ["Je note ça dans le registre. À la colonne des pertes.", "Morne n'aime pas les colonnes rouges...", "Bon, bon. Le patron est au fond."],
      lieut: "Tu sais combien vaut un Éclos de concours, sur un bateau de la Chaîne ? Plus que ce casino. Les jetons, c'est pour blanchir le reste.",
      chefIntro: c => `${c}, pour la Chaîne. Là-haut, on vend du rêve. Ici, on achète des créatures à ceux qui ont tout perdu. Tu veux miser ton équipe ?`,
      chefLose: "Le registre est à toi. Le coffre aussi. Mais l'armateur Morne a d'autres ports.",
      chefAfter: "Je rendrai les créatures achetées aux joueurs. Pas par bonté : un registre ouvert, ça coule un bateau.",
      vigile: ["Machine hors service. Circulez.", "Cette machine-là, elle ne rend jamais rien. C'est pour ça qu'on la garde."],
      rumor: "Le vigile de la machine du milieu porte une chaîne de montre en or. Un vigile, avec une montre pareille ?",
    },
  };
  Object.assign(TCLS, { repchef_e: { n: 'Chef Éclipse', m: 140 }, repchef_r: { n: 'Commandant Racine', m: 140 }, repchef_c: { n: 'Patron de la Chaîne', m: 140 } });

  function facOf(id) { const r = REGION_OF[id] || (TOWNS[id] && TOWNS[id].reg) || ''; return r === 'solvene' ? 'eclipse' : r === 'brumaire' ? 'racine' : /^qt\d$/.test(r) ? 'chaine' : null; }

  // environ une cité sur trois, au moins une par région
  let LAIRS = null;
  function lairs() {
    if (LAIRS) return LAIRS;
    const by = {};
    for (const id in TOWNS) { if (!isCity(id) || NO_LAIR.has(id) || !facOf(id)) continue; const r = REGION_OF[id] || TOWNS[id].reg; (by[r] = by[r] || []).push(id); }
    LAIRS = new Set();
    for (const r in by) {
      const l = by[r].slice().sort((a, b) => hashStr(a + ':repaire') - hashStr(b + ':repaire'));
      l.slice(0, Math.max(1, Math.round(l.length / 3))).forEach(id => LAIRS.add(id));
    }
    return LAIRS;
  }
  const isLair = id => lairs().has(id);

  // niveau : celui des environs, ou celui de ton équipe si tu es plus fort·e
  function zoneLevel(id) {
    const rk = REGION_OF[id], R = REGIONS[rk]; if (!R) return 0;
    const i = R.chain.indexOf(id); let mx = 0;
    for (const j of [i - 1, i + 1]) { const r = R.chain[j]; const d = r && ROUTES[r]; if (!d || !d.enc) continue; for (const k in d.enc) for (const e of d.enc[k]) mx = Math.max(mx, e[2] || e[1]); }
    return mx;
  }
  function teamLevel() { const l = G.party.map(m => m.lvl).sort((a, b) => b - a).slice(0, 3); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : 5; }
  function lairLevel(id) { return Math.max(8, Math.min(100, Math.round(Math.max(zoneLevel(id) + 4, teamLevel())))); }

  function mkTrainer(id, role, k) {
    const F = FAC[facOf(id)], R = rng(hashStr(id + ':rep:' + role + k));
    const name = role === 'chef' ? F.chefs[hashStr(id) % F.chefs.length] : pick(R, NAMES);
    const cls = role === 'chef' ? F.bcls : role === 'lieut' ? F.lcls : F.cls;
    const tr = {
      cls, name, flag: role === 'chef' ? 'rep_done:' + id : `rep:${id}:${role}${k}`,
      intro: role === 'chef' ? F.chefIntro(name) : role === 'lieut' ? F.lieut : pick(R, F.intro),
      lose: role === 'chef' ? F.chefLose : pick(R, F.lose),
      after: role === 'chef' ? F.chefAfter : role === 'lieut' ? "Le chef est derrière moi. Bonne chance. Sincèrement." : pick(R, ["Le chef est au fond. Il n'a jamais perdu une partie.", "Tu ne remontes pas ? Moi, à ta place...", "Le coffre est derrière le chef. Il dort dessus, je crois."]),
      money: role === 'chef' ? 140 : role === 'lieut' ? 80 : 50,
      music: role === 'chef' ? 'boss' : 'somnis',
      sight: role === 'chef' ? 0 : role === 'vigile' ? 0 : 3,
    };
    if (role === 'chef') tr.power = 'giant';
    const n = role === 'chef' ? 5 : role === 'lieut' ? 4 : 3;
    Object.defineProperty(tr, 'team', {
      enumerable: true, configurable: true,
      get() {
        const L = lairLevel(id) + (role === 'chef' ? 3 : role === 'lieut' ? 1 : -1);
        if (role === 'chef') return vetTeam(F.types[0], L - 1, n - 2, id + 'chefa').concat(vetTeam(F.types[1], L, 2, id + 'chefb'));
        return vetTeam(F.types[k % F.types.length], L, n, id + role + k);
      },
    });
    return tr;
  }

  /* ---------- Le casino-façade ---------- */
  const SW = [7, 2];   // la machine « hors service »
  const lairId = id => id + '~repaire';
  const _genTownRep = genTown;
  genTown = function (id) {
    const m = _genTownRep(id);
    if (isLair(id) && INT[id + '~casino']) {
      INT[lairId(id)] = { kind: 'repaire', parent: id, name: `Sous-sol du casino · ${TOWNS[id].name}` };
      const b = m.buildings.find(bb => bb.kind === 'casino');
      if (b) b.lair = facOf(id);
    }
    return m;
  };

  const _genIntRep = genInterior;
  genInterior = function (id, def) {
    if (def && def.kind === 'repaire') return genLair(id, def);
    const m = _genIntRep(id, def);
    if (def && def.kind === 'casino' && isLair(def.parent)) {
      const F = FAC[facOf(def.parent)], pid = def.parent;
      // le faux vigile
      const v = mkTrainer(pid, 'vigile', 0);
      m.npcs.push({ kind: 'trainer', x: 8, y: 3, dir: 'left', pal: F.pal(), trainer: v, repVigile: 1 });
      // un habitué a remarqué quelque chose
      const h = m.npcs.find(n => n.x === 6 && n.y === 6); if (h) h.text = F.rumor;
      if (G.flags['rep_open:' + pid]) m.t[SW[1]][SW[0]] = '%';
      m.warps.push({ x: SW[0], y: SW[1], to: lairId(pid), tx: 1, ty: 3, dir: 'down', stairs: 1 });
      m.repFac = facOf(pid);
    }
    return m;
  };

  const _interactRep = interact;
  interact = async function () {
    const m = RT.map;
    if (m && m.sub === 'casino' && m.repFac) {
      const [fx, fy] = facing();
      if (fx === SW[0] && fy === SW[1] && tileAt(fx, fy) === '1' && !RT.npcs.some(n => n.x === fx && n.y === fy)) return lairSwitch(m);
    }
    return _interactRep();
  };
  // parler au vigile avant de l'avoir battu : il ne se laisse pas faire
  async function lairSwitch(m) {
    const pid = m.parent, F = FAC[m.repFac];
    const v = RT.npcs.find(n => n.repVigile);
    if (v && !G.flags[v.trainer.flag]) {
      await say(pick(Math.random, F.vigile), { speaker: 'Vigile' });
      await say("Le vigile te fixe. Sous sa veste, tu aperçois l'insigne de " + F.label + ".");
      const r = await trainerBattle(v, false);
      if (r !== 'win') return;
    }
    await say("La machine affiche « HORS SERVICE », mais elle est encore tiède. Sous le levier, il y a un petit bouton rouge.");
    const r = await ask("Appuyer sur le bouton ?");
    if (r !== 0) return;
    sfx('door');
    m.t[SW[1]][SW[0]] = '%'; G.flags['rep_open:' + pid] = 1;
    buildLayers(m);
    await say("Clac ! La machine glisse sur le côté. Un escalier descend sous le casino.");
  }

  /* ---------- Le repaire ---------- */
  if (typeof MPAL !== 'undefined') MPAL['int:repaire'] = Object.assign({}, typeof getPal === 'function' ? getPal('int:beton') : MPAL.int, { fs: 'repaire', g: '#3a3640', g2: '#2e2b34', g3: '#5a3a5e', tr: '#2a2630', tr2: '#201c26', tr3: '#4a3a52', trk: '#141018' });
  if (typeof FLOORS !== 'undefined') FLOORS.repaire = function (x, P, v) {
    R1(x, 0, 0, 16, 16, P.g);
    R1(x, 0, 15, 16, 1, P.g2); R1(x, 15, 0, 1, 16, P.g2);
    if (v % 3 === 0) { R1(x, 4, 6, 3, 1, P.g2); R1(x, 9, 11, 2, 1, P.g2); }
    if (v % 7 === 1) R1(x, 7, 7, 2, 2, P.g3);
  };

  const LW = 17, LH = 13;
  function lairGrid() {
    const t = []; for (let y = 0; y < LH; y++) t.push(Array(LW).fill('o'));
    for (let x = 0; x < LW; x++) { t[0][x] = 'w'; t[1][x] = 'w'; t[LH - 1][x] = 'w'; }
    for (let y = 0; y < LH; y++) { t[y][0] = 'w'; t[y][LW - 1] = 'w'; }
    for (let y = 2; y <= 8; y++) t[y][5] = 'w';           // couloir de gauche, ouvert en bas
    for (let y = 4; y <= 11; y++) t[y][11] = 'w';         // salle du milieu, ouverte en haut
    for (let x = 7; x <= 9; x++) t[5][x] = 'c';           // bureau des comptes
    for (let y = 4; y <= 6; y++) t[y][15] = 'c';          // caisses
    t[8][12] = 'c'; t[8][15] = 'c'; t[11][12] = 'c'; t[11][15] = 'c';
    t[2][1] = '#';                                        // escalier vers le casino
    return t;
  }
  function genLair(id, def) {
    const pid = def.parent, F = FAC[facOf(pid)] || FAC.eclipse;
    const t = lairGrid();
    const npcs = [];
    const grunt = (x, y, dir, k) => npcs.push({ kind: 'trainer', x, y, dir, pal: F.pal(), trainer: mkTrainer(pid, 'sbire', k) });
    grunt(4, 5, 'left', 0);    // couloir de gauche
    grunt(6, 6, 'down', 1);    // entrée de la salle du milieu
    grunt(10, 6, 'up', 2);     // passage vers la salle du chef
    npcs.push({ kind: 'trainer', x: 14, y: 5, dir: 'left', pal: F.bpal(), trainer: mkTrainer(pid, 'lieut', 0) });
    const chef = mkTrainer(pid, 'chef', 0);
    npcs.push({ kind: 'npc', x: 13, y: 9, dir: 'up', pal: F.bpal(), script: 'repChef', repTown: pid, speaker: (TCLS[chef.cls].n + ' ' + chef.name), wander: 0 });
    npcs.push({ kind: 'npc', x: 13, y: 10, dir: 'down', script: 'repCoffre', repTown: pid, wander: 0, draw: (x, sx, sy) => drawChest(x, sx, sy, !!G.flags['rep_loot:' + pid]) });
    npcs.push({ kind: 'item', x: 2, y: 10, item: 'hypersphere', flag: 'it:' + id + ':0' });
    npcs.push({ kind: 'item', x: 7, y: 3, item: 'superbaume', flag: 'it:' + id + ':1' });
    npcs.push({ kind: 'npc', x: 8, y: 4, dir: 'down', wander: 0, draw: (x, sx, sy) => drawLedger(x, sx, sy), text: () => ledgerText(pid, F) });
    const map = { id, name: def.name, kind: 'int', reg: TOWNS[pid].reg || REGION_OF[pid], pal: 'int:repaire', w: LW, h: LH, t, border: 'w', buildings: [], warps: [], npcs, signs: {}, gates: {}, guards: [], enc: {}, music: 'somnis', outdoor: false, env: 'indoor', parent: pid, sub: 'repaire', repFac: facOf(pid) };
    map.warps.push({ x: 1, y: 2, to: pid + '~casino', tx: SW[0], ty: SW[1] + 1, dir: 'down', stairs: 1 });
    map.entry = [1, 3];
    return map;
  }
  function ledgerText(pid, F) {
    const nm = TOWNS[pid].name;
    if (F === FAC.eclipse) return `Un registre ouvert. « Recettes de ${nm} : versées au fonds du soleil noir. » Plus bas, d'une autre main : « Comme à Cité Néon. Mais en mieux. »`;
    if (F === FAC.racine) return `Un registre couvert de terre. « Casino de ${nm} : 4 foreuses, 12 pelles, 1 Sceau à creuser. » La dernière ligne est soulignée deux fois.`;
    return `Un registre à couverture noire. « Créatures rachetées aux joueurs de ${nm} : voir la cale du navire. » Signé d'un « M » plein de boucles.`;
  }
  function drawChest(x, sx, sy, open) {
    x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(sx + 2, sy + 13, 12, 2);
    x.fillStyle = '#6a3a1e'; x.fillRect(sx + 2, sy + 5, 12, 9);
    x.fillStyle = '#8a5028'; x.fillRect(sx + 2, sy + (open ? 1 : 3), 12, open ? 3 : 4);
    x.fillStyle = '#e0b84a'; x.fillRect(sx + 2, sy + 8, 12, 1); x.fillRect(sx + 7, sy + 7, 2, 3);
    if (open) { x.fillStyle = '#1e1208'; x.fillRect(sx + 3, sy + 4, 10, 2); }
    else if ((RT.frame >> 4) % 4 === 0) { x.fillStyle = '#fff6b0'; x.fillRect(sx + 12, sy + 3, 1, 1); }
  }
  function drawLedger(x, sx, sy) {
    x.fillStyle = '#e8e0c8'; x.fillRect(sx + 3, sy + 6, 10, 7);
    x.fillStyle = '#8a2a2a'; x.fillRect(sx + 7, sy + 6, 2, 7);
    x.fillStyle = '#6a6458'; for (let i = 0; i < 3; i++) { x.fillRect(sx + 4, sy + 8 + i * 2, 2, 1); x.fillRect(sx + 10, sy + 8 + i * 2, 2, 1); }
  }

  SCRIPTS.repChef = async function (n) {
    const pid = n.repTown, F = FAC[facOf(pid)], tr = mkTrainer(pid, 'chef', 0);
    if (G.flags[tr.flag]) return say(F.chefAfter, { speaker: n.speaker });
    const fake = Object.assign({}, n, { trainer: tr });
    const r = await trainerBattle(fake, false);
    if (r !== 'win') return;
    G.flags.repCount = (G.flags.repCount || 0) + 1;
    await say(`Le repaire de ${F.label} à ${TOWNS[pid].name} est démantelé ! Le coffre, derrière, est à toi.`);
  };
  SCRIPTS.repCoffre = async function (n) {
    const pid = n.repTown;
    if (G.flags['rep_loot:' + pid]) return say("Le coffre est vide. Il ne reste qu'un jeton collé au fond.");
    if (!G.flags['rep_done:' + pid]) return say("Un coffre cadenassé, plein à craquer. Le chef du repaire ne te laissera pas l'ouvrir.");
    G.flags['rep_loot:' + pid] = 1;
    const J = 400 + (hashStr(pid) % 5) * 50;
    if (window.CASINO) CASINO.addJetons(J);
    addItem('bonbonmax', 1); addItem('hypersphere', 2); sfx('item');
    await say(`Tu ouvres le coffre : ${J} jetons volés, 2 ${ITEMS.hypersphere.n.replace(/^(\S+)/, '$1s')} et 1 ${ITEMS.bonbonmax.n} !`);
    await say("Les jetons sont ajoutés à ta carte du casino. Personne là-haut ne viendra les réclamer.");
  };

  window.REPAIRES = { lairs, isLair, facOf, lairLevel, mkTrainer, FAC, lairGrid, SW };
})();
