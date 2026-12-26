// Page d'une animation : scène, barre de temps, réglages, mesures, courbes et textes de la fiche.
// Le mouvement est calculé d'avance (enregistrement.js) ; la page montre un de ses instants.
// Tous les textes de la fiche passent par textContent.
(function (Labo) {
  'use strict';

  var DT_MAX = 0.05;           // s : retour d'un onglet caché ou recadrage, le mouvement ne saute pas
  var RALENTI = 0.3;
  var HORIZON = 10;            // s d'écran montrées par les courbes si le mouvement ne s'arrête pas
  var HORIZON_MAX = 20;        // au plus, pour un mouvement qui s'arrête ou se répète
  var PERIODES = 4;            // montrées, si le mouvement se répète
  var DUREE_MIN = 3;           // s : quatre périodes très courtes défileraient trop vite
  var SUITE = 0.2;             // part de la fenêtre gardée à la suite quand elle glisse
  var AVANCE = 2;              // s calculées au-delà de la fenêtre
  var CALCUL_MS = 6;           // calcul de la suite, par image
  var PREMIER_CALCUL_MS = 60;  // à l'ouverture : la plupart des mouvements sont alors déjà entiers
  var GLISSE_DUREE = 0.08;     // s : la fenêtre change de durée en douceur
  var ATTENTE_CALCUL = 0.15;   // s après un réglage, avant de recalculer la suite
  var RYTHME_MESURES = 0.1;    // s entre deux écritures des mesures : plus vite, illisible
  var RYTHME_COURBES = 0.03;
  var NEUF_MS = 12;            // par image, pour recalculer un mouvement depuis son départ
  var SCENE_MIN = 120;         // px gardés à la scène, onglets relevés au plus haut (téléphone)
  var VOLET_MIN = 60;          // px d’onglet ouvert : en dessous, autant l’abaisser
  var TOUCHE_PX = 8;           // un doigt qui bouge moins ne fait que toucher
  var LANCER = 0.8;            // px par ms : la poignée lancée vers le bas
  var ATTENTE_EPURE = 3000;    // ms avant que les commandes du plein écran se cachent
  var ECHELLE_MESURE = 10;     // s : passé qui choisit l'écriture d'une mesure
  var ECART_PANNEAUX = 8;      // px entre un panneau et le mouvement cadré
  var MEME_GESTE = 0.7;        // s entre deux crans d'un même réglage, au clavier ou en appuyant plusieurs fois
  var PROCHE = 10;             // px autour de la marque d'un changement où elle se lit
  var ATTENTE_APPUI = 0.4;     // s avant qu'un bouton − ou + maintenu ne continue
  var DUREE_APPUI = 4;         // s pour parcourir ensuite toute la plage
  var ATTENTE_ECHELLE = 0.5;   // s après un changement avant de réécrire une mesure devenue très petite
  var ATTENTE_CADRAGE = 0.25;  // s après un réglage : le recadrage bloque la page un instant
  var ATTENTE_3D = 300;        // ms avant de refaire une scène dont le contexte est perdu
  var PERTES_MAX = 3;          // de suite, en moins de PERTES_MS : au-delà, c'est à l'élève de relancer
  var PERTES_MS = 30000;
  var TRANCHE_MS = 6;          // calcul des vérifications entre deux images
  var MESURES_MAX = 5;         // au-delà, l'essentiel d'abord
  var COURBES_MAX = 3;
  var ESSENTIELLES = 4;        // mesures montrées d'abord ; moitié moins de courbes
  var VECTEURS_MAX = 4;        // au-delà, la légende ne montre d'abord que les symboles

  var compteur = 0;            // rend uniques les identifiants de chaque page ouverte

  function el(nom, classe, texte) {
    var e = document.createElement(nom);
    if (classe) e.className = classe;
    if (texte !== undefined) e.textContent = texte;
    return e;
  }
  function bouton(classe, texte) {
    var b = el('button', classe, texte);
    b.type = 'button';
    return b;
  }
  // N'écrit que ce qui change : la page n'est pas remise en forme pour rien.
  function ecrire(e, texte) { if (e.textContent !== texte) e.textContent = texte; }
  function unite(texte) { return texte ? (texte === '°' ? '' : '\u00a0') + texte : ''; }
  function compte(n, singulier, pluriel) { return n + ' ' + (n > 1 ? pluriel : singulier); }
  // « 1,6e-11 » -> « 1,60 × 10⁻¹¹ »
  function ecrirePuissances(texte) {
    return texte.replace(/(\d+(?:,\d+)?)e([+-]\d+)/g, function (tout, chiffres, exposant) {
      return Labo.formater(Number(chiffres.replace(',', '.') + 'e' + exposant), 2);
    });
  }

  // --- Temps réel ---

  // Unité dans laquelle une seconde d'écran, soit k secondes réelles, donne un nombre lisible.
  var TEMPS = [
    { nom: 'ans', s: 31557600, des: 1 }, { nom: 'jours', s: 86400, des: 1 }, { nom: 'h', s: 3600, des: 1 },
    { nom: 'min', s: 60, des: 1 }, { nom: 's', s: 1, des: 0.1 }, { nom: 'ms', s: 1e-3, des: 0.1 },
    { nom: 'µs', s: 1e-6, des: 0.1 }, { nom: 'ns', s: 1e-9, des: 0.1 }, { nom: 'ps', s: 1e-12, des: 0 }
  ];
  function uniteDeTemps(k) {
    var u = TEMPS.find(function (t) { return k / t.s >= t.des * (1 - 1e-9); });
    var facteur = k / u.s;
    return { nom: u.nom, facteur: facteur, decimales: Math.min(6, Math.max(0, Math.ceil(2 - Math.log10(facteur) - 1e-9))) };
  }

  // « ralenti 2 000 000 fois », ou rien en temps réel. vitesse : secondes réelles par seconde d'écran.
  function texteVitesse(vitesse) {
    if (Math.abs(vitesse - 1) < 1e-9) return '';
    var fois = vitesse < 1 ? 1 / vitesse : vitesse;
    var arrondi = Number(fois.toPrecision(2));
    return (vitesse < 1 ? 'ralenti ' : 'accéléré ') + (Math.abs(arrondi / fois - 1) > 1e-6 ? '≈ ' : '') +
      arrondi.toLocaleString('fr-FR') + ' fois';
  }

  // --- Page de refus ---

  function afficherRefus(conteneur, donnees, erreur) {
    var page = el('div', 'animation');
    var bloc = el('main', 'erreur');
    var titre = donnees && typeof donnees.titre === 'string' ? donnees.titre.slice(0, 200) : '';
    bloc.appendChild(el('h1', '', 'Cette animation ne peut pas être affichée'));
    if (titre) bloc.appendChild(el('p', 'erreur-titre', titre));
    bloc.appendChild(el('p', '', erreur.erreurs ? 'Sa fiche de données contient des erreurs :' : 'Raison :'));
    var liste = el('ul');
    (erreur.erreurs || [Labo.messageErreur(erreur)]).forEach(function (raison) {
      liste.appendChild(el('li', '', raison));
    });
    bloc.appendChild(liste);
    page.appendChild(bloc);
    conteneur.appendChild(page);
    return { moteur: null, detruire: function () { page.remove(); } };
  }

  // Affiche une fiche de données. options.corriger(section) remplit une rubrique « Modifier l'animation », placée
  // avant l'énoncé ; sans elle, pas de rubrique. options.modele : la fiche est un modèle prêt à l'emploi,
  // {enonce} est celui de l'élève, ou ''.
  // options.corrige : {titre, remplir(section), ouvrir()}, le corrigé, dans un onglet à côté de l'énoncé ; ouvrir() est
  // appelée quand il est montré.
  // options.telephone : la scène en haut, le reste dans des onglets.
  // Renvoie {moteur, voir(resultat), detruire()} ; moteur est null si la fiche est refusée.
  Labo.afficherAnimation = function (conteneur, donnees, options) {
    var fiche, moteur;
    try {
      fiche = Labo.compiler(donnees);
      var depart = Labo.valeursParDefaut(fiche);
      moteur = new Labo.Moteur(fiche, depart.p, depart.o);
    } catch (erreur) {
      return afficherRefus(conteneur, donnees, erreur);
    }
    return monter(conteneur, fiche, moteur, options || {});
  };

  function monter(conteneur, fiche, moteur, options) {
    var prefixe = 'labo' + (++compteur) + '-';
    var fin = new AbortController();             // retire les écouteurs et arrête les vérifications
    var page = el('div', options.telephone ? 'animation telephone' : 'animation');
    var vecteurs = fiche.donnees.vecteurs;
    var secondesReelles = fiche.donnees.secondesReelles;
    var temps = uniteDeTemps(secondesReelles);

    function ecouter(cible, type, f) { cible.addEventListener(type, f, { signal: fin.signal }); }

    // Un symbole qui nomme aussi une flèche de la scène en prend la couleur.
    var couleurs = new Map();
    vecteurs.forEach(function (v) { if (!couleurs.has(v.etiquette)) couleurs.set(v.etiquette, v.couleur); });
    function symbole(texte) {
      var s = el('span', 'symbole', texte);
      if (couleurs.has(texte)) Labo.teinter(s, couleurs.get(texte));
      return s;
    }
    // « r Rayon » : ajoute symbole et nom à un élément.
    function nommer(e, objet) {
      e.append(symbole(objet.symbole), ' ', objet.nom);
      return e;
    }
    function panneau(classe, titre) {
      var section = el('section', classe), entete = el('div', 'entete');
      entete.appendChild(el('h2', '', titre));
      section.appendChild(entete);
      return section;
    }

    // --- État de la page ---
    var pause = false, ralenti = false;
    var scene = null;
    var maintien = null;                         // bouton − ou + maintenu
    var cote = null;                             // panneau de droite, sur le PC
    var cadrage = null;                          // s avant le prochain recadrage, ou null
    var ecrireMesures = true;                    // à la prochaine image, sans attendre le rythme
    var PAS = Labo.PAS;

    // --- Enregistrement et instant montré ---
    // « moteur » est toujours dans l'état de l'instant montré, réglages de cet instant compris.
    var enregistrement = new Labo.Enregistrement(fiche, moteur.p, moteur.o);
    var morceau = enregistrement.morceaux[0];    // réglages montrés
    var tete = 0;                                // instant montré, s d'écran
    var voulu = null;                            // instant demandé mais pas encore calculé
    var debut = 0, duree = HORIZON;              // fenêtre des courbes et de la barre de temps
    var dureeVisee = HORIZON;                    // « duree » la rejoint en douceur
    var etapeDuree = '', finie = false;          // ce qui a déjà servi à choisir la durée
    var attenteCalcul = 0, premierCalcul = true;
    var saut = true;                             // l'instant montré n'est pas la suite du précédent
    var dessinerVite = true;                     // courbes à la prochaine image, sans attendre le rythme

    function placer(n) {
      var m = enregistrement.lire(moteur, n);
      if (m === morceau) return;
      morceau = m;
      relireReglages();
    }
    // Va à un instant, dans les deux sens.
    function allerA(t) {
      t = Math.max(enregistrement.premier * PAS, Math.min(t, debut + duree));
      var n = Math.round(t / PAS);
      voulu = n > enregistrement.fin && enregistrement.arret === null ? n : null;
      placer(n);
      tete = moteur.t;
      saut = dessinerVite = true;
      depuisChangement = 0;
      ecrireMesures = true;
      montrerInstant();
      ecrireHorloge();
    }
    // Le temps passe. L'instant montré est calculé tout de suite s'il ne l'est pas encore.
    function avancer(dt) {
      var n = Math.floor((tete + dt) / PAS + 1e-6);
      enregistrement.calculer(n);
      tete = n >= enregistrement.fin && enregistrement.arret !== null ? enregistrement.fin * PAS : tete + dt;
      placer(n);
      // La fenêtre glisse avant que la suite manque, sans jamais sauter ni dépasser la fin.
      var max = enregistrement.arret === null ? Infinity : enregistrement.fin * PAS - duree;
      debut = Math.max(debut, tete - duree, Math.min(tete - (1 - SUITE) * duree, max, debut + 3 * dt));
    }
    // Après un retour au bord gauche : montrer le passé d'avant, s'il est gardé.
    function recentrer() {
      var premier = enregistrement.premier * PAS;
      if (tete < debut + 0.1 * duree) debut = Math.max(premier, Math.min(debut, tete - duree / 2));
    }

    // Durée montrée : celle du mouvement s'il s'arrête, quelques périodes s'il se répète, sinon HORIZON.
    // Après un réglage en route, elle ne fait que grandir : les axes ne bougent pas pour rien.
    function choisirDuree() {
      var e = enregistrement, fin = e.fin * PAS, arrete = e.arret !== null && fin <= HORIZON_MAX;
      if (!arrete && fin < HORIZON) {
        dureeVisee = Math.max(dureeVisee, fin - debut);
        return;
      }
      // Une répétition trop lente pour se voir sur HORIZON est cherchée de nouveau sur HORIZON_MAX.
      var connu = fin >= HORIZON_MAX ? HORIZON_MAX : HORIZON;
      var etape = e.version + ' ' + (arrete ? 'arret' : connu);
      if (etape === etapeDuree) return;
      etapeDuree = etape;
      var vise = arrete ? Math.max(fin, PAS) : HORIZON;
      if (!arrete && !e.vifs) {
        var periode = e.periode(connu);
        if (periode) vise = Math.min(HORIZON_MAX, Math.max(DUREE_MIN, PERIODES * periode));
      }
      if (!e.vifs) dureeVisee = vise;
      else if (arrete || finie) dureeVisee = Math.max(dureeVisee, vise);
      finie = arrete;
    }
    function calculerSuite(ecoule) {
      attenteCalcul -= ecoule;
      if (attenteCalcul > 0) return;
      var jusqua = Math.max(HORIZON_MAX, debut + duree + AVANCE);
      enregistrement.calculer(Math.ceil(jusqua / PAS), premierCalcul ? PREMIER_CALCUL_MS : CALCUL_MS);
      choisirDuree();
      if (premierCalcul || calme || Math.abs(dureeVisee - duree) < 0.002 * dureeVisee) duree = dureeVisee;
      else duree += (dureeVisee - duree) * (1 - Math.exp(-ecoule / GLISSE_DUREE));
      debut = Math.max(debut, tete - duree);
      // La fin vient d'être trouvée : pas de vide après elle.
      if (enregistrement.arret !== null && !enregistrement.vifs) debut = Math.min(debut, Math.max(0, enregistrement.fin * PAS - duree));
      premierCalcul = false;
    }

    // Une erreur de la 3D laisse les réglages, les mesures et les courbes utilisables.
    function dansScene(action) {
      if (!scene) return;
      try {
        action(scene);
      } catch (erreur) {
        perdreScene(erreur);
      }
    }
    function perdreScene(erreur) {
      if (scene) scene.detruire();
      scene = null;
      cadreScene.replaceChildren(el('p', 'message', Labo.messageErreur(erreur)));
    }

    // Ce que les panneaux recouvrent de la scène, px. Le mouvement est cadré entre eux.
    function marges() {
      var r = cadreScene.getBoundingClientRect(), m = { haut: 0, droite: 0, bas: 0, gauche: 0 };
      if (page.classList.contains('plein')) return m;       // les commandes ne font que passer
      function eviter(e, cote) {
        var b = e.getBoundingClientRect();
        if (!b.width || !b.height || b.right <= r.left || b.left >= r.right || b.bottom <= r.top || b.top >= r.bottom) return;
        var pris = { haut: b.bottom - r.top, bas: r.bottom - b.top, gauche: b.right - r.left, droite: r.right - b.left }[cote];
        m[cote] = Math.max(m[cote], Math.round(pris + ECART_PANNEAUX));
      }
      if (tableau.offsetParent === poste) {      // sur une fenêtre étroite, les panneaux sont sous la scène
        eviter(panneauReglages, 'gauche');
        eviter(cote, 'droite');
      }
      if (fiche.vues.length) eviter(barreVues, 'haut');
      eviter(grande ? grande.bloc : defilement, 'bas');
      return m;
    }
    function adapterScene() {
      dansScene(function (s) {
        var regard = s.regard && s.regard();
        s.redimensionner();
        if (regard && regard.libre) s.reprendre(regard);   // le regard choisi à la main est gardé
      });
    }
    Labo.theme.suivre(function (theme, change) {
      if (!change) return;
      dansScene(function (s) { if (s.peindre) s.peindre(theme); });
      dessinerVite = true;
    }, fin.signal);

    // --- Contexte 3D perdu : la scène est refaite, avec le même regard ---
    var pertes = [], minuterieScene = 0, aRefaire = null;      // aRefaire : regard à rendre, ou null
    function ouvrirScene() {
      try {
        scene = Labo.creerScene(cadreScene, fiche, { tactile: !!options.telephone, surPerte: scenePerdue, marges: marges,
          mouvement: function () { return enregistrement; } });       // les étiquettes y choisissent leur place
      } catch (erreur) {
        perdreScene(erreur);
      }
      if (optionVecteurs || vecteurs.length) montrerVecteurs(flechesVisibles);
    }
    function scenePerdue() {
      if (!scene) return;
      try { aRefaire = scene.regard(); } catch (erreur) { aRefaire = { vue: 0, libre: false }; }
      scene.detruire();
      scene = null;
      cadreScene.replaceChildren();
      var maintenant = performance.now();
      pertes = pertes.filter(function (t) { return maintenant - t < PERTES_MS; }).concat(maintenant);
      if (pertes.length <= PERTES_MAX) {
        minuterieScene = setTimeout(refaireScene, ATTENTE_3D);
        return;
      }
      var message = el('div', 'message'), relance = bouton('', 'Relancer la 3D');
      message.append(el('p', '', 'L’affichage 3D s’est arrêté. Les réglages, les mesures et les courbes marchent toujours.'), relance);
      ecouter(relance, 'click', function () {
        pertes = [];
        refaireScene();
      });
      cadreScene.replaceChildren(message);
    }
    // En arrière-plan, le nouveau contexte serait perdu aussi : attendre le retour.
    function refaireScene() {
      if (!aRefaire || scene || document.hidden || fin.signal.aborted) return;
      var regard = aRefaire;
      aRefaire = null;
      cadreScene.replaceChildren();
      ouvrirScene();
      dansScene(function (s) {
        s.recadrer(moteur.p, moteur.o);
        s.reprendre(regard);
      });
      saut = true;
    }
    ecouter(document, 'visibilitychange', function () {
      precedente = null;                         // le temps passé ailleurs ne compte pas
      if (document.hidden) return;
      dansScene(function (s) { if (s.verifier) s.verifier(); });
      if (pertes.length <= PERTES_MAX) refaireScene();
    });

    // Un nouveau départ prend les derniers réglages choisis, même si l'instant montré en a d'autres, plus anciens.
    // sauf : id du réglage qui vient d'être changé, qui garde sa valeur.
    function reprendreDerniers(sauf) {
      var m = enregistrement.morceaux[enregistrement.morceaux.length - 1];
      if (m === morceau) return;
      [[moteur.p, m.p], [moteur.o, m.o]].forEach(function (x) {
        Object.keys(x[1]).forEach(function (id) { if (id !== sauf) x[0][id] = x[1][id]; });
      });
      morceau = m;
      relireReglages();
    }
    // Un nouveau mouvement, avec les réglages de « moteur ». S'ils n'ont pas changé en route, le mouvement est déjà calculé.
    function relancer() {
      var e = enregistrement;
      function pareil(a, b) { return Object.keys(b).every(function (id) { return a[id] === b[id]; }); }
      if (neuf || e.vifs || e.premier > 0 || !pareil(moteur.p, e.morceaux[0].p) || !pareil(moteur.o, e.morceaux[0].o)) {
        e.recommencer(moteur.p, moteur.o);
        attenteCalcul = 0;
      }
      neuf = null;
      neufAncien = false;
      morceau = e.morceaux[0];
      debut = 0;
      allerA(0);
      oublierEchelles();
    }
    // Un curseur tenu, un bouton maintenu ou des crans rapprochés du même réglage : un seul geste, donc une seule marque.
    var geste = 0, regle = null, depuisReglage = 0;        // regle : id du dernier réglage changé en route
    function suivreGeste(id) {
      var continu = tenu === 'pointeur' || (maintien && maintien.duree > 0) || depuisReglage < MEME_GESTE;
      if (id !== regle || !continu) geste++;
      regle = id;
      depuisReglage = 0;
    }
    // La suite dépend d'un nouveau réglage : elle est refaite à partir de l'instant montré.
    function refaireSuite(id) {
      suivreGeste(id);
      morceau = enregistrement.changer(moteur.etape(), moteur.p, moteur.o, geste);
      enregistrement.calculer(enregistrement.fin + 1);     // un mouvement fini le reste-t-il ?
      placer(moteur.etape());
      attenteCalcul = ATTENTE_CALCUL;
      voulu = null;
      oublierEchelles();
    }
    // Un réglage qui ne compte qu'au départ, ou un mouvement fini : tout est recalculé à part, puis montré au même
    // instant. Pendant ce court calcul l'ancien mouvement continue ; un curseur glissé montre donc plusieurs étapes.
    var neuf = null, neufAncien = false;         // neufAncien : un réglage a encore changé pendant le calcul
    function recalculer(id) {
      reprendreDerniers(id);
      // L'ancien mouvement prend les réglages choisis : les commandes, les mesures et l'image les montrent déjà.
      [moteur.p, moteur.o].forEach(function (x) { Object.keys(x).forEach(function (cle) { enregistrement.partout(cle, x[cle]); }); });
      neufAncien = !!neuf;
      if (!neuf) neuf = new Labo.Enregistrement(fiche, moteur.p, moteur.o);
      suivreNeuf();
    }
    function suivreNeuf() {
      if (!neuf) return;
      var n = moteur.etape(), ancien = enregistrement, derniers = ancien.morceaux[ancien.morceaux.length - 1];
      if (!neuf.calculer(n, NEUF_MS)) return;
      // Les courbes gardent en pâle l'ancienne suite, le temps que la nouvelle soit calculée.
      var suite = ancien.fantome || { points: ancien.points, evenements: ancien.evenements };
      suite = { points: suite.points.filter(function (x) { return x.n > neuf.fin; }), evenements: suite.evenements.filter(function (x) { return x.n > neuf.fin; }) };
      if (neuf.arret === null && suite.points.length) neuf.fantome = suite;
      neuf.version = ancien.version + 1;
      enregistrement = neuf;
      neuf = null;
      morceau = enregistrement.morceaux[0];
      enregistrement.lire(moteur, n);
      tete = moteur.t;
      debut = Math.min(debut, tete);
      voulu = null;
      saut = dessinerVite = ecrireMesures = true;
      attenteCalcul = ATTENTE_CALCUL;
      oublierEchelles();
      if (!neufAncien) return;
      neufAncien = false;
      neuf = new Labo.Enregistrement(fiche, derniers.p, derniers.o);
    }
    function recadrerBientot() { cadrage = ATTENTE_CADRAGE; }
    // Après un changement de réglage ou d'option. id : le sien.
    function reglageChange(id) {
      barreUtilisee = false;
      oublierVise();
      var agit = fiche.agit(id);
      if (agit === 'image' && !neuf) enregistrement.partout(id, id in moteur.p ? moteur.p[id] : moteur.o[id]);
      else if (agit === 'suite' && !neuf && moteur.arret === null) refaireSuite(id);
      else recalculer(id);
      montrerConsequences();
    }
    // L'instant montré a d'autres réglages : les commandes les suivent.
    function relireReglages() {
      reglages.forEach(function (r) { r.relire(); });
      cases.forEach(function (c) { if (c.id in moteur.o) c.element.checked = moteur.o[c.id]; });
      oublierEchelles();
      montrerConsequences();
      recadrerBientot();
    }
    // Les changements faits en route : [{t, texte}], « ΔM : 0,00 → 1,00 kg ».
    var changementsLus = '', listeChangements = [];
    function changements() {
      var e = enregistrement, cle = [e.version, e.morceaux.length].join();
      if (cle === changementsLus) return listeChangements;
      changementsLus = cle;
      listeChangements = e.changements().map(function (c) {
        var textes = reglages.map(function (r) { return r.changement(c.avant.p, c.apres.p); });
        fiche.options.forEach(function (x) {
          if (c.avant.o[x.id] !== c.apres.o[x.id]) textes.push(x.nom + ' : ' + (c.apres.o[x.id] ? 'coché' : 'décoché'));
        });
        return { t: c.n * PAS, texte: textes.filter(Boolean).join(' ; ') };
      });
      return listeChangements;
    }
    // Le changement marqué le plus près de l'instant t, à PROCHE pixels au plus, ou null. largeur : px de toute la fenêtre.
    function changementPres(t, largeur) {
      var pres = null, ecart = PROCHE * duree / largeur;
      changements().forEach(function (c) {
        if (c.t < debut || c.t > debut + duree || Math.abs(c.t - t) > ecart) return;
        pres = c;
        ecart = Math.abs(c.t - t);
      });
      return pres;
    }
    // Ce que la page dit des réglages actuels.
    function montrerConsequences() {
      reglages.forEach(function (r) { r.montrerUtilisee(); });
      montrerPortee();
    }

    // --- En-tête ---
    var entete = el('header', 'titre');
    entete.append(el('h1', '', fiche.titre), el('p', '', fiche.chapitre));
    if (!options.telephone) {
      var outils = el('div', 'outils');          // animation.js y ajoute « Garder »
      outils.append(Labo.theme.controle(fin.signal));
      entete.append(outils);
    }

    // --- Réglages ---
    var panneauReglages = panneau('panneau reglages', 'Réglages');
    var boutonDepart = bouton('discret', 'Valeurs de départ');
    panneauReglages.firstChild.appendChild(boutonDepart);

    // Curseur, barre de temps ou courbe tenus par la souris, le doigt ou une touche : pas de recadrage avant le relâchement.
    var tenu = null, regleDepuis = false;
    function lacherCurseur() {
      tenu = null;
      if (!regleDepuis) return;
      regleDepuis = false;
      recadrerBientot();
    }
    ['pointerup', 'pointercancel', 'blur'].forEach(function (type) { ecouter(window, type, lacherCurseur); });

    function creerReglage(par) {
      var bloc = el('div', 'reglage');
      bloc.dataset.id = par.id;
      var finesse = Math.pow(10, Math.min.apply(null, [par.pas, par.min, par.max, par.defaut].map(Labo.dernierRang)));
      var echelle = Math.max(Math.abs(par.min), Math.abs(par.max));
      // Une valeur tapée peut être plus fine que le pas : tous ses chiffres sont écrits.
      function nombre(v) { return Labo.formaterAuPas(v, Math.min(finesse, Math.pow(10, Labo.dernierRang(v))), echelle); }

      // Le curseur compte des crans : le maximum reste accessible même s'il ne tombe pas sur un pas.
      var crans = Math.ceil((par.max - par.min) / par.pas - 1e-9);
      function valeur(cran) {
        return cran >= crans ? par.max : Number((par.min + Math.max(0, cran) * par.pas).toPrecision(12));
      }
      function cranExact() { return (moteur.p[par.id] - par.min) / par.pas; }
      // Position du curseur : le dernier cran est réservé au maximum.
      function cranAffiche() {
        return moteur.p[par.id] >= par.max ? crans : Math.min(Math.round(cranExact()), Math.max(0, crans - 1));
      }

      var etiquette = nommer(el('label'), par);
      var curseur = el('input');
      curseur.type = 'range';
      curseur.id = prefixe + par.id;
      curseur.min = 0;
      curseur.max = crans;
      curseur.step = 1;
      etiquette.htmlFor = curseur.id;
      var saisie = el('span', 'saisie'), champ = el('input'), refus = null;
      champ.type = 'text';
      // Le clavier décimal du téléphone n'a ni signe moins ni puissance de 10.
      champ.inputMode = /[−×]/.test([par.min, par.max, par.defaut].map(nombre).join()) ? 'text' : 'decimal';
      champ.enterKeyHint = 'done';
      champ.autocomplete = 'off';
      champ.spellcheck = false;
      champ.setAttribute('aria-label', 'Valeur de ' + par.symbole + (par.unite ? ' en ' + par.unite : ''));
      saisie.append(champ, el('span', 'unite', unite(par.unite)));
      var bornes = el('div', 'bornes');
      bornes.append(el('span', '', nombre(par.min)), el('span', '', nombre(par.max)));
      bornes.setAttribute('aria-hidden', 'true');
      var piste = el('div', 'piste');
      piste.append(curseur, bornes);

      var moins = bouton('pas moins', '−'), plus = bouton('pas plus', '+');
      moins.setAttribute('aria-label', 'Diminuer ' + par.symbole);
      plus.setAttribute('aria-label', 'Augmenter ' + par.symbole);

      var montree;                               // valeur écrite
      var ecrite = '';                           // dernier texte mis dans le champ par la page
      function relire() { if (moteur.p[par.id] !== montree) montrer(); }
      // L'élève est en train de taper : son texte n'est pas encore une valeur, la page n'y touche pas.
      function enSaisie() { return document.activeElement === champ && champ.value !== ecrite; }
      function montrer() {
        var v = montree = moteur.p[par.id], texte = nombre(v) + unite(par.unite);
        if (!enSaisie()) {
          montrerValeur();
          retirerRefus();
        }
        curseur.value = cranAffiche();
        curseur.setAttribute('aria-valuetext', texte);
        curseur.style.setProperty('--part', (crans ? 100 * cranAffiche() / crans : 0) + '%');
        // Pas de « disabled » : un bouton désactivé pendant l'appui perdrait le focus.
        moins.setAttribute('aria-disabled', v <= par.min);
        plus.setAttribute('aria-disabled', v >= par.max);
      }
      function regler(v) {
        if (v === moteur.p[par.id]) return;
        moteur.p[par.id] = v;
        montrer();
        reglageChange(par.id);
      }
      // --- Valeur tapée ---
      function ajuster() { champ.style.width = Math.min(16, Math.max(4, champ.value.length) + 1.5) + 'ch'; }
      function montrerValeur() {
        var choisie = document.activeElement === champ && champ.value !== '' && champ.selectionStart === 0 && champ.selectionEnd === champ.value.length;
        champ.value = ecrite = nombre(moteur.p[par.id]);
        ajuster();
        if (choisie) champ.select();               // toujours prête à être remplacée
      }
      function retirerRefus() {
        if (refus) refus.remove();
        refus = null;
      }
      // Applique le texte du champ, ou dit pourquoi il est refusé et garde l'ancienne valeur.
      function valider() {
        var texte = champ.value.trim(), v = Labo.lireNombre(texte, par.unite);
        if (texte === nombre(moteur.p[par.id])) return;      // rien de changé : ne pas arrondir
        retirerRefus();
        if (v >= par.min && v <= par.max) {
          regler(v);
          montrerValeur();                                   // même valeur, écrite autrement
          recadrerBientot();
          return;
        }
        refus = el('p', 'refus', (Number.isNaN(v) ? (texte ? '« ' + texte.slice(0, 20) + ' » n’est pas un nombre' : 'Il faut un nombre') +
          '. Exemple : ' + nombre(par.defaut) + '.' : (v > par.max ? 'C’est trop grand : ' : 'C’est trop petit : ') + par.symbole +
          ' va de ' + nombre(par.min) + ' à ' + nombre(par.max) + unite(par.unite) + '.') + ' L’ancienne valeur est gardée.');
        refus.setAttribute('role', 'alert');
        ligne.after(refus);
        montrerValeur();
      }
      ecouter(champ, 'input', function () { retirerRefus(); ajuster(); });
      ecouter(champ, 'blur', valider);
      ecouter(champ, 'keydown', function (e) {
        if (e.isComposing) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          valider();
          champ.select();
        } else if (e.key === 'Escape') {
          retirerRefus();
          montrerValeur();
          champ.select();
        }
      });
      // Un premier clic prend toute la valeur, prête à être remplacée ; le suivant place le curseur.
      var arrivee = false;
      ecouter(champ, 'pointerdown', function () { arrivee = document.activeElement !== champ; });
      ecouter(champ, 'pointerup', function () { if (arrivee && champ.selectionStart === champ.selectionEnd) champ.select(); });

      function unCran(sens) {
        var c = cranExact();
        regler(valeur(sens > 0 ? Math.floor(c + 1e-6) + 1 : Math.ceil(c - 1e-6) - 1));
      }

      ecouter(curseur, 'pointerdown', function () {
        tenu = 'pointeur';
        regle = null;                            // un nouveau geste, même tout de suite après un autre
      });
      ecouter(curseur, 'keydown', function () { tenu = 'touche'; });
      ecouter(curseur, 'input', function () {
        var cran = Number(curseur.value), ecart = cran - cranAffiche(), exact = cranExact();
        // Une flèche, depuis une valeur entre deux crans, va au cran voisin et non au suivant.
        if (tenu === 'touche' && Math.abs(ecart) === 1 && Math.abs(exact - Math.round(exact)) > 1e-6) unCran(ecart);
        else regler(valeur(cran));
        regleDepuis = true;
        cadrage = null;
      });
      // Une touche maintenue envoie « change » à chaque cran : c'est son relâchement qui compte.
      ecouter(curseur, 'change', function () { if (tenu !== 'touche') lacherCurseur(); });
      ['keyup', 'blur'].forEach(function (type) { ecouter(curseur, type, lacherCurseur); });
      [[moins, -1], [plus, 1]].forEach(function (paire) {
        surAppui(paire[0], function () {
          if (enSaisie()) valider();             // le cran part de la valeur tapée
          unCran(paire[1]);
          var base = cranAffiche();
          return function (part) {               // part de la plage parcourue depuis le début de l'appui
            var cran = base + paire[1] * Math.floor(part * crans);
            if (cran !== base) regler(valeur(cran));
          };
        });
      });

      var ligne = el('div', 'ligne');
      ligne.append(etiquette, saisie);
      bloc.append(ligne, moins, piste, plus);
      montrer();
      // Une option ou un autre réglage peut remplacer cette valeur : dire laquelle sert.
      var note = el('p', 'utilisee');
      note.setAttribute('role', 'status');
      bloc.append(note);
      function montrerUtilisee() {
        var v = moteur.p[par.id], u = Number(fiche.valeurUtilisee(par.id, moteur.p, moteur.o).toPrecision(4));
        var pareil = !Number.isFinite(u) || Math.abs(u - v) <= 5e-4 * Math.abs(v);
        ecrire(note, pareil ? '' : 'Le calcul utilise ' + par.symbole + ' = ' + nombre(u) + unite(par.unite) + '.');
      }
      return {
        bloc: bloc, relire: relire, montrerUtilisee: montrerUtilisee,
        // Valeur imposée : un texte en train d'être tapé est abandonné.
        imposer: function () {
          montrerValeur();
          montrer();
        },
        changement: function (avant, apres) {
          return avant[par.id] === apres[par.id] ? '' :
            par.symbole + ' : ' + nombre(avant[par.id]) + ' → ' + nombre(apres[par.id]) + unite(par.unite);
        }
      };
    }

    // Bouton qui agit à l'appui puis en continu tant qu'il est maintenu, à la souris, au doigt ou au
    // clavier. commencer() fait le premier cran et renvoie la suite, appelée à chaque image.
    function surAppui(b, commencer) {
      function appuyer() {
        relacher();
        maintien = { bouton: b, suite: commencer(), duree: 0 };
        b.classList.add('maintenu');
      }
      function lacher() { if (maintien && maintien.bouton === b) relacher(); }
      ecouter(b, 'pointerdown', function (e) {
        if (e.button !== 0) return;
        // Au doigt, le navigateur garde le pointeur sur le bouton : on ne saurait pas qu'il en sort.
        if (b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId);
        appuyer();
      });
      ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach(function (type) { ecouter(b, type, lacher); });
      ecouter(b, 'contextmenu', function (e) { e.preventDefault(); });
      ecouter(b, 'keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        if (!e.repeat) appuyer();
      });
      ecouter(b, 'keyup', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        lacher();
      });
      // Clic sans pointeur ni touche (lecteur d'écran, commande vocale) : un seul cran.
      ecouter(b, 'click', function (e) {
        if (e.detail !== 0) return;
        commencer();
        recadrerBientot();
      });
    }
    function relacher() {
      if (!maintien) return;
      maintien.bouton.classList.remove('maintenu');
      maintien = null;
      recadrerBientot();
    }
    ecouter(window, 'blur', relacher);

    var reglages = fiche.parametres.map(creerReglage);
    reglages.forEach(function (r) { panneauReglages.appendChild(r.bloc); });

    var aide = texteAide(fiche.parametres);
    if (aide) panneauReglages.appendChild(el('p', 'aide', aide));

    function texteAide(parametres) {
      if (!parametres.length) return '';
      var symboles = parametres.filter(function (par) { return fiche.agit(par.id) === 'depart'; }).map(function (par) { return par.symbole; });
      return 'Maintiens − ou + pour varier en continu, ou tape une valeur : le mouvement s’adapte tout de suite.' + (symboles.length ?
        ' Avec ' + (symboles.length > 1 ? symboles.slice(0, -1).join(', ') + ' ou ' : '') + symboles[symboles.length - 1] +
        ', il est recalculé depuis le départ et montré au même instant.' : '');
    }

    // --- Options et vecteurs ---
    var cases = [];
    function creerCase(id, nom, cochee, action) {
      var etiquette = el('label', 'option'), c = el('input');
      c.type = 'checkbox';
      c.checked = cochee;
      etiquette.dataset.id = id;
      etiquette.append(c, el('span', '', nom));
      ecouter(c, 'change', function () { action(c.checked); });
      panneauReglages.appendChild(etiquette);
      cases.push({ id: id, element: c, defaut: cochee });
    }
    // Une case pour tous les vecteurs, et une par ligne de la légende.
    var flechesVisibles = true, choixVecteurs = [], caseVecteurs = null;      // choixVecteurs : {element, rangs}
    function rangsCaches() {
      return choixVecteurs.reduce(function (rangs, c) { return c.element.checked ? rangs : rangs.concat(c.rangs); }, []);
    }
    function montrerVecteurs(visibles) {
      flechesVisibles = visibles;
      dansScene(function (s) { s.vecteursVisibles(visibles, rangsCaches()); });
    }
    function toutCocher(coches) {
      choixVecteurs.forEach(function (c) { c.element.checked = coches; });
      if (caseVecteurs) caseVecteurs.indeterminate = false;
    }
    function changerOptionVecteurs(cochee) {
      if (!optionVecteurs || moteur.o.vecteurs === cochee) return;
      moteur.o.vecteurs = cochee;
      reglageChange('vecteurs');
    }
    function choisirVecteur() {
      var montres = choixVecteurs.filter(function (c) { return c.element.checked; }).length;
      caseVecteurs.checked = montres > 0;
      caseVecteurs.indeterminate = montres > 0 && montres < choixVecteurs.length;
      changerOptionVecteurs(montres > 0);
      montrerVecteurs(montres > 0);
    }
    fiche.options.filter(function (option) { return option.id !== 'vecteurs'; }).forEach(function (option) {
      creerCase(option.id, option.nom, option.defaut, function (cochee) {
        moteur.o[option.id] = cochee;
        reglageChange(option.id);
        recadrerBientot();
      });
    });
    // L'option « vecteurs » de la fiche commande les flèches ; la page l'ajoute si elle manque.
    var optionVecteurs = fiche.options.find(function (option) { return option.id === 'vecteurs'; });
    var legende = null;
    if (vecteurs.length || optionVecteurs) {
      creerCase('vecteurs', optionVecteurs ? optionVecteurs.nom : 'Vecteurs',
        optionVecteurs ? optionVecteurs.defaut : true, function (cochee) {
          toutCocher(cochee);
          changerOptionVecteurs(cochee);
          montrerVecteurs(cochee);
        });
      caseVecteurs = cases[cases.length - 1].element;
    }
    if (vecteurs.length) {
      legende = el('ul', 'legende');
      var vus = new Map();                       // des vecteurs identiques partagent leur ligne
      vecteurs.forEach(function (v, rang) {
        var cle = JSON.stringify([v.etiquette, v.nom, v.couleur]);
        if (vus.has(cle)) {
          vus.get(cle).rangs.push(rang);
          return;
        }
        var ligne = el('li'), etiquette = el('label'), c = el('input'), texte = el('span'), choix = { element: c, rangs: [rang] };
        c.type = 'checkbox';
        c.checked = caseVecteurs.checked;
        ecouter(c, 'change', choisirVecteur);
        vus.set(cle, choix);
        choixVecteurs.push(choix);
        var s = el('span', 'symbole', v.etiquette);
        Labo.teinter(s, v.couleur);
        texte.append(s, ' ', el('span', 'nom', v.nom));
        etiquette.append(c, texte);
        ligne.appendChild(etiquette);
        legende.appendChild(ligne);
      });
      panneauReglages.appendChild(legende);
      // Beaucoup de vecteurs : leurs symboles seuls, en pastilles. Leur nom se lit au survol, ou tous ensemble.
      if (choixVecteurs.length > VECTEURS_MAX) {
        panneauReglages.appendChild(boutonPlus('labo3d-noms-vecteurs', 'Voir leurs noms', 'Symboles seuls', function (tout) {
          legende.classList.toggle('condensee', !tout);
          choixVecteurs.forEach(function (c) {
            if (tout) c.element.parentNode.removeAttribute('title');
            else c.element.parentNode.title = c.element.nextSibling.querySelector('.nom').textContent;
          });
        }));
      }
    }

    ecouter(boutonDepart, 'click', function () {
      var depart = Labo.valeursParDefaut(fiche);
      Object.assign(moteur.p, depart.p);
      Object.assign(moteur.o, depart.o);
      reglages.forEach(function (r) { r.imposer(); });
      cases.forEach(function (c) {
        c.element.checked = c.defaut;
        if (c.id !== 'vecteurs') return;
        toutCocher(c.defaut);
        montrerVecteurs(c.defaut);
      });
      montrerConsequences();
      mettreEnPause(false);
      relancer();
      recadrerBientot();
    });

    // --- Scène, vues et temps ---
    var centre = el('section', 'centre');
    centre.setAttribute('aria-label', 'Animation');
    var barreVues = el('div', 'vues');
    barreVues.setAttribute('role', 'group');
    barreVues.setAttribute('aria-label', 'Point de vue');
    var boutonsVues = fiche.vues.map(function (vue, i) {
      var b = bouton('', vue.nom);
      ecouter(b, 'click', function () {
        dansScene(function (s) { s.allerVue(i); });
        marquerVue(i);
      });
      barreVues.appendChild(b);
      return b;
    });
    function marquerVue(i) {
      boutonsVues.forEach(function (b, j) { b.setAttribute('aria-pressed', i === j); });
    }
    marquerVue(0);

    var tableau = el('div', 'tableau'), cadreScene = el('div', 'scene');
    ecouter(cadreScene, 'pointerdown', function () { marquerVue(-1); });
    ecouter(cadreScene, 'wheel', function () { marquerVue(-1); });
    var arret = el('div', 'arret'), messageArret = el('p'), boutonArret = bouton('principal', 'Recommencer');
    messageArret.setAttribute('role', 'status');
    boutonArret.hidden = true;
    arret.append(messageArret, boutonArret);
    arret.classList.add('vide');
    var vu = el('p', 'vu');                      // ce que montre « Voir dans la scène »
    vu.setAttribute('role', 'status');
    vu.hidden = true;
    tableau.append(cadreScene, arret);

    var barreTemps = el('div', 'temps');
    var boutonPause = bouton('principal pause', 'Pause');
    var boutonRalenti = bouton('ralenti', options.telephone ? 'Ralenti' : 'Ralenti ×0,3');
    boutonRalenti.setAttribute('aria-pressed', 'false');
    var boutonRecommencer = bouton('', 'Recommencer');
    var horloge = el('p', 'horloge'), instant = el('span', 'instant'), vitesse = el('span', 'vitesse');
    horloge.append(instant, vitesse);
    barreTemps.append(boutonPause, boutonRalenti, boutonRecommencer);
    if (options.telephone) barreTemps.append(vitesse);     // à côté de l'horloge, la barre de temps n'aurait plus la place

    // --- Barre de temps ---
    var defilement = el('div', 'defilement'), rail = el('div', 'rail'), instants = el('input', 'instants'), marques = el('div', 'marques');
    instants.type = 'range';
    instants.step = 1;                           // une étape de calcul
    instants.setAttribute('aria-label', 'Instant montré');
    marques.setAttribute('aria-hidden', 'true');
    // Ce que dit une marque, au-dessus d'elle.
    var bulleTemps = el('div', 'lecture bulle-temps vide'), survolBarre = null, barreUtilisee = false;
    bulleTemps.setAttribute('aria-hidden', 'true');        // dit aussi par la barre elle-même
    rail.append(instants, marques, bulleTemps);
    ecouter(instants, 'pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      survolBarre = e.clientX;
      montrerBulleTemps();
    });
    ecouter(instants, 'pointerleave', function () {
      survolBarre = null;
      montrerBulleTemps();
    });
    // Près du pointeur, ou près de l'instant où la barre a été amenée, au doigt ou au clavier.
    function montrerBulleTemps() {
      var c = null;
      if (changements().length && (survolBarre !== null || barreUtilisee)) {
        var r = marques.getBoundingClientRect();
        c = changementPres(survolBarre === null ? moteur.t : debut + (survolBarre - r.left) / r.width * duree, r.width);
      }
      bulleTemps.classList.toggle('vide', !c);
      ecrire(bulleTemps, c ? c.texte : '');
      if (!c) return;
      var l = bulleTemps.offsetWidth, x = marques.offsetLeft + (c.t - debut) / duree * marques.offsetWidth;
      bulleTemps.style.left = Math.max(0, Math.min(x - l / 2, rail.offsetWidth - l)) + 'px';
    }
    defilement.append(rail, horloge);
    centre.append(barreVues, vu, tableau, defilement, barreTemps);
    ecouter(instants, 'input', function () { allerParLaBarre(Number(instants.value) * PAS); });
    function allerParLaBarre(t) {
      mettreEnPause(true);
      barreUtilisee = true;
      allerA(t);
    }
    ecouter(instants, 'pointerdown', function () { tenu = 'temps'; });
    ecouter(instants, 'change', recentrer);
    // Le navigateur avancerait d'une étape de calcul, invisible.
    ecouter(instants, 'keydown', function (e) {
      var pas = { ArrowLeft: -0.01, ArrowDown: -0.01, ArrowRight: 0.01, ArrowUp: 0.01, PageDown: -0.1, PageUp: 0.1 }[e.key];
      if (e.altKey || e.ctrlKey || e.metaKey || !(pas || e.key === 'Home' || e.key === 'End')) return;
      e.preventDefault();
      allerParLaBarre(e.key === 'Home' ? debut : e.key === 'End' ? debut + duree : tete + pas * duree);
      recentrer();
    });

    function ecrireInstant(t) { return Labo.formater(t * temps.facteur, temps.decimales, temps.facteur) + unite(temps.nom); }
    function ecrireHorloge() {
      ecrire(instant, 't = ' + ecrireInstant(moteur.t));
      var c = pause && changements().length ? changementPres(moteur.t, marques.offsetWidth) : null;
      instants.setAttribute('aria-valuetext', ecrireInstant(moteur.t) + (c ? ', ' + c.texte : ''));
    }
    var marquesMontrees = '';
    function montrerInstant() {
      var de = Math.round(debut / PAS), a = Math.round((debut + duree) / PAS), calcule = Math.min(a, enregistrement.fin);
      function part(n) { return (100 * Math.min(1, Math.max(0, (n - de) / (a - de)))).toFixed(2) + '%'; }
      instants.min = de;
      instants.max = a;
      instants.value = moteur.etape();
      instants.style.setProperty('--part', part(moteur.etape()));
      instants.style.setProperty('--calcule', part(enregistrement.arret === null ? calcule : a));
      montrerBulleTemps();
      // Chocs, arrivées : un trait chacun, sauf s'ils se touchent. Réglages changés en route : une pointe sous la barre.
      var liste = enregistrement.evenements, cle = [enregistrement.version, enregistrement.morceaux.length, liste.length, de, a].join();
      if (cle === marquesMontrees) return;
      marquesMontrees = cle;
      var derniere = -Infinity;
      marques.replaceChildren.apply(marques, liste.filter(function (e) {
        var p = (e.t / PAS - de) / (a - de);
        if (p < 0 || p > 1.001 || p - derniere < 0.02) return false;
        derniere = p;
        return true;
      }).map(function (e) {
        var m = el('span');
        m.title = e.nom;
        m.style.left = part(e.t / PAS);
        return m;
      }).concat(changements().filter(function (c) { return c.t >= debut && c.t <= debut + duree; }).map(function (c) {
        var m = el('span', 'changement');
        m.style.left = part(c.t / PAS);
        return m;
      })));
    }

    function mettreEnPause(oui) {
      oublierVise();
      pause = oui;
      if (!oui) barreUtilisee = false;
      ecrire(boutonPause, oui ? 'Lecture' : 'Pause');
    }
    function recommencer() {
      mettreEnPause(false);
      reprendreDerniers();
      relancer();
    }

    // --- « Voir dans la scène » : un résultat du corrigé ---
    // Le mouvement reprend avec les réglages de ce résultat, puis s'arrête à son instant.
    var vise = null;                             // {t: s d'écran, mesure: rang, pret}
    function oublierVise() {
      vise = null;
      vu.hidden = true;
    }
    // x : {parametres, options, instant (vraies s), mesure (id)}.
    function voir(x) {
      var depart = Labo.valeursParDefaut(fiche), fleches = moteur.o.vecteurs;
      mettreEnPause(true);
      Object.assign(moteur.p, depart.p, x.parametres);
      Object.assign(moteur.o, depart.o);
      Object.keys(x.options || {}).forEach(function (id) { moteur.o[id] = !!x.options[id]; });
      if (optionVecteurs) moteur.o.vecteurs = fleches;     // les flèches restent au choix de l'élève
      reglages.forEach(function (r) { r.imposer(); });
      cases.forEach(function (c) { if (c.id !== 'vecteurs') c.element.checked = moteur.o[c.id]; });
      montrerConsequences();
      relancer();
      recadrerBientot();
      vise = { t: x.instant / secondesReelles, mesure: rangMesure(x.mesure), pret: false };
      suivreVise();
    }
    // L'instant visé n'est peut-être pas encore calculé, et la durée montrée change encore : à refaire à chaque image.
    function suivreVise() {
      if (!vise || vise.pret) return;
      var e = enregistrement, n = Math.round(vise.t / PAS);
      if (vise.t > debut + duree) debut = vise.t - (1 - SUITE) * duree;
      if (e.arret !== null) debut = Math.max(0, Math.min(debut, e.fin * PAS - duree));
      allerA(vise.t);
      if ((e.arret === null && e.fin < n) || attenteCalcul > 0 || Math.abs(dureeVisee - duree) > 0.002 * dureeVisee) return;
      vise.pret = true;
      var m = fiche.mesures[vise.mesure], v = moteur.mesures()[m.id];
      vu.replaceChildren(symbole(m.symbole), ' ' + m.nom + ' : ', el('strong', '', Labo.formater(v, m.decimales) + unite(m.unite)),
        ' à t = ' + ecrireInstant(moteur.t));
      vu.hidden = false;
    }
    function montrerVitesse() {
      ecrire(vitesse, texteVitesse(secondesReelles * (ralenti ? RALENTI : 1)));
    }
    montrerVitesse();
    ecouter(boutonPause, 'click', function () {
      mettreEnPause(!pause);
      montrerBulleTemps();
    });
    ecouter(boutonRalenti, 'click', function () {
      ralenti = !ralenti;
      boutonRalenti.setAttribute('aria-pressed', ralenti);
      montrerVitesse();
    });
    ecouter(boutonRecommencer, 'click', recommencer);
    ecouter(boutonArret, 'click', function () {
      recommencer();
      boutonPause.disabled = false;
      boutonPause.focus({ preventScroll: true });          // ce bouton va disparaître
    });

    function montrerArret() {
      var message = vise ? '' : moteur.arret || '';        // la place est à ce qu'on est venu voir
      ecrire(messageArret, message);
      boutonArret.hidden = !message;
      arret.classList.toggle('vide', !message);
      boutonPause.disabled = !!moteur.arret;
    }

    // --- Mesures ---
    var panneauMesures = panneau('mesures', 'Mesures');
    var mesures = fiche.mesures.map(function (m) {
      var ligne = el('div', 'mesure'), valeur = el('span', 'valeur'), nombre = el('span');
      ligne.dataset.id = m.id;
      valeur.append(nombre);
      if (m.unite) valeur.append(el('span', 'unite', unite(m.unite)));
      ligne.append(nommer(el('span', 'nom'), m), valeur);
      var equilibre = null;
      if (m.equilibre) {
        equilibre = el('span', 'equilibre');
        ligne.appendChild(equilibre);
      }
      panneauMesures.appendChild(ligne);
      return { fiche: m, ligne: ligne, nombre: nombre, equilibre: equilibre, echelle: 0 };
    });

    // L'échelle d'une mesure choisit son écriture, avec ou sans puissance de 10 : c'est la plus
    // grande valeur des dernières secondes, avec ces réglages. Elle monte tout de suite. Après un changement, elle ne
    // redescend qu'un peu plus tard, pour que l'écriture ne clignote pas si la valeur passe par zéro.
    var depuisChangement = 0;
    function oublierEchelles() {
      depuisChangement = 0;
      ecrireMesures = true;
    }
    function mettreAEchelle(m, j, valeur, equilibre) {
      var plusGrande = Math.max(Number.isFinite(equilibre) ? Math.abs(equilibre) : 0, Number.isFinite(valeur) ? Math.abs(valeur) : 0);
      var points = enregistrement.points, n = moteur.etape();
      for (var i = enregistrement.rang(n); i >= 0 && points[i].morceau === morceau && points[i].n >= n - ECHELLE_MESURE / PAS; i--) {
        var v = Math.abs(points[i].valeurs[j]);
        if (v > plusGrande) plusGrande = v;
      }
      if (plusGrande > m.echelle || depuisChangement >= ATTENTE_ECHELLE) m.echelle = plusGrande;
    }

    var valeursEcrites = null;                   // celles des mesures écrites, dans l'ordre de la fiche
    function montrerMesures(valeurs) {
      valeursEcrites = fiche.mesures.map(function (m) { return valeurs[m.id]; });
      mesures.forEach(function (m, j) {
        var e = m.equilibre ? m.fiche.equilibre(moteur.p, moteur.o, morceau) : NaN;
        mettreAEchelle(m, j, valeurs[m.fiche.id], e);
        ecrire(m.nombre, Labo.formater(valeurs[m.fiche.id], m.fiche.decimales, m.echelle));
        if (!m.equilibre) return;
        m.equilibre.hidden = !Number.isFinite(e);
        ecrire(m.equilibre, texteEquilibre(j, e));
      });
      montrerReperes();
      if (grande) grande.montrerValeurs();
      ecrireHorloge();
    }

    // --- Courbes ---
    function texteEquilibre(j, e) { return 'à l’équilibre : ' + ecrireMesure(j, e); }
    // La légende des tirets : seulement si les réglages montrés ont un équilibre. Sa valeur, en grand.
    function montrerReperes() {
      (grande ? courbes.concat(grande) : courbes).forEach(function (c) {
        if (!c.repere) return;
        var e = fiche.mesures[c.rangs[0]].equilibre(moteur.p, moteur.o, morceau);
        c.repere.hidden = !Number.isFinite(e);
        if (c === grande) ecrire(c.repere, texteEquilibre(c.rangs[0], e));
      });
    }

    // Chacune montre une mesure sur toute la fenêtre. « survol » : instant lu sous la souris ou le doigt, commun à toutes.
    var survol = null, courbeLue = null;
    function creerTrace(canvas, bulle, grande) {
      var trace = new Labo.Courbe(canvas, { facteur: temps.facteur, uniteTemps: temps.nom, grande: grande });
      trace.bulle = bulle;
      Labo.suivreGestes(trace, fin.signal, {
        lire: function (t) {
          if (t === null && courbeLue !== trace) return;       // une autre courbe est lue
          survol = t;
          courbeLue = t === null ? null : trace;
          dessinerCourbes();
        },
        aller: function (t) {
          tenu = 'temps';
          barreUtilisee = false;
          mettreEnPause(true);
          allerA(t);
          dessinerCourbes();
        },
        lacher: function () {
          tenu = null;
          recentrer();
        }
      });
      return trace;
    }
    function rangMesure(id) { return fiche.mesures.findIndex(function (m) { return m.id === id; }); }
    function couleurMesure(j) {
      var c = couleurs.get(fiche.mesures[j].symbole);
      return c ? Labo.couleurLisible(c) : Labo.theme.jeton('courbe');
    }
    // La deuxième d'une comparaison, si les deux ont la même couleur.
    function seconde(rangs, i) { return i > 0 && couleurMesure(rangs[i]) === couleurMesure(rangs[0]); }
    function ecrireMesure(j, v) {
      return Labo.formater(v, fiche.mesures[j].decimales, mesures[j].echelle) + unite(fiche.mesures[j].unite);
    }
    var agrandir = null;                         // définie plus bas
    var courbes = fiche.courbes.map(function (id) {
      var j = rangMesure(id), m = fiche.mesures[j];
      var bloc = el('figure', 'courbe'), titre = el('figcaption'), nom = nommer(el('span', 'nom'), m);
      if (m.unite) nom.append(' (' + m.unite + ')');
      titre.appendChild(nom);
      var repere = m.equilibre ? el('span', 'repere', 'à l’équilibre') : null;
      if (repere) titre.appendChild(repere);
      var loupe = bouton('loupe');
      loupe.setAttribute('aria-label', 'Agrandir la courbe de ' + m.nom);
      loupe.title = 'Agrandir';
      loupe.appendChild(dessinAgrandir());
      ecouter(loupe, 'click', function () { agrandir(j, loupe); });
      titre.appendChild(loupe);
      var cadre = el('div', 'trace'), canvas = el('canvas'), bulle = el('div', 'lecture');
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Courbe de ' + m.nom + ' en fonction du temps');
      cadre.append(canvas, bulle);
      bloc.append(titre, cadre);
      return { bloc: bloc, rangs: [j], trace: creerTrace(canvas, bulle, false), vise: null, repere: repere };
    });
    // Deux flèches en coin.
    function dessinAgrandir() {
      var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), trait = document.createElementNS(ns, 'path');
      svg.setAttribute('viewBox', '0 0 16 16');
      svg.setAttribute('aria-hidden', 'true');
      trait.setAttribute('d', 'M9.5 2.5h4v4M13.5 2.5l-4.5 4.5M6.5 13.5h-4v-4M2.5 13.5l4.5-4.5');
      svg.appendChild(trait);
      return svg;
    }

    // Les équilibres d'une mesure, un par morceau de l'enregistrement : [{de, a, v}]. Ceux qui se suivent sans changer
    // n'en font qu'un.
    function equilibres(j) {
      var m = fiche.mesures[j], liste = [];
      if (!m.equilibre) return liste;
      enregistrement.morceaux.forEach(function (x, i, tous) {
        var v = m.equilibre(x.p, x.o, x), a = i + 1 < tous.length ? tous[i + 1].n * PAS : Infinity, avant = liste[liste.length - 1];
        if (avant && Object.is(avant.v, v)) avant.a = a;
        else liste.push({ de: x.n * PAS, a: a, v: v });
      });
      return liste.filter(function (e) { return Number.isFinite(e.v); });
    }

    // L'échelle couvre tout ce qui est enregistré jusqu'à la fin de la fenêtre. Tant que la suite n'est pas
    // calculée, elle ne peut que grandir : elle ne se resserre pas pour se rouvrir aussitôt.
    function viserEchelle(c, complet) {
      var min = Infinity, max = -Infinity, n = Math.round((debut + duree) / PAS), premiere = fiche.mesures[c.rangs[0]];
      c.rangs.forEach(function (j) {
        var b = enregistrement.bornes(j, n);
        min = Math.min(min, b.min);
        max = Math.max(max, b.max);
      });
      // Refaits seulement si les morceaux ont changé : un long glissement en laisse des dizaines.
      var cle = [enregistrement.version, enregistrement.morceaux.length, c.rangs[0]].join();
      if (cle !== c.cleEquilibres) {
        c.cleEquilibres = cle;
        c.equilibres = equilibres(c.rangs[0]);
      }
      c.equilibres.forEach(function (e) {
        if (e.de >= debut + duree || !c.trace.equilibreVisible(e, duree)) return;
        min = Math.min(min, e.v);
        max = Math.max(max, e.v);
      });
      if (!complet && c.vise) {
        min = Math.min(min, c.vise.min);
        max = Math.max(max, c.vise.max);
      }
      c.vise = Labo.echelleCourbe(min, max, premiere.decimales);
    }
    function dessinerCourbes(ecoule) {
      var toutes = grande ? courbes.concat(grande) : courbes;
      if (!toutes.length) return;
      var complet = enregistrement.arret !== null || enregistrement.fin * PAS >= debut + duree;
      toutes.forEach(function (c) { viserEchelle(c, complet); });
      // Même marge pour les petites courbes : un même instant est à la même place dans toutes.
      var marge = Math.max.apply(null, courbes.map(function (c) { return c.trace.marge(c.vise); }));
      var n = moteur.etape(), valeurs = enregistrement.valeurs(n), lecture = null;
      if (survol !== null) {
        var lu = Math.max(enregistrement.premier, Math.min(Math.round(survol / PAS), enregistrement.fin));
        lecture = { t: lu * PAS, valeurs: enregistrement.valeurs(lu) };
      }
      toutes.forEach(function (c) {
        if (!c.trace.canvas.offsetParent) return;          // onglet fermé
        c.trace.poser({
          series: c.rangs.map(function (j, i) {
            return { points: enregistrement.points, j: j, couleur: seconde(c.rangs, i) ? Labo.theme.jeton('courbe-2') : couleurMesure(j) };
          }),
          version: enregistrement.version, fin: enregistrement.fin, debut: debut, duree: duree, tete: tete, valeurs: valeurs,
          echelle: c.vise, marge: c === grande ? 0 : marge, equilibres: c.equilibres, evenements: enregistrement.evenements,
          changements: changements(), fantome: enregistrement.fantome, lecture: lecture
        });
        c.trace.dessiner(calme ? undefined : ecoule);
        montrerBulle(c, lecture);
      });
      resumerCourbes(toutes, complet);
    }
    function montrerBulle(c, lecture) {
      var bulle = c.trace.bulle, montree = lecture && courbeLue === c.trace;
      bulle.classList.toggle('vide', !montree);
      if (!montree) {
        ecrire(bulle, '');
        return;
      }
      var pres = changementPres(lecture.t, c.trace.x(debut + duree) - c.trace.x(debut));
      ecrire(bulle, ecrireInstant(lecture.t) + ' : ' + c.rangs.map(function (j) {
        return (c.rangs.length > 1 ? fiche.mesures[j].symbole + ' = ' : '') + ecrireMesure(j, lecture.valeurs[j]);
      }).join(' ; ') + (pres ? '\n' + pres.texte : ''));
      var place = c.trace.placerBulle(lecture.t, bulle.offsetWidth, bulle.offsetHeight);
      bulle.style.left = place.gauche + 'px';
      bulle.style.top = place.haut + 'px';
    }

    // Pour un lecteur d'écran : la courbe en une phrase. Refaite quand elle est entière, ou un peu plus loin.
    function resumerCourbes(toutes, complet) {
      if (!complet) return;
      var cle = [enregistrement.version, duree, Math.floor(2 * debut / duree)].join();
      toutes.forEach(function (c) {
        if (c.resume === cle + c.rangs.join()) return;
        c.resume = cle + c.rangs.join();
        var de = enregistrement.rang(Math.round(debut / PAS)), a = enregistrement.rang(Math.round((debut + duree) / PAS));
        c.trace.canvas.setAttribute('aria-label', c.rangs.map(function (j) {
          var points = enregistrement.points, min = null, max = null;
          for (var i = de; i <= a; i++) {
            var v = points[i].valeurs[j];
            if (!Number.isFinite(v)) continue;
            if (!min || v < min.valeurs[j]) min = points[i];
            if (!max || v > max.valeurs[j]) max = points[i];
          }
          function dire(point) { return ecrireMesure(j, point.valeurs[j]) + ' à ' + ecrireInstant(point.n * PAS); }
          if (min && ecrireMesure(j, min.valeurs[j]) === ecrireMesure(j, max.valeurs[j])) {
            return 'Courbe de ' + fiche.mesures[j].nom + ' en fonction du temps : constante, ' + ecrireMesure(j, min.valeurs[j]) + '.';
          }
          return 'Courbe de ' + fiche.mesures[j].nom + ' en fonction du temps' + (min ? ' : de ' + dire(points[de]) + ', jusqu’à ' + dire(points[a]) +
            '. Minimum ' + dire(min) + ', maximum ' + dire(max) + '.' : '.');
        }).concat(changements().filter(function (x) { return x.t >= debut && x.t <= debut + duree; }).map(function (x) {
          return 'À ' + ecrireInstant(x.t) + ', ' + x.texte + '.';
        })).join(' '));
      });
    }

    // --- Une courbe en grand, sous la scène ou à sa place, avec une deuxième grandeur de même unité si on veut ---
    var grande = null;
    function fermerGrande() {
      if (!grande) return;
      var g = grande;
      grande = null;
      if (courbeLue === g.trace) {
        survol = courbeLue = null;
        dessinerVite = true;
      }
      g.trace.detruire();
      g.bloc.remove();
      page.classList.remove('agrandie');
      adapterScene();
      if (corpsOnglets) corpsOnglets.scrollTop = g.defilement;
      if (g.origine.isConnected) g.origine.focus({ preventScroll: true });
    }
    agrandir = function (j, origine) {
      fermerGrande();
      var m = fiche.mesures[j], bloc = el('section', 'grande'), titre = el('div', 'entete');
      bloc.setAttribute('aria-label', 'Courbe agrandie');
      var fermer = bouton('', 'Fermer'), cles = el('div', 'cles'), cadre = el('div', 'trace'), canvas = el('canvas'), bulle = el('div', 'lecture');
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Courbe de ' + m.nom + ' en fonction du temps');
      cadre.append(canvas, bulle);
      titre.append(cles);
      var g = { bloc: bloc, rangs: [j], origine: origine, vise: null, defilement: 0, valeurs: [], repere: m.equilibre ? el('span', 'repere') : null };
      function ecrireCles() {
        g.valeurs = g.rangs.map(function (rang, i) {
          var cle = nommer(el('p', 'cle'), fiche.mesures[rang]), valeur = el('strong');
          var trait = el('span', seconde(g.rangs, i) ? 'trait seconde' : 'trait'), propre = couleurs.get(fiche.mesures[rang].symbole);
          if (propre && !seconde(g.rangs, i)) Labo.teinter(trait, propre);
          cle.prepend(trait);
          cle.append(' ', valeur);
          return { cle: cle, valeur: valeur };
        });
        cles.replaceChildren.apply(cles, g.valeurs.map(function (v) { return v.cle; }));
        if (g.repere) cles.append(g.repere);
        g.montrerValeurs();
      }
      // Toujours en même temps que les mesures : la même grandeur n'a jamais deux valeurs à l'écran.
      g.montrerValeurs = function () {
        if (!valeursEcrites) return;
        g.valeurs.forEach(function (v, i) { ecrire(v.valeur, ecrireMesure(g.rangs[i], valeursEcrites[g.rangs[i]])); });
      };
      ecrireCles();
      var autres = fiche.mesures.map(function (x, i) { return i; }).filter(function (i) { return i !== j && fiche.mesures[i].unite === m.unite; });
      if (autres.length) {
        var etiquette = el('label', 'comparer', 'Comparer avec '), choix = el('select');
        choix.append(new Option('Aucune', ''));
        autres.forEach(function (i) { choix.append(new Option(fiche.mesures[i].symbole + ' ' + fiche.mesures[i].nom, i)); });
        ecouter(choix, 'change', function () {
          g.rangs = choix.value === '' ? [j] : [j, Number(choix.value)];
          g.vise = null;
          ecrireCles();
          dessinerCourbes();
        });
        etiquette.appendChild(choix);
        titre.append(etiquette);
      }
      titre.append(fermer);
      bloc.append(titre, cadre);
      g.trace = creerTrace(canvas, bulle, true);
      if (corpsOnglets) g.defilement = corpsOnglets.scrollTop;
      page.classList.add('agrandie');
      tableau.appendChild(bloc);
      grande = g;
      adapterScene();
      montrerReperes();
      ecouter(fermer, 'click', fermerGrande);
      fermer.focus({ preventScroll: true });
      dessinerCourbes();
    };
    ecouter(page, 'keydown', function (e) {
      if (e.key !== 'Escape' || !grande || e.isComposing || e.target.closest('input[type=text], textarea')) return;
      e.preventDefault();
      fermerGrande();
    });
    var corpsOnglets = null;                     // sur le téléphone : l'onglet des courbes, qui défile
    var calme = matchMedia('(prefers-reduced-motion: reduce)').matches;

    cote = el('div', 'panneau cote');
    var panneauCourbes = null, suivi = el('div', 'suivi');           // suivi : mesures et courbes, sur le PC
    suivi.appendChild(panneauMesures);
    if (courbes.length) {
      panneauCourbes = panneau('courbes', 'Courbes');
      courbes.forEach(function (c) { panneauCourbes.appendChild(c.bloc); });
      suivi.appendChild(panneauCourbes);
    }
    // Trop de mesures d'un coup : l'essentiel d'abord. « essentiel » de la fiche le choisit, sinon les mesures tracées,
    // puis les premières. Sur le téléphone, les courbes ont leur onglet : elles y sont toutes.
    var autresMesures = fiche.mesures.length > MESURES_MAX ? fiche.mesures.map(function (m) { return m.id; }) : [];
    if (autresMesures.length) {
      var choisies = (Array.isArray(fiche.donnees.essentiel) ? fiche.donnees.essentiel : []).filter(function (id) { return autresMesures.includes(id); });
      if (!choisies.length) choisies = fiche.courbes.concat(autresMesures);
      choisies = new Set(Array.from(new Set(choisies)).slice(0, ESSENTIELLES));
      autresMesures = autresMesures.filter(function (id) { return !choisies.has(id); });
    }
    var autresCourbes = !options.telephone && courbes.length > COURBES_MAX ? courbes.slice(ESSENTIELLES / 2) : [];
    function montrerTout(tout) {
      mesures.forEach(function (m) { m.ligne.hidden = !tout && autresMesures.includes(m.fiche.id); });
      autresCourbes.forEach(function (c) { c.bloc.hidden = !tout; });
      if (panneauCourbes) panneauCourbes.style.setProperty('--nombre', courbes.length - (tout ? 0 : autresCourbes.length));
      dessinerVite = true;
    }
    if (autresMesures.length + autresCourbes.length) {
      suivi.appendChild(boutonPlus('labo3d-tout', 'Tout afficher (' + (autresMesures.length + autresCourbes.length) + ' de plus)', 'L’essentiel seulement', montrerTout));
      if (options.telephone) panneauMesures.appendChild(suivi.lastChild);
    } else montrerTout(true);

    // --- Textes de la fiche ---
    var dossier = el('div', 'dossier'), sommaire = el('nav', 'sommaire');
    sommaire.setAttribute('aria-label', 'Sous l’animation');
    dossier.appendChild(sommaire);
    // Deux colonnes : ce qu’on lit pour comprendre, puis ce qui le complète.
    var principale = el('div', 'colonne'), laterale = el('div', 'colonne');
    dossier.append(principale, laterale);
    function rubrique(cle, titre, remplir, colonne) {
      var section = el('section', cle), titreH2 = el('h2', '', titre), lien = el('a', '', titre);
      section.id = prefixe + cle;
      lien.href = '#' + section.id;
      section.appendChild(titreH2);
      remplir(section);
      sommaire.appendChild(lien);
      if (colonne) colonne.appendChild(section);
      else principale.before(section);           // sur toute la largeur, en premier
      return lien;
    }
    function liste(textes) {
      var ul = el('ul');
      textes.forEach(function (texte) { ul.appendChild(el('li', '', texte)); });
      return ul;
    }
    // Un paragraphe par ligne de l’énoncé ; « a) » ou « 2. » se détache de sa question.
    function paragraphes(texte) {
      var bloc = el('div', 'texte');
      texte.split(/\n+/).forEach(function (ligne) {
        ligne = ligne.trim();
        if (!ligne) return;
        var question = /^((?:[a-z]|\d{1,2})[).])\s+(.+)$/i.exec(ligne), p = el('p', question ? 'question' : '', question ? '' : ligne);
        if (question) p.append(el('span', 'numero', question[1] + ' '), el('span', '', question[2]));
        bloc.appendChild(p);
      });
      return bloc;
    }
    // « Le long du plan : m a = P − f » : ce que dit l’équation, puis la formule.
    function equations(textes) {
      var ul = el('ul');
      textes.forEach(function (texte) {
        var li = el('li'), coupe = texte.indexOf(' : '), sens = coupe > 0 && !/=/.test(texte.slice(0, coupe));
        if (sens) li.appendChild(el('span', 'sens', texte.slice(0, coupe + 3)));
        li.appendChild(el('span', 'formule', sens ? texte.slice(coupe + 3) : texte));
        ul.appendChild(li);
      });
      return ul;
    }
    // Sur le PC, le panneau de droite : mesures, énoncé et corrigé, un onglet chacun, à côté de la scène.
    // parties : [{cle, titre, complet, volet ou remplir(volet), ouvrir()}]. complet : le titre entier, s'il est plus long.
    var parties = [{ cle: 'suivi', titre: 'Mesures', volet: suivi }];
    var ouvrirPartie = function () {};           // montre l'onglet qui contient cet élément
    function monterCote() {
      if (parties.length === 1) {
        cote.appendChild(suivi);
        return;
      }
      var barre = el('div', 'choix');
      barre.setAttribute('role', 'tablist');
      barre.setAttribute('aria-label', 'À côté de la scène');
      cote.appendChild(barre);
      parties.forEach(function (x, i) {
        var b = x.bouton = bouton('', x.titre), volet = x.volet = x.volet || el('div', x.cle);
        b.setAttribute('role', 'tab');
        b.id = prefixe + 'choix-' + x.cle;
        volet.id = prefixe + x.cle;
        volet.setAttribute('role', 'tabpanel');
        volet.setAttribute('aria-labelledby', b.id);
        volet.tabIndex = 0;
        b.setAttribute('aria-controls', volet.id);
        if (x.remplir) {
          volet.appendChild(el('h2', x.complet ? '' : 'cache', x.complet || x.titre));     // plan de la page, pour un lecteur d'écran
          x.remplir(volet);
        }
        barre.appendChild(b);
        cote.appendChild(volet);
        ecouter(b, 'click', function () { montrer(i); });
      });
      // Pour lire, le panneau s'élargit : la scène se cadre dans la place qui reste.
      function montrer(i) {
        var large = page.classList.contains('lecture');
        page.classList.toggle('lecture', i > 0);
        dessinerVite = true;
        if (large !== i > 0) adapterScene();
        parties.forEach(function (x, j) {
          x.bouton.setAttribute('aria-selected', i === j);
          x.bouton.tabIndex = i === j ? 0 : -1;
          x.volet.hidden = i !== j;
        });
        if (parties[i].ouvrir) parties[i].ouvrir();
      }
      ecouter(barre, 'keydown', function (e) {
        var n = parties.length, i = parties.findIndex(function (x) { return !x.volet.hidden; });
        var vers = { ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
        if (vers === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        montrer(vers);
        parties[vers].bouton.focus();
      });
      ouvrirPartie = function (cible) {
        var i = parties.findIndex(function (x) { return x.volet.contains(cible); });
        if (i >= 0 && parties[i].volet.hidden) montrer(i);
      };
      montrer(0);
    }

    var modele = options.modele, corrige = options.corrige || null, dossierCorrige = null;      // dossierCorrige : son onglet, sur le téléphone
    function monterEnonce(titre, remplir) {
      if (options.telephone) rubrique('enonce', titre, remplir, principale);
      else parties.push({ cle: 'enonce', titre: titre, remplir: remplir });
    }
    if (modele && fiche.donnees.enonce) {        // d'abord : c'est à l'élève de comparer
      var comparer = function (s) {
        [['Énoncé type du modèle', fiche.donnees.enonce], ['Ton énoncé', modele.enonce]].forEach(function (x) {
          if (!x[1]) return;
          var bloc = el('div');
          if (modele.enonce) bloc.appendChild(el('h3', '', x[0]));
          bloc.appendChild(paragraphes(x[1]));
          s.appendChild(bloc);
        });
        s.classList.toggle('comparaison', !!modele.enonce);
      };
      if (modele.enonce) rubrique('enonce', 'Comparer les énoncés', comparer, null);
      else monterEnonce('Énoncé type', comparer);
    }
    if (options.corriger) rubrique('corriger', 'Modifier l’animation', options.corriger, laterale);
    if (!modele && fiche.donnees.enonce) {
      monterEnonce('Énoncé', function (s) { s.appendChild(paragraphes(fiche.donnees.enonce)); });
    }
    if (corrige && options.telephone) {
      var partieCorrige = el('section', 'corrige');
      dossierCorrige = el('div', 'dossier');
      partieCorrige.append(el('h2', '', corrige.titre));
      corrige.remplir(partieCorrige);
      dossierCorrige.append(partieCorrige);
    } else if (corrige) {
      parties.push({ cle: 'corrige', titre: 'Corrigé', complet: corrige.titre === 'Corrigé' ? '' : corrige.titre, remplir: corrige.remplir, ouvrir: corrige.ouvrir });
    }
    if (fiche.equations.length) {
      rubrique('equations', 'Équations', function (s) { s.appendChild(equations(fiche.equations)); }, principale);
    }
    if (fiche.hypotheses.length) {
      rubrique('hypotheses', 'Hypothèses', function (s) { s.appendChild(liste(fiche.hypotheses)); }, laterale);
    }
    if (fiche.donnees.ajouts.length) {
      rubrique('ajouts', 'Ajouts à l’énoncé', function (s) {
        s.append(el('p', 'aide', (modele || fiche.donnees.modele ? 'Choisis pour le modèle' : 'Choisis par Claude') +
          ', l’énoncé ne les donne pas.'), liste(fiche.donnees.ajouts));
      }, laterale);
    }
    var bilan = el('p', '', 'Vérification en cours…'), avis = null;
    bilan.setAttribute('role', 'status');
    var listeVerifications = el('ul');
    // Une copie de modèle garde les tests du modèle, faits avec ses réglages. Une fois corrigée par Claude, ses
    // tests sont les siens. Pour toute autre fiche : dit seulement si les réglages affichés sont différents.
    var portee = el('p', 'portee'), copie = !!fiche.donnees.modele && !fiche.donnees.correction;
    function montrerPortee() {
      function differe(liste, imposes, actuels) {
        return liste.some(function (x) {
          var teste = imposes && x.id in imposes ? imposes[x.id] : x.defaut;
          return x.id !== 'vecteurs' && Number(teste) !== Number(actuels[x.id]);
        });
      }
      var autres = fiche.verifications.some(function (v) {
        return differe(fiche.parametres, v.p, moteur.p) || differe(fiche.options, v.o, moteur.o);
      });
      ecrire(portee, !fiche.verifications.length ? '' :
        copie ? 'Ces tests portent sur les réglages d’origine du modèle, pas sur les tiens.' :
        autres ? 'Certains de ces tests portent sur d’autres réglages que ceux affichés.' : '');
      portee.hidden = !portee.textContent;
    }
    var lienVerifications = rubrique('verifications', 'Vérifications', function (s) {
      s.append(bilan, portee, listeVerifications, el('p', 'aide',
        'Ces tests repèrent les erreurs de calcul, pas un énoncé mal compris. ' +
        'Compare les équations et les hypothèses avec ton cours.'));
      if (!fiche.verifications.length) {
        s.append(el('p', 'aide', 'Cette animation n’a aucun test qui lui soit propre : seuls ses réglages sont essayés.'));
      }
    }, principale);
    ecrire(lienVerifications, 'Vérification en cours…');
    montrerConsequences();

    function montrerVerifications(resultats) {
      // Une vérification à court de temps n'a rien trouvé de faux : elle est seulement incomplète.
      function etat(r) { return r.ok ? 'reussie' : r.incomplete ? 'incomplete' : 'echouee'; }
      function nombre(lequel) { return resultats.filter(function (r) { return etat(r) === lequel; }).length; }
      var reussies = nombre('reussie'), incompletes = nombre('incomplete'), echecs = nombre('echouee');
      var parties = [];
      if (echecs) parties.push(echecs + ' en échec');
      if (reussies) parties.push(compte(reussies, 'réussie', 'réussies'));
      if (incompletes) parties.push(compte(incompletes, 'incomplète', 'incomplètes') + ', faute de temps de calcul');
      ecrire(bilan, compte(resultats.length, 'vérification', 'vérifications') + ' : ' + parties.join(', ') + '.');
      ecrire(lienVerifications, echecs ? compte(echecs, 'vérification', 'vérifications') + ' en échec' :
        incompletes ? compte(incompletes, 'vérification incomplète', 'vérifications incomplètes') :
        compte(reussies, 'vérification réussie', 'vérifications réussies'));
      resultats.forEach(function (r) {
        var ligne = el('li', etat(r));
        ligne.append(el('strong', '', { reussie: 'Réussie', incomplete: 'Incomplète', echouee: 'Échec' }[etat(r)]), ' ', el('span', '', r.nom));
        if (r.detail) ligne.append(el('span', 'detail', ecrirePuissances(r.detail)));
        listeVerifications.appendChild(ligne);
      });
      if (echecs) avertir();
      else if (avis && !incompletes) avis.remove();
    }
    function avertir() {
      if (avis) return;
      avis = el('div', 'avertissement');
      avis.setAttribute('role', 'alert');
      var lien = el('a', '', 'Voir le détail');
      lien.href = lienVerifications.href;
      avis.append(el('p', '', 'Des vérifications ont échoué : les valeurs affichées peuvent être fausses.'), lien);
      entete.after(avis);
    }
    function lancerVerifications() {
      Labo.verifierParTranches(fiche, { budgetMs: TRANCHE_MS, signal: fin.signal }).catch(function (erreur) {
        return [{ nom: 'Vérification', ok: false, detail: Labo.messageErreur(erreur) }];
      }).then(function (resultats) {
        if (!fin.signal.aborted) montrerVerifications(resultats);
      });
    }

    // --- Assemblage ---
    var poste = el('main', 'poste'), plan = el('div', 'plan');
    if (options.telephone) {
      poste.append(entete, centre, monterOnglets());
      page.append(poste);
    } else {
      monterCote();
      plan.append(panneauReglages, centre, cote);
      poste.append(entete, plan, sommaire);
      page.append(poste, dossier);
      // Un lien vers l'énoncé ou le corrigé ouvre son onglet ; le navigateur y va ensuite.
      ecouter(page, 'click', function (e) {
        var lien = e.target.closest('a[href^="#"]');
        if (!lien) return;
        var cible = document.getElementById(lien.getAttribute('href').slice(1));
        ouvrirPartie(cible);
        if (cote.contains(cible)) e.preventDefault();      // déjà à l'écran, à côté de la scène
      });
    }
    conteneur.appendChild(page);
    // Échecs connus depuis la création : dits sans attendre que les vérifications soient refaites.
    if (fiche.donnees.echecs > 0) avertir();

    flechesVisibles = !optionVecteurs || optionVecteurs.defaut;
    ouvrirScene();
    var tailleScene = new ResizeObserver(adapterScene);
    tailleScene.observe(cadreScene);
    if (!options.telephone) tailleScene.observe(plan);     // un avertissement sous le titre le fait descendre

    // Téléphone : une poignée au-dessus des commandes. On la glisse pour partager l'écran entre la scène et les onglets ;
    // tout en bas, il ne reste que les commandes et le nom des onglets. Une simple touche abaisse ou relève.
    var relever;                                 // pas de valeur ici : monterPoignee, appelée plus haut, la donne
    function monterPoignee(volets, titres) {
      var CLE = 'labo3d-hauteur-onglets', poignee = bouton('poignee', ''), depart = null, hauteur = null;     // hauteur : px, null = celle d'origine
      function poser(h) {
        hauteur = h;
        if (h === null) poste.style.removeProperty('--volets');
        else poste.style.setProperty('--volets', Math.round(h) + 'px');
        var bas = h === 0;
        page.classList.toggle('abaisse', bas);
        poignee.setAttribute('aria-expanded', !bas);
        poignee.setAttribute('aria-label', bas ? 'Relever les réglages' : 'Abaisser les réglages');
      }
      function garder() {
        try {
          if (hauteur === null) localStorage.removeItem(CLE);
          else localStorage.setItem(CLE, Math.round(hauteur));
        } catch (erreur) { /* retenue jusqu'à la fermeture seulement */ }
      }
      function borner(h) {
        var max = volets.offsetHeight + tableau.offsetHeight - SCENE_MIN;
        return Math.max(0, Math.min(h, max));
      }
      // Au bout d'un geste : presque en bas, tout en bas.
      function finir(h) {
        poser(h < titres.offsetHeight + VOLET_MIN ? 0 : borner(h));
        garder();
      }
      relever = function () {
        if (hauteur !== 0) return;
        poser(null);
        garder();
      };
      ecouter(poignee, 'pointerdown', function (e) {
        if (!e.isPrimary) return;
        depart = { y: e.clientY, h: volets.offsetHeight, bouge: false, avantY: e.clientY, avantT: e.timeStamp, vitesse: 0 };
        try { poignee.setPointerCapture(e.pointerId); } catch (erreur) { /* doigt déjà levé */ }
      });
      ecouter(poignee, 'pointermove', function (e) {
        if (!depart || !e.isPrimary) return;
        if (!depart.bouge && Math.abs(e.clientY - depart.y) < TOUCHE_PX) return;
        depart.bouge = true;
        if (e.timeStamp > depart.avantT) depart.vitesse = (e.clientY - depart.avantY) / (e.timeStamp - depart.avantT);
        depart.avantY = e.clientY;
        depart.avantT = e.timeStamp;
        poser(Math.max(1, borner(depart.h + depart.y - e.clientY)));
      });
      var glisse = false;                        // le « click » qui suit un glissement ne compte pas
      function lacher(e) {
        if (!depart || !e.isPrimary) return;
        glisse = depart.bouge;
        // Lancée vers le bas, elle y va.
        if (depart.bouge) finir(depart.vitesse > LANCER ? 0 : volets.offsetHeight);
        depart = null;
        setTimeout(function () { glisse = false; }, 0);
      }
      ecouter(poignee, 'pointerup', lacher);
      ecouter(poignee, 'pointercancel', lacher);
      ecouter(poignee, 'click', function () {
        if (glisse) return;
        if (hauteur === 0) relever();
        else {
          poser(0);
          garder();
        }
      });
      ecouter(poignee, 'keydown', function (e) {
        var sens = { ArrowUp: 1, ArrowDown: -1 }[e.key];
        if (!sens) return;
        e.preventDefault();
        if (hauteur === 0 && sens > 0) relever();
        else finir(volets.offsetHeight + sens * 48);
      });
      centre.insertBefore(poignee, defilement);
      var lue = null;
      try { lue = localStorage.getItem(CLE); } catch (erreur) { /* pas de mémoire */ }
      poser(lue !== null && lue !== '' && Number(lue) >= 0 ? Number(lue) : null);
    }

    // Téléphone : la scène seule sur tout l'écran. Toucher la scène montre ou cache les commandes ; elles se cachent
    // seules pendant le mouvement. Safari sur iPhone n'a pas de plein écran pour une page : tout est dans la feuille de style.
    function monterPleinEcran() {
      var b = bouton('plein-ecran', ''), minuterie = 0, contact = null;
      function dessiner(plein) {
        var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), trace = document.createElementNS(svg.namespaceURI, 'path');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        trace.setAttribute('d', plein ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5');
        svg.appendChild(trace);
        b.replaceChildren(svg);
        b.setAttribute('aria-label', plein ? 'Quitter le plein écran' : 'Plein écran');
      }
      function estPlein() { return page.classList.contains('plein'); }
      function attendre() {
        clearTimeout(minuterie);
        page.classList.remove('epure');
        if (!estPlein()) return;
        minuterie = setTimeout(function () {
          if (pause || moteur.arret !== null || tenu) attendre();
          else page.classList.add('epure');
        }, ATTENTE_EPURE);
      }
      function basculer() {
        page.classList.toggle('plein');
        dessiner(estPlein());
        attendre();
        adapterScene();
      }
      ecouter(b, 'click', basculer);
      [barreVues, defilement, barreTemps].forEach(function (e) { ecouter(e, 'pointerdown', attendre); });
      ecouter(cadreScene, 'pointerdown', function (e) { contact = e.isPrimary ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null; });
      ecouter(cadreScene, 'pointerup', function (e) {
        var c = contact;
        contact = null;
        if (!estPlein() || !c || e.timeStamp - c.t > 400 || Math.hypot(e.clientX - c.x, e.clientY - c.y) > TOUCHE_PX) return;
        if (page.classList.contains('epure')) attendre();
        else {
          clearTimeout(minuterie);
          page.classList.add('epure');
        }
      });
      ecouter(document, 'keydown', function (e) { if (e.key === 'Escape' && estPlein()) basculer(); });
      fin.signal.addEventListener('abort', function () { clearTimeout(minuterie); });
      dessiner(false);
      tableau.appendChild(b);
    }

    // Téléphone : un onglet par sujet. .annonces : ce que la page dit de l'animation (modèle, version).
    function monterOnglets() {
      var bloc = el('section', 'volets'), barre = el('div', 'onglets'), corps = el('div', 'corps'), annonces = el('div', 'annonces');
      barre.setAttribute('role', 'tablist');
      barre.setAttribute('aria-label', 'Sous la scène');
      panneauReglages.prepend(annonces);
      sommaire.remove();                         // remplacé par les onglets
      var volets = [['Réglages', panneauReglages], ['Mesures', panneauMesures], ['Courbes', panneauCourbes], ['Énoncé', dossier], ['Corrigé', dossierCorrige]]
        .filter(function (v) { return v[1]; }).map(function (v, i) {
          var b = bouton('', v[0]), volet = el('div', 'volet');
          b.setAttribute('role', 'tab');
          b.id = prefixe + 'onglet' + i;
          volet.id = prefixe + 'volet' + i;
          volet.setAttribute('role', 'tabpanel');
          volet.setAttribute('aria-labelledby', b.id);
          b.setAttribute('aria-controls', volet.id);
          volet.appendChild(v[1]);
          barre.appendChild(b);
          corps.appendChild(volet);
          if (v[1] === panneauCourbes) corpsOnglets = volet;
          ecouter(b, 'click', function () {
            montrer(i);
            relever();
          });
          return { bouton: b, volet: volet };
        });
      function montrer(i) {
        volets.forEach(function (v, j) {
          v.bouton.setAttribute('aria-selected', i === j);
          v.bouton.tabIndex = i === j ? 0 : -1;
          v.volet.hidden = i !== j;
        });
        if (dossierCorrige && volets[i].volet.contains(dossierCorrige)) corrige.ouvrir();
      }
      ecouter(barre, 'keydown', function (e) {
        var sens = { ArrowRight: 1, ArrowLeft: -1 }[e.key], i = volets.findIndex(function (v) { return !v.volet.hidden; });
        if (!sens) return;
        e.preventDefault();
        i = (i + sens + volets.length) % volets.length;
        montrer(i);
        volets[i].bouton.focus();
      });
      // Un lien vers une partie de la page ouvre son onglet, sans changer l'adresse.
      ecouter(page, 'click', function (e) {
        var lien = e.target.closest('a[href^="#"]');
        if (!lien) return;
        e.preventDefault();
        var cible = document.getElementById(lien.getAttribute('href').slice(1));
        var i = volets.findIndex(function (v) { return v.volet.contains(cible); });
        if (i < 0) return;
        montrer(i);
        relever();
        volets[i].volet.scrollTop += cible.getBoundingClientRect().top - volets[i].volet.getBoundingClientRect().top - 12;
      });
      montrer(0);
      bloc.append(barre, corps);
      monterPoignee(bloc, barre);
      monterPleinEcran();
      return bloc;
    }

    // « Tout afficher » et son contraire. Le choix est retenu d'une animation à l'autre. appliquer(tout) est appelée tout de suite.
    function boutonPlus(cle, plus, moins, appliquer) {
      var b = bouton('discret plus-ou-moins'), tout = false;
      try { tout = localStorage.getItem(cle) === '1'; } catch (erreur) { /* le choix par défaut */ }
      function montrer() {
        ecrire(b, tout ? moins : plus);
        b.setAttribute('aria-expanded', tout);
        appliquer(tout);
      }
      ecouter(b, 'click', function () {
        tout = !tout;
        try {
          if (tout) localStorage.setItem(cle, '1');
          else localStorage.removeItem(cle);
        } catch (erreur) { /* retenu jusqu'à la fermeture seulement */ }
        montrer();
      });
      montrer();
      return b;
    }

    // --- Une image ---
    var demande = 0, precedente = null, verifie = false;
    var depuisMesures = 0, depuisCourbes = 0;

    function image(maintenant) {
      demande = requestAnimationFrame(image);
      var ecoule = precedente === null ? 0 : Math.min(DT_MAX, Math.max(0, maintenant - precedente) / 1000);
      precedente = maintenant;

      if (maintien) {
        maintien.duree += ecoule;
        if (maintien.duree > ATTENTE_APPUI) maintien.suite((maintien.duree - ATTENTE_APPUI) / DUREE_APPUI);
      }

      var avant = moteur.t;
      if (!pause) avancer(ecoule * (ralenti ? RALENTI : 1));
      calculerSuite(ecoule);
      suivreNeuf();
      if (voulu !== null) allerA(voulu * PAS);
      suivreVise();
      enregistrement.oublier(moteur.etape());
      montrerArret();
      montrerInstant();
      var valeurs = moteur.mesures();
      depuisChangement += ecoule;
      depuisReglage += ecoule;
      dansScene(function (s) {
        // Après un saut, les traces sont redessinées jusqu'à l'instant montré.
        if (saut && s.retracer) saut = !s.retracer(enregistrement.chemin(moteur.etape()), moteur.t);
        else if (saut) saut = false;
        s.rendre(moteur.y, moteur.p, moteur.o, pause ? 0 : Math.max(0, moteur.t - avant), moteur.t);
      });

      depuisMesures += ecoule;
      if (ecrireMesures || depuisMesures >= RYTHME_MESURES) {
        depuisMesures = 0;
        ecrireMesures = false;
        montrerMesures(valeurs);
      }
      depuisCourbes += ecoule;
      if (dessinerVite || depuisCourbes >= RYTHME_COURBES) {
        dessinerCourbes(depuisCourbes);
        dessinerVite = false;
        depuisCourbes = 0;
      }

      if (cadrage !== null && !maintien && !tenu) {
        cadrage -= ecoule;
        if (cadrage <= 0) {
          cadrage = null;
          dansScene(function (s) { s.recadrer(moteur.p, moteur.o); });
          saut = true;                           // l'échelle a pu changer : les traces aussi
        }
      }
      if (!verifie) {
        verifie = true;
        lancerVerifications();
      }
    }
    montrerInstant();                            // la barre a ses vraies bornes avant la première image
    ecrireHorloge();
    demande = requestAnimationFrame(image);

    var detruite = false;
    return {
      moteur: moteur,
      voir: voir,
      // Une image de la scène pour une carte de l'accueil, ou null.
      photographier: function (l, h) { return scene && scene.photographier ? scene.photographier(l, h) : null; },
      detruire: function () {
        if (detruite) return;
        detruite = true;
        cancelAnimationFrame(demande);
        clearTimeout(minuterieScene);
        fin.abort();
        tailleScene.disconnect();
        courbes.forEach(function (c) { c.trace.detruire(); });
        if (grande) grande.trace.detruire();
        if (scene) scene.detruire();
        page.remove();
      }
    };
  }
})(window.Labo = window.Labo || {});
