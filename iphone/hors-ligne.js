// Dit où en est le téléchargement pour l'usage hors ligne, et propose une nouvelle version sans jamais l'imposer.
(function (Labo) {
  'use strict';

  var ENTRE_CONTROLES = 3600000;       // ms entre deux recherches d'une nouvelle version, au retour devant l'application
  var outils = Labo.outilsPage, el = outils.el;

  // Remplit « zone ». Options, pour les tests : service (navigator.serviceWorker), recharger().
  Labo.suivreHorsLigne = function (zone, options) {
    options = options || {};
    var service = 'service' in options ? options.service : navigator.serviceWorker;
    var recharger = options.recharger || function () { location.reload(); };
    var fin = new AbortController(), etat = el('div', 'etat'), nouvelle = el('div', 'nouvelle');
    var enregistrement = null, demandee = false, dernierControle = 0, vus = new Set();
    var echoue = false;                          // après l’échec, un progrès en retard ne l’efface pas
    function ecouter(cible, type, f) { cible.addEventListener(type, f, { signal: fin.signal }); }

    zone.append(etat, nouvelle);
    var texte = null;                            // zone annoncée : ne change que si le message change vraiment
    function dire(message, classe) {
      if (!texte || !etat.contains(texte)) {
        texte = el('p');
        texte.setAttribute('role', 'status');
        etat.replaceChildren(texte);
      }
      texte.className = classe || '';
      if (texte.textContent !== message) texte.textContent = message;
    }
    function echouer() {
      echoue = true;
      etat.replaceChildren(outils.alerte('Pas encore prêt hors ligne : le téléchargement n’a pas pu finir. Vérifie la connexion internet.'),
        outils.bouton('', 'Réessayer', demarrer));
    }
    if (!service) {
      dire('Ce navigateur ne garde pas l’application : il faut internet pour l’ouvrir.');
      return { arreter: function () { fin.abort(); } };
    }

    function telecharge(fait, total) {
      dire('Téléchargement pour l’usage hors ligne' + (total ? ' : ' + fait + ' sur ' + total : '…'));
    }
    // Demande au service si tous ses fichiers sont encore là.
    function verifier() {
      var canal = new MessageChannel();
      canal.port1.onmessage = function (e) {
        if (fin.signal.aborted) return;
        if (e.data.complet) dire('Prêt hors ligne', 'pret');
        else echouer();
      };
      enregistrement.active.postMessage({ type: 'etat' }, [canal.port2]);
    }
    function proposer() {
      if (nouvelle.firstChild) return;
      nouvelle.appendChild(outils.bouton('', 'Nouvelle version : recharger', function () {
        demandee = true;
        if (enregistrement.waiting) enregistrement.waiting.postMessage({ type: 'activer' });
        else recharger();
      }));
    }
    function suivre(travailleur) {
      if (!travailleur || vus.has(travailleur)) return;
      vus.add(travailleur);
      var premiere = !enregistrement.active;
      if (premiere) {
        echoue = false;                          // nouvel essai lancé par le navigateur
        telecharge();
      }
      ecouter(travailleur, 'statechange', function () {
        if (travailleur.state === 'installed' && !premiere) proposer();
        if (travailleur.state === 'activated' && premiere) verifier();
        // Une mise à jour ratée ne dérange pas : la version en service reste complète.
        if (travailleur.state === 'redundant' && premiere) echouer();
      });
    }
    function chercherVersion() {
      dernierControle = Date.now();
      enregistrement.update().catch(function () { /* sans réseau : plus tard */ });
    }

    async function demarrer() {
      echoue = false;
      if (!service.controller) telecharge();       // sinon la réponse vient tout de suite
      try {
        enregistrement = await service.register('sw.js', { updateViaCache: 'none' });
      } catch (erreur) {
        if (!fin.signal.aborted) echouer();
        return;
      }
      if (fin.signal.aborted) return;
      ecouter(enregistrement, 'updatefound', function () { suivre(enregistrement.installing); });
      if (enregistrement.active) {
        verifier();
        if (enregistrement.waiting) proposer();
        chercherVersion();
      }
      suivre(enregistrement.installing || (enregistrement.active ? null : enregistrement.waiting));
    }
    ecouter(service, 'message', function (e) {
      if (!echoue && e.data && e.data.type === 'progres' && enregistrement && !enregistrement.active) telecharge(e.data.fait, e.data.total);
    });
    ecouter(service, 'controllerchange', function () { if (demandee) recharger(); });
    ecouter(document, 'visibilitychange', function () {
      if (!document.hidden && enregistrement && enregistrement.active && Date.now() - dernierControle > ENTRE_CONTROLES) chercherVersion();
    });
    demarrer();
    return { arreter: function () { fin.abort(); } };
  };
})(window.Labo = window.Labo || {});
