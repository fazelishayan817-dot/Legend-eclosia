'use strict';
/* ============================================================
   ÉCLOSIA — ACTIVITÉS ET CONFORT
   Pension et œufs, rencontres selon l'heure, défis du jour,
   succès, Tour des Échos, pêche, sauvegarde exportable,
   options étendues, accessibilité, jeu hors ligne.
   ============================================================ */

(function extrasCss() {
  const st = document.createElement('style');
  st.textContent = `
  #ui .sdet { font-size: calc(var(--px) * 6.2); line-height: 1.35; padding: calc(var(--px) * 2); overflow: auto; }
  #ui .sdet b { color: #f2c14e; margin-right: calc(var(--px) * 2); }
  #ui .sdet .sdd { opacity: .8; font-size: calc(var(--px) * 5.6); margin-bottom: calc(var(--px) * 2); }
  #ui .hud.wx { display: flex; align-items: center; justify-content: center; background: rgba(20, 30, 50, .78); color: #e8f0ff; border-radius: calc(var(--px) * 2); }
  #ui .hud.wx small { font-size: calc(var(--px) * 5.5); }
  #ui .actl { font-size: calc(var(--px) * 6.4); line-height: 1.4; padding: calc(var(--px) * 3); overflow: auto; height: 82%; }
  #ui .actl .ok { color: #8fd28f; } #ui .actl .no { opacity: .55; }
  .savebox { position: fixed; inset: 6% 6%; z-index: 9999; background: #10131c; color: #eef; border: 2px solid #f2c14e; border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 10px; font: 15px/1.4 system-ui, sans-serif; }
  .savebox textarea { flex: 1; width: 100%; font: 12px monospace; background: #050608; color: #cfe; border: 1px solid #445; border-radius: 6px; padding: 8px; }
  .savebox .row { display: flex; gap: 10px; flex-wrap: wrap; }
  .savebox button { font: 15px system-ui, sans-serif; padding: 8px 14px; border-radius: 6px; border: 0; background: #f2c14e; color: #111; cursor: pointer; }
  .savebox button.sec { background: #334; color: #eef; }
  body.hicontrast #ui .dlg, body.hicontrast #ui .btext, body.hicontrast #ui .menu, body.hicontrast #ui .panel { background: #000 !important; color: #fff !important; border-color: #fff !important; }
  body.hicontrast #ui .mi.sel { background: #ffe14d !important; color: #000 !important; }
  body.hicontrast #ui .hud { background: #000 !important; color: #fff !important; outline: 2px solid #fff; }`;
  document.head.appendChild(st);
})();

/* ---------- Petits outils ---------- */
function exState() {
  if (!G) return null;
  G.pension = G.pension || { a: null, b: null, steps: 0 };
  G.eggs = G.eggs || [];
  G.stats = G.stats || { caught: 0, wins: 0, trainers: 0, hatched: 0, fished: 0, dailies: 0, shinies: 0, evolved: 0 };
  G.ach = G.ach || {};
  G.tower = G.tower || { best: 0, cur: 0 };
  return G;
}
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const lineBase = sp => { let s = SP[sp]; while (s && s.prev && SP[s.prev]) s = SP[s.prev]; return s ? s.id : sp; };
const maxPartyLvl = () => Math.max(1, ...G.party.map(m => m.lvl));
function bestEggBase(a, b) { return lineBase(Math.random() < 0.5 ? a.sp : b.sp); }

/* ============================================================
   PENSION ET ŒUFS
   Deux créatures de la même lignée ou d'un type commun peuvent
   pondre un œuf en marchant. L'œuf éclôt après un nombre de pas.
   ============================================================ */
const EGG_STEPS = 1200, EGG_MAX = 3;
function pensionCompat(a, b) {
  if (!a || !b) return 0;
  if (lineBase(a.sp) === lineBase(b.sp)) return 2;
  return SP[a.sp].types.some(t => SP[b.sp].types.includes(t)) ? 1 : 0;
}
function makeEgg(a, b) {
  const sp = bestEggBase(a, b), iv = {};
  const inherit = STATK.slice().sort(() => Math.random() - 0.5).slice(0, 3);
  for (const k of STATK) iv[k] = inherit.includes(k) ? (Math.random() < 0.5 ? a : b).iv[k] : rnd(0, 31);
  const par = Math.random() < 0.5 ? a : b;
  const nat = Math.random() < 0.5 ? (natureOf(par), par.nat) : null;
  return { sp, iv, nat, shiny: Math.random() < 1 / 256, steps: EGG_STEPS };
}
async function hatchEgg(e) {
  const m = makeMon(e.sp, 5, { shiny: e.shiny, nat: e.nat != null ? e.nat : undefined });
  m.iv = e.iv; m.hp = maxHp(m); m.ami = 120;
  exState().stats.hatched++;
  if (m.shiny) G.stats.shinies++;
  sfx('evolve');
  await say(`Hein ? L'œuf bouge... Un ${SP[m.sp].n} vient d'éclore !${m.shiny ? ' Il brille étrangement !' : ''}`);
  const toBox = giveMon(m);
  if (toBox) await say(`${SP[m.sp].n} est envoyé dans la boîte du PC.`);
  checkAchievements();
}
function stepExtras() {
  if (!exState() || !G.flags.starter) return;
  const P = G.pension;
  if (P.a && P.b) {
    P.steps++;
    if (P.steps >= 256) {
      P.steps = 0;
      const c = pensionCompat(P.a, P.b);
      if (c && G.eggs.length < EGG_MAX && Math.random() < (c === 2 ? 0.7 : 0.4)) { G.eggs.push(makeEgg(P.a, P.b)); toast('La Pension a un œuf pour toi !', 1800); }
    }
  }
  for (const e of G.eggs) if (e.ready !== true) { e.steps--; if (e.steps <= 0) e.ready = true; }
  const ready = G.eggs.filter(e => e.ready);
  if (ready.length && !RT.busy) {
    G.eggs = G.eggs.filter(e => !e.ready);
    run(async () => { for (const e of ready) await hatchEgg(e); });
  }
  G._amiSteps = (G._amiSteps || 0) + 1;
  if (G._amiSteps >= 200) { G._amiSteps = 0; G.party.forEach(m => addAmi(m, 1)); }
}
const _onArriveEx = onArrive;
onArrive = function () { try { stepExtras(); } catch (e) { console.error(e); } return _onArriveEx(); };

async function pensionScreen() {
  exState();
  const P = G.pension;
  while (true) {
    const slot = m => m ? `${monName(m)} N.${m.lvl}` : 'vide';
    const c = pensionCompat(P.a, P.b);
    const mood = !P.a || !P.b ? 'Confie-moi deux créatures.' : c === 2 ? "Ils s'entendent à merveille." : c === 1 ? "Ils s'entendent bien." : "Ils s'ignorent un peu.";
    const items = [
      { label: 'Place 1', right: slot(P.a) },
      { label: 'Place 2', right: slot(P.b) },
      { label: 'Œufs en couveuse', right: G.eggs.length ? G.eggs.map(e => Math.ceil(Math.max(0, e.steps) / 10) * 10 + ' pas').join(', ') : 'aucun' },
      { label: 'Retour' },
    ];
    const r = await menu(items, { x: 20, y: 30, w: 200, title: 'Pension — ' + mood });
    if (r < 0 || r === 3) return;
    if (r === 2) { await say(G.eggs.length ? "Les œufs éclosent en marchant. Le nombre de pas restant est indiqué à côté." : "Aucun œuf pour l'instant. Deux créatures compatibles finissent par en pondre un en marchant."); continue; }
    const key = r === 0 ? 'a' : 'b';
    if (P[key]) {
      if (G.party.length >= 6) { await say("Ton équipe est pleine."); continue; }
      const m = P[key]; P[key] = null; G.party.push(m); await say(`Tu récupères ${monName(m)}.`); continue;
    }
    if (G.party.length <= 1) { await say("Garde au moins une créature avec toi."); continue; }
    const i = await partyScreen({ mode: 'pick', title: 'Confier quelle créature ?' });
    if (i < 0) continue;
    if (G.party.filter((m, j) => j !== i && m.hp > 0).length < 1) { await say("Garde au moins une créature en forme avec toi."); continue; }
    const m = G.party.splice(i, 1)[0]; healMon(m); P[key] = m;
    await say(`${monName(m)} est confié à la Pension.`);
  }
}

/* ============================================================
   RENCONTRES SELON L'HEURE
   La nuit, les créatures Ombre, Esprit et Toxine sortent plus ;
   le jour, ce sont les créatures Lumière, Flore et Vent.
   ============================================================ */
const TOD_FAV = { night: ['ombre', 'esprit', 'toxine'], evening: ['ombre', 'feu'], morning: ['lumiere', 'vent'], day: ['lumiere', 'flore', 'vent'] };
const _wildBattleEx = wildBattle;
wildBattle = function (sp, lvl) {
  try {
    const m = RT.map, fav = TOD_FAV[timeOfDay()] || [];
    if (m && Math.random() < 0.3 && !SP[sp].types.some(t => fav.includes(t))) {
      const tables = [];
      const add = t => { if (Array.isArray(t)) tables.push(...t); };
      const EN = m.encAt && RT.P ? m.encAt(RT.P.x, RT.P.y) : m.enc;
      if (EN) { add(EN.grass); add(EN.water); add(EN.cave); }
      const night = timeOfDay() === 'night';
      const cand = tables.filter(e => !e[4] || (e[4] === 'n') === night).map(e => e[0]).filter(id => SP[id] && SP[id].types.some(t => fav.includes(t)));
      if (cand.length) sp = cand[Math.floor(Math.random() * cand.length)];
    }
  } catch (e) { console.error(e); }
  return _wildBattleEx(sp, lvl);
};

/* ============================================================
   SUIVI DES COMBATS (défis, succès)
   ============================================================ */
const _runBattleEx = runBattle;
runBattle = async function (opts) {
  const foes = (opts.foes || []).slice();
  const res = await _runBattleEx(opts);
  try {
    exState();
    if (res === 'caught') { G.stats.caught++; const f = foes.find(m => G.party.includes(m) || G.box.includes(m)); if (f && f.shiny) G.stats.shinies++; dailyProgress('capture', f); }
    if (res === 'win') { G.stats.wins++; if (opts.kind === 'trainer') { G.stats.trainers++; dailyProgress('trainer'); } }
    if (res === 'win' || res === 'caught') foes.filter(m => m.hp <= 0).forEach(m => dailyProgress('ko', m));
    checkAchievements();
  } catch (e) { console.error(e); }
  return res;
};
const _evolveSceneEx = evolveScene;
evolveScene = async function (m) { const b = m.sp; const r = await _evolveSceneEx(m); if (m.sp !== b) { exState().stats.evolved++; dailyProgress('evolve'); checkAchievements(); } return r; };

/* ============================================================
   DÉFIS DU JOUR
   ============================================================ */
const DAILY_KINDS = [
  { k: 'capture', n: 3, t: n => `Capturer ${n} créatures` },
  { k: 'trainer', n: 3, t: n => `Battre ${n} dresseurs` },
  { k: 'ko', n: 8, type: true, t: (n, ty) => `Mettre K.O. ${n} créatures de type ${TN[ty]}` },
  { k: 'ko', n: 15, t: n => `Mettre K.O. ${n} créatures sauvages ou de dresseurs` },
  { k: 'evolve', n: 1, t: () => 'Faire évoluer une créature' },
  { k: 'capture', n: 1, type: true, t: (n, ty) => `Capturer une créature de type ${TN[ty]}` },
];
function dailyToday() {
  exState();
  const key = todayKey();
  if (!G.daily || G.daily.date !== key) {
    const r = rng(hashStr(key + ':' + (G.name || '')));
    const d = DAILY_KINDS[Math.floor(r() * DAILY_KINDS.length)];
    G.daily = { date: key, i: DAILY_KINDS.indexOf(d), type: d.type ? TYPES[Math.floor(r() * TYPES.length)] : null, prog: 0, done: false };
  }
  return G.daily;
}
function dailyProgress(kind, mon) {
  if (!G || !G.flags.starter) return;
  const d = dailyToday(), D = DAILY_KINDS[d.i];
  if (d.done || D.k !== kind) return;
  if (d.type && (!mon || !SP[mon.sp].types.includes(d.type))) return;
  d.prog++;
  if (d.prog >= D.n) { d.done = true; d.claim = true; toast('Défi du jour réussi ! Ouvre Activités pour ta récompense.', 2200); }
}
async function dailyScreen() {
  const d = dailyToday(), D = DAILY_KINDS[d.i];
  const txt = D.t(D.n, d.type);
  if (d.claim) {
    d.claim = false; G.stats.dailies++;
    const money = 500 + 40 * maxPartyLvl();
    const loot = ['bonbon', 'baiesoin', 'baieclarte', 'hypersphere', 'ether', 'rappel'][rnd(0, 5)];
    G.money += money; addItem(loot, loot === 'bonbon' ? 2 : 3); sfx('badge');
    await say(`Défi réussi : ${txt}. Tu reçois ${fmtMoney(money)} et ${loot === 'bonbon' ? 2 : 3} × ${ITEMS[loot].n} !`);
    checkAchievements();
    return;
  }
  await say(d.done ? `Défi du jour terminé (${txt}). Reviens demain pour un nouveau défi !` : `Défi du jour : ${txt}. Progression : ${d.prog} / ${D.n}.`);
}

/* ============================================================
   SUCCÈS
   ============================================================ */
const ACHIEVEMENTS = [
  ['cap10', 'Collectionneur', 'Capturer 10 créatures', () => G.stats.caught >= 10],
  ['cap100', 'Grand collectionneur', 'Capturer 100 créatures', () => G.stats.caught >= 100],
  ['seen150', 'Curieux', 'Voir 150 espèces différentes', () => Object.keys(G.seen).length >= 150],
  ['caught300', 'Mémoire du Codex', 'Capturer 300 espèces différentes', () => Object.keys(G.caught).length >= 300],
  ['shiny', 'Éclat rare', 'Obtenir une créature chromatique', () => G.stats.shinies >= 1 || G.party.concat(G.box).some(m => m.shiny)],
  ['egg', 'Premier œuf', 'Faire éclore un œuf', () => G.stats.hatched >= 1],
  ['egg10', 'Éleveur', 'Faire éclore 10 œufs', () => G.stats.hatched >= 10],
  ['tr50', 'Combattant', 'Battre 50 dresseurs', () => G.stats.trainers >= 50],
  ['badge8', 'Huit badges', 'Obtenir 8 badges', () => G.badges.filter(Boolean).length >= 8],
  ['badge32', 'Trente-deux badges', 'Obtenir les 32 badges', () => G.badges.filter(Boolean).length >= 32],
  ['lvl100', 'Centenaire', 'Amener une créature au niveau 100', () => G.party.concat(G.box).some(m => m.lvl >= 100)],
  ['ami', 'Inséparables', "Atteindre l'amitié maximale avec une créature", () => G.party.some(m => amiOf(m) >= 255)],
  ['evo20', 'Métamorphoses', 'Faire évoluer 20 créatures', () => G.stats.evolved >= 20],
  ['daily7', 'Assidu', 'Réussir 7 défis du jour', () => G.stats.dailies >= 7],
  ['tower7', 'Première série', 'Gagner 7 combats de suite à la Tour des Échos', () => G.tower.best >= 7],
  ['tower28', 'Légende de la Tour', 'Gagner 28 combats de suite à la Tour des Échos', () => G.tower.best >= 28],
  ['fish10', 'Pêcheur du dimanche', 'Pêcher 10 créatures', () => G.stats.fished >= 10],
  ['pe', 'Bien entraîné', "Atteindre 510 points d'entraînement sur une créature", () => G.party.some(m => peTotal(m) >= PE_TOTAL)],
];
function checkAchievements() {
  if (!exState()) return;
  for (const [id, n, , ok] of ACHIEVEMENTS) {
    if (G.ach[id]) continue;
    let v = false; try { v = ok(); } catch (e) { }
    if (v) { G.ach[id] = todayKey(); toast(`Succès débloqué : ${n}`, 2200); sfx('badge'); }
  }
}
async function achievementsScreen() {
  checkAchievements();
  const p = el('panel chron', 0, 0, 240, 160);
  const done = ACHIEVEMENTS.filter(a => G.ach[a[0]]).length;
  p.innerHTML = `<div class="ptitle">Succès · ${done} / ${ACHIEVEMENTS.length}</div><div class="actl">${ACHIEVEMENTS.map(([id, n, d]) => `<div class="${G.ach[id] ? 'ok' : 'no'}"><b>${esc(n)}</b> · ${esc(d)}${G.ach[id] ? ' · ' + G.ach[id] : ''}</div>`).join('')}</div>`;
  await waitKey(); p.remove();
}

/* ============================================================
   TOUR DES ÉCHOS : séries de combats après l'aventure principale
   ============================================================ */
Object.assign(TCLS, { tour: { n: 'Challenger', m: 60 } });
const TOWER_NAMES = ['Ambre', 'Basile', 'Céleste', 'Dorian', 'Elsa', 'Faustin', 'Gaïa', 'Hector', 'Iris', 'Jules', 'Kenza', 'Lison', 'Marius', 'Noémie', 'Octave', 'Prune', 'Quentin', 'Rose', 'Sacha', 'Tilda'];
const towerOpen = () => G.badges.filter(Boolean).length >= 8 || !!G.flags.champion1;
function towerTeam(win) {
  const lvl = Math.min(LVL_CAP, Math.max(50, maxPartyLvl()) + Math.floor(win / 7) * 3);
  const pool = DEX.filter(id => { const s = SP[id]; return !s.next && !['L', 'M', 'P'].includes(s.stage) && !s.form; });
  const team = [];
  for (let i = 0; i < 3; i++) team.push([pool[rnd(0, pool.length - 1)], lvl]);
  return team;
}
async function towerScreen() {
  exState();
  if (!towerOpen()) return say("La Tour des Échos n'accueille que les dresseurs aux 8 badges au moins.");
  const r = await ask(`Tour des Échos. Record : ${G.tower.best} victoires de suite. Tenter une série ? Ton équipe sera soignée entre chaque combat.`, ['Oui', 'Non']);
  if (r !== 0) return;
  G.tower.cur = 0;
  while (true) {
    healAll();
    const name = TOWER_NAMES[rnd(0, TOWER_NAMES.length - 1)];
    const tr = { cls: 'tour', name, team: towerTeam(G.tower.cur), pal: NPC_PALS[rnd(0, NPC_PALS.length - 1)], lose: "Bien joué. La Tour se souviendra de toi.", money: 40, flag: 'tour_' + G.tower.cur };
    const res = await runBattle({ kind: 'trainer', trainer: tr, foes: buildTeam(tr), noLoss: true });
    if (res !== 'win') break;
    G.tower.cur++;
    if (G.tower.cur > G.tower.best) G.tower.best = G.tower.cur;
    if (G.tower.cur % 7 === 0) {
      const held = ['amulettevitale', 'bandeauvigueur', 'lentillemystique', 'echarpevive', 'ceintureancrage', 'talismansavant'][rnd(0, 5)];
      addItem('bonbonmax', 1); addItem(held, 1); sfx('badge');
      await say(`Série de ${G.tower.cur} victoires ! Tu reçois un Bonbon Stellaire et ${ITEMS[held].n}.`);
    }
    checkAchievements();
    const c = await ask(`${G.tower.cur} victoire${G.tower.cur > 1 ? 's' : ''} de suite. Continuer ?`, ['Continuer', 'Arrêter']);
    if (c !== 0) break;
  }
  healAll();
  await say(`Série terminée : ${G.tower.cur} victoire${G.tower.cur > 1 ? 's' : ''}. Record : ${G.tower.best}.`);
  G.tower.cur = 0;
}

/* ============================================================
   PÊCHE : face à l'eau, lancer une ligne
   ============================================================ */
function facingWater() { if (!RT.map || !RT.P) return false; const [x, y] = facing(); return tileAt(x, y) === '~'; }
async function fishScreen() {
  if (!facingWater()) return say("Il faut être face à l'eau pour pêcher.");
  const m = RT.map, EN = m.encAt ? m.encAt(RT.P.x, RT.P.y) : m.enc;
  const table = (EN && EN.water) || (m.enc && m.enc.water);
  await say('Tu lances ta ligne...');
  await wait(400 + Math.random() * 900);
  if (!table || !table.length || Math.random() < 0.3) return say("Rien ne mord. Réessaie un peu plus loin.");
  sfx('encounter'); await say('Ça mord !', { auto: 700 });
  const e = table[rnd(0, table.length - 1)];
  exState().stats.fished++;
  await wildBattle(e[0], rnd(e[1], e[2]));
  checkAchievements();
}

/* ============================================================
   MENU ACTIVITÉS
   ============================================================ */
async function activitiesScreen() {
  exState();
  while (true) {
    const d = dailyToday();
    const items = [
      { label: 'Pension', right: G.eggs.length ? G.eggs.length + ' œuf' + (G.eggs.length > 1 ? 's' : '') : '' },
      { label: 'Défi du jour', right: d.claim ? 'Récompense !' : d.done ? 'Fait' : `${d.prog}/${DAILY_KINDS[d.i].n}` },
      { label: 'Succès', right: `${Object.keys(G.ach).length}/${ACHIEVEMENTS.length}` },
      { label: 'Tour des Échos', right: towerOpen() ? `Record ${G.tower.best}` : '8 badges' },
      { label: 'Pêcher', right: facingWater() ? '' : "face à l'eau" },
      { label: 'Retour' },
    ];
    const r = await menu(items, { x: 70, y: 4, w: 166, title: 'Activités' });
    if (r < 0 || r === 5) return;
    if (r === 0) await pensionScreen();
    else if (r === 1) await dailyScreen();
    else if (r === 2) await achievementsScreen();
    else if (r === 3) { await towerScreen(); return; }
    else if (r === 4) { await fishScreen(); return; }
  }
}

/* ============================================================
   SAUVEGARDE EXPORTABLE
   ============================================================ */
function saveBox(title, text, buttons) {
  return new Promise(res => {
    const box = document.createElement('div'); box.className = 'savebox';
    box.innerHTML = `<b>${esc(title)}</b><textarea spellcheck="false"></textarea><div class="row"></div>`;
    const ta = box.querySelector('textarea'); ta.value = text || '';
    ta.addEventListener('keydown', e => e.stopPropagation()); ta.addEventListener('keyup', e => e.stopPropagation());
    const row = box.querySelector('.row');
    const h = { press(b) { if (b === 'b') done(null); } };
    function done(v) { uiPop(h); box.remove(); res(v); }
    for (const [label, fn, sec] of buttons) {
      const bt = document.createElement('button'); bt.textContent = label; if (sec) bt.className = 'sec';
      bt.onclick = async () => { const v = await fn(ta); if (v !== undefined) done(v); };
      row.appendChild(bt);
    }
    uiPush(h); document.body.appendChild(box); ta.focus(); ta.select();
  });
}
function exportCode() { saveGame(true); return 'ECLOSIA1:' + btoa(unescape(encodeURIComponent(JSON.stringify(G)))); }
function parseCode(code) {
  code = (code || '').trim();
  if (!code.startsWith('ECLOSIA1:')) throw new Error('format');
  const s = JSON.parse(decodeURIComponent(escape(atob(code.slice(9)))));
  if (!s || !Array.isArray(s.party) || !s.name) throw new Error('contenu');
  return s;
}
async function saveTransferScreen() {
  const r = await menu(['Exporter ma partie', 'Importer une partie', 'Retour'], { x: 88, y: 30, w: 148, title: 'Sauvegarde' });
  if (r === 0) {
    await saveBox('Copie ce code et garde-le en lieu sûr. Il contient toute ta partie.', exportCode(), [
      ['Copier', async ta => { try { await navigator.clipboard.writeText(ta.value); toast('Code copié', 1200); } catch (e) { ta.select(); document.execCommand('copy'); toast('Code copié', 1200); } }],
      ['Télécharger', async ta => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ta.value], { type: 'text/plain' })); a.download = `eclosia-${(G.name || 'partie').replace(/[^\w-]/g, '')}-${todayKey()}.txt`; a.click(); }],
      ['Fermer', async () => null, true],
    ]);
  } else if (r === 1) {
    const s = await saveBox(`Colle ici un code de sauvegarde. Il remplacera la partie de l'emplacement ${SAVE_SLOT}.`, '', [
      ['Importer', async ta => { try { return parseCode(ta.value); } catch (e) { toast('Code invalide', 1600); return undefined; } }],
      ['Annuler', async () => null, true],
    ]);
    if (!s) return;
    const ok = await ask(`Remplacer la partie actuelle par celle de ${s.name} ? (Une copie de secours est faite avant.)`);
    if (ok !== 0) return;
    try { if (typeof backupSave === 'function') backupSave(); } catch (e) { }
    localStorage.setItem(saveKey(), JSON.stringify(s));
    await say('Partie importée. Le jeu va redémarrer.');
    location.reload();
  }
}

/* ============================================================
   OPTIONS ÉTENDUES : volumes, contraste, IA experte, sons visibles
   ============================================================ */
Object.assign(OPT_DEFAULT, { volM: 10, volS: 10, contrast: false, expertAI: false, soundCues: false });
setMusicOn = function (v) { SND.music = v; const o = G && G.opts; const k = o && o.volM != null ? o.volM / 10 : 1; if (SND.musicGain) SND.musicGain.gain.value = v ? 0.5 * k : 0; };
setSfxOn = function (v) { SND.sfx = v; const o = G && G.opts; const k = o && o.volS != null ? o.volS / 10 : 1; if (SND.sfxGain) SND.sfxGain.gain.value = v ? 0.7 * k : 0; };
const _optsReadyEx = optsReady;
optsReady = function () {
  const o = _optsReadyEx();
  if (o) { document.body.classList.toggle('hicontrast', !!o.contrast); try { setMusicOn(o.music); setSfxOn(o.sfx); } catch (e) { } }
  return o;
};
const SOUND_CUES = { encounter: 'Rencontre !', caught: 'Capture réussie', level: 'Niveau supérieur', evolve: 'Évolution', badge: 'Récompense', super: 'Pouvoir activé', status: 'Changement de statut' };
const _sfxEx = sfx;
sfx = function (k, ...a) { const r = _sfxEx(k, ...a); try { if (G && G.opts && G.opts.soundCues && SOUND_CUES[k]) toast('Son : ' + SOUND_CUES[k], 900); } catch (e) { } return r; };
optionsScreen = async function () {
  optsReady();
  let sel = 0;
  while (true) {
    const o = G.opts;
    const items = [
      { label: 'Difficulté', right: ['Histoire', 'Normal', 'Difficile'][o.diff] },
      { label: 'IA experte', right: o.expertAI ? 'Oui' : 'Non' },
      { label: 'Texte', right: ['Lent', 'Normal', 'Rapide', 'Instantané'][o.speed] },
      { label: 'Taille du texte', right: o.bigText ? 'Grande' : 'Normale' },
      { label: 'Contraste élevé', right: o.contrast ? 'Oui' : 'Non' },
      { label: 'Sons écrits', right: o.soundCues ? 'Oui' : 'Non' },
      { label: 'Combats', right: o.fastBattle ? 'Rapides' : 'Normaux' },
      { label: 'Course', right: o.autoRun ? 'Toujours' : 'Avec B' },
      { label: 'Sauvegarde auto', right: o.autosave ? 'Oui' : 'Non' },
      { label: 'Volume musique', right: o.music ? o.volM * 10 + ' %' : 'Coupée' },
      { label: 'Volume sons', right: o.sfx ? o.volS * 10 + ' %' : 'Coupés' },
      { label: 'Exporter / importer' },
      { label: 'Retour' },
    ];
    const r = await menu(items, { x: 80, y: 2, w: 156, sel, rows: 10 });
    if (r < 0 || r === 12) return;
    sel = r;
    if (r === 0) o.diff = (o.diff + 1) % 3;
    else if (r === 1) o.expertAI = !o.expertAI;
    else if (r === 2) o.speed = (o.speed + 1) % 4;
    else if (r === 3) { o.bigText = !o.bigText; optsReady(); }
    else if (r === 4) { o.contrast = !o.contrast; optsReady(); }
    else if (r === 5) o.soundCues = !o.soundCues;
    else if (r === 6) o.fastBattle = !o.fastBattle;
    else if (r === 7) o.autoRun = !o.autoRun;
    else if (r === 8) o.autosave = !o.autosave;
    else if (r === 9) { if (!o.music) { o.music = true; o.volM = 2; } else if (o.volM >= 10) o.music = false; else o.volM += 2; setMusicOn(o.music); }
    else if (r === 10) { if (!o.sfx) { o.sfx = true; o.volS = 2; } else if (o.volS >= 10) o.sfx = false; else o.volS += 2; setSfxOn(o.sfx); }
    else if (r === 11) await saveTransferScreen();
  }
};

/* ============================================================
   JEU HORS LIGNE : service worker (sur https ou localhost)
   ============================================================ */
if ('serviceWorker' in navigator && /^(https:|http:\/\/localhost|http:\/\/127\.)/.test(location.href)) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => { reg.update().catch(() => { }); }).catch(() => { });
  });
  // Quand une nouvelle version du jeu prend la main au lancement, on recharge une fois pour l'afficher.
  if (navigator.serviceWorker.controller) {
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // seulement au lancement, pour ne jamais couper une partie en cours
      if (!reloaded && performance.now() < 10000) { reloaded = true; location.reload(); }
    });
  }
  // Appli rouverte depuis l'écran d'accueil : on vérifie s'il y a une mise à jour.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => { });
  });
}
