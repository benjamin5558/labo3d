// Contrôle d'une fiche de données (le JSON reçu) et compilation en fiche pour le moteur.
// Rien de ce qu'elle contient n'est exécuté : les formules passent par Labo.analyserFormule.
(function (Labo) {
  'use strict';

  var TEXTE_MAX = 200;
  var ENONCE_MAX = 4000;
  var ECRAN_MAX = 600;         // s : durée d'écran maximale d'une vérification ou d'une trace
  var VERIFICATIONS_MAX = 120; // s d’écran : total des vérifications d’une fiche
  var ETENDUE_MS = 300;        // temps de calcul accordé à la mesure de l’étendue
  var NOMBRE_OR = (Math.sqrt(5) - 1) / 2;
  var ERREURS_MAX = 100;
  var IDENTIFIANT = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
  var COULEUR = /^#[0-9a-fA-F]{6}$/;

  // Champs de chaque type d'objet. « ? » : facultatif.
  var OBJETS = Object.assign(Object.create(null), {
    bille: { centre: 'point', rayon: 'expr', couleur: 'couleur?', nom: 'texte?' },
    bloc: { centre: 'point', taille: 'point', rotationZ: 'angle?', remplissage: 'part?',
      couleur: 'couleur?', nom: 'texte?' },
    cylindre: { centre: 'point', rayon: 'expr', longueur: 'expr', axe: 'point', rotation: 'angle?',
      couleur: 'couleur?', nom: 'texte?' },
    sol: { y: 'expr' },
    plan_incline: { bas: 'point', angle: 'expr', longueur: 'expr', largeur: 'expr' },
    fil: { de: 'point', a: 'point' },
    tige: { de: 'point', a: 'point', rayon: 'expr' },
    repere: { de: 'point', a: 'point' },
    ressort: { de: 'point', a: 'point', rayon: 'expr', spires: 'spires?' },
    poulie: { centre: 'point', rayon: 'expr', rotation: 'angle?' },
    support: { de: 'point', a: 'point' },
    anneau: { centre: 'point', rayon: 'expr', axe: 'point' },
    trajectoire: { point: 'point', duree: 'duree', couleur: 'couleur?' },
    reservoir: { centre: 'point', debit: 'expr' }
  });

  function estObjet(v) { return typeof v === 'object' && v !== null && !Array.isArray(v); }
  function estNombre(v) { return typeof v === 'number' && isFinite(v); }
  // Valeur venue des données, raccourcie pour un message.
  function citer(v) {
    return typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, 40) : typeof v;
  }

  // Lit toute la fiche : renvoie les erreurs et, s'il n'y en a pas, les formules compilées.
  function analyser(donnees) {
    var erreurs = [];
    var code = {
      constantes: [], etat: [], intermediaires: [], arrets: [], evenements: [], mesures: [],
      objets: [], vecteurs: [],
      relances: new Set(),            // réglages et options qui changent le départ
      calculs: new Set(),             // réglages et options dont dépendent le mouvement ou les mesures
      continus: new Set(),            // ceux qui agissent sans cesse sur le mouvement (dérivées)
      ponctuels: new Set(),           // ceux qui n’agissent qu’au moment d’un événement (choc, arrivée)
      utilises: new Map()             // réglage -> valeur que le calcul prend vraiment
    };

    function erreur(ou, message) {
      if (erreurs.length < ERREURS_MAX) erreurs.push(ou + ' : ' + message);
    }
    function texte(v, ou, vide, max) {
      if (typeof v !== 'string' || (!vide && v === '')) erreur(ou, 'texte manquant');
      else if (v.length > (max || TEXTE_MAX)) {
        erreur(ou, 'texte de plus de ' + (max || TEXTE_MAX) + ' caractères');
      }
    }
    function nombre(v, ou) {
      if (!estNombre(v)) erreur(ou, 'nombre attendu');
    }
    function booleen(v, ou) {
      if (typeof v !== 'boolean') erreur(ou, 'vrai ou faux attendu');
    }
    // Liste plafonnée : au-delà du plafond, aucun élément n'est lu.
    function liste(v, ou, max) {
      if (!Array.isArray(v)) erreur(ou, 'liste manquante');
      else if (v.length > max) erreur(ou, 'plus de ' + max + ' éléments');
      else return v;
      return [];
    }
    function chaque(nom, max, controle) {
      liste(donnees[nom], nom, max).forEach(function (element, i) {
        var ou = nom + '[' + i + ']';
        if (estObjet(element)) controle(element, ou);
        else erreur(ou, 'objet attendu');
      });
    }

    if (!estObjet(donnees)) {
      erreur('fiche', 'objet attendu');
      return { erreurs: erreurs, code: code };
    }

    // --- Formules ---
    var connus = new Set(['t']);      // variables utilisables à cet endroit de la lecture
    var fixes = new Set();            // celles qui ne dépendent ni de l'état ni du temps
    var plusTard = new Set();         // intermédiaires pas encore définis

    function formule(v, ou, noms) {
      try {
        return Labo.analyserFormule(estNombre(v) ? String(v) : v, noms || connus);
      } catch (e) {
        var message = e instanceof Labo.ErreurFormule ? e.message : 'formule illisible';
        var cite = /^nom inconnu « (.*) »$/.exec(message);
        if (cite && plusTard.has(cite[1])) {
          message += ' (un intermédiaire ne peut utiliser que ceux définis avant lui)';
        }
        erreur(ou, message);
        return { f: function () { return NaN; }, utilises: new Set() };
      }
    }
    function expr(v, ou, noms) { return formule(v, ou, noms).f; }

    // Identifiant de variable : unique parmi constantes, réglages, options, états, intermédiaires.
    var pris = new Set();
    function identifiant(id, ou, ensemble) {
      if (typeof id !== 'string' || !IDENTIFIANT.test(id) || id === 'constructor' ||
          id === 'prototype' || (ensemble === pris && Labo.NOMS_RESERVES.has(id))) {
        erreur(ou, 'identifiant refusé « ' + citer(id) + ' »');
        return false;
      }
      if (ensemble.has(id)) {
        erreur(ou, '« ' + id + ' » déjà utilisé');
        return false;
      }
      ensemble.add(id);
      return true;
    }

    // --- En-tête et textes ---
    if (donnees.version !== 1) erreur('version', '1 attendu');
    texte(donnees.titre, 'titre');
    texte(donnees.chapitre, 'chapitre');
    texte(donnees.enonce, 'enonce', true, ENONCE_MAX);
    var k = donnees.secondesReelles;
    if (!estNombre(k) || k <= 0) {
      erreur('secondesReelles', 'nombre positif attendu');
      k = 1;
    }
    code.k = k;
    ['equations', 'hypotheses', 'ajouts'].forEach(function (nom) {
      liste(donnees[nom], nom, 30).forEach(function (v, i) { texte(v, nom + '[' + i + ']'); });
    });

    // --- Variables, dans l'ordre où elles deviennent utilisables ---
    chaque('constantes', 50, function (c, ou) {
      var f = expr(c.expr, ou + '.expr', fixes);
      if (identifiant(c.id, ou + '.id', pris)) {
        fixes.add(c.id);
        connus.add(c.id);
        code.constantes.push({ id: c.id, f: f });
      }
    });

    var reglages = new Set(), options = new Set();
    chaque('parametres', 30, function (p, ou) {
      if (identifiant(p.id, ou + '.id', pris)) {
        reglages.add(p.id);
        fixes.add(p.id);
        connus.add(p.id);
      }
      texte(p.symbole, ou + '.symbole');
      texte(p.nom, ou + '.nom');
      texte(p.unite, ou + '.unite', true);
      ['min', 'max', 'pas', 'defaut'].forEach(function (champ) { nombre(p[champ], ou + '.' + champ); });
      if (p.min > p.defaut || p.defaut > p.max) erreur(ou, 'il faut min <= defaut <= max');
      if (p.pas <= 0) erreur(ou + '.pas', 'nombre positif attendu');
      booleen(p.redemarre, ou + '.redemarre');
    });

    chaque('options', 30, function (option, ou) {
      if (identifiant(option.id, ou + '.id', pris)) {
        options.add(option.id);
        fixes.add(option.id);
        connus.add(option.id);
      }
      texte(option.nom, ou + '.nom');
      booleen(option.defaut, ou + '.defaut');
      if (option.redemarre !== undefined) booleen(option.redemarre, ou + '.redemarre');
    });

    var etats = new Set();
    var rangs = new Map();              // place de chaque état dans le vecteur y
    // Première passe sans message : les listes sont contrôlées plus bas.
    function apercu(v, max) { return Array.isArray(v) && v.length <= max ? v : []; }
    apercu(donnees.etat, 20).forEach(function (e, i) {
      if (estObjet(e) && identifiant(e.id, 'etat[' + i + '].id', pris)) {
        etats.add(e.id);
        rangs.set(e.id, i);
        connus.add(e.id);
      }
    });
    apercu(donnees.intermediaires, 100).forEach(function (x) {
      if (estObjet(x) && typeof x.id === 'string') plusTard.add(x.id);
    });

    // Un intermédiaire sans état ni temps peut aussi servir au départ et à l'équilibre.
    var fixesAvecPrecedents = new Set(fixes);
    // Réglages et options dont dépend un nom : lui-même, ou ceux de l'intermédiaire.
    var origines = new Map();
    reglages.forEach(function (id) { origines.set(id, new Set([id])); });
    options.forEach(function (id) { origines.set(id, new Set([id])); });
    function ajouterOrigines(noms, ensemble) {
      noms.forEach(function (nom) {
        (origines.get(nom) || []).forEach(function (id) { ensemble.add(id); });
      });
      return ensemble;
    }
    // Formule du calcul : retient les réglages dont elle dépend.
    function suivie(v, ou, noms, ensemble) {
      var lu = formule(v, ou, noms);
      if (ensemble) ajouterOrigines(lu.utilises, ensemble);
      ajouterOrigines(lu.utilises, code.calculs);
      return lu.f;
    }
    chaque('intermediaires', 100, function (x, ou) {
      var lu = formule(x.expr, ou + '.expr');
      if (identifiant(x.id, ou + '.id', pris)) {
        plusTard.delete(x.id);
        connus.add(x.id);
        var fixe = Array.from(lu.utilises).every(function (nom) { return fixesAvecPrecedents.has(nom); });
        if (fixe) fixesAvecPrecedents.add(x.id);
        origines.set(x.id, ajouterOrigines(lu.utilises, new Set()));
        code.intermediaires.push({ id: x.id, f: lu.f, fixe: fixe });
      }
    });

    apercu(donnees.parametres, 30).forEach(function (p, i) {
      if (!estObjet(p) || p.utilise === undefined) return;
      code.utilises.set(p.id, expr(p.utilise, 'parametres[' + i + '].utilise', fixesAvecPrecedents));
    });

    chaque('etat', 20, function (e, ou) {
      var depart = formule(e.depart, ou + '.depart', fixesAvecPrecedents);
      ajouterOrigines(depart.utilises, code.relances);
      code.etat.push({
        id: e.id,
        depart: depart.f,
        derivee: suivie(e.derivee, ou + '.derivee', undefined, code.continus)
      });
    });

    // --- Arrêts, événements, mesures ---
    chaque('arrets', 20, function (a, ou) {
      texte(a.message, ou + '.message');
      code.arrets.push({ si: suivie(a.si, ou + '.si'), message: a.message });
    });

    if (donnees.evenements !== undefined) {
      chaque('evenements', 20, function (ev, ou) {
        texte(ev.nom, ou + '.nom');
        var si = suivie(ev.si, ou + '.si', undefined, code.ponctuels);
        var effets = [];
        var cibles = estObjet(ev.effets) ? Object.keys(ev.effets) : [];
        if (cibles.length === 0 || cibles.length > 20) {
          erreur(ou + '.effets', 'de 1 à 20 états à modifier attendus');
          cibles = [];
        }
        cibles.forEach(function (id) {
          if (!etats.has(id)) erreur(ou + '.effets', 'état inconnu « ' + citer(id) + ' »');
          else effets.push({ rang: rangs.get(id), f: suivie(ev.effets[id], ou + '.effets.' + id, undefined, code.ponctuels) });
        });
        code.evenements.push({ nom: ev.nom, si: si, effets: effets });
      });
    }

    var mesures = new Set();
    var sansTemps = new Set(connus);              // l’équilibre peut lire l’état, celui du dernier changement de réglage
    sansTemps.delete('t');
    chaque('mesures', 30, function (m, ou) {
      identifiant(m.id, ou + '.id', mesures);
      texte(m.symbole, ou + '.symbole');
      texte(m.nom, ou + '.nom');
      texte(m.unite, ou + '.unite', true);
      if (!Number.isInteger(m.decimales) || m.decimales < 0 || m.decimales > 10) {
        erreur(ou + '.decimales', 'entier de 0 à 10 attendu');
      }
      var mesure = { id: m.id, f: suivie(m.expr, ou + '.expr'), equilibre: null, equilibreDe: new Set() };
      if (m.equilibre !== undefined && m.equilibre !== null) {
        mesure.equilibre = suivie(m.equilibre, ou + '.equilibre', sansTemps, mesure.equilibreDe);
      }
      code.mesures.push(mesure);
    });
    liste(donnees.courbes, 'courbes', 30).forEach(function (id, i) {
      if (!mesures.has(id)) erreur('courbes[' + i + ']', 'mesure inconnue « ' + citer(id) + ' »');
    });

    // --- Scène ---
    function point(v, ou) {
      if (!Array.isArray(v) || v.length !== 3) {
        erreur(ou, 'trois formules attendues');
        return function () { return [NaN, NaN, NaN]; };
      }
      var f = v.map(function (c, i) { return expr(c, ou + '[' + i + ']'); });
      return function (s) { return [f[0](s), f[1](s), f[2](s)]; };
    }
    function couleur(v, ou) {
      if (typeof v !== 'string' || !COULEUR.test(v)) erreur(ou, 'couleur « #rrggbb » attendue');
    }
    function dureeEcran(v, ou) {
      if (!estNombre(v) || v <= 0 || v / k > ECRAN_MAX) {
        erreur(ou, 'durée positive d’au plus ' + ECRAN_MAX + ' s d’écran attendue');
      }
      return v / k;
    }
    function constante(x) { return function () { return x; }; }

    // Renvoie la fonction qui donne la valeur du champ, ou null s'il est absent.
    function champ(genre, v, ou) {
      var facultatif = genre.slice(-1) === '?';
      if (facultatif && v === undefined) {
        return genre === 'angle?' ? constante(0) : genre === 'spires?' ? constante(10) : null;
      }
      switch (genre) {
        case 'point': return point(v, ou);
        case 'expr':
        case 'angle?': return expr(v, ou);
        case 'part?':
          var part = expr(v, ou);
          return function (s) { return Math.min(1, Math.max(0, part(s))); };
        case 'couleur?': couleur(v, ou); return constante(v);
        case 'texte?': texte(v, ou, true); return constante(v);
        case 'spires?':
          if (!Number.isInteger(v) || v < 1 || v > 100) erreur(ou, 'entier de 1 à 100 attendu');
          return constante(v);
        case 'duree': return constante(dureeEcran(v, ou));
      }
    }

    chaque('objets', 60, function (objet, ou) {
      var champs = typeof objet.type === 'string' ? OBJETS[objet.type] : undefined;
      if (!champs) {
        erreur(ou + '.type', 'type inconnu « ' + citer(objet.type) + ' »');
        return;
      }
      var lus = [];
      Object.keys(champs).forEach(function (nom) {
        var f = champ(champs[nom], objet[nom], ou + '.' + nom);
        if (f) lus.push([nom, f]);
      });
      code.objets.push({ type: objet.type, champs: lus });
    });

    chaque('vecteurs', 30, function (v, ou) {
      texte(v.etiquette, ou + '.etiquette');
      texte(v.nom, ou + '.nom');
      couleur(v.couleur, ou + '.couleur');
      texte(v.unite, ou + '.unite', true);
      code.vecteurs.push({
        etiquette: v.etiquette, nom: v.nom, couleur: v.couleur, unite: v.unite,
        origine: point(v.origine, ou + '.origine'),
        composantes: point(v.composantes, ou + '.composantes')
      });
    });

    chaque('vues', 10, function (vue, ou) {
      texte(vue.nom, ou + '.nom');
      var d = vue.direction;
      if (!Array.isArray(d) || d.length !== 3 || !d.every(estNombre) || !(Math.hypot(d[0], d[1], d[2]) > 0)) {
        erreur(ou + '.direction', 'trois nombres non tous nuls attendus');
      }
    });
    if (Array.isArray(donnees.vues) && donnees.vues.length === 0) erreur('vues', 'au moins une vue attendue');

    // --- Vérifications ---
    function imposes(v, ou, ids, accepte, attendu) {
      if (v === undefined) return;
      var noms = estObjet(v) ? Object.keys(v) : null;
      if (!noms || noms.length > 30) {
        erreur(ou, 'objet « réglage : valeur » attendu');
        return;
      }
      noms.forEach(function (id) {
        if (!ids.has(id)) erreur(ou, 'réglage inconnu « ' + citer(id) + ' »');
        else if (!accepte(v[id])) erreur(ou + '.' + id, attendu);
      });
    }
    var totalVerifications = 0;
    chaque('verifications', 20, function (v, ou) {
      texte(v.nom, ou + '.nom');
      if (!mesures.has(v.mesure)) erreur(ou + '.mesure', 'mesure inconnue « ' + citer(v.mesure) + ' »');
      if (!estNombre(v.tolerance) || v.tolerance < 0) erreur(ou + '.tolerance', 'nombre positif ou nul attendu');
      imposes(v.parametres, ou + '.parametres', reglages, estNombre, 'nombre attendu');
      imposes(v.options, ou + '.options', options,
        function (x) { return typeof x === 'boolean' || x === 0 || x === 1; }, 'vrai ou faux attendu');
      if (v.type === 'conservation') {
        totalVerifications += dureeEcran(v.duree, ou + '.duree') || 0;
      } else if (v.type === 'valeur') {
        totalVerifications += dureeEcran(v.instant, ou + '.instant') || 0;
        nombre(v.attendu, ou + '.attendu');
      } else {
        erreur(ou + '.type', 'type inconnu « ' + citer(v.type) + ' »');
      }
    });

    if (totalVerifications > VERIFICATIONS_MAX * (1 + 1e-9)) {
      erreur('verifications', 'durée totale de ' + Math.round(totalVerifications) +
        ' s d’écran, ' + VERIFICATIONS_MAX + ' au maximum');
    }

    return { erreurs: erreurs, code: code };
  }

  // Comme analyser, mais ne lève jamais : des données pièges donnent un message.
  function lire(donnees) {
    try {
      return analyser(donnees);
    } catch (e) {
      return { erreurs: ['fiche : données illisibles'], code: null };
    }
  }

  // Contrôle d'une fiche neuve. Labo.compiler ouvre aussi une ancienne fiche sans vérification.
  Labo.controlerDonnees = function (donnees) {
    var erreurs = lire(donnees).erreurs;
    if (estObjet(donnees) && Array.isArray(donnees.verifications) && !donnees.verifications.length) {
      erreurs.push('verifications : au moins une vérification attendue');
    }
    return erreurs;
  };

  // « Énoncé n° 2 » -> « enonce-n-2 »
  function identifiantFiche(titre) {
    return titre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').slice(0, 80).replace(/^-+|-+$/g, '') || 'animation';
  }

  // Fabrique les fonctions de la fiche à partir des formules compilées.
  function construire(donnees, code) {
    var k = code.k;                   // secondes réelles par seconde d'écran
    var variables = Object.create(null);
    code.constantes.forEach(function (c) { variables[c.id] = c.f(variables); });

    // Dernier état calculé. La dérivée, les conditions, les arrêts et les mesures demandent
    // souvent le même : les intermédiaires ne sont alors évalués qu’une fois.
    var cle = null;
    var reglages = donnees.parametres.map(function (par) { return par.id; });
    var cases = donnees.options.map(function (option) { return option.id; });

    // Valeurs des variables pour un état. Sans état (y nul) : départ et équilibre.
    // tau est le temps d'écran du moteur ; « t » est en vraies secondes.
    function portee(y, p, o, tau) {
      var valeurs = null;
      if (y) {
        // Comparaison par valeur : p, o et y peuvent être modifiés sur place.
        valeurs = [tau || 0].concat(y,
          reglages.map(function (id) { return p[id]; }),
          cases.map(function (id) { return o && o[id] ? 1 : 0; }));
        if (cle && cle.length === valeurs.length &&
            valeurs.every(function (v, i) { return Object.is(v, cle[i]); })) return variables;
      }
      cle = null;
      variables.t = k * (tau || 0);
      donnees.parametres.forEach(function (par) { variables[par.id] = p[par.id]; });
      donnees.options.forEach(function (option) {
        variables[option.id] = o && o[option.id] ? 1 : 0;
      });
      if (y) code.etat.forEach(function (e, i) { variables[e.id] = y[i]; });
      code.intermediaires.forEach(function (x) {
        if (y || x.fixe) variables[x.id] = x.f(variables);
      });
      cle = valeurs;
      return variables;
    }

    function vrai(x) { return x !== 0 && !Number.isNaN(x); }
    var traces = code.objets.filter(function (objet) { return objet.type === 'trajectoire'; }).map(function (objet) {
      return objet.champs.find(function (c) { return c[0] === 'point'; })[1];
    });

    // Que devient le mouvement en cours quand ce réglage ou cette option change ?
    // « suite » : il continue de là où il est, avec la nouvelle valeur ;
    // « depart » : la valeur ne compte qu’au départ ou à un choc, le mouvement est recalculé et montré au même instant ;
    // « image » : rien n’est à calculer.
    function agit(id) {
      if (donnees.options.some(function (x) { return x.id === id && x.redemarre; })) return 'depart';
      if (code.continus.has(id)) return 'suite';
      if (code.relances.has(id) || code.ponctuels.has(id)) return 'depart';
      return code.calculs.has(id) ? 'suite' : 'image';
    }

    var fiche = {
      id: identifiantFiche(donnees.titre),
      titre: donnees.titre,
      chapitre: donnees.chapitre,
      source: { cours: donnees.chapitre, page: null, extrait: null },
      donnees: donnees,
      parametres: donnees.parametres,
      options: donnees.options,
      equations: donnees.equations,
      hypotheses: donnees.hypotheses,
      courbes: donnees.courbes,

      agit: agit,
      // Valeur que le calcul prend pour ce réglage : la sienne, sauf si une option ou un autre la remplace.
      valeurUtilisee: function (id, p, o) {
        return code.utilises.has(id) ? code.utilises.get(id)(portee(null, p, o, 0)) : p[id];
      },

      etatInitial: function (p, o) {
        var s = portee(null, p, o, 0);
        return code.etat.map(function (e) { return e.depart(s); });
      },
      derivee: function (tau, y, p, o) {
        var s = portee(y, p, o, tau);
        return code.etat.map(function (e) { return k * e.derivee(s); });
      },
      limite: function (y, p, o, tau) {
        var s = portee(y, p, o, tau);
        var arret = code.arrets.find(function (a) { return vrai(a.si(s)); });
        return arret ? arret.message : null;
      },
      evenements: code.evenements.map(function (ev) {
        return {
          nom: ev.nom,
          condition: function (y, p, o, tau) { return vrai(ev.si(portee(y, p, o, tau))); },
          // Toutes les valeurs sont calculées sur l'état d'avant, puis appliquées.
          effet: function (y, p, o, tau) {
            var s = portee(y, p, o, tau);
            var valeurs = ev.effets.map(function (effet) { return effet.f(s); });
            var suite = y.slice();
            ev.effets.forEach(function (effet, i) {
              suite[effet.rang] = valeurs[i];
            });
            return suite;
          }
        };
      }),

      mesures: donnees.mesures.map(function (m, i) {
        var lue = code.mesures[i];
        var mesure = {
          id: m.id, symbole: m.symbole, nom: m.nom, unite: m.unite, decimales: m.decimales,
          calcule: function (y, p, o, tau) { return lue.f(portee(y, p, o, tau)); }
        };
        if (lue.equilibre) {
          // morceau, facultatif : {y, origine: {p, o}}, l’état au dernier changement de réglage et les réglages du départ.
          // Une formule écrite avec une valeur de départ (« r0 ») n’est plus vraie si un réglage dont le départ dépendait
          // a changé en route : pas d’équilibre alors, plutôt qu’un faux.
          var duDepart = Array.from(lue.equilibreDe).some(function (id) { return agit(id) === 'depart' && code.relances.has(id); });
          mesure.equilibre = function (p, o, morceau) {
            var origine = morceau && morceau.origine;
            if (duDepart && origine && Array.from(code.relances).some(function (id) {
              return id in p ? p[id] !== origine.p[id] : !!(o && o[id]) !== !!origine.o[id];
            })) return NaN;
            var y = morceau && morceau.y && morceau.y.length ? morceau.y : fiche.etatInitial(p, o);
            return lue.equilibre(portee(y, p, o, 0));
          };
        }
        return mesure;
      }),

      verifications: donnees.verifications.map(function (v) {
        var suite = {
          nom: v.nom, type: v.type, mesure: v.mesure, tolerance: v.tolerance,
          p: v.parametres, o: v.options
        };
        if (v.type === 'conservation') suite.duree = v.duree / k;
        else {
          suite.instant = v.instant / k;
          suite.attendu = v.attendu;
        }
        return suite;
      }),

      // Tout ce que la scène dessine : des nombres, en mètres réels.
      positions: function (y, p, o, tau) {
        var s = portee(y, p, o, tau);
        return {
          objets: code.objets.map(function (objet) {
            var sortie = { type: objet.type };
            objet.champs.forEach(function (c) { sortie[c[0]] = c[1](s); });
            return sortie;
          }),
          vecteurs: code.vecteurs.map(function (v) {
            return {
              etiquette: v.etiquette, nom: v.nom, couleur: v.couleur, unite: v.unite,
              origine: v.origine(s), composantes: v.composantes(s)
            };
          })
        };
      },
      // Le point suivi par chaque objet « trajectoire », dans l'ordre de la fiche.
      traces: function (y, p, o, tau) {
        var s = portee(y, p, o, tau);
        return traces.map(function (point) { return point(s); });
      },
      // Durée d'écran de la plus longue trace ; 0 sans trace.
      dureeTraces: donnees.objets.reduce(function (max, objet) {
        return objet.type === 'trajectoire' ? Math.max(max, objet.duree / k) : max;
      }, 0),
      // Remplacée par la scène 3D.
      construireScene: function () { return { maj: function () {} }; }
    };

    var etendue = Labo.etendue(fiche);
    fiche.vues = donnees.vues.map(function (vue) {
      var cadre = Labo.cadrer(etendue, vue.direction, 42, 16 / 9);
      return { nom: vue.nom, direction: vue.direction, position: cadre.position, cible: cadre.cible };
    });
    return fiche;
  }

  Labo.compiler = function (donnees) {
    var lu = lire(donnees);
    if (lu.erreurs.length > 0) {
      var refus = new Error('Fiche refusée : ' + lu.erreurs.join(' ; '));
      refus.erreurs = lu.erreurs;
      throw refus;
    }
    return construire(donnees, lu.code);
  };

  // --- Étendue ---

  // Coins opposés de la boîte occupée par un objet dessiné.
  function points(objet) {
    function autour(c, d) {
      return [[c[0] - d[0], c[1] - d[1], c[2] - d[2]], [c[0] + d[0], c[1] + d[1], c[2] + d[2]]];
    }
    function cube(c, r) { return autour(c, [r, r, r]); }
    switch (objet.type) {
      case 'sol': return [];
      case 'bille':
      case 'poulie': return cube(objet.centre, Math.abs(objet.rayon));
      case 'bloc':
        var c = Math.abs(Math.cos(objet.rotationZ)), s = Math.abs(Math.sin(objet.rotationZ));
        var t = objet.taille.map(function (x) { return Math.abs(x) / 2; });
        return autour(objet.centre, [c * t[0] + s * t[1], s * t[0] + c * t[1], t[2]]);
      case 'cylindre':
        var n = Math.hypot(objet.axe[0], objet.axe[1], objet.axe[2]) || 1;
        return autour(objet.centre, objet.axe.map(function (a) {
          var u = a / n;
          return Math.abs(u) * Math.abs(objet.longueur) / 2 +
            Math.abs(objet.rayon) * Math.sqrt(Math.max(0, 1 - u * u));
        }));
      case 'anneau':
        var norme = Math.hypot(objet.axe[0], objet.axe[1], objet.axe[2]) || 1;
        return autour(objet.centre, objet.axe.map(function (a) {
          return Math.abs(objet.rayon) * Math.sqrt(Math.max(0, 1 - Math.pow(a / norme, 2)));
        }));
      case 'plan_incline':
        var bout = [objet.bas[0] + objet.longueur * Math.cos(objet.angle),
          objet.bas[1] + objet.longueur * Math.sin(objet.angle), objet.bas[2]];
        var demi = [0, 0, Math.abs(objet.largeur) / 2];
        return autour(objet.bas, demi).concat(autour(bout, demi));
      case 'trajectoire': return [objet.point];
      case 'reservoir': return [objet.centre];
      default:                        // fil, tige, repere, ressort, support
        var r = Math.abs(objet.rayon || 0);
        return cube(objet.de, r).concat(cube(objet.a, r));
    }
  }

  // Boîte {min, max} du mouvement sur les 10 premières secondes d'écran, sol exclu.
  // p et o : réglages à mesurer, ceux de départ s’ils manquent.
  // Au-delà du temps de calcul accordé, la boîte partielle est gardée.
  Labo.etendue = function (fiche, p, o) {
    var min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    var reglages = Labo.valeursParDefaut(fiche);
    var moteur = new Labo.Moteur(fiche, Object.assign(reglages.p, p), Object.assign(reglages.o, o));

    function noter() {
      if (moteur.y.length !== fiche.donnees.etat.length) return;
      fiche.positions(moteur.y, moteur.p, moteur.o, moteur.t).objets.forEach(function (objet) {
        points(objet).forEach(function (point) {
          if (!point.every(Number.isFinite)) return;
          point.forEach(function (x, a) {
            min[a] = Math.min(min[a], x);
            max[a] = Math.max(max[a], x);
          });
        });
      });
    }

    noter();
    var debut = performance.now(), duree = 0;
    for (var i = 0; duree < 10 - 1e-9 && moteur.arret === null && performance.now() - debut < ETENDUE_MS; i++) {
      // Entre 5 et 15 ms, sans jamais se répéter : une période courte ne passe pas entre.
      var pas = Math.min(0.005 + 0.01 * (i * NOMBRE_OR % 1), 10 - duree);
      moteur.avancer(pas);
      duree += pas;
      noter();
    }
    // Rien à voir : boîte d'un mètre autour de l'origine.
    if (min[0] > max[0]) return { min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] };
    return { min: min, max: max };
  };
})(window.Labo = window.Labo || {});
