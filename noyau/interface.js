// Page d'une animation : scène, réglages, mesures, courbes et textes de la fiche.
// Tous les textes de la fiche passent par textContent.
(function (Labo) {
  'use strict';

  var DT_MAX = 0.05;           // s : retour d'un onglet caché ou recadrage, le mouvement ne saute pas
  var RALENTI = 0.3;
  var FENETRE = 10;            // s d'écran montrées par les courbes
  var RYTHME_MESURES = 0.1;    // s entre deux écritures des mesures : plus vite, illisible
  var RYTHME_COURBES = 0.03;
  var ATTENTE_APPUI = 0.4;     // s avant qu'un bouton − ou + maintenu ne continue
  var DUREE_APPUI = 4;         // s pour parcourir ensuite toute la plage
  var ATTENTE_ECHELLE = 0.5;   // s après un changement avant de réécrire une mesure devenue très petite
  var ATTENTE_CADRAGE = 0.25;  // s après un réglage : le recadrage bloque la page un instant
  var ATTENTE_3D = 300;        // ms avant de refaire une scène dont le contexte est perdu
  var PERTES_MAX = 3;          // de suite, en moins de PERTES_MS : au-delà, c'est à l'élève de relancer
  var PERTES_MS = 30000;
  var TRANCHE_MS = 6;          // calcul des vérifications entre deux images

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

  // Affiche une fiche de données. options.corriger(section) remplit une rubrique « Corriger », placée
  // avant l'énoncé ; sans elle, pas de rubrique. options.modele : la fiche est un modèle prêt à l'emploi,
  // {enonce} est celui de l'élève, ou ''.
  // options.telephone : la scène en haut, le reste dans des onglets.
  // Renvoie {moteur, detruire()} ; moteur est null si la fiche est refusée.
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
    if (typeof THREE !== 'undefined') {
      vecteurs.forEach(function (v) {
        if (!couleurs.has(v.etiquette)) couleurs.set(v.etiquette, Labo.couleurLisible(v.couleur));
      });
    }
    function symbole(texte) {
      var s = el('span', 'symbole', texte);
      if (couleurs.has(texte)) s.style.color = couleurs.get(texte);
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
    var cadrage = null;                          // s avant le prochain recadrage, ou null
    var ecrireMesures = true;                    // à la prochaine image, sans attendre le rythme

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

    // --- Contexte 3D perdu : la scène est refaite, avec le même regard ---
    var pertes = [], minuterieScene = 0, aRefaire = null;      // aRefaire : regard à rendre, ou null
    function ouvrirScene() {
      try {
        scene = Labo.creerScene(cadreScene, fiche, { tactile: !!options.telephone, surPerte: scenePerdue });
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
    }
    ecouter(document, 'visibilitychange', function () {
      precedente = null;                         // le temps passé ailleurs ne compte pas
      if (document.hidden) return;
      dansScene(function (s) { if (s.verifier) s.verifier(); });
      if (pertes.length <= PERTES_MAX) refaireScene();
    });

    function relancer() {
      moteur.redemarrer();
      courbes.forEach(function (c) { c.trace.vider(); });
      oublierEchelles();
    }
    function recadrerBientot() { cadrage = ATTENTE_CADRAGE; }
    // Après un changement de réglage ou d'option. id : le sien.
    function reglageChange(id) {
      if (fiche.relance(id)) relancer();
      else oublierEchelles();
      montrerConsequences();
    }
    // Ce que la page dit des réglages actuels.
    function montrerConsequences() {
      reglages.forEach(function (r) { r.montrerUtilisee(); });
      montrerPortee();
    }

    // --- En-tête ---
    var entete = el('header', 'titre');
    entete.append(el('h1', '', fiche.titre), el('p', '', fiche.chapitre));

    // --- Réglages ---
    var panneauReglages = panneau('panneau reglages', 'Réglages');
    var boutonDepart = bouton('discret', 'Valeurs de départ');
    panneauReglages.firstChild.appendChild(boutonDepart);

    // Curseur tenu par la souris, le doigt ou une touche : pas de recadrage avant qu'il soit relâché.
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

      function montrer() {
        var v = moteur.p[par.id], texte = nombre(v) + unite(par.unite);
        montrerValeur();
        retirerRefus();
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
        champ.value = nombre(moteur.p[par.id]);
        ajuster();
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

      ecouter(curseur, 'pointerdown', function () { tenu = 'pointeur'; });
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
      return { bloc: bloc, montrer: montrer, montrerUtilisee: montrerUtilisee };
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
      var relance = parametres.filter(function (par) { return fiche.relance(par.id); });
      var symboles = relance.map(function (par) { return par.symbole; });
      var quoi = relance.length === parametres.length ? 'Tout réglage' :
        'Changer ' + (symboles.length > 1 ? symboles.slice(0, -1).join(', ') + ' ou ' : '') + symboles[symboles.length - 1];
      return 'Maintiens − ou + pour varier en continu, ou tape une valeur.' + (relance.length ? ' ' + quoi + ' relance le mouvement.' : '');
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
    var flechesVisibles = true;
    function montrerVecteurs(visibles) {
      flechesVisibles = visibles;
      dansScene(function (s) { s.vecteursVisibles(visibles); });
      if (legende) legende.classList.toggle('eteinte', !visibles);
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
          if (optionVecteurs) moteur.o.vecteurs = cochee;
          montrerVecteurs(cochee);
        });
    }
    if (vecteurs.length) {
      legende = el('ul', 'legende');
      var vus = new Set();
      vecteurs.forEach(function (v) {
        var cle = JSON.stringify([v.etiquette, v.nom, v.couleur]);
        if (vus.has(cle)) return;
        vus.add(cle);
        var ligne = el('li'), s = el('span', 'symbole', v.etiquette);
        if (typeof THREE !== 'undefined') s.style.color = Labo.couleurLisible(v.couleur);
        ligne.append(s, ' ', v.nom);
        legende.appendChild(ligne);
      });
      panneauReglages.appendChild(legende);
    }

    ecouter(boutonDepart, 'click', function () {
      var depart = Labo.valeursParDefaut(fiche);
      Object.assign(moteur.p, depart.p);
      Object.assign(moteur.o, depart.o);
      reglages.forEach(function (r) { r.montrer(); });
      cases.forEach(function (c) {
        c.element.checked = c.defaut;
        if (c.id === 'vecteurs') montrerVecteurs(c.defaut);
      });
      montrerConsequences();
      recommencer();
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
    tableau.append(cadreScene, arret);

    var barreTemps = el('div', 'temps');
    var boutonPause = bouton('principal pause', 'Pause');
    var boutonRalenti = bouton('ralenti', options.telephone ? 'Ralenti' : 'Ralenti ×0,3');
    boutonRalenti.setAttribute('aria-pressed', 'false');
    var boutonRecommencer = bouton('', 'Recommencer');
    var horloge = el('p', 'horloge'), instant = el('span', 'instant'), vitesse = el('span', 'vitesse');
    horloge.append(instant, vitesse);
    barreTemps.append(boutonPause, boutonRalenti, boutonRecommencer, horloge);
    centre.append(barreVues, tableau, barreTemps);

    function mettreEnPause(oui) {
      pause = oui;
      ecrire(boutonPause, oui ? 'Reprendre' : 'Pause');
    }
    function recommencer() {
      mettreEnPause(false);
      relancer();
    }
    function montrerVitesse() {
      ecrire(vitesse, texteVitesse(secondesReelles * (ralenti ? RALENTI : 1)));
    }
    montrerVitesse();
    ecouter(boutonPause, 'click', function () { mettreEnPause(!pause); });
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
      var message = moteur.arret || '';
      ecrire(messageArret, message);
      boutonArret.hidden = !message;
      arret.classList.toggle('vide', !message);
      boutonPause.disabled = !!message;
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
      return { fiche: m, nombre: nombre, equilibre: equilibre,
        echelle: 0, recentes: [] };              // recentes : [t, plus grande valeur absolue]
    });

    // L'échelle d'une mesure choisit son écriture, avec ou sans puissance de 10 : c'est la plus
    // grande valeur de la fenêtre des courbes. Elle monte tout de suite. Après un changement, elle ne
    // redescend qu'un peu plus tard, pour que l'écriture ne clignote pas si la valeur passe par zéro.
    var depuisChangement = 0;
    function oublierEchelles() {
      mesures.forEach(function (m) { m.recentes = []; });
      depuisChangement = 0;
      ecrireMesures = true;
    }
    function noterMesures(valeurs) {
      mesures.forEach(function (m) {
        var v = Math.abs(valeurs[m.fiche.id]), derniere = m.recentes[m.recentes.length - 1];
        if (!Number.isFinite(v)) return;
        // Regroupées par RYTHME_MESURES, comme elles sont écrites.
        if (derniere && moteur.t - derniere[0] < RYTHME_MESURES) derniere[1] = Math.max(derniere[1], v);
        else m.recentes.push([moteur.t, v]);
        while (m.recentes[0][0] < moteur.t - FENETRE) m.recentes.shift();
      });
    }
    function mettreAEchelle(m, equilibre) {
      var plusGrande = m.recentes.reduce(function (max, r) { return Math.max(max, r[1]); },
        Number.isFinite(equilibre) ? Math.abs(equilibre) : 0);
      if (plusGrande > m.echelle || depuisChangement >= ATTENTE_ECHELLE) m.echelle = plusGrande;
    }

    function montrerMesures(valeurs) {
      mesures.forEach(function (m) {
        var e = m.equilibre ? m.fiche.equilibre(moteur.p, moteur.o) : NaN;
        mettreAEchelle(m, e);
        ecrire(m.nombre, Labo.formater(valeurs[m.fiche.id], m.fiche.decimales, m.echelle));
        if (m.equilibre) ecrire(m.equilibre, 'à l’équilibre : ' + Labo.formater(e, m.fiche.decimales, m.echelle) + unite(m.fiche.unite));
      });
      ecrire(instant, 't = ' + Labo.formater(moteur.t * temps.facteur, temps.decimales, temps.facteur) + unite(temps.nom));
    }

    // --- Courbes ---
    var courbes = fiche.courbes.map(function (id) {
      var m = fiche.mesures.find(function (x) { return x.id === id; });
      var bloc = el('figure', 'courbe'), titre = el('figcaption'), nom = nommer(el('span'), m);
      if (m.unite) nom.append(' (' + m.unite + ')');
      titre.appendChild(nom);
      if (m.equilibre) titre.appendChild(el('span', 'repere', 'à l’équilibre'));
      var cadre = el('div', 'trace'), canvas = el('canvas');
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Courbe de ' + m.nom + ' en fonction du temps');
      cadre.appendChild(canvas);
      bloc.append(titre, cadre);
      return { bloc: bloc, mesure: m, trace: new Labo.Courbe(canvas, {
        duree: FENETRE, decimales: m.decimales, couleur: couleurs.get(m.symbole),
        facteur: temps.facteur, uniteTemps: temps.nom
      }) };
    });
    var cote = el('div', 'panneau cote'), panneauCourbes = null;
    cote.appendChild(panneauMesures);
    if (courbes.length) {
      panneauCourbes = panneau('courbes', 'Courbes');
      courbes.forEach(function (c) { panneauCourbes.appendChild(c.bloc); });
      cote.appendChild(panneauCourbes);
    }

    // --- Textes de la fiche ---
    var dossier = el('div', 'dossier'), sommaire = el('nav', 'sommaire');
    sommaire.setAttribute('aria-label', 'Sous l’animation');
    dossier.appendChild(sommaire);
    function rubrique(cle, titre, remplir) {
      var section = el('section', cle), titreH2 = el('h2', '', titre), lien = el('a', '', titre);
      section.id = prefixe + cle;
      lien.href = '#' + section.id;
      section.appendChild(titreH2);
      remplir(section);
      sommaire.appendChild(lien);
      dossier.appendChild(section);
      return lien;
    }
    function liste(textes) {
      var ul = el('ul');
      textes.forEach(function (texte) { ul.appendChild(el('li', '', texte)); });
      return ul;
    }
    var modele = options.modele;
    if (modele && fiche.donnees.enonce) {        // d'abord : c'est à l'élève de comparer
      rubrique('enonce', modele.enonce ? 'Comparer les énoncés' : 'Énoncé type', function (s) {
        [['Énoncé type du modèle', fiche.donnees.enonce], ['Ton énoncé', modele.enonce]].forEach(function (x) {
          if (!x[1]) return;
          var bloc = el('div');
          if (modele.enonce) bloc.appendChild(el('h3', '', x[0]));
          bloc.appendChild(el('p', '', x[1]));
          s.appendChild(bloc);
        });
        s.classList.toggle('comparaison', !!modele.enonce);
      });
    }
    if (options.corriger) rubrique('corriger', 'Corriger', options.corriger);
    if (!modele && fiche.donnees.enonce) {
      rubrique('enonce', 'Énoncé', function (s) { s.appendChild(el('p', '', fiche.donnees.enonce)); });
    }
    if (fiche.equations.length) {
      rubrique('equations', 'Équations', function (s) { s.appendChild(liste(fiche.equations)); });
    }
    if (fiche.hypotheses.length) {
      rubrique('hypotheses', 'Hypothèses', function (s) { s.appendChild(liste(fiche.hypotheses)); });
    }
    if (fiche.donnees.ajouts.length) {
      rubrique('ajouts', 'Ajouts à l’énoncé', function (s) {
        s.append(el('p', 'aide', (modele || fiche.donnees.modele ? 'Choisis pour le modèle' : 'Choisis par Claude') +
          ', l’énoncé ne les donne pas.'), liste(fiche.donnees.ajouts));
      });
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
    });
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
      plan.append(panneauReglages, centre, cote);
      poste.append(entete, plan);
      page.append(poste, dossier);
    }
    conteneur.appendChild(page);
    // Échecs connus depuis la création : dits sans attendre que les vérifications soient refaites.
    if (fiche.donnees.echecs > 0) avertir();

    flechesVisibles = !optionVecteurs || optionVecteurs.defaut;
    ouvrirScene();
    var tailleScene = new ResizeObserver(function () { dansScene(function (s) { s.redimensionner(); }); });
    tailleScene.observe(cadreScene);

    // Téléphone : un onglet par sujet. .annonces : ce que la page dit de l'animation (modèle, version).
    function monterOnglets() {
      var bloc = el('section', 'volets'), barre = el('div', 'onglets'), corps = el('div', 'corps'), annonces = el('div', 'annonces');
      barre.setAttribute('role', 'tablist');
      barre.setAttribute('aria-label', 'Sous la scène');
      panneauReglages.prepend(annonces);
      sommaire.remove();                         // remplacé par les onglets
      var volets = [['Réglages', panneauReglages], ['Mesures', panneauMesures], ['Courbes', panneauCourbes], ['Énoncé', dossier]]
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
          ecouter(b, 'click', function () { montrer(i); });
          return { bouton: b, volet: volet };
        });
      function montrer(i) {
        volets.forEach(function (v, j) {
          v.bouton.setAttribute('aria-selected', i === j);
          v.bouton.tabIndex = i === j ? 0 : -1;
          v.volet.hidden = i !== j;
        });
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
        volets[i].volet.scrollTop += cible.getBoundingClientRect().top - volets[i].volet.getBoundingClientRect().top - 12;
      });
      montrer(0);
      bloc.append(barre, corps);
      return bloc;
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
      if (!pause) moteur.avancer(ecoule * (ralenti ? RALENTI : 1));
      montrerArret();
      var valeurs = moteur.mesures();
      depuisChangement += ecoule;
      noterMesures(valeurs);
      courbes.forEach(function (c) {
        if (moteur.t > avant || !c.trace.points.length) c.trace.ajouter(moteur.t, valeurs[c.mesure.id]);
      });
      dansScene(function (s) { s.rendre(moteur.y, moteur.p, moteur.o, moteur.t - avant, moteur.t); });

      depuisMesures += ecoule;
      if (ecrireMesures || depuisMesures >= RYTHME_MESURES) {
        depuisMesures = 0;
        ecrireMesures = false;
        montrerMesures(valeurs);
      }
      depuisCourbes += ecoule;
      if (depuisCourbes >= RYTHME_COURBES) {
        depuisCourbes = 0;
        courbes.forEach(function (c) {
          if (c.mesure.equilibre) c.trace.placerEquilibre(c.mesure.equilibre(moteur.p, moteur.o));
          c.trace.dessiner();
        });
      }

      if (cadrage !== null && !maintien && !tenu) {
        cadrage -= ecoule;
        if (cadrage <= 0) {
          cadrage = null;
          dansScene(function (s) { s.recadrer(moteur.p, moteur.o); });
        }
      }
      if (!verifie) {
        verifie = true;
        lancerVerifications();
      }
    }
    demande = requestAnimationFrame(image);

    var detruite = false;
    return {
      moteur: moteur,
      detruire: function () {
        if (detruite) return;
        detruite = true;
        cancelAnimationFrame(demande);
        clearTimeout(minuterieScene);
        fin.abort();
        tailleScene.disconnect();
        courbes.forEach(function (c) { c.trace.detruire(); });
        if (scene) scene.detruire();
        page.remove();
      }
    };
  }
})(window.Labo = window.Labo || {});
