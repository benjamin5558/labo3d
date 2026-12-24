// Thème clair ou sombre, et couleurs des grandeurs lisibles dans les deux. Chargé dans <head>, avant les feuilles
// de style : la première image a déjà les bonnes couleurs. Les couleurs de la page sont dans style.css (:root).
(function (Labo) {
  'use strict';

  var CHOIX = { auto: 1, clair: 1, sombre: 1 };         // auto : celui de l’appareil
  // Couleur --fond de chaque thème, pour la barre du navigateur et de l'iPhone : la feuille de style n'est pas encore lue.
  Labo.FONDS = { clair: '#f4f4f3', sombre: '#101113' };

  function icone(trace) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(svg.namespaceURI, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', trace);
    svg.appendChild(p);
    return svg;
  }

  // Pour les tests : cle de la mémoire, racine (élément qui porte data-theme), systeme (matchMedia), meta.
  Labo.creerTheme = function (o) {
    o = o || {};
    var cle = o.cle || 'labo3d-theme', racine = o.racine || document.documentElement;
    var systeme = o.systeme || matchMedia('(prefers-color-scheme: dark)');
    var meta = o.meta || document.querySelector('meta[name=theme-color]');
    var suiveurs = new Set(), jetons = {}, choix = lire(), actuel = '';

    function lire() {
      try {
        var lu = localStorage.getItem(cle);
        return Object.hasOwn(CHOIX, lu || '') ? lu : 'auto';
      } catch (erreur) { return 'auto'; }
    }
    function appliquer() {
      var voulu = choix === 'auto' ? (systeme.matches ? 'sombre' : 'clair') : choix, change = voulu !== actuel;
      actuel = voulu;
      if (change) {
        jetons = {};
        racine.dataset.theme = voulu;
        racine.style.colorScheme = voulu === 'sombre' ? 'dark' : 'light';
        if (meta) meta.content = Labo.FONDS[voulu];
      }
      suiveurs.forEach(function (f) { f(actuel, change); });
    }
    function relire() {
      choix = lire();
      appliquer();
    }
    systeme.addEventListener('change', appliquer);
    // Changé dans une autre fenêtre, ou sur une autre page avant un retour en arrière.
    window.addEventListener('storage', function (e) { if (e.key === cle || e.key === null) relire(); });
    window.addEventListener('pageshow', function (e) { if (e.persisted) relire(); });
    appliquer();

    var theme = {
      choix: function () { return choix; },
      actuel: function () { return actuel; },
      choisir: function (nouveau) {
        if (!Object.hasOwn(CHOIX, nouveau)) return;
        choix = nouveau;
        try { localStorage.setItem(cle, nouveau); } catch (erreur) { /* retenu jusqu'à la fermeture seulement */ }
        appliquer();
      },
      // f(theme, change) à chaque changement de choix ; change : les couleurs ne sont plus les mêmes.
      suivre: function (f, signal) {
        suiveurs.add(f);
        if (signal) signal.addEventListener('abort', function () { suiveurs.delete(f); });
      },
      // Valeur d'une couleur de style.css, pour ce qui se dessine hors du CSS.
      jeton: function (nom) {
        return jetons[nom] || (jetons[nom] = getComputedStyle(racine).getPropertyValue('--' + nom).trim());
      },
      // Interrupteur : un soleil et une lune, le rond va sur le thème présent. Revenir au thème de l'appareil, c'est
      // de nouveau le suivre.
      controle: function (signal) {
        var bloc = document.createElement('div'), b = document.createElement('button');
        bloc.className = 'theme';
        b.type = 'button';
        b.className = 'bascule';
        b.setAttribute('role', 'switch');
        b.setAttribute('aria-label', 'Thème sombre');
        b.append(icone('M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8'),
          icone('M20 14.2A8.2 8.2 0 0 1 9.8 4a8.2 8.2 0 1 0 10.2 10.2Z'));
        function montrer() {
          b.setAttribute('aria-checked', actuel === 'sombre');
          b.title = actuel === 'sombre' ? 'Passer au thème clair' : 'Passer au thème sombre';
        }
        b.addEventListener('click', function () {
          var voulu = actuel === 'sombre' ? 'clair' : 'sombre';
          theme.choisir(voulu === (systeme.matches ? 'sombre' : 'clair') ? 'auto' : voulu);
        });
        montrer();
        theme.suivre(montrer, signal);
        bloc.appendChild(b);
        return bloc;
      }
    };
    return theme;
  };
  Labo.theme = Labo.creerTheme();

  // --- Couleurs des grandeurs ---

  // Une fiche donne une couleur par grandeur. Sa teinte est gardée ; seule sa clarté change, jusqu'au contraste voulu
  // avec le fond le plus défavorable de chaque thème.
  var TEXTE = { clair: ['#f4f4f3', 4.5], sombre: ['#2a2c30', 4.5] };       // symboles, courbes, étiquettes
  var TRACE = { clair: ['#e8e8e6', 3], sombre: ['#3a3c3f', 3] };           // flèches et traces, sur le sol éclairé
  // Images des cartes, les mêmes sur fond clair et sur fond sombre : ni trop claires ni trop sombres.
  var IMAGE_MIN = 0.145, IMAGE_MAX = 0.24;

  function lineaire(x) { return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }
  function lire(couleur) { return [1, 3, 5].map(function (i) { return parseInt(couleur.slice(i, i + 2), 16) / 255; }); }
  function ecrire(rvb) {
    return '#' + rvb.map(function (x) { return Math.round(255 * Math.min(1, Math.max(0, x))).toString(16).padStart(2, '0'); }).join('');
  }
  function luminance(couleur) {
    var c = lire(couleur).map(lineaire);
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  Labo.luminance = luminance;
  Labo.contraste = function (a, b) {
    var x = luminance(a) + 0.05, y = luminance(b) + 0.05;
    return Math.max(x, y) / Math.min(x, y);
  };
  // Même teinte, plus sombre, jusqu'à la luminance max.
  function assombrir(couleur, max) {
    for (var c = lire(couleur); luminance(ecrire(c)) > max;) c = c.map(function (x) { return x * 0.98; });
    return ecrire(c);
  }
  // Même teinte et même saturation (TSL), plus claire, jusqu'à la luminance min.
  function eclaircir(couleur, min) {
    if (luminance(couleur) >= min) return couleur;
    var c = lire(couleur), max = Math.max.apply(null, c), mini = Math.min.apply(null, c), l = (max + mini) / 2;
    var ecart = max - mini, s = ecart ? Math.min(0.92, ecart / (1 - Math.abs(2 * l - 1))) : 0;
    // Place de chaque composante entre la plus faible (−1) et la plus forte (1) : c'est la teinte.
    var place = c.map(function (x) { return ecart ? 2 * (x - mini) / ecart - 1 : 0; }), resultat = couleur;
    while (luminance(resultat) < min && l < 1) {
      l += 0.01;
      var demi = s * (1 - Math.abs(2 * l - 1)) / 2;
      resultat = ecrire(place.map(function (p) { return l + p * demi; }));
    }
    return resultat;
  }
  function adapter(couleur, theme, regles) {
    var fond = luminance(regles[theme][0]) + 0.05, seuil = regles[theme][1];
    return theme === 'clair' ? assombrir(couleur, fond / seuil - 0.05) : eclaircir(couleur, seuil * fond - 0.05);
  }
  var connues = {};
  function retenir(cle, calculer) { return connues[cle] || (connues[cle] = calculer()); }

  // Pour écrire. theme : 'clair' ou 'sombre', celui de la page par défaut.
  Labo.couleurLisible = function (couleur, theme) {
    theme = theme || Labo.theme.actuel();
    return retenir('texte' + theme + couleur, function () { return adapter(couleur.toLowerCase(), theme, TEXTE); });
  };
  // Pour dessiner dans la scène. theme : 'clair', 'sombre' ou 'image'.
  Labo.couleurTrace = function (couleur, theme) {
    return retenir('trace' + theme + couleur, function () {
      couleur = couleur.toLowerCase();
      return theme === 'image' ? eclaircir(assombrir(couleur, IMAGE_MAX), IMAGE_MIN) : adapter(couleur, theme, TRACE);
    });
  };
  // Objet de la scène : seulement s'il est presque noir, pour ne pas disparaître sur un fond sombre.
  Labo.couleurObjet = function (couleur, theme) {
    return theme === 'clair' ? couleur : retenir('objet' + couleur, function () { return eclaircir(couleur.toLowerCase(), 0.07); });
  };
  // Couleur de texte (ou de fond, avec la classe « trait ») d'un élément : style.css prend la variante du thème.
  Labo.teinter = function (element, couleur) {
    element.classList.add('teinte');
    element.style.setProperty('--teinte-clair', Labo.couleurLisible(couleur, 'clair'));
    element.style.setProperty('--teinte-sombre', Labo.couleurLisible(couleur, 'sombre'));
  };
})(window.Labo = window.Labo || {});
