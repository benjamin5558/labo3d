// Page animation.html : ouvre l'animation ou le modèle demandé dans l'adresse, et permet de le corriger.
(function (Labo) {
  'use strict';
  var outils = Labo.outilsPage, el = outils.el;
  var NOM = /^[a-z0-9-]{1,80}$/;
  var BUDGET_VERIFICATION = 6;               // ms par image : l'animation reste fluide pendant ce calcul
  var ATTENTE_VIGNETTE = 1000;               // ms : le mouvement est lancé, la scène est cadrée

  async function charger(demande) {
    if (demande.modele) return Labo.lireModele(demande.modele);
    if (demande.id) {
      if (!NOM.test(demande.id)) throw new Error('Nom d’animation incorrect.');
      return Labo.appeler('GET', 'animations/' + demande.id);
    }
    var nom = demande.exemple;
    if (!nom || !/^[a-z0-9-]+$/i.test(nom)) throw new Error('Aucune animation demandée, ou nom incorrect.');
    var reponse;
    try {
      reponse = await fetch('exemples/' + nom + '.json');
    } catch (erreur) {
      throw new Labo.ErreurRelais('relais');
    }
    if (!reponse.ok) throw new Error('L’animation « ' + nom + ' » est introuvable.');
    try {
      return await reponse.json();
    } catch (erreur) {
      throw new Labo.ErreurRelais('illisible');
    }
  }

  function lienRetour(modele, telephone) {
    var lien = outils.lien(telephone ? 'Accueil' : modele ? '← Accueil' : '← Mes animations', 'index.html');
    lien.className = 'retour';
    return lien;
  }

  // Petite image de la scène pour la carte de l'accueil, prise une seule fois.
  function prendreVignette(conteneur, id, prefixe) {
    var memoire = Labo.memoire(prefixe), cle = Labo.VIGNETTE + id;
    if (memoire.lire(cle)) return;
    var debut = performance.now();
    requestAnimationFrame(function essayer(maintenant) {
      if (maintenant - debut < ATTENTE_VIGNETTE) {
        requestAnimationFrame(essayer);
        return;
      }
      // Cette fonction passe après le dessin de la même image : le canevas n'est pas encore effacé.
      var scene = conteneur.querySelector('.scene canvas');
      if (!scene || !scene.width || !scene.height) return;
      var image = document.createElement('canvas'), ctx = image.getContext('2d');
      image.width = 480;
      image.height = 300;
      ctx.fillStyle = '#eceff2';
      ctx.fillRect(0, 0, image.width, image.height);
      var echelle = Math.min(image.width / scene.width, image.height / scene.height);
      var l = scene.width * echelle, h = scene.height * echelle;
      var x = (image.width - l) / 2, y = (image.height - h) / 2;
      ctx.drawImage(scene, x, y, l, h);
      // Les bords de la scène sont prolongés sur les côtés : la limite du sol ne se voit pas.
      if (x > 0) {
        ctx.drawImage(scene, 0, 0, 1, scene.height, 0, 0, x + 1, h);
        ctx.drawImage(scene, scene.width - 1, 0, 1, scene.height, x + l - 1, 0, x + 1, h);
      }
      // Safari ne sait pas écrire le WebP : il donnerait un PNG, dix fois plus lourd.
      var texte = image.toDataURL('image/webp', 0.8);
      memoire.ecrire(cle, texte.startsWith('data:image/webp') ? texte : image.toDataURL('image/jpeg', 0.8));
    });
  }

  // Place d'une annonce sur l'animation : sous le titre, ou en haut du premier onglet sur le téléphone.
  function annoncer(conteneur, bloc) {
    var annonces = conteneur.querySelector('.annonces');
    if (annonces) annonces.prepend(bloc);
    else conteneur.querySelector('.titre').after(bloc);
  }

  // Sous le titre d'une version corrigée : le message, et un lien vers la version précédente si elle existe.
  // Sous celui d'une copie de modèle : d'où elle vient, avec un lien vers le modèle.
  function montrerVersion(conteneur, donnees) {
    var corrigee = typeof donnees.correction === 'string' && !!donnees.correction;
    var id = corrigee && typeof donnees.precedente === 'string' && NOM.test(donnees.precedente) ? donnees.precedente : null;
    var modele = !id && typeof donnees.modele === 'string' ? donnees.modele : null;
    if (!corrigee && !modele) return;
    var ligne = el('p', 'version'), message = el('span', '', corrigee ? 'Version corrigée : ' + outils.premiereLigne(donnees.correction) :
      'Copie d’un modèle prêt à l’emploi, avec tes réglages de départ.');
    if (corrigee) message.title = donnees.correction;
    ligne.appendChild(message);
    annoncer(conteneur, ligne);
    if (!id && !modele) return;
    (id ? Labo.appeler('GET', 'animations/' + id) : Labo.lireModele(modele)).then(function () {
      ligne.appendChild(outils.lien(id ? 'Voir la version précédente' : 'Voir le modèle',
        outils.adresse(id || Labo.referenceModele(modele))));
    }, function () { /* n'existe plus : pas de lien */ });
  }

  // L'énoncé de la barre est maintenant celui d'une animation enregistrée : il n'y attend plus.
  function viderBarre(enonce, prefixe) {
    var memoire = Labo.memoire(prefixe);
    if (enonce && String(memoire.lire('brouillon') || '').trim() === enonce) memoire.effacer('brouillon');
  }

  // Sous le titre d'un modèle : ce qu'il est, et de quoi en garder une copie. enonce : celui de l'élève, ou ''.
  function montrerModele(conteneur, id, donnees, enonce, moteur, options) {
    var bande = el('div', 'pret'), texte = el('p'), suffixe = Labo.auHasard();
    var comparer = outils.lien(enonce ? 'Compare son énoncé type avec le tien' : 'Compare son énoncé type avec ton exercice',
      '#' + conteneur.querySelector('.enonce').id);
    texte.append('Modèle prêt à l’emploi. ', comparer, ' : ils peuvent être différents.');
    var garder = outils.bouton('', 'Garder dans Mes animations', ouvrirFormulaire);
    bande.append(texte, garder);
    annoncer(conteneur, bande);

    function ouvrirFormulaire() {
      var formulaire = el('form'), etiquette = el('label', '', 'Nom'), nom = el('input'), erreurs = el('div');
      var valider = el('button', 'principal', 'Garder');
      nom.type = 'text';
      nom.maxLength = 200;                       // limite des fiches
      nom.value = donnees.titre;
      nom.id = etiquette.htmlFor = 'nom-copie';
      valider.type = 'submit';
      function fermer() {
        bande.replaceChildren(texte, garder);
        garder.focus();
      }
      formulaire.append(etiquette, nom, valider, outils.bouton('', 'Annuler', fermer),
        el('p', 'aide', 'Tes réglages actuels deviennent ceux de départ.'), erreurs);
      formulaire.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !e.isComposing) fermer();
      });
      formulaire.addEventListener('submit', async function (e) {
        e.preventDefault();
        if (valider.disabled) return;
        if (!nom.value.trim()) {
          nom.focus();
          return;
        }
        valider.disabled = true;
        try {
          var copie = Labo.copierModele(donnees, { modele: id, p: moteur.p, o: moteur.o, titre: nom.value.trim(), enonce: enonce });
          var idCopie = await Labo.garderFiche(copie, suffixe);
          viderBarre(enonce, options.prefixe || Labo.PREFIXE);
          ouvrirAdresse(options)(outils.adresse(idCopie));
        } catch (erreur) {
          erreurs.replaceChildren(outils.alerte(Labo.expliquerErreur(erreur)));
          valider.disabled = false;
        }
      });
      bande.replaceChildren(formulaire);
      nom.focus();
      nom.select();
    }
  }
  function ouvrirAdresse(options) {
    return options.ouvrir || function (adresse) { location.href = adresse; };
  }

  // Remplit la rubrique « Corriger » de la page. Renvoie ce qui la suit (Labo.suivreCreations).
  // id : celui de l'animation, ou la référence du modèle. enonce : celui de l'élève pour un modèle, ou ''.
  function monterCorrection(conteneur, section, id, donnees, enonce, options, signal) {
    var formulaire = el('form'), champ = el('textarea'), pied = el('div', 'pied');
    var etiquette = el('label', '', Labo.modeleDe(id) ?
      'Que faut-il changer ? Claude en fera une copie corrigée dans Mes animations, le modèle ne change pas.' :
      'Que faut-il changer ? Une nouvelle version sera créée, celle-ci est gardée.');
    champ.id = etiquette.htmlFor = 'correction';
    champ.rows = 2;
    champ.placeholder = 'Ajoute un frottement de l’air';
    champ.spellcheck = false;
    var aide = el('p', 'aide'), longueur = el('p', 'longueur'), envoyer = el('button', 'principal', 'Corriger');
    aide.append(el('kbd', '', 'Entrée'), ' envoie, ', el('kbd', '', 'Maj+Entrée'), ' va à la ligne.');
    envoyer.type = 'submit';
    pied.append(aide, longueur, envoyer);
    formulaire.append(etiquette, champ, pied);
    var zone = el('div', 'creation');
    section.append(formulaire, zone);
    // L'élève se sert de l'animation depuis l'envoi : la page n'est pas remplacée sous ses yeux.
    var utilisee = false;
    ['pointerdown', 'keydown', 'wheel'].forEach(function (type) {
      conteneur.addEventListener(type, function (e) { if (!section.contains(e.target)) utilisee = true; }, { passive: true, signal: signal });
    });
    return Labo.suivreCreations({
      formulaire: formulaire, champ: champ, longueur: longueur, zone: zone, region: section,
      max: Labo.CORRECTION_MAX, vide: 'correctionVide', long: 'correctionLongue', brouillon: Labo.cleCorrection(id),
      prefixe: options.prefixe || Labo.PREFIXE, attente: options.attente, budgetMs: BUDGET_VERIFICATION, signal: signal,
      ouvrir: ouvrirAdresse(options),
      choix: function (texte) {
        // Une fiche sans énoncé (écrite à la main) : son titre dit de quoi il s'agit.
        return { enonce: String(enonce || donnees.enonce || donnees.titre).trim(), fiche: donnees, correction: texte, precedente: id };
      },
      accepte: function (sujet) { return !!sujet.correction && sujet.precedente === id; },
      reprendTout: false,
      surOccupation: function (oui) {
        pied.hidden = oui;
        if (oui) utilisee = false;
      },
      surFin: function () { viderBarre(enonce, options.prefixe || Labo.PREFIXE); },
      surRefus: function () {},                  // le message est gardé dans le brouillon de sa page
      surEchange: function () {},                // Ctrl+Z rend le message remplacé
      surChangement: function () {},
      surPrete: function (resultat) {            // la rubrique est peut-être hors de l'écran
        var ligne = conteneur.querySelector('.version.neuve') || el('p', 'version neuve');
        ligne.replaceChildren(el('span', '', 'La version corrigée est prête :'), outils.lien(resultat.titre, outils.adresse(resultat.id)));
        conteneur.querySelector('.titre').after(ligne);
      },
      peutOuvrir: function (libre) { return libre && !utilisee; },
      textes: {
        attente: 'L’animation reste utilisable. Tu peux aussi en ouvrir une autre : le résultat t’attendra dans Mes animations.',
        garde: 'Ton message est gardé : tu pourras l’envoyer ensuite.',
        arretee: 'Correction arrêtée. Ton message est toujours dans le champ.',
        nonEnvoye: 'Ta correction n’a pas été envoyée : une autre fenêtre de Labo 3D suivait déjà une création. ' +
          'Tu peux l’envoyer maintenant.',
        remettre: 'Remettre ce message dans le champ',
        remplacer: 'L’arrêter et corriger'
      }
    });
  }

  // demande : {id}, {modele, enonce} ou {exemple}. enonce : l'élève vient d'un énoncé tapé. options, pour les tests : prefixe de la mémoire,
  // attente entre deux questions au relais, ouvrir(adresse). telephone : page du téléphone, sans correction.
  // Renvoie ce que renvoie Labo.afficherAnimation, ou null après un message d'erreur.
  Labo.ouvrirAnimation = async function (conteneur, demande, options) {
    options = options || {};
    try {
      var donnees = await charger(demande);
      conteneur.replaceChildren();
      var fin = new AbortController(), suivi = null, prefixe = options.prefixe || Labo.PREFIXE;
      var reference = demande.modele ? Labo.referenceModele(demande.modele) : demande.id;
      var enonce = demande.modele && demande.enonce ? String(Labo.memoire(prefixe).lire('enonce-' + reference) || '').trim() : '';
      var animation = Labo.afficherAnimation(conteneur, donnees, reference ? {
        telephone: options.telephone,
        corriger: options.telephone ? null : function (section) { suivi = monterCorrection(conteneur, section, reference, donnees, enonce, options, fin.signal); },
        modele: demande.modele ? { enonce: enonce } : null
      } : { telephone: options.telephone });
      conteneur.querySelector('.titre, .erreur').prepend(lienRetour(demande.modele, options.telephone));
      if (animation.moteur) {
        document.title = donnees.titre + ' – Labo 3D';
        if (demande.modele) montrerModele(conteneur, demande.modele, donnees, enonce, animation.moteur, options);
        else montrerVersion(conteneur, donnees);
        if (reference) prendreVignette(conteneur, reference, prefixe);
        if (suivi) suivi.reprendre();
      }
      return { moteur: animation.moteur, detruire: function () { fin.abort(); animation.detruire(); } };
    } catch (erreur) {
      var message = document.createElement('div'), texte = document.createElement('p');
      message.className = 'chargement';
      texte.setAttribute('role', 'alert');
      texte.textContent = Labo.expliquerErreur(erreur);
      message.append(lienRetour(demande.modele, options.telephone), texte);
      conteneur.replaceChildren(message);
      return null;
    }
  };

  var racine = document.getElementById('animation');
  if (racine) {
    var adresse = new URLSearchParams(location.search);
    Labo.ouvrirAnimation(racine, { id: adresse.get('id'), exemple: adresse.get('exemple'),
      modele: adresse.get('modele'), enonce: adresse.has('enonce') });
    Labo.signalerPresence();
  }
})(window.Labo = window.Labo || {});
