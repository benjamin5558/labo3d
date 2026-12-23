// Ressemblance entre un énoncé et les modèles prêts à l'emploi. Calcul local, sans affichage ni réseau.
// Un énoncé est réduit à ses éléments (poulie, ressort, choc…), puis comparé à ceux de l'énoncé type.
// Règle : mieux vaut ne rien proposer que proposer un mauvais modèle.
(function (Labo) {
  'use strict';

  var MOTS_MIN = 4, MOTS_FORTE = 9;    // mots de l'énoncé avant de proposer, puis avant de demander
  var PROCHE = 0.5, FORTE = 0.72;      // part commune des éléments
  var COMMUN_MIN = 2, COMMUN_FORTE = 4;  // poids commun minimal

  // Sans accents, majuscules, apostrophes ni ponctuation, sauf la fin des phrases.
  function simplifier(texte) {
    return ' ' + String(texte || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/(^|\s)(\d{1,2}|[a-h])\s*\)/g, ' . ').replace(/œ/g, 'oe').replace(/²/g, '2').replace(/(\d)[.,](?=\d)/g, '$1').replace(/[.;:?!]+/g, ' . ')
      .replace(/[^a-z0-9.λμ]+/g, ' ').replace(/ +/g, ' ').trim() + ' ';
  }

  // Ce qui est exclu par l'énoncé (« sans frottement ») est retiré avant de chercher les éléments.
  var NEGATIONS = [
    / (sans|aucun|pas de|sans aucun) (frottements?|frictions?|resistance de l air)( de l air| solides?| fluides?)?(?= )/g,
    / (on neglige|en negligeant|negligeons|neglige) [a-z ]{0,20}(frottements?|frictions?|resistance de l air)( de l air)?(?= )/g,
    / (frottements?|frictions?|resistance de l air)( de l air| solides?| fluides?)? (est |sont |seront |supposes? )*neglige[a-z]*(?= )/g
  ];

  var FIL = '(fils?|cordes?|cables?|ficelles?|cordelettes?)';
  var CORPS = '(blocs?|caisses?|boites?|solides?|cubes?|masses?|objets?|corps|livres?|masselottes?|billes?|balles?|boules?|colis|palets?)';

  var DEUX = new RegExp(' (deux ' + CORPS + '|' + CORPS + ' a [a-z0-9 ]*' + CORPS + ' b|s1 [a-z0-9 .]* s2|m1 [a-z0-9 .]* m2) ');

  // [élément, poids, forme cherchée]. Poids : ce que pèse l'élément s'il est commun, absent ou en trop.
  // PIVOTS : absent d'un côté, le modèle n'est pas proposé. IMPORTANTS : absent d'un côté, il n'est
  // jamais « fort ». Les autres comptent seulement dans la part commune.
  var PIVOTS = [
    ['poulie', 3, / poulies? /],
    ['ressort', 4, / (ressorts?|elastiques? de raideur|raideurs?) /],
    ['choc', 3, / (chocs?|collisions?|percute(nt)?|heurte(nt)?|tamponne(nt)?|se plante(nt)?|encastre[a-z]*|incruste(nt)?|enfonce(nt)?|tombe [a-z ]{0,15}sur (le|un) (ressort|plateau)|restitution|rebondi[a-z]*|rebonds?) /],
    ['champ magnetique', 4, / (champs? magnetiques?|lorentz|induction magnetique) /],
    ['champ electrique', 4, / (champs? electriques?|electrostatiques?|armatures?|champs? electromagnetiques?|cyclotron|spectrometres?|selecteur|difference de potentiel|tension de \d+|volts?) /],
    ['induction', 5, / (courants?|electromotrice|induite?s?|laplace|conduct[a-z]*|spires? (de|circulaire|rectangulaire)|solenoides?|aimants?|cadre) /],
    ['plan incline', 3, / (plans? inclines?|(plans?|planches?|surfaces?) [a-z ]{0,20}incline[a-z]*|pentes?|rampes?|toboggans?) /],
    ['boucle', 4, / (boucles? (circulaires?|verticales?)|loopings?|loop|tour complet de la boucle) /],
    // Calculés à part : avec un mot de rotation, le cerceau du modèle ; sans, un cercle fixe.
    ['cerceau', 4, /./], ['cercle fixe', 4, /./],
    ['roulement', 4, / (roul[a-z]* sans glisse[a-z]*|roulements?) /],
    ['roule et glisse', 4, / (roul[a-z]* et glisse[a-z]*|glisse[a-z]* et roul[a-z]*|roulement avec glissement) /],
    ['orbite', 4, / (satellites?|orbites?|orbital[a-z]*|perigees?|apogees?|sondes? spatiales?|station spatiale) /],
    ['tige', 4, / (tiges?|barres?|barreaux?|pendules? pesants?|regles?|poutres?) /],
    ['acceleration angulaire', 4, /./], ['axe ailleurs', 4, /./],      // calculés à part
    ['tir', 3, new RegExp(' (projectiles?|portee|tirs?|obus|lancers?|on lance|lancent|lance (une?|la|le|les)|lancee? [a-z0-9 ]{0,40}(angle|horizontale)|catapultes?|canons?) ')],
    ['trou de la table', 4, / (oeillets?|trous?|orifices?|percee?) /],
    ['autre astre', 4, / (soleil|lune|mars|jupiter|venus|saturne|planetes?|cometes?|asteroides?|geostationnaires?|trou noir) /],
    ['eau', 4, / (eau|huile|liquides?|immerge[a-z]*|archimede|glycerine|piscine|navires?|bateaux?|flott[a-z]*) /],
    ['optique', 5, / (lentilles?|miroirs?|focales?|dioptres?|lumiere|lumineux|prismes?|optiques?|interferences?|diffraction) /],
    ['circuit', 5, / (circuits?|condensateurs?|bobines?|resistances? r|resistors?|generateurs?|intensite du courant|courant electrique|ohms?|dipoles?) /],
    ['thermodynamique', 5, / (gaz|temperatures?|chaleurs?|thermiques?|thermodynamiques?|pistons?|calorimetres?|entropie) /],
    ['ondes', 5, / (ondes?|sonores?|acoustiques?|longueurs? d onde|corde vibrante) /],
    ['quantique', 5, / (photons?|quantiques?|noyaux?|radioactiv[a-z]*|desintegration) /],
    ['fusee', 5, / (fusees?|ejectant|ejection|ejecte[a-z]*|reacteurs?|masse variable) /],
    ['vehicule', 4, / (voitures?|automobiles?|vehicules?|camions?|motos?|cyclistes?|velos?|trains?|ascenseurs?|avions?|manege|virages?|routes?|skieurs?|skieuses?|luges?) /],
    ['statique', 4, / (echelles?|treillis|appuis|appuyee? contre|murs?|ponts?|leviers?|balancoires?) /],
    ['disque', 4, / (disques?|volants?|toupies?|gyroscopes?|roues?|treuils?|tambours?|enroule[a-z]*|yoyo|tabouret|patineu[a-z]*) /],
    ['cone', 4, / (cones?|coniques?|bols?|cuvettes?|hemisphe[a-z]*|demi cercle|demi sphere|igloo|dome) /],
    ['choc au sol', 4, / (parachut[a-z]*|puits|falaise|immeuble|tour de \d+) /],
    ['superposes', 4, / (superpose[a-z]*|empile[a-z]*|pose[a-z]* sur (un autre|le premier|le deuxieme|le second)|l un sur l autre) /],
    // Plusieurs exemplaires de ce qui est seul dans les modèles.
    ['plusieurs', 4, / (deux|trois|quatre|plusieurs|2|3|double|doubles|seconde?|deuxieme) (poulies?|ressorts?|pendules?|plans?|tiges?|barres?|satellites?|charges?|particules?|cerceaux|projectiles?) /],
    ['trois corps', 4, new RegExp(' (de chaque cote|deux masses (suspendues|accrochees|qui pendent)|(trois|quatre|3|4) (' + CORPS + '|chariots|wagons)) ')],
    ['oscillations forcees', 4, / (sinusoidal[a-z]*|resonance|excit[a-z]*|entretenue?s?|forcees?|pulsation excitatrice) /],
    ['chute', 4, / (chute libre|bascule[a-z]*|vent) /],
    ['quadratique', 4, / (quadratiques?|carre de la vitesse|carre de sa vitesse|k ?v2) /],
    ['plan mobile', 4, / (plans? [a-z ]{0,12}mobiles?|coins? mobiles?|le plan (glisse|recule|se deplace)) /],
    ['axe au centre', 4, / (autour de son (centre|milieu)|passant par son (centre|milieu)|en son (centre|milieu)) /],
    ['choc en mouvement', 3, / (sens (inverse|oppose|contraire)s?|l un vers l autre|rattrape[a-z]*|deux en mouvement) /],
    // Calculés à part :
    ['choc oblique', 4, /./], ['compression', 4, /./], ['deux parties', 4, /./], ['fil sans poulie', 3, /./],
    ['couple', 4, / (poulies? mobiles?|poulies? fixes? et|palans?|moufles?|chaines?|pendules? (doubles?|couples?|elliptiques?|inverses?|de torsion|de foucault)|atwood|billard|petanque|balistiques?|de part et d autre) /],
    ['support mobile', 4, / point (de suspension|d attache|d accrochage) [a-z ]{0,25}(oscill[a-z]*|mobile|deplace|accelere|anime) /],
    ['creux', 4, / (creux|creuses?|tubes?) /],
    ['transfert', 4, / (hohmann|transferts?|changement d orbite|liberation|rentree atmospherique) /],
    ['rupture', 4, / (casse|rompt|coupe|rupture|clou|butee|obstacle|explose[a-z]*|eclate[a-z]*) /],
    ['poulie lourde', 4, / (inertie [a-z ]{0,20}poulies?|poulies? [a-z ]{0,30}(inertie|homogenes?|pleines?)|poulies? [a-z ]{0,12}de masses? (?!neglig)|masse de la poulie(?! (est )?neglig)) /],
    ['force exterieure', 3, / (forces? (constantes?|horizontales?|exterieures?|de traction)|(tiree?|poussee?) (par|avec|vers) [a-z ]{0,30}forces?|soul[a-z]*|monter|hisse[a-z]*|grues?|fournir) /],
    ['depart lance', 3, /./],           // calculé à part
    ['tige sur un axe', 1, /./], ['deux corps', 3, /./],              // calculé à part
    ['moteur', 3, / (moteurs?|motorise[a-z]*|treuil|force motrice|remorque[a-z]*|tract[a-z]*) /]
  ];
  var IMPORTANTS = [
    ['pendule', 3, new RegExp(' (pendules?( simples?)?|' + CORPS + ' [a-z0-9 ]{0,40}(suspendue?|accrochee?|attachee?|fixee?|bout)[a-z0-9 ]{0,25} ' + FIL + ') ')],
    ['frottement solide', 2, / (coefficients? (de |d )?(frottements?|frictions?|adherences?)|coefficients? [a-z ]{0,20}(statiques?|cinetiques?|dynamiques?)|frottements? (solides?|secs?|statiques?|cinetiques?|dynamiques?)|frictions?|coulomb|μ[a-z0-9]*|coefficients? sont) /],
    ['frottement fluide', 2, / (frottements? (fluides?|visqueux|de l air|lineaires?)|resistance de l air|force de l air|amorti[a-z]*|visqueu[a-z]*|trainee|proportionnelle a (la|sa) vitesse|l air exerce|pseudo periode|regime (critique|aperiodique|pseudo periodique)) /],
    ['table', 2, / (tables?|plateau horizontal|plan horizontal|surface horizontale) /],
    ['masse suspendue', 2, /./],         // calculé à part
    // Présents dans l'énoncé seulement : le modèle a une autre situation. Calculés à part.
    ['autre particule', 2, /./], ['zone limitee', 2, /./], ['orbite sans ellipse', 2, /./], ['orbite changee', 2, /./],
    ['lance en bas', 2, /./], ['cercle seul', 2, /./],
    ['particule', 3, / (particules?|protons?|electrons?|ions?|alpha|charge(s|e)? q) /],
    ['ressort horizontal', 3, / (ressorts? [a-z ]{0,20}horizonta[a-z]*|horizontalement [a-z ]{0,40}ressorts?) /],
    ['sphere et cylindre', 3, /./],      // calculé à part
    ['tournant', 2, / (tourne [a-z ]{0,30}(diametre|vitesse angulaire|axe vertical)|en rotation (autour|uniforme)|vitesse (angulaire|de rotation) constante) /]
  ];
  var AUTRES = [
    ['chariots', 1, / (chariots?|wagons?|wagonnets?) /],
    ['bille', 1, / (billes?|balles?|boules?|ballons?|spheres?|perles?) /],
    ['bloc', 1, / (blocs?|caisses?|boites?|solides?|cubes?|colis|palets?|livres?|seaux?) /],
    ['fil', 1, new RegExp(' ' + FIL + ' ')],
    ['lache', 1, / (lach[a-z]*|abandonn[a-z]*|sans vitesse) /],
    ['ecarte', 1, / (ecart[a-z]*|oscill[a-z]*|petits angles) /],
    ['sable', 1, / sable /],
    ['rail', 1, / (rails?|gouttieres?|glissieres?|pistes?) /],
    ['cercle', 1, / (cercles?|circulaires?) /],
    ['helice', 1, / (helices?|helicoidal[a-z]*) /],
    ['terre', 1, / terre /],
    ['stabilite', 1, / (stabilite|stables?|instables?) /],
    ['elastique', 1, / (elastiques?|accroches|colles|restent (accroches|colles|solidaires)|quantite de mouvement) /],
    ['tension', 1, / tensions? /],
    ['inertie', 1, / (moments? d inertie|homogenes?) /]
  ];
  var IMPLIQUE = { pendule: ['fil'], poulie: ['fil'], boucle: ['rail', 'cercle'], cerceau: ['cercle'],
    tige: ['inertie'], roulement: ['inertie'] };

  var POIDS = {}, GENRE = {};
  [[PIVOTS, 'pivot'], [IMPORTANTS, 'important'], [AUTRES, 'autre']].forEach(function (groupe) {
    groupe[0].forEach(function (e) { POIDS[e[0]] = e[1]; GENRE[e[0]] = groupe[1]; });
  });

  var EXTREMITE = '(extremites?|bouts?|centre|milieu|point|haut|bas|sommet)';
  // « à L/4 de son extrémité », « à 20 cm du centre », « au tiers de sa longueur » : l'axe n'est pas au bout.
  var AXE_AILLEURS = [
    / l [3-9] (?!(m|cm|mm|kg|g) )/,
    new RegExp(' (l 2|\\d+ (m|cm|mm)|quart|tiers|distance( [a-z0-9]{1,2})?) (de |du |d )((son|sa|l|une|un|l une de ses|la|le|cette) )?' + EXTREMITE + ' '),
    / (quart|tiers) (de |d )((la|sa|une) )?(longueur|tiges?|barres?|barreaux?|regles?) /,
    / axe [a-z ]{0,12}vertical /
  ];
  var ROTATION = / (tourn[a-z]*|rotation|vitesse angulaire|pivot[a-z]*) /;

  // Le nombre qui suit « charge » ou « masse » est-il un autre que celui du proton (1,6e-19 C ; 1,67e-27 kg) ?
  function autreValeur(t, grandeur, attendu) {
    var m = new RegExp(' ' + grandeur + ' ((q|m|e|est|de|vaut|egale|a|electrique) ){0,3}(\\d+)').exec(t);
    return !!m && !attendu.test(m[3]);
  }

  // Les éléments d'un texte, et son nombre de mots.
  function lire(texte) {
    var t = simplifier(texte);
    NEGATIONS.forEach(function (n) { t = t.replace(n, ' '); });
    t = t.replace(/ +/g, ' ');
    var trouves = new Set();
    [PIVOTS, IMPORTANTS, AUTRES].forEach(function (groupe) {
      groupe.forEach(function (e) { if (e[2].source !== '.' && e[2].test(t)) trouves.add(e[0]); });
    });
    function a(e) { return trouves.has(e); }

    // Ce qui dépend de plusieurs mots.
    // « Lancé du sol … à 40° » : l'angle peut être loin du verbe.
    if (/ lancee?s? (du|depuis le|au niveau du) sol /.test(t) && (/\d\s*°/.test(texte) || / angle /.test(t))) trouves.add('tir');
    if (/ (cerceaux?|cercle vertical|guide circulaire|anneau circulaire) /.test(t)) {
      if (ROTATION.test(t)) trouves.add('cerceau');
      // Une gouttière en cercle vertical ressemble à la boucle, sans son lâcher en hauteur.
      else if (/ cercle vertical /.test(t) && / (gouttieres?|rails?|glissieres?|pistes?) /.test(t)) {
        trouves.add('boucle');
        trouves.add('cercle seul');
      } else trouves.add('cercle fixe');
    }
    if (a('boucle')) {
      trouves.delete('plan incline');            // la pente qui mène à la boucle
      // Une petite voiture glisse sur la piste comme la bille.
      if (!/ (voitures?|automobiles?|vehicules?|camions?|motos?|cyclistes?|velos?|trains?|avions?|routes?) /
        .test(t.replace(/ (petites? voitures?|voitures? (miniatures?|jouets?)) /g, ' '))) trouves.delete('vehicule');
      // Le modèle lâche la bille en hauteur : lancée en bas avec une vitesse donnée, c'est un autre départ.
      if (/ (lancee?s?|propulsee?s?|lance|vitesse (initiale|v0|horizontale|d entree)|vitesse [a-z ]{0,30}(donner|communiquer|imprimer)|\d+ (m s|km h)) /
        .test(t.replace(/ (sans vitesse( initiale)?|(avec une )?vitesse( initiale)? (est )?nulle) /g, ' '))) trouves.add('lance en bas');
    }
    // Le modèle est un proton : un électron tourne près de 2000 fois plus vite, dans l'autre sens.
    if (a('champ magnetique')) {
      if (/ (electrons?|positons?|positrons?|muons?|ions?|cations?|anions?|alpha|deutons?|deuterons?|isotopes?|noyaux?|antiprotons?|negative?s?|negativement) /.test(t) ||
          autreValeur(t, '(?:charges?|q)', /^16/) || autreValeur(t, 'masses?', /^(167|17$)/) ||
          /(particules?|noyaux?|rayon(s|nement)?)\s*[αβ]/i.test(texte) ||
          /(charges?|q)( électrique)?( de| est| vaut| égale à)?\s*(q\s*)?=?\s*[-−–]\s*(e(?![a-z])|\d)/i.test(texte)) trouves.add('autre particule');
      if (/ (largeur|epaisseur|\d+ (m|cm|mm) (de )?(large|largeur|long|longueur|profondeur|epaisseur)|deviation|deviee?s?|bande|a la sortie|sort (de|du)|limitee?) /.test(t)) trouves.add('zone limitee');
    }
    if (a('orbite')) {
      if (!/ (perigees?|apogees?|ellip[a-z]*|excentri[a-z]*|demi grand axe) /.test(t)) trouves.add('orbite sans ellipse');
      if (/ (manoeuvres?|allum[a-z]*|frein[a-z]*|atmosphere|circulaires?|circularis[a-z]*|impulsion|variations? de vitesse|(nouvelle|autre) (orbite|trajectoire)|orbite (initiale|finale)) /.test(t)) trouves.add('orbite changee');
    }
    if (/ (suspendue?s?|pend|pendent|pendant dans|soutient|pendue?|accrochee?|retient) /.test(t) && (a('poulie') || a('trou de la table') || a('table'))) trouves.add('masse suspendue');
    if (/ cylindres? /.test(t) && / (spheres?|boules?|billes?) /.test(t)) trouves.add('sphere et cylindre');
    // Les modèles partent du sol pour un tir, et du repos sur un plan incliné ou au bout d'un fil.
    if (a('tir') && / (d une hauteur|depuis une hauteur|a une hauteur|toits?|balcons?|du haut|table) /.test(t)) trouves.add('depart lance');
    if ((a('plan incline') || a('pendule') || a('tige')) && !a('tir') &&
        / (lancee?|avec une vitesse|vitesse initiale (de|v0) [a-z0-9]*|remonte[a-z]*) /.test(t.replace(/ sans vitesse initiale /g, ' '))) trouves.add('depart lance');
    // Une tige sans masse n'est qu'un fil ; avec une masse au bout, ce n'est plus la tige seule.
    if (a('tige') && / (tiges?|barres?|barreaux?) [a-z ]{0,20}(masses? neglig|sans masse|legere)/.test(t)) {
      trouves.delete('tige');
      trouves.add('fil');
    } else if (a('tige') && / (masse ponctuelle|bille|boule|surcharge|anneaux?|perles?|bagues?) /.test(t)) trouves.add('plusieurs');
    if (a('tige') && / (axe|pivot[a-z]*|articulee?|charniere|liaison) /.test(t)) trouves.add('tige sur un axe');
    if (a('tige') && AXE_AILLEURS.some(function (r) { return r.test(t); })) trouves.add('axe ailleurs');
    // Demandée pour une tige qui oscille ; ailleurs, c'est un corps qui tourne.
    if (!a('tige') && / accelerations? angulaires? /.test(t)) trouves.add('acceleration angulaire');
    // Un pendule tenu par deux fils n'est pas un pendule simple.
    if (a('pendule') && !a('poulie') && / (deux|trois|quatre|plusieurs|double|chaque|chacun des|[2-9]) (fils?|cordes?|cables?|ficelles?|cordelettes?|chaines?) /.test(t)) trouves.add('plusieurs');
    // « frottement » seul : solide sur une surface, fluide pour un ressort ou un tir.
    if (/ (frottements?|rugueu[a-z]*) /.test(t) && !a('frottement solide') && !a('frottement fluide')) {
      trouves.add(a('ressort') || a('tir') || a('pendule') ? 'frottement fluide' : 'frottement solide');
    }
    // La suspension d'un ressort, d'une poulie ou d'une tige n'est pas un pendule.
    if (a('pendule') && !/ pendules? simples? /.test(t) && (a('poulie') || a('trou de la table') || a('tige'))) trouves.delete('pendule');
    if (a('pendule') && !/ pendules? /.test(t) && a('ressort') && !new RegExp(' ' + FIL + ' ').test(t)) trouves.delete('pendule');
    if (a('tige') && / pendules? pesants? /.test(t)) trouves.delete('pendule');
    if (/ (roule|roulent|rouler|roulant) /.test(t) && / (spheres?|cylindres?|boules?|billes?) /.test(t) && !a('chariots')) trouves.add('roulement');
    if (a('plan incline') && !a('roulement') && / (spheres?|cylindres?|boules?|disques?) /.test(t)) trouves.add('roule et glisse');
    if (a('plan incline') && / (sol|plan|partie|surface|piste) horizontale? /.test(t)) trouves.add('deux parties');
    if (a('plan incline') && !a('poulie') && new RegExp(' ' + FIL + ' ').test(t)) trouves.add('fil sans poulie');
    if (a('poulie') && / inertie /.test(t)) trouves.add('poulie lourde');
    if (a('ressort') && / (comprim[a-z]*|compression|pose au sol|pose sur le sol) /.test(t)) trouves.add('compression');
    if (/ pendules? /.test(t)) trouves.add('ecarte');
    if (a('pendule') && / (tour complet|tout le tour|fait tourner|plan vertical) /.test(t)) trouves.add('depart lance');
    if (a('choc') && / (angle|direction|devie[a-z]*|obliques?) /.test(t) && !a('pendule')) trouves.add('choc oblique');
    if (a('champ magnetique') && / (immobile|au repos|varie|variable) /.test(t)) trouves.add('induction');
    if (a('pendule') && a('chariots')) trouves.add('vehicule');
    // Deux corps à la fois sur un même plan ou au bout de fils : les modèles sans poulie ni choc n'en ont qu'un.
    if (!a('poulie') && !a('choc') && !a('roulement') && !a('trou de la table') && DEUX.test(t)) trouves.add('deux corps');
    if (a('roulement')) trouves.delete('frottement solide');
    Object.keys(IMPLIQUE).forEach(function (e) { if (a(e)) IMPLIQUE[e].forEach(function (x) { trouves.add(x); }); });
    return { elements: trouves, mots: t.split(' ').filter(function (m) { return /[a-z]/.test(m); }).length };
  }

  var connus = new WeakMap();                    // lecture des modèles, faite une fois
  function lireModele(m) {
    if (!connus.has(m)) {
      connus.set(m, { type: lire(m.enonce), permis: lire([m.titre, m.enonce].concat(m.motsCles).join(' . ')).elements });
    }
    return connus.get(m);
  }

  function comparer(texte, modele) {
    var commun = 0, ecart = 0, sur = true;
    texte.elements.forEach(function (e) {
      if (modele.permis.has(e)) commun += POIDS[e];
      else {
        if (GENRE[e] === 'pivot') ecart = Infinity;
        ecart += POIDS[e];
        if (GENRE[e] === 'important') sur = false;
      }
    });
    modele.type.elements.forEach(function (e) {
      if (texte.elements.has(e)) return;
      if (GENRE[e] === 'pivot') ecart = Infinity;
      ecart += POIDS[e] / 2;
      if (GENRE[e] === 'important') sur = false;
    });
    var part = commun ? commun / (commun + ecart) : 0;
    if (part < PROCHE || commun < COMMUN_MIN || texte.mots < MOTS_MIN) return null;
    return { score: part, commun: commun,
      niveau: sur && part >= FORTE && commun >= COMMUN_FORTE && texte.mots >= MOTS_FORTE ? 'forte' : 'proche' };
  }

  // Le modèle qui ressemble le plus à l'énoncé : {modele, niveau, score}, ou null.
  // niveau : 'proche' (à proposer) ou 'forte' (à demander avant de créer). modeles : ceux du catalogue.
  Labo.trouverModele = function (texte, modeles) {
    var lu = lire(texte), meilleur = null;
    modeles.forEach(function (m) {
      var r = comparer(lu, lireModele(m));
      if (r && (!meilleur || r.score > meilleur.score || (r.score === meilleur.score && r.commun > meilleur.commun))) {
        meilleur = Object.assign(r, { modele: m });
      }
    });
    return meilleur && { modele: meilleur.modele, niveau: meilleur.niveau, score: meilleur.score };
  };
})(window.Labo = window.Labo || {});
