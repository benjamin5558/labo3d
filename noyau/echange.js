// Fichier d'échange entre le PC et le téléphone : l'écrire, et le relire comme une donnée inconnue.
//   { format, version, animations: [{id, fiche}, …] }
(function (Labo) {
  'use strict';

  var ECHANGE = Labo.ECHANGE = {
    nom: 'labo3d-animations.json',
    format: 'labo3d-animations',
    version: 1,
    octetsMax: 20e6,                   // du fichier
    ficheMax: 1e6,                     // caractères d'une fiche, comme dans le relais
    nombreMax: 200
  };
  var IDENTIFIANT = /^[a-z0-9-]{1,80}$/;
  var CHAMPS = ['version', 'titre', 'chapitre', 'enonce', 'secondesReelles', 'constantes', 'parametres', 'options', 'etat',
    'intermediaires', 'arrets', 'evenements', 'mesures', 'essentiel', 'courbes', 'objets', 'vecteurs', 'vues', 'equations', 'hypotheses',
    'ajouts', 'verifications'];

  // Ce que le logiciel ajoute à une fiche enregistrée. Mal écrit, un de ces champs est oublié : la fiche marche sans lui.
  function estId(v) { return typeof v === 'string' && IDENTIFIANT.test(v); }
  var HISTOIRE = {
    creee: function (v) { return typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v)); },
    precedente: estId,
    origine: estId,
    modele: estId,
    correction: function (v) { return typeof v === 'string' && v !== '' && v.length <= 1000; },
    echecs: function (v) { return Number.isInteger(v) && v > 0 && v <= 100; }
  };

  // Codes de Labo.ErreurRelais pour un fichier entier refusé.
  Object.assign(Labo.EXPLICATIONS, {
    fichierIllisible: 'Ce fichier est abîmé ou n’est pas un fichier de Labo 3D. Exporte-le de nouveau depuis le PC.',
    fichierAutre: 'Ce fichier ne vient pas de l’export de Labo 3D. Choisis « labo3d-animations.json ».',
    fichierRecent: 'Ce fichier vient d’une version plus récente de Labo 3D. Mets l’application à jour, puis réessaie.',
    fichierVide: 'Ce fichier ne contient aucune animation.',
    fichierLong: 'Ce fichier contient plus de ' + ECHANGE.nombreMax + ' animations. Exporte-les en plusieurs fois.',
    fichierGros: 'Ce fichier dépasse ' + ECHANGE.octetsMax / 1e6 + ' Mo. Exporte moins d’animations à la fois.'
  });
  function refuser(code) { throw new Labo.ErreurRelais(code); }

  // Copie avec les seuls champs connus.
  function nettoyer(fiche) {
    var copie = {};
    CHAMPS.forEach(function (nom) { if (Object.hasOwn(fiche, nom)) copie[nom] = fiche[nom]; });
    Object.keys(HISTOIRE).forEach(function (nom) {
      if (Object.hasOwn(fiche, nom) && HISTOIRE[nom](fiche[nom])) copie[nom] = fiche[nom];
    });
    return copie;
  }

  // Contrôle une animation reçue : {id, fiche}, ou {nom, raison}.
  function examiner(x, i) {
    var fiche = x && typeof x === 'object' ? x.fiche : null;
    var nom = fiche && typeof fiche.titre === 'string' && fiche.titre.trim() ? fiche.titre.slice(0, 80) : 'Animation n° ' + (i + 1);
    function mauvaise(raison) { return { nom: nom, raison: raison }; }
    if (!fiche || typeof fiche !== 'object' || Array.isArray(fiche)) return mauvaise('fiche absente');
    if (!estId(x.id) || Labo.modeleDe(x.id)) return mauvaise('identifiant incorrect');
    var copie = nettoyer(fiche);
    // Tout dans le try : une fiche imbriquée sans fin fait déborder la pile, et ne doit refuser qu’elle.
    try {
      if (JSON.stringify(copie).length > ECHANGE.ficheMax) return mauvaise('fiche trop grosse');
      var erreurs = Labo.controlerDonnees(copie);
      if (erreurs.length) return mauvaise(erreurs[0] + (erreurs.length > 1 ? ' (et ' + (erreurs.length - 1) + ' autre' + (erreurs.length > 2 ? 's' : '') + ')' : ''));
      Labo.compiler(copie);
      // Comme les autres ajouts : un corrigé abîmé est oublié, la fiche est gardée.
      var corrige = Labo.corrigeDe(fiche);
      if (corrige && JSON.stringify(copie).length + JSON.stringify(corrige).length < ECHANGE.ficheMax) copie.corrige = corrige;
    } catch (erreur) {
      return mauvaise(Labo.messageErreur(erreur));
    }
    return { id: x.id, fiche: copie };
  }

  // liste : [{id, fiche}]. Renvoie {texte, nombre, refusees: [{nom, raison}]} ; texte est null si rien n'est bon.
  // Une fiche que le téléphone refuserait n'est pas mise dans le fichier.
  Labo.composerExport = function (liste) {
    var vues = liste.map(examiner), bonnes = vues.filter(function (v) { return v.fiche; });
    if (bonnes.length > ECHANGE.nombreMax) refuser('fichierLong');
    var texte = bonnes.length ? JSON.stringify({ format: ECHANGE.format, version: ECHANGE.version, animations: bonnes }) : null;
    if (texte && new Blob([texte]).size > ECHANGE.octetsMax) refuser('fichierGros');
    return { texte: texte, nombre: bonnes.length, refusees: vues.filter(function (v) { return !v.fiche; }) };
  };

  var PAQUET = 10;                     // fiches bonnes confiées à la fois à surPaquet

  // Renvoie {bonnes: [{id, fiche}], mauvaises: [{nom, raison, doublon}]}. Facultatifs : surProgres(faites, total),
  // et surPaquet(bonnes), attendu, pour les ranger au fur et à mesure.
  // La page respire entre deux fiches. Lance une Labo.ErreurRelais si le fichier entier est refusé.
  Labo.lireExport = async function (texte, surProgres, surPaquet) {
    var lu;
    try { lu = JSON.parse(texte); } catch (erreur) { refuser('fichierIllisible'); }
    if (!lu || lu.format !== ECHANGE.format || !Array.isArray(lu.animations)) refuser('fichierAutre');
    if (lu.version !== ECHANGE.version) refuser(lu.version > ECHANGE.version ? 'fichierRecent' : 'fichierAutre');
    if (!lu.animations.length) refuser('fichierVide');
    if (lu.animations.length > ECHANGE.nombreMax) refuser('fichierLong');
    var bonnes = [], mauvaises = [], ids = new Set(), confiees = 0;
    for (var i = 0; i < lu.animations.length; i++) {
      var x = examiner(lu.animations[i], i);
      if (x.fiche && ids.has(x.id)) x = { nom: x.fiche.titre, raison: 'déjà présente dans ce fichier', doublon: true };
      if (x.fiche) {
        ids.add(x.id);
        bonnes.push(x);
      } else mauvaises.push(x);
      if (surProgres) surProgres(i + 1, lu.animations.length);
      if (surPaquet && (bonnes.length - confiees >= PAQUET || (i + 1 === lu.animations.length && bonnes.length > confiees))) {
        var paquet = bonnes.slice(confiees);
        confiees = bonnes.length;
        await surPaquet(paquet);
      }
      await new Promise(function (suite) { setTimeout(suite, 0); });
    }
    return { bonnes: bonnes, mauvaises: mauvaises };
  };

  // fichier : celui choisi par l'élève. Sa taille est regardée avant de le lire.
  Labo.lireFichierExport = async function (fichier, surProgres, surPaquet) {
    if (fichier.size > ECHANGE.octetsMax) refuser('fichierGros');
    var texte;
    try { texte = await fichier.text(); } catch (erreur) { refuser('fichierIllisible'); }
    return Labo.lireExport(texte, surProgres, surPaquet);
  };

  // Enregistre un texte dans le dossier Téléchargements.
  Labo.telecharger = function (nom, texte) {
    var adresse = URL.createObjectURL(new Blob([texte], { type: 'application/json' })), lien = document.createElement('a');
    lien.href = adresse;
    lien.download = nom;
    lien.hidden = true;
    document.body.appendChild(lien);
    lien.click();
    lien.remove();
    setTimeout(function () { URL.revokeObjectURL(adresse); }, 60000);
  };
})(window.Labo = window.Labo || {});
