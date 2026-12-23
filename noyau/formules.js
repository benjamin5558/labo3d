// Langage des formules d'une fiche de données, lu par notre propre analyseur.
// Chaque formule devient une fonction de fermetures : aucun code n'est exécuté.
(function (Labo) {
  'use strict';

  var LONGUEUR_MAX = 500;      // caractères
  var PROFONDEUR_MAX = 60;     // parenthèses imbriquées

  class ErreurFormule extends Error {}
  Labo.ErreurFormule = ErreurFormule;

  // nom -> [nombre minimal d'arguments, nombre maximal, fonction]
  var FONCTIONS = Object.assign(Object.create(null), {
    sin: [1, 1, Math.sin], cos: [1, 1, Math.cos], tan: [1, 1, Math.tan],
    asin: [1, 1, Math.asin], acos: [1, 1, Math.acos], atan2: [2, 2, Math.atan2],
    sqrt: [1, 1, Math.sqrt], exp: [1, 1, Math.exp], ln: [1, 1, Math.log],
    abs: [1, 1, Math.abs], signe: [1, 1, Math.sign],
    min: [2, Infinity, Math.min], max: [2, Infinity, Math.max],
    si: [3, 3, null]           // évaluation paresseuse, traitée à part
  });

  // Noms qu'une fiche ne peut pas redéfinir.
  Labo.NOMS_RESERVES = new Set(['pi', 't', 'constructor', 'prototype'].concat(Object.keys(FONCTIONS)));

  var MORCEAU = /\s*(?:((?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|(<=|>=|[-+*\/^(),<>])|(\S))/y;

  function decouper(texte) {
    var liste = [], m;
    MORCEAU.lastIndex = 0;
    while ((m = MORCEAU.exec(texte)) !== null) {
      if (m[4] !== undefined) throw new ErreurFormule('caractère inattendu « ' + m[4] + ' »');
      if (m[1] !== undefined) {
        var nombre = Number(m[1]);
        if (!isFinite(nombre)) throw new ErreurFormule('nombre trop grand : ' + m[1]);
        liste.push({ nombre: nombre, texte: m[1] });
      } else if (m[2] !== undefined) {
        liste.push({ nom: m[2], texte: m[2] });
      } else {
        liste.push({ texte: m[3] });
      }
    }
    return liste;
  }

  function constante(x) { return function () { return x; }; }

  function variable(nom) {
    return function (v) {
      return Object.prototype.hasOwnProperty.call(v, nom) ? v[nom] : NaN;
    };
  }

  var OPERATIONS = {
    '+': function (a, b) { return function (v) { return a(v) + b(v); }; },
    '-': function (a, b) { return function (v) { return a(v) - b(v); }; },
    '*': function (a, b) { return function (v) { return a(v) * b(v); }; },
    '/': function (a, b) { return function (v) { return a(v) / b(v); }; },
    '^': function (a, b) { return function (v) { return Math.pow(a(v), b(v)); }; },
    '<': function (a, b) { return function (v) { return Number(a(v) < b(v)); }; },
    '>': function (a, b) { return function (v) { return Number(a(v) > b(v)); }; },
    '<=': function (a, b) { return function (v) { return Number(a(v) <= b(v)); }; },
    '>=': function (a, b) { return function (v) { return Number(a(v) >= b(v)); }; }
  };

  function appel(nom, args) {
    if (nom === 'si') {
      var condition = args[0], oui = args[1], non = args[2];
      return function (v) {
        var c = condition(v);
        if (Number.isNaN(c)) return NaN;
        return c !== 0 ? oui(v) : non(v);
      };
    }
    var f = FONCTIONS[nom][2];
    if (args.length === 1) {
      var a = args[0];
      return function (v) { return f(a(v)); };
    }
    return function (v) { return f.apply(null, args.map(function (g) { return g(v); })); };
  }

  // Comme Labo.formule, avec en plus l'ensemble des variables utilisées.
  Labo.analyserFormule = function (texte, noms) {
    if (typeof texte !== 'string') throw new ErreurFormule('formule attendue (un texte)');
    if (texte.length > LONGUEUR_MAX) {
      throw new ErreurFormule('formule de plus de ' + LONGUEUR_MAX + ' caractères');
    }
    var morceaux = decouper(texte);
    var i = 0, profondeur = 0, utilises = new Set();

    function voir() { return i < morceaux.length ? morceaux[i].texte : null; }
    function attendre(signe) {
      if (voir() !== signe) throw new ErreurFormule('« ' + signe + ' » attendu');
      i++;
    }

    // Une seule comparaison : « a < b < c » est refusé.
    function comparaison() {
      var gauche = somme();
      var op = voir();
      if (op === '<' || op === '>' || op === '<=' || op === '>=') {
        i++;
        gauche = OPERATIONS[op](gauche, somme());
      }
      return gauche;
    }

    function somme() {
      var gauche = produit();
      while (voir() === '+' || voir() === '-') {
        var op = morceaux[i++].texte;
        gauche = OPERATIONS[op](gauche, produit());
      }
      return gauche;
    }

    function produit() {
      var gauche = signe();
      while (voir() === '*' || voir() === '/') {
        var op = morceaux[i++].texte;
        gauche = OPERATIONS[op](gauche, signe());
      }
      return gauche;
    }

    // Le moins unaire est moins fort que « ^ » : -2^2 vaut -4.
    function signe() {
      if (voir() === '+') { i++; return signe(); }
      if (voir() === '-') {
        i++;
        var a = signe();
        return function (v) { return -a(v); };
      }
      return puissance();
    }

    // Associative à droite ; l'exposant peut porter un signe.
    function puissance() {
      var base = atome();
      if (voir() !== '^') return base;
      i++;
      return OPERATIONS['^'](base, signe());
    }

    function parentheses(lire) {
      attendre('(');
      if (++profondeur > PROFONDEUR_MAX) {
        throw new ErreurFormule('plus de ' + PROFONDEUR_MAX + ' parenthèses imbriquées');
      }
      var resultat = lire();
      attendre(')');
      profondeur--;
      return resultat;
    }

    function atome() {
      if (voir() === '(') return parentheses(comparaison);
      var morceau = morceaux[i];
      if (!morceau) throw new ErreurFormule('formule incomplète');
      i++;
      if (morceau.nombre !== undefined) return constante(morceau.nombre);
      var nom = morceau.nom;
      if (nom === undefined) throw new ErreurFormule('« ' + morceau.texte + ' » inattendu');
      if (nom in FONCTIONS) return fonction(nom);
      if (nom === 'pi') return constante(Math.PI);
      if (!noms.has(nom) || nom === '__proto__') {
        throw new ErreurFormule('nom inconnu « ' + nom + ' »');
      }
      utilises.add(nom);
      return variable(nom);
    }

    function fonction(nom) {
      var args = parentheses(function () {
        var liste = [comparaison()];
        while (voir() === ',') { i++; liste.push(comparaison()); }
        return liste;
      });
      if (args.length < FONCTIONS[nom][0] || args.length > FONCTIONS[nom][1]) {
        throw new ErreurFormule('« ' + nom + ' » : mauvais nombre d’arguments');
      }
      return appel(nom, args);
    }

    var f = comparaison();
    if (i < morceaux.length) throw new ErreurFormule('« ' + voir() + ' » inattendu');
    return { f: f, utilises: utilises };
  };

  // Renvoie (valeurs) => nombre. « noms » : les variables autorisées (pi est toujours connu).
  Labo.formule = function (texte, noms) {
    return Labo.analyserFormule(texte, noms).f;
  };
})(window.Labo = window.Labo || {});
