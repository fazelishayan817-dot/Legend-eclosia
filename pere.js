'use strict';
/* ============================================================
   Le père (après l'histoire principale)
   Ton père a été Maître de la Ligue de Creaturia à vingt et un ans (An -20).
   La veille de la vague (An 0), il est parti à Nacre voir son ami Aurèle, et n'est jamais revenu.
   1. Maman en parle enfin, une fois l'histoire terminée.
   2. Par le Chronoportail (An 0) ou la Faille de Nacre, on le rencontre à Nacre, la veille de la vague.
   3. Un combat, des adieux, puis Maman, à Bourg-Aurore.
   ============================================================ */
(function () {
  const PAL_PERE = { h: '#3a2a22', s: '#f0c8a0', c: '#2a3a6a', p: '#2f3a48', hat: '#a3255a' };

  /* ---------- 1. et 3. Maman ---------- */
  if (typeof MOM_SCENES !== 'undefined') {
    MOM_SCENES.push(
      { id: 'pere1', cond: () => !!G.flags.mom2 && !!G.flags.ending, pages: () => [
        FACE('Maman', "Je t'ai dit que tu regardais les choses comme ton père. Je ne t'ai jamais vraiment parlé de lui."),
        FACE('Maman', "Avant d'être ton père, il a été Maître de la Ligue de Creaturia. À vingt et un ans, comme toi aujourd'hui. Il n'aimait pas en parler."),
        FACE('Maman', "La veille de la vague, il est parti à Nacre voir son vieil ami Aurèle. Il a dit qu'il serait rentré pour le petit-déjeuner."),
        FACE('Maman', "Il n'est jamais revenu. On n'a rien retrouvé. Ni lui, ni ses Éclos."),
        FACE('Maman', "On dit que la Faille du Mont Éveil ouvre sur toutes les années. L'An 0, à Nacre... Non. Oublie ce que j'ai dit. ... Fais attention à toi."),
      ] },
      { id: 'pere3', cond: () => !!G.flags.pereDone, pages: () => [
        FACE('Maman', "Tu es allé·e le voir. Ne dis rien, ça se voit sur ton visage."),
        FACE('Maman', "Il est parti cette nuit-là sans rien m'expliquer. Je lui en ai voulu pendant dix ans."),
        { pic: 'village', t: "Tu lui racontes la falaise, la mer qui gronde, et ce qu'il t'a demandé de lui dire." },
        FACE('Maman', "« Je n'ai pas eu peur. » ... C'est bien lui. Il disait déjà ça à Creaturia, avant chaque combat."),
        FACE('Maman', "Merci de me l'avoir ramené. Un peu. Viens, je fais du thé. Beaucoup trop, comme d'habitude."),
      ], gift: ['bonbonmax', 3] },
    );
  }

  /* ---------- 2. Nacre, la veille de la vague ---------- */
  function spotNear(m, tx, ty) {
    const ok = (x, y) => x > 0 && y > 0 && x < m.w - 1 && y < m.h - 1 && !SOLID.has(m.t[y][x]) && m.t[y][x] !== '~' && m.t[y][x] !== '"';
    const busy = new Set(m.npcs.filter(n => n.x != null).map(n => n.x + ',' + n.y));
    for (const w of m.warps) busy.add(w.x + ',' + w.y);
    let best = null, bd = 1e9;
    for (let y = 1; y < m.h - 1; y++) for (let x = 1; x < m.w - 1; x++) {
      if (!ok(x, y) || busy.has(x + ',' + y) || (x === 13 && y === 12)) continue;
      const free = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => ok(x + dx, y + dy)).length;
      const d = Math.abs(x - tx) + Math.abs(y - ty); if (free >= 3 && d < bd) { bd = d; best = [x, y]; }
    }
    return best;
  }
  const _getMapP = getMap;
  getMap = function (id) {
    const m = _getMapP(id);
    if (id === 'x0' && m && !m._pere) {
      m._pere = 1;
      const p = spotNear(m, 13, 9);
      if (p) m.npcs.push({ kind: 'npc', x: p[0], y: p[1], dir: 'down', pal: PAL_PERE, script: 'pere', speaker: 'Voyageur', cond: () => !!G.flags.pere1 && !G.flags.pereDone });
    }
    return m;
  };
  function pereTeam() {
    const top = Math.max(1, ...G.party.map(c => c.lvl || c.level || 1));
    const lvl = Math.max(50, Math.min(100, top + 2));
    // l'équipe de Creaturia, vingt ans plus tard : feu, eau, flore, foudre, vent, roc
    return ['feu', 'eau', 'flore', 'foudre', 'vent', 'roc'].map((t, i) => vetTeam(t, lvl - (i < 5 ? 1 : 0), 1, 'pere:' + t)[0]);
  }
  SCRIPTS.pere = async function (n) {
    const V = 'Voyageur';
    await say("Tiens. Tu n'es pas d'ici, toi. Tu as le regard de quelqu'un qui revient de très loin.", { speaker: V });
    await say("Je suis venu voir un vieil ami, Aurèle. Et la mer. Elle me parle depuis des semaines, comme autrefois, à Creaturia.", { speaker: V });
    await say("Là-bas, un astronome m'a dit un jour que la mer avalerait des îles entières. Je ne l'ai pas cru. Ce soir, je le crois.", { speaker: V });
    await say("Tes Éclos te suivent sans hésiter. Montre-moi ce que vous valez. J'ai besoin de savoir que quelqu'un pourra prendre la relève.", { speaker: V });
    const tr = { cls: 'maitre', name: 'de Creaturia', team: pereTeam(), intro: '', lose: "Voilà. C'est tout ce que je voulais savoir.", money: 0, music: 'boss', noLoss: true };
    playMusic('boss');
    const res = await runBattle({ kind: 'trainer', foes: buildTeam(tr), trainer: Object.assign({ pal: n.pal }, tr), env: envHere(), music: 'boss', noLoss: true });
    playMusic(mapMusic(RT.map));
    if (res !== 'win') { if (res === 'lose') healAll(); return say("Pas encore, hein. Reviens quand tu veux. Je ne bouge pas d'ici avant demain.", { speaker: V }); }
    await say("... Tu te bats comme... Non. C'est impossible.", { speaker: V });
    await say("Tu regardes les choses longtemps avant de répondre. Mon enfant fait ça. Onze ans, et déjà la même manie.", { speaker: V });
    await say("Écoute. Demain, la vague viendra. Je vais aller au bord de la Couture, là où la mer s'ouvre. Si je la retiens, même un peu, moins de gens se noieront.", { speaker: 'Ton père' });
    await say("Je ne reviendrai sans doute pas. Alors si un jour tu croises, à Bourg-Aurore, une femme qui fait trop de thé et pose trop peu de questions...", { speaker: 'Ton père' });
    await say("... dis-lui que je n'ai pas eu peur.", { speaker: 'Ton père' });
    await story([{ pic: 'past', t: "Il te serre la main, longtemps. Puis il s'éloigne vers les falaises, où la mer commence à gronder." }]);
    G.flags.pereDone = 1; sfx('badge');
    await say("Retourne voir ta mère, à Bourg-Aurore.", { speaker: 'Chronique' });
    refreshNpcs(); saveGame(true);
  };

  /* ---------- Objectif affiché pendant la quête ---------- */
  const _goalP = gpsGoal;
  gpsGoal = function () {
    const g = _goalP();
    if (!G || !G.flags.ending || !G.flags.pere1 || G.flags.pere3) return g;
    if (g && g.txt && !/^Libre/.test(g.txt) && !G.flags.newWorld) return g;   // l'histoire passe d'abord
    if (!G.flags.pereDone) return { map: 'u9', txt: "Ton père : au Mont Éveil, la Faille du Temps mène à l'An 0. Nacre, la veille de la vague.", npc: 'chrono' };
    return { map: 't0', txt: "Ton père : rentre à Bourg-Aurore et parle à ta mère.", door: 'home' };
  };
})();
