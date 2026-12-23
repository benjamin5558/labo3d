// Accueil du téléphone : recherche ou énoncé, animations importées, modèles prêts à l'emploi.
// Rien ne s'y crée : cela se fait sur le PC. Tous les textes des fiches et de l'élève passent par textContent.
(function (Labo) {
  'use strict';

  var outils = Labo.outilsPage, el = outils.el, bouton = outils.bouton, VIGNETTE = Labo.VIGNETTE;
  var PAUSE = 400;                     // ms sans frappe avant de comparer un énoncé aux modèles
  var ENONCE_DES = 60;                 // caractères : au-delà, c'est un énoncé et non des mots à chercher
  var MOTS_ENONCE = 9;
  var REPRISE_MS = 30 * 60000;         // au-delà, l'application rouverte ne montre plus l'ancienne recherche
  var compteur = 0;

  function nombre(n, singulier, pluriel) { return n + ' ' + (n > 1 ? pluriel : singulier); }

  // options : depot (Labo.creerDepot). Pour les tests : prefixe de la mémoire, pause, ouvrir(adresse),
  // installee (l'application est ouverte par son icône). Renvoie {pret, quitter()}.
  Labo.afficherAccueilTelephone = function (conteneur, options) {
    var depot = options.depot, memoire = Labo.memoire(options.prefixe || Labo.PREFIXE), numero = ++compteur;
    var ouvrir = options.ouvrir || function (adresse) { location.href = adresse; };
    var fin = new AbortController();
    var page = el('div', 'poche'), entete = el('header'), principal = el('main');
    entete.append(el('h1', '', 'Labo 3D'));
    page.append(entete, principal);

    // --- Installer l'application ---
    if (!options.installee && !memoire.lire('installation-lue')) {
      var aide = el('section', 'installer'), etapes = el('ol');
      [['Dans Safari, touche ', 'Partager', ' (le carré avec une flèche vers le haut).'],
        ['Choisis ', 'Sur l’écran d’accueil', ', puis Ajouter.'],
        ['Ouvre Labo 3D par son icône et attends «\u00a0Prêt hors ligne\u00a0». ', '', 'Importe tes animations depuis là : Safari et l’application ne les partagent pas.']]
        .forEach(function (x) {
          var li = el('li');
          li.append(x[0]);
          if (x[1]) li.append(el('strong', '', x[1]));
          li.append(x[2]);
          etapes.append(li);
        });
      aide.append(el('h2', '', 'Installer sur l’iPhone'), etapes, el('p', 'aide', 'Il faut iOS 16.4 ou plus récent.'), bouton('discret', 'Masquer cette aide', function () {
        memoire.ecrire('installation-lue', true);
        aide.remove();
        champ.focus({ preventScroll: true });
      }));
      principal.append(aide);
    }

    // --- Recherche ---
    var recherche = el('section', 'recherche'), etiquette = el('label', '', 'Cherche un mot, ou colle ton énoncé'), champ = el('textarea');
    champ.id = etiquette.htmlFor = 'recherche-' + numero;
    champ.rows = 1;
    champ.placeholder = 'pendule, poulie, énoncé entier…';
    champ.spellcheck = false;
    champ.autocapitalize = 'none';
    champ.enterKeyHint = 'search';
    champ.maxLength = 4000;
    var effacer = bouton('effacer', '', function () {
      champ.value = '';
      surTexte();
      champ.focus();
    });
    effacer.setAttribute('aria-label', 'Effacer la recherche');
    var cadre = el('div', 'champ'), etat = el('p', 'trouves'), resultat = el('div');
    etat.setAttribute('role', 'status');
    cadre.append(champ, effacer);
    recherche.append(etiquette, cadre, etat, resultat);

    // --- Listes ---
    var miennes = el('section', 'miennes'), enteteMiennes = el('div', 'entete'), titreMiennes = el('h2', '', 'Mes animations');
    titreMiennes.tabIndex = -1;
    var fichier = el('input');
    fichier.type = 'file';
    fichier.accept = '.json,application/json';
    fichier.hidden = true;
    enteteMiennes.append(titreMiennes, bouton('', 'Importer des animations', function () { fichier.click(); }));
    var zoneImport = el('div', 'import'), liste = el('ul', 'liste'), vide = el('p', 'vide');
    miennes.append(enteteMiennes, fichier, zoneImport, vide, liste);
    var modeles = el('section', 'modeles'), messageModeles = el('div'), chapitres = el('div');
    modeles.append(el('h2', '', 'Modèles prêts à l’emploi'), messageModeles, chapitres);
    var pied = el('footer');
    pied.append(el('p', '', 'Les animations se créent et se corrigent sur ton PC. Exporte-les ensuite depuis l’accueil de Labo 3D, et importe-les ici.'),
      el('p', 'licence', 'Dessin 3D : Three.js, licence MIT.'));
    principal.append(recherche, miennes, modeles, pied);
    conteneur.append(page);

    var catalogue = [], animations = [], minuterie = 0;
    fin.signal.addEventListener('abort', function () { clearTimeout(minuterie); });

    function creerImage(reference, chapitre) {
      var cadreImage = el('div', 'vignette'), vignette = memoire.lire(VIGNETTE + reference);
      if (typeof vignette === 'string' && vignette.startsWith('data:image/')) {
        var img = el('img');
        img.alt = '';
        img.src = vignette;
        cadreImage.append(img);
      } else cadreImage.append(outils.dessiner(chapitre));
      return cadreImage;
    }

    // --- Rechercher et comparer ---
    function estEnonce(texte) { return texte.length > ENONCE_DES || texte.includes('\n') || texte.split(/\s+/).length >= MOTS_ENONCE; }
    function ajusterChamp() {
      champ.style.height = 'auto';
      champ.style.height = Math.min(champ.scrollHeight + 2, 180) + 'px';
      effacer.hidden = !champ.value;
    }
    function surTexte() {
      memoire.ecrire('brouillon', champ.value);
      memoire.ecrire('brouillon-date', Date.now());
      ajusterChamp();
      filtrer();
    }
    champ.addEventListener('input', surTexte);
    champ.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      e.preventDefault();                        // « Rechercher » range le clavier et montre le résultat
      champ.blur();
    });

    function filtrer() {
      var texte = champ.value.trim(), enonce = estEnonce(texte), mots = enonce ? '' : texte, n = 0, m = 0;
      Array.from(liste.children).forEach(function (ligne, i) {
        ligne.hidden = !Labo.chercherAnimations([animations[i]], mots).length;
        if (!ligne.hidden) n++;
      });
      Array.from(chapitres.children).forEach(function (bloc) {
        var trouves = 0;
        bloc.querySelectorAll('.modele').forEach(function (e) {
          e.hidden = !Labo.chercherAnimations([catalogue.find(function (x) { return x.id === e.dataset.id; })], mots).length;
          if (!e.hidden) trouves++;
        });
        bloc.hidden = !trouves;
        m += trouves;
      });
      miennes.hidden = !!mots && !n;
      modeles.hidden = !!mots && !m;
      vide.hidden = !!animations.length;
      etat.textContent = !mots || !(n + m) ? '' : [n ? nombre(n, 'animation', 'animations') : '', m ? nombre(m, 'modèle', 'modèles') : '']
        .filter(Boolean).join(' et ');
      clearTimeout(minuterie);
      if (!texte || (mots && n + m)) return resultat.replaceChildren();
      if (mots && mots.split(/\s+/).length < 3) return montrerRien(false);
      minuterie = setTimeout(function () { comparer(texte, enonce); }, options.pause || PAUSE);
    }
    function montrerRien(enonce) {
      var bloc = el('div', 'rien');
      bloc.append(el('p', '', enonce ? 'Aucun modèle ne ressemble à cet énoncé.' : 'Aucune animation ni aucun modèle ne contient ces mots.'),
        el('p', 'aide', enonce ? 'Cherche un seul mot, comme « ressort » ou « choc ». Sinon, crée l’animation sur ton PC, puis importe-la ici.' :
          'Essaie un mot plus court, ou colle l’énoncé entier. Ce qui manque se crée sur ton PC, puis s’importe ici.'));
      resultat.replaceChildren(bloc);
    }
    function comparer(texte, enonce) {
      var trouve = catalogue.length ? Labo.trouverModele(texte, catalogue) : null;
      if (!trouve) return montrerRien(enonce);
      var modele = trouve.modele, bloc = el('div', 'proposition');
      bloc.append(el('p', 'aide', trouve.niveau === 'forte' ? 'Un modèle ressemble beaucoup à ton exercice' : 'Le modèle le plus proche de ton exercice'),
        el('h2', '', modele.titre), el('p', 'aide', 'Compare son énoncé avec le tien : ils peuvent être différents.'),
        el('p', 'type', modele.enonce), bouton('principal', 'Ouvrir le modèle', function () {
          var reference = Labo.referenceModele(modele.id);
          memoire.ecrire('enonce-' + reference, champ.value.trim());
          ouvrir(outils.adresse(reference) + '&enonce=1');
        }));
      resultat.replaceChildren(bloc);
    }

    // --- Modèles ---
    function creerModele(modele) {
      var ligne = el('li', 'modele'), texte = el('div'), titre = el('h4'), reference = Labo.referenceModele(modele.id);
      ligne.dataset.id = modele.id;
      titre.append(outils.lien(modele.titre, outils.adresse(reference)));
      texte.append(titre, el('p', 'extrait', outils.premiereLigne(modele.enonce)));
      ligne.append(creerImage(reference, modele.chapitre), texte);
      return ligne;
    }
    async function chargerModeles() {
      try {
        catalogue = await Labo.lireCatalogue();
      } catch (erreur) {
        messageModeles.replaceChildren(outils.alerte(Labo.expliquerErreur(erreur)), bouton('', 'Réessayer', chargerModeles));
        return;
      }
      messageModeles.replaceChildren();
      var noms = Array.from(new Set(catalogue.map(function (m) { return m.chapitre; })));
      chapitres.replaceChildren.apply(chapitres, noms.map(function (nom) {
        var bloc = el('section'), ul = el('ul', 'liste');
        ul.append.apply(ul, catalogue.filter(function (m) { return m.chapitre === nom; }).map(creerModele));
        bloc.append(el('h3', '', nom), ul);
        return bloc;
      }));
      filtrer();
    }

    // --- Mes animations ---
    function dessinerCorbeille() {
      var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), trace = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      trace.setAttribute('d', 'M4 6.5H20M9 6.5V4H15V6.5M6 6.5L7 20H17L18 6.5M10 10V16.5M14 10V16.5');
      svg.append(trace);
      return svg;
    }
    function creerMienne(animation) {
      var ligne = el('li', 'mienne'), texte = el('div'), titre = el('h3'), corbeille = bouton('discret', '', demander);
      titre.append(outils.lien(animation.titre, outils.adresse(animation.id)));
      texte.append(titre, el('p', 'extrait', animation.correction ? 'Corrigée : ' + outils.premiereLigne(animation.correction) :
        [animation.chapitre, outils.texteDate(animation.creee)].filter(Boolean).join(' · ')));
      corbeille.append(dessinerCorbeille());
      corbeille.setAttribute('aria-label', 'Supprimer « ' + animation.titre + ' »');
      ligne.append(creerImage(animation.id, animation.chapitre), texte, corbeille);

      function demander() {
        var form = el('form'), oui = el('button', 'danger', 'Supprimer'), erreurs = el('div'), restes = Array.from(ligne.children);
        oui.type = 'submit';
        var non = bouton('', 'Annuler', function () {
          ligne.replaceChildren.apply(ligne, restes);
          corbeille.focus();
        });
        form.append(el('p', '', 'Supprimer « ' + animation.titre + ' » du téléphone ?'),
          el('p', 'aide', animation.source === 'telephone' ? 'Cette copie n’existe que sur ce téléphone : elle sera perdue.' :
            'Pour la retrouver, il faudra importer de nouveau le fichier du PC.'), erreurs, outils.ligneBoutons([non, oui]));
        form.addEventListener('submit', async function (e) {
          e.preventDefault();
          if (oui.disabled) return;
          oui.disabled = true;
          try {
            await depot.supprimer(animation.id);
          } catch (erreur) {
            erreurs.replaceChildren(outils.alerte(Labo.expliquerErreur(erreur)));
            oui.disabled = false;
            return;
          }
          memoire.effacer(VIGNETTE + animation.id);
          await chargerMiennes();
          titreMiennes.focus({ preventScroll: true });
        });
        ligne.replaceChildren(form);
        non.focus();
      }
      return ligne;
    }
    async function chargerMiennes() {
      try {
        animations = await depot.lister();
      } catch (erreur) {
        animations = [];
        liste.replaceChildren();
        vide.replaceChildren(outils.alerte(Labo.expliquerErreur(erreur)));
        filtrer();
        return;
      }
      if (fin.signal.aborted) return;
      vide.textContent = 'Sur le PC, clique sur «\u00a0Exporter pour le téléphone\u00a0». Envoie-toi le fichier par OneDrive ou par mail, puis importe-le ici.';
      liste.replaceChildren.apply(liste, animations.map(creerMienne));
      filtrer();
    }

    // --- Import ---
    fichier.addEventListener('change', function () {
      var choisi = fichier.files[0];
      if (choisi) importer(choisi);
      fichier.value = '';                        // le même fichier peut être choisi deux fois
    });
    async function importer(choisi) {
      var suivi = el('p', '', 'Lecture du fichier…');
      suivi.setAttribute('role', 'status');
      zoneImport.replaceChildren(suivi);
      function montrer(contenu) {
        var bilan = el('div', 'bilan');
        bilan.dataset.fini = '';
        bilan.append.apply(bilan, contenu.concat(bouton('discret', 'Fermer', function () {
          zoneImport.replaceChildren();
          titreMiennes.focus({ preventScroll: true });
        })));
        zoneImport.replaceChildren(bilan);
      }
      var rangees = 0, changees = [], pareilles = 0, contenu = [];
      function ligne(texte) {
        var p = el('p', '', texte);
        p.setAttribute('role', 'status');
        contenu.push(p);
      }
      function direRangees() {
        if (rangees) ligne(nombre(rangees, 'animation importée.', 'animations importées.'));
      }
      // Chaque paquet est rangé dès qu’il est contrôlé : quitter en route ne perd pas le début.
      async function ranger(paquet) {
        var neuves = [];
        for (var x of paquet) {
          var ici = await depot.lire(x.id).catch(function (erreur) {
            if (erreur.code !== 'introuvable') throw erreur;
            return null;
          });
          if (!ici) neuves.push(x);
          else if (JSON.stringify(ici) === JSON.stringify(x.fiche)) pareilles++;
          else changees.push(x);
        }
        if (!neuves.length) return;
        await depot.ecrire(neuves, 'import');
        rangees += neuves.length;
        depot.proteger();
      }
      try {
        var lu = await Labo.lireFichierExport(choisi, function (n, total) {
          suivi.textContent = 'Importation : ' + n + ' sur ' + total + '. Garde l’application ouverte.';
        }, ranger);
        await chargerMiennes();
        direRangees();
        if (pareilles) ligne(nombre(pareilles, 'était déjà là, sans changement.', 'étaient déjà là, sans changement.'));
        var mauvaises = lu.mauvaises.filter(function (m) { return !m.doublon; });
        lu.mauvaises.forEach(function (m) { if (m.doublon) ligne('« ' + m.nom + ' » : ' + m.raison + '.'); });
        if (mauvaises.length) {
          var refusees = el('ul');
          mauvaises.forEach(function (m) {
            var li = el('li');
            li.append(el('strong', '', m.nom), ' : fiche incorrecte. Détail : ' + m.raison);
            refusees.append(li);
          });
          contenu.push(outils.alerte(nombre(mauvaises.length, 'animation n’a pas pu être importée :', 'animations n’ont pas pu être importées :')), refusees);
        }
        if (changees.length) contenu.push(demanderRemplacement(changees));
        montrer(contenu);
      } catch (erreur) {
        await chargerMiennes();                  // ce qui est déjà rangé le reste
        contenu = [outils.alerte(Labo.expliquerErreur(erreur))];
        direRangees();
        montrer(contenu);
      }
    }
    // Une seule question pour toutes. Sans réponse, celles du téléphone restent.
    function demanderRemplacement(changees) {
      var question = el('div', 'question');
      var titres = changees.slice(0, 3).map(function (x) { return '« ' + x.fiche.titre + ' »'; }).join(', ') +
        (changees.length > 3 ? ' et ' + nombre(changees.length - 3, 'autre', 'autres') : '');
      question.append(el('p', '', changees.length > 1 ? 'Ces animations sont déjà sur le téléphone, dans une autre version : ' + titres + '.' :
        'Cette animation est déjà sur le téléphone, dans une autre version : ' + titres + '.'), outils.ligneBoutons([
        bouton('principal', 'Remplacer', async function () {
          try {
            await depot.ecrire(changees, 'import');
            changees.forEach(function (x) { memoire.effacer(VIGNETTE + x.id); });
            await chargerMiennes();
            var fait = el('p', '', nombre(changees.length, 'animation remplacée.', 'animations remplacées.'));
            fait.setAttribute('role', 'status');
            question.replaceWith(fait);
          } catch (erreur) {
            question.append(outils.alerte(Labo.expliquerErreur(erreur)));
          }
        }),
        bouton('', changees.length > 1 ? 'Garder celles du téléphone' : 'Garder celle du téléphone', function () { question.remove(); })
      ]));
      return question;
    }

    // --- Départ ---
    if (Date.now() - Number(memoire.lire('brouillon-date')) < REPRISE_MS) champ.value = String(memoire.lire('brouillon') || '');
    ajusterChamp();
    window.addEventListener('resize', ajusterChamp, { signal: fin.signal });       // téléphone tourné
    vide.hidden = true;                          // jusqu'à savoir s'il y en a
    var pret = Promise.all([chargerMiennes(), chargerModeles()]);
    // Retour par un glissement du doigt : la page a pu rester en mémoire.
    window.addEventListener('pageshow', function (e) {
      if (!e.persisted) return;
      chargerMiennes();
      chargerModeles();                          // images prises depuis
    }, { signal: fin.signal });
    return { pret: pret, entete: entete, quitter: function () { fin.abort(); page.remove(); } };
  };
})(window.Labo = window.Labo || {});
