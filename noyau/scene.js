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
  // flèches et réservoirs à garder dans le cadre.
  function parcourir(fiche, p, o) {
    var normes = Object.create(null), fleches = [], reservoirs = [];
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
      return image;
    };
    return { etendue: Labo.etendue(temoin, p, o), normes: normes, fleches: fleches, reservoirs: reservoirs };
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

  var ECART = 7;                       // px entre une étiquette et ce qu'elle nomme
  var DISTANCES = [0, 20, 44, 74, 110, 160];
  var DEMI = Math.SQRT1_2;
  var DIRECTIONS = [[DEMI, -DEMI], [0, -1], [1, 0], [-DEMI, -DEMI], [-1, 0], [DEMI, DEMI], [0, 1], [-DEMI, DEMI]];
  var MARGE_LIGNE = 16;                // px gardés, si possible, autour des fils, tiges et supports
  var PATIENCE = 2;                    // s : un nom d’objet caché moins longtemps ne change pas de place
  var COLLE = 3;                       // px entre la pointe d’une flèche et son étiquette
  var SANS_DIRECTION = 5;              // px : longueur à l’écran sous laquelle la direction d’une flèche ne veut rien dire

  function croise(a, b) { return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]; }

  // Le segment s = [x1, y1, x2, y2] passe-t-il dans le rectangle r ?
  function traverse(s, r) {
    var t0 = 0, t1 = 1;
    for (var i = 0; i < 2; i++) {
      var d = s[i + 2] - s[i], a = r[i] - s[i], b = r[i + 2] - s[i];
      if (Math.abs(d) < 1e-9) {
        if (a > 0 || b < 0) return false;
      } else {
        t0 = Math.max(t0, Math.min(a / d, b / d));
        t1 = Math.min(t1, Math.max(a / d, b / d));
      }
    }
    return t0 <= t1;
  }

  // Une étiquette nomme un rectangle de l'écran (objet) ou un segment (flèche).
  function Etiquettes(couche) {
    this.couche = couche;
    this.liste = [];
    this.lignes = [];                  // fils, tiges et supports à l'écran, à éviter si possible
    this.nbLignes = 0;
  }

  Etiquettes.prototype.ajouter = function (texte, couleur) {
    // Couleurs et police dans style.css.
    var e = element('div', 'position:absolute;left:0;top:0;visibility:hidden;white-space:nowrap');
    e.className = 'labo-etiquette';
    if (couleur) Labo.teinter(e, couleur);
    e.textContent = texte;
    this.couche.appendChild(e);
    var etiquette = { element: e, l: 0, h: 0, visible: false, affichee: false, objet: null, segment: null,
      x: 0, y: 0, rayon: 0, points: [],          // silhouette de l'objet : centre, et rayon ou coins
      rect: [0, 0, 0, 0], choix: -1, attente: 0, ux: 0, uy: -1 };
    this.liste.push(etiquette);
    return etiquette;
  };

  // Après un changement de vue : les noms d’objets choisissent une nouvelle place.
  Etiquettes.prototype.replacer = function () { this.liste.forEach(function (e) { e.choix = -1; }); };

  // Au bout de sa flèche pour un vecteur, toujours : elle ne l'évite pas et n'évite rien. Un objet garde la même place
  // à côté de lui ; elle est choisie au départ, puis changée seulement si une autre étiquette la cache longtemps.
  // zone : [gauche, haut, droite, bas], la partie de l'image que rien ne recouvre.
  Etiquettes.prototype.placer = function (zone, dt) {
    var essai = [0, 0, 0, 0], large = [0, 0, 0, 0], lignes = this.lignes, nbLignes = this.nbLignes;
    var visibles = this.liste.filter(function (e) { return e.visible; });
    var fleches = visibles.filter(function (e) { return e.segment; }), noms = visibles.filter(function (e) { return !e.segment; });
    var actives = fleches.concat(noms);

    // Demi-largeur de la silhouette de l'objet dans la direction (ux, uy), depuis son centre.
    function bord(e, ux, uy) {
      for (var q = 0, max = 0; q < e.points.length; q += 2) {
        max = Math.max(max, (e.points[q] - e.x) * ux + (e.points[q + 1] - e.y) * uy);
      }
      return max + e.rayon;
    }
    // Rectangle centré en (x, y), ramené dans la zone.
    function centrer(e, x, y) {
      var cx = Math.min(Math.max(x, zone[0] + e.l / 2 + 3), zone[2] - e.l / 2 - 3);
      var cy = Math.min(Math.max(y, zone[1] + e.h / 2 + 3), zone[3] - e.h / 2 - 3);
      essai[0] = cx - e.l / 2;
      essai[1] = cy - e.h / 2;
      essai[2] = cx + e.l / 2;
      essai[3] = cy + e.h / 2;
    }
    function poser(e) {
      for (var k = 0; k < 4; k++) e.rect[k] = essai[k];
      e.element.style.transform = 'translate(' + essai[0].toFixed(1) + 'px,' + essai[1].toFixed(1) + 'px)';
    }
    function cachee(i) {
      for (var j = 0; j < i; j++) if (croise(essai, actives[j].rect)) return true;
      return false;
    }
    // Place numéro n d'un objet : juste au bord de sa silhouette, ou plus loin.
    function essayer(e, n) {
      var u = DIRECTIONS[n % DIRECTIONS.length], g = ECART + DISTANCES[Math.floor(n / DIRECTIONS.length)];
      var loin = bord(e, u[0], u[1]) + g + (Math.abs(u[0]) * e.l + Math.abs(u[1]) * e.h) / 2;
      var x = e.x + u[0] * loin, y = e.y + u[1] * loin;
      centrer(e, x, y);
      return Math.hypot((essai[0] + essai[2]) / 2 - x, (essai[1] + essai[3]) / 2 - y);     // rentrée dans l'image
    }
    function choisir(e, i) {
      var meilleur = Infinity, choix = 0;
      for (var n = 0; n < DISTANCES.length * DIRECTIONS.length; n++) {
        var cout = 10 * essayer(e, n) + 40 * Math.floor(n / DIRECTIONS.length) + 3 * (n % DIRECTIONS.length), j;
        if (cachee(i)) cout += 20000;
        for (j = 0; j < actives.length; j++) {
          if (actives[j].segment && traverse(actives[j].segment, essai)) cout += 60;
          if (actives[j].objet && actives[j] !== e && croise(essai, actives[j].objet)) cout += 70;
        }
        for (j = 0; j < 4; j++) large[j] = essai[j] + (j < 2 ? -MARGE_LIGNE : MARGE_LIGNE);
        for (j = 0; j < nbLignes; j++) {
          // Près d'un support, l'étiquette semblerait nommer le support.
          if (traverse(lignes[j], essai)) cout += 38;
          else if (traverse(lignes[j], large)) cout += lignes[j].support ? 30 : 10;
        }
        if (cout < meilleur) {
          meilleur = cout;
          choix = n;
        }
      }
      return choix;
    }

    actives.forEach(function (e, i) {
      if (!e.l) {
        var taille = e.element.getBoundingClientRect();     // offsetWidth arrondirait par défaut
        e.l = Math.ceil(taille.width);
        e.h = Math.ceil(taille.height);
      }
      var s = e.segment;
      if (s) {
        // Vue presque par la pointe, une flèche n'a plus de direction à l'écran : la dernière est gardée.
        var n = Math.hypot(s[2] - s[0], s[3] - s[1]);
        if (n > SANS_DIRECTION || !e.affichee) {
          e.ux = n > 0 ? (s[2] - s[0]) / n : 0;
          e.uy = n > 0 ? (s[3] - s[1]) / n : -1;
        }
        var recul = COLLE + e.rayon + (Math.abs(e.ux) * e.l + Math.abs(e.uy) * e.h) / 2;
        centrer(e, s[2] + e.ux * recul, s[3] + e.uy * recul);
        poser(e);
        return;
      }
      if (e.choix < 0) e.choix = choisir(e, i);
      essayer(e, e.choix);
      e.attente = cachee(i) ? e.attente + dt : 0;
      if (e.attente > PATIENCE) {
        e.attente = 0;
        e.choix = choisir(e, i);
        essayer(e, e.choix);
      }
      poser(e);
    });

    this.liste.forEach(function (e) {
      if (e.visible !== e.affichee) {
        e.element.style.visibility = e.visible ? 'visible' : 'hidden';
        e.affichee = e.visible;
      }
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
  // de la scène recouverts par des panneaux ; le mouvement est cadré dans le reste.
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
        modele.etiquette = o.nom ? etiquettes.ajouter(o.nom) : null;
        racine.add(modele.groupe);
        return modele;
      });
      vecteurs = image.vecteurs.map(function (v) {
        var fleche = Labo.creerFleche(atelier, v.couleur);
        fleche.groupe.name = 'vecteur';
        fleche.etiquette = v.etiquette ? etiquettes.ajouter(v.etiquette, v.couleur) : null;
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
    function versEcran(v) {
      v.project(camera);
      v.x = (v.x + 1) / 2 * largeur;
      v.y = (1 - v.y) / 2 * hauteur;
      return v.z < 1;
    }
    function majLignes() {
      var n = 0;
      objets.forEach(function (modele, i) {
        var o = contexteObjets.objets[i];
        if (!modele || !modele.groupe.visible || !o.de) return;
        var s = etiquettes.lignes[n] || (etiquettes.lignes[n] = [0, 0, 0, 0]);
        var devant = versEcran(place(projete, o.de));
        s.support = o.type === 'support';
        s[0] = projete.x;
        s[1] = projete.y;
        devant = versEcran(place(projete, o.a)) && devant;
        s[2] = projete.x;
        s[3] = projete.y;
        if (devant) n++;
      });
      etiquettes.nbLignes = n;
    }
    // Ce qui est sorti de l’image ne garde pas son étiquette collée au bord.
    function dansImage(x, y) { return x >= 0 && x <= largeur && y >= 0 && y <= hauteur; }
    function majEtiquettes(dt) {
      objets.forEach(function (modele) {
        var e = modele && modele.etiquette;
        if (!e) return;
        e.visible = modele.groupe.visible;
        if (!e.visible) return;
        var r = e.objet || (e.objet = [0, 0, 0, 0]);
        if (modele.rayon) {                       // bille : disque de l'écran
          projete.copy(modele.groupe.position);
          var distance = projete.distanceTo(camera.position);
          e.visible = versEcran(projete) && dansImage(projete.x, projete.y);
          var rayon = modele.rayon / distance * hauteurLibre / 2 / Math.tan(FOV * Math.PI / 360);
          r[0] = projete.x - rayon;
          r[1] = projete.y - rayon;
          r[2] = projete.x + rayon;
          r[3] = projete.y + rayon;
          e.x = projete.x;
          e.y = projete.y;
          e.rayon = rayon;
          return;
        }
        r[0] = r[1] = Infinity;
        r[2] = r[3] = -Infinity;
        for (var i = 0; i < 8; i++) {
          projete.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1).multiply(modele.demi)
            .applyMatrix4(modele.groupe.matrixWorld);
          e.visible = versEcran(projete) && e.visible;
          r[0] = Math.min(r[0], projete.x);
          r[1] = Math.min(r[1], projete.y);
          r[2] = Math.max(r[2], projete.x);
          e.points[2 * i] = projete.x;
          e.points[2 * i + 1] = projete.y;
          r[3] = Math.max(r[3], projete.y);
        }
        e.x = (r[0] + r[2]) / 2;
        e.y = (r[1] + r[3]) / 2;
        e.visible = e.visible && dansImage(e.x, e.y);
      });
      vecteurs.forEach(function (fleche) {
        var e = fleche.etiquette;
        if (!e) return;
        e.visible = fleche.groupe.visible;
        if (!e.visible) return;
        var s = e.segment || (e.segment = [0, 0, 0, 0]);
        for (var i = 0; i < 2; i++) {
          projete.copy(fleche.groupe.position).addScaledVector(fleche.sens, i * fleche.longueur);
          e.visible = versEcran(projete) && e.visible;
          s[2 * i] = projete.x;
          s[2 * i + 1] = projete.y;
        }
        e.visible = e.visible && dansImage(s[2], s[3]);
        // Vue par la pointe, une flèche n'est plus qu'un disque : l'étiquette s'en écarte.
        var parUnite = hauteurLibre / 2 / Math.tan(FOV * Math.PI / 360) / fleche.groupe.position.distanceTo(camera.position);
        var raccourci = Math.hypot(s[2] - s[0], s[3] - s[1]) / (fleche.longueur * parUnite);
        e.rayon = Labo.RAYON_POINTE * parUnite * Math.max(0, 1 - raccourci);
      });
      majLignes();
      etiquettes.placer(zone, dt);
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
        etiquettes.replacer();
        return;
      }
      var debut = new THREE.Spherical().setFromVector3(camera.position.clone().sub(commandes.target));
      var tour = 2 * Math.PI, ecartAngle = fin.ecart.theta - debut.theta;
      debut.theta += tour * Math.round(ecartAngle / tour);     // par le plus court chemin
      transition = { debut: performance.now(), cible: commandes.target.clone(), ecart: debut, fin: fin };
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
        etiquettes.replacer();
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
      allerVue: allerVue,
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
        var parcours = parcourir(fiche, p, o), nouvelle = boiteObjets(parcours.etendue);
        var taille = nouvelle.getSize(new THREE.Vector3()), ancienne = cadree.getSize(new THREE.Vector3());
        // Déjà bien cadré : ne rien bouger, pour que la vue ne saute pas à chaque cran d'un curseur.
        if (cadree.clone().expandByScalar(0.02).containsBox(nouvelle) &&
            boite.clone().expandByScalar(0.02).containsBox(boiteEntiere(parcours)) &&
            taille.length() > 0.7 * ancienne.length()) {
          references = parcours.normes;           // les flèches, elles, suivent toujours les réglages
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
      // Place choisie par chaque étiquette montrée, pour les tests.
      placesEtiquettes: function () {
        return etiquettes.liste.filter(function (e) { return e.visible; }).map(function (e) { return { texte: e.element.textContent, choix: e.choix, rect: e.rect.slice(), pointe: e.segment ? e.segment.slice(2) : null }; });
      },

      // L'instant montré a sauté à t : les traces sont refaites depuis chemin, [{t, points}] avec un point par
      // objet « trajectoire », et les grains en l'air disparaissent. À appeler avant rendre(). Renvoie faux si la
      // scène n'a encore rien dessiné.
      retracer: function (chemin, t) {
        if (detruite || !objets) return false;
        effacerTraces();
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
