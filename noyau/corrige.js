// Corrigé d'un exercice (format : consigne-corrige.md) : contrôle, calcul des résultats, comparaison avec la
// simulation, affichage. Aucune demande au relais ici. Tous les textes passent par textContent.
(function (Labo) {
  'use strict';

  var MAX = { donnees: 30, questions: 12, etapes: 12, formules: 8, resultats: 8, controles: 20, ligne: 200, texte: 900, niveau: 60 };
  var ECRAN_MAX = 60;          // s d'écran : dernier instant d'un contrôle
  var ECART = 0.01;            // part de la plus grande valeur, entre un résultat et la simulation
  var FAUX = 0.9;              // un résultat faux de 10 % doit être vu par son contrôle
  var ERREURS_MAX = 40;
  var IDENTIFIANT = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
  var TRANCHE_MS = 6;          // calcul du contrôle entre deux images

  function estObjet(v) { return typeof v === 'object' && v !== null && !Array.isArray(v); }
  function estNombre(v) { return typeof v === 'number' && Number.isFinite(v); }
  function possede(objet, nom) { return Object.prototype.hasOwnProperty.call(objet, nom); }
  function citer(v) { return typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, 40) : typeof v; }
  function court(x) { return Labo.formater ? Labo.formater(x, 3) : String(Number(x.toPrecision(4))).replace('.', ','); }

  // --- Contrôle du format ---

  function analyser(corrige, fiche) {
    var erreurs = [], valeurs = Object.create(null), connus = new Set(), controles = 0;
    function erreur(ou, message) { if (erreurs.length < ERREURS_MAX) erreurs.push(ou + ' : ' + message); }

    // Un objet qui a tous ces champs, et aucun autre.
    function objet(v, ou, champs, facultatifs) {
      if (!estObjet(v)) {
        erreur(ou, 'objet attendu');
        return false;
      }
      champs.forEach(function (nom) { if (!possede(v, nom)) erreur(ou, 'champ « ' + nom + ' » manquant'); });
      Object.keys(v).forEach(function (nom) {
        if (!champs.includes(nom) && !(facultatifs || []).includes(nom)) erreur(ou, 'champ en trop « ' + citer(nom) + ' »');
      });
      return true;
    }
    function texte(v, ou, max, vide) {
      if (typeof v !== 'string') erreur(ou, 'texte attendu');
      else if (!vide && !v.trim()) erreur(ou, 'texte vide');
      else if (v.length > max) erreur(ou, 'texte de plus de ' + max + ' caractères');
    }
    // Au-delà du maximum, aucun élément n'est lu.
    function liste(v, ou, max) {
      if (!Array.isArray(v)) erreur(ou, 'liste attendue');
      else if (v.length > max) erreur(ou, v.length + ' éléments, ' + max + ' au maximum');
      else return v;
      return [];
    }
    function identifiant(id, ou) {
      if (typeof id !== 'string' || !IDENTIFIANT.test(id) || Labo.NOMS_RESERVES.has(id)) erreur(ou, 'identifiant refusé « ' + citer(id) + ' »');
      else if (connus.has(id)) erreur(ou, '« ' + id + ' » déjà utilisé');
      else return true;
      return false;
    }
    // {valeur, utilises}, ou null si la formule est refusée ou ne donne pas un nombre fini.
    function calculer(formule, ou) {
      if (typeof formule === 'string' && formule.length > MAX.ligne) {
        erreur(ou, 'formule de plus de ' + MAX.ligne + ' caractères');
        return null;
      }
      try {
        var lue = Labo.analyserFormule(formule, connus), v = lue.f(valeurs);
        if (Number.isFinite(v)) return { valeur: v, utilises: lue.utilises };
        // Une valeur déjà refusée plus haut n'est pas signalée deux fois.
        if (Array.from(lue.utilises).every(function (id) { return Number.isFinite(valeurs[id]); })) erreur(ou, 'le calcul ne donne pas un nombre fini');
      } catch (e) {
        erreur(ou, e instanceof Labo.ErreurFormule ? e.message + (/^nom inconnu/.test(e.message) ?
          ' (seulement les id de « donnees » et des résultats donnés plus haut)' : '') : 'formule illisible');
      }
      return null;
    }
    function reglages(v, ou, connusIci, accepte, attendu) {
      if (!estObjet(v)) {
        erreur(ou, 'objet « réglage : valeur » attendu');
        return;
      }
      Object.keys(v).forEach(function (id) {
        var x = connusIci.find(function (y) { return y.id === id; });
        if (!x) erreur(ou, 'réglage inconnu « ' + citer(id) + ' »');
        else if (!accepte(v[id], x)) erreur(ou + '.' + id, attendu(x));
      });
    }

    function lireControle(c, ou, id) {
      if (c === null) return;
      if (++controles === MAX.controles + 1) erreur(ou, 'plus de ' + MAX.controles + ' contrôles en tout');
      if (!objet(c, ou, ['mesure', 'instant', 'attendu', 'parametres', 'options'])) return;
      if (!fiche.mesures.some(function (m) { return m.id === c.mesure; })) erreur(ou + '.mesure', 'mesure inconnue « ' + citer(c.mesure) + ' »');
      var instant = calculer(c.instant, ou + '.instant'), attendu = calculer(c.attendu, ou + '.attendu');
      var fin = ECRAN_MAX * fiche.secondesReelles;
      if (instant && !(instant.valeur >= 0 && instant.valeur <= fin * (1 + 1e-9))) {
        erreur(ou + '.instant', court(instant.valeur) + ' s, il faut entre 0 et ' + court(fin) + ' s');
      }
      if (instant && attendu && !instant.utilises.has(id) && !attendu.utilises.has(id)) {
        erreur(ou, '« instant » ou « attendu » doit employer « ' + citer(id) + ' », sinon ce résultat n’est pas contrôlé');
      }
      reglages(c.parametres, ou + '.parametres', fiche.parametres, estNombre, function () { return 'nombre attendu'; });
      reglages(c.options, ou + '.options', fiche.options, function (v) { return typeof v === 'boolean'; }, function () { return 'vrai ou faux attendu'; });
    }

    function lireResultat(r, ou) {
      if (!objet(r, ou, ['id', 'symbole', 'application', 'expr', 'unite', 'decimales', 'controle'])) return;
      texte(r.symbole, ou + '.symbole', MAX.ligne);
      texte(r.application, ou + '.application', MAX.ligne);
      if (typeof r.application === 'string' && r.application.includes('=')) erreur(ou + '.application', 'sans « = » : le logiciel écrit lui-même le résultat');
      texte(r.unite, ou + '.unite', MAX.ligne, true);
      if (!Number.isInteger(r.decimales) || r.decimales < 0 || r.decimales > 6) erreur(ou + '.decimales', 'entier de 0 à 6 attendu');
      var nouveau = identifiant(r.id, ou + '.id'), calcul = calculer(r.expr, ou + '.expr');
      if (!nouveau) return;
      connus.add(r.id);                          // même faux, il est connu : une seule erreur au lieu de dix
      valeurs[r.id] = calcul ? calcul.valeur : NaN;
      if (calcul) lireControle(r.controle, ou + '.controle', r.id);
    }

    if (!objet(corrige, 'corrigé', ['donnees', 'questions'], ['niveau', 'cree'])) return erreurs;
    if (possede(corrige, 'niveau')) texte(corrige.niveau, 'niveau', MAX.niveau);
    if (possede(corrige, 'cree') && (typeof corrige.cree !== 'string' || corrige.cree.length > 40 || Number.isNaN(Date.parse(corrige.cree)))) erreur('cree', 'date attendue');
    liste(corrige.donnees, 'donnees', MAX.donnees).forEach(function (d, i) {
      var ou = 'donnees[' + i + ']';
      if (!objet(d, ou, ['id', 'symbole', 'nom', 'valeur', 'unite'])) return;
      texte(d.symbole, ou + '.symbole', MAX.ligne);
      texte(d.nom, ou + '.nom', MAX.ligne);
      texte(d.unite, ou + '.unite', MAX.ligne, true);
      if (!estNombre(d.valeur)) erreur(ou + '.valeur', 'nombre attendu');
      if (!identifiant(d.id, ou + '.id')) return;
      connus.add(d.id);
      valeurs[d.id] = estNombre(d.valeur) ? d.valeur : NaN;
    });
    var questions = liste(corrige.questions, 'questions', MAX.questions);
    if (Array.isArray(corrige.questions) && !corrige.questions.length) erreur('questions', 'au moins une question attendue');
    questions.forEach(function (q, i) {
      var ou = 'questions[' + i + ']';
      if (!objet(q, ou, ['titre', 'methode', 'etapes', 'resultats', 'conclusion'])) return;
      texte(q.titre, ou + '.titre', MAX.ligne);
      texte(q.methode, ou + '.methode', MAX.texte);
      texte(q.conclusion, ou + '.conclusion', MAX.texte);
      if (Array.isArray(q.etapes) && !q.etapes.length) erreur(ou + '.etapes', 'au moins une étape attendue');
      liste(q.etapes, ou + '.etapes', MAX.etapes).forEach(function (e, j) {
        var place = ou + '.etapes[' + j + ']';
        if (!objet(e, place, ['texte', 'formules'])) return;
        var formules = liste(e.formules, place + '.formules', MAX.formules);
        texte(e.texte, place + '.texte', MAX.texte, formules.length > 0);
        formules.forEach(function (f, k) { texte(f, place + '.formules[' + k + ']', MAX.ligne); });
      });
      liste(q.resultats, ou + '.resultats', MAX.resultats).forEach(function (r, j) { lireResultat(r, ou + '.resultats[' + j + ']'); });
    });
    return erreurs;
  }

  // Les défauts d'un corrigé, en français, pour Claude ; [] s'il est bon. fiche : les données de l'animation.
  Labo.controlerCorrige = function (corrige, fiche) {
    try {
      if (!estObjet(fiche) || !['mesures', 'parametres', 'options'].every(function (nom) { return Array.isArray(fiche[nom]) && fiche[nom].every(estObjet); }) ||
        !(fiche.secondesReelles > 0)) return ['fiche : données illisibles'];
      return analyser(corrige, fiche);
    } catch (erreur) {
      return ['corrigé : données illisibles'];
    }
  };

  // --- Valeurs ---

  function evaluer(formule, valeurs) { return Labo.formule(formule, new Set(Object.keys(valeurs)))(valeurs); }

  function resultatsDe(corrige) {
    return corrige.questions.reduce(function (tous, q) { return tous.concat(q.resultats); }, []);
  }
  // {id: nombre} : les données, puis chaque résultat. Le corrigé a déjà été contrôlé.
  Labo.calculerCorrige = function (corrige) {
    var valeurs = {};
    corrige.donnees.forEach(function (d) { valeurs[d.id] = d.valeur; });
    resultatsDe(corrige).forEach(function (r) { valeurs[r.id] = evaluer(r.expr, valeurs); });
    return valeurs;
  };

  // --- Comparaison avec la simulation ---

  // Rejoue la situation du résultat et lit la mesure à son instant. Un générateur, comme dans verif.js.
  function* comparer(resultat, valeurs, bruit, fiche) {
    var c = resultat.controle, mesure = fiche.mesures.find(function (m) { return m.id === c.mesure; });
    var instant = evaluer(c.instant, valeurs), attendu = evaluer(c.attendu, valeurs), fin = instant / fiche.donnees.secondesReelles;
    // Le même contrôle, pour un résultat faux de 10 % : s'il passe aussi, il ne prouve rien.
    var fausses = Object.assign({}, valeurs);
    fausses[resultat.id] *= FAUX;
    var finFausse = Math.min(fin, Math.max(0, evaluer(c.instant, fausses) / fiche.donnees.secondesReelles));
    var attenduFaux = evaluer(c.attendu, fausses), lueFausse = NaN;

    var depart = Labo.valeursParDefaut(fiche);
    var moteur = new Labo.Moteur(fiche, Object.assign(depart.p, c.parametres), Object.assign(depart.o, c.options));
    function lire() { return moteur.mesures()[c.mesure]; }
    var valeur = lire(), plusGrande = Math.abs(valeur), avant = valeur;
    if (finFausse < Labo.PAS) lueFausse = valeur;
    while (moteur.arret === null && moteur.t < fin - 1e-9) {
      avant = valeur;
      var t = moteur.t;
      moteur.avancer(Labo.PAS);
      if (moteur.arret !== null) break;
      valeur = lire();
      if (Number.isNaN(lueFausse) && moteur.t >= finFausse) lueFausse = avant + (valeur - avant) * (finFausse - t) / Labo.PAS;
      // L'instant tombe entre deux pas.
      if (moteur.t > fin) valeur = avant + (valeur - avant) * (fin - t) / Labo.PAS;
      plusGrande = Math.max(plusGrande, Math.abs(valeur));
      yield;
    }
    function rendre(ok, detail, autres) {
      return Object.assign({ id: resultat.id, ok: ok, incomplete: false, obtenu: valeur, attendu: attendu, instant: instant, mesure: c.mesure, detail: detail }, autres);
    }
    if (Number.isNaN(lueFausse)) lueFausse = valeur;
    var arret = moteur.arret !== null && (moteur.defaut || fin - moteur.t > Math.max(ECART * fin, 2 * Labo.PAS));
    if (arret) {
      return rendre(false, 'la simulation s’arrête à ' + court(moteur.t * fiche.donnees.secondesReelles) + ' s, avant l’instant du contrôle (' + court(instant) + ' s) : ' + moteur.arret,
        { arret: moteur.t * fiche.donnees.secondesReelles });
    }
    function pareil(a, b) { return Math.abs(a - b) <= ECART * Math.max(Math.abs(b), plusGrande) + bruit; }
    var ok = pareil(valeur, attendu);
    if (ok && Math.abs(valeurs[resultat.id]) > bruit && pareil(lueFausse, attenduFaux)) {
      return rendre(false, 'ce contrôle réussirait aussi avec un résultat faux de 10 %', { incomplete: true });
    }
    var u = mesure.unite ? ' ' + mesure.unite : '';
    return rendre(ok, 'à t = ' + court(instant) + ' s, la mesure « ' + c.mesure + ' » vaut ' + court(valeur) + u + ' dans la simulation, ' + court(attendu) + u + ' dans le corrigé');
  }

  // Compare chaque résultat contrôlé à la simulation, par tranches de calcul. fiche : données ou fiche compilée.
  // Promesse de [{id, ok, incomplete, obtenu, attendu, detail}], avec instant et mesure. incomplete : rien n'est prouvé
  // (temps de calcul épuisé, ou contrôle qui ne verrait pas un résultat faux). surResultat(r) : au fur et à mesure.
  Labo.verifierCorrige = async function (corrige, fiche, options) {
    var valeurs = Labo.calculerCorrige(corrige), compilee = typeof fiche.derivee === 'function' ? fiche : Labo.compiler(fiche);
    // Ce qui reste d'un calcul qui devrait donner zéro : très petit devant toutes les données.
    var bruit = 1e-12 * corrige.donnees.reduce(function (min, d) { return d.valeur ? Math.min(min, Math.abs(d.valeur)) : min; }, 1);
    var controles = resultatsDe(corrige).filter(function (r) { return r.controle; });
    var fin = performance.now() + (options && options.budgetTotalMs || 30000), liste = [];
    for (var r of controles) {
      var fait = await Labo.calculerParTranches(comparer(r, valeurs, bruit, compilee),
        Object.assign({}, options, { budgetTotalMs: Math.max(0, fin - performance.now()) }));
      var bilan = fait.fini ? fait.valeur : { id: r.id, ok: false, incomplete: true, obtenu: NaN, attendu: evaluer(r.controle.attendu, valeurs),
        detail: 'contrôle interrompu : trop de calcul' };
      liste.push(bilan);
      if (options && options.surResultat) options.surResultat(bilan);
    }
    if (options && options.signal) options.signal.throwIfAborted();
    return liste;
  };

  // --- Affichage ---

  function el(nom, classe, texte) {
    var e = document.createElement(nom);
    if (classe) e.className = classe;
    if (texte !== undefined) ecrire(e, texte);
    return e;
  }
  // « v_B » s'écrit avec un indice ; une ligne ne commence pas par « : » ou « ? ».
  function ecrire(e, texte) {
    e.replaceChildren();
    String(texte).replace(/« /g, '«\u00a0').replace(/ ([»:;!?])/g, '\u00a0$1').split(/(_[A-Za-z0-9\u0370-\u03ff]+)/).forEach(function (morceau, i, tous) {
      if (i % 2 && /[A-Za-z\u0370-\u03ff\u0307\u0308)]$/.test(tous[i - 1])) {
        var indice = document.createElement('sub');
        indice.textContent = morceau.slice(1);
        e.append(indice);
      } else if (morceau) e.append(morceau);
    });
  }
  function avecUnite(nombre, unite) { return nombre + (unite ? (unite === '°' ? '' : '\u00a0') + unite : ''); }

  // « v = √(2 × 9,81 × 0,5) = 3,13 m/s »
  function ecrireResultat(r, valeur) {
    var nombre = Labo.formater(valeur, r.decimales), pareil = Labo.formater(Labo.lireNombre(r.application, r.unite), r.decimales) === nombre;
    return r.symbole + ' = ' + (pareil ? '' : r.application + ' = ') + avecUnite(nombre, r.unite);
  }

  // Montre un corrigé déjà contrôlé. fiche : celle de la version corrigée, données ou compilée.
  // options : signal ; voir({parametres, options, instant, mesure}), facultatif, montre un résultat dans la scène.
  // Renvoie {controler()} : compare les résultats à la simulation, une seule fois ; fait aussi à la première question ouverte.
  Labo.montrerCorrige = function (section, corrige, fiche, options) {
    var signal = options && options.signal, valeurs = Labo.calculerCorrige(corrige), etats = {}, commence = false;
    var bloc = el('div', 'corrige-liste');
    if (corrige.niveau) bloc.append(el('p', 'niveau', 'Niveau : ' + corrige.niveau));
    bloc.append(el('p', 'aide', 'Cherche d’abord, puis ouvre les questions une par une. La simulation contrôle les nombres ; une explication peut contenir une erreur.'));

    // Montre dans la scène la situation et l'instant où ce résultat se vérifie.
    function boutonVoir(r) {
      var b = el('button', 'discret voir', 'Voir dans la scène'), c = r.controle;
      b.type = 'button';
      b.setAttribute('aria-label', 'Voir ' + r.symbole + ' dans la scène');
      b.addEventListener('click', function () {
        options.voir({ parametres: c.parametres, options: c.options, instant: evaluer(c.instant, valeurs), mesure: c.mesure });
      });
      return b;
    }
    function partie(reponse, titre) {
      var p = el('div', 'partie');
      p.append(el('h3', '', titre));
      reponse.append(p);
      return p;
    }
    corrige.questions.forEach(function (q) {
      var question = el('details', 'question-corrigee'), reponse = el('div', 'reponse');
      question.append(el('summary', '', q.titre), reponse);
      partie(reponse, 'Méthode').append(el('p', '', q.methode));
      var etapes = el('ol');
      q.etapes.forEach(function (e) {
        var ligne = el('li');
        if (e.texte.trim()) ligne.append(el('p', '', e.texte));
        e.formules.forEach(function (f) { ligne.append(el('p', 'formule', f)); });
        etapes.append(ligne);
      });
      partie(reponse, 'Calcul').append(etapes);
      if (q.resultats.length) {
        var resultats = partie(reponse, q.resultats.length > 1 ? 'Résultats' : 'Résultat');
        q.resultats.forEach(function (r) {
          var etat = el('p', 'controle', r.controle ? 'Contrôle par la simulation…' : 'Non contrôlé par la simulation'), suite = el('div', 'suite');
          if (r.controle) etats[r.id] = { element: etat, resultat: r };
          suite.append(etat);
          if (r.controle && options && options.voir) suite.append(boutonVoir(r));
          resultats.append(el('p', 'formule resultat', ecrireResultat(r, valeurs[r.id])), suite);
        });
      }
      partie(reponse, 'Conclusion').append(el('p', '', q.conclusion));
      question.addEventListener('toggle', function () { if (question.open) controler(); });
      bloc.append(question);
    });
    section.append(bloc);

    function conclure(b) {
      var x = etats[b.id];
      if (!x) return;
      delete etats[b.id];
      x.element.classList.add(b.ok ? 'confirme' : b.incomplete ? 'libre' : 'ecart');
      x.element.textContent = b.ok ? 'Confirmé par la simulation' : b.incomplete ? 'Non contrôlé par la simulation' : direEcart(b, x.resultat) + ' : compare avec ton cours';
    }
    function direEcart(b, r) {
      var c = r.controle, m = (fiche.donnees || fiche).mesures.find(function (x) { return x.id === c.mesure; });
      if (b.arret !== undefined) return 'La simulation s’arrête à ' + avecUnite(Labo.formater(b.arret, 2), 's') + ', avant l’instant de ce résultat';
      function dire(v) { return avecUnite(Labo.formater(v, Math.max(m.decimales, r.decimales), Math.max(Math.abs(b.obtenu), Math.abs(b.attendu))), m.unite); }
      // La mesure est la grandeur demandée ; sinon, dire laquelle et quand.
      return 'La simulation donne ' + (c.attendu.trim() === r.id ? dire(b.obtenu) :
        m.symbole + ' = ' + dire(b.obtenu) + ' à t = ' + avecUnite(Labo.formater(b.instant, 2), 's') + ', au lieu de ' + dire(b.attendu));
    }
    function controler() {
      if (commence) return;
      commence = true;
      if (!Object.keys(etats).length) return;
      Labo.verifierCorrige(corrige, fiche, { budgetMs: TRANCHE_MS, signal: signal, surResultat: conclure }).catch(function () {
        if (signal && signal.aborted) return;
        // La simulation n'a pas pu être refaite : rien n'est confirmé.
        Object.keys(etats).forEach(function (id) { conclure({ id: id, ok: false, incomplete: true }); });
      });
    }
    return { controler: controler };
  };
})(window.Labo = window.Labo || {});
