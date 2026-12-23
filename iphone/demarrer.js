// Démarre les deux pages du téléphone : l'accueil et une animation.
(function (Labo) {
  'use strict';

  var depot = Labo.creerDepot('labo3d');
  Labo.appeler = depot.appeler;
  Object.assign(Labo.EXPLICATIONS, {
    relais: 'Ce fichier de Labo 3D manque sur le téléphone. Connecte-toi à internet, puis rouvre l’application.',
    refus: 'Cette action se fait sur le PC.'
  });

  var accueil = document.getElementById('accueil-telephone');
  if (accueil) {
    var installee = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
    var ouvert = Labo.afficherAccueilTelephone(accueil, { depot: depot, installee: installee });
    var zone = document.createElement('div');
    zone.className = 'hors-ligne';
    ouvert.entete.append(zone);
    Labo.suivreHorsLigne(zone);
  }

  var animation = document.getElementById('animation-telephone');
  if (animation) {
    var adresse = new URLSearchParams(location.search);
    Labo.ouvrirAnimation(animation, { id: adresse.get('id'), modele: adresse.get('modele'), enonce: adresse.has('enonce') }, { telephone: true });
    // Le clavier de l'iPhone décale la page entière ; elle ne revient pas toujours seule.
    document.addEventListener('focusout', function () { setTimeout(function () { window.scrollTo(0, 0); }, 50); });
    // Pincement à côté de la scène : sinon Safari agrandit la page entière et cache les boutons.
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  }
})(window.Labo = window.Labo || {});
