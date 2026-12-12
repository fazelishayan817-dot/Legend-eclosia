'use strict';
/* ============================================================
   ÉCLOSIA — Les lieux des autres mondes grandissent eux aussi
   Les villes de l'Envers, des Six Îles, du Rêve, des Terres Brûlées,
   de Néo-Éclosia, d'Unaë et les lieux uniques passent à environ
   150 m × 120 m, comme les 55 cités. Chaque monde garde son décor :
   ronces dans l'Envers, champs et jardins de pêcheurs aux Six Îles,
   parterres du Rêve, ruines et cratères dans les Cendres, tours et
   parcs à Néo-Éclosia, cercles de pierres sur le continent d'Unaë.
   Pas de casino, d'usine moderne ni de voiture là où ça n'a pas de sens.
   ============================================================ */
const GRAND_THEMES = {
  envers: {
    mix: ['res', 'ronces', 'res', 'place', 'ronces', 'res', 'lac', 'res', 'ronces'], veg: 'ronce', lamps: 1, bare: 1, roofs: ['#4a3a4a', '#3a3a52', '#52323a', '#3a4a3e'], passMax: 10,
    txt: { q: n => `${n} : les quartiers que les ronces n'ont pas encore avalés.`, place: n => `Place de ${n}. La fontaine coule à l'envers, de bas en haut.`, ronces: () => "Des ronces noires ont englouti ce quartier. On entend parfois quelqu'un frapper derrière les épines.", lac: () => "Un étang d'eau sombre. Ton reflet ne bouge pas en même temps que toi." },
    lines: ["Ici, tout le monde parle bas. La Racine écoute les rues.", "Les ronces avancent d'une maison chaque nuit. On a appris à déménager vite.", "Avant, cette ville ressemblait à la tienne. Ensuite, le monde s'est retourné.", "Ne marche pas sur les racines qui dépassent des pavés. Elles se souviennent des pas.", "Ma maison a deux portes. Je n'ai jamais osé ouvrir la deuxième.", "Les lanternes sont interdites, mais on garde une bougie sous l'oreiller."],
    pass: ["Ne reste pas planté là, les ronces aiment ceux qui ne bougent pas.", "Tu viens d'en haut, toi ? Ça se voit à tes couleurs.", "Je fais le tour du quartier pour vérifier que personne n'a disparu.", "Chut. Marche sur les pavés, jamais sur la terre.", "Mon Éclos tremble depuis ce matin. La Racine doit être proche."],
  },
  avant: {
    mix: ['res', 'champs', 'res', 'place', 'res', 'champs', 'lac', 'res', 'jardin'], veg: 'arbre', lamps: 0, roofs: ['#b86a3a', '#7a8a4a', '#c49a4a', '#5a7a9a'], passMax: 14,
    txt: { q: n => `${n} : les quartiers des pêcheurs et des jardiniers.`, place: n => `Place du Marché de ${n}. On y échange le poisson contre des graines.`, champs: () => "Potagers communs. Chaque famille cultive sa rangée, la récolte se partage.", lac: () => "Le bassin aux filets. Les pêcheurs y réparent leurs barques à marée basse.", jardin: () => "Jardin des semences. On y garde une graine de chaque plante des îles." },
    lines: ["Ici, on vit de la pêche et des jardins. Pas besoin de plus.", "Le Gouffre gronde, certaines nuits. Les anciens disent que la terre rêve.", "Mon père a construit cette maison avec le bois d'une épave.", "On n'a pas de Ligue ici. Juste des barques, des filets et des amis.", "Les Éclos ? Ils sont apparus près du Gouffre. Personne ne sait d'où ils viennent.", "Le soir, on chante sur le port. Même les créatures se taisent pour écouter."],
    pass: ["Je rentre de la pêche. Les filets étaient pleins ce matin !", "Tu as vu les nouvelles pousses dans les potagers ? Elles brillent un peu.", "Je porte des graines au marché. Tu en veux une ?", "Le vent tourne. Ce soir, il y aura de l'orage sur le Gouffre.", "Bonjour, voyageur ! Il ne vient pas grand monde sur nos îles."],
  },
  reve: {
    mix: ['res', 'jardin', 'lac', 'res', 'place', 'jardin', 'res', 'parc', 'jardin'], veg: 'fleur', lamps: 1, roofs: ['#c48ac4', '#8aa4d8', '#e8a4b4', '#a4d4c4'], passMax: 16,
    txt: { q: n => `${n} : des rues qui changent un peu de place chaque nuit.`, place: n => `Place de ${n}. La fontaine verse de l'eau tiède qui sent le lait chaud.`, jardin: () => "Les parterres du sommeil. Les fleurs se ferment quand on parle trop fort.", lac: () => "Un lac aussi lisse qu'un oreiller. On y voit les rêves des autres.", parc: () => "Parc des Siestes. Interdit de se réveiller avant la fin." },
    lines: ["Je dors depuis... je ne sais plus. C'est très agréable.", "Les maisons ici n'ont pas de serrure. On ne vole pas un rêve.", "Si tu te pinces, tu risques de partir. Fais attention.", "Ma grand-mère vit au bout de la rue. Enfin, son souvenir.", "Les rues chantent toutes seules, la nuit. Il suffit d'écouter.", "Ici, les Éclos parlent. Mais seulement quand on ne les regarde pas."],
    pass: ["Je marche en dormant. C'est plus reposant.", "Tu as l'air bien réveillé, toi. C'est étrange.", "Je cherche la maison où j'ai grandi. Elle était là hier.", "Mmh... encore cinq minutes...", "Les nuages sont bas, aujourd'hui. On pourrait presque les toucher."],
  },
  ruine: {
    mix: ['ruines', 'lac', 'ruines', 'ruines', 'res', 'cratere', 'ruines'], veg: 'roche', lamps: 0, bare: 1, roofs: ['#6a6a6a', '#5a5a52'], passMax: 4,
    txt: { q: n => `${n} : ce que la vague a laissé.`, ruines: () => "Des fondations sous le sable. Ici vivait une famille de pêcheurs.", lac: () => "La mer est entrée ici et n'est jamais repartie.", cratere: () => "La vague a creusé le sol jusqu'à la roche." },
    lines: ["Je viens chaque année poser des fleurs. Il ne reste que des pierres.", "La vague est arrivée la nuit. Personne n'a eu le temps de comprendre.", "On retrouve encore des jouets dans le sable.", "Aurèle vivait ici. Il ne parle jamais de cette nuit."],
    pass: ["Je cherche la maison de mes grands-parents. Il ne reste que le seuil.", "Fais attention où tu marches, le sol est instable.", "C'était une belle île, avant."],
  },
  racines: {
    mix: ['rochers', 'lac', 'rochers', 'res', 'cercle', 'rochers'], veg: 'roche', lamps: 1, bare: 1, roofs: ['#5a4a3a', '#4a5a4a'], passMax: 4,
    txt: { q: n => `${n} : les galeries creusées entre les racines.`, rochers: () => "Des racines grosses comme des tours percent la roche.", lac: () => "Un lac souterrain. L'eau pulse doucement, comme un cœur.", cercle: () => "Un cercle de pierres autour d'une racine. Les chercheurs y écoutent la Graine." },
    lines: ["Colle ton oreille à la roche. Tu entends ? Les racines parlent.", "On a installé le camp ici il y a des mois. Personne n'a envie de remonter.", "Plus on descend, plus il fait chaud. La Graine est vivante.", "Les Éclos d'ici n'ont jamais vu le soleil. Ils n'en ont pas besoin."],
    pass: ["Je fais le relevé des racines. Elles ont encore poussé cette nuit.", "Attention à ta tête, le plafond est bas par ici.", "Tu entends ce battement ? Ça ne s'arrête jamais."],
  },
  echos: {
    mix: ['rochers', 'lac', 'rochers', 'cercle', 'res', 'rochers'], veg: 'roche', lamps: 1, bare: 1, roofs: ['#4a4a5a', '#5a4a4a'], passMax: 4,
    txt: { q: n => `${n} : des salles où chaque mot revient changé.`, rochers: () => "Des piliers de pierre. Ton nom te revient avec la voix de quelqu'un d'autre.", lac: () => "Un lac noir. Si tu cries, l'écho répond une seconde trop tôt.", cercle: () => "Un cercle de pierres chantantes. On y vient demander conseil aux échos." },
    lines: ["Ne crie pas ici. Ce qui revient n'est pas toujours ce que tu as dit.", "J'ai entendu la voix de ma mère dans cette grotte. Elle est morte il y a dix ans.", "Les échos se souviennent de tous ceux qui sont passés.", "On campe ici pour étudier les échos. Ils deviennent bavards la nuit."],
    pass: ["Bonjour... bonjour... bonjour...", "Je marche doucement pour ne pas réveiller les échos.", "Tu as entendu ? Quelqu'un vient de dire ton nom."],
  },
  tour: {
    mix: ['res', 'jardin', 'place', 'res', 'parc', 'cercle', 'res'], veg: 'arbre', lamps: 1, roofs: ['#6a5a8a', '#8a6a4a', '#4a6a8a'], passMax: 10,
    txt: { q: n => `${n} : le village des gardiens du temps.`, place: n => `Place de ${n}. La fontaine compte les secondes, goutte après goutte.`, jardin: () => "Le jardin des cadrans. Chaque fleur s'ouvre à une heure précise.", parc: () => "Parc des Pèlerins. On y attend son tour pour monter à la Tour.", cercle: () => "Un cadran solaire de pierres levées. L'ombre ne ment jamais." },
    lines: ["Elio gardait le temps ici. Nous gardons sa tour.", "Les pèlerins viennent de loin pour toucher la première pierre.", "Ici, les horloges avancent toutes à la même seconde.", "On dit qu'au sommet, on peut voir hier et demain."],
    pass: ["Je monte à la Tour demain. Il faut se préparer longtemps.", "Tu as vu le cadran ? Il marque l'heure exacte, même la nuit.", "Les pèlerins sont nombreux cette saison."],
  },
  passe: {
    mix: ['res', 'champs', 'res', 'parc', 'res', 'place', 'res', 'champs'], veg: 'arbre', lamps: 1, roofs: ['#c45a4a', '#5a7ac4', '#4a9a5a', '#c4844a'], passMax: 14,
    txt: { q: n => `${n} : les quartiers tranquilles d'avant.`, place: n => `Place de ${n}. Le marché a lieu tous les samedis.`, champs: () => "Les champs du bourg. Les récoltes s'annoncent bonnes cette année.", parc: () => "Le parc du bourg. Les enfants y font leurs premiers combats." },
    lines: ["Rien ne se passe jamais ici. C'est ce qu'on aime.", "Mon fils rêve de devenir dresseur. Je lui dis d'attendre encore un peu.", "Le Professeur fait des expériences bizarres, en ce moment.", "On raconte qu'il y a une graine géante sous l'océan. Des histoires de marins."],
    pass: ["Belle journée, hein ? Il fait toujours beau ici.", "Je vais au marché. Il paraît qu'il y a des baies fraîches.", "Tu n'es pas d'ici, toi. Tu as un drôle d'air, comme si tu venais d'ailleurs."],
  },
  cendre: {
    mix: ['ruines', 'cratere', 'ruines', 'place', 'ruines', 'cratere', 'activites'], veg: 'roche', lamps: 0, bare: 1, dry: 1, roofs: ['#5a524a', '#4a4a4a', '#6a5a4a'], passMax: 8,
    txt: { q: n => `${n} : ce que les survivants ont pu sauver.`, place: n => `Place de ${n}. La fontaine est sèche depuis la Moisson. On y troque des pièces détachées.`, ruines: () => "Des murs effondrés. Les survivants récupèrent chaque pierre.", cratere: () => "Un cratère de cendre. Rien n'y repousse." },
    lines: ["On survit. C'est déjà beaucoup.", "La cendre tombe encore certains jours. On garde les fenêtres fermées.", "J'ai connu Éclosia avant. Les arbres, l'herbe, les couleurs.", "On échange tout : des piles, des baies séchées, des souvenirs.", "Les Éclos qui restent sont maigres, mais ils sont fidèles.", "Un jour, quelqu'un replantera quelque chose ici."],
    pass: ["Je cherche de la ferraille dans les ruines. Il en reste un peu.", "Garde ton masque, la cendre pique les yeux.", "Tu as de l'eau ? Non ? Tant pis.", "Les éclaireurs sont rentrés. Toujours rien au nord."],
  },
  neo: {
    mix: ['res', 'res', 'parc', 'bureaux', 'res', 'place', 'jardin', 'res', 'parc'], veg: 'arbre', lamps: 1, avenues: 1, roofs: ['#e8e8f0', '#8ad0e0', '#a4e0b4', '#e0d090'], passMax: 22,
    txt: { q: n => `${n} : les quartiers neufs du Nouveau Monde.`, place: n => `Place de ${n}. La fontaine est alimentée par la sève du nouveau Cœur.`, parc: () => "Parc de la Renaissance. Chaque arbre porte le nom d'une ville disparue.", jardin: () => "Jardins suspendus. On cultive ici les plantes revenues avec la sonde.", bureaux: () => "Quartier des ateliers et des tours de verre." },
    lines: ["Tout ici a moins de dix ans. Même les arbres.", "On a reconstruit sans abîmer la terre. C'était la seule règle.", "Mes parents ont connu les Cendres. Moi, je n'ai connu que ça.", "La sonde a semé, puis elle est partie. Nous, on est restés.", "Les Éclos du Nouveau Monde sont différents. Plus calmes, je trouve.", "Le soir, les tours s'illuminent avec la lumière de la Graine."],
    pass: ["Je vais aux jardins suspendus, ils viennent d'ouvrir un étage.", "Tu as vu la nouvelle tour ? Elle pousse toute seule.", "Bonjour ! Bienvenue dans le Nouveau Monde.", "Je pars travailler aux ateliers. On répare tout, ici.", "On fête la Renaissance ce soir sur la place. Tu viens ?"],
  },
  unae: {
    mix: ['res', 'cercle', 'champs', 'res', 'place', 'champs', 'res', 'lac'], veg: 'arbre', lamps: 0, bare: 1, roofs: ['#8a6a4a', '#6a7a4a', '#9a7a5a'], passMax: 12,
    txt: { q: n => `${n} : un village de pierre et de bois, mille ans avant la Graine.`, place: n => `Place de ${n}. Les anciens s'y réunissent autour du puits.`, champs: () => "Les champs d'Unaë. On laboure avec l'aide des Éclos de la Terre.", cercle: () => "Un cercle de pierres levées. On y prie la Terre et l'Océan de faire la paix.", lac: () => "Un bassin sacré. L'Océan y dépose parfois des coquillages géants." },
    lines: ["La Terre et l'Océan se battent depuis des lunes. On prie pour que ça cesse.", "Notre continent est entier, et il le restera. Enfin, je l'espère.", "Les colosses passent parfois au loin. Le sol tremble pendant des heures.", "On n'a pas d'écriture, ici. On retient tout en chantant.", "Mon arrière-grand-père a vu le ciel s'ouvrir. Personne ne l'a cru."],
    pass: ["Je porte de l'eau du puits. La sécheresse dure depuis longtemps.", "Les prêtres disent que le ciel va bientôt descendre.", "Tu viens de quelle tribu ? Je n'ai jamais vu ces vêtements."],
  },
};
// quelques lieux ont un caractère bien à eux
const GRAND_MIX = {
  x3: ['cercle', 'champs', 'res', 'lac', 'res', 'jardin'],                     // Gouffre : camp de chercheurs
  f2: ['lac', 'res', 'lac', 'ruines', 'lac', 'res', 'place'],                   // Port-Rouille : ville flottante
  f3: ['jardin', 'ruines', 'jardin', 'res', 'cratere', 'jardin'],               // Verrière Morte : dernières plantes
  f4: ['activites', 'ruines', 'res', 'activites', 'cratere', 'res'],            // Silo-7 : centrale électrique
  f1: ['activites', 'ruines', 'res', 'res', 'cratere', 'place'],                // Cendrevaux : forgerons
  f7: ['cratere', 'rochers', 'cratere', 'cercle', 'rochers', 'ruines'],         // Nécropole : créatures pétrifiées
  n1: ['jardin', 'parc', 'res', 'jardin', 'res', 'place', 'parc'],              // Racines-Neuves : cité végétale
  n2: ['lac', 'res', 'place', 'res', 'lac', 'parc', 'res'],                     // Havre-Liora : port blanc
  n3: ['res', 'lac', 'res', 'champs', 'res', 'place'],                          // Vent-Maren : pêcheurs
  n4: ['activites', 'res', 'activites', 'res', 'place', 'bureaux'],             // Forge-Tobias : artisans
  d2: ['jardin', 'jardin', 'lac', 'place', 'jardin', 'res', 'parc'],            // Palais des Paupières
  a1: ['ruines', 'champs', 'res', 'cratere', 'res', 'cercle'],                  // Front d'Unaë : ligne de bataille
};
function isGrand(id) { const d = TOWNS[id]; return !!(d && !d.special && GRAND_THEMES[REGION_OF[id] || d.reg] && !(typeof isCity === 'function' && isCity(id))); }
{ const _cd = cityDims; cityDims = function (id) { return isGrand(id) ? [CITY_W, CITY_H] : _cd(id); }; }

const _genTownGrand = genTown;
genTown = function (id) {
  const m = _genTownGrand(id);
  try { if (isGrand(id) && m.kind === 'town' && m.w === 28) expandGrand(id, m); } catch (e) { console.warn('grand', id, e); }
  return m;
};

function expandGrand(id, m) {
  const def = TOWNS[id], th = GRAND_THEMES[REGION_OF[id] || def.reg], W0 = m.w, H0 = m.h, W = CITY_W, H = CITY_H, R = rng(hashStr(id + ':grand')), name = def.name, bio = townBiome(id);
  const t = newGrid(W, H, '.');
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (y < H0 && x < W0) t[y][x] = m.t[y][x];
    else if (x < 2 || y < 2 || x >= W - 2 || y >= H - 2) t[y][x] = 'T';
  }
  for (let y = 2; y < H0; y++) for (let x = W0 - 2; x < W0; x++) if (t[y][x] === 'T') t[y][x] = '.';
  for (let y = H0 - 2; y < H0; y++) for (let x = 2; x < W0; x++) if (t[y][x] === 'T') t[y][x] = '.';
  m.t = t; m.w = W; m.h = H; m.grand = 1;
  for (const g of m.guards) g.cells = g.cells.map(([x, y]) => [x === W0 - 2 ? W - 2 : x, y === H0 - 2 ? H - 2 : y]);
  for (const n of m.npcs) { if (n.pal === PALS.guard && n.x === W0 - 3) n.x = W - 3; if (n.pal === PALS.guard && n.y === H0 - 3) n.y = H - 3; }
  const pave = (x, y) => { if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return; const c = t[y][x]; if (c === 'x' || c === 'D' || c === 'S') return; t[y][x] = c === '~' ? '=' : ','; };
  const hline = (y, x0, x1) => { for (let x = x0; x <= x1; x++) pave(x, y); };
  const vline = (x, y0, y1) => { for (let y = y0; y <= y1; y++) pave(x, y); };
  const sign = (x, y, text) => { if (t[y] && ['.', 's', 'f'].includes(t[y][x])) { t[y][x] = 'S'; m.signs[x + ',' + y] = text; } };
  const free = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const c = t[y] && t[y][x]; if (c !== '.' && c !== 'T' && c !== 'f' && c !== 'b' && c !== 'r') return false; } return true; };
  // grandes allées (mêmes tracés que les cités : les sorties restent au même endroit)
  hline(10, W0 - 2, W - 3); hline(11, W0 - 2, W - 3); vline(13, H0 - 2, H - 3); vline(14, H0 - 2, H - 3);
  for (const y of [31, 32, 54, 55, 70, 71]) hline(y, 2, W - 3);
  for (const x of [40, 41, 70, 71]) vline(x, 2, H - 3);
  if (m.gates.e) for (let x = W - 3; x < W; x++) { t[10][x] = ','; t[11][x] = ','; }
  if (m.gates.s) for (let y = H - 3; y < H; y++) { t[y][13] = ','; t[y][14] = ','; }
  if (th.avenues) m.avenues = CITY_AVENUES;
  // bâtiments : maisons du monde, et tours ou ateliers seulement là où ça a du sens
  let resN = 0, offN = 0, facN = 0;
  const place = (kind, bx, by, bw, bh, o = {}) => {
    const dx = bx + Math.floor(bw / 2), dy = by + bh - 1;
    for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) t[y][x] = 'x';
    t[dy][dx] = 'D'; pave(dx, dy + 1);
    const key = kind === 'res' ? 'g' + (++resN) : kind === 'office' ? 'office' + (++offN) : 'factory' + (++facN), intId = `${id}~${key}`;
    const b = Object.assign({ kind: kind === 'res' ? 'house' : kind, x: bx, y: by, w: bw, h: bh, door: [dx, dy], city: name, bio, bare: th.bare ? 1 : 0, accent: th.roofs[0] }, o);
    if (kind === 'res') b.roof = th.roofs[(hashStr(id) + resN) % th.roofs.length];
    m.buildings.push(b);
    INT[intId] = { kind, parent: id, door: [dx, dy], sub: key, name: o.name, grand: 1 };
    m.warps.push({ x: dx, y: dy, to: intId, enter: true });
  };
  const flat = { flat: 1 }, tall = f => +(f * (0.85 + (hashStr(id + ':haut' + f) % 50) / 100)).toFixed(2);
  const houses = (x0, y0, x1, y1) => {
    for (let y = y0; y + 3 <= y1; y += 4) {
      for (let x = x0 + 1; x + 3 <= x1; x += 5) if (free(x, y, x + 3, y + 2)) {
        if (hashStr(id + ':jardin' + x + ',' + y) % 6 === 0) { const G = th.dry ? ['rssr', 'ssss', 'rssr'] : ['TffT', 'f~~f', 'ffff']; for (let yy = 0; yy < 3; yy++) for (let xx = 0; xx < 4; xx++) t[y + yy][x + xx] = G[yy][xx]; }
        else place('res', x, y, 4, 3);
      }
      hline(y + 3, x0 - 1, x1 + 1);
    }
  };
  const fill = (x0, y0, x1, y1, f) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (t[y] && t[y][x] === '.') { const c = f(x, y); if (c) t[y][x] = c; } };
  const water = th.dry ? 's' : '~';
  const B = {
    res: houses,
    parc(x0, y0, x1, y1) {
      for (let x = x0; x <= x1; x++) { pave(x, y0); pave(x, y1); } for (let y = y0; y <= y1; y++) { pave(x0, y); pave(x1, y); }
      const cx = (x0 + x1) >> 1, cy = (y0 + y1) >> 1; hline(cy, x0, x1); vline(cx, y0, y1);
      for (let y = cy - 2; y <= cy + 2; y++) for (let x = cx - 3; x <= cx + 3; x++) if (x > x0 && x < x1 && y > y0 && y < y1) t[y][x] = Math.abs(x - cx) <= 2 && Math.abs(y - cy) <= 1 ? water : 's';
      fill(x0 + 1, y0 + 1, x1 - 1, y1 - 1, () => { const r = R(); return r < 0.3 ? 'T' : r < 0.5 ? 'f' : null; });
      sign(x0 + 1, y1 - 1, (th.txt.parc || th.txt.q)(name));
    },
    place(x0, y0, x1, y1) {
      const cx = (x0 + x1) >> 1, cy = (y0 + y1) >> 1;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const edge = y === y0 || y === y1 || x === x0 || x === x1, cross = Math.abs(x - cx) <= 1 || Math.abs(y - cy) <= 1, ring = Math.abs(x - cx) <= 4 && Math.abs(y - cy) <= 3;
        if (edge || cross || ring) pave(x, y); else if (t[y][x] === '.') t[y][x] = th.dry ? ((x + y) % 4 ? '.' : 'r') : (x - x0) % 3 === 1 && (y - y0) % 3 === 1 ? 'T' : R() < 0.35 ? 'f' : '.';
      }
      for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 2; x <= cx + 2; x++) t[y][x] = Math.abs(x - cx) <= 1 && y === cy ? water : 's';
      if (th.lamps && id !== 'v1') for (const [x, y] of [[cx - 4, cy - 3], [cx + 4, cy - 3], [cx - 4, cy + 3], [cx + 4, cy + 3]]) if (t[y][x] === ',') t[y][x] = 'L';
      sign(cx - 2, cy + 3, (th.txt.place || th.txt.q)(name));
    },
    jardin(x0, y0, x1, y1) {   // parterres : haies basses, fleurs, allées en croix
      const cx = (x0 + x1) >> 1, cy = (y0 + y1) >> 1;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        if (y === y0 || y === y1 || x === x0 || x === x1 || x === cx || y === cy) { pave(x, y); continue; }
        if (t[y][x] !== '.') continue;
        const ex = Math.min(x - x0, x1 - x, Math.abs(x - cx)), ey = Math.min(y - y0, y1 - y, Math.abs(y - cy));
        t[y][x] = th.dry ? (R() < 0.25 ? 'f' : 's') : ex === 1 || ey === 1 ? 'b' : (x + y) % 2 ? 'f' : 'f';
      }
      t[cy][cx] = water;
      sign(x0 + 2, y0 + 1, (th.txt.jardin || th.txt.q)(name));
    },
    champs(x0, y0, x1, y1) {   // potagers clôturés, rangées de cultures
      for (let x = x0; x <= x1; x++) { if (t[y0][x] === '.') t[y0][x] = 'F'; if (t[y1][x] === '.') t[y1][x] = 'F'; }
      for (let y = y0; y <= y1; y++) { if (t[y][x0] === '.') t[y][x0] = 'F'; if (t[y][x1] === '.') t[y][x1] = 'F'; }
      const gx = (x0 + x1) >> 1; for (let y = y0; y <= y1; y++) pave(gx, y);
      fill(x0 + 1, y0 + 1, x1 - 1, y1 - 1, (x, y) => (y - y0) % 2 ? 'f' : 's');
      sign(gx + 1, y1 - 1, (th.txt.champs || th.txt.q)(name));
    },
    lac(x0, y0, x1, y1) {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2 - 1.5, ry = (y1 - y0) / 2 - 1.5;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        if (d < 0.75) t[y][x] = th.dry ? 's' : '~'; else if (d < 1.05) t[y][x] = 's'; else if (t[y][x] === '.' && R() < 0.25) t[y][x] = th.veg === 'roche' ? 'r' : 'T';
      }
      for (let x = Math.round(cx); x <= x1; x++) if (t[Math.round(cy)][x] === '~') t[Math.round(cy)][x] = '=';   // ponton
      sign(x0 + 1, y1 - 1, (th.txt.lac || th.txt.q)(name));
    },
    ronces(x0, y0, x1, y1) {   // quartier englouti : quelques maisons au milieu des épines
      houses(x0, y0, x1, y1);
      fill(x0, y0, x1, y1, () => R() < 0.55 ? 'b' : R() < 0.4 ? 'T' : null);
      sign(x0 + 1, y0, (th.txt.ronces || th.txt.q)(name));
    },
    ruines(x0, y0, x1, y1) {   // fondations éboulées : murets de pierres, sable, quelques abris debout
      for (let y = y0; y + 3 <= y1; y += 4) {
        for (let x = x0 + 1; x + 3 <= x1; x += 5) {
          if (!free(x, y, x + 3, y + 2)) continue;
          if (R() < (th.dry || th.bare ? 0.15 : 0.3)) { place('res', x, y, 4, 3); continue; }
          for (let yy = y; yy < y + 3; yy++) for (let xx = x; xx < x + 4; xx++) { const edge = yy === y || xx === x || xx === x + 3; t[yy][xx] = edge && R() < 0.75 ? (R() < 0.3 ? 'R' : 'r') : 's'; }
        }
        hline(y + 3, x0 - 1, x1 + 1);
      }
      sign(x0 + 1, y0, (th.txt.ruines || th.txt.q)(name));
    },
    cratere(x0, y0, x1, y1) {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2 - 1, ry = (y1 - y0) / 2 - 1;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2; if (d < 0.8) t[y][x] = d < 0.2 && R() < 0.3 ? 'R' : 's'; else if (d < 1.1) t[y][x] = R() < 0.6 ? 'r' : 's'; }
      sign(x0 + 1, y1 - 1, (th.txt.cratere || th.txt.q)(name));
    },
    rochers(x0, y0, x1, y1) {   // piliers et blocs de roche, avec un abri ou deux
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (t[y][x] === '.') { const r = R(); t[y][x] = r < 0.12 ? 'R' : r < 0.32 ? 'r' : r < 0.36 ? 'f' : '.'; }
      const hx = x0 + 2, hy = y0 + 2; if (x1 - x0 > 8 && y1 - y0 > 6) { for (let y = hy; y < hy + 4; y++) for (let x = hx; x < hx + 5; x++) t[y][x] = '.'; place('res', hx, hy, 4, 3); }
      sign(x1 - 1, y1 - 1, (th.txt.rochers || th.txt.q)(name));
    },
    cercle(x0, y0, x1, y1) {   // cercle de pierres levées
      const cx = (x0 + x1) >> 1, cy = (y0 + y1) >> 1, r = Math.min(x1 - x0, y1 - y0) / 2 - 1.5;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const d = Math.hypot(x - cx, (y - cy) * 1.15);
        if (d < r - 1) t[y][x] = d < 1.2 ? 'f' : (x === cx || y === cy) ? ',' : 's';
        else if (d < r + 0.6 && Math.round(Math.atan2(y - cy, x - cx) * 8 / Math.PI) % 2 === 0) t[y][x] = 'R';
        else if (t[y][x] === '.' && R() < 0.2) t[y][x] = th.veg === 'roche' ? 'r' : 'f';
      }
      for (let y = cy; y <= y1; y++) pave(cx, y);
      sign(cx + 1, Math.round(cy + r) + 1 <= y1 ? Math.round(cy + r) + 1 : y1, (th.txt.cercle || th.txt.q)(name));
    },
    bureaux(x0, y0, x1, y1) {
      for (let x = x0 + 1; x + 4 <= x1; x += 6) { const h = Math.min(7, y1 - y0 - 1); if (h >= 5 && free(x, y0, x + 3, y0 + h - 1)) place('office', x, y0, 4, h, Object.assign({ floors: tall(3.4 + (x % 3)), name: `Tour ${['de Verre', 'Semence', 'Aurore', 'Sève', 'Renouveau'][(x + offN) % 5]}` }, flat)); }
      hline(Math.min(y1, y0 + 7), x0 - 1, x1 + 1);
      houses(x0, y0 + 9, x1, y1);
      sign(x0 + 1, Math.min(y1, y0 + 8), (th.txt.bureaux || th.txt.q)(name));
    },
    activites(x0, y0, x1, y1) {
      const fx = x0 + 1; if (x1 - x0 >= 11 && y1 - y0 >= 6 && free(fx, y0, fx + 8, y0 + 4)) place('factory', fx, y0, 9, 5, Object.assign({ floors: 2, name: ({ f1: 'Forge des survivants', f4: 'Centrale du Silo-7', n4: 'Ateliers de Forge-Tobias' })[id] || `Ateliers de ${name}`, depot: REGION_OF[id] === 'cendre' ? 0 : 1 }, flat));
      hline(y0 + 5, x0 - 1, x1 + 1);
      if (th.dry) B.ruines(x0, y0 + 7, x1, y1); else houses(x0, y0 + 7, x1, y1);
    },
  };
  const small = th.mix.includes('res') ? 'res' : th.mix.includes('ruines') ? 'ruines' : 'rochers';
  const blocks = [
    [29, 2, 38, 8], [43, 2, 68, 8], [73, 2, 97, 8],
    [29, 14, 38, 29], [43, 13, 68, 29], [73, 13, 97, 29], [2, 24, 11, 29], [16, 24, 27, 29],
    [2, 34, 11, 52], [16, 34, 38, 52], [43, 34, 68, 52], [73, 34, 97, 52],
    [2, 57, 11, 68], [16, 57, 38, 68], [43, 57, 68, 68], [73, 57, 97, 68],
    [2, 73, 11, 76], [16, 73, 38, 76], [43, 73, 68, 76], [73, 73, 97, 76],
  ];
  const mix = GRAND_MIX[id] || th.mix; let n = hashStr(id + ':quartiers'), bi = 0;
  blocks.forEach(([x0, y0, x1, y1]) => {
    const big = x1 - x0 >= 11 && y1 - y0 >= 9;
    let k = big ? mix[(n + bi++) % mix.length] : small;
    if (!B[k]) k = small;
    B[k](x0, y0, x1, y1);
  });
  // éclairage des allées, là où il y a des lanternes dans ce monde
  if (th.lamps && id !== 'v1') {   // à Graineval-sous-Ronces, les lanternes sont interdites
    for (let x = W0; x < W - 3; x += 6) for (const y of [9, 12]) if (t[y][x] === '.') t[y][x] = 'L';
    for (let x = 4; x < W - 3; x += 7) for (const y of [30, 33, 53, 56, 69, 72]) if (t[y][x] === '.') t[y][x] = 'L';
  }
  // végétation propre au monde dans les espaces libres
  const isLane = (x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const c = t[y + dy] && t[y + dy][x + dx]; return c === ',' || c === 'D' || c === '='; });
  const veg = { ronce: () => R() < 0.5 ? 'b' : 'T', arbre: () => R() < 0.6 ? 'T' : 'f', fleur: () => R() < 0.25 ? 'T' : 'f', roche: () => R() < 0.6 ? 'r' : 's' }[th.veg];
  for (let i = 0; i < 900; i++) {
    const x = ri(R, 2, W - 3), y = ri(R, 2, H - 3); if ((x < W0 && y < H0) || t[y][x] !== '.') continue;
    if (!isLane(x, y) && R() < 0.4) t[y][x] = veg(); else if (R() < 0.25 && th.veg !== 'roche') t[y][x] = 'f';
  }
  // habitants des nouveaux quartiers
  const spots = [];
  for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) if ((x >= W0 || y >= H0) && (t[y][x] === ',' || t[y][x] === '.') && !m.warps.some(w => w.x === x && (w.y === y || w.y === y - 1))) spots.push([x, y]);
  th.lines.forEach((line, i) => {
    const s = spots.splice(Math.floor(R() * spots.length), 1)[0]; if (!s) return;
    m.npcs.push({ kind: 'npc', x: s[0], y: s[1], dir: pick(R, ['down', 'left', 'right', 'up']), pal: NPC_PALS[(hashStr(id) + i * 5 + 2) % NPC_PALS.length], text: line, wander: 2 });
  });
  sign(39, 12, th.txt.q(name));
  m.passLines = th.pass; m.passMax = th.passMax;
}

/* ---------- Intérieurs : les habitants parlent de leur monde ---------- */
const _genInteriorGrand = genInterior;
genInterior = function (id, def) {
  if (!def || !def.grand) return _genInteriorGrand(id, def);
  const th = GRAND_THEMES[REGION_OF[def.parent] || TOWNS[def.parent].reg];
  const m = _genInteriorGrand(id, def), R = rng(hashStr(id + ':voix'));
  if (def.kind === 'res') { m.name = `Maison · ${TOWNS[def.parent].name}`; for (const n of m.npcs) if (typeof n.text === 'string' && !n.script) n.text = pick(R, th.lines); }
  return m;
};
