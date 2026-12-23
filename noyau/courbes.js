// Nombres écrits à la française et courbes en direct.
(function (Labo) {
  'use strict';

  var PETIT = 0.001, GRAND = 100000;   // au-delà, notation avec puissance de 10
  var EXPOSANTS = '⁰¹²³⁴⁵⁶⁷⁸⁹';

  function scientifique(nombre, echelle) {
    return Math.abs(nombre) > GRAND || echelle < PETIT;
  }

  // 0.63 -> « 0,630 » ; 1.2e-7 -> « 1,2 × 10⁻⁷ ».
  // « echelle » (facultatif) : plus grande valeur habituelle de la grandeur. Une mesure de
  // l'ordre de 1 (ou de 10⁶) qui passe près de zéro garde ainsi la même écriture.
  Labo.formater = function (nombre, decimales, echelle) {
    if (!Number.isFinite(nombre)) return '–';
    var absolu = Math.abs(nombre), puissance = '', chiffres;
    if (nombre === 0 && echelle > 0 && echelle < PETIT) return '0';
    if (absolu > 0 && (echelle > GRAND || scientifique(nombre, Math.max(absolu, echelle || 0)))) {
      var parties = absolu.toExponential(decimales).split('e');
      var exposant = Number(parties[1]);
      chiffres = parties[0];
      if (exposant !== 0) puissance = ' × 10' + (exposant < 0 ? '⁻' : '') +
        String(Math.abs(exposant)).replace(/\d/g, function (c) { return EXPOSANTS[c]; });
    } else {
      chiffres = absolu.toFixed(decimales);
    }
    var morceaux = chiffres.split('.');
    morceaux[0] = morceaux[0].replace(/\B(?=(\d{3})+$)/g, '\u202f');
    // Une valeur arrondie à zéro n'a pas de signe.
    return (nombre < 0 && /[1-9]/.test(chiffres) ? '−' : '') + morceaux.join(',') + puissance;
  };

  function ordre(x) { return Math.floor(Math.log10(x) + 1e-9); }

  // Rang du dernier chiffre utile de x : -2 pour 0,05, -20 pour 1,6e-19, 27 pour 1,989e30.
  // Au plus 12 chiffres : au-delà, c'est un arrondi de calcul (1/3).
  Labo.dernierRang = function (x) {
    if (x === 0) return Infinity;
    var chiffres = 0, arrondi = Number(x.toPrecision(12));
    while (Number(x.toExponential(chiffres)) !== arrondi && chiffres < 11) chiffres++;
    return Number(x.toExponential(chiffres).split('e')[1]) - chiffres;
  };

  // Écrit un nombre avec juste assez de chiffres pour distinguer deux valeurs séparées de « pas »,
  // une puissance de 10 multipliée par 1, 2 ou 5.
  Labo.formaterAuPas = function (nombre, pas, echelle) {
    var absolu = Math.abs(nombre), puissances = absolu > 0 && scientifique(nombre, Math.max(absolu, echelle || 0));
    var decimales = puissances ? ordre(absolu) - ordre(pas) : -ordre(pas);
    // Seule une valeur elle-même très grande prend une puissance de 10 : « 50 000 » sur 0 à 200 000.
    return Labo.formater(nombre, Math.min(12, Math.max(0, decimales)), Math.min(echelle || 0, GRAND));
  };

  // Lit un nombre tapé par l'élève, ou écrit par Labo.formater : « 1,5 », « 1,6e-19 », « 1,60 × 10⁻¹⁹ ».
  // L'unité peut suivre. Un espace n'est accepté dans un nombre qu'entre des groupes de trois chiffres :
  // « 12 345 », mais pas « 1 2 ». Renvoie NaN pour tout autre texte.
  Labo.lireNombre = function (texte, unite) {
    function serrer(s) { return String(s || '').replace(/\s/g, '').replace(/[−–]/g, '-'); }
    var brut = String(texte || '').trim(), u = serrer(unite);
    if (u && serrer(brut).endsWith(u)) {
      var debut = brut.length;
      while (serrer(brut.slice(debut)) !== u) debut--;
      brut = brut.slice(0, debut);
    }
    brut = brut.replace(/(?<!\d\s*|[.,]\s*)\d{1,3}(?:\s\d{3})+(?!\s*\d)/g, serrer);
    if (/\d\s+[\d.,]|[.,]\s+\d/.test(brut)) return NaN;
    var s = serrer(brut);
    s = s.replace(/[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, function (e) {
      return '^' + e.replace(/./g, function (c) { return c === '⁻' ? '-' : EXPOSANTS.indexOf(c); });
    });
    var m = /^([+-]?)(\d+[.,]?\d*|[.,]\d+)(?:e([+-]?\d+)|[x×*·]10\^?([+-]?\d+))?$/i.exec(s);
    if (m) return Number(m[1] + m[2].replace(',', '.') + 'e' + (m[3] || m[4] || 0));
    m = /^([+-]?)10\^([+-]?\d+)$/.exec(s);
    return m ? Number(m[1] + '1e' + m[2]) : NaN;
  };

  // Graduation ronde (1, 2 ou 5 fois une puissance de 10) au moins égale à x.
  function rond(x) {
    var p = Math.pow(10, ordre(x)), m = x / p - 1e-9;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
  }

  // --- Courbe ---

  var ACCENT = '#1d5c9e', ENCRE = '#55616e', TRAIT = '#dfe4ea', POLICE = '12px "Segoe UI", system-ui, sans-serif';
  var BAS = 18, HAUT = 8, DROITE = 8;  // px autour du tracé
  var FENETRES = [0.2, 0.5, 1];        // parts de « duree » montrées au début du mouvement

  // options : duree montrée (s d'écran), decimales de la mesure, couleur, et, pour l'axe du temps,
  // facteur (unités de temps par seconde d'écran) et uniteTemps.
  // ajouter() et vider() ne dessinent pas : appeler dessiner() une fois par image.
  Labo.Courbe = function (canvas, options) {
    var o = Object.assign({ decimales: 2, facteur: 1, uniteTemps: 's' }, options);
    o.couleur = o.couleur || ACCENT;
    this.canvas = canvas;
    this.options = o;
    this.points = [];                  // [t, v]
    this.equilibre = null;             // valeur tracée en pointillé, ou null
    this.largeur = 0;
    this._change = true;
    var courbe = this;
    this._observateur = new ResizeObserver(function () { courbe._mesurer(); });
    this._observateur.observe(canvas);
  };

  Labo.Courbe.prototype.ajouter = function (t, v) {
    if (!Number.isFinite(v)) return;
    this.points.push([t, v]);
    while (this.points[0][0] < t - this.options.duree) this.points.shift();
    this._change = true;
  };

  Labo.Courbe.prototype.vider = function () {
    this.points = [];
    this._change = true;
  };

  Labo.Courbe.prototype.placerEquilibre = function (v) {
    if (v !== this.equilibre) this._change = true;
    this.equilibre = v;
  };

  Labo.Courbe.prototype.detruire = function () { this._observateur.disconnect(); };

  Labo.Courbe.prototype._mesurer = function () {
    var densite = window.devicePixelRatio || 1;
    this.largeur = this.canvas.clientWidth;
    this.hauteur = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.largeur * densite);
    this.canvas.height = Math.round(this.hauteur * densite);
    this._change = true;
  };

  // Bornes et graduation de l'axe vertical, équilibre compris.
  Labo.Courbe.prototype.echelle = function () {
    var min = Infinity, max = -Infinity;
    this.points.forEach(function (p) {
      min = Math.min(min, p[1]);
      max = Math.max(max, p[1]);
    });
    if (Number.isFinite(this.equilibre)) {
      min = Math.min(min, this.equilibre);
      max = Math.max(max, this.equilibre);
    }
    if (min > max) return { min: 0, max: 1, pas: 1 };
    // Une grandeur constante reste une ligne droite : le bruit de calcul n'est pas grossi.
    var taille = Math.max(Math.abs(min), Math.abs(max));
    var dernierChiffre = Math.pow(10, -this.options.decimales + (taille > 0 && taille < PETIT ? ordre(taille) : 0));
    var hauteur = Math.max(max - min, 0.04 * taille, 4 * dernierChiffre), milieu = (min + max) / 2;
    if (hauteur > max - min) {
      min = milieu - hauteur / 2;
      max = milieu + hauteur / 2;
    }
    var pas = rond(hauteur / 2.5);
    return { min: Math.floor(min / pas + 1e-6) * pas, max: Math.ceil(max / pas - 1e-6) * pas, pas: pas };
  };

  Labo.Courbe.prototype.dessiner = function () {
    if (!this.largeur) this._mesurer();
    if (!this._change || !this.largeur) return;
    this._change = false;
    var c = this.canvas.getContext('2d'), densite = this.canvas.width / this.largeur;
    var o = this.options, points = this.points, largeur = this.largeur, hauteur = this.hauteur;
    c.setTransform(densite, 0, 0, densite, 0, 0);
    c.clearRect(0, 0, largeur, hauteur);
    c.font = POLICE;
    c.lineWidth = 1;

    // Axe vertical : la marge suit la plus longue graduation.
    var e = this.echelle(), taille = Math.max(Math.abs(e.min), Math.abs(e.max)), graduations = [];
    for (var i = 0; i <= Math.round((e.max - e.min) / e.pas); i++) {
      var v = e.min + i * e.pas;
      if (Math.abs(v) < e.pas / 1e6) v = 0;
      graduations.push({ v: v, texte: Labo.formaterAuPas(v, e.pas, taille) });
    }
    var gauche = 6 + Math.max.apply(null, graduations.map(function (g) { return c.measureText(g.texte).width; }));
    var bas = hauteur - BAS;
    function y(v) { return bas - (v - e.min) / (e.max - e.min) * (bas - HAUT); }
    c.textAlign = 'right';
    c.textBaseline = 'middle';
    graduations.forEach(function (g) {
      var h = Math.round(y(g.v)) + 0.5;
      c.strokeStyle = TRAIT;
      c.beginPath();
      c.moveTo(gauche, h);
      c.lineTo(largeur - DROITE, h);
      c.stroke();
      c.fillStyle = ENCRE;
      c.fillText(g.texte, gauche - 6, h);
    });

    // Axe du temps : la fenêtre s'élargit au début du mouvement, puis glisse.
    var fin = points.length ? points[points.length - 1][0] : 0;
    var montre = o.duree * FENETRES.find(function (f) { return f === 1 || fin <= o.duree * f; });
    var debut = Math.max(0, fin - montre);
    function x(t) { return gauche + (t - debut) / montre * (largeur - DROITE - gauche); }
    var pasTemps = rond(montre * o.facteur / 4);
    var dernier = Math.floor((debut + montre) * o.facteur / pasTemps + 1e-6);
    c.textBaseline = 'alphabetic';
    c.textAlign = 'center';
    c.fillStyle = ENCRE;
    for (var n = Math.ceil(debut * o.facteur / pasTemps - 1e-6); n <= dernier; n++) {
      var texte = Labo.formaterAuPas(n * pasTemps, pasTemps, (debut + montre) * o.facteur) +
        (n === dernier ? '\u00a0' + o.uniteTemps : '');
      var demi = c.measureText(texte).width / 2, centre = x(n * pasTemps / o.facteur);
      c.fillText(texte, Math.min(Math.max(centre, gauche + (n === 0 ? 0 : demi)), largeur - demi), hauteur - 4);
    }

    if (Number.isFinite(this.equilibre)) {
      var hauteurEq = y(this.equilibre);
      c.strokeStyle = ENCRE;
      c.setLineDash([4, 4]);
      c.beginPath();
      c.moveTo(gauche, hauteurEq);
      c.lineTo(largeur - DROITE, hauteurEq);
      c.stroke();
      c.setLineDash([]);
    }

    if (points.length) {
      c.strokeStyle = c.fillStyle = o.couleur;
      c.lineWidth = 2;
      c.lineJoin = 'round';
      c.beginPath();
      points.forEach(function (p, i) { c[i ? 'lineTo' : 'moveTo'](x(p[0]), y(p[1])); });
      c.stroke();
      c.beginPath();
      c.arc(x(fin), y(points[points.length - 1][1]), 3.5, 0, 2 * Math.PI);
      c.fill();
    }
  };
})(window.Labo = window.Labo || {});
