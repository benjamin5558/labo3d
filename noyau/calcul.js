// Calcul du mouvement : Runge-Kutta d'ordre 4 à pas fixe.
(function (Labo) {
  'use strict';

  Labo.PAS = 0.001;          // s
  var DT_MAX = 0.05;         // s : évite un bond après une fenêtre cachée ou une veille
  var MARGE = 1e-9;          // s : absorbe les arrondis sur le temps accumulé
  var EVENEMENTS_MAX = 200;    // par seconde d’écran
  var INSTANTS_PAR_PAS = 40;   // chaque instant coûte une dichotomie : un pas reste borné
  // Accumulation de chocs : un même événement revient à des écarts qui diminuent d’un rapport
  // presque constant, et le temps qu’il resterait avant l’infinité de chocs tient dans un pas.
  var ECARTS = 4;              // écarts successifs examinés
  var RAPPORT_MAX = 0.95;      // « nettement » plus court que le précédent
  var REGULARITE = 1.1;        // plus grand rapport / plus petit
  var SEPARATION = 1e-7;       // s : délai après un choc pour voir l’objet repartir

  function accumulation(ecarts) {
    if (ecarts.length < ECARTS) return false;
    var rapports = ecarts.slice(1).map(function (e, i) { return e / ecarts[i]; });
    var max = Math.max.apply(null, rapports), min = Math.min.apply(null, rapports);
    if (!(max < RAPPORT_MAX && max <= min * REGULARITE)) return false;
    var q = rapports[rapports.length - 1];
    return ecarts[ecarts.length - 1] * q / (1 - q) < Labo.PAS;
  }

  // Un pas h de l'équation y' = f(t, y).
  Labo.rk4 = function (f, t, y, h) {
    function decale(k, c) {
      return y.map(function (v, i) { return v + c * k[i]; });
    }
    var k1 = f(t, y);
    var k2 = f(t + h / 2, decale(k1, h / 2));
    var k3 = f(t + h / 2, decale(k2, h / 2));
    var k4 = f(t + h, decale(k3, h));
    return y.map(function (v, i) {
      return v + h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
    });
  };

  // p et o sont lus à chaque pas : un réglage modifié agit aussitôt.
  Labo.Moteur = function (fiche, p, o) {
    this.fiche = fiche;
    this.p = p;
    this.o = o;
    this.redemarrer();
  };

  Labo.messageErreur = function (erreur) {
    return String(erreur && erreur.message || erreur);
  };

  // Règle d'arrêt unique, appliquée à chaque état avant de l'accepter.
  // Renvoie null, ou {message, defaut} ; « defaut » signale une fiche fautive.
  Labo.Moteur.prototype._motifArret = function (y, t) {
    if (!y.every(Number.isFinite)) {
      return { message: 'Calcul arrêté : une valeur n’est plus finie.', defaut: false };
    }
    var limite = this.fiche.limite(y, this.p, this.o, t);
    if (typeof limite === 'string' && limite !== '') return { message: limite, defaut: false };
    if (limite) return erreurFiche('la limite doit renvoyer un texte ou null');
    var mesures = this.fiche.mesures;
    for (var i = 0; i < mesures.length; i++) {
      if (!Number.isFinite(mesures[i].calcule(y, this.p, this.o, t))) {
        return {
          message: 'Calcul arrêté : la mesure « ' + mesures[i].nom + ' » n’est plus finie.',
          defaut: true
        };
      }
    }
    return null;
  };

  function erreurFiche(erreur) {
    return {
      message: 'Calcul arrêté : erreur dans la fiche : ' + Labo.messageErreur(erreur),
      defaut: true
    };
  }

  Labo.Moteur.prototype._arreter = function (motif) {
    this.arret = motif.message;
    this.defaut = motif.defaut;
  };

  Labo.Moteur.prototype.redemarrer = function () {
    this._nbPas = 0;
    this._reste = 0;
    this.t = 0;
    this.arret = null;
    this.defaut = false;
    this._instants = [];       // temps d’écran des derniers événements
    this._chocs = [];          // par événement : dernier déclenchement et écarts précédents
    this._memoire = null;      // copie des deux précédents, refaite après chaque événement
    this._vrai = [];           // valeur de chaque condition dans l’état courant
    var motif;
    try {
      this.y = [];
      this.y = this.fiche.etatInitial(this.p, this.o);
      this._vrai = this._conditions(this.y, 0);
      motif = this._motifArret(this.y, 0);
    } catch (erreur) {
      motif = erreurFiche(erreur);
    }
    if (motif !== null) this._arreter(motif);
  };

  // Événements facultatifs de la fiche : [{condition(y, p, o, t), effet(y, p, o, t) -> y}].
  Labo.Moteur.prototype._conditions = function (y, t) {
    var moteur = this;
    return (this.fiche.evenements || []).map(function (ev) {
      return !!ev.condition(y, moteur.p, moteur.o, t);
    });
  };

  // Un pas depuis l’état courant. Un événement dont la condition devient vraie dans le
  // pas est situé par dichotomie, son effet appliqué, puis le reste du pas est calculé.
  // Renvoie {y, vrai, motif}.
  Labo.Moteur.prototype._pas = function (f) {
    var moteur = this;
    var y = this.y, vrai = this._vrai, t = this.t, reste = Labo.PAS;
    function leve(valeurs) {
      return valeurs.some(function (v, i) { return v && !vrai[i]; });
    }
    for (var instants = 1; ; instants++) {
      var suite = Labo.rk4(f, t, y, reste);
      var apres = this._conditions(suite, t + reste);
      if (!leve(apres)) return { y: suite, vrai: apres, motif: null };

      var avant = 0, h = reste;
      while (h - avant > MARGE) {
        var milieu = (avant + h) / 2;
        if (leve(this._conditions(Labo.rk4(f, t, y, milieu), t + milieu))) h = milieu;
        else avant = milieu;
      }
      y = Labo.rk4(f, t, y, h);
      t += h;
      reste -= h;
      var etat = this._conditions(y, t);
      var declenches = etat.map(function (v, i) { return v && !vrai[i]; });
      var accumules = false;
      this._memoire = null;
      // Tous les effets partent du même état ; si deux modifient le même état, le premier
      // événement déclaré l’emporte.
      var avantChoc = y, ecrits = [];
      y = avantChoc.slice();
      declenches.forEach(function (declenche, i) {
        if (!declenche) return;
        var propose = moteur.fiche.evenements[i].effet(avantChoc.slice(), moteur.p, moteur.o, t);
        propose.forEach(function (valeur, j) {
          if (ecrits[j] || Object.is(valeur, avantChoc[j])) return;
          y[j] = valeur;
          ecrits[j] = true;
        });
        var choc = moteur._chocs[i];
        if (choc) {
          choc.ecarts = choc.ecarts.concat(t - choc.t).slice(-ECARTS);
          choc.t = t;
          if (accumulation(choc.ecarts)) accumules = true;
        } else {
          moteur._chocs[i] = { t: t, ecarts: [] };
        }
        moteur._instants.push(t);
        if (moteur.surEvenement) moteur.surEvenement(i, t);
      });
      // Un événement rendu faux par un effet peut se redéclencher dans le même pas ; celui
      // que l’effet d’un autre rend vrai reste « faux » ici : il suivra.
      var nouveau = this._conditions(y, t);
      vrai = etat.map(function (v, i) { return declenches[i] ? nouveau[i] : v && nouveau[i]; });

      // Un objet qui repart le fait en un temps trop court pour être vu à la fin du pas :
      // on le regarde un instant après le choc, pour qu’il ne traverse pas.
      if (declenches.some(function (d, i) { return d && nouveau[i]; })) {
        var plusLoin = Labo.rk4(f, t, y, SEPARATION);
        var encore = this._conditions(plusLoin, t + SEPARATION);
        var parti = false;
        declenches.forEach(function (d, i) {
          if (!d || !nouveau[i]) return;
          var choc = moteur._chocs[i];
          if (!encore[i]) { vrai[i] = false; parti = true; }
          else if (choc.ecarts[choc.ecarts.length - 1] < Labo.PAS) accumules = true;
        });
        if (parti) {
          y = plusLoin;
          t += SEPARATION;
          reste -= SEPARATION;
        }
      }

      while (this._instants[0] <= t - 1) this._instants.shift();
      var trop = this._instants.length > EVENEMENTS_MAX;
      var rafale = instants > INSTANTS_PAR_PAS;
      if (trop || rafale || accumules) {
        return { motif: {
          message: 'Calcul arrêté : chocs répétés sans fin (' + (trop ?
            'plus de ' + EVENEMENTS_MAX + ' événements en une seconde' :
            rafale ? 'plus de ' + INSTANTS_PAR_PAS + ' chocs en un seul pas de calcul' :
            'le même événement se répète de plus en plus vite') + ').',
          defaut: false
        } };
      }
      if (reste <= MARGE) return { y: y, vrai: vrai, motif: null };
    }
  };

  Labo.Moteur.prototype.avancer = function (dt) {
    if (this.arret !== null || !(dt > 0)) return;
    var moteur = this;
    function f(t, y) { return moteur.fiche.derivee(t, y, moteur.p, moteur.o); }

    this._reste += Math.min(dt, DT_MAX);
    while (this._reste >= Labo.PAS - MARGE) {
      var pas, motif;
      try {
        pas = this._pas(f);
        motif = pas.motif || this._motifArret(pas.y, (this._nbPas + 1) * Labo.PAS);
      } catch (erreur) {
        motif = erreurFiche(erreur);
      }
      if (motif !== null) {
        this._arreter(motif);  // on garde le dernier état valide
        return;
      }
      this.y = pas.y;
      this._vrai = pas.vrai;
      this._nbPas += 1;
      this.t = this._nbPas * Labo.PAS;
      this._reste -= Labo.PAS;
    }
  };

  // Nombre d'étapes de calcul depuis le départ : t = etape() * Labo.PAS.
  Labo.Moteur.prototype.etape = function () { return this._nbPas; };

  function copierChocs(chocs) {
    return chocs.map(function (c) { return { t: c.t, ecarts: c.ecarts }; });
  }

  // État complet, à ne pas modifier. restaurer() le reprend : la suite est la même au bit près.
  Labo.Moteur.prototype.instantane = function () {
    if (!this._memoire) this._memoire = { instants: this._instants.slice(), chocs: copierChocs(this._chocs) };
    return { n: this._nbPas, y: this.y, vrai: this._vrai, memoire: this._memoire };
  };
  Labo.Moteur.prototype.restaurer = function (etat) {
    this._nbPas = etat.n;
    this._reste = 0;
    this.t = etat.n * Labo.PAS;
    this.arret = null;
    this.defaut = false;
    this.y = etat.y.slice();
    this._vrai = etat.vrai;
    this._instants = etat.memoire.instants.slice();
    this._chocs = copierChocs(etat.memoire.chocs);
    this._memoire = etat.memoire;
  };

  // Mesures calculées depuis l'état réel ; NaN pour une mesure qui échoue.
  Labo.Moteur.prototype.mesures = function () {
    var moteur = this, valeurs = {};
    this.fiche.mesures.forEach(function (mesure) {
      try {
        valeurs[mesure.id] = mesure.calcule(moteur.y, moteur.p, moteur.o, moteur.t);
      } catch (erreur) {
        valeurs[mesure.id] = NaN;
      }
    });
    return valeurs;
  };
})(window.Labo = window.Labo || {});
