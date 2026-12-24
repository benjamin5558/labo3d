// Ce que partagent les pages du PC et du téléphone : petits outils, messages d'erreur, lecture des modèles,
// copie d'un modèle, mémoire du navigateur, recherche. Labo.appeler, qui range les animations, est fourni par
// noyau/creation.js sur le PC (le relais) et par iphone/depot.js sur le téléphone.
(function (Labo) {
  'use strict';

  // Dossier du logiciel, d'où que la page soit servie.
  var RACINE = new URL('../', document.currentScript.src).href;

  // --- Erreurs ---

  // code : clé de Labo.EXPLICATIONS.
  Labo.ErreurRelais = class extends Error {
    constructor(code, message) {
      super(message || code);
      this.code = code;
      this.detail = '';            // message d'origine, à montrer tel quel
    }
  };

  // Texte de chaque code. Chaque version du logiciel y ajoute les siens.
  Labo.EXPLICATIONS = {
    illisible: 'Le fichier de cette animation est abîmé.',
    introuvable: 'Cette animation n’existe plus.',
    modele: 'Ce modèle est introuvable. Retourne à l’accueil et choisis-en un dans la liste.'
  };
  Labo.expliquerErreur = function (erreur) {
    return Object.hasOwn(Labo.EXPLICATIONS, erreur.code || '') ? Labo.EXPLICATIONS[erreur.code] : Labo.messageErreur(erreur);
  };

  // --- Petits outils de page ---

  function el(nom, classe, texte) {
    var e = document.createElement(nom);
    if (classe) e.className = classe;
    if (texte !== undefined) e.textContent = texte;
    return e;
  }
  function bouton(classe, texte, action) {
    var b = el('button', classe, texte);
    b.type = 'button';
    b.addEventListener('click', action);
    return b;
  }
  function lien(texte, adresse) {
    var a = el('a', '', texte);
    a.href = adresse;
    return a;
  }
  function alerte(texte) {
    var p = el('p', 'alerte', texte);
    p.setAttribute('role', 'alert');
    return p;
  }
  function ligneBoutons(boutons) {
    var ligne = el('div', 'actions');
    ligne.append.apply(ligne, boutons);
    return ligne;
  }
  function boutonRecharger() {
    return bouton('principal', 'Recharger la page', function () { location.reload(); });
  }
  function premiereLigne(texte) {
    return String(texte || '').split('\n').map(function (l) { return l.trim(); }).find(Boolean) || '';
  }
  function citer(texte) {
    var ligne = premiereLigne(texte);
    return '« ' + (ligne.length > 90 ? ligne.slice(0, 90) + '…' : ligne) + ' »';
  }
  function adresse(id) {                         // id d'une animation, ou référence d'un modèle
    var modele = Labo.modeleDe(id);
    return modele ? 'animation.html?modele=' + encodeURIComponent(modele) : 'animation.html?id=' + encodeURIComponent(id);
  }
  function texteDate(iso) {
    var date = new Date(iso);
    return Number.isNaN(date.getTime()) ? '' :
      date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  }
  Labo.outilsPage = { el: el, bouton: bouton, lien: lien, alerte: alerte, ligneBoutons: ligneBoutons, boutonRecharger: boutonRecharger,
    premiereLigne: premiereLigne, citer: citer, adresse: adresse, texteDate: texteDate, dessiner: dessiner,
    dessinerLogo: dessinerLogo, imageModele: imageModele, imageGardee: imageGardee, creerFiltres: creerFiltres };

  // Dessin d'un modèle jamais ouvert, un par chapitre : tracé, puis cercles [x, y, rayon].
  var DESSINS = {
    'Cinématique et tirs': ['M6 27H42M8 27Q23 -9 38 27', [[23, 9, 2.5]]],
    'Lois de Newton': ['M6 27H42V8ZM19 16.5l7.5-4 3 5.6-7.5 4Z', []],
    'Énergie': ['M5 4Q9 27 21 27H43', [[27, 17, 10]]],
    'Oscillateurs': ['M14 4H34M24 4L34 21M10 22Q14 26 20 27', [[35.5, 23.5, 3]]],
    'Solides en rotation': ['M24 15L31 8M24 15L14 15', [[24, 15, 11], [24, 15, 1.5]]],
    'Chocs': ['M5 25H43M8 15H18V25H8ZM30 15H40V25H30ZM20 11H27M24.5 8.5L27 11L24.5 13.5', []],
    'Gravitation et forces centrales': ['M6 15a18 10 0 1 0 36 0a18 10 0 1 0-36 0', [[19, 15, 4.5], [40, 10, 2]]],
    'Particules chargées': ['M4 15H44M6 20C6 4 14 4 14 15S8 26 8 17C8 4 24 4 24 15S18 26 18 17C18 4 34 4 34 15S28 26 28 17C28 6 36 4 41 9', []]
  };
  var DESSIN = ['M10 4V26H42M10 26L22 14', []];
  function svg(nom, attributs) {
    var e = document.createElementNS('http://www.w3.org/2000/svg', nom);
    Object.keys(attributs).forEach(function (a) { e.setAttribute(a, attributs[a]); });
    return e;
  }
  function dessiner(chapitre) {
    var dessin = Object.hasOwn(DESSINS, chapitre) ? DESSINS[chapitre] : DESSIN;
    var image = svg('svg', { viewBox: '0 0 48 30', 'aria-hidden': 'true' });
    image.appendChild(svg('path', { d: dessin[0] }));
    dessin[1].forEach(function (c) { image.appendChild(svg('circle', { cx: c[0], cy: c[1], r: c[2] })); });
    return image;
  }

  // Un atome : trois orbites de la couleur du texte, un noyau laiton.
  function dessinerLogo() {
    var image = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', 'class': 'logo' });
    [0, 60, 120].forEach(function (angle) {
      image.appendChild(svg('ellipse', { cx: 12, cy: 12, rx: 10.4, ry: 4.1, transform: 'rotate(' + angle + ' 12 12)' }));
    });
    image.appendChild(svg('circle', { cx: 12, cy: 12, r: 2.1 }));
    return image;
  }

  // --- Images des cartes ---

  // Faites d'avance par outils/images-modeles.ps1, transparentes : elles vont aux deux thèmes. Un modèle sans image
  // garde le dessin de son chapitre.
  function imageModele(modele) {
    var img = el('img');
    img.alt = '';
    img.width = 640;
    img.height = 420;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', function () { img.replaceWith(dessiner(modele.chapitre)); });
    img.src = RACINE + 'modeles/images/' + encodeURIComponent(modele.id) + '.webp';
    return img;
  }
  // Image prise à la première ouverture d'une animation : {neuve, image}, image null s'il n'y en a pas. Les anciennes,
  // un simple texte, ont un fond clair ; elles sont refaites à la prochaine ouverture.
  Labo.lireVignette = function (memoire, id) {
    var lue = memoire.lire(Labo.VIGNETTE + id), neuve = !!lue && typeof lue === 'object', image = neuve ? lue.image : lue;
    return typeof image === 'string' && image.startsWith('data:image/') ? { neuve: neuve, image: image } : { neuve: false, image: null };
  };
  function imageGardee(memoire, id) {
    var lue = Labo.lireVignette(memoire, id);
    if (!lue.image) return null;
    var img = el('img', lue.neuve ? '' : 'opaque');
    img.alt = '';
    img.src = lue.image;
    return img;
  }

  // Filtres par chapitre : une rangée de boutons, « Tous » d'abord. surChoix(nom ou '').
  // Renvoie {barre, remplir(noms), choisir(nom)}.
  function creerFiltres(surChoix) {
    var barre = el('div', 'filtres'), choisi = '';
    barre.setAttribute('role', 'group');
    barre.setAttribute('aria-label', 'Chapitres des modèles');
    function choisir(nom) {
      choisi = nom;
      Array.from(barre.children).forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.chapitre === choisi); });
    }
    return { barre: barre, choisir: choisir, remplir: function (noms) {
      barre.replaceChildren.apply(barre, [''].concat(noms).map(function (nom) {
        var b = bouton('', nom || 'Tous', function () {
          choisir(nom);
          surChoix(nom);
        });
        b.dataset.chapitre = nom;
        return b;
      }));
      choisir(noms.includes(choisi) ? choisi : '');
    } };
  }

  // --- Recherche ---

  function simplifier(texte) {
    return String(texte || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[’ʼ]/g, '\'');
  }
  // Les animations qui contiennent tous les mots, sans tenir compte des accents ni des majuscules.
  Labo.chercherAnimations = function (animations, texte) {
    var mots = simplifier(texte).split(/\s+/).filter(Boolean);
    return animations.filter(function (a) {
      var contenu = simplifier(a.erreur ? a.id : [a.titre, a.chapitre, a.enonce, a.correction].concat(a.motsCles || []).join('\n'));
      return mots.every(function (mot) { return contenu.includes(mot); });
    });
  };

  // --- Modèles prêts à l'emploi ---

  // Un modèle est un fichier du logiciel, jamais modifié. Partout où une animation est désignée par son
  // identifiant (version précédente, image, brouillon), il l'est par « modele--<id> » : deux tirets de suite
  // ne se trouvent dans aucun identifiant fabriqué ici.
  var MODELE = 'modele--';
  Labo.referenceModele = function (id) { return MODELE + id; };
  Labo.modeleDe = function (reference) {
    return typeof reference === 'string' && reference.startsWith(MODELE) ? reference.slice(MODELE.length) : null;
  };

  async function lireFichierModele(nom) {
    var reponse;
    try {
      reponse = await fetch(RACINE + 'modeles/' + nom + '.json');
    } catch (erreur) {
      throw new Labo.ErreurRelais('relais');
    }
    if (!reponse.ok) throw new Labo.ErreurRelais('modele');
    try {
      return await reponse.json();
    } catch (erreur) {
      throw new Labo.ErreurRelais('illisible');
    }
  }
  Labo.lireModele = async function (id) {
    if (!/^[a-z0-9-]{1,70}$/.test(id)) throw new Labo.ErreurRelais('modele');
    return lireFichierModele(id);
  };
  // Tous les modèles : [{id, titre, chapitre, enonce, motsCles}].
  Labo.lireCatalogue = async function () { return (await lireFichierModele('catalogue')).modeles; };

  // Fiche personnelle tirée d'un modèle. choix : modele (son id), p et o (réglages, qui deviennent ceux de
  // départ), titre et enonce (ceux du modèle s'ils manquent).
  Labo.copierModele = function (donnees, choix) {
    var copie = JSON.parse(JSON.stringify(donnees)), p = {}, o = {};
    delete copie.motsCles;
    if (!Labo.corrigeDe(copie)) delete copie.corrige;
    copie.titre = choix.titre || copie.titre;
    copie.enonce = choix.enonce || copie.enonce;
    copie.modele = choix.modele;
    copie.parametres.forEach(function (x) { p[x.id] = x.defaut; x.defaut = choix.p[x.id]; });
    copie.options.forEach(function (x) { o[x.id] = x.defaut; x.defaut = choix.o[x.id]; });
    // Une vérification compte sur les réglages de départ du modèle : ils y sont écrits.
    copie.verifications.forEach(function (v) {
      v.parametres = Object.assign({}, p, v.parametres);
      v.options = Object.assign({}, o, v.options);
    });
    // Le corrigé répond à l'énoncé type : il ne suit pas un autre énoncé. Ses contrôles gardent aussi les réglages du modèle.
    if (copie.corrige && String(copie.enonce).trim() !== String(donnees.enonce).trim()) delete copie.corrige;
    if (copie.corrige) copie.corrige.questions.forEach(function (q) {
      q.resultats.forEach(function (r) {
        if (!r.controle) return;
        r.controle.parametres = Object.assign({}, p, r.controle.parametres);
        r.controle.options = Object.assign({}, o, r.controle.options);
      });
    });
    return copie;
  };
  // Le corrigé d'une fiche s'il est utilisable, sinon null.
  Labo.corrigeDe = function (donnees) {
    return donnees.corrige && !Labo.controlerCorrige(donnees.corrige, donnees).length ? donnees.corrige : null;
  };
  // Enregistre une fiche neuve sous ce nom. suffixe : le même pour un second essai, qui ne fait pas de double.
  Labo.garderFiche = async function (fiche, suffixe) {
    var id = identifiant(fiche.titre, suffixe);
    await Labo.appeler('PUT', 'animations/' + id, Object.assign(fiche, { creee: new Date().toISOString() }));
    return id;
  };

  // --- Mémoire du navigateur ---

  Labo.VIGNETTE = 'vignette-';     // début du nom des images des cartes

  // Brouillons, création suivie et images des cartes. Une mémoire pleine ou refusée n'empêche rien.
  Labo.memoire = function (prefixe) {
    var memoire = {
      lire: function (cle) {
        try { return JSON.parse(localStorage.getItem(prefixe + cle)); } catch (erreur) { return null; }
      },
      ecrire: function (cle, valeur) {
        var texte = JSON.stringify(valeur);
        try { localStorage.setItem(prefixe + cle, texte); } catch (erreur) {
          if (cle.startsWith(Labo.VIGNETTE)) return;
          // Un énoncé ou une création vaut plus que les images, refaites à la prochaine ouverture.
          memoire.cles().forEach(function (c) { if (c.startsWith(Labo.VIGNETTE)) memoire.effacer(c); });
          try { localStorage.setItem(prefixe + cle, texte); } catch (encore) { /* sans gravité */ }
        }
      },
      effacer: function (cle) {
        try { localStorage.removeItem(prefixe + cle); } catch (erreur) { /* sans gravité */ }
      },
      cles: function () {
        try {
          return Object.keys(localStorage).filter(function (cle) { return cle.startsWith(prefixe); })
            .map(function (cle) { return cle.slice(prefixe.length); });
        } catch (erreur) { return []; }
      }
    };
    return memoire;
  };
  Labo.PREFIXE = 'labo3d-';

  Labo.auHasard = auHasard;
  function auHasard() {
    return Array.from(crypto.getRandomValues(new Uint8Array(6)), function (n) { return (n % 36).toString(36); }).join('');
  }

  // « Énoncé n° 2 » -> « enonce-n-2-<suffixe> »
  Labo.identifiant = identifiant;
  function identifiant(titre, suffixe) {
    var base = titre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').slice(0, 60).replace(/^-+|-+$/g, '');
    return (base || 'animation') + '-' + suffixe;
  }
})(window.Labo = window.Labo || {});
