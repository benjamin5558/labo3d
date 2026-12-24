// Construction des objets de la scène : matières, textures et un modèle par type d'objet.
// Chaque fabrique renvoie {groupe, maj(o, ctx)} : maj place le modèle d'après les valeurs « o »
// (en mètres) et renvoie false si elles ne sont pas dessinables. Pour embellir un objet, il
// suffit de remplacer sa fabrique dans Labo.fabriques.
//
// ctx, fourni par la scène à chaque image :
//   k               unités de scène par mètre
//   place(v, p)     met dans le vecteur v le point p (mètres) en unités de scène
//   objets          valeurs de tous les objets de l'image
//   dt              secondes d'écran écoulées
//   surfaces        dessus des boîtes de sable, que les grains ne traversent pas
//   remplissage     à mettre à true si une boîte est en train de se remplir
(function (Labo) {
  'use strict';

  // Épaisseurs et tailles minimales, en unités de scène (la scène mesure 4 unités).
  var FIL = 0.0115, SUPPORT = 0.04, PLANCHE = 0.07, ANNEAU = 0.0115;
  var TAILLE_MIN = 0.045;              // demi-taille d'un objet trop petit pour être vu
  var GRAINS_MAX = 200;
  var RAYON_SOL = 9;
  // haut, bec : au-dessus et au-dessous du centre ; largeur : rayon hors tout.
  var ENTONNOIR = Labo.ENTONNOIR = { haut: 0.105, rayon: 0.22, bague: 0.05, rayonBague: 0.178, bec: -0.25, largeur: 0.23 };
  var REMPLISSAGE = 0.5;               // part de la boîte remplie par seconde, au plus

  // --- Outils de calcul ---

  // Créés à la première scène : le fichier se charge même si Three.js manque.
  var HAUT, va, vb, vc, qa;
  function preparer() {
    if (HAUT) return;
    HAUT = new THREE.Vector3(0, 1, 0);
    va = new THREE.Vector3();
    vb = new THREE.Vector3();
    vc = new THREE.Vector3();
    qa = new THREE.Quaternion();
  }

  function fini(x) { return typeof x === 'number' && isFinite(x); }
  function point(p) { return Array.isArray(p) && fini(p[0]) && fini(p[1]) && fini(p[2]); }
  function borner(x, min, max) { return Math.min(max, Math.max(min, x)); }
  function ecart(p, q) { return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }

  // Étire un maillage de hauteur 1 (axe y) du point a au point b.
  function tendre(maillage, a, b, rayon) {
    vc.subVectors(b, a);
    var l = vc.length();
    maillage.position.addVectors(a, b).multiplyScalar(0.5);
    maillage.scale.set(rayon, l, rayon);
    maillage.quaternion.setFromUnitVectors(HAUT, vc.multiplyScalar(1 / l));
  }

  function maillage(geometrie, matiere, nom) {
    var m = new THREE.Mesh(geometrie, matiere);
    m.castShadow = true;
    m.receiveShadow = true;
    if (nom) m.name = nom;
    return m;
  }

  function liberer(racine) {
    racine.traverse(function (o) {
      if (o.isInstancedMesh) o.dispose();
      if (o.geometry && !o.geometry.userData.partagee) o.geometry.dispose();
    });
  }

  // Modèle construit pour des dimensions données, puis étiré tant qu'elles changent peu :
  // un arrondi ou une paroi garde ainsi son épaisseur sans refaire la géométrie à chaque image.
  function modele(groupe, construire) {
    var base = null, contenu = null;
    return function (x, y, z) {
      if (!base || deforme(x / base.x) || deforme(y / base.y) || deforme(z / base.z)) {
        if (contenu) {
          groupe.remove(contenu);
          liberer(contenu);
        }
        contenu = construire(x, y, z);
        groupe.add(contenu);
        base = { x: x, y: y, z: z };
      }
      contenu.scale.set(x / base.x, y / base.y, z / base.z);
      return contenu;
    };
  }
  function deforme(rapport) { return !(rapport > 0.6 && rapport < 1.6); }

  // --- Géométries ---

  // Pavé aux arêtes arrondies ; coordonnées de texture en unités de scène, veines en long.
  function paveArrondi(l, h, p, rayon) {
    var n = 5, r = Math.min(rayon, l / 2, h / 2, p / 2);
    var g = new THREE.BoxGeometry(1, 1, 1, n, n, n);
    var pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
    var demi = new THREE.Vector3(l / 2 - r, h / 2 - r, p / 2 - r);
    var v = new THREE.Vector3(), d = new THREE.Vector3();
    for (var i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      d.set(v.x - Math.sign(v.x) * 0.5 / n, v.y - Math.sign(v.y) * 0.5 / n,
        v.z - Math.sign(v.z) * 0.5 / n).normalize();
      v.set(Math.sign(v.x) * demi.x, Math.sign(v.y) * demi.y, Math.sign(v.z) * demi.z);
      v.addScaledVector(d, r);
      pos.setXYZ(i, v.x, v.y, v.z);
      nor.setXYZ(i, d.x, d.y, d.z);
      var face = Math.floor(i / ((n + 1) * (n + 1)) / 2);      // 0 : x, 1 : y, 2 : z
      var a = face === 0 ? v.z : v.x, b = face === 1 ? v.z : v.y;
      var long = (face === 0 ? p : l) >= (face === 1 ? p : h);
      uv.setXY(i, (long ? a : b) + face * 0.37, (long ? b : a) + face * 0.21);
    }
    return g;
  }

  // Solide de révolution d'axe y ; profil : [[rayon, hauteur], …] du bas vers le haut.
  function tourner(profil, cotes) {
    return new THREE.LatheGeometry(profil.map(function (p) {
      return new THREE.Vector2(Math.max(p[0], 1e-5), p[1]);
    }), cotes || 48);
  }

  // Cylindre plein aux bords adoucis. Les points doublés gardent les faces planes.
  function disque(r, h) {
    var b = Math.min(0.012, r / 4, h / 4), y = h / 2;
    return tourner([[0, -y], [r - b, -y], [r - b, -y], [r, -y + b], [r, -y + b],
      [r, y - b], [r, y - b], [r - b, y], [r - b, y], [0, y]], 56);
  }

  function anneau(rayonInterieur, r, h) {
    var b = Math.min(0.014, (r - rayonInterieur) / 3, h / 3), y = h / 2, i = rayonInterieur;
    return tourner([[i, -y + b], [i + b, -y], [i + b, -y], [r - b, -y], [r - b, -y], [r, -y + b],
      [r, -y + b], [r, y - b], [r, y - b], [r - b, y], [r - b, y], [i + b, y], [i + b, y],
      [i, y - b], [i, y - b], [i, -y + b]], 56);
  }

  // Fil enroulé d'un tour complet autour de l'axe z ; drawRange n'en montre qu'un arc.
  var PAS_ARC = 180, COTES_ARC = 8;
  function tour(rayon, epaisseur) {
    var n = PAS_ARC, m = COTES_ARC, positions = [], normales = [], index = [];
    for (var i = 0; i <= n; i++) {
      var a = 2 * Math.PI * i / n;
      for (var j = 0; j < m; j++) {
        var b = 2 * Math.PI * j / m, nx = Math.cos(b);
        positions.push((rayon + epaisseur * nx) * Math.cos(a), (rayon + epaisseur * nx) * Math.sin(a),
          epaisseur * Math.sin(b));
        normales.push(nx * Math.cos(a), nx * Math.sin(a), Math.sin(b));
        if (i < n) {
          var p = i * m + j, q = i * m + (j + 1) % m;
          index.push(p, p + m, q, q, p + m, q + m);
        }
      }
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normales, 3));
    g.setIndex(index);
    return g;
  }

  // Ressort d'axe y : spires serrées contre deux bouts droits dans l'axe.
  function helice(rayon, longueur, spires, epaisseur) {
    var bout = Math.min(0.12, longueur * 0.12);
    var courbe = new THREE.Curve();
    courbe.getPoint = function (t, cible) {
      var u = borner((t - 0.06) / 0.88, 0, 1);
      var ouverture = borner(Math.min(t, 1 - t) / 0.06, 0, 1);
      var r = rayon * ouverture * ouverture * (3 - 2 * ouverture), a = 2 * Math.PI * spires * u;
      var y = t < 0.06 ? bout * t / 0.06 : t > 0.94 ? longueur - bout * (1 - t) / 0.06 :
        bout + (longueur - 2 * bout) * u;
      return (cible || new THREE.Vector3()).set(r * Math.cos(a), y - longueur / 2, r * Math.sin(a));
    };
    return new THREE.TubeGeometry(courbe, borner(spires * 22, 60, 1400), epaisseur, 8, false);
  }

  // --- Matières ---

  // Suite de nombres de 0 à 1, toujours la même : les textures ne changent pas d'un jour à l'autre.
  function tirage(graine) {
    var x = graine;
    return function () {
      x = (x * 16807) % 2147483647;
      return x / 2147483647;
    };
  }

  function toile(l, h, dessiner) {
    var canvas = document.createElement('canvas');
    canvas.width = l;
    canvas.height = h;
    dessiner(canvas.getContext('2d'), l, h);
    var t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  }

  var TEXTURES = {
    // Veines claires, teintées ensuite par la couleur de l'objet.
    bois: function () {
      var t = toile(1024, 512, function (c, l, h) {
        var hasard = tirage(7);
        c.fillStyle = '#fbf6ee';
        c.fillRect(0, 0, l, h);
        for (var i = 0; i < 260; i++) {
          var y = hasard() * h, creux = 2 + hasard() * 9, tours = 1 + Math.floor(hasard() * 2);
          var phase = hasard() * 6.28;
          c.strokeStyle = 'rgba(' + (hasard() < 0.7 ? '122,78,38,' : '255,250,240,') +
            (0.05 + hasard() * 0.13).toFixed(3) + ')';
          c.lineWidth = 0.6 + hasard() * hasard() * 7;
          c.beginPath();
          // Une onde entière sur la largeur : la texture se raccorde.
          for (var x = -8; x <= l + 8; x += 16) {
            c.lineTo(x, y + creux * Math.sin(phase + tours * 2 * Math.PI * x / l));
          }
          c.stroke();
        }
        for (i = 0; i < 2600; i++) {               // pores courts
          c.fillStyle = 'rgba(92,56,26,' + (0.05 + hasard() * 0.12).toFixed(3) + ')';
          c.fillRect(hasard() * l, hasard() * h, 5 + hasard() * 26, 1);
        }
      });
      t.encoding = THREE.sRGBEncoding;
      return t;
    },
    sable: function () {
      var t = toile(256, 256, function (c, l, h) {
        var hasard = tirage(11), teintes = ['#e8cd93', '#c9a561', '#b8924e', '#f0dbab', '#a1803f'];
        c.fillStyle = '#d6b679';
        c.fillRect(0, 0, l, h);
        for (var i = 0; i < 15000; i++) {
          c.fillStyle = teintes[Math.floor(hasard() * teintes.length)];
          c.fillRect(hasard() * l, hasard() * h, 1.5, 1.5);
        }
      });
      t.repeat.set(2.5, 2.5);
      t.encoding = THREE.sRGBEncoding;
      return t;
    },
    // Rayures fines du métal brossé : elles font varier la rugosité, pas la couleur.
    brosse: function () {
      return toile(256, 256, function (c, l, h) {
        var hasard = tirage(5);
        c.fillStyle = '#b4b4b4';
        c.fillRect(0, 0, l, h);
        for (var i = 0; i < 900; i++) {
          var g = Math.floor(110 + hasard() * 145);
          c.fillStyle = 'rgba(' + g + ',' + g + ',' + g + ',0.35)';
          c.fillRect(0, hasard() * h, l, 0.5 + hasard() * 1.4);
        }
      });
    }
  };

  var MATIERES = {
    acier: function (a, c) {
      return standard({ color: a.teinte(c || '#cdd3da'), metalness: 0.9, roughness: 0.42,
        roughnessMap: a.texture('brosse') });
    },
    chrome: function (a, c) {
      return standard({ color: a.teinte(c || '#e4e8ee').lerp(new THREE.Color(1, 1, 1), 0.55),
        metalness: 1, roughness: 0.17 });
    },
    laiton: function (a, c) {
      return standard({ color: a.teinte(c || '#d4af37'), metalness: 0.95, roughness: 0.24 });
    },
    bois: function (a, c) {
      return standard({ color: a.teinte(c || '#dcb886'), map: a.texture('bois'), roughness: 0.62 });
    },
    laque: function (a, c) {
      return new THREE.MeshPhysicalMaterial({ color: a.teinte(c || '#7d8a99'), roughness: 0.48,
        clearcoat: 0.55, clearcoatRoughness: 0.16 });
    },
    sable: function (a) { return standard({ map: a.texture('sable'), roughness: 0.95 }); },
    fil: function (a) { return standard({ color: a.ton('fil'), roughness: 0.75 }); },
    caoutchouc: function (a) { return standard({ color: a.ton('caoutchouc'), roughness: 0.85 }); },
    entonnoir: function (a) {
      var m = MATIERES.acier(a);
      m.side = THREE.DoubleSide;
      return m;
    },
    repere: function (a) { return standard({ color: a.ton('marque'), roughness: 0.6 }); },
    verre: function (a, c) {
      return new THREE.MeshPhysicalMaterial({ color: teinte(c), transparent: true, opacity: 0.3,
        roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.04, depthWrite: false });
    },
    tranche: function (a, c) {
      return new THREE.MeshPhysicalMaterial({
        color: teinte(c).multiply(new THREE.Color(0.36, 0.6, 0.55)), transparent: true, opacity: 0.72,
        roughness: 0.12, clearcoat: 0.8, depthWrite: false });
    },
    arete: function (a, c) {
      return new THREE.LineBasicMaterial({ color: teinte(c).multiply(new THREE.Color(0.45, 0.68, 0.62)),
        transparent: true, opacity: 0.8 });
    },
    ombre: function (a) { return new THREE.ShadowMaterial({ opacity: a.palette.ombre }); },
    // Sol de studio : tache de lumière qui se fond dans le décor, et ombres. En une seule passe, car il couvre
    // presque toute l'image. Vu de profil, le sol serait une bande à bord net : il s'efface.
    sol: function (a) {
      var m = new THREE.ShadowMaterial({ opacity: a.palette.ombre, depthWrite: false });
      m.userData.reglages = { halo: { value: a.palette.halo }, etendue: { value: a.palette.etendue } };
      m.onBeforeCompile = function (s) {
        Object.assign(s.uniforms, m.userData.reglages);
        s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec2 vSol; varying vec3 vRegard;\nvoid main() {\nvSol = position.xz;' +
          'vRegard = cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz;');
        s.fragmentShader = s.fragmentShader.replace('void main() {', 'varying vec2 vSol; varying vec3 vRegard;\n' +
          'uniform float halo; uniform float etendue;\nvoid main() {')
          .replace(/gl_FragColor = [^;]+;/, 'float profil = smoothstep(0.02, 0.3, abs(normalize(vRegard).y));' +
            'float bord = cos(min(1.0, length(vSol) / (RAYON_SOL * etendue)) * 1.5708); bord *= bord;' +
            'float ombre = opacity * (1.0 - getShadowMask()) * profil * min(1.0, 2.0 * bord);' +
            'float eclat = halo * bord * profil;' +
            'float a = ombre + eclat * (1.0 - ombre);' +
            // Puissance 2,2 : Three.js encode ensuite la couleur pour l'écran.
            'gl_FragColor = vec4(vec3(pow(eclat * (1.0 - ombre) / max(a, 1e-4), 2.2)), a);')
          .replace('RAYON_SOL', RAYON_SOL.toFixed(1));
      };
      m.toneMapped = false;
      return m;
    }
  };

  function standard(options) {
    return new THREE.MeshStandardMaterial(Object.assign({ metalness: 0 }, options));
  }
  function teinte(couleur) { return new THREE.Color(couleur).convertSRGBToLinear(); }

  // Matière suggérée par la couleur : gris clair, doré, brun, ou peinture pour le reste.
  function genre(couleur, metal) {
    var c = new THREE.Color(couleur).getHSL({});
    var h = c.h * 360;
    if (c.s < 0.22 && c.l > 0.4) return metal;
    if (h > 41 && h < 54 && c.s > 0.45 && c.s < 0.85 && c.l < 0.65) return 'laiton';
    if (h > 18 && h < 42 && c.s > 0.2 && c.s < 0.66 && c.l > 0.2 && c.l < 0.82) return 'bois';
    return 'laque';
  }

  // Ce qui dépend du fond. « image » : les cartes de l'accueil, les mêmes dans les deux thèmes.
  // halo : force de la tache de lumière au sol ; etendue : part du sol qu'elle couvre.
  var PALETTES = {
    clair: { fil: '#3f4650', caoutchouc: '#3a424d', marque: '#2b323b', pointille: '#6b7682', ombre: 0.24, halo: 0.65, etendue: 1, lueur: 0.25 },
    sombre: { fil: '#a9b2bd', caoutchouc: '#6d7683', marque: '#4a525d', pointille: '#98a2ad', ombre: 0.55, halo: 0.17, etendue: 0.8, lueur: 0.45 },
    image: { fil: '#77808b', caoutchouc: '#59626e', marque: '#3b434d', pointille: '#7d8792', ombre: 0.3, halo: 0.2, etendue: 0.8, lueur: 0.3 }
  };
  // Reprend les couleurs et les réglages d'une matière neuve, sans changer d'objet.
  function recopier(m, neuve) {
    ['color', 'emissive'].forEach(function (c) { if (m[c]) m[c].copy(neuve[c]); });
    ['opacity', 'emissiveIntensity'].forEach(function (c) { if (c in m) m[c] = neuve[c]; });
    if (m.uniforms && m.uniforms.couleur) m.uniforms.couleur.value.copy(neuve.uniforms.couleur.value);
    var reglages = m.userData.reglages;
    if (reglages) Object.keys(reglages).forEach(function (r) { reglages[r].value = neuve.userData.reglages[r].value; });
    neuve.dispose();
  }

  // Garde une seule copie de chaque matière, texture et géométrie simple. theme : 'clair', 'sombre' ou 'image'.
  Labo.creerAtelier = function (theme) {
    preparer();
    var textures = {}, matieres = {}, recettes = {}, geometries = {};
    var atelier = {
      theme: theme || 'clair',
      palette: PALETTES[theme || 'clair'],
      ton: function (nom) { return teinte(atelier.palette[nom]); },
      teinte: function (couleur) { return teinte(Labo.couleurObjet(couleur, atelier.theme)); },
      trace: function (couleur) { return Labo.couleurTrace(couleur, atelier.theme); },
      peindre: function (theme) {
        if (theme === atelier.theme) return;
        atelier.theme = theme;
        atelier.palette = PALETTES[theme];
        Object.keys(matieres).forEach(function (cle) { recopier(matieres[cle], recettes[cle]()); });
      },
      texture: function (nom) { return textures[nom] || (textures[nom] = TEXTURES[nom]()); },
      matiere: function (nom, couleur) {
        var cle = nom + (couleur || '');
        return atelier.garder(cle, function () { return MATIERES[nom](atelier, couleur); });
      },
      // fabriquer() est rappelée à chaque changement de thème.
      garder: function (cle, fabriquer) {
        if (!matieres[cle]) {
          recettes[cle] = fabriquer;
          matieres[cle] = fabriquer();
        }
        return matieres[cle];
      },
      peinte: function (couleur, defaut, metal) {
        return couleur ? atelier.matiere(genre(couleur, metal || 'acier'), couleur) : atelier.matiere(defaut);
      },
      geometrie: function (nom, fabriquer) {
        if (!geometries[nom]) {
          geometries[nom] = fabriquer();
          geometries[nom].userData.partagee = true;
        }
        return geometries[nom];
      },
      tube: function () {
        return atelier.geometrie('tube', function () { return new THREE.CylinderGeometry(1, 1, 1, 20); });
      },
      boule: function () {
        return atelier.geometrie('boule', function () { return new THREE.SphereGeometry(1, 48, 32); });
      },
      liberer: function () {
        [textures, matieres, geometries].forEach(function (cache) {
          Object.keys(cache).forEach(function (cle) { cache[cle].dispose(); });
        });
      }
    };
    return atelier;
  };
  Labo.libererGeometries = liberer;

  // --- Objets ---

  var fabriques = Labo.fabriques = {};

  fabriques.bille = function (atelier, o) {
    var groupe = new THREE.Group();
    var boule = maillage(atelier.boule(), atelier.peinte(o.couleur, 'chrome', 'chrome'));
    groupe.add(boule);
    var bille = { groupe: groupe, rayon: 0, maj: function (o, ctx) {
      if (!point(o.centre) || !(o.rayon > 0) || !fini(o.rayon)) return false;
      ctx.place(groupe.position, o.centre);
      bille.rayon = Math.max(o.rayon * ctx.k, TAILLE_MIN);
      boule.scale.setScalar(bille.rayon);
      return true;
    } };
    return bille;
  };

  // Un bloc avec « remplissage » est une boîte ouverte ; un bloc plat, clair et sans nom est
  // un plateau de verre, pour ne pas cacher ce qui se passe dessous.
  fabriques.bloc = function (atelier, o) {
    var groupe = new THREE.Group();
    var boite = o.remplissage !== undefined, sable = null;
    var dimensionner = modele(groupe, function (l, h, p) {
      if (boite) {
        sable = lit(atelier, l, h, p);
        return caisse(atelier, o.couleur, l, h, p, sable);
      }
      if (estPlateau(o, l, h, p)) return plateau(atelier, o.couleur, l, h, p);
      return new THREE.Group().add(maillage(paveArrondi(l, h, p, 0.022), atelier.peinte(o.couleur, 'bois')));
    });
    var bloc = { groupe: groupe, demi: new THREE.Vector3(), maj: function (o, ctx) {
      if (!point(o.centre) || !point(o.taille) || !fini(o.rotationZ)) return false;
      var l = Math.abs(o.taille[0]) * ctx.k, h = Math.abs(o.taille[1]) * ctx.k, p = Math.abs(o.taille[2]) * ctx.k;
      if (!(l > 0 && h > 0 && p > 0)) return false;
      if (boite && !fini(o.remplissage)) return false;
      // Trop petit pour être vu : agrandi sans changer ses proportions.
      var grossir = Math.max(1, 2 * TAILLE_MIN / Math.max(l, h, p));
      l = Math.max(l * grossir, 0.006);
      h = Math.max(h * grossir, 0.006);
      p = Math.max(p * grossir, 0.006);
      ctx.place(groupe.position, o.centre);
      groupe.rotation.z = o.rotationZ;
      dimensionner(l, h, p);
      bloc.demi.set(l / 2, h / 2, p / 2);
      if (sable) sable.maj(o.remplissage, ctx, groupe.position, l, h, p);
      return true;
    } };
    return bloc;
  };

  function estPlateau(o, l, h, p) {
    return o.couleur && !o.nom && h < 0.08 * Math.min(l, p) && new THREE.Color(o.couleur).getHSL({}).l > 0.7;
  }

  function plateau(atelier, couleur, l, h, p) {
    var groupe = new THREE.Group();
    var dessus = atelier.matiere('verre', couleur), bord = atelier.matiere('tranche', couleur);
    var geometrie = new THREE.BoxGeometry(l, h, p);
    var verre = new THREE.Mesh(geometrie, [bord, bord, dessus, dessus, bord, bord]);
    verre.renderOrder = 1;
    groupe.add(verre);
    groupe.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometrie), atelier.matiere('arete', couleur)));
    // Le verre ne montre presque pas les ombres : une feuille posée dessus les reçoit.
    var ombre = new THREE.Mesh(new THREE.PlaneGeometry(l, p), atelier.matiere('ombre'));
    ombre.rotation.x = -Math.PI / 2;
    ombre.position.y = h / 2 + 0.001;
    ombre.receiveShadow = true;
    ombre.renderOrder = 2;
    groupe.add(ombre);
    return groupe;
  }

  function paroi(l, h, p) { return Math.min(0.036, 0.12 * Math.min(l, h, p)); }

  function caisse(atelier, couleur, l, h, p, sable) {
    var groupe = new THREE.Group(), e = paroi(l, h, p), bois = atelier.peinte(couleur, 'bois');
    function planche(dx, dy, dz, x, y, z) {
      var m = maillage(paveArrondi(dx, dy, dz, 0.006), bois);
      m.position.set(x, y, z);
      groupe.add(m);
    }
    planche(l - e, e, p - e, 0, -h / 2 + e / 2, 0);
    planche(l, h, e, 0, 0, p / 2 - e / 2);
    planche(l, h, e, 0, 0, -p / 2 + e / 2);
    planche(e, h, p - 2 * e, l / 2 - e / 2, 0, 0);
    planche(e, h, p - 2 * e, -l / 2 + e / 2, 0, 0);
    groupe.add(sable.groupe);
    return groupe;
  }

  // Sable d'une boîte : le niveau affiché rejoint le niveau vrai à vitesse limitée.
  function lit(atelier, l, h, p) {
    var groupe = new THREE.Group(), e = paroi(l, h, p), matiere = atelier.matiere('sable');
    var fond = -h / 2 + e, course = h - e - 0.03 * h, niveau = null;
    var masse = maillage(atelier.geometrie('lit', function () {
      return new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    }), matiere);
    var butte = maillage(atelier.geometrie('butte', function () {
      return tourner([[1, 0], [0.8, 0.06], [0.6, 0.2], [0.4, 0.5], [0.2, 0.84], [0.08, 0.97], [0, 1]], 40);
    }), matiere);
    var rayon = 0.3 * Math.min(l, p);
    masse.castShadow = butte.castShadow = false;
    masse.position.y = fond;
    groupe.add(masse, butte);
    return { groupe: groupe, maj: function (cible, ctx, position, L, H, P) {
      if (niveau === null || ctx.dt <= 0) niveau = cible;
      else niveau += borner(cible - niveau, -REMPLISSAGE * ctx.dt, REMPLISSAGE * ctx.dt);
      if (cible - niveau > 1e-4) ctx.remplissage = true;
      groupe.visible = niveau > 0.002;
      var hauteur = Math.max(niveau * course * 0.9, 1e-4);
      masse.scale.set(l - 2 * e, hauteur, p - 2 * e);
      butte.scale.set(rayon, course * 0.1 * Math.min(1, niveau * 6), rayon);
      butte.position.y = fond + hauteur;
      ctx.surfaces.push({ x: position.x, z: position.z, dx: L / 2, dz: P / 2,
        haut: position.y + H / 2, y: position.y + (fond + hauteur) * H / h });
    } };
  }

  fabriques.cylindre = function (atelier, o) {
    var groupe = new THREE.Group(), perce = false, reperes = null;
    var matiere = atelier.peinte(o.couleur, 'acier');
    var dimensionner = modele(groupe, function (r, h) {
      var contenu = new THREE.Group();
      contenu.add(maillage(perce ? anneau(r * 0.62, r, h) : disque(r, h), matiere));
      // Trait sur chaque face : sans lui, la rotation ne se verrait pas.
      reperes = new THREE.Group();
      [-1, 1].forEach(function (cote) {
        var trait = new THREE.Mesh(atelier.geometrie('trait', function () {
          return new THREE.BoxGeometry(1, 1, 1);
        }), atelier.matiere('repere'));
        trait.scale.set(r * 0.62, 0.004, Math.min(0.03, r * 0.14));
        trait.position.set(r * 0.52, cote * h / 2, 0);
        reperes.add(trait);
      });
      reperes.visible = false;
      contenu.add(reperes);
      return contenu;
    });
    var cylindre = { groupe: groupe, demi: new THREE.Vector3(), maj: function (o, ctx) {
      if (!point(o.centre) || !point(o.axe) || !fini(o.rayon) || !fini(o.longueur) || !fini(o.rotation)) return false;
      var n = Math.hypot(o.axe[0], o.axe[1], o.axe[2]);
      if (!(o.rayon > 0 && o.longueur > 0 && n > 0)) return false;
      if (!groupe.children.length) perce = traverse(o, n, ctx.objets);
      var r = o.rayon * ctx.k, h = o.longueur * ctx.k;
      var grossir = Math.max(1, TAILLE_MIN / Math.max(r, h / 2));
      r = Math.max(r * grossir, 0.006);
      h = Math.max(h * grossir, 0.006);
      ctx.place(groupe.position, o.centre);
      groupe.quaternion.setFromUnitVectors(HAUT, va.set(o.axe[0] / n, o.axe[1] / n, o.axe[2] / n));
      groupe.quaternion.multiply(qa.setFromAxisAngle(HAUT, o.rotation));
      dimensionner(r, h, r);
      if (o.rotation !== 0 && !perce) reperes.visible = true;
      cylindre.demi.set(r, h / 2, r);
      return true;
    } };
    return cylindre;
  };

  // Un anneau court dont l'axe est le bout de deux fils au moins est un œillet : il a un trou.
  function traverse(o, n, objets) {
    if (o.longueur > 1.5 * o.rayon) return false;
    var fils = 0;
    objets.forEach(function (f) {
      if (f.type !== 'fil') return;
      [f.de, f.a].forEach(function (p) {
        var d = [0, 1, 2].map(function (i) { return p[i] - o.centre[i]; });
        var long = (d[0] * o.axe[0] + d[1] * o.axe[1] + d[2] * o.axe[2]) / n;
        var cote = Math.sqrt(Math.max(0, Math.pow(Math.hypot(d[0], d[1], d[2]), 2) - long * long));
        if (cote < 0.3 * o.rayon && Math.abs(long) < o.longueur) fils++;
      });
    });
    return fils >= 2;
  }

  fabriques.sol = function (atelier) {
    var groupe = new THREE.Group();
    var disque = new THREE.Mesh(atelier.geometrie('sol', function () {
      return new THREE.CircleGeometry(RAYON_SOL, 64).rotateX(-Math.PI / 2);
    }), atelier.matiere('sol'));
    disque.receiveShadow = true;
    disque.renderOrder = -1;
    groupe.add(disque);
    return { groupe: groupe, maj: function (o, ctx) {
      if (!fini(o.y)) return false;
      ctx.place(groupe.position, [0, o.y, 0]);
      groupe.position.x = groupe.position.z = 0;
      return true;
    } };
  };

  // La ligne « bas » -> haut est le dessus de la planche : les objets y sont posés.
  fabriques.plan_incline = function (atelier) {
    var groupe = new THREE.Group();
    var dimensionner = modele(groupe, function (l, h, p) {
      var planche = maillage(paveArrondi(l, h, p, 0.01), atelier.matiere('bois'));
      planche.position.set(l / 2, -h / 2, 0);
      return new THREE.Group().add(planche);
    });
    return { groupe: groupe, maj: function (o, ctx) {
      if (!point(o.bas) || !fini(o.angle) || !fini(o.longueur) || !fini(o.largeur)) return false;
      if (!(o.longueur > 0 && o.largeur > 0)) return false;
      ctx.place(groupe.position, o.bas);
      groupe.rotation.z = o.angle;
      dimensionner(o.longueur * ctx.k, PLANCHE, o.largeur * ctx.k);
      return true;
    } };
  };

  fabriques.fil = function (atelier) {
    var groupe = new THREE.Group();
    var brin = maillage(atelier.tube(), atelier.matiere('fil'), 'brin');
    // Anneaux de laiton là où plusieurs fils se nouent ou s'accrochent dans une boîte.
    var noeuds = [0, 1].map(function () {
      return maillage(atelier.geometrie('noeud', function () {
        return new THREE.SphereGeometry(0.026, 20, 14);
      }), atelier.matiere('laiton'), 'noeud');
    });
    groupe.add(brin, noeuds[0], noeuds[1]);
    return { groupe: groupe, maj: function (o, ctx) {
      if (!point(o.de) || !point(o.a)) return false;
      ctx.place(va, o.de);
      ctx.place(vb, o.a);
      if (va.distanceTo(vb) < 1e-4) return false;
      tendre(brin, va, vb, FIL);
      placerNoeud(noeuds[0], va, o.de, o, ctx);
      placerNoeud(noeuds[1], vb, o.a, o, ctx);
      return true;
    } };
  };

  function placerNoeud(noeud, position, p, fil, ctx) {
    var tolerance = 0.01 / ctx.k, bouts = 0, premier = true;
    noeud.visible = false;
    for (var i = 0; i < ctx.objets.length; i++) {
      var o = ctx.objets[i];
      if (o.type === 'fil') {
        if (point(o.de) && point(o.a) && (ecart(o.de, p) < tolerance || ecart(o.a, p) < tolerance)) {
          bouts++;
          if (bouts === 1) premier = o === fil;     // un seul des fils réunis porte l'anneau
        }
      } else if (o.type === 'bloc' && o.remplissage !== undefined && point(o.centre) && point(o.taille)) {
        noeud.visible = noeud.visible || [0, 1, 2].every(function (a) {
          return Math.abs(p[a] - o.centre[a]) <= Math.abs(o.taille[a]) / 2 + tolerance;
        });
      }
    }
    if (bouts > 2 && premier) noeud.visible = true;
    if (noeud.visible) noeud.position.copy(position);
  }

  fabriques.tige = function (atelier) {
    var groupe = new THREE.Group();
    var tube = maillage(atelier.tube(), atelier.matiere('acier'));
    groupe.add(tube);
    return { groupe: groupe, maj: function (o, ctx) {
      if (!point(o.de) || !point(o.a) || !(o.rayon > 0) || !fini(o.rayon)) return false;
      ctx.place(va, o.de);
      ctx.place(vb, o.a);
      if (va.distanceTo(vb) < 1e-4) return false;
      tendre(tube, va, vb, Math.max(o.rayon * ctx.k, 0.006));
      return true;
    } };
  };

  // Cercle rigide (boucle, cerceau) : « rayon » va du centre au milieu du tube, dont l'épaisseur est fixe.
  fabriques.anneau = function (atelier) {
    var groupe = new THREE.Group();
    var dimensionner = modele(groupe, function (r) {
      var tube = new THREE.TorusGeometry(r, Math.min(ANNEAU, r / 3), 12, 160).rotateX(Math.PI / 2);
      return new THREE.Group().add(maillage(tube, atelier.matiere('acier')));
    });
    return { groupe: groupe, maj: function (o, ctx) {
      if (!point(o.centre) || !point(o.axe) || !(o.rayon > 0) || !fini(o.rayon)) return false;
      var n = Math.hypot(o.axe[0], o.axe[1], o.axe[2]);
      if (!(n > 0)) return false;
      ctx.place(groupe.position, o.centre);
      groupe.quaternion.setFromUnitVectors(HAUT, va.set(o.axe[0] / n, o.axe[1] / n, o.axe[2] / n));
      var r = Math.max(o.rayon * ctx.k, TAILLE_MIN);
      dimensionner(r, r, r);
      return true;
    } };
  };

  // Ligne de référence (verticale, axe) : un pointillé fin, sans matière ni ombre.
  fabriques.repere = function (atelier) {
    var TIRET = 0.075, VIDE = 0.05, MAX = 80;
    var groupe = new THREE.Group(), matrice = new THREE.Matrix4(), derniere = 0;
    var tirets = new THREE.InstancedMesh(atelier.tube(), atelier.garder('pointille', function () {
      return new THREE.MeshBasicMaterial({ color: atelier.ton('pointille'), toneMapped: false });
    }), MAX);
    tirets.frustumCulled = false;
    groupe.add(tirets);
    return { groupe: groupe, maj: function (o, ctx) {
      if (!point(o.de) || !point(o.a)) return false;
      ctx.place(va, o.de);
      ctx.place(vb, o.a);
      var l = va.distanceTo(vb);
      if (l < 1e-4) return false;
      groupe.position.copy(va);
      groupe.quaternion.setFromUnitVectors(HAUT, vc.subVectors(vb, va).multiplyScalar(1 / l));
      if (l === derniere) return true;
      derniere = l;
      // Un tiret à chaque bout : n tirets et n - 1 vides remplissent exactement la longueur.
      var n = borner(Math.round((l + VIDE) / (TIRET + VIDE)), 1, MAX);
      var tiret = l / (n + (n - 1) * VIDE / TIRET), pas = tiret * (1 + VIDE / TIRET);
      for (var i = 0; i < n; i++) {
        matrice.makeScale(0.005, tiret, 0.005).setPosition(0, i * pas + tiret / 2, 0);
        tirets.setMatrixAt(i, matrice);
      }
      tirets.count = n;
      tirets.instanceMatrix.needsUpdate = true;
      return true;
    } };
  };

  fabriques.ressort = function (atelier, o) {
    var groupe = new THREE.Group(), spires = o.spires || 10;
    var dimensionner = modele(groupe, function (r, l) {
      var epaisseur = Math.min(0.016, r * 0.22, 0.3 * l / spires);
      return new THREE.Group().add(maillage(helice(r, l, spires, epaisseur), atelier.matiere('acier')));
    });
    return { groupe: groupe, maj: function (o, ctx) {
      if (!point(o.de) || !point(o.a) || !(o.rayon > 0) || !fini(o.rayon)) return false;
      ctx.place(va, o.de);
      ctx.place(vb, o.a);
      var l = va.distanceTo(vb);
      if (l < 1e-3) return false;
      groupe.position.addVectors(va, vb).multiplyScalar(0.5);
      groupe.quaternion.setFromUnitVectors(HAUT, vc.subVectors(vb, va).multiplyScalar(1 / l));
      var r = Math.max(o.rayon * ctx.k, 0.03);
      dimensionner(r, l, r);
      return true;
    } };
  };

  function rayonPoulie(o, ctx) { return Math.max(o.rayon * ctx.k, TAILLE_MIN); }
  function demiEpaisseur(r) { return borner(r * 0.22, 0.02, 0.06); }

  // Roue à gorge d'axe z. Le fil passe à la distance « rayon » de l'axe, au fond de la gorge.
  fabriques.poulie = function (atelier) {
    var groupe = new THREE.Group(), roue = new THREE.Group(), arc = null;
    groupe.add(roue);
    var dimensionner = modele(roue, function (r) {
      var contenu = new THREE.Group(), e = demiEpaisseur(r), fond = r - Math.min(FIL, r / 3);
      var bord = r + Math.max(0.018, r * 0.12), jante = fond * 0.8;
      var profil = tourner([[jante, -e], [bord, -e], [bord, -e], [bord, -e * 0.75], [bord, -e * 0.75],
        [fond, -e * 0.2], [fond, e * 0.2], [bord, e * 0.75], [bord, e * 0.75], [bord, e], [bord, e],
        [jante, e], [jante, e], [jante, -e]], 64);
      var acier = atelier.matiere('acier');
      contenu.add(maillage(profil, acier));
      for (var i = 0; i < 5; i++) {
        var rayon = maillage(atelier.tube(), acier), a = 2 * Math.PI * i / 5;
        rayon.scale.set(r * 0.07, jante * 1.02, r * 0.07);
        rayon.position.set(Math.cos(a) * jante / 2, 0, Math.sin(a) * jante / 2);
        rayon.quaternion.setFromUnitVectors(HAUT, new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
        contenu.add(rayon);
      }
      contenu.add(maillage(disque(r * 0.24, 2 * e), atelier.matiere('laiton')));
      // Axe y du tour -> axe z de la poulie.
      var couchee = new THREE.Group().add(contenu);
      contenu.rotation.x = Math.PI / 2;
      return couchee;
    });
    return { groupe: groupe, maj: function (o, ctx) {
      if (!point(o.centre) || !(o.rayon > 0) || !fini(o.rayon) || !fini(o.rotation)) return false;
      var r = rayonPoulie(o, ctx), portion = enroulement(o, ctx.objets);
      ctx.place(groupe.position, o.centre);
      roue.rotation.z = o.rotation;
      dimensionner(r, r, r);
      if (portion && (!arc || Math.abs(arc.userData.rayon / r - 1) > 0.01)) {
        if (arc) {
          groupe.remove(arc);
          arc.geometry.dispose();
        }
        arc = maillage(tour(r, FIL), atelier.matiere('fil'), 'arc');
        arc.userData.rayon = r;
        groupe.add(arc);
      }
      if (arc) arc.visible = !!portion;
      if (portion) {
        arc.rotation.z = portion.debut;
        arc.geometry.setDrawRange(0, Math.ceil(portion.angle / (2 * Math.PI) * PAS_ARC) * COTES_ARC * 6);
      }
      return true;
    } };
  };

  // Partie de la poulie que touche le fil : entre deux bouts de fils posés sur la gorge.
  function enroulement(o, objets) {
    var contacts = [];
    objets.forEach(function (f) {
      if (f.type !== 'fil' || !point(f.de) || !point(f.a)) return;
      [[f.de, f.a], [f.a, f.de]].forEach(function (b) {
        var x = b[0][0] - o.centre[0], y = b[0][1] - o.centre[1];
        if (Math.abs(Math.hypot(x, y) / o.rayon - 1) > 0.04 ||
            Math.abs(b[0][2] - o.centre[2]) > 0.5 * o.rayon) return;
        // Sens dans lequel le fil continue sur la poulie : +1 dans le sens trigonométrique.
        var sens = (b[0][0] - b[1][0]) * -y + (b[0][1] - b[1][1]) * x;
        contacts.push({ angle: Math.atan2(y, x), sens: Math.sign(sens) });
      });
    });
    if (contacts.length !== 2 || contacts[0].sens * contacts[1].sens !== -1) return null;
    var debut = contacts[0].sens > 0 ? contacts[0] : contacts[1];
    var fin = debut === contacts[0] ? contacts[1] : contacts[0];
    var tourComplet = 2 * Math.PI;
    return { debut: debut.angle, angle: ((fin.angle - debut.angle) % tourComplet + tourComplet) % tourComplet };
  }

  // Tube d'acier. Ses bouts s'adaptent à ce qu'ils touchent : patin au sol, chape autour d'une
  // poulie, arrêt sous un plan incliné ou contre la bague d'un réservoir.
  fabriques.support = function (atelier) {
    var groupe = new THREE.Group(), acier = atelier.matiere('acier');
    var tube = maillage(atelier.tube(), acier);
    var barres = [0, 1].map(function () { return maillage(atelier.tube(), acier); });
    var axe = maillage(atelier.tube(), atelier.matiere('laiton'));
    var bouts = [0, 1].map(function () {
      var patin = maillage(atelier.geometrie('patin', function () { return disque(0.11, 0.028); }), acier);
      var noix = maillage(atelier.geometrie('noix', function () {
        return new THREE.SphereGeometry(SUPPORT * 1.25, 28, 20);
      }), acier);
      groupe.add(patin, noix);
      return { patin: patin, noix: noix, position: new THREE.Vector3() };
    });
    groupe.add(tube, barres[0], barres[1], axe);

    return { groupe: groupe, maj: function (o, ctx) {
      if (!point(o.de) || !point(o.a)) return false;
      var a = bouts[0].position, b = bouts[1].position, chape = null, i;
      ctx.place(a, o.de);
      ctx.place(b, o.a);
      if (a.distanceTo(b) < 1e-3) return false;
      for (i = 0; i < 2; i++) {
        var p = i ? o.a : o.de, bout = bouts[i], autre = bouts[1 - i].position;
        bout.patin.visible = bout.noix.visible = false;
        for (var j = 0; j < ctx.objets.length; j++) {
          var voisin = ctx.objets[j];
          if (voisin === o) continue;
          if (voisin.type === 'poulie' && point(voisin.centre) && ecart(p, voisin.centre) < 0.3 * voisin.rayon) {
            chape = demiEpaisseur(rayonPoulie(voisin, ctx)) + 0.022;
            ctx.place(axe.position, voisin.centre);
          } else {
            ajuster(voisin, p, bout, autre, ctx);
          }
        }
        if (bout.patin.visible) bout.patin.position.set(bout.position.x, bout.position.y + 0.014, bout.position.z);
        if (bout.noix.visible) bout.noix.position.copy(bout.position);
      }
      tube.visible = chape === null;
      barres[0].visible = barres[1].visible = axe.visible = chape !== null;
      if (chape === null) {
        tendre(tube, a, b, SUPPORT);
        return true;
      }
      // Deux barres de part et d'autre de la roue, et l'axe qui la porte.
      for (i = 0; i < 2; i++) {
        var z = i ? chape : -chape;
        a.z += z;
        b.z += z;
        tendre(barres[i], a, b, 0.017);
        a.z -= z;
        b.z -= z;
      }
      axe.scale.set(0.024, 2 * chape + 0.06, 0.024);
      axe.rotation.x = Math.PI / 2;
      return true;
    } };
  };

  function ajuster(voisin, p, bout, autre, ctx) {
    var tolerance = 0.01 / ctx.k, position = bout.position;
    if (voisin.type === 'sol') {
      if (Math.abs(p[1] - voisin.y) < tolerance) bout.patin.visible = true;
    } else if (voisin.type === 'support' || voisin.type === 'fil') {
      if (point(voisin.de) && point(voisin.a) &&
          (ecart(voisin.de, p) < tolerance || ecart(voisin.a, p) < tolerance)) bout.noix.visible = true;
    } else if (voisin.type === 'plan_incline' && point(voisin.bas)) {
      var x = p[0] - voisin.bas[0], y = p[1] - voisin.bas[1];
      var c = Math.cos(voisin.angle), s = Math.sin(voisin.angle);
      if (Math.abs(c * y - s * x) > tolerance || c * x + s * y < -tolerance ||
          c * x + s * y > voisin.longueur + tolerance) return;
      // Reculer jusqu'à ce que tout le bout du tube soit sous le dessus de la planche.
      vc.subVectors(autre, position).normalize();
      var pente = s * vc.x - c * vc.y;            // part du recul qui s'enfonce dans la planche
      if (pente < 0.2) return;
      position.addScaledVector(vc, (0.35 * PLANCHE + SUPPORT * Math.sqrt(1 - pente * pente)) / pente);
    } else if (voisin.type === 'reservoir' && point(voisin.centre)) {
      ctx.place(vb, voisin.centre);
      if (Math.abs(position.y - vb.y) > 0.15 || Math.hypot(position.x - vb.x, position.z - vb.z) > 0.1) return;
      vc.subVectors(autre, position);
      vc.y = 0;
      if (vc.length() > ENTONNOIR.rayonBague) {
        position.addScaledVector(vc.normalize(), ENTONNOIR.rayonBague + SUPPORT * 0.6);
      }
    }
  }

  // Entonnoir d'acier plein de sable, tenu par une bague. Taille fixe : la fiche n'en donne pas.
  fabriques.reservoir = function (atelier) {
    var groupe = new THREE.Group(), E = ENTONNOIR;
    var cone = maillage(tourner([[0.026, E.bec], [0.03, -0.1], [E.rayon, E.haut], [E.rayon + 0.008, E.haut + 0.006]], 48),
      atelier.matiere('entonnoir'));
    var bague = maillage(new THREE.TorusGeometry(E.rayonBague + 0.006, 0.017, 14, 48), atelier.matiere('acier'));
    bague.rotation.x = Math.PI / 2;
    bague.position.y = E.bague;
    var sable = maillage(tourner([[E.rayon * 0.86, 0], [E.rayon * 0.5, 0.022], [0, 0.036]], 40),
      atelier.matiere('sable'));
    sable.position.y = E.haut - 0.028;
    sable.castShadow = false;
    groupe.add(cone, bague, sable);
    var reservoir = { groupe: groupe, bec: E.bec, verse: false, maj: function (o, ctx) {
      if (!point(o.centre)) return false;
      ctx.place(groupe.position, o.centre);
      reservoir.verse = o.debit > 0 && fini(o.debit);
      return true;
    } };
    return reservoir;
  };

  // Ruban lumineux derrière un point, qui s'efface avec l'âge.
  fabriques.trajectoire = function (atelier, o) {
    var MAX = 1000, LARGEUR = 0.011;
    var groupe = new THREE.Group();
    var xyz = new Float32Array(3 * MAX), dates = new Float64Array(MAX), n = 0, temps = 0, pas = 0.012;
    var geometrie = new THREE.BufferGeometry(), attributs = {}, index = [];
    [['position', 3], ['tangente', 3], ['cote', 1], ['age', 1]].forEach(function (a) {
      attributs[a[0]] = new THREE.BufferAttribute(new Float32Array(2 * MAX * a[1]), a[1]);
      attributs[a[0]].setUsage(THREE.DynamicDrawUsage);
      geometrie.setAttribute(a[0], attributs[a[0]]);
    });
    for (var i = 0; i < MAX; i++) {
      attributs.cote.array[2 * i] = 1;
      attributs.cote.array[2 * i + 1] = -1;
      if (i < MAX - 1) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
    }
    geometrie.setIndex(index);
    var couleur = o.couleur || '#2f6fb3';
    var ruban = new THREE.Mesh(geometrie, atelier.garder('ruban' + couleur, function () {
      return new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { couleur: { value: new THREE.Color(atelier.trace(couleur)) }, largeur: { value: LARGEUR } },
        vertexShader: 'attribute vec3 tangente; attribute float cote; attribute float age;' +
          'uniform float largeur; varying float vAge;' +
          'void main() { vAge = age; vec4 p = modelViewMatrix * vec4(position, 1.0);' +
          'vec3 l = cross(mat3(modelViewMatrix) * tangente, normalize(-p.xyz));' +
          'float n = length(l); p.xyz += (n > 1e-5 ? l / n : vec3(1.0, 0.0, 0.0)) * cote * largeur;' +
          'gl_Position = projectionMatrix * p; }',
        fragmentShader: 'uniform vec3 couleur; varying float vAge;' +
          'void main() { gl_FragColor = vec4(couleur, 0.8 * pow(max(0.0, 1.0 - vAge), 0.7)); }'
      });
    }));
    ruban.frustumCulled = false;
    ruban.renderOrder = 3;
    groupe.add(ruban);

    function effacer() { n = 0; }

    function noter(p) {
      if (n === MAX) {                            // plein : un point sur deux suffit
        for (var i = 0; 2 * i < MAX; i++) {
          dates[i] = dates[2 * i];
          xyz.copyWithin(3 * i, 6 * i, 6 * i + 3);
        }
        n = MAX / 2;
        pas *= 2;
      }
      p.toArray(xyz, 3 * n);
      dates[n++] = temps;
    }

    // Refait la trace jusqu'à l'instant t : [[date, point en mètres]], par dates croissantes.
    function retracer(chemin, t, ctx) {
      effacer();
      pas = 0.012;
      temps = t;
      chemin.forEach(function (c) {
        if (!point(c[1])) { effacer(); return; }
        ctx.place(va, c[1]);
        if (n && vb.fromArray(xyz, 3 * (n - 1)).distanceTo(va) <= pas) return;
        noter(va);
        dates[n - 1] = c[0];
      });
    }

    return { groupe: groupe, effacer: effacer, retracer: retracer, maj: function (o, ctx) {
      if (!point(o.point)) {
        effacer();
        return false;
      }
      ctx.place(va, o.point);
      temps += ctx.dt;
      // Le dernier point suit l'objet ; il est fixé dès qu'il s'est assez éloigné du précédent.
      if (n < 2 || vb.fromArray(xyz, 3 * (n - 2)).distanceTo(va) > pas) noter(va);
      else {
        va.toArray(xyz, 3 * (n - 1));
        dates[n - 1] = temps;
      }
      var vieux = 0;
      while (vieux < n - 1 && temps - dates[vieux] > o.duree) vieux++;
      if (vieux) {
        xyz.copyWithin(0, 3 * vieux, 3 * n);
        dates.copyWithin(0, vieux, n);
        n -= vieux;
      }
      ruban.visible = n > 2;
      geometrie.setDrawRange(0, Math.max(0, 6 * (n - 1)));
      for (var i = 0; i < n; i++) {
        var j = 3 * Math.min(i + 1, n - 1), h = 3 * Math.max(i - 1, 0);
        vb.set(xyz[j] - xyz[h], xyz[j + 1] - xyz[h + 1], xyz[j + 2] - xyz[h + 2]).normalize();
        for (var c = 2 * i; c < 2 * i + 2; c++) {
          attributs.position.setXYZ(c, xyz[3 * i], xyz[3 * i + 1], xyz[3 * i + 2]);
          attributs.tangente.setXYZ(c, vb.x, vb.y, vb.z);
          attributs.age.setX(c, (temps - dates[i]) / o.duree);
        }
      }
      ['position', 'tangente', 'age'].forEach(function (nom) {
        attributs[nom].updateRange.count = 2 * n * attributs[nom].itemSize;
        attributs[nom].needsUpdate = true;
      });
      return true;
    } };
  };

  // --- Sable qui tombe ---

  // Au plus 200 grains, réutilisés, dessinés en une fois.
  Labo.creerSable = function (atelier) {
    preparer();
    var grains = new THREE.InstancedMesh(atelier.geometrie('grain', function () {
      return new THREE.IcosahedronGeometry(0.0085, 1);
    }), atelier.garder('grain', function () {
      return new THREE.MeshStandardMaterial({ color: teinte('#d2a95c'), roughness: 0.9 });
    }), GRAINS_MAX);
    grains.name = 'grains';
    grains.count = 0;
    grains.visible = false;
    grains.frustumCulled = false;
    grains.castShadow = true;
    // Par grain : x, y, z, vx, vy, vz. Les grains vivants sont les « count » premiers.
    var etat = new Float32Array(6 * GRAINS_MAX), matrice = new THREE.Matrix4();
    var hasard = tirage(3), reste = 0;

    function fond(x, y, z, surfaces, sol) {
      for (var i = 0; i < surfaces.length; i++) {
        var s = surfaces[i];
        if (Math.abs(x - s.x) < s.dx && Math.abs(z - s.z) < s.dz && y > s.y - 0.1) return s.y;
      }
      return sol;
    }

    return {
      maillage: grains,
      vider: function () { grains.count = 0; grains.visible = false; },
      // sources : points de chute (Vector3) ; sol : hauteur où un grain disparaît.
      avancer: function (dt, sources, surfaces, sol) {
        var n = grains.count, i;
        reste = sources.length ? reste + 170 * dt * sources.length : 0;
        while (reste >= 1) {
          reste--;
          if (n >= GRAINS_MAX) continue;
          var s = sources[Math.floor(reste) % sources.length], a = hasard() * 2 * Math.PI, r = 0.018 * Math.sqrt(hasard());
          var vy = -0.7 - 0.3 * hasard();
          etat.set([s.x + r * Math.cos(a), s.y + vy * dt * hasard(), s.z + r * Math.sin(a),
            0.05 * (hasard() - 0.5), vy, 0.05 * (hasard() - 0.5)], 6 * n++);
        }
        for (i = 0; i < n; i++) {
          var q = 6 * i;
          etat[q + 4] -= 5 * dt;
          for (var c = 0; c < 3; c++) etat[q + c] += etat[q + 3 + c] * dt;
          if (etat[q + 1] <= fond(etat[q], etat[q + 1], etat[q + 2], surfaces, sol)) {
            n--;                                  // le dernier grain prend sa place
            etat.copyWithin(q, 6 * n, 6 * n + 6);
            i--;
          }
        }
        grains.count = n;
        grains.visible = n > 0;
        for (i = 0; i < n; i++) {
          grains.setMatrixAt(i, matrice.makeTranslation(etat[6 * i], etat[6 * i + 1], etat[6 * i + 2]));
        }
        grains.instanceMatrix.needsUpdate = true;
      }
    };
  };

  // --- Flèches ---

  // Flèche de la base « origine », le long de « sens » (unitaire). La partie cachée par un objet
  // reste visible en transparence.
  var RAYON_POINTE = Labo.RAYON_POINTE = 0.05;
  Labo.creerFleche = function (atelier, couleur) {
    preparer();
    var groupe = new THREE.Group(), POINTE = 0.15;
    var pleine = atelier.garder('fleche' + couleur, function () {
      return new THREE.MeshStandardMaterial({ color: teinte(atelier.trace(couleur)), roughness: 0.55,
        emissive: teinte(atelier.trace(couleur)), emissiveIntensity: atelier.palette.lueur });
    });
    var voilee = atelier.garder('voile' + couleur, function () {
      return new THREE.MeshBasicMaterial({ color: teinte(atelier.trace(couleur)), transparent: true, opacity: 0.7,
        depthFunc: THREE.GreaterDepth, depthWrite: false, toneMapped: false });
    });
    var tige = atelier.geometrie('hampe', function () {
      return new THREE.CylinderGeometry(0.0165, 0.0165, 1, 16).translate(0, 0.5, 0);
    });
    var cone = atelier.geometrie('pointe', function () {
      return new THREE.ConeGeometry(RAYON_POINTE, POINTE, 28).translate(0, POINTE / 2, 0);
    });
    var parts = [pleine, voilee].map(function (matiere) {
      var h = new THREE.Mesh(tige, matiere), p = new THREE.Mesh(cone, matiere);
      groupe.add(h, p);
      return { hampe: h, pointe: p, voilee: matiere === voilee };
    });
    return { groupe: groupe, maj: function (origine, sens, longueur) {
      groupe.position.copy(origine);
      groupe.quaternion.setFromUnitVectors(HAUT, sens);
      // Une flèche courte s'affine, sans devenir un trait invisible.
      var t = Math.min(1, longueur / (2.2 * POINTE)), e = Math.max(t, 0.5);
      parts.forEach(function (p) {
        // Vue en transparence, une petite flèche passe devant les grandes.
        if (p.voilee) p.hampe.renderOrder = p.pointe.renderOrder = 5 - Math.min(1, longueur);
        p.pointe.scale.set(e, t, e);
        p.pointe.position.y = longueur - POINTE * t;
        p.hampe.scale.set(e, longueur - POINTE * t, e);
      });
    } };
  };
})(window.Labo = window.Labo || {});
