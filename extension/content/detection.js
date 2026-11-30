/**
 * Repère les montants dans un texte : « 12,99 € », « EUR 5 », « $1,299.00 »,
 * « ₹1,23,456 », « ￥1,234 ».
 *
 * Un montant exige une devise. Un nombre seul (« 4,5 sur 5 étoiles », « Plus
 * que 3 ex. ») n'est jamais pris : masquer à tort une note ou un stock gênerait
 * plus qu'un prix oublié ne trahirait.
 *
 * Partagé par le content script (globalThis.SansPrixDetection) et par les tests
 * Node, qui l'exécutent dans un contexte vm.
 */
(() => {
  "use strict";

  // Codes écrits en toutes lettres : « EUR 12,99 » dans les filtres d'amazon.fr,
  // « AED 49.00 » sur amazon.ae.
  const CODES = "EUR|USD|GBP|CHF|CAD|AUD|NZD|JPY|INR|BRL|MXN|SEK|PLN|TRY|AED|SAR|EGP|SGD|ZAR";
  const LETTRE = "\\p{L}";

  // Groupes séparés par un point, une virgule ou une apostrophe : de longueur
  // libre, l'Inde groupe par deux (« 1,23,456 »). Séparés par une espace : trois
  // chiffres exactement, sinon « Lot de 3 12,99 € » avalerait la quantité.
  const NOMBRE = "\\d+(?:[.,'’]\\d+|\\s\\d{3}(?!\\d))*";

  const DEVISE_AVANT =
    `(?:(?<!${LETTRE})(?:US|CA|AU|NZ|HK|MX|[ACRS])\\$` + `|[€$£¥￥₹₩₺₽₱]` + `|(?<!${LETTRE})(?:${CODES})(?!${LETTRE}))`;

  const DEVISE_APRES = `(?:[€$£¥￥₹₺₽円]|(?:zł|kr|TL|${CODES})(?!${LETTRE}))`;

  const MONTANT = new RegExp(`${DEVISE_AVANT}\\s?${NOMBRE}|${NOMBRE}\\s?${DEVISE_APRES}`, "gu");

  const CHIFFRE = /\d/;

  /** Vrai si le texte peut contenir un montant : filtre rapide avant la regex. */
  function contientChiffre(texte) {
    return CHIFFRE.test(texte);
  }

  /** Positions [debut, fin[ de chaque montant du texte, dans l'ordre. */
  function trouverMontants(texte) {
    const montants = [];
    for (const m of texte.matchAll(MONTANT)) {
      montants.push({ debut: m.index, fin: m.index + m[0].length });
    }
    return montants;
  }

  // Mode « rien à inférer » : remises % et plages min–max sans symbole devise.
  // « -25 % », « Économisez 30% », « Prix : 4 – 1549 », « 20 à 50 » (hors EUR déjà pris).
  const REMISE = /(?:^|[^\d])(-?\d{1,3}\s?%(?:\s*(?:off|de\s*réduction|rabais))?)/giu;
  const PLAGE =
    /(?:prix|price|de|from|entre|between)?\s*(\d[\d\s.,'’]*)\s*(?:[–—−-]|\ba\b|\bto\b|\bà\b)\s*(\d[\d\s.,'’]*)/giu;

  function chevauche(plages, debut, fin) {
    return plages.some((p) => debut < p.fin && fin > p.debut);
  }

  /**
   * Indices de prix sans devise (remises, fourchettes). À combiner aux montants
   * quand le réglage `strict` est actif.
   */
  function trouverIndices(texte) {
    const indices = [];
    for (const m of texte.matchAll(REMISE)) {
      const brut = m[1];
      const debut = m.index + m[0].indexOf(brut);
      indices.push({ debut, fin: debut + brut.length });
    }
    for (const m of texte.matchAll(PLAGE)) {
      const debut = m.index;
      const fin = debut + m[0].length;
      // Ne pas re-masquer une plage déjà couverte par deux montants « 12 € – 20 € ».
      if (!chevauche(trouverMontants(texte), debut, fin)) indices.push({ debut, fin });
    }
    indices.sort((a, b) => a.debut - b.debut);
    return indices;
  }

  /** Montants, plus indices si `strict`. */
  function trouverAMasquer(texte, { strict = false } = {}) {
    const montants = trouverMontants(texte);
    if (!strict) return montants;
    const fusion = [...montants, ...trouverIndices(texte)];
    fusion.sort((a, b) => a.debut - b.debut);
    const horsChevauche = [];
    for (const p of fusion) {
      if (!chevauche(horsChevauche, p.debut, p.fin)) horsChevauche.push(p);
    }
    return horsChevauche;
  }

  /** Le texte, chaque montant remplacé (le titre de l'onglet, par exemple). */
  function masquerMontants(texte, remplacement = "•••", { strict = false } = {}) {
    const plages = trouverAMasquer(texte, { strict });
    if (plages.length === 0) return texte;
    let out = "";
    let curseur = 0;
    for (const { debut, fin } of plages) {
      out += texte.slice(curseur, debut) + remplacement;
      curseur = fin;
    }
    return out + texte.slice(curseur);
  }

  // Un morceau de prix éclaté : quelques chiffres, séparateurs ou symboles de
  // devise, rien d'autre (« 34 », « €99 », « , », « € »). Les codes en lettres
  // n'en font pas partie : « EUR » seul est un mot.
  const FRAGMENT = /^[\d\s.,'’€$£¥￥₹₩₺₽₱-]{1,8}$/;
  const SIGNE = /[\d€$£¥￥₹₩₺₽₱]/;

  /** Vrai si le texte ressemble à un morceau de prix plutôt qu'à une phrase. */
  function estFragment(texte) {
    const t = texte.trim();
    return FRAGMENT.test(t) && SIGNE.test(t);
  }

  globalThis.SansPrixDetection = Object.freeze({
    contientChiffre,
    trouverMontants,
    trouverIndices,
    trouverAMasquer,
    masquerMontants,
    estFragment,
  });
})();
