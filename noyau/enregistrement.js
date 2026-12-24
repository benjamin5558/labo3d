// Le mouvement calculé d'avance. L'image, les mesures et les courbes lisent toutes cet enregistrement.
// Un état complet du moteur est gardé toutes les INTERVALLE étapes de calcul. Entre deux, rien n'est
// interpolé : le moteur repart de l'état gardé et refait les quelques étapes qui manquent. Ce qui est
// montré est donc toujours ce que le moteur calcule, au bit près.
(function (Labo) {
  'use strict';

  var INTERVALLE = 10;         // étapes (ms d'écran) entre deux états gardés
  var PASSE = 60000;           // étapes de passé gardées quand le mouvement ne s'arrête pas
  var POINTS_MAX = 12000;      // borne la mémoire, même avec beaucoup de chocs
  var TRACE_MAX = 250;         // points pour redessiner une trace
  var ECART_PERIODE = 0.03;    // part de l'amplitude : en dessous, le mouvement est revenu au même point

  // points : [{n, y, vrai, memoire, valeurs, morceau}], par n croissant. n : étape de calcul ;
  //   valeurs : les mesures, dans l'ordre de la fiche.
  // morceaux : [{n, p, o, geste, y, origine}], les réglages en vigueur à partir de l’étape n ; y : l’état à cet instant ;
  //   origine : {p, o} du départ ; geste : celui de l'élève qui les a posés.
  // fantome : {points, evenements} de l'ancienne suite, tant que la nouvelle ne l'a pas remplacée, ou null.
  // evenements : [{t, n, nom}]. fin : dernière étape calculée. arret : message, ou null.
  // vifs : changements de réglage faits en route. version : change quand du calculé est remplacé.
  Labo.Enregistrement = function (fiche, p, o) {
    this.fiche = fiche;
    this.version = 0;
    this._calcul = new Labo.Moteur(fiche, p, o);
    this._sonde = new Labo.Moteur(fiche, Object.assign({}, p), Object.assign({}, o));
    this._declenches = [];
    var e = this;
    this._calcul.surEvenement = function (i, t) { e._declenches.push({ t: t, nom: fiche.evenements[i].nom || '' }); };
    this.recommencer(p, o);
  };
  var proto = Labo.Enregistrement.prototype;

  proto.recommencer = function (p, o) {
    this.version++;
    this.vifs = 0;
    this.fantome = null;
    this.origine = { p: Object.assign({}, p), o: Object.assign({}, o) };
    this.morceaux = [{ n: 0, p: Object.assign({}, p), o: Object.assign({}, o), origine: this.origine }];
    this.points = [];
    this.evenements = [];
    this._bornes = [];
    this._regler();
    this._calcul.redemarrer();
    this.morceaux[0].y = this._calcul.y.slice();
    this._declenches.length = 0;
    this._constater();
    this._garder(this._calcul.instantane());
  };

  proto._regler = function () {
    var m = this.morceaux[this.morceaux.length - 1];
    this._calcul.p = m.p;
    this._calcul.o = m.o;
  };
  proto._constater = function () {
    this.fin = this._calcul.etape();
    this.arret = this._calcul.arret;
    this.defaut = this._calcul.defaut;
  };

  function mesurer(fiche, y, morceau, n) {
    return Float64Array.from(fiche.mesures, function (m) {
      try { return m.calcule(y, morceau.p, morceau.o, n * Labo.PAS); } catch (erreur) { return NaN; }
    });
  }
  proto._garder = function (instantane, morceau) {
    instantane.morceau = morceau || this.morceaux[this.morceaux.length - 1];
    instantane.valeurs = mesurer(this.fiche, instantane.y, instantane.morceau, instantane.n);
    this.points.push(instantane);
  };
  function dernier(liste) { return liste[liste.length - 1]; }

  // Calcule jusqu'à l'étape « jusqua », au plus pendant « budgetMs » s'il est donné.
  // Renvoie vrai quand il n'y a plus rien à calculer jusque-là.
  proto.calculer = function (jusqua, budgetMs) {
    var debut = performance.now(), m = this._calcul;
    while (this.arret === null && this.fin < jusqua) {
      var avant = m.instantane();
      m.avancer(Labo.PAS);
      this._constater();
      var chocs = this._declenches.splice(0);
      for (var i = 0; i < chocs.length; i++) this.evenements.push({ t: chocs[i].t, n: avant.n + 1, nom: chocs[i].nom });
      // Un choc est encadré par deux états : la courbe y reste franche.
      if (chocs.length && dernier(this.points).n < avant.n) this._garder(avant);
      if (chocs.length || this.arret !== null || this.fin % INTERVALLE === 0) {
        if (dernier(this.points).n < this.fin) this._garder(m.instantane());
      }
      if (budgetMs !== undefined && performance.now() - debut >= budgetMs) break;
    }
    if (this.fantome && (this.arret !== null || this.fin >= dernier(this.fantome.points).n)) this.fantome = null;
    return this.arret !== null || this.fin >= jusqua;
  };

  Object.defineProperty(proto, 'premier', { get: function () { return this.points[0].n; } });

  // Rang du dernier état gardé à l'étape n ou avant.
  proto.rang = function (n) {
    var bas = 0, haut = this.points.length - 1;
    while (bas < haut) {
      var milieu = (bas + haut + 1) >> 1;
      if (this.points[milieu].n <= n) bas = milieu;
      else haut = milieu - 1;
    }
    return bas;
  };

  // Met « moteur » dans l'état de l'étape n, réglages de cet instant compris. Renvoie le morceau.
  proto.lire = function (moteur, n) {
    n = Math.max(this.premier, Math.min(n, this.fin));
    var point = this.points[this.rang(n)];
    Object.assign(moteur.p, point.morceau.p);
    Object.assign(moteur.o, point.morceau.o);
    moteur.restaurer(point);
    while (moteur.etape() < n && moteur.arret === null) moteur.avancer(Labo.PAS);
    if (n === this.fin && this.arret !== null) {
      moteur.arret = this.arret;
      moteur.defaut = this.defaut;
    }
    return point.morceau;
  };

  // Mesures à l'étape n, dans l'ordre de la fiche.
  proto.valeurs = function (n) {
    n = Math.max(this.premier, Math.min(n, this.fin));
    var point = this.points[this.rang(n)];
    if (point.n === n) return point.valeurs;
    this.lire(this._sonde, n);
    return mesurer(this.fiche, this._sonde.y, point.morceau, n);
  };

  // Les réglages changent à l'étape n : le passé reste, la suite est à recalculer. Renvoie le nouveau morceau.
  // geste : le même nombre pour tous les crans d'un curseur glissé.
  proto.changer = function (n, p, o, geste) {
    if (n <= 0) {
      this.recommencer(p, o);
      return this.morceaux[0];
    }
    n = Math.max(this.premier, Math.min(n, this.fin));
    this.lire(this._sonde, n);
    var depart = this._sonde.instantane();
    // Un curseur glissé en pause change plusieurs fois le même instant : seul le dernier compte.
    while (this.morceaux.length > 1 && dernier(this.morceaux).n >= n) this.morceaux.pop();
    var ancien = dernier(this.morceaux);
    var points = this.points, evenements = this.evenements, i = points.length, j = evenements.length;
    while (i && (points[i - 1].n > n || points[i - 1].morceau.n > ancien.n)) i--;
    while (j && evenements[j - 1].n > n) j--;
    var suite = { points: points.splice(i), evenements: evenements.splice(j) };
    // Pendant un glissement, la suite retirée n'est qu'un bout : c'est la dernière suite entière qui reste montrée.
    if (suite.points.length && dernier(suite.points).n > n &&
      (!this.fantome || dernier(suite.points).n >= dernier(this.fantome.points).n)) this.fantome = suite;
    if (!points.length || dernier(points).n < n) this._garder(Object.assign({}, depart), ancien);

    this.morceaux.push({ n: n, p: Object.assign({}, p), o: Object.assign({}, o), geste: geste,
      y: depart.y.slice(), origine: this.origine });
    this._regler();
    this._calcul.restaurer(depart);
    this._constater();
    this._garder(depart);
    this._bornes = [];
    this.vifs++;
    this.version++;
    return dernier(this.morceaux);
  };

  // Les réglages changés en route : [{n, avant, apres}], un par geste, à l'étape où il commence ; avant et apres
  // sont des morceaux. Un geste qui rend sa valeur au réglage ne compte pas.
  proto.changements = function () {
    var m = this.morceaux, liste = [];
    function pareil(a, b) { return Object.keys(b).every(function (id) { return a[id] === b[id]; }); }
    for (var i = 1; i < m.length; i++) {
      var avant = m[i - 1], n = m[i].n;
      while (i + 1 < m.length && m[i].geste !== undefined && m[i + 1].geste === m[i].geste) i++;
      // Le début de ce geste est oublié avec le passé : sa valeur d'avant n'est plus connue.
      if (avant.geste !== undefined && avant.geste === m[i].geste) continue;
      if (!pareil(avant.p, m[i].p) || !pareil(avant.o, m[i].o)) liste.push({ n: n, avant: avant, apres: m[i] });
    }
    return liste;
  };

  // Une option qui ne change que l'image vaut pour tout l'enregistrement.
  proto.partout = function (id, valeur) {
    this.morceaux.forEach(function (m) {
      if (id in m.p) m.p[id] = valeur;
      else m.o[id] = valeur;
    });
    this.points.forEach(function (point) { point.traces = null; });
  };

  // Oublie le trop vieux passé d'un mouvement montré à l'étape n.
  proto.oublier = function (n) {
    var i = this.rang(n - PASSE), trop = this.points.length - POINTS_MAX;
    i = Math.min(Math.max(i, trop), this.rang(n));
    if (i < 500) return;                         // par lots : retirer le début d'une liste coûte
    this.points.splice(0, i);
    this._bornes.forEach(function (b) { b.rang = Math.max(0, b.rang - i); });
    var premier = this.premier;
    while (this.morceaux.length > 1 && this.morceaux[1].n <= premier) this.morceaux.shift();
    this.evenements = this.evenements.filter(function (e) { return e.n >= premier; });
  };

  // Plus petite et plus grande valeur de la mesure j depuis le début, jusqu'à l'étape n au moins.
  proto.bornes = function (j, n) {
    var b = this._bornes[j] || (this._bornes[j] = { rang: 0, min: Infinity, max: -Infinity });
    for (; b.rang < this.points.length && this.points[b.rang].n <= n; b.rang++) {
      var v = this.points[b.rang].valeurs[j];
      if (!Number.isFinite(v)) continue;
      b.min = Math.min(b.min, v);
      b.max = Math.max(b.max, v);
    }
    return b;
  };

  // Les traces des objets jusqu'à l'étape n : [{t, points}], un point par objet « trajectoire ».
  proto.chemin = function (n) {
    var duree = this.fiche.dureeTraces, chemin = [];
    if (!duree) return chemin;
    var de = this.rang(n - duree / Labo.PAS), a = this.rang(n), pas = Math.ceil((a - de + 1) / TRACE_MAX);
    // Rangs multiples du pas : d'une image à l'autre, les mêmes points resservent.
    for (var i = Math.ceil(de / pas) * pas; i <= a; i += pas) {
      var point = this.points[i], t = point.n * Labo.PAS;
      if (!point.traces) point.traces = this.fiche.traces(point.y, point.morceau.p, point.morceau.o, t);
      chemin.push({ t: t, points: point.traces });
    }
    return chemin;
  };

  // Période du mouvement, en secondes d'écran, lue sur les grandeurs tracées ; null s'il ne se répète pas.
  // C'est le premier décalage qui superpose les courbes à elles-mêmes sur les premières « secondes », dont il
  // ne dépasse pas les deux tiers.
  proto.periode = function (secondes) {
    var total = Math.round(secondes / Labo.PAS);
    if (this.fin < total || this.premier > 0) return null;
    var suivies = this.points.filter(function (point, i, tous) {
      return point.n <= total && point.n % INTERVALLE === 0 && (!i || tous[i - 1].n < point.n);
    });
    var fiche = this.fiche, courbes = fiche.courbes.length ? fiche.courbes : fiche.mesures.map(function (m) { return m.id; });
    var series = [];
    courbes.forEach(function (id) {
      var j = fiche.mesures.findIndex(function (m) { return m.id === id; });
      var v = Float64Array.from(suivies, function (point) { return point.valeurs[j]; });
      var min = v.reduce(function (a, b) { return Math.min(a, b); }), max = v.reduce(function (a, b) { return Math.max(a, b); });
      // Presque constante : seul le bruit de calcul varierait.
      if (max - min > 1e-3 * Math.max(Math.abs(min), Math.abs(max))) series.push({ v: v, amplitude: max - min });
    });
    if (!series.length) return null;
    var nombre = suivies.length;
    // Le plus grand écart entre les courbes et elles-mêmes décalées ; « assez » : inutile de chercher plus grand.
    function ecart(decalage, assez) {
      var pire = 0;
      for (var s = 0; s < series.length; s++) {
        for (var i = 0; i + decalage < nombre; i++) {
          pire = Math.max(pire, Math.abs(series[s].v[i + decalage] - series[s].v[i]) / series[s].amplitude);
          if (pire > assez) return pire;
        }
      }
      return pire;
    }
    // Un tout petit décalage superpose toujours une courbe lisse : il faut d'abord s'en être éloigné.
    for (var d = 1, eloigne = false; d <= nombre * 2 / 3; d++) {
      if (!eloigne) eloigne = ecart(d, 0.3) > 0.3;
      else if (ecart(d, ECART_PERIODE) <= ECART_PERIODE) return d * INTERVALLE * Labo.PAS;
    }
    return null;
  };
})(window.Labo = window.Labo || {});
