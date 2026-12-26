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

  // Petite image de la scène pour la carte de l'accueil, prise une seule fois : transparente, elle va aux deux thèmes.
  function prendreVignette(animation, id, prefixe, signal) {
    var memoire = Labo.memoire(prefixe), cle = Labo.VIGNETTE + id;
    if (Labo.lireVignette(memoire, id).neuve) return;
    setTimeout(function essayer() {
      if (signal.aborted) return;
      if (document.hidden) {
        setTimeout(essayer, ATTENTE_VIGNETTE);
        return;
      }
      var image = animation.photographier(480, 315);
      if (!image) return;
      var texte = image.toDataURL('image/webp', 0.8);
      // Safari ne sait pas écrire le WebP : il donne un PNG, bien plus lourd, donc plus petit.
      if (!texte.startsWith('data:image/webp')) texte = animation.photographier(320, 210).toDataURL('image/png');
      memoire.ecrire(cle, { image: texte });
    }, ATTENTE_VIGNETTE);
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
    var ligne = el('p', 'version'), message = el('span', '', corrigee ? 'Version modifiée : ' + outils.premiereLigne(donnees.correction) :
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
    var entete = conteneur.querySelector('.titre .outils');      // sur le PC ; sinon à côté du texte
    function rangerGarder() {
      if (entete) entete.prepend(garder);
      else bande.append(garder);
    }
    bande.append(texte);
    rangerGarder();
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
        bande.replaceChildren(texte);
        rangerGarder();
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
      garder.remove();
      bande.replaceChildren(formulaire);
      nom.focus();
      nom.select();
    }
  }
  function ouvrirAdresse(options) {
    return options.ouvrir || function (adresse) { location.href = adresse; };
  }

  // Le corrigé ne concerne pas l'animation à changer : Claude n'a pas à le relire.
  function sansCorrige(donnees) {
    var copie = Object.assign({}, donnees);
    delete copie.corrige;
    return copie;
  }

  // Remplit la rubrique « Modifier l'animation » de la page. Renvoie ce qui la suit (Labo.suivreCreations).
  // id : celui de l'animation, ou la référence du modèle. enonce : celui de l'élève pour un modèle, ou ''.
  function monterCorrection(conteneur, section, id, donnees, enonce, options, signal) {
    var formulaire = el('form'), champ = el('textarea'), pied = el('div', 'pied');
    var etiquette = el('label', '', Labo.modeleDe(id) ?
      'Que faut-il changer ? Claude en fera une copie modifiée dans Mes animations, le modèle ne change pas.' :
      'Que faut-il changer ? Une nouvelle version sera créée, celle-ci est gardée.');
    champ.id = etiquette.htmlFor = 'correction';
    champ.rows = 2;
    champ.placeholder = 'Ajoute un frottement de l’air';
    champ.spellcheck = false;
    var aide = el('p', 'aide'), longueur = el('p', 'longueur'), envoyer = el('button', 'principal', 'Modifier');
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
        return { enonce: String(enonce || donnees.enonce || donnees.titre).trim(), fiche: sansCorrige(donnees), correction: texte, precedente: id };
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
        ligne.replaceChildren(el('span', '', 'La version modifiée est prête :'), outils.lien(resultat.titre, outils.adresse(resultat.id)));
        conteneur.querySelector('.titre').after(ligne);
      },
      peutOuvrir: function (libre) { return libre && !utilisee; },
      textes: {
        attente: 'L’animation reste utilisable. Tu peux aussi en ouvrir une autre : le résultat t’attendra dans Mes animations.',
        garde: 'Ton message est gardé : tu pourras l’envoyer ensuite.',
        arretee: 'Modification arrêtée. Ton message est toujours dans le champ.',
        nonEnvoye: 'Ta demande n’a pas été envoyée : une autre fenêtre de Labo 3D suivait déjà une création. ' +
          'Tu peux l’envoyer maintenant.',
        remettre: 'Remettre ce message dans le champ',
        remplacer: 'L’arrêter et modifier'
      }
    });
  }

  // --- Corrigé ---

  var NIVEAUX = ['Terminale', 'Première année d’ingénieur', 'Deuxième année d’ingénieur', 'Licence de physique'];
  var VERSIONS_MAX = 20;                     // remontées au plus, à la recherche d'un corrigé

  // Le corrigé à montrer avec cette fiche : {corrige, fiche, ancien}, ou null. Une version corrigée sans corrigé montre
  // celui de la version précédente si l'énoncé est le même ; il est alors contrôlé avec la fiche de cette version.
  async function trouverCorrige(donnees) {
    var fiche = donnees, vues = new Set();
    for (var i = 0; i <= VERSIONS_MAX; i++) {
      var corrige = Labo.corrigeDe(fiche);
      if (corrige) return { corrige: corrige, fiche: fiche, ancien: i > 0 };
      var id = fiche.precedente;
      if (typeof id !== 'string' || !NOM.test(id) || vues.has(id)) return null;
      vues.add(id);
      try { fiche = await Labo.appeler('GET', 'animations/' + id); } catch (erreur) { return null; }
      if (String(fiche.enonce || '').trim() !== String(donnees.enonce || '').trim()) return null;
    }
    return null;
  }

  // Remplit l'onglet du corrigé. trouve : voir trouverCorrige. note : phrase placée avant, ou ''.
  // id : celui de l'animation si l'élève peut demander un corrigé, sinon null : rien n'est alors demandé à Claude.
  // voir(resultat) : le montre dans la scène.
  // Renvoie {remplir(section), ouvrir()} pour Labo.afficherAnimation, et reprendre().
  function monterCorrige(id, donnees, trouve, note, voir, options, signal) {
    var prefixe = options.prefixe || Labo.PREFIXE, memoire = Labo.memoire(prefixe), cle = 'corrige-' + id;
    var liste = el('div'), pied = el('div', 'demande');
    var ouvert = false, montre = null, fin = null;       // montre : {controler()} du corrigé affiché
    var horloge = 0, arreter = null;
    signal.addEventListener('abort', function () { clearInterval(horloge); });

    function montrerCorrige() {
      if (fin) fin.abort();
      fin = new AbortController();
      signal.addEventListener('abort', fin.abort.bind(fin), { signal: fin.signal });
      liste.replaceChildren();
      if (note) liste.append(el('p', 'note', note));
      else if (trouve.ancien) liste.append(el('p', 'note', 'Corrigé de la version précédente de cette animation : l’énoncé est le même.'));
      // Le corrigé d'une autre version : ses réglages n'existent peut-être pas ici.
      montre = Labo.montrerCorrige(liste, trouve.corrige, trouve.fiche, { signal: fin.signal, voir: trouve.ancien ? null : voir });
      if (ouvert) montre.controler();
    }
    // Le bouton touché vient de disparaître : le clavier reste dans l'onglet.
    function remplacerPied(elements, cible) {
      var ici = pied.contains(document.activeElement);
      pied.replaceChildren.apply(pied, elements);
      if (ici && cible) cible.focus({ preventScroll: true });
    }

    function montrerRepos() {
      if (!trouve) {
        montrerFormulaire();
        return;
      }
      var refaire = outils.bouton('discret', 'Refaire le corrigé', function () { montrerFormulaire(); });
      remplacerPied([refaire], refaire);
    }
    // avis : ce qui vient d'arriver, ou rien.
    function montrerFormulaire(avis) {
      var formulaire = el('form'), etiquette = el('label', '', 'Ton niveau'), choix = el('select'), ligne;
      var retenu = memoire.lire('niveau'), valider = el('button', 'principal', trouve ? 'Refaire' : 'Corriger l’exercice');
      NIVEAUX.forEach(function (n) { choix.append(new Option(n, n)); });
      choix.value = NIVEAUX.includes(retenu) ? retenu : NIVEAUX[1];
      choix.id = etiquette.htmlFor = 'niveau-corrige';
      valider.type = 'submit';
      ligne = outils.ligneBoutons([etiquette, choix, valider]);
      if (trouve) ligne.append(outils.bouton('', 'Annuler', montrerRepos));
      formulaire.append(el('p', '', trouve ? 'Claude écrira un nouveau corrigé, au niveau choisi. Celui-ci reste affiché en attendant, puis il sera remplacé.' :
        'Claude peut corriger ton exercice question par question : méthode, calculs, résultats. La simulation contrôle ensuite les nombres.'), ligne);
      choix.addEventListener('change', function () { memoire.ecrire('niveau', choix.value); });
      formulaire.addEventListener('submit', function (e) {
        e.preventDefault();
        memoire.ecrire('niveau', choix.value);
        lancer({ niveau: choix.value });
      });
      remplacerPied(avis ? [avis, formulaire] : [formulaire], trouve ? choix : valider);
    }

    // Renvoie la fonction qui annonce une étape.
    function montrerEtapes(debut) {
      var etapes = el('ol', 'etapes'), courante = null, duree = el('p', 'duree'), temps = el('strong');
      etapes.setAttribute('role', 'status');
      duree.append('Depuis ', temps, '.');
      var boutonArret = outils.bouton('', 'Arrêter', function () {
        boutonArret.disabled = true;
        arreter.abort();
      });
      remplacerPied([etapes, outils.ligneBoutons([boutonArret, duree]),
        el('p', 'aide', 'L’animation reste utilisable. Tu peux aussi en ouvrir une autre : le corrigé t’attendra ici.')], boutonArret);
      function battre() {
        var s = Math.max(0, Math.round((Date.now() - debut) / 1000));
        temps.textContent = s < 60 ? s + ' s' : Math.floor(s / 60) + ' min ' + s % 60 + ' s';
      }
      battre();
      clearInterval(horloge);
      horloge = setInterval(battre, 1000);
      return function (texte) {
        if (courante && courante.textContent === texte) return;
        if (courante) {
          courante.className = 'faite';
          courante.removeAttribute('aria-current');
        }
        courante = el('li', '', texte);
        courante.setAttribute('aria-current', 'step');
        etapes.append(courante);
      };
    }

    // suivi : {niveau, creation, debut, corrige}, retenu pour reprendre. corrige : reçu, il reste à l'enregistrer.
    // Une seule fenêtre s'en occupe ; les autres attendent, puis relisent la fiche.
    async function lancer(suivi) {
      suivi = Object.assign({ debut: Date.now() }, suivi);
      arreter = new AbortController();
      var controle = arreter, etape = montrerEtapes(suivi.debut), reprise = !!(suivi.creation || suivi.corrige), obtenu = false;
      function partir() { controle.abort('quitter'); }
      signal.addEventListener('abort', partir);
      etape('Claude rédige le corrigé');
      try {
        await navigator.locks.request(prefixe + cle, { signal: controle.signal }, async function () {
          obtenu = true;
          var relue = Labo.corrigeDe(await Labo.appeler('GET', 'animations/' + id));
          // Une autre fenêtre vient de le terminer : ne pas en payer un second.
          if (reprise ? !memoire.lire(cle) : relue && Date.parse(relue.cree) > suivi.debut) {
            if (relue) trouve = { corrige: relue, fiche: donnees, ancien: false };
            return;
          }
          await derouler(suivi, controle.signal, etape);
        });
        if (signal.aborted) return;
        clearInterval(horloge);
        if (trouve) montrerCorrige();
        var premiere = liste.querySelector('summary'), ici = pied.contains(document.activeElement);
        montrerRepos();
        if (ici && premiere) premiere.focus({ preventScroll: true });
      } catch (erreur) {
        if (signal.aborted) return;
        clearInterval(horloge);
        if (obtenu) echouer(erreur, suivi, controle.signal.aborted);
        else montrerRepos();                       // l'autre fenêtre continue
      } finally {
        signal.removeEventListener('abort', partir);
      }
    }
    async function derouler(suivi, arret, etape) {
      function noter() {
        if (suivi.creation || suivi.corrige) memoire.ecrire(cle, suivi);
        else memoire.effacer(cle);
      }
      if (!suivi.corrige) {
        var resultat = await Labo.creerCorrige({
          fiche: donnees, enonce: String(donnees.enonce || donnees.titre).trim(), niveau: suivi.niveau,
          idCreation: suivi.creation || undefined, attente: options.attente, budgetMs: BUDGET_VERIFICATION, signal: arret,
          surEtape: etape,
          surId: function (creation) {
            suivi.creation = creation;
            noter();
          }
        });
        suivi.creation = null;
        if (resultat.impossible) {
          noter();
          var refus = new Labo.ErreurRelais('impossible', 'Claude ne peut pas corriger cet énoncé. ' + resultat.impossible);
          throw refus;
        }
        suivi.corrige = resultat.corrige;
        noter();
      }
      etape('Enregistrement');
      var fiche = await Labo.appeler('GET', 'animations/' + id);
      fiche.corrige = suivi.corrige;
      await Labo.appeler('PUT', 'animations/' + id, fiche);
      memoire.effacer(cle);
      trouve = { corrige: suivi.corrige, fiche: donnees, ancien: false };
    }
    function echouer(erreur, suivi, arrete) {
      if (arrete || erreur.code === 'arretee') {
        memoire.effacer(cle);
        var avis = el('p', '', 'Corrigé arrêté.');
        avis.setAttribute('role', 'status');
        montrerFormulaire(avis);
        return;
      }
      if (erreur.code === 'impossible') {
        montrerFormulaire(outils.alerte(Labo.messageErreur(erreur)));
        return;
      }
      var principal = erreur.code === 'perimee' ? outils.boutonRecharger() :
        outils.bouton('principal', 'Réessayer', function () { lancer({ niveau: suivi.niveau, creation: suivi.creation, corrige: suivi.corrige }); });
      var elements = [outils.alerte(Labo.expliquerErreur(erreur)), outils.ligneBoutons([principal,
        outils.bouton('', trouve ? 'Annuler' : 'Changer de niveau', function () {
          memoire.effacer(cle);
          montrerRepos();
        })])];
      if (erreur.detail) {
        var details = el('details');
        details.append(el('summary', '', 'Détails'), el('p', '', erreur.detail));
        elements.push(details);
      }
      remplacerPied(elements, principal);
    }

    return {
      remplir: function (section) {
        section.append(liste);
        if (trouve) montrerCorrige();
        if (!id) return;
        section.append(pied);
        montrerRepos();
      },
      ouvrir: function () {
        ouvert = true;
        if (montre) montre.controler();
      },
      // Une création laissée en cours, ou un corrigé reçu mais pas encore enregistré.
      reprendre: function () {
        var suivi = id && memoire.lire(cle);
        if (!suivi || typeof suivi !== 'object') return;
        if (suivi.corrige && Labo.controlerCorrige(suivi.corrige, donnees).length) suivi.corrige = null;
        if (suivi.corrige || typeof suivi.creation === 'string') lancer(suivi);
        else memoire.effacer(cle);
      }
    };
  }

  // demande : {id}, {modele, enonce} ou {exemple}. enonce : l'élève vient d'un énoncé tapé. options, pour les tests : prefixe de la mémoire,
  // attente entre deux questions au relais, ouvrir(adresse). telephone : page du téléphone, sans correction.
  // Renvoie ce que renvoie Labo.afficherAnimation, ou null après un message d'erreur.
  Labo.ouvrirAnimation = async function (conteneur, demande, options) {
    options = options || {};
    try {
      var donnees = await charger(demande), trouve = await trouverCorrige(donnees);
      conteneur.replaceChildren();
      var fin = new AbortController(), suivi = null, prefixe = options.prefixe || Labo.PREFIXE;
      var reference = demande.modele ? Labo.referenceModele(demande.modele) : demande.id;
      var enonce = demande.modele && demande.enonce ? String(Labo.memoire(prefixe).lire('enonce-' + reference) || '').trim() : '';
      // Seule une animation de l'élève, sur le PC, peut demander un corrigé. Un modèle montre le sien.
      var demandable = demande.id && !options.telephone, corrige = null;
      if (trouve || demandable) {
        corrige = monterCorrige(demandable ? demande.id : null, donnees, trouve, !enonce ? '' : options.telephone ?
          'Ce corrigé répond à l’énoncé type, pas au tien : les questions et les valeurs peuvent être différentes.' :
          'Ce corrigé répond à l’énoncé type, pas au tien. Pour obtenir celui de ton exercice, clique sur « Garder dans Mes animations ».', function (x) { if (animation && animation.voir) animation.voir(x); }, options, fin.signal);
        corrige.titre = demande.modele ? 'Corrigé de l’énoncé type' : 'Corrigé';
      }
      var animation = Labo.afficherAnimation(conteneur, donnees, reference ? {
        telephone: options.telephone,
        corriger: options.telephone ? null : function (section) { suivi = monterCorrection(conteneur, section, reference, donnees, enonce, options, fin.signal); },
        modele: demande.modele ? { enonce: enonce } : null,
        corrige: corrige
      } : { telephone: options.telephone, corrige: corrige });
      conteneur.querySelector('.titre, .erreur').prepend(lienRetour(demande.modele, options.telephone));
      if (animation.moteur) {
        document.title = donnees.titre + ' – Labo 3D';
        if (demande.modele) montrerModele(conteneur, demande.modele, donnees, enonce, animation.moteur, options);
        else montrerVersion(conteneur, donnees);
        if (demande.id) prendreVignette(animation, reference, prefixe, fin.signal);
        if (suivi) suivi.reprendre();
        if (corrige) corrige.reprendre();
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
