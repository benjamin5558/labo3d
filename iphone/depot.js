// Les animations gardées sur le téléphone (IndexedDB). depot.appeler répond comme le relais du PC, pour que
// la page d'une animation soit la même.
(function (Labo) {
  'use strict';

  Object.assign(Labo.EXPLICATIONS, {
    stockage: 'Le téléphone refuse l’accès aux animations gardées. Ferme l’application et rouvre-la. En navigation privée, ' +
      'rien ne peut être gardé.',
    plein: 'Il n’y a plus assez de place sur le téléphone. Libère de l’espace ou supprime des animations, puis réessaie.'
  });

  function traduire(erreur) {
    if (erreur instanceof Labo.ErreurRelais) return erreur;
    return new Labo.ErreurRelais(erreur && erreur.name === 'QuotaExceededError' ? 'plein' : 'stockage', Labo.messageErreur(erreur));
  }

  Labo.creerDepot = function (nom) {
    function ouvrir() {
      return new Promise(function (suite, echec) {
        var demande = indexedDB.open(nom, 1);
        demande.onupgradeneeded = function () { demande.result.createObjectStore('animations', { keyPath: 'id' }); };
        demande.onsuccess = function () { suite(demande.result); };
        demande.onerror = function () { echec(demande.error); };
      });
    }
    // Une base par opération : iOS coupe les connexions restées ouvertes en arrière-plan. Un nouvel essai si
    // elle est coupée à cet instant. agir(rayon) lance les demandes et renvoie celle dont le résultat compte.
    async function operer(mode, agir, dernier) {
      var base = null;
      try {
        base = await ouvrir();
        return await new Promise(function (suite, echec) {
          var transaction = base.transaction('animations', mode), demande;
          transaction.oncomplete = function () { suite(demande ? demande.result : undefined); };
          transaction.onabort = transaction.onerror = function () { echec(transaction.error); };
          try {
            demande = agir(transaction.objectStore('animations'));
          } catch (erreur) {
            echec(erreur);
            transaction.abort();                 // tout ou rien
          }
        });
      } catch (erreur) {
        if (!dernier && erreur && ['InvalidStateError', 'UnknownError', 'AbortError'].includes(erreur.name)) return operer(mode, agir, true);
        throw traduire(erreur);
      } finally {
        if (base) base.close();
      }
    }

    var depot = {
      // [{id, titre, chapitre, enonce, creee, correction, modele, source}], les plus récentes d'abord.
      lister: async function () {
        var tout = await operer('readonly', function (rayon) { return rayon.getAll(); });
        return tout.map(function (x) {
          var f = x.fiche;
          return { id: x.id, titre: f.titre, chapitre: f.chapitre, enonce: f.enonce, creee: f.creee || x.rangee,
            correction: f.correction || '', modele: f.modele || '', source: x.source };
        }).sort(function (a, b) { return String(b.creee).localeCompare(String(a.creee)); });
      },
      lire: async function (id) {
        var x = await operer('readonly', function (rayon) { return rayon.get(id); });
        if (!x) throw new Labo.ErreurRelais('introuvable');
        return x.fiche;
      },
      // liste : [{id, fiche}]. source : 'import', ou 'telephone' pour une copie faite ici. Tout est rangé, ou rien.
      ecrire: function (liste, source) {
        var rangee = new Date().toISOString();
        return operer('readwrite', function (rayon) {
          liste.forEach(function (x) { rayon.put({ id: x.id, fiche: x.fiche, source: source, rangee: rangee }); });
        });
      },
      supprimer: function (id) { return operer('readwrite', function (rayon) { rayon.delete(id); }); },
      appeler: async function (methode, chemin, corps) {
        var id = (/^animations\/([a-z0-9-]{1,80})$/.exec(chemin) || [])[1];
        if (methode === 'GET' && id) return depot.lire(id);
        if (methode === 'PUT' && id) {
          await depot.ecrire([{ id: id, fiche: corps }], 'telephone');
          depot.proteger();
          return { id: id };
        }
        throw new Labo.ErreurRelais('refus');
      },
      // Demande au téléphone de ne pas effacer ces animations s'il manque de place. Sans réponse, rien ne change.
      proteger: function () {
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
      }
    };
    return depot;
  };
})(window.Labo = window.Labo || {});
