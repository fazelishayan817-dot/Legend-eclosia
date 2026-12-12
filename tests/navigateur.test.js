'use strict';
/* Tests dans un vrai navigateur (Playwright + Chromium) : node tests/navigateur.test.js
   Charge le jeu, simule des combats et vérifie les activités, sans intervention. */
const path = require('path');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch(); const page = await browser.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  // Le jeu est servi comme un vrai site (les images ne peuvent pas être lues en file://)
  const fs = require('fs'), ROOT = path.join(__dirname, '..');
  await page.route('http://eclosia.test/**', r => { const u = new URL(r.request().url()); const f = path.join(ROOT, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname)); fs.existsSync(f) ? r.fulfill({ path: f }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://eclosia.test/'); await page.waitForTimeout(2500);
  const r = await page.evaluate(async () => {
    const out = {}, check = (k, v) => { out[k] = v; };
    const _say = say; say = (t, o) => _say(t, Object.assign({}, o, { auto: 1 }));
    tween = (ms, fn) => { fn(1); return Promise.resolve(); };
    G = newState('Test', 'Riv'); G.flags.starter = 'feuillon'; G.opts.fastBattle = true; G.opts.speed = 3;
    chooseAction = async () => { const mv = pm().moves.filter(x => x.pp > 0); return { t: 'move', id: mv.length ? mv[Math.floor(Math.random() * mv.length)].id : 'lutte' }; };
    partyScreen = async () => G.party.findIndex(m => m.hp > 0);
    const timeout = p => Promise.race([p, new Promise(r => setTimeout(() => r('timeout'), 60000))]);
    // combats avec les nouvelles capacités
    const ids = ['pluiecendres', 'nuagepollen', 'zenithardent', 'veninprofond', 'cielgrele', 'rafalepoings', 'mirage', 'brumenoire', 'coeurvolcan'];
    const res = [];
    for (let i = 0; i < 6; i++) {
      const m = makeMon(['arbrasaure', 'volcanthe', 'abyssard'][i % 3], 45); m.item = ['baiesoin', 'amulettevitale', 'ceintureancrage'][i % 3];
      m.moves = ids.sort(() => Math.random() - 0.5).slice(0, 4).map(id => ({ id, pp: MOVES[id].pp }));
      G.party = [m];
      res.push(await timeout(runBattle({ kind: 'wild', foes: [makeMon(DEX[Math.floor(Math.random() * 300)], 45)] })));
    }
    check('combats', res.every(x => ['win', 'lose', 'run', 'caught'].includes(x)));
    // tour des échos : équipe générée
    check('tour', towerTeam(0).length === 3 && towerTeam(0).every(([sp]) => !!SP[sp]));
    // pension : un œuf finit par éclore
    exState(); G.party = [makeMon('brasille', 20), makeMon('feuillon', 20), makeMon('feuillon', 20)];
    G.pension.a = G.party.pop(); G.pension.b = G.party.pop();
    for (let i = 0; i < 256 * 12 && !G.eggs.length; i++) stepExtras();
    check('oeuf pondu', G.eggs.length > 0);
    RT.busy = 0; G.eggs.forEach(e => e.steps = 1); stepExtras(); await new Promise(r => setTimeout(r, 1500));
    check('oeuf éclos', G.stats.hatched >= 1 && G.party.length >= 2);
    // défi du jour et succès
    const d = dailyToday(); for (let i = 0; i < 30; i++) dailyProgress(DAILY_KINDS[d.i].k, makeMon(DEX.find(id => !d.type || SP[id].types.includes(d.type)), 5));
    check('défi du jour', d.done === true);
    checkAchievements(); check('succès', !!G.ach.egg);
    // sauvegarde exportable
    const s = parseCode(exportCode()); check('export / import', s.name === 'Test' && s.party.length === G.party.length);
    // résumé : talent, nature, amitié
    check('résumé', /Talent/.test(summaryDetails(G.party[0])) && /Nature/.test(summaryDetails(G.party[0])));
    // casinos : un dans chaque cité, salle de jeu, machines à sous équilibrées, vingt-et-un et roulette
    const cites = Object.keys(TOWNS).filter(isCity);
    check('casino dans chaque cité', cites.every(id => getMap(id).buildings.some(b => b.kind === 'casino')));
    check('salle du casino', cites.every(id => { const m = getMap(id + '~casino'); return m && m.sub === 'casino' && m.warps.some(w => w.exit); }));
    let mise = 0, gain = 0;
    for (let i = 0; i < 200000; i++) { mise += 5; gain += CASINO.slotResult([0, 1, 2].map(() => Math.floor(Math.random() * 20)), 5).total; }
    check('machines à sous : la maison garde un peu', gain / mise > 0.85 && gain / mise < 0.99);
    check('vingt-et-un : valeur des mains', CASINO.handVal([{ r: 0 }, { r: 12 }]).v === 21 && CASINO.handVal([{ r: 0 }, { r: 0 }, { r: 8 }]).v === 21 && CASINO.handVal([{ r: 9 }, { r: 9 }, { r: 1 }]).v === 22);
    check('roulette : 37 cases et paris', CASINO.WHEEL.length === 37 && new Set(CASINO.WHEEL).size === 37 && !CASINO.rbetWins(CASINO.RBETS[2], 0, 0) && CASINO.rbetWins(CASINO.RBETS[9], 17, 17));
    // repaires sous certains casinos : machine secrète, sbires, chef, coffre, et un chemin jusqu'au chef
    const L = [...REPAIRES.lairs()];
    check('repaires : quelques casinos seulement', L.length >= 6 && L.length < cites.length / 2 && L.every(id => cites.includes(id)));
    check('repaires : accès et chef', L.every(id => {
      const c = getMap(id + '~casino'), m = getMap(id + '~repaire');
      if (!c.warps.some(w => w.to === id + '~repaire') || !m.warps.some(w => w.to === id + '~casino')) return false;
      if (m.npcs.filter(n => n.kind === 'trainer').length < 4 || !m.npcs.some(n => n.script === 'repChef') || !m.npcs.some(n => n.script === 'repCoffre')) return false;
      const seen = new Set(['1,3']), q = [[1, 3]];
      while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, k = nx + ',' + ny; if (seen.has(k) || nx < 0 || ny < 0 || nx >= m.w || ny >= m.h || SOLID.has(m.t[ny][nx]) || m.npcs.some(n => n.x === nx && n.y === ny && n.kind !== 'trainer')) continue; seen.add(k); q.push([nx, ny]); } }
      return seen.has('13,8') && REPAIRES.mkTrainer(id, 'chef', 0).team.length === 5;
    }));
    // Éclos Dominants : un antre près de chaque chemin, espacés, PV doublés
    const ow = ['solvene', 'brumaire'].map(r => getMap('mo_' + r));
    check('antres des Dominants', ow.every(m => (m.dens || []).length >= 6 && m.dens.every(d => m.npcs.some(n => n.kind === 'dominant' && n.domKey === d.key))));
    check('Dominant : espèce et niveau du jour', ow.every(m => m.dens.every(d => { const i = DOMINANTS.denInfo(d.key); return SP[i.sp] && i.lvl >= 5 && i.lvl <= 100; })));
    { const mon = makeMon('rongeot', 20), base = maxHp(mon); mon._boss = DOMINANTS.HPX; check('Dominant : PV doublés', maxHp(mon) === base * 2); }
    { // lieux des autres mondes : 150 m, toutes les portes atteignables, pas de casino
      const ids = Object.keys(TOWNS).filter(isGrand); let okAll = ids.length >= 30;
      for (const id of ids) { const m = getMap(id); if (m.w !== 100 || m.h !== 80 || m.buildings.some(b => b.kind === 'casino')) { okAll = false; continue; }
        let st = null; for (let y = 0; y < 22 && !st; y++) for (let x = 0; x < 28; x++) if (m.t[y][x] === ',') { st = [x, y]; break; }
        const seen = new Set([st + '']), q = [st]; let doors = 0;
        while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy, c = m.t[Y] && m.t[Y][X], k = X + ',' + Y; if (c == null || seen.has(k)) continue; seen.add(k); if (c === 'D') { doors++; continue; } if (SOLID.has(c) || c === '~') continue; q.push([X, Y]); } }
        if (doors !== m.t.flat().filter(c => c === 'D').length) okAll = false; }
      check('autres mondes : lieux de 150 m', okAll); }
    return out;
  });
  let fail = 0;
  for (const [k, v] of Object.entries(r)) { console.log((v ? 'OK     ' : 'ÉCHEC  ') + k); if (!v) fail++; }
  if (errs.length) { console.log('Erreurs JavaScript :', errs.slice(0, 5)); fail++; }
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
