// Vérifications physiques d'une fiche.
// Chaque contrôle est un générateur qui rend la main après chaque pas : Labo.verifier le
// déroule d'une traite, Labo.verifierParTranches entre deux images de la page.
(function (Labo) {
  'use strict';

  var DUREE_EXTREMES = 5;    // s
  var TOUTES_JUSQUA = 5;     // réglages : au-delà, les combinaisons sont échantillonnées

  function texte(x) {
    return String(Number(x.toPrecision(4))).replace('.', ',');
  }

  // « A = 0,5 ; B = 3 »
  function decrire(p) {
    return Object.keys(p).map(function (id) { return id + ' = ' + texte(p[id]); }).join(' ; ');
  }

  // Moteur avec les réglages par défaut, remplacés par ceux de la vérification.
  function preparer(fiche, p, o) {
    var defaut = Labo.valeursParDefaut(fiche);
    return new Labo.Moteur(fiche, Object.assign(defaut.p, p), Object.assign(defaut.o, o));
  }

  // Avance pas à pas jusqu'à « duree » et appelle voir() après chaque pas.
  // S'interrompt si le calcul s'arrête.
  function* derouler(moteur, duree, voir) {
    var nbPas = Math.round(duree / Labo.PAS);
    for (var i = 0; i < nbPas && moteur.arret === null; i++) {
      moteur.avancer(Labo.PAS);
      if (voir) voir();
      yield;
    }
  }

  function arretPremature(moteur) {
    return { ok: false, detail: 'arrêt à t = ' + texte(moteur.t) + ' s : ' + moteur.arret };
  }

  var controles = {
    // La mesure reste égale à sa valeur de départ, à une tolérance relative près.
    // Si elle part de zéro, la tolérance est absolue.
    conservation: function* (fiche, v) {
      var moteur = preparer(fiche, v.p, v.o);
      var depart = moteur.mesures()[v.mesure];
      var echelle = Math.abs(depart) || 1;
      var ecartMax = 0;
      yield* derouler(moteur, v.duree, function () {
        var ecart = Math.abs(moteur.mesures()[v.mesure] - depart) / echelle;
        // Math.max propage NaN, qui fera échouer la comparaison finale.
        ecartMax = Math.max(ecartMax, ecart);
      });
      if (moteur.arret !== null) return arretPremature(moteur);
      return { ok: ecartMax <= v.tolerance, detail: 'écart maximal : ' + texte(ecartMax) };
    },

    // La mesure vaut « attendu » à l'instant donné, à une tolérance absolue près.
    valeur: function* (fiche, v) {
      var moteur = preparer(fiche, v.p, v.o);
      yield* derouler(moteur, v.instant);
      if (moteur.arret !== null) return arretPremature(moteur);
      var obtenu = moteur.mesures()[v.mesure];
      return {
        ok: Math.abs(obtenu - v.attendu) <= v.tolerance,
        detail: 'obtenu ' + texte(obtenu) + ', attendu ' + texte(v.attendu)
      };
    }
  };

  // Ce que la scène dessine doit avoir une place et une taille : un objet sans position finie y est
  // invisible. Renvoie le premier fautif, ou null.
  function sansPosition(moteur) {
    function fini(x) { return typeof x === 'number' ? Number.isFinite(x) : !Array.isArray(x) || x.every(fini); }
    if (!moteur.fiche.positions) return null;
    var image = moteur.fiche.positions(moteur.y, moteur.p, moteur.o, moteur.t);
    function fautif(x) { return !Object.values(x).every(fini); }
    var objet = image.objets.find(fautif), vecteur = image.vecteurs.find(fautif);
    if (objet) return 'objet ' + objet.type + (objet.nom ? ' « ' + objet.nom + ' »' : '') + ' sans position finie';
    return vecteur ? 'vecteur « ' + vecteur.etiquette + ' » sans position finie' : null;
  }

  // Réglages à essayer, produits un à un. Peu de réglages : toutes les combinaisons min/max.
  // Sinon : chacun au minimum puis au maximum (les autres par défaut), tous au minimum,
  // tous au maximum.
  function* combinaisons(parametres) {
    var n = parametres.length;
    function choisir(valeur) {
      var p = {};
      parametres.forEach(function (par, i) { p[par.id] = valeur(par, i); });
      return p;
    }
    if (n <= TOUTES_JUSQUA) {
      for (var c = 0; c < 1 << n; c++) {
        yield choisir(function (par, i) { return c & (1 << i) ? par.max : par.min; });
      }
      return;
    }
    for (var j = 0; j < n; j++) {
      for (var borne of ['min', 'max']) {
        yield choisir(function (par, i) { return i === j ? par[borne] : par.defaut; });
      }
    }
    yield choisir(function (par) { return par.min; });
    yield choisir(function (par) { return par.max; });
  }

  // Chaque réglage extrême, puis chaque option changée seule, donne des valeurs et des positions finies,
  // ou un arrêt avec message. Un arrêt dû à une fiche fautive (mesure non finie, erreur) est un échec.
  function* reglagesExtremes(fiche) {
    var essais = 0, arrets = 0;
    var n = fiche.parametres.length;

    // Renvoie l'échec, ou null.
    function* essai(p, o) {
      var moteur = preparer(fiche, p, o);
      var probleme = moteur.defaut ? null : sansPosition(moteur);
      if (!probleme) {
        yield* derouler(moteur, DUREE_EXTREMES);
        probleme = moteur.defaut ? moteur.arret : sansPosition(moteur);
      }
      if (moteur.arret !== null) arrets += 1;
      return probleme && { ok: false, detail: probleme + ' (' + ['t = ' + texte(moteur.t) + ' s'].concat(decrire(p) || [],
        Object.keys(o).map(function (id) { return id + ' = ' + (o[id] ? 'oui' : 'non'); })).join(', ') + ')' };
    }

    for (var p of combinaisons(fiche.parametres)) {
      var echec = yield* essai(p, {});
      if (echec) return echec;
      essais += 1;
    }
    for (var option of fiche.options) {
      echec = yield* essai({}, { [option.id]: !option.defaut });
      if (echec) return echec;
    }
    var echantillon = n > TOUTES_JUSQUA ?
      ' (échantillon des ' + Math.pow(2, n) + ' possibles)' : '';
    var options = fiche.options.length;
    return { ok: true, detail: essais + ' combinaisons' + echantillon +
      (options ? ' et ' + options + (options > 1 ? ' options changées une à une' : ' option changée') : '') +
      ', dont ' + arrets + ' avec arrêt' };
  }

  // Une erreur dans la fiche fait échouer cette vérification seulement.
  function* essayer(nom, controle) {
    try {
      return Object.assign({ nom: nom }, yield* controle());
    } catch (erreur) {
      return { nom: nom, ok: false, detail: 'erreur dans la fiche : ' + Labo.messageErreur(erreur) };
    }
  }

  // Les vérifications de la fiche, puis les réglages extrêmes.
  function taches(fiche) {
    var liste = fiche.verifications.map(function (v) {
      return { nom: v.nom, controle: function () { return controles[v.type](fiche, v); } };
    });
    liste.push({ nom: 'réglages extrêmes', controle: function () { return reglagesExtremes(fiche); } });
    return liste;
  }

  // Renvoie [{nom, ok, detail}].
  Labo.verifier = function (fiche) {
    return taches(fiche).map(function (tache) {
      var calcul = essayer(tache.nom, tache.controle);
      var etape = calcul.next();
      while (!etape.done) etape = calcul.next();
      return etape.value;
    });
  };

  // Laisse le navigateur dessiner. Un message n'est pas ralenti dans un onglet caché,
  // contrairement à setTimeout.
  function souffler() {
    return new Promise(function (suite) {
      var canal = new MessageChannel();
      canal.port1.onmessage = function () {
        canal.port1.close();
        suite();
      };
      canal.port2.postMessage(null);
    });
  }

  // Déroule un générateur par tranches de « budgetMs », la page dessine entre deux. {fini, valeur} : fini est faux si
  // « budgetTotalMs » est épuisé. « signal » interrompt.
  Labo.calculerParTranches = async function (calcul, options) {
    var reglages = Object.assign({ budgetMs: 12, budgetTotalMs: 30000 }, options);
    var fin = performance.now() + reglages.budgetTotalMs;
    var debutTranche = -Infinity, etape = { done: false };
    while (!etape.done && performance.now() < fin) {
      if (performance.now() - debutTranche >= reglages.budgetMs) {
        await souffler();
        if (reglages.signal) reglages.signal.throwIfAborted();
        debutTranche = performance.now();
      }
      etape = calcul.next();
    }
    return { fini: !!etape.done, valeur: etape.value };
  };

  // Même résultat que Labo.verifier, calculé par tranches. Après « budgetTotalMs », ce qui reste est
  // marqué « incomplete » (et ok: false).
  Labo.verifierParTranches = async function (fiche, options) {
    var reglages = Object.assign({ budgetMs: 12, budgetTotalMs: 30000 }, options);
    var fin = performance.now() + reglages.budgetTotalMs;
    var resultats = [];

    for (var tache of taches(fiche)) {
      var fait = await Labo.calculerParTranches(essayer(tache.nom, tache.controle),
        Object.assign({}, reglages, { budgetTotalMs: fin - performance.now() }));
      resultats.push(fait.fini ? fait.valeur : {
        nom: tache.nom,
        ok: false,
        incomplete: true,        // à court de temps : rien de faux n'a été trouvé
        detail: 'vérification interrompue : plus de ' + texte(reglages.budgetTotalMs / 1000) +
          ' s de calcul'
      });
    }
    // Même si le budget est épuisé, une interruption demandée reste une interruption.
    if (reglages.signal) reglages.signal.throwIfAborted();
    return resultats;
  };
})(window.Labo = window.Labo || {});
