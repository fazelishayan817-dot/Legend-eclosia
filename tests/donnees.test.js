'use strict';
/* Tests des données et des formules (sans navigateur) : node tests/donnees.test.js */
const vm = require('vm'), fs = require('fs'), path = require('path');
const ctx = { console, Math, Date };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'data.js'), 'utf8') +
  ';Object.assign(this,{SP,DEX,MOVES,TYPES,ITEMS,TALENTS,NATURES,SHOP_TIERS,PARCHEMINS,learnset,typeEff,calcStats,maxHp,makeMon,talentOf,natureOf,canLearnParch,PE_TOTAL,peTotal});', ctx);
const C = ctx;
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('ÉCHEC :', msg); } };

// Types
ok(C.typeEff('feu', ['flore']) === 2, 'Feu super efficace contre Flore');
ok(C.typeEff('eau', ['feu', 'roc']) === 4, 'Eau x4 contre Feu/Roc');
ok(C.typeEff('normal', ['ombre']) === 0, 'Normal sans effet sur Ombre');
for (const t of C.TYPES) ok(C.TYPES.every(d => [0, 0.5, 1, 2].includes(C.typeEff(t, [d]))), 'table des types valide pour ' + t);

// Capacités
for (const [id, m] of Object.entries(C.MOVES)) {
  ok(m.t === 'none' || C.TYPES.includes(m.t), 'type de capacité ' + id);
  ok(['p', 's', 'x'].includes(m.c), 'catégorie ' + id);
  if (m.c !== 'x') ok(m.pw > 0, 'puissance ' + id);
  if (m.fx && m.fx.hits) ok(m.fx.hits[0] >= 2 && m.fx.hits[1] >= m.fx.hits[0], 'coups multiples ' + id);
}
ok(Object.keys(C.MOVES).length >= 180, 'au moins 180 capacités');

// Créatures et apprentissage
for (const id of C.DEX) {
  const s = C.SP[id];
  if (s.next) ok(!!C.SP[s.next], 'évolution existante ' + id);
  for (const [l, mv] of C.learnset(id)) ok(!!C.MOVES[mv] && l >= 1, 'capacité apprise ' + id + ' ' + mv);
  ok(!!C.TALENTS[C.talentOf(id)], 'talent valide ' + id);
}

// Statistiques : nature, points d'entraînement, Colosse
const m = C.makeMon('feuillon', 50, { nat: 0 });
const base = C.calcStats(Object.assign({}, m, { nat: 24, ev: {} }));
const plus = C.calcStats(Object.assign({}, m, { nat: 0, ev: {} }));
ok(plus.atk > base.atk && plus.def < base.def, 'nature Fougueux : +Attaque, -Défense');
const trained = C.calcStats(Object.assign({}, m, { nat: 24, ev: { atk: 252 } }));
ok([31, 32].includes(trained.atk - base.atk), "points d'entraînement appliqués (+31 ou +32 au niveau 50)");
const hp = C.maxHp(m); m._giant = 3;
ok(C.maxHp(m) === hp * 2, 'Colosse double les PV maximum');

// Objets
for (const [n, list] of C.SHOP_TIERS) for (const k of list) ok(!!C.ITEMS[k], 'objet en boutique existant ' + k);
for (const mv of C.PARCHEMINS) ok(!!C.MOVES[mv] && !!C.ITEMS['parch_' + mv], 'parchemin ' + mv);
ok(C.canLearnParch(C.makeMon('feuillon', 20), 'coupcalcule'), 'parchemin Normal pour tous');
ok(!C.canLearnParch(C.makeMon('feuillon', 20), 'poingbraise'), 'parchemin Feu refusé à une créature Flore');

console.log(`${n - fails} / ${n} vérifications réussies`);
process.exit(fails ? 1 : 0);
