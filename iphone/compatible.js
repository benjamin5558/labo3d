// Avant tout le reste : sur un iOS d'avant 16.4, un message au lieu d'une page cassée.
// Volontairement en JavaScript ancien, pour qu'un vieux Safari puisse le lire.
(function (w, d) {
  'use strict';
  // Les « regard en arrière » des expressions régulières sont arrivés avec iOS 16.4.
  function verifier(zone, Expression) {
    try {
      new Expression('(?<=a)b');
      return true;
    } catch (erreur) {
      zone.removeAttribute('id');                // les autres scripts ne s'y installent pas
      zone.className = 'trop-ancien';
      zone.textContent = 'Ton iPhone a une version d’iOS trop ancienne pour Labo 3D. Il faut iOS 16.4 ou plus récent : ' +
        'fais la mise à jour dans Réglages, Général, Mise à jour logicielle, puis rouvre Labo 3D.';
      return false;
    }
  }
  w.LaboVerifierTelephone = verifier;
  var zone = d.getElementById('accueil-telephone');
  if (zone) verifier(zone, w.RegExp);
})(window, document);
