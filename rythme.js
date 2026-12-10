'use strict';
/* ============================================================
   Rythme de l'aventure : dans chaque ville, une arène ou un méchant,
   et des indices pour la suite de l'histoire.
   - villes sans arène : un sbire de la faction qui menace la région
   - chaque ville : un guide qui dit ce qu'il y a ici, où aller ensuite et par où passer,
     plus une rumeur sur la ville suivante
   - en entrant dans une ville : un bandeau « Arène : … » ou « Menace : … »
   ============================================================ */
(function () {
  // faction des méchants selon la région
  const FACTION = {
    solvene: 'racine', brumaire: 'racine', envers: 'racine', avant: 'somnis', reve: 'somnis', neo: 'choeur',
    qt0: 'chaine', qt1: 'chaine', qt2: 'chaine', qt3: 'chaine', qt4: 'chaine', qt5: 'chaine', qt6: 'chaine', qt7: 'chaine', qt8: 'chaine', qt9: 'chaine',
  };
  const NO_VILLAIN = new Set(['t0', 't9', 'p0', 'u9']);   // village de départ, Ligue, souvenirs, sommet final
  const LINES = {
    racine: {
      intro: ["L'Ordre Racine a besoin de ce qui dort sous {T}. Écarte-toi !", "Épine nous a envoyés fouiller {T}. Les Sceaux tomberont, un par un.", "Tu fouines ? Mauvaise idée. L'Ordre Racine n'aime pas les curieux."],
      lose: ["Tch... Le commandant ne va pas aimer ça.", "Battu par un·e gamin·e... Je file avant qu'on me voie.", "D'accord, d'accord ! On lève le camp."],
      after: ["On cherche les fragments des Sceaux. Chaque ville en cache un morceau. Tu ne pourras pas toutes les protéger.", "Nos chefs sont toujours un peu plus loin sur la route. Si tu veux des réponses, avance.", "Épine dit que les Sceaux sont des cicatrices. Qu'il faut les rouvrir pour guérir le monde."],
      threat: "un sbire de l'Ordre Racine rôde près de la place",
    },
    somnis: {
      intro: ["Un soleil noir sur ma cape, tu l'as vu ? L'Ordre Éclipse est déjà partout à {T}.", "Le Zénith se réveillera, que tu le veuilles ou non !"],
      lose: ["Impossible... Le chef va me passer un savon.", "Tu as de la chance. Pour cette fois."],
      after: ["Le chef Aurèle était chercheur, avant. Il dit qu'on lui a tout pris.", "L'Éclipse cherche la Graine. Quand on l'aura, plus personne ne nous arrêtera."],
      threat: "un sbire de l'Ordre Éclipse surveille les rues",
    },
    choeur: {
      intro: ["L'Hiver reviendra. Le Chœur prépare son retour, ici même, à {T}.", "Tu n'as rien à faire ici. Le Chœur chante pour l'Hiver."],
      lose: ["Le chant s'éteint... pour l'instant.", "L'Hiver se souviendra de ton visage."],
      after: ["La Citadelle Zénith... c'est là que l'Hiver attend. Mais tu n'iras jamais si loin.", "Chaque ville du Nouveau Monde a son prêtre. Nous sommes plus nombreux que tu ne crois."],
      threat: "un prêtre du Chœur de l'Hiver prêche sur la place",
    },
    chaine: {
      intro: ["La Chaîne achète tout ce qui a des bras. Et des Éclos. Ici, à {T}, les affaires sont bonnes.", "Tu cherches les ennuis ? La Chaîne en vend aussi."],
      lose: ["Tu vas le regretter. L'armateur Morne a le bras long.", "Bon, bon... je change de quartier."],
      after: ["Morne tient le port de Braise-Port. Ses bateaux font le tour des Quatre Terres.", "Une vente se prépare quelque part. Je ne te dirai pas où. ... Bon, cherche du côté des ports."],
      threat: "un homme de la Chaîne recrute près de la place",
    },
  };
  const walkable = c => c != null && !SOLID.has(c) && c !== '~' && c !== '"' && c !== '=' && c !== 'D' && c !== 'x';
  const nameOf = id => (TOWNS[id] && TOWNS[id].name) || (ROUTES[id] && ROUTES[id].name) || (MAPS[id] && MAPS[id].name) || id;
  const gymOfTown = id => GYMS.findIndex(g => g.town === id);

  // cases libres accessibles, triées par distance au panneau (ou au centre)
  function freeSpots(m) {
    const used = new Set(m.npcs.filter(n => n.x != null).map(n => n.x + ',' + n.y));
    for (const w of m.warps) for (let dy = -1; dy <= 1; dy++) used.add(w.x + ',' + (w.y + dy));
    for (const b of m.buildings) if (b.door) for (let dy = 0; dy <= 2; dy++) used.add(b.door[0] + ',' + (b.door[1] + dy));
    let start = null;
    for (const s of ['s', 'n', 'w', 'e']) { const g = m.gates[s]; if (g) { start = s === 'n' ? [g.p, 0] : s === 's' ? [g.p, m.h - 1] : s === 'w' ? [0, g.p] : [m.w - 1, g.p]; break; } }
    if (!start) { const b = m.buildings.find(bb => bb.door); if (b) start = [b.door[0], b.door[1] + 1]; }
    if (!start) return [];
    const seen = new Set([start.join(',')]), q = [start], reach = [];
    const ok = (x, y) => x >= 0 && y >= 0 && x < m.w && y < m.h && !SOLID.has(m.t[y][x]) && m.t[y][x] !== '~';
    const npcCell = new Set(m.npcs.filter(n => n.x != null && !n.wander).map(n => n.x + ',' + n.y));   // un PNJ fixe peut couper un passage
    while (q.length) { const [x, y] = q.shift(); reach.push([x, y]);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, k = nx + ',' + ny; if (!seen.has(k) && ok(nx, ny) && !npcCell.has(k)) { seen.add(k); q.push([nx, ny]); } } }
    const sk = Object.keys(m.signs || {})[0], anchor = sk ? sk.split(',').map(Number) : [m.w >> 1, m.h >> 1];
    return reach.filter(([x, y]) => walkable(m.t[y][x]) && !used.has(x + ',' + y) && x > 1 && y > 1 && x < m.w - 2 && y < m.h - 2
      // pas dans un couloir d'une case : au moins 3 voisins praticables
      && [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => ok(x + dx, y + dy)).length >= 3)
      .sort((a, b) => (Math.abs(a[0] - anchor[0]) + Math.abs(a[1] - anchor[1])) - (Math.abs(b[0] - anchor[0]) + Math.abs(b[1] - anchor[1])));
  }
  function regionLevel(id) {
    const rk = REGION_OF[id], R = REGIONS[rk]; if (!R) return null;
    const i = R.chain.indexOf(id);
    for (const j of [i + 1, i - 1, i + 2, i - 2]) { const r = R.chain[j]; if (r && ROUTES[r]) { try { const rm = getMap(r); if (rm && rm.enc && (rm.enc.grass || rm.enc.cave)) return rm.enc; } catch (e) { } } }
    return null;
  }
  function addVillain(m, id, spots) {
    const rk = REGION_OF[id], fk = FACTION[rk]; if (!fk || NO_VILLAIN.has(id) || gymOfTown(id) >= 0) return;
    if (m.npcs.some(n => n.story)) return;   // l'histoire y place déjà un adversaire
    const enc = regionLevel(id); if (!enc) return;
    const R = rng(hashStr(id + ':mechant')), L = LINES[fk], tn = TOWNS[id].name;
    const p = spots.find(([x, y]) => Math.abs(x - spots[0][0]) + Math.abs(y - spots[0][1]) >= 3) || spots[1]; if (!p) return;
    const tr = trainerNPC(R, fk, encTeam(R, enc, fk, 3));
    tr.x = p[0]; tr.y = p[1]; tr.dir = 'down'; tr.pal = PALS[fk] || tr.pal; tr.villain = 1;
    Object.assign(tr.trainer, { sight: 3, flag: 'vil:' + id, intro: pick(R, L.intro).replace('{T}', tn), lose: pick(R, L.lose), after: pick(R, L.after), money: TCLS[fk].m * 2 });
    m.npcs.push(tr); m.villain = { flag: 'vil:' + id, fk };
  }
  function addGuide(m, id, spots) {
    const p = spots[0]; if (!p) return;
    m.npcs.push({ kind: 'npc', x: p[0], y: p[1], dir: 'down', pal: { h: '#6a4a2a', s: '#f2c9a0', c: '#e9c43a', p: '#3a4a6a', hat: '#c4553e' }, script: 'guide', speaker: 'Guide', data: id });
  }
  const _getMapR = getMap;
  getMap = function (id) {
    const m = _getMapR(id);
    if (m && TOWNS[id] && !m._rythme && m.kind !== 'int') {
      m._rythme = 1;
      try { const s = freeSpots(m); if (s.length) { addGuide(m, id, s); addVillain(m, id, s.slice(1)); } } catch (e) { console.warn('rythme', id, e); }
    }
    return m;
  };

  /* ---------- Ce que dit le guide ---------- */
  function hereInfo(id) {
    const gi = gymOfTown(id), m = getMap(id);
    if (gi >= 0) { const g = GYMS[gi];
      return G.badges[gi] ? `Ici, l'arène de ${g.leader}. Tu as déjà son ${g.badge} : la ville est fière de toi.`
        : `Ici, l'arène de ${g.leader}, type ${TN[g.type]}. Les types ${strongAgainst(g.type).map(x => TN[x]).join(', ')} sont efficaces contre elle.`; }
    if (m.villain) { const L = LINES[m.villain.fk];
      return G.flags[m.villain.flag] ? `Grâce à toi, la menace a quitté ${TOWNS[id].name}. Les gens ressortent dans les rues.` : `Fais attention : ${L.threat}. Il prépare un mauvais coup.`; }
    const st = m.npcs.find(n => n.story && n.trainer && !G.flags[n.trainer.flag] && visibleNpc(n));
    if (st) return `Quelqu'un t'attend ici : ${trLabel(st.trainer)}. Prépare ton équipe avant d'aller le voir.`;
    if (id === 't0') return "Bourg-Aurore, là où tout commence. Le labo du Prof. Sauge est juste ici.";
    if (id === 't9') return "La Tour du Zénith : la Ligue t'y attend quand tu auras les huit badges.";
    return `${TOWNS[id].name} est calme pour l'instant.`;
  }
  function currentGoal(id) {
    const rk = REGION_OF[id];
    try { return (MAIN_REG[rk] ? gpsGoal() : gpsLocalGoal(rk, id)) || null; } catch (e) { return null; }
  }
  function pathTo(from, goalMap) {
    if (!goalMap) return '';
    if (goalMap === from) return "C'est ici même, à " + nameOf(from) + '.';
    const ra = REGION_OF[from], rb = REGION_OF[goalMap];
    if (ra !== rb) return `C'est loin d'ici : ${REGIONS[rb] ? REGIONS[rb].name : nameOf(goalMap)}, à ${nameOf(goalMap)}.`;
    const ch = REGIONS[ra].chain, i = ch.indexOf(from), j = ch.indexOf(goalMap);
    if (i < 0 || j < 0) return `Rends-toi à ${nameOf(goalMap)}.`;
    const step = j > i ? 1 : -1, seq = [];
    for (let k = i + step; k !== j + step && seq.length < 4; k += step) seq.push(nameOf(ch[k]));
    const n = Math.abs(j - i);
    return `Chemin : ${seq.join(' → ')}${n > 4 ? ' → …' : ''} (${n} étape${n > 1 ? 's' : ''}).`;
  }
  function rumourNext(id) {
    const rk = REGION_OF[id], ch = REGIONS[rk] && REGIONS[rk].chain; if (!ch) return null;
    const i = ch.indexOf(id);
    for (let k = i + 1; k < ch.length; k++) { const nid = ch[k]; if (!TOWNS[nid]) continue;
      const gi = gymOfTown(nid);
      if (gi >= 0 && !G.badges[gi]) return `On raconte qu'à ${TOWNS[nid].name}, ${GYMS[gi].leader} entraîne ses créatures ${TN[GYMS[gi].type]} jour et nuit.`;
      const nm = getMap(nid); if (nm.villain && !G.flags[nm.villain.flag]) return `Des voyageurs disent qu'à ${TOWNS[nid].name}, ${LINES[nm.villain.fk].threat}.`;
      return `Plus loin, ${TOWNS[nid].name} t'attend. On dit que c'est une belle étape.`; }
    return null;
  }
  SCRIPTS.guide = async function (n) {
    const id = n.data;
    await say(hereInfo(id), { speaker: 'Guide' });
    const g = currentGoal(id);
    if (g && g.txt) { await say('Prochaine étape : ' + g.txt, { speaker: 'Guide' }); const p = pathTo(id, g.map); if (p) await say(p, { speaker: 'Guide' }); }
    const r = rumourNext(id); if (r) await say(r, { speaker: 'Guide' });
  };

  /* ---------- Chaque arène fait avancer l'histoire ---------- */
  // après le badge, le champion partage ce qu'il sait de la menace, puis la prochaine étape s'affiche
  const GYM_STORY = [
    "Les racines sous Clairsemis tremblent depuis des semaines. Le Sceau du Pré faiblit, et des gens en noir rôdent dans les bois. Ouvre l'œil.",
    "Dans la roche de Mousselande, j'ai trouvé des éclats de Sceau. Quelqu'un les arrache, un par un. Le Passeur des Coutures en sait sûrement plus que moi.",
    "Mes filets ramènent des choses étranges : des racines qui brillent, venues de l'autre côté de la mer. Éclosia souffre, elle aussi.",
    "La nuit dernière, toute la ville a perdu le courant. Ce n'était pas une panne. On aurait dit que quelque chose aspirait l'énergie du sol.",
    "Ces sbires au soleil noir parlaient d'éveiller le Zénith. Si c'est vrai, la Tour du Zénith sera leur prochaine cible.",
    "Les mirages du désert montrent parfois l'autre continent. Hier, j'y ai vu une Graine immense, qui battait comme un cœur.",
    "Sous la glace de Givrecime dort un fragment de Sceau. Je l'ai entendu craquer. Il ne tiendra pas éternellement.",
    "Les dragons volent bas depuis des jours. Ils sentent la Triade s'agiter. La Tour du Zénith t'attend : montre à la Ligue ce que tu as appris.",
    "Bienvenue à Éclosia. Ici, tout tourne grâce à la sève de la Graine-Monde. Ceux qui veulent la couper le savent très bien.",
    "Ce pétale vient de la Graine-Monde. Il y en a six. On dit qu'ensemble, ils ouvrent le chemin du Cœur de la Graine.",
    "Valmont a tenu bon, mais ce n'était qu'un début. L'Ordre Racine veut le Cœur de la Graine. Les pétales en sont la clé.",
    "Des dresseurs d'ici ont rejoint l'Ordre Racine. Ils disent que la Graine nous a pris quelque chose. Je ne sais plus quoi penser.",
    "Les érables ont rougi la nuit de la Germination. Ils se souviennent. Ce qui se prépare plus au nord les fait encore trembler.",
    "La Pr Ysée dit que la Graine rêve, elle aussi. Et que ses rêves deviennent agités. Garde la tête froide.",
    "Les courants changent de sens depuis une semaine. On dirait que quelque chose tire la mer vers le cœur du continent.",
    "Tu as réuni les pétales. Le chemin du Cœur de la Graine s'ouvre. Ceux qui l'attendent là-bas ne te feront pas de cadeau.",
    "L'An 31... Le monde a brûlé parce que personne n'a arrêté l'Hiver à temps. Toi, tu viens d'avant. Tu peux encore peser dans la balance.",
    "Les Cendrés racontent qu'une Reine d'Hiver dort sous la Nécropole. Certains disent que c'est elle qui a éteint le soleil.",
    "Les derniers bateaux du port emmènent les Éclos vers le nord. Quelqu'un les traque. Je crois que c'est le Chœur.",
    "Les fleurs de la Verrière poussent encore, malgré la cendre. Elles se tournent toutes vers la Nécropole, comme si quelqu'un les appelait.",
    "Mes relevés pointent tous vers la même chose : l'Hiver n'est pas une catastrophe naturelle. Quelqu'un l'a provoqué.",
    "Le Cratère Lisière porte encore la marque de ceux qui ont fait ça. L'emblème du Chœur, gravé dans la roche fondue.",
    "L'Observatoire capte un battement sous la Nécropole. La Reine d'Hiver est vivante. Et elle souffre.",
    "Tu as tous les badges de l'An 31. La Nécropole s'ouvre. Descends jusqu'à son cœur : la Reine d'Hiver t'attend.",
    "Verdeval est une des Terres voisines, détachées par la Couture. Le Sceau du Pré les tient encore attachées. Il faut le protéger.",
    "Le vent de Pré-Lumière porte des voix étrangères. Quelqu'un cherche les fragments des Sceaux, Terre après Terre.",
    "Le Sceau de l'Écume est gardé par Odile, à Île-Basse. Des gens de la Chaîne lui tournent autour. Ne tarde pas.",
    "Les récifs d'Azurie se souviennent de la nuit où la mer a tout englouti. Certains ne l'ont jamais pardonné.",
    "Ferrhaven forge des chaînes, au sens propre. L'armateur Morne en commande par tonnes. On devine pourquoi.",
    "Le Sceau du Rouage est à Dunelis. Le désert l'a presque enterré. Et la Chaîne creuse déjà.",
    "Le lac reflète l'autre côté de la Couture. Un jour, les Terres voisines se recolleront. Ou se déchireront pour de bon.",
    "Seize badges. Les Terres voisines te font confiance. La Ligue de la Tour du Zénith t'attend.",
  ];
  function nextStepText() {
    const m = RT.map, cur = m ? (m.kind === 'int' ? m.parent : m.id) : null, g = cur ? currentGoal(cur) : null;
    return g && g.txt ? 'Prochaine étape : ' + g.txt : null;
  }
  const _postR = postTrainer;
  postTrainer = async function (n, tr) {
    const r = await _postR(n, tr);
    if (tr && tr.leader != null && GYM_STORY[tr.leader]) {
      await say(GYM_STORY[tr.leader], { speaker: GYMS[tr.leader].leader });
      const t = nextStepText(); if (t) { sfx('item'); await say(t, { speaker: 'Chronique' }); }
    } else if (n && n.villain) {
      const t = nextStepText(); if (t) await say("Puisque tu insistes... " + t.replace('Prochaine étape : ', ''), { speaker: trLabel(tr) });
    }
    return r;
  };

  /* ---------- Chaque ville fait avancer l'histoire ---------- */
  // villes sans scène : à la première visite, un habitant raconte où en est la menace et vers qui aller
  const MALE = ['Épine', 'Dorn', 'Vex'];
  function townScene(id) {
    const rk = REGION_OF[id], f = typeof FRAG_BY_REG !== 'undefined' ? FRAG_BY_REG[rk] : null, m = getMap(id), L = [];
    if (f) {
      const done = typeof fragDone === 'function' && fragDone(f.i);
      const ag = f.agent && STORY_TRAINERS[f.agent];
      if (ag && !G.flags['st_' + f.agent] && !done) { const il = MALE.includes(ag.name) ? 'il' : 'elle'; L.push(`${ag.name} est passé${il === 'il' ? '' : 'e'} par ${TOWNS[id].name} avec sa bande. ${il[0].toUpperCase() + il.slice(1)} cherchait le ${f.sceau}, puis ${il} est reparti${il === 'il' ? '' : 'e'} vers ${TOWNS[f.agentTown].name}.`); }
      else if (!done) L.push(`${f.keeper} garde le ${f.sceau}, à ${TOWNS[f.last].name}. Ces derniers temps, des inconnus posent beaucoup de questions sur cet endroit.`);
      else L.push(`Depuis que le ${f.sceau} est en sécurité, ${f.land} respire enfin. On parle de toi dans toutes les maisons.`);
    } else if (rk === 'neo') {
      L.push("Le Chœur de l'Hiver prêche dans toutes les villes du Nouveau Monde. Ils disent que l'Hiver attend son heure à la Citadelle Zénith.");
    } else return null;
    if (m.villain && !G.flags[m.villain.flag]) L.push("Un de leurs hommes traîne encore sur la place. Chasse-le, il lâchera peut-être ce qu'ils préparent.");
    return L;
  }
  if (typeof MAP_EVENTS !== 'undefined') {
    const install = () => { for (const id of Object.keys(TOWNS)) {
      const rk = REGION_OF[id]; if (!(rk && (rk.startsWith('qt') || rk === 'neo')) || MAP_EVENTS[id] || TOWNS[id].gym != null) continue;
      MAP_EVENTS[id] = { flag: 'rc_' + id, mine: 1, cond: () => { if (!G) return false; const m = getMap(id); return !m.npcs.some(n => n.story) && !!townScene(id); }, async run() {
        const L = townScene(id); if (!L) return;
        for (const l of L) await say(l, { speaker: 'Habitant·e' });
        const t = nextStepText(); if (t) await say(t, { speaker: 'Chronique' });
      } };
    } };
    if (document.readyState === 'complete') setTimeout(install, 0); else addEventListener('load', () => setTimeout(install, 0));
  }

  /* ---------- Bandeau à l'entrée d'une ville ---------- */
  const _enterR = enterMap;
  enterMap = async function (id, ...rest) {
    const prev = RT.map ? (RT.map.kind === 'int' ? RT.map.parent : RT.map.id) : null;
    const r = await _enterR(id, ...rest);
    if (TOWNS[id] && prev !== id && G) {
      const gi = gymOfTown(id), m = getMap(id);
      let t = null;
      if (gi >= 0 && !G.badges[gi]) t = `Arène : ${GYMS[gi].leader} (${TN[GYMS[gi].type]})`;
      else if (m.villain && !G.flags[m.villain.flag]) t = 'Menace en ville !';
      else { const st = m.npcs.find(n => n.story && n.trainer && !G.flags[n.trainer.flag] && visibleNpc(n)); if (st) t = 'Adversaire : ' + trLabel(st.trainer); }
      if (t) setTimeout(() => { if (RT.map === m && typeof toast === 'function') toast(t, 2400); }, 2500);
    }
    return r;
  };
})();
