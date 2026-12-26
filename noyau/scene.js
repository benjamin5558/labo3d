// Scène 3D d'une fiche compilée : échelle, lumière, caméra, flèches et étiquettes.
// Le dessin de chaque objet est dans objets.js.
(function (Labo) {
  'use strict';

  var TAILLE = 4;                      // unités de scène : plus grande dimension visible
  var FOV = 42;
  var FLECHE = 0.8;                    // longueur de la plus grande flèche de chaque unité
  var FLECHE_MIN = 0.03;               // plus courte, une flèche n'est plus lisible : cachée
  var DEPASSEMENT = 1.3;               // au plus, pendant que l'échelle s'adapte
  var ADAPTATION = 0.4;                // s
  var TRANSITION = 700;                // ms : passage d'une vue à l'autre
  var QUALITES = [
    { resolution: 1.5, ombres: true },
    { resolution: 1, ombres: true },
    { resolution: 0.75, ombres: false }
  ];
  // Écran de téléphone : petit et très fin. Au-delà de 2 points par pixel, rien de plus ne se voit.
  var QUALITES_TACTILE = [
    { resolution: 2, ombres: true },
    { resolution: 1.5, ombres: true },
    { resolution: 1, ombres: false }
  ];
  var LENTEUR = 32, LENTEUR_TACTILE = 25;      // images par seconde ; l'iPhone en mode économie en affiche 30

  Labo.Erreur3D = class Erreur3D extends Error {
    constructor(message) {
      super(message);
      this.name = 'Erreur3D';
    }
  };

  // Baisse la qualité d'un cran sous « seuil » images par seconde, 32 par défaut ; ne la remonte jamais.
  Labo.choisirQualite = function (fps, niveau, seuil) {
    return fps < (seuil || LENTEUR) ? Math.min(niveau + 1, QUALITES.length - 1) : niveau;
  };

  function fini3(p) { return Array.isArray(p) && p.length === 3 && p.every(Number.isFinite); }
  function element(nom, style) {
    var e = document.createElement(nom);
    e.style.cssText = style;
    return e;
  }

  // --- Mesure du mouvement ---

  // Parcourt une seule fois le mouvement : étendue des objets, plus grande norme par unité,
  // flèches et réservoirs à garder dans le cadre, et quelques images à intervalles réguliers.
  function parcourir(fiche, p, o) {
    var normes = Object.create(null), fleches = [], reservoirs = [], images = [], derniere = null;
    var temoin = Object.create(fiche);
    temoin.positions = function (y, p, o, t) {
      var image = fiche.positions(y, p, o, t);
      image.objets.forEach(function (x) {
        if (x.type === 'reservoir' && fini3(x.centre)) reservoirs.push(x.centre);
      });
      image.vecteurs.forEach(function (v) {
        if (!fini3(v.origine) || !fini3(v.composantes)) return;
        normes[v.unite] = Math.max(normes[v.unite] || 0, Math.hypot.apply(null, v.composantes));
        fleches.push(v);
      });
      derniere = image;
      if (t >= images.length * RELEVE) images.push(image);
      return image;
    };
    var etendue = Labo.etendue(temoin, p, o);
    if (derniere && derniere !== images[images.length - 1]) images.push(derniere);
    return { etendue: etendue, normes: normes, fleches: fleches, reservoirs: reservoirs, images: images };
  }

  // --- Décor ---

  // Grands panneaux lumineux d'un studio photo, vus seulement dans les reflets.
  function environnement(renderer) {
    var studio = new THREE.Scene(), generateur = new THREE.PMREMGenerator(renderer);
    function panneau(couleur, force, l, h, x, y, z) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(l, h),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(couleur).multiplyScalar(force), side: THREE.DoubleSide }));
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      studio.add(m);
    }
    // Ni couleur ni texture : le générateur n'ajoute pas son propre fond, qu'il ne libère jamais.
    studio.background = {};
    var salle = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16),
      new THREE.MeshBasicMaterial({ color: '#59626d', side: THREE.BackSide }));
    studio.add(salle);
    panneau('#ffffff', 1.7, 12, 12, 0, 10, 0);
    panneau('#ffffff', 1.9, 7, 9, -10, 4, 5);
    panneau('#f4f7fb', 1.2, 5, 9, 10, 3, -5);
    panneau('#ffffff', 1, 9, 3, 2, 3, 12);
    panneau('#39414b', 1, 24, 2.4, 0, -0.5, -13);       // bande sombre : dessine les contours du métal
    panneau('#8f98a3', 1, 26, 26, 0, -7, 0);
    var cible = generateur.fromScene(studio, 0.025);
    generateur.dispose();
    studio.children.forEach(function (m) {
      m.geometry.dispose();
      m.material.dispose();
    });
    return cible;
  }

  function eclairer(scene) {
    scene.add(new THREE.HemisphereLight(0xffffff, 0xb9c0c9, 0.1));
    var principale = new THREE.DirectionalLight(0xfffaf2, 1.05);
    principale.castShadow = true;
    principale.shadow.mapSize.set(2048, 2048);
    principale.shadow.radius = 5;
    principale.shadow.bias = -0.0004;
    principale.shadow.normalBias = 0.015;
    var appoint = new THREE.DirectionalLight(0xeaf1fa, 0.22);
    scene.add(principale, principale.target, appoint, appoint.target);
    return {
      principale: principale,
      // Les ombres sont calculées sur la boîte seulement, pour rester fines.
      cadrer: function (boite) {
        var centre = boite.getCenter(new THREE.Vector3());
        var rayon = boite.getSize(new THREE.Vector3()).length() / 2 + 0.3, c = principale.shadow.camera;
        principale.position.set(3.2, 7, 4.2).normalize().multiplyScalar(rayon + 6).add(centre);
        principale.target.position.copy(centre);
        appoint.position.set(-4.5, 3, -3.5).add(centre);
        appoint.target.position.copy(centre);
        c.left = c.bottom = -rayon;
        c.right = c.top = rayon;
        c.near = 1;
        c.far = 2 * rayon + 12;
        c.updateProjectionMatrix();
      }
    };
  }

  // --- Étiquettes ---
  // Le mouvement est connu d'avance : chaque étiquette reçoit une seule place, la meilleure sur tout le mouvement vu
  // sous l'angle choisi, et la garde. Près d'une pointe pour un vecteur, à côté de lui pour un objet.

  var COLLE = 3;                       // px entre la pointe d’une flèche et son étiquette
  var ECART = 7;                       // px entre un objet et son nom
  var SANS_DIRECTION = 5;              // px : longueur à l’écran sous laquelle la direction d’une flèche ne veut rien dire
  var VITESSE = 240;                   // px/s : une étiquette ne glisse jamais plus vite autour de ce qu'elle nomme
  var RELEVE = 0.08;                   // s entre deux instants du mouvement examinés pour choisir les places
  var CHOIX_MS = 3;                    // par image, pour un nouveau choix pendant le mouvement
  var DUREE_RELEVEE = 10;              // s, comme le parcours qui cadre la scène
  var PATIENCE = 2000;                 // ms : au-delà, le choix se fait avec le mouvement déjà calculé
  var STABLE = 250;                    // ms sans bouger la vue avant de refaire le choix
  var SAUT = 0.1;                      // s : l'instant montré a sauté, les étiquettes aussi

  var DEMI = Math.SQRT1_2;
  var DIRECTIONS = [[DEMI, -DEMI], [0, -1], [1, 0], [-DEMI, -DEMI], [-1, 0], [DEMI, DEMI], [0, 1], [-DEMI, DEMI]];
  // Vecteur. x, y : direction depuis la pointe, dans le repère de la flèche (x le long d'elle), ou de l'écran si
  // « fixe » ; loin : px de plus. prix : ce qui rend une place moins naturelle, à comparer aux POIDS.
  var PLACES_FLECHE = [[1, 0, 0, 0], [DEMI, -DEMI, 0, 1.5], [DEMI, DEMI, 0, 1.5], [0, -1, 0, 2.5], [0, 1, 0, 2.5],
    [1, 0, 12, 5], [DEMI, -DEMI, 12, 6], [DEMI, DEMI, 12, 6]].map(function (q) {
    return { x: q[0], y: q[1], loin: q[2], prix: q[3], fixe: false };
  }).concat(DIRECTIONS.map(function (d) { return { x: d[0], y: d[1], loin: 0, prix: 3, fixe: true }; }));
  var PLACES_OBJET = [];
  [[0, 0], [12, 3], [26, 7], [44, 13]].forEach(function (q) {
    DIRECTIONS.forEach(function (d, j) { PLACES_OBJET.push({ x: d[0], y: d[1], loin: q[0], prix: q[1] + 0.3 * j, bord: j }); });
  });
  // Défauts d'une place, chacun multiplié par la part du mouvement où il dure.
  var POIDS = {
    etiquette: 130,                    // recouvre une autre étiquette
    propre: 100,                       // recouvre sa propre flèche
    fleche: 10,                        // recouvre la flèche d'une autre
    pointe: 5,                         // touche la pointe d'une autre
    objet: 12,
    ligne: 4, support: 3,              // près d'un support, un nom semblerait être le sien
    sortie: 0.5, glisse: 1.5,          // par px : ramenée dans l'image ; déplacée autour de ce qu'elle nomme
    change: 3                          // quitter une place déjà choisie, sous la même vue
  };
  var MARGE_SUPPORT = 16;              // px

  function croise(a, b) { return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]; }

  // Le segment s = [x1, y1, x2, y2] passe-t-il dans le rectangle r, élargi de « marge » ?
  function traverse(s, r, marge) {
    var t0 = 0, t1 = 1;
    for (var i = 0; i < 2; i++) {
      var d = s[i + 2] - s[i], a = r[i] - marge - s[i], b = r[i + 2] + marge - s[i];
      if (d > 0 ? b < 0 || a > d : b < d || a > 0) return false;      // de loin le cas le plus fréquent
      if (d) {
        t0 = Math.max(t0, Math.min(a / d, b / d));
        t1 = Math.min(t1, Math.max(a / d, b / d));
      }
    }
    return t0 <= t1;
  }

  // Ce qu'une étiquette nomme, tel qu'on le voit. (x, y) : pointe de la flèche ou centre de l'objet.
  // Flèche : segment, direction (ux, uy), et px dont l'étiquette s'écarte de la pointe : « rayon » si elle est vue de
  // face, « tete » sur le côté. Objet : rect, et bords, sa demi-largeur dans chacune des DIRECTIONS.
  function creerForme(objet) {
    return { vue: false, x: 0, y: 0, segment: objet ? null : [0, 0, 0, 0], ux: 0, uy: -1, rayon: 0, tete: 0,
      rect: objet ? [0, 0, 0, 0] : null, bords: objet ? DIRECTIONS.map(function () { return 0; }) : null };
  }

  function Etiquettes(couche) {
    this.couche = couche;
    this.liste = [];
    this.net = true;                   // à la prochaine image, aller tout droit aux places sans glisser
  }

  Etiquettes.prototype.ajouter = function (texte, objet, couleur) {
    // Couleurs et police dans style.css.
    var e = element('div', 'position:absolute;left:0;top:0;visibility:hidden;white-space:nowrap');
    e.className = 'labo-etiquette';
    if (couleur) Labo.teinter(e, couleur);
    e.textContent = texte;
    this.couche.appendChild(e);
    // choix : numéro de la place. bords : ceux de l'objet au plus large de son mouvement, vus à cette échelle.
    var etiquette = { element: e, rang: this.liste.length, l: 0, h: 0, affichee: false, forme: creerForme(objet),
      places: objet ? PLACES_OBJET : PLACES_FLECHE, choix: 0, bords: DIRECTIONS.map(function () { return 0; }), echelle: 1, dx: 0, dy: 0, rect: [0, 0, 0, 0] };
    this.liste.push(etiquette);
    return etiquette;
  };

  Etiquettes.prototype.mesurer = function () {
    this.liste.forEach(function (e) {
      if (e.l) return;
      var taille = e.element.getBoundingClientRect();       // offsetWidth arrondirait par défaut
      e.l = Math.ceil(taille.width);
      e.h = Math.ceil(taille.height);
    });
  };

  // Milieu de l'étiquette e depuis (forme.x, forme.y), à cette place.
  function decaler(e, place, forme, bords, zoom, sortie) {
    var x = place.x, y = place.y, ecart;
    if (forme.rect) ecart = ECART + Math.max(bords[place.bord] * zoom, forme.bords[place.bord]);
    else if (place.fixe) ecart = COLLE + forme.tete;
    else {
      x = place.x * forme.ux - place.y * forme.uy;
      y = place.x * forme.uy + place.y * forme.ux;
      ecart = COLLE + Math.max(forme.rayon, forme.tete * Math.abs(place.y));
    }
    ecart += place.loin + (Math.abs(x) * e.l + Math.abs(y) * e.h) / 2;
    sortie[0] = x * ecart;
    sortie[1] = y * ecart;
  }
  // Ramène un milieu dans la zone : [gauche, haut, droite, bas], la partie de l'image que rien ne recouvre.
  function rentrer(v, min, max, taille) { return Math.min(Math.max(v, min + taille / 2 + 3), max - taille / 2 - 3); }

  // echelle : px par mètre.
  Etiquettes.prototype.placer = function (zone, dt, echelle) {
    var net = this.net, pas = VITESSE * Math.min(dt, 0.1), voulu = [0, 0];
    this.net = false;
    this.mesurer();
    this.liste.forEach(function (e) {
      var f = e.forme;
      if (f.vue) {
        decaler(e, e.places[e.choix], f, e.bords, echelle / e.echelle, voulu);
        var x = voulu[0] - e.dx, y = voulu[1] - e.dy, d = Math.hypot(x, y);
        var part = net || !e.affichee || d <= pas ? 1 : pas / d;
        e.dx += x * part;
        e.dy += y * part;
        x = rentrer(f.x + e.dx, zone[0], zone[2], e.l) - e.l / 2;
        y = rentrer(f.y + e.dy, zone[1], zone[3], e.h) - e.h / 2;
        e.rect[0] = x;
        e.rect[1] = y;
        e.rect[2] = x + e.l;
        e.rect[3] = y + e.h;
        e.element.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
      }
      if (f.vue !== e.affichee) {
        e.element.style.visibility = f.vue ? 'visible' : 'hidden';
        e.affichee = f.vue;
      }
    });
  };

  // Part du mouvement où deux suites de rectangles se touchent, à 1 px près.
  function recouvrement(a, b, poids) {
    var somme = 0;
    for (var t = 0, i = 0; t < poids.length; t++, i += 4) {
      if (a[i] < b[i + 2] + 1 && b[i] < a[i + 2] + 1 && a[i + 1] < b[i + 3] + 1 && b[i + 1] < a[i + 3] + 1) somme += poids[t];
    }
    return somme;
  }

  // Choisit les places, en plusieurs fois : chaque « yield » permet de continuer à l'image suivante.
  // vu : {formes, lignes, poids, echelle}. formes[t][i] : ce que nomme l'étiquette i à l'instant t ; lignes[t] : fils,
  // tiges et supports ; poids[t] : part de cet instant. garder : la vue n'a pas changé, mieux vaut ne rien bouger.
  Etiquettes.prototype.choisir = function* (vu, zone, garder) {
    var liste = this.liste, nombre = vu.poids.length, m = [0, 0], r = [0, 0, 0, 0];
    if (!nombre) return;
    this.mesurer();

    var bords = liste.map(function (e, i) {
      return e.bords.map(function (rien, j) {
        return e.forme.rect ? vu.formes.reduce(function (max, f) { return f[i].vue ? Math.max(max, f[i].bords[j]) : max; }, 0) : 0;
      });
    });
    var suites = [], prix = [];
    for (var i = 0; i < liste.length; i++) {
      suites.push([]);
      prix.push([]);
      for (var n = 0; n < liste[i].places.length; n++) {
        examiner(i, n);
        if (n % 8 === 7) yield;
      }
      yield;
    }

    // Les rectangles de l'étiquette i à la place n, et ce que cette place coûte sans compter les autres étiquettes.
    function examiner(i, n) {
      var e = liste[i], place = e.places[n], suite = new Float32Array(4 * nombre), cout = 0, avant = false, ax = 0, ay = 0;
      for (var t = 0; t < nombre; t++) {
        var formes = vu.formes[t], f = formes[i], p = vu.poids[t];
        if (!f.vue) {
          suite[4 * t] = Infinity;
          continue;
        }
        decaler(e, place, f, bords[i], 1, m);
        if (avant) cout += POIDS.glisse * Math.hypot(m[0] - ax, m[1] - ay) / nombre;
        avant = true;
        ax = m[0];
        ay = m[1];
        var x = rentrer(f.x + m[0], zone[0], zone[2], e.l), y = rentrer(f.y + m[1], zone[1], zone[3], e.h);
        cout += p * POIDS.sortie * Math.hypot(x - f.x - m[0], y - f.y - m[1]);
        suite[4 * t] = r[0] = x - e.l / 2;
        suite[4 * t + 1] = r[1] = y - e.h / 2;
        suite[4 * t + 2] = r[2] = x + e.l / 2;
        suite[4 * t + 3] = r[3] = y + e.h / 2;
        for (var j = 0; j < formes.length; j++) {
          var g = formes[j];
          if (!g.vue) continue;
          if (g.rect) {
            if (j !== i && croise(r, g.rect)) cout += p * POIDS.objet;
          } else if (j === i) {
            if (traverse(g.segment, r, 0)) cout += p * POIDS.propre;
          } else {
            if (traverse(g.segment, r, 0)) cout += p * POIDS.fleche;
            if (g.x > r[0] - 6 && g.x < r[2] + 6 && g.y > r[1] - 6 && g.y < r[3] + 6) cout += p * POIDS.pointe;
          }
        }
        var lignes = vu.lignes[t];
        for (j = 0; j < lignes.length; j++) {
          if (traverse(lignes[j], r, 0)) cout += p * POIDS.ligne;
          else if (lignes[j].support && f.rect && traverse(lignes[j], r, MARGE_SUPPORT)) cout += p * POIDS.support;
        }
      }
      suites[i][n] = suite;
      prix[i][n] = cout + place.prix - (garder && n === e.choix ? POIDS.change : 0);
    }

    // Prix de chaque place de l'étiquette i, les autres restant où elles sont ; l'étiquette « sauf » ne compte pas.
    function couts(choix, i, sauf) {
      return suites[i].map(function (suite, n) {
        for (var j = 0, cout = prix[i][n]; j < choix.length; j++) {
          if (j !== i && j !== sauf) cout += POIDS.etiquette * recouvrement(suite, suites[j][choix[j]], vu.poids);
        }
        return cout;
      });
    }
    function meilleure(c) { return c.reduce(function (min, x, n) { return x < c[min] - 1e-9 ? n : min; }, 0); }
    // Améliore « choix » une étiquette après l'autre, tant que c'est possible. Renvoie son prix total.
    function* descendre(choix) {
      for (var tour = 0, change = true; change && tour < 8; tour++) {
        change = false;
        for (var i = 0; i < choix.length; i++) {
          var n = meilleure(couts(choix, i, -1));
          if (n !== choix[i]) change = true;
          choix[i] = n;
          yield;
        }
        // Deux étiquettes qui se gênent encore cherchent leurs places ensemble.
        for (i = 0; i < choix.length; i++) {
          for (var j = 0; j < i; j++) {
            if (recouvrement(suites[i][choix[i]], suites[j][choix[j]], vu.poids) < 0.01) continue;
            var a = couts(choix, i, j), b = couts(choix, j, i), min = Infinity, x = 0, y = 0;
            for (n = 0; n < a.length; n++) {
              for (var q = 0; q < b.length; q++) {
                if (a[n] + b[q] >= min - 1e-9) continue;
                var c = a[n] + b[q] + POIDS.etiquette * recouvrement(suites[i][n], suites[j][q], vu.poids);
                if (c < min - 1e-9) {
                  min = c;
                  x = n;
                  y = q;
                }
              }
            }
            if (choix[i] !== x || choix[j] !== y) change = true;
            choix[i] = x;
            choix[j] = y;
            yield;
          }
        }
      }
      return choix.reduce(function (total, n, i) {
        return total + prix[i][n] + POIDS.etiquette * choix.slice(0, i).reduce(function (somme, m, j) {
          return somme + recouvrement(suites[i][n], suites[j][m], vu.poids);
        }, 0);
      }, 0);
    }

    // Deux départs, pour ne pas s'arrêter au premier arrangement passable : chaque étiquette à sa meilleure place si
    // elle était seule, et au bout de sa flèche ou là où elle est déjà.
    var seules = prix.map(meilleure), naturelles = liste.map(function (e, i) { return garder ? e.choix : e.forme.rect ? seules[i] : 0; });
    var prixSeules = yield* descendre(seules), prixNaturelles = yield* descendre(naturelles);
    var retenues = prixSeules < prixNaturelles - 1e-6 ? seules : naturelles;
    liste.forEach(function (e, i) {
      e.choix = retenues[i];
      e.bords = bords[i];
      e.echelle = vu.echelle;
    });
  };

  // --- Scène ---

  // Le contexte est demandé ici plutôt que par Three.js, qui écrirait des erreurs en console.
  function contexteWebGL(canvas) {
    var options = { alpha: true, depth: true, stencil: false, antialias: true, premultipliedAlpha: true,
      powerPreference: 'high-performance' };
    return canvas.getContext('webgl2', options) || canvas.getContext('webgl', options);
  }

  // options, facultatives. tactile : écran de téléphone. surPerte() : le navigateur a repris la carte graphique ;
  // cette scène ne dessinera plus, il faut la détruire et en créer une autre. marges() : {haut, droite, bas, gauche}, px
  // de la scène recouverts par des panneaux ; le mouvement est cadré dans le reste. mouvement() : son Enregistrement ;
  // sans lui, après un réglage changé en route, les étiquettes sont placées comme si le mouvement repartait du début.
  Labo.creerScene = function (conteneur, fiche, options) {
    options = options || {};
    if (typeof THREE === 'undefined') {
      throw new Labo.Erreur3D('L’affichage 3D n’a pas pu être chargé.');
    }
    var canvas = element('canvas', 'display:block;width:100%;height:100%;touch-action:none');
    var contexte = contexteWebGL(canvas), renderer;
    try {
      if (!contexte) throw new Error('WebGL absent');
      renderer = new THREE.WebGLRenderer({ canvas: canvas, context: contexte, alpha: true, antialias: true });
    } catch (e) {
      throw new Labo.Erreur3D('L’affichage 3D (WebGL) n’est pas disponible sur cet appareil ou ce navigateur.');
    }
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.82;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    try {
      return monter(conteneur, fiche, canvas, renderer, contexte, options);
    } catch (e) {
      if (canvas.parentNode) canvas.parentNode.remove();
      renderer.dispose();
      renderer.forceContextLoss();       // le navigateur n'en garde qu'un nombre limité
      throw e;
    }
  };

  function monter(conteneur, fiche, canvas, renderer, contexte, options) {
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Animation 3D : ' + fiche.titre);

    var cadre = element('div', 'position:relative;width:100%;height:100%;overflow:hidden');
    var couche = element('div', 'position:absolute;inset:0;overflow:hidden;pointer-events:none;user-select:none');
    cadre.appendChild(canvas);
    cadre.appendChild(couche);
    conteneur.appendChild(cadre);

    var scene = new THREE.Scene(), racine = new THREE.Group();
    var camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 200);
    var atelier = Labo.creerAtelier(options.theme || Labo.theme.actuel()), sable = null;
    var etiquettes = new Etiquettes(couche);
    var reflets = environnement(renderer);
    scene.environment = reflets.texture;
    scene.add(racine);
    var lumiere = eclairer(scene);

    // --- Échelle ---
    var origine = [0, 0, 0], k = 1;
    var references = null;             // norme représentée par la plus longue flèche, par unité
    var boite = new THREE.Box3();      // ce que la caméra doit montrer : objets et flèches
    // Soustraire l'origine en mètres garde la précision, même loin de zéro.
    function place(v, p) {
      return v.set((p[0] - origine[0]) * k, (p[1] - origine[1]) * k, (p[2] - origine[2]) * k);
    }
    var contexteObjets = { k: k, place: place, objets: [], dt: 0, surfaces: [], remplissage: false };

    var cadree = new THREE.Box3();     // les objets seuls
    function boiteObjets(etendue) {
      return new THREE.Box3(place(new THREE.Vector3(), etendue.min), place(new THREE.Vector3(), etendue.max));
    }

    // Les objets, les flèches et les entonnoirs, qui ont une taille fixe à l'écran.
    function boiteEntiere(parcours) {
      var b = boiteObjets(parcours.etendue), p = new THREE.Vector3(), E = Labo.ENTONNOIR;
      parcours.fleches.forEach(function (v) {
        b.expandByPoint(place(p, v.origine));
        var l = FLECHE / (parcours.normes[v.unite] || 1);
        p.x += v.composantes[0] * l;
        p.y += v.composantes[1] * l;
        p.z += v.composantes[2] * l;
        b.expandByPoint(p);
      });
      parcours.reservoirs.forEach(function (centre) {
        place(p, centre);
        b.expandByPoint(new THREE.Vector3(p.x - E.largeur, p.y + E.bec, p.z - E.largeur));
        b.expandByPoint(new THREE.Vector3(p.x + E.largeur, p.y + E.haut, p.z + E.largeur));
      });
      return b;
    }

    // Règle l'échelle, le cadre et la lumière sur un mouvement parcouru.
    function adopter(parcours) {
      var etendue = parcours.etendue;
      origine = [0, 1, 2].map(function (a) { return (etendue.min[a] + etendue.max[a]) / 2; });
      k = TAILLE / (Math.max.apply(null, [0, 1, 2].map(function (a) {
        return etendue.max[a] - etendue.min[a];
      })) || 1);
      contexteObjets.k = k;
      references = parcours.normes;
      releves = parcours.images;
      cadree = boiteObjets(etendue);
      boite.copy(boiteEntiere(parcours));
      lumiere.cadrer(boite);
    }

    // --- Contenu, créé à la première image d'après les valeurs de la fiche ---
    var objets = null, vecteurs = null, montrerVecteurs = true, vecteursCaches = new Set(), sources = [];
    var tempsPrecedent = 0;

    function construire(image) {
      objets = image.objets.map(function (o) {
        var fabrique = Object.prototype.hasOwnProperty.call(Labo.fabriques, o.type) ? Labo.fabriques[o.type] : null;
        if (!fabrique) return null;
        var modele = fabrique(atelier, o);
        modele.groupe.name = o.type;
        modele.etiquette = o.nom ? etiquettes.ajouter(o.nom, true) : null;
        racine.add(modele.groupe);
        return modele;
      });
      vecteurs = image.vecteurs.map(function (v) {
        var fleche = Labo.creerFleche(atelier, v.couleur);
        fleche.groupe.name = 'vecteur';
        fleche.etiquette = v.etiquette ? etiquettes.ajouter(v.etiquette, false, v.couleur) : null;
        fleche.sens = new THREE.Vector3();
        fleche.longueur = 0;
        racine.add(fleche.groupe);
        return fleche;
      });
      if (image.objets.some(function (o) { return o.type === 'reservoir'; })) {
        sable = Labo.creerSable(atelier);
        racine.add(sable.maillage);
      }
    }

    function majObjets(image, dt) {
      var c = contexteObjets, sol = -TAILLE;
      c.objets = image.objets;
      c.dt = dt;
      c.surfaces.length = 0;
      c.remplissage = false;
      objets.forEach(function (modele, i) {
        if (!modele) return;
        modele.groupe.visible = modele.maj(image.objets[i], c);
        if (modele.groupe.visible && modele.groupe.name === 'sol') sol = modele.groupe.position.y;
      });
      if (!sable) return;
      var n = 0;
      objets.forEach(function (modele) {
        if (!modele || modele.bec === undefined || !modele.groupe.visible) return;
        if (!modele.verse && !c.remplissage) return;
        if (!sources[n]) sources[n] = new THREE.Vector3();
        sources[n].copy(modele.groupe.position).y += modele.bec;
        n++;
      });
      sources.length = n;
      sable.avancer(dt, sources, c.surfaces, sol);
    }

    // Traces et grains sont en unités de scène : ils ne survivent ni à un nouveau départ ni à un recadrage.
    function effacerTraces() {
      if (objets) objets.forEach(function (modele) { if (modele && modele.effacer) modele.effacer(); });
      if (sable) sable.vider();
    }

    var depart = new THREE.Vector3();
    function majVecteurs(image, dt) {
      var plusGrandes = Object.create(null);
      image.vecteurs.forEach(function (v) {
        if (fini3(v.composantes)) {
          plusGrandes[v.unite] = Math.max(plusGrandes[v.unite] || 0, Math.hypot.apply(null, v.composantes));
        }
      });
      // Une norme jamais vue pendant le parcours agrandit l'échelle de son unité, en douceur.
      Object.keys(plusGrandes).forEach(function (unite) {
        var norme = plusGrandes[unite], reference = references[unite] || 0;
        if (norme <= reference) return;
        references[unite] = Math.max(norme / DEPASSEMENT, dt > 0 && reference ?
          norme + (reference - norme) * Math.exp(-dt / ADAPTATION) : norme);
      });
      vecteurs.forEach(function (fleche, i) {
        var v = image.vecteurs[i], visible = montrerVecteurs && !vecteursCaches.has(i) && fini3(v.origine) && fini3(v.composantes);
        if (visible) {
          var norme = Math.hypot.apply(null, v.composantes);
          fleche.longueur = norme > 0 ? FLECHE * norme / references[v.unite] : 0;
          visible = fleche.longueur > FLECHE_MIN;
          if (visible) {
            fleche.sens.set(v.composantes[0] / norme, v.composantes[1] / norme, v.composantes[2] / norme);
            fleche.maj(place(depart, v.origine), fleche.sens, fleche.longueur);
          }
        }
        fleche.groupe.visible = visible;
      });
    }

    // --- Étiquettes ---
    var largeur = 1, hauteur = 1, projete = new THREE.Vector3();
    var zone = [0, 0, 1, 1], hauteurLibre = 1;   // la partie que rien ne recouvre
    // Un point de vue : de la scène à l'image. echelle : px par unité, à la distance de ce que la caméra vise.
    function creerRegard() { return { matrice: new THREE.Matrix4(), position: new THREE.Vector3(), echelle: 1 }; }
    function lireRegard(regard, c, cible) {
      regard.matrice.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
      regard.position.copy(c.position);
      regard.echelle = grandeur(regard, cible);
    }
    // px par unité de scène, en ce point.
    function grandeur(regard, point) {
      return hauteurLibre / 2 / Math.tan(FOV * Math.PI / 360) / regard.position.distanceTo(point);
    }
    // Le point v devient des px de l'image ; faux s'il est derrière la caméra.
    function versEcran(v, regard) {
      v.applyMatrix4(regard.matrice);
      v.x = (v.x + 1) / 2 * largeur;
      v.y = (1 - v.y) / 2 * hauteur;
      return v.z < 1;
    }
    // Ce qui est sorti de l’image ne garde pas son étiquette collée au bord.
    function dansImage(x, y) { return x >= 0 && x <= largeur && y >= 0 && y <= hauteur; }

    // Les bords d'un bloc ou d'un cylindre, pour des demi-dimensions de 1.
    var CONTOURS = { bloc: [], cylindre: [] };
    for (var coin = 0; coin < 8; coin++) CONTOURS.bloc.push(new THREE.Vector3(coin & 1 ? 1 : -1, coin & 2 ? 1 : -1, coin & 4 ? 1 : -1));
    for (coin = 0; coin < 16; coin++) {
      CONTOURS.cylindre.push(new THREE.Vector3(Math.cos(coin * Math.PI / 4), coin & 8 ? 1 : -1, Math.sin(coin * Math.PI / 4)));
    }

    // L'objet nommé, posé et tourné ainsi, tel qu'on le voit.
    function voirObjet(forme, modele, position, rotation, regard) {
      var r = forme.rect, bords = forme.bords, i, j;
      forme.vue = versEcran(projete.copy(position), regard) && dansImage(projete.x, projete.y);
      if (!forme.vue) return;
      forme.x = projete.x;
      forme.y = projete.y;
      if (modele.rayon) {                         // bille : disque de l'écran
        var rayon = modele.rayon * grandeur(regard, position);
        for (j = 0; j < bords.length; j++) bords[j] = rayon;
        r[0] = forme.x - rayon;
        r[1] = forme.y - rayon;
        r[2] = forme.x + rayon;
        r[3] = forme.y + rayon;
        return;
      }
      r[0] = r[1] = Infinity;
      r[2] = r[3] = -Infinity;
      for (j = 0; j < bords.length; j++) bords[j] = 0;
      var contour = CONTOURS[modele.groupe.name];
      for (i = 0; i < contour.length; i++) {
        projete.copy(contour[i]).multiply(modele.demi).applyQuaternion(rotation).add(position);
        forme.vue = versEcran(projete, regard) && forme.vue;
        r[0] = Math.min(r[0], projete.x);
        r[1] = Math.min(r[1], projete.y);
        r[2] = Math.max(r[2], projete.x);
        r[3] = Math.max(r[3], projete.y);
        for (j = 0; j < bords.length; j++) {
          bords[j] = Math.max(bords[j], (projete.x - forme.x) * DIRECTIONS[j][0] + (projete.y - forme.y) * DIRECTIONS[j][1]);
        }
      }
    }
    function voirFleche(forme, depart, sens, longueur, regard, neuve) {
      var s = forme.segment;
      forme.vue = true;
      for (var i = 0; i < 2; i++) {
        projete.copy(depart).addScaledVector(sens, i * longueur);
        forme.vue = versEcran(projete, regard) && forme.vue;
        s[2 * i] = projete.x;
        s[2 * i + 1] = projete.y;
      }
      forme.x = s[2];
      forme.y = s[3];
      forme.vue = forme.vue && dansImage(forme.x, forme.y);
      if (!forme.vue) return;
      var x = s[2] - s[0], y = s[3] - s[1], n = Math.hypot(x, y), unite = grandeur(regard, depart);
      // Vue presque par la pointe, une flèche n'a plus de direction à l'écran : la dernière est gardée, sauf si elle apparaît.
      if (n > SANS_DIRECTION || neuve && n > 0) {
        forme.ux = x / n;
        forme.uy = y / n;
      }
      // Elle n'est alors plus qu'un disque : l'étiquette s'en écarte.
      forme.tete = Labo.RAYON_POINTE * unite;
      forme.rayon = forme.tete * Math.max(0, 1 - n / (longueur * unite));
    }
    var regardActuel = creerRegard();
    function majEtiquettes(dt) {
      lireRegard(regardActuel, camera, commandes.target);
      objets.forEach(function (modele) {
        var e = modele && modele.etiquette;
        if (!e) return;
        if (modele.groupe.visible) voirObjet(e.forme, modele, modele.groupe.position, modele.groupe.quaternion, regardActuel);
        else e.forme.vue = false;
      });
      vecteurs.forEach(function (fleche) {
        var e = fleche.etiquette;
        if (!e) return;
        if (fleche.groupe.visible) voirFleche(e.forme, fleche.groupe.position, fleche.sens, fleche.longueur, regardActuel, !e.affichee);
        else e.forme.vue = false;
      });
      suivreChoix(dt);
      etiquettes.placer(zone, dt, k * regardActuel.echelle);
    }

    // Le mouvement examiné est « releves », calculé depuis le début avec les réglages actuels. Après un réglage changé en
    // route il est faux : les états calculés depuis ce changement sont pris dans l'enregistrement, si la page le donne.
    function enregistrement() { return options.mouvement ? options.mouvement() : null; }
    function dernierMorceau(e) { return e.morceaux[e.morceaux.length - 1]; }
    function etatsDepuisChangement(e) {
      var points = e.points, morceau = dernierMorceau(e), etats = [], pas = RELEVE / Labo.PAS;
      for (var i = points.length - 1; i > 0 && points[i - 1].morceau === morceau; i--);
      for (var debut = points[i].n; i < points.length && points[i].n <= debut + DUREE_RELEVEE / Labo.PAS; i++) {
        if (points[i].n >= debut + etats.length * pas || i === points.length - 1) etats.push(points[i]);
      }
      return etats;
    }

    // Le mouvement entier vu d'ici, pour choisir la place des étiquettes. Interruptible, comme Etiquettes.choisir.
    function* releverFormes(regard) {
      var suite = enregistrement(), vu = { formes: [], lignes: [], poids: [], echelle: k * regard.echelle };
      if (suite && suite.morceaux.length < 2) suite = null;
      var images = suite ? etatsDepuisChangement(suite) : releves;
      var position = new THREE.Vector3(), rotation = new THREE.Quaternion(), tour = new THREE.Quaternion(), sens = new THREE.Vector3();
      var HAUT = new THREE.Vector3(0, 1, 0), AVANT = new THREE.Vector3(0, 0, 1);
      function releverObjet(o, modele, formes) {
        var e = modele && modele.etiquette;
        if (!e || !fini3(o.centre) || !(modele.rayon || modele.demi)) return;
        if (o.type === 'bloc') rotation.setFromAxisAngle(AVANT, o.rotationZ);
        else if (o.type === 'cylindre') {
          rotation.setFromUnitVectors(HAUT, sens.fromArray(o.axe).normalize()).multiply(tour.setFromAxisAngle(HAUT, o.rotation));
        }
        voirObjet(formes[e.rang], modele, place(position, o.centre), rotation, regard);
      }
      function releverLigne(o, lignes) {
        if (!fini3(o.de) || !fini3(o.a)) return;
        var devant = versEcran(place(projete, o.de), regard), ligne = [projete.x, projete.y, 0, 0];
        devant = versEcran(place(projete, o.a), regard) && devant;
        ligne[2] = projete.x;
        ligne[3] = projete.y;
        ligne.support = o.type === 'support';
        if (devant) lignes.push(ligne);
      }
      function releverFleche(v, e, forme, avant) {
        if (!e || !fini3(v.origine) || !fini3(v.composantes)) return;
        if (avant) {
          forme.ux = avant[e.rang].ux;
          forme.uy = avant[e.rang].uy;
        }
        var norme = Math.hypot.apply(null, v.composantes), longueur = norme > 0 ? FLECHE * norme / references[v.unite] : 0;
        if (!(longueur > FLECHE_MIN)) return;
        voirFleche(forme, place(position, v.origine), sens.fromArray(v.composantes).divideScalar(norme), longueur, regard,
          !avant || !avant[e.rang].vue);
      }
      for (var t = 0; t < images.length; t++) {
        var image = images[t], lignes = [], avant = vu.formes[t - 1];
        if (suite) image = fiche.positions(image.y, image.morceau.p, image.morceau.o, image.n * Labo.PAS);
        var formes = etiquettes.liste.map(function (e) { return creerForme(!!e.forme.rect); });
        for (var i = 0; i < objets.length; i++) {
          releverObjet(image.objets[i], objets[i], formes);
          releverLigne(image.objets[i], lignes);
        }
        for (i = 0; i < vecteurs.length; i++) {
          var e = vecteurs[i].etiquette;
          if (e) releverFleche(image.vecteurs[i], e, formes[e.rang], avant);
        }
        vu.formes.push(formes);
        vu.lignes.push(lignes);
        // La dernière image d'un mouvement fini reste longtemps sous les yeux.
        vu.poids.push(t === images.length - 1 ? 0.1 : 0.9 / Math.max(1, images.length - 1));
        if (t % 8 === 7) yield;
      }
      return vu;
    }

    // Quand refaire le choix : à une nouvelle vue, vers laquelle les étiquettes glissent en même temps que la caméra ;
    // quand le regard, la taille ou le mouvement ont changé, une fois l'image immobile.
    // choixVoulu : 'net', tout de suite et sans glisser ; 'vue' ; 'garder', en changeant le moins possible ; ou null.
    var releves = [], choixVoulu = 'net', choixEnCours = null;
    var regardChoisi = new THREE.Matrix4(), dernierRegard = new THREE.Matrix4(), immobile = 0, morceauChoisi = null;
    function demanderChoix(sorte) {
      choixEnCours = null;
      immobile = 0;
      if (choixVoulu !== 'net') choixVoulu = sorte;
    }
    function eloigne(a, b) {
      return a.elements.some(function (x, i) { return Math.abs(x - b.elements[i]) > 1e-3 * (1 + Math.abs(x)); });
    }
    function* choisirPlaces(regard, garder) {
      var limites = zone.slice(), vu = yield* releverFormes(regard);
      yield* etiquettes.choisir(vu, limites, garder);
    }
    function commencerChoix(c, cible) {
      var regard = creerRegard();
      lireRegard(regard, c, cible);
      regardChoisi.copy(regard.matrice);
      choixEnCours = choisirPlaces(regard, choixVoulu !== 'net' && choixVoulu !== 'vue');
      if (choixVoulu === 'net') {
        etiquettes.net = true;
        while (!choixEnCours.next().done);
        choixEnCours = null;
      }
      choixVoulu = null;
    }
    function suivreChoix(dt) {
      var e = enregistrement(), morceau = e && dernierMorceau(e);
      immobile += 1000 * dt;
      if (morceau !== morceauChoisi) {
        if (morceauChoisi) demanderChoix('garder');
        morceauChoisi = morceau;
      }
      if (eloigne(regardActuel.matrice, dernierRegard)) {
        immobile = 0;
        dernierRegard.copy(regardActuel.matrice);
        if (choixEnCours && !transition) demanderChoix('garder');      // l'élève tourne la vue : ce choix ne servirait à rien
      }
      if (choixVoulu === 'net') commencerChoix(camera, commandes.target);
      else if (transition) {
        if (choixVoulu !== 'vue') return avancerChoix();
        var c = camera.clone(), fin = transition.fin;
        c.position.setFromSpherical(fin.ecart).add(fin.cible);
        c.lookAt(fin.cible);
        c.updateMatrixWorld();
        commencerChoix(c, fin.cible);
      } else if (immobile >= STABLE && (choixVoulu || !choixEnCours && eloigne(regardActuel.matrice, regardChoisi))) {
        // La suite est peut-être encore en calcul.
        var pret = !e || e.arret !== null || (e.fin - morceau.n) * Labo.PAS >= DUREE_RELEVEE;
        if (pret || immobile > PATIENCE) commencerChoix(camera, commandes.target);
      }
      avancerChoix();
    }
    function avancerChoix() {
      for (var debut = performance.now(); choixEnCours && performance.now() - debut < CHOIX_MS;) {
        if (choixEnCours.next().done) choixEnCours = null;
      }
    }

    // --- Caméra ---
    var commandes = new THREE.OrbitControls(camera, canvas);
    commandes.enableDamping = true;
    commandes.dampingFactor = 0.09;
    commandes.minDistance = 0.8;
    commandes.maxDistance = 40;
    // Deux doigts qui zooment glissent toujours un peu : la scène sortirait de l'écran.
    if (options.tactile) commandes.enablePan = false;
    var vue = 0, vueLibre = false, transition = null;
    function interrompre() {                      // l'utilisateur prend la main
      vueLibre = true;
      transition = null;
    }
    commandes.addEventListener('start', interrompre);

    function cadrage(direction) {
      var c = Labo.cadrer({ min: boite.min.toArray(), max: boite.max.toArray() }, direction,
        FOV, camera.aspect);
      var cible = new THREE.Vector3().fromArray(c.cible);
      return { cible: cible,
        ecart: new THREE.Spherical().setFromVector3(new THREE.Vector3().fromArray(c.position).sub(cible)) };
    }
    function poser(cible, ecart) {
      commandes.target.copy(cible);
      camera.position.setFromSpherical(ecart.makeSafe()).add(cible);
      camera.lookAt(cible);
    }

    // OrbitControls garde un reste de mouvement après un geste ; il ne l'oublie que sans amorti.
    function arreterInertie() {
      var position = camera.position.clone(), cible = commandes.target.clone();
      commandes.enableDamping = false;
      commandes.update();
      commandes.enableDamping = true;
      camera.position.copy(position);
      commandes.target.copy(cible);
      camera.lookAt(cible);
    }

    function allerVue(i, immediat) {
      if (detruite || !fiche.vues[i]) return;
      vue = i;
      vueLibre = false;
      arreterInertie();
      var fin = cadrage(fiche.vues[i].direction);
      if (immediat || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        transition = null;
        poser(fin.cible, fin.ecart);
        return;
      }
      var debut = new THREE.Spherical().setFromVector3(camera.position.clone().sub(commandes.target));
      var tour = 2 * Math.PI, ecartAngle = fin.ecart.theta - debut.theta;
      debut.theta += tour * Math.round(ecartAngle / tour);     // par le plus court chemin
      transition = { debut: performance.now(), cible: commandes.target.clone(), ecart: debut, fin: fin };
      demanderChoix('vue');
    }

    // Remet la scène dans le cadre : vue choisie, ou direction donnée par l'utilisateur.
    function cadrerRegard() {
      if (!vueLibre) {
        allerVue(vue, true);
        return;
      }
      arreterInertie();
      var fin = cadrage(commandes.target.clone().sub(camera.position).toArray());
      poser(fin.cible, fin.ecart);
    }

    // Le regard, à rendre à une autre scène de la même fiche : direction, part de la distance normale et, si
    // la scène a été déplacée, de combien.
    function regard() {
      var ecart = camera.position.clone().sub(commandes.target), normal = cadrage(ecart.clone().negate().toArray());
      return { vue: vue, libre: vueLibre, direction: ecart.clone().negate().normalize().toArray(),
        zoom: ecart.length() / normal.ecart.radius, decalage: commandes.target.distanceTo(normal.cible) };
    }
    function reprendre(r) {
      if (detruite) return;
      if (!r.libre) {
        allerVue(r.vue, true);
        return;
      }
      vue = r.vue;
      vueLibre = true;
      transition = null;
      arreterInertie();
      var fin = cadrage(r.direction);
      fin.ecart.radius *= r.zoom;
      poser(fin.cible, fin.ecart);
    }

    function majCamera(maintenant) {
      if (!transition) {
        commandes.update();
        return;
      }
      var u = Math.min(1, (maintenant - transition.debut) / TRANSITION), f = u * u * (3 - 2 * u);
      var a = transition.ecart, b = transition.fin.ecart;
      poser(transition.cible.clone().lerp(transition.fin.cible, f), new THREE.Spherical(
        a.radius + (b.radius - a.radius) * f, a.phi + (b.phi - a.phi) * f, a.theta + (b.theta - a.theta) * f));
      if (u === 1) {
        transition = null;
      }
    }

    // --- Taille et qualité ---
    var niveau = 0, qualites = options.tactile ? QUALITES_TACTILE : QUALITES;
    function appliquerQualite() {
      var q = qualites[niveau];
      renderer.setPixelRatio(options.tactile ? Math.min(q.resolution, window.devicePixelRatio || 1) : q.resolution);
      lumiere.principale.castShadow = q.ombres;
    }

    // La caméra vise la zone libre, au format et à l'angle habituels ; le reste de l'image déborde autour.
    function viser(l, h, marges) {
      var m = marges || { haut: 0, droite: 0, bas: 0, gauche: 0 };
      // Des panneaux qui ne laissent presque rien : mieux vaut un mouvement caché en partie que minuscule.
      if (l - m.gauche - m.droite < 120 || h - m.haut - m.bas < 90) m = { haut: 0, droite: 0, bas: 0, gauche: 0 };
      zone = [m.gauche, m.haut, l - m.droite, h - m.bas];
      hauteurLibre = zone[3] - zone[1];
      camera.aspect = (zone[2] - zone[0]) / hauteurLibre;
      if (m.haut || m.droite || m.bas || m.gauche) camera.setViewOffset(zone[2] - zone[0], hauteurLibre, -m.gauche, -m.haut, l, h);
      else camera.clearViewOffset();
      camera.updateProjectionMatrix();
    }
    function redimensionner() {
      if (detruite) return;
      largeur = Math.max(1, conteneur.clientWidth);
      hauteur = Math.max(1, conteneur.clientHeight);
      renderer.setSize(largeur, hauteur, false);
      viser(largeur, hauteur, options.marges && options.marges());
      cadrerRegard();
      // Changer la taille efface l’image : elle est redessinée tout de suite, sans clignoter.
      if (objets && !perdue && !contexte.isContextLost()) renderer.render(scene, camera);
    }

    // Une image du mouvement à cet instant, sans flèches ni étiquettes, sur fond transparent : un canevas de l × h px.
    // La scène affichée est redessinée aussitôt après, telle qu'elle était. theme : 'image' par défaut.
    function photographier(l, h, theme) {
      if (detruite || perdue || !objets || contexte.isContextLost()) return null;
      var avant = { theme: atelier.theme, position: camera.position.clone(), cible: commandes.target.clone() };
      var fleches = vecteurs.map(function (v) { return v.groupe.visible; });
      var image = document.createElement('canvas');
      image.width = l;
      image.height = h;
      ignorer = true;
      atelier.peindre(theme || 'image');
      vecteurs.forEach(function (v) { v.groupe.visible = false; });
      renderer.setPixelRatio(1);
      renderer.setSize(2 * l, 2 * h, false);
      viser(2 * l, 2 * h);
      var direction = vueLibre ? commandes.target.clone().sub(camera.position).toArray() : fiche.vues[vue].direction;
      var c = Labo.cadrer({ min: cadree.min.toArray(), max: cadree.max.toArray() }, direction, FOV, camera.aspect);
      camera.position.fromArray(c.position);
      camera.lookAt(new THREE.Vector3().fromArray(c.cible));
      renderer.render(scene, camera);
      image.getContext('2d').drawImage(canvas, 0, 0, l, h);

      atelier.peindre(avant.theme);
      vecteurs.forEach(function (v, i) { v.groupe.visible = fleches[i]; });
      appliquerQualite();
      renderer.setSize(largeur, hauteur, false);
      viser(largeur, hauteur, options.marges && options.marges());
      camera.position.copy(avant.position);
      camera.lookAt(avant.cible);
      renderer.render(scene, camera);
      return image;
    }

    // Cadence réelle, mesurée par tranches de 2 s. Un onglet caché ou un arrêt isolé ne compte
    // pas ; deux longues attentes de suite sont de la lenteur.
    var mesure = { images: 0, duree: -1000 };     // la première seconde sert au démarrage
    var ignorer = false;               // un recadrage vient de bloquer la page : ce n'est pas une image lente
    var attente = false;
    function surveiller(intervalle) {
      if (ignorer) {
        ignorer = false;
        return;
      }
      var longue = intervalle > 250, isolee = longue && !attente;
      attente = longue && !document.hidden;
      if (isolee || document.hidden) return;
      mesure.duree += intervalle;
      if (mesure.duree > 0) mesure.images++;
      if (mesure.duree < 2000) return;
      var suivant = Labo.choisirQualite(1000 * mesure.images / mesure.duree, niveau,
        options.tactile ? LENTEUR_TACTILE : LENTEUR);
      mesure.images = 0;
      mesure.duree = 0;
      if (suivant !== niveau) {
        niveau = suivant;
        mesure.duree = -1000;
        appliquerQualite();
      }
    }

    // iOS reprend souvent la carte graphique à une application en arrière-plan. L'événement peut manquer : au
    // retour, la page appelle aussi verifier().
    var perdue = false;
    function perdre() {
      if (detruite || perdue) return;
      perdue = true;
      if (options.surPerte) options.surPerte();
    }
    canvas.addEventListener('webglcontextlost', perdre);

    var detruite = false, derniere = performance.now();
    adopter(parcourir(fiche));
    appliquerQualite();
    redimensionner();

    return {
      camera: camera,
      racine: racine,
      renderer: renderer,
      allerVue: function (i, immediat) {
        allerVue(i, immediat);
        if (!transition) demanderChoix('net');
      },
      redimensionner: redimensionner,
      photographier: photographier,
      peindre: function (theme) { if (!detruite) atelier.peindre(theme); },
      regard: regard,
      reprendre: reprendre,
      verifier: function () { if (contexte.isContextLost()) perdre(); },

      // À appeler après un changement de réglage : la scène est remise à l'échelle et recadrée sur
      // le nouveau mouvement, sans changer la direction du regard choisie par l'utilisateur.
      recadrer: function (p, o) {
        if (detruite) return;
        ignorer = true;
        demanderChoix('garder');
        var parcours = parcourir(fiche, p, o), nouvelle = boiteObjets(parcours.etendue);
        var taille = nouvelle.getSize(new THREE.Vector3()), ancienne = cadree.getSize(new THREE.Vector3());
        // Déjà bien cadré : ne rien bouger, pour que la vue ne saute pas à chaque cran d'un curseur.
        if (cadree.clone().expandByScalar(0.02).containsBox(nouvelle) &&
            boite.clone().expandByScalar(0.02).containsBox(boiteEntiere(parcours)) &&
            taille.length() > 0.7 * ancienne.length()) {
          references = parcours.normes;           // les flèches, elles, suivent toujours les réglages
          releves = parcours.images;
          return;
        }
        adopter(parcours);
        effacerTraces();
        cadrerRegard();
      },
      // caches, facultatif : rangs des vecteurs que l’élève a décochés.
      vecteursVisibles: function (visibles, caches) {
        montrerVecteurs = !!visibles;
        vecteursCaches = new Set(caches);
      },
      // Place de chaque étiquette montrée, pour les tests. ancre : pointe de la flèche ou centre de l’objet, px.
      placesEtiquettes: function () {
        return etiquettes.liste.filter(function (e) { return e.affichee; }).map(function (e) {
          return { rang: e.rang, texte: e.element.textContent, choix: e.choix, rect: e.rect.slice(), ancre: [e.forme.x, e.forme.y], vecteur: !!e.forme.segment };
        });
      },

      // L'instant montré a sauté à t : les traces sont refaites depuis chemin, [{t, points}] avec un point par
      // objet « trajectoire », et les grains en l'air disparaissent. À appeler avant rendre(). Renvoie faux si la
      // scène n'a encore rien dessiné.
      retracer: function (chemin, t) {
        if (detruite || !objets) return false;
        effacerTraces();
        if (Math.abs(t - tempsPrecedent) > SAUT) etiquettes.net = true;
        objets.filter(function (modele) { return modele && modele.retracer; }).forEach(function (modele, i) {
          modele.retracer(chemin.map(function (c) { return [c.t, c.points[i]]; }), t, contexteObjets);
        });
        tempsPrecedent = t;
        return true;
      },

      // dt : secondes d'écran écoulées dans le mouvement (0 en pause). t : temps d'écran du moteur ;
      // s'il recule, le mouvement a recommencé et les traces sont effacées. Sans t, le temps avance de dt.
      rendre: function (y, p, o, dt, t) {
        if (detruite || perdue) return;
        var maintenant = performance.now(), intervalle = maintenant - derniere;
        derniere = maintenant;
        dt = dt > 0 ? dt : 0;
        if (t === undefined) t = tempsPrecedent + dt;
        var image = fiche.positions(y, p, o, t);
        if (!objets) construire(image);
        if (t < tempsPrecedent) effacerTraces();
        tempsPrecedent = t;
        majObjets(image, dt);
        majVecteurs(image, dt);
        majCamera(maintenant);
        scene.updateMatrixWorld();
        camera.updateMatrixWorld();
        majEtiquettes(intervalle / 1000);
        renderer.render(scene, camera);
        surveiller(intervalle);
      },

      detruire: function () {
        if (detruite) return;
        detruite = true;
        canvas.removeEventListener('webglcontextlost', perdre);
        commandes.removeEventListener('start', interrompre);
        commandes.dispose();
        Labo.libererGeometries(racine);
        atelier.liberer();
        lumiere.principale.shadow.dispose();
        reflets.dispose();
        renderer.dispose();
        if (!contexte.isContextLost()) renderer.forceContextLoss();
        cadre.remove();
      }
    };
  }
})(window.Labo = window.Labo || {});
