// Enregistrement et contrôle des fiches de simulation.
(function (Labo) {
  'use strict';

  Labo.fiches = {};

  function estTexte(v) { return typeof v === 'string' && v !== ''; }
  function estNombre(v) { return typeof v === 'number' && isFinite(v); }
  function estObjet(v) { return typeof v === 'object' && v !== null; }
  function estPoint(v) { return Array.isArray(v) && v.length === 3 && v.every(estNombre); }

  // Renvoie la liste des erreurs d'une fiche (vide si elle est correcte).
  Labo.controler = function (fiche) {
    var erreurs = [];
    var parametres = [], options = [], mesures = [];   // identifiants rencontrés

    function exiger(condition, message) {
      if (!condition) erreurs.push(message);
    }
    // Vérifie que fiche[nom] est une liste d'objets et les contrôle un à un.
    function chaque(nom, controle) {
      if (!Array.isArray(fiche[nom])) {
        erreurs.push(nom + ' : liste manquante');
        return;
      }
      fiche[nom].forEach(function (element, i) {
        if (estObjet(element)) controle(element, nom + '[' + i + ']');
        else erreurs.push(nom + '[' + i + '] : objet attendu');
      });
    }
    // Note l'identifiant d'un élément et refuse les doublons.
    function noterId(ids, id, ou) {
      exiger(ids.indexOf(id) < 0, ou + '.id : « ' + id + ' » déjà utilisé');
      ids.push(id);
    }
    // Les réglages p ou o d'une vérification doivent exister dans la fiche.
    function reglagesConnus(reglages, ids, ou) {
      Object.keys(reglages || {}).forEach(function (id) {
        exiger(ids.indexOf(id) >= 0, ou + ' : réglage inconnu « ' + id + ' »');
      });
    }

    if (!estObjet(fiche)) return ['fiche : objet attendu'];

    ['id', 'titre', 'chapitre'].forEach(function (champ) {
      exiger(estTexte(fiche[champ]), champ + ' : texte manquant');
    });
    exiger(estObjet(fiche.source) && estTexte(fiche.source.cours), 'source.cours : texte manquant');
    ['etatInitial', 'derivee', 'limite', 'construireScene'].forEach(function (champ) {
      exiger(typeof fiche[champ] === 'function', champ + ' : fonction manquante');
    });
    ['equations', 'hypotheses'].forEach(function (champ) {
      exiger(Array.isArray(fiche[champ]), champ + ' : liste manquante');
    });

    chaque('parametres', function (par, ou) {
      noterId(parametres, par.id, ou);
      ['id', 'symbole', 'nom'].forEach(function (champ) {
        exiger(estTexte(par[champ]), ou + '.' + champ + ' : texte manquant');
      });
      exiger(typeof par.unite === 'string', ou + '.unite : texte manquant');
      exiger(estNombre(par.min) && estNombre(par.max) && estNombre(par.defaut) &&
        par.min <= par.defaut && par.defaut <= par.max, ou + ' : il faut min <= defaut <= max');
      exiger(estNombre(par.pas) && par.pas > 0, ou + '.pas : nombre positif attendu');
      exiger(typeof par.redemarre === 'boolean', ou + '.redemarre : vrai ou faux attendu');
    });

    chaque('options', function (option, ou) {
      noterId(options, option.id, ou);
      exiger(estTexte(option.id) && estTexte(option.nom), ou + ' : id et nom attendus');
      exiger(typeof option.defaut === 'boolean', ou + '.defaut : vrai ou faux attendu');
    });

    chaque('mesures', function (mesure, ou) {
      noterId(mesures, mesure.id, ou);
      ['id', 'symbole', 'nom'].forEach(function (champ) {
        exiger(estTexte(mesure[champ]), ou + '.' + champ + ' : texte manquant');
      });
      exiger(typeof mesure.unite === 'string', ou + '.unite : texte manquant');
      exiger(Number.isInteger(mesure.decimales) && mesure.decimales >= 0,
        ou + '.decimales : entier positif ou nul attendu');
      exiger(typeof mesure.calcule === 'function', ou + '.calcule : fonction manquante');
      exiger(mesure.equilibre === undefined || typeof mesure.equilibre === 'function',
        ou + '.equilibre : fonction attendue');
    });

    if (Array.isArray(fiche.courbes)) {
      fiche.courbes.forEach(function (id) {
        exiger(mesures.indexOf(id) >= 0, 'courbes : mesure inconnue « ' + id + ' »');
      });
    } else {
      erreurs.push('courbes : liste manquante');
    }

    chaque('verifications', function (v, ou) {
      exiger(estTexte(v.nom), ou + '.nom : texte manquant');
      exiger(mesures.indexOf(v.mesure) >= 0, ou + ' : mesure inconnue « ' + v.mesure + ' »');
      exiger(estNombre(v.tolerance), ou + '.tolerance : nombre attendu');
      reglagesConnus(v.p, parametres, ou + '.p');
      reglagesConnus(v.o, options, ou + '.o');
      if (v.type === 'conservation') {
        exiger(estNombre(v.duree) && v.duree > 0, ou + '.duree : nombre positif attendu');
      } else if (v.type === 'valeur') {
        exiger(estNombre(v.instant) && v.instant > 0, ou + '.instant : nombre positif attendu');
        exiger(estNombre(v.attendu), ou + '.attendu : nombre attendu');
      } else {
        erreurs.push(ou + ' : type inconnu « ' + v.type + ' »');
      }
    });

    if (fiche.evenements !== undefined) {
      chaque('evenements', function (ev, ou) {
        exiger(typeof ev.condition === 'function' && typeof ev.effet === 'function',
          ou + ' : fonctions condition et effet attendues');
      });
    }

    chaque('vues', function (vue, ou) {
      exiger(estTexte(vue.nom), ou + '.nom : texte manquant');
      exiger(estPoint(vue.position), ou + '.position : trois nombres attendus');
      exiger(estPoint(vue.cible), ou + '.cible : trois nombres attendus');
    });

    return erreurs;
  };

  Labo.enregistrer = function (fiche) {
    var erreurs = Labo.controler(fiche);
    if (erreurs.length === 0 && Object.prototype.hasOwnProperty.call(Labo.fiches, fiche.id)) {
      erreurs.push('identifiant déjà enregistré');
    }
    if (erreurs.length > 0) {
      throw new Error('Fiche « ' + (fiche && fiche.id) + ' » refusée : ' + erreurs.join(' ; '));
    }
    Labo.fiches[fiche.id] = fiche;
  };

  // Réglages de départ : p (paramètres) et o (cases à cocher).
  Labo.valeursParDefaut = function (fiche) {
    var p = {}, o = {};
    fiche.parametres.forEach(function (par) { p[par.id] = par.defaut; });
    fiche.options.forEach(function (option) { o[option.id] = option.defaut; });
    return { p: p, o: o };
  };
})(window.Labo = window.Labo || {});
