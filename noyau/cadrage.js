// Placement de la caméra pour qu'une boîte tienne en entier dans la vue.
(function (Labo) {
  'use strict';

  var MARGE = 1.1;

  function produit(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }
  function scalaire(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function unitaire(a) {
    var n = Math.hypot(a[0], a[1], a[2]);
    return a.map(function (c) { return c / n; });
  }

  // etendue : {min, max} ; direction : sens du regard, de la caméra vers la scène ;
  // fov : angle vertical en degrés ; format : largeur / hauteur.
  Labo.cadrer = function (etendue, direction, fov, format) {
    var f = unitaire(direction);
    var droite = produit(f, [0, 1, 0]);
    // Regard vertical : l'axe x reste à droite, comme le fait Three.js.
    droite = Math.hypot(droite[0], droite[1], droite[2]) < 1e-6 ? [1, 0, 0] : unitaire(droite);
    var haut = produit(droite, f);
    var centre = [0, 1, 2].map(function (a) { return (etendue.min[a] + etendue.max[a]) / 2; });
    var tangente = Math.tan(fov * Math.PI / 360);

    var distance = 0;
    for (var i = 0; i < 8; i++) {
      var coin = [0, 1, 2].map(function (a) {
        return (i & (1 << a) ? etendue.max[a] : etendue.min[a]) - centre[a];
      });
      var besoin = Math.max(Math.abs(scalaire(coin, droite)) / (tangente * format),
        Math.abs(scalaire(coin, haut)) / tangente);
      distance = Math.max(distance, besoin - scalaire(coin, f));
    }
    distance = distance * MARGE || 1;          // boîte réduite à un point

    return {
      position: centre.map(function (c, a) { return c - f[a] * distance; }),
      cible: centre
    };
  };
})(window.Labo = window.Labo || {});
