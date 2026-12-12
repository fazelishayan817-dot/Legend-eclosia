# Légendes Éclosia

Un RPG de créatures en pixel art, jouable directement dans le navigateur (ordinateur ou téléphone).

## Jouer

Une fois GitHub Pages activé, le jeu est accessible ici :

**https://fazelishayan817-dot.github.io/Legend-eclosia/**

## Contenu

- Deux continents et dix régions des Quatre Terres, chacun avec son biome (neige, volcan, plage, jungle, montagne, désert, marais…)
- Des villes qui grandissent au fil de l'histoire : maisons, centre commercial, usine, quartier d'affaires, chantiers
- Une carte du monde et un atlas illustré
- Une couche société et géopolitique : élections, réputation, laissez-passer, opinions des habitants
- Mode paysage adapté au téléphone, avec un bouton pour forcer la rotation

## Commandes

- Clavier : flèches pour se déplacer, Entrée ou A pour valider, Échap pour le menu
- Téléphone : croix directionnelle et boutons tactiles à l'écran

## Lancer en local

Aucun outil à installer. Il suffit d'un petit serveur web statique à la racine du dépôt :

```
python3 -m http.server 8000
```

Ouvrir ensuite http://localhost:8000 dans le navigateur.

## Sauvegardes

La progression est enregistrée dans le navigateur (localStorage). Elle est propre à chaque adresse : une partie commencée sur une autre version du jeu ne se retrouve pas automatiquement ici.

## Nouveautés

- **Combats** : 187 capacités, dont 6 capacités signature (starters et légendaires), coups multiples, confusion, poison grave, précision et esquive
- **Météo en combat** : soleil, pluie, tempête de sable et grêle, posées par des capacités ou des talents, et reprises du temps qu'il fait sur la carte
- **Talents** : une capacité passive par lignée, visible dans le résumé (touche A)
- **Objets à faire tenir** : baies, amulette, bandeau, lentille, écharpe, ceinture, cristaux de type (menu Équipe, puis Objet)
- **Natures, points d'entraînement et amitié** pour chaque créature
- **Évolutions variées** : pierres d'éveil, évolution plus tôt avec une forte amitié ou au bon moment de la journée
- **Parchemins** : apprendre une capacité à une créature du bon type, réutilisables
- **Menu Activités** : pension et œufs, défi du jour, succès, Tour des Échos (après 8 badges), pêche face à l'eau
- **Rencontres selon l'heure** : plus de créatures Ombre et Esprit la nuit, plus de Lumière et Flore le jour
- **Options** : IA experte, contraste élevé, sons écrits à l'écran, volumes de la musique et des sons, export et import de la sauvegarde
- **Hors ligne** : une fois chargé en ligne, le jeu reste jouable sans connexion
- **Casinos** : un casino dans chaque cité, au bas du vieux centre. Jetons au guichet (20 jetons offerts à la première visite, 30 par jour chez l'hôtesse), machines à sous « Graine d'Or » sur 1, 3 ou 5 lignes, vingt-et-un aux couleurs Feu, Eau, Flore et Foudre, roulette, et un comptoir des lots (objets rares, Éclos, et même un Éclos chromatique)
- **Repaires** : dans une cité sur trois environ, le casino cache le repaire d'une faction (les restes de l'Ordre Éclipse dans les Quatre Terres, l'Ordre Racine à Éclosia, la Chaîne dans les Terres voisines). Un faux vigile garde une machine « hors service » ; derrière, un escalier mène aux sbires, à un lieutenant et au chef du repaire, qui peut rendre sa dernière créature colossale. Un coffre de jetons volés attend au fond
- **Éclos Dominants** : près de chaque chemin du monde ouvert, un antre de lumière rouge abrite une créature géante, différente chaque jour. Aura qui augmente toutes ses statistiques, PV doublés, bouclier à mi-vie (chaque coup retire une couche, deux si c'est super efficace), double attaque, onde qui efface tes bonus, et 12 tours pour la vaincre. Une fois K.O., une seule Sphère pour la capturer, avec de très bons gènes
- **3D plus naturelle** : six espèces d'arbres selon le biome (feuillus, arbres ovales, sapins, palmiers, cactus, arbres morts près des volcans), feuillages et rochers aux formes lissées, rochers taillés et moussus, buissons en touffes, vent dans les feuillages, collines douces loin des chemins, blocs aux arêtes adoucies et clôtures en bois rond
- **Bâtiments et arène 3D** : soubassements en pierre, appuis et linteaux de fenêtres, volets, gouttières, cheminées en brique, auvents et lanternes, corniches et climatiseurs sur les toits des immeubles ; dans l'arène de combat, plateformes de terre au bord irrégulier, vrais arbres, rochers, touffes d'herbe, fleurs, stalagmites et cristaux, congères, nénuphars et colonnes à chapiteau
- **Maisons réalistes** : murs selon la ville (crépi, colombages, brique, pierre, bardage bois) avec relief, tuiles canal ou ardoises en vrai relief, fenêtres encadrées à croisillons avec vitres qui reflètent le ciel, cheminées à pots en terre cuite, encadrement de porte, emblèmes posés sur le toit
- **Formes et bâtiments publics** : maisons à étage, à lucarnes ou à véranda ; boutique à store rayé et enseigne, centre de soins à marquise vitrée et croix lumineuse, labo à panneaux solaires et parabole, arènes et Ligue en pierre de taille avec marches et bannières ; tours de bureaux vitrées à ailettes, flancs fenêtrés qui s'allument la nuit, usines en brique à toit en sheds, centres commerciaux à sas vitré, casinos à marquise et guirlandes d'ampoules
- **Villes plus réalistes** : bâtiments plus hauts (une maison fait environ trois personnages, les tours ont plus d'étages), découpe en pointillés devant le joueur quand un bâtiment le cache, un plan différent selon la cité (quartiers retournés, jardins à bassin), eau des ports profonde avec reflets du ciel et écume le long des quais, pavés, dalles ou asphalte avec marquage, bordures de trottoir, gazon tondu et herbe piétinée, boîtes aux lettres, haies, jardinières, bancs, poubelles et voitures garées
- **Lumière et vie** : soleil qui suit l'heure réelle, brume légère au loin, ombres douces au pied des bâtiments, ombres de nuages, halos autour des réverbères la nuit, fumée des cheminées, volées d'oiseaux ; intérieurs avec tapis, chemins de table, vases, tableaux, plinthes et caisses enregistreuses
- **Cités de 150 m** : chaque cité fait maintenant 100 × 80 cases (environ 150 m × 120 m). Autour du centre, une grille d'avenues dessert de nouveaux quartiers : lotissements, parc à bassin, place du Marché à fontaine, tours de bureaux et entrepôts. Des passants marchent sur les trottoirs et s'arrêtent parfois ; on peut leur parler
- **Les autres mondes aussi** : les villes de l'Envers, des Six Îles, du Rêve, des Terres Brûlées, de Néo-Éclosia, d'Unaë et les lieux uniques font elles aussi 150 m, chacune dans son décor : ronces et maisons sombres dans l'Envers, potagers et bassins de pêcheurs aux Six Îles, parterres du Rêve, ruines et cratères dans les Cendres, tours et jardins à Néo-Éclosia, cercles de pierres à Unaë, rochers et lacs souterrains sous terre
- **Ambiance sonore** : vagues et mouettes au port, rumeur des grandes villes, vent en montagne, oiseaux le jour, grillons la nuit, pluie (Options > Sons d'ambiance)
- **Qualité 3D** : Options > Graphismes 3D (basse, moyenne, haute) pour garder le jeu fluide sur téléphone

## Activer le lien du jeu (GitHub Pages)

1. Sur GitHub, ouvrir le dépôt, puis **Settings** > **Pages**
2. Source : **Deploy from a branch**, branche **main**, dossier **/ (root)**, puis **Save**
3. Attendre quelques minutes : le jeu est en ligne à l'adresse indiquée plus haut

## Tests

```
node tests/donnees.test.js       # données et formules, sans navigateur
node tests/navigateur.test.js    # combats et activités simulés dans Chromium (Playwright requis)
```

## Polices

- Pixelify Sans (licence SIL Open Font)
- Levi Brush (titre et « Appuie sur A »)
