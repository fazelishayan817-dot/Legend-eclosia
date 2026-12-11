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
    return out;
  });
  let fail = 0;
  for (const [k, v] of Object.entries(r)) { console.log((v ? 'OK     ' : 'ÉCHEC  ') + k); if (!v) fail++; }
  if (errs.length) { console.log('Erreurs JavaScript :', errs.slice(0, 5)); fail++; }
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
