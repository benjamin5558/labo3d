// Nombres écrits à la française et tracé des courbes.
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

  function jeton(nom) { return Labo.theme.jeton(nom); }       // couleur de style.css, celle du thème présent
  var DROITE = 8, HAUT = 8;            // px autour du tracé
  var PALE = 0.38;                     // la suite, pas encore parcourue
  var TRES_PALE = 0.15;                // l'ancienne suite, pendant qu'un réglage change
  var EQUILIBRE_MIN = 4;               // px : un équilibre plus bref n'est pas tracé
  var TRAITS_MIN = 5;                  // px entre deux traits d'événement
  var GLISSE_ECHELLE = 0.08;           // s : l'échelle rejoint sa nouvelle valeur en douceur

  // Bornes rondes et graduation d'un axe vertical qui montre de min à max.
  Labo.echelleCourbe = function (min, max, decimales) {
    if (!(min <= max)) return { min: 0, max: 1, pas: 1 };
    // Une grandeur constante reste une ligne droite : le bruit de calcul n'est pas grossi.
    var taille = Math.max(Math.abs(min), Math.abs(max));
    var dernierChiffre = Math.pow(10, -decimales + (taille > 0 && taille < PETIT ? ordre(taille) : 0));
    var hauteur = Math.max(max - min, 0.04 * taille, 4 * dernierChiffre), milieu = (min + max) / 2;
    if (hauteur > max - min) {
      min = milieu - hauteur / 2;
      max = milieu + hauteur / 2;
    }
    var pas = rond(hauteur / 2.5);
    return { min: Math.floor(min / pas + 1e-6) * pas, max: Math.ceil(max / pas - 1e-6) * pas, pas: pas };
  };

  // Dessine une ou deux grandeurs d'un enregistrement (Labo.Enregistrement) : la courbe entière pâle, la partie
  // parcourue en couleur, un trait pointillé à l'instant présent.
  // options : facteur (unités de temps par seconde d'écran), uniteTemps, grande (textes et graduations plus nombreux).
  // poser(etat) puis dessiner(dt), une fois par image. etat :
  //   series [{points, j, couleur}]  points de l'enregistrement, rang de la mesure
  //   version, fin                   changent quand les points changent
  //   fantome                        {points, evenements} de l'ancienne suite, ou null
  //   debut, duree, tete             fenêtre et instant présent, en secondes d'écran
  //   valeurs                        mesures à l'instant présent
  //   echelle                        de Labo.echelleCourbe
  //   marge                          px à gauche du tracé, ou rien ; voir marge()
  //   equilibres [{de, a, v}]        valeurs tracées en tirets, chacune entre deux instants
  //   evenements [{t, nom}]
  //   changements [{t}]              réglages changés en route
  //   lecture                        {t, valeurs} : instant survolé, ou null
  // dt : secondes depuis le dernier dessin ; rien : l'échelle change d'un coup.
  Labo.Courbe = function (canvas, options) {
    this.canvas = canvas;
    this.options = Object.assign({ facteur: 1, uniteTemps: 's', grande: false }, options);
    this.etat = null;
    this.bornes = null;                // échelle dessinée, qui rejoint etat.echelle
    this.largeur = this.hauteur = 0;
    this.traitsMontres = [];           // px
    this.nomsMontres = [];             // [{texte, t, gauche, droite, bas}]
    this.equilibresMontres = [];       // [{x1, x2, y}]
    this.changementsMontres = [];      // px
    this._dessine = '';
    var courbe = this;
    this._observateur = new ResizeObserver(function () { courbe._mesurer(); });
    this._observateur.observe(canvas);
  };
  var proto = Labo.Courbe.prototype;

  proto.detruire = function () { this._observateur.disconnect(); };
  proto.poser = function (etat) { this.etat = etat; };

  proto._mesurer = function () {
    var densite = window.devicePixelRatio || 1;
    this.largeur = this.canvas.clientWidth;
    this.hauteur = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.largeur * densite);
    this.canvas.height = Math.round(this.hauteur * densite);
    this._dessine = '';
  };
  proto._police = function () { return (this.options.grande ? 14 : 12) + 'px ' + jeton('police'); };

  function graduations(e) {
    var liste = [], taille = Math.max(Math.abs(e.min), Math.abs(e.max));
    for (var i = Math.ceil(e.min / e.pas - 1e-6); i * e.pas <= e.max + e.pas * 1e-6; i++) {
      liste.push({ v: i * e.pas, texte: Labo.formaterAuPas(i * e.pas, e.pas, taille) });
    }
    return liste;
  }
  // Largeur que demandent les nombres de l'axe. La même pour des courbes voisines : leurs instants s'alignent.
  proto.marge = function (echelle) {
    var c = this.canvas.getContext('2d');
    c.font = this._police();
    return 6 + Math.ceil(Math.max.apply(null, graduations(echelle).map(function (g) { return c.measureText(g.texte).width; })));
  };

  // Instant <-> abscisse, d'après le dernier dessin.
  proto.x = function (t) {
    return this._gauche + (t - this.etat.debut) / this.etat.duree * (this.largeur - DROITE - this._gauche);
  };
  proto.instant = function (x) {
    return this.etat.debut + Math.min(1, Math.max(0, (x - this._gauche) / (this.largeur - DROITE - this._gauche))) * this.etat.duree;
  };
  proto.y = function (v) {
    var b = this.bornes;
    return this._bas - (v - b.min) / (b.max - b.min) * (this._bas - this._haut);
  };

  // Un équilibre assez long pour se voir, sur une fenêtre de « duree » secondes.
  proto.equilibreVisible = function (e, duree) {
    var largeur = this.largeur - DROITE - (this._gauche || 0);
    return this.largeur === 0 || (e.a - e.de) / duree * largeur >= EQUILIBRE_MIN;
  };
  // Où mettre une bulle de l × h px qui parle de l'instant t : à côté du trait, du côté où il y a la place, sans cacher
  // un nom d'événement.
  proto.placerBulle = function (t, l, h) {
    var x = this.x(t), largeur = this.largeur, noms = this.nomsMontres;
    var cotes = [x + 8, x - 8 - l].filter(function (g) { return g >= 0 && g + l <= largeur; });
    if (!cotes.length) cotes = [Math.max(0, Math.min(x + 8, largeur - l))];
    function haut(g) {
      return noms.reduce(function (bas, n) { return g < n.droite + 2 && n.gauche - 2 < g + l ? Math.max(bas, n.bas) : bas; }, 0);
    }
    var libre = cotes.find(function (g) { return haut(g) === 0; }), gauche = libre === undefined ? cotes[0] : libre;
    return { gauche: gauche, haut: Math.max(0, Math.min(haut(gauche), this.hauteur - h)) };
  };

  proto._rejoindre = function (dt) {
    var vise = this.etat.echelle, b = this.bornes;
    // Une échelle bien plus petite est prise d'un coup : ses graduations seraient trop nombreuses sur l'ancienne.
    if (!b || dt === undefined || b.max - b.min > 4 * (vise.max - vise.min)) {
      this.bornes = { min: vise.min, max: vise.max, pas: vise.pas };
      return;
    }
    var f = 1 - Math.exp(-dt / GLISSE_ECHELLE), hauteur = vise.max - vise.min;
    b.pas = vise.pas;
    ['min', 'max'].forEach(function (cote) {
      b[cote] += (vise[cote] - b[cote]) * f;
      if (Math.abs(vise[cote] - b[cote]) < 0.002 * hauteur) b[cote] = vise[cote];
    });
  };

  proto.dessiner = function (dt) {
    if (!this.largeur) this._mesurer();
    if (!this.largeur || !this.etat) return;
    this._rejoindre(dt);
    var s = this.etat, b = this.bornes, l = s.lecture;
    var dessine = [Labo.theme.actuel(), s.version, s.fin, s.debut, s.duree, s.tete, s.marge, b.min, b.max, b.pas, l && l.t, s.evenements.length, !!s.fantome]
      .concat(s.series.map(function (serie) { return serie.j + serie.couleur; })).join();
    if (dessine === this._dessine) return;
    this._dessine = dessine;

    var ENCRE = jeton('gris'), GRILLE = jeton('grille'), FOND = jeton('carte');
    var c = this.canvas.getContext('2d'), densite = this.canvas.width / this.largeur, grande = this.options.grande, courbe = this;
    var largeur = this.largeur, hauteur = this.hauteur, droite = largeur - DROITE;
    c.setTransform(densite, 0, 0, densite, 0, 0);
    c.clearRect(0, 0, largeur, hauteur);
    c.font = this._police();
    c.lineWidth = 1;
    c.lineJoin = 'round';
    // Avec ceux de l'ancienne suite : le tracé ne change pas de hauteur pendant qu'un réglage est glissé.
    var noms = new Set(s.evenements.concat(s.fantome ? s.fantome.evenements : []).map(function (e) { return e.nom; })).size;
    var rangees = !noms ? 0 : noms > 1 && hauteur >= 130 ? 2 : 1, ligne = grande ? 17 : 14;
    this._haut = HAUT + rangees * ligne;
    this._bas = hauteur - (grande ? 24 : 18);
    this._gauche = s.marge || this.marge(s.echelle);
    var gauche = this._gauche, haut = this._haut, bas = this._bas;
    function trait(x1, y1, x2, y2, couleur, tirets) {
      c.strokeStyle = couleur;
      c.setLineDash(tirets || []);
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.stroke();
      c.setLineDash([]);
    }

    // --- Grille : tirets discrets, zéro plein ---
    c.textAlign = 'right';
    c.textBaseline = 'middle';
    c.fillStyle = ENCRE;
    // Une graduation sur deux, ou sur cinq, si elles seraient trop serrées.
    var serre = 16 / (b.pas / (b.max - b.min) * (bas - haut)), sauter = serre <= 1 ? 1 : serre <= 2 ? 2 : 5;
    graduations(b).forEach(function (g) {
      if (Math.round(g.v / b.pas) % sauter) return;
      var h = Math.round(courbe.y(g.v)) + 0.5;
      trait(gauche, h, droite, h, g.v === 0 ? jeton('trait-fort') : GRILLE, g.v === 0 ? null : [2, 4]);
      c.fillText(g.texte, gauche - 6, h);
    });
    this._temps(c, gauche, droite, hauteur);
    var fin = s.debut + s.duree;
    this.equilibresMontres = s.equilibres.filter(function (e) {
      return e.de < fin && e.a > s.debut && courbe.equilibreVisible(e, s.duree);
    }).map(function (e) {
      return { x1: courbe.x(Math.max(e.de, s.debut)), x2: courbe.x(Math.min(e.a, fin)), y: Math.round(courbe.y(e.v)) + 0.5 };
    });
    this.equilibresMontres.forEach(function (e) { trait(e.x1, e.y, e.x2, e.y, ENCRE, [6, 4]); });

    // --- Réglages changés en route : un trait à peine visible, et une pointe sur l'axe du temps ---
    this.changementsMontres = s.changements.filter(function (x) { return x.t >= s.debut && x.t <= fin; }).map(function (x) { return courbe.x(x.t); });
    this.changementsMontres.forEach(function (x) {
      trait(x, haut - 4, x, bas, GRILLE);
      c.fillStyle = ENCRE;
      c.beginPath();
      c.moveTo(x, bas - 7);
      c.lineTo(x + 4, bas);
      c.lineTo(x - 4, bas);
      c.fill();
    });

    var places = this._placerEvenements(c, gauche, droite, rangees);
    places.traits.forEach(function (x) { trait(x, haut - 4, x, bas, jeton('trait-fort'), [1, 2]); });

    // --- Courbes ---
    var tete = this.x(s.tete);
    c.save();
    c.beginPath();
    c.rect(gauche - 1, 0, droite - gauche + 2, hauteur);
    c.clip();
    s.series.forEach(function (serie) {
      c.strokeStyle = serie.couleur;
      c.lineWidth = 1.75;
      if (s.fantome) {
        c.globalAlpha = TRES_PALE;
        courbe._tracer(c, { points: s.fantome.points, j: serie.j, ancienne: true }, Math.max(s.tete, s.fin * Labo.PAS), Infinity);
      }
      c.globalAlpha = PALE;
      courbe._tracer(c, serie, s.tete, Infinity);
      c.globalAlpha = 1;
      c.lineWidth = grande ? 2.75 : 2.25;
      courbe._tracer(c, serie, -Infinity, s.tete);
    });
    c.restore();
    c.lineWidth = 1;

    // --- Instant présent et instant lu ---
    c.lineWidth = 1.25;
    trait(tete, haut - 4, tete, bas, s.series[0].couleur, [2, 3]);
    c.lineWidth = 1;
    if (l) trait(this.x(l.t), haut - 4, this.x(l.t), bas, ENCRE);
    s.series.forEach(function (serie) {
      function point(t, v, rayon, plein) {
        if (!Number.isFinite(v)) return;
        c.beginPath();
        c.arc(courbe.x(t), courbe.y(v), rayon, 0, 2 * Math.PI);
        c.lineWidth = 2;
        c.fillStyle = plein ? serie.couleur : FOND;
        c.strokeStyle = plein ? FOND : serie.couleur;
        c.stroke();
        c.fill();
      }
      point(s.tete, s.valeurs[serie.j], grande ? 5.5 : 4.5, true);
      if (l) point(l.t, l.valeurs[serie.j], 3.5, false);
    });

    // --- Noms des événements, détourés de la couleur du fond ---
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.lineWidth = 4;
    c.strokeStyle = FOND;
    c.fillStyle = ENCRE;
    places.noms.forEach(function (n) {
      var h = HAUT - 2 + (n.rangee + 0.5) * ligne;
      n.bas = Math.ceil(h + ligne / 2);
      c.strokeText(n.texte, n.gauche, h);
      c.fillText(n.texte, n.gauche, h);
    });
    this.traitsMontres = places.traits;
    this.nomsMontres = places.noms;
  };

  // La série entre deux instants, prolongée jusqu'au présent, qui tombe entre deux points gardés.
  proto._tracer = function (c, serie, de, a) {
    var points = serie.points, s = this.etat, j = serie.j, courbe = this, commence = false;
    if (!points.length) return;
    function aller(t, v) {
      if (!Number.isFinite(v)) { commence = false; return; }
      c[commence ? 'lineTo' : 'moveTo'](courbe.x(t), courbe.y(v));
      commence = true;
    }
    c.beginPath();
    if (de === s.tete && !serie.ancienne) aller(s.tete, s.valeurs[j]);
    // Premier point utile : le dernier avant la fenêtre ou avant « de ».
    var debut = Math.max(s.debut, de), bas = 0, haut = points.length - 1;
    while (bas < haut) {
      var milieu = (bas + haut + 1) >> 1;
      if (points[milieu].n * Labo.PAS <= debut) bas = milieu;
      else haut = milieu - 1;
    }
    var fin = Math.min(a, s.debut + s.duree);
    for (var i = bas; i < points.length; i++) {
      var t = points[i].n * Labo.PAS;
      if (t <= de) continue;
      if (t > a) break;
      aller(t, points[i].valeurs[j]);
      if (t > fin) break;                        // un point de plus : la courbe va jusqu'au bord
    }
    if (a === s.tete) aller(s.tete, s.valeurs[j]);
    c.stroke();
  };

  proto._temps = function (c, gauche, droite, hauteur) {
    var s = this.etat, o = this.options, fin = s.debut + s.duree;
    var pas = rond(s.duree * o.facteur / (this.largeur > 480 ? 8 : 4)), dernierRang = Math.floor(fin * o.facteur / pas + 1e-6);
    c.textBaseline = 'alphabetic';
    c.textAlign = 'center';
    c.fillStyle = jeton('gris');
    for (var n = Math.ceil(s.debut * o.facteur / pas - 1e-6); n <= dernierRang; n++) {
      var texte = Labo.formaterAuPas(n * pas, pas, fin * o.facteur) + (n === dernierRang ? '\u00a0' + o.uniteTemps : '');
      var demi = c.measureText(texte).width / 2, centre = this.x(n * pas / o.facteur);
      c.fillText(texte, Math.min(Math.max(centre, gauche + demi - 2), this.largeur - demi), hauteur - 5);
    }
  };

  // Des traits jamais serrés ; un nom à droite de son trait, sinon à gauche, sinon une ligne plus bas, sinon rien :
  // il reste lisible en survolant la courbe et sur la barre de temps.
  proto._placerEvenements = function (c, gauche, droite, rangees) {
    var s = this.etat, traits = [], montres = [], courbe = this;
    s.evenements.forEach(function (e) {
      if (e.t < s.debut || e.t > s.debut + s.duree + Labo.PAS) return;
      var x = Math.min(courbe.x(e.t), droite);
      if (traits.length && x - traits[traits.length - 1] < TRAITS_MIN) return;
      traits.push(x);
      montres.push(e);
    });
    var noms = [], libre = [gauche, gauche];
    montres.forEach(function (e, i) {
      var texte = e.nom, max = 0.45 * (droite - gauche);
      while (texte.length > 3 && c.measureText(texte).width > max) texte = texte.replace(/…$/, '').slice(0, -1).trimEnd() + '…';
      var l = c.measureText(texte).width, x = traits[i], suivant = i + 1 < traits.length ? traits[i + 1] : droite + 1;
      var essais = [[0, x + 4, suivant - 2], [0, x - 4 - l, x], [1, x + 4, droite], [1, x - 4 - l, x]];
      var bon = essais.find(function (p) { return p[0] < rangees && p[1] >= libre[p[0]] && p[1] + l <= Math.min(p[2], droite); });
      // À gauche, le nom ne passe pas sur le trait d'avant.
      if (!texte || !bon || (bon === essais[1] && i && traits[i - 1] > bon[1] - 2)) return;
      noms.push({ texte: texte, t: e.t, gauche: bon[1], droite: bon[1] + l, rangee: bon[0] });
      libre[bon[0]] = bon[1] + l + 6;
    });
    return { traits: traits, noms: noms };
  };

  // --- Gestes sur une courbe ---

  var DEBUT_GLISSE = 8;                // px : au doigt, avant de déplacer le temps
  var LECTURE_DOIGT = 2500;            // ms : la valeur lue reste après un toucher

  // actions : lire(t ou null), aller(t), lacher(). La souris lit en survolant et déplace le temps en appuyant ; le doigt
  // lit en touchant et déplace le temps en glissant de côté. Un glissement vertical reste au défilement de la page
  // (touch-action: pan-y dans style.css) : le navigateur annule alors le geste.
  Labo.suivreGestes = function (courbe, signal, actions) {
    var canvas = courbe.canvas, geste = null, minuterie = 0;
    function ecouter(type, f) { canvas.addEventListener(type, f, { signal: signal }); }
    function instant(e) { return courbe.instant(e.clientX - canvas.getBoundingClientRect().left); }
    function lire(t) {
      clearTimeout(minuterie);
      actions.lire(t);
    }
    ecouter('pointerdown', function (e) {
      if (e.button !== 0 || !e.isPrimary || !courbe.etat) return;
      geste = { id: e.pointerId, x: e.clientX, glisse: e.pointerType === 'mouse' };
      if (geste.glisse) prendre(e);
      lire(instant(e));
    });
    function prendre(e) {
      geste.glisse = true;
      try { canvas.setPointerCapture(e.pointerId); } catch (erreur) { /* pointeur déjà relevé */ }
      actions.aller(instant(e));
    }
    ecouter('pointermove', function (e) {
      if (!courbe.etat) return;
      if (geste && geste.id === e.pointerId) {
        if (geste.glisse) actions.aller(instant(e));
        else if (Math.abs(e.clientX - geste.x) > DEBUT_GLISSE) prendre(e);
        lire(instant(e));
      } else if (!geste && e.pointerType !== 'touch') lire(instant(e));
    });
    function finir(e, garder) {
      if (!geste || geste.id !== e.pointerId) return;
      if (geste.glisse) actions.lacher();
      geste = null;
      if (!garder) lire(null);
      else if (e.pointerType !== 'mouse') minuterie = setTimeout(function () { if (!signal.aborted) actions.lire(null); }, LECTURE_DOIGT);
    }
    ecouter('pointerup', function (e) { finir(e, true); });
    ecouter('pointercancel', function (e) { finir(e, false); });
    ecouter('pointerleave', function (e) { if (!geste && e.pointerType === 'mouse') lire(null); });
  };
})(window.Labo = window.Labo || {});
