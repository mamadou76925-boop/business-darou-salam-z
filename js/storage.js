/* ==========================================================
   storage.js — Données gardées dans LE NAVIGATEUR (localStorage)
   Ici : le panier, les favoris et l'historique des commandes de cet appareil.
   Le catalogue (produits) n'est plus ici : il est dans Supabase (voir catalogue.js).
   La connexion de la gérante passe aussi par Supabase (voir auth.js).
   ========================================================== */

// Clés localStorage
export const KEYS = {
  orders: "tysha_orders",
  cart: "tysha_cart",
  favs: "tysha_favoris",
};

// Repli en mémoire si localStorage est indisponible (navigation privée, blocage…)
const memoire = {};
let localStorageOk = true;
try {
  const test = "__tysha_test__";
  window.localStorage.setItem(test, "1");
  window.localStorage.removeItem(test);
} catch (e) {
  localStorageOk = false;
  console.warn("localStorage indisponible, utilisation de la mémoire.", e);
}
export const stockagePersistant = () => localStorageOk;

/** Lit une clé et la parse en JSON (valeur par défaut en cas d'erreur). */
function lire(cle, defaut) {
  try {
    const brut = localStorageOk ? window.localStorage.getItem(cle) : memoire[cle];
    return brut ? JSON.parse(brut) : defaut;
  } catch (e) {
    console.error("Lecture impossible :", cle, e);
    return defaut;
  }
}

/** Écrit une valeur en JSON. Retourne true si réussi. */
function ecrire(cle, valeur) {
  try {
    const brut = JSON.stringify(valeur);
    if (localStorageOk) window.localStorage.setItem(cle, brut);
    else memoire[cle] = brut;
    return true;
  } catch (e) {
    console.error("Écriture impossible :", cle, e);
    return false;
  }
}

function supprimer(cle) {
  try {
    if (localStorageOk) window.localStorage.removeItem(cle);
    else delete memoire[cle];
  } catch (e) {
    console.error(e);
  }
}

// ---------- Commandes ----------
export const getOrders = () => lire(KEYS.orders, []);
export function addOrder(commande) {
  const commandes = getOrders();
  const nouvelle = {
    id: "CMD-" + Date.now().toString(36).toUpperCase(),
    date: new Date().toISOString(),
    statut: "Nouvelle",
    ...commande,
  };
  commandes.unshift(nouvelle);
  ecrire(KEYS.orders, commandes);
  return nouvelle;
}
export const saveOrders = (liste) => ecrire(KEYS.orders, liste);

// ---------- Panier : [{ id, qte }] ----------
export const getCart = () => lire(KEYS.cart, []);
export const saveCart = (panier) => ecrire(KEYS.cart, panier);

// ---------- Favoris : [id, id, …] ----------
export const getFavs = () => lire(KEYS.favs, []);
export const saveFavs = (ids) => ecrire(KEYS.favs, ids);

// ---------- Nettoyage des anciennes données (ancienne version du site) ----------
// L'ancien mot de passe local et l'ancienne session admin ne servent plus.
// NB : on ne touche PAS à « tysha_products » (ancien catalogue du navigateur), au cas où il
// contiendrait des produits pas encore migrés vers Supabase. Il est ignoré par le site.
export function nettoyerAnciennesDonnees() {
  ["tysha_admin_session", "tysha_mdp_hash", "tysha_catalogue_hash"].forEach(supprimer);
}
