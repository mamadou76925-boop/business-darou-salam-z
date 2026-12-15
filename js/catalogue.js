/* ==========================================================
   catalogue.js — Le catalogue des produits, stocké dans Supabase
   (table « products » + photos dans le bucket « product-images »)

   Principe : le catalogue est lu une fois depuis Supabase puis gardé en mémoire
   (variable « produits »). getProducts() le renvoie instantanément, comme avant.
   Chaque modification (ajout, stock, prix, suppression…) est envoyée à Supabase,
   puis la copie en mémoire est mise à jour.

   Dans le reste du site, un produit garde la MÊME forme qu'avant :
     { id, nom, categorie, prix, prixAncien, stock, description, image, images, options, actif }
   Les fonctions depuisDb() / versDb() font la traduction avec les colonnes SQL
   (prix_ancien, image_url…).
   ========================================================== */
import { supabase } from "./supabase-client.js";
import { BUCKET_IMAGES } from "./config.js";

const COLONNES = "id, nom, categorie, prix, prix_ancien, stock, description, image_url, images, options, actif";
const DELAI_MAX_MS = 12000;      // au-delà, on considère que le chargement a échoué
const FRAICHEUR_MS = 20000;      // on relit Supabase si la copie en mémoire a plus de 20 secondes

let produits = [];               // copie en mémoire du catalogue
let dernierChargement = 0;       // heure du dernier chargement réussi (0 = jamais)

/* ---------- Traduction base de données <-> site ---------- */

function depuisDb(l) {
  return {
    id: Number(l.id),
    nom: l.nom,
    categorie: l.categorie,
    prix: l.prix,
    prixAncien: l.prix_ancien ?? undefined,
    stock: l.stock,
    description: l.description || "",
    image: l.image_url || "",
    images: l.images || [],
    options: l.options || [],
    actif: l.actif,
  };
}

const CORRESPONDANCE = {
  nom: "nom", categorie: "categorie", prix: "prix", prixAncien: "prix_ancien", stock: "stock",
  description: "description", image: "image_url", images: "images", options: "options", actif: "actif",
};

/** Ne garde que les champs fournis, avec les noms de colonnes SQL. */
function versDb(champs) {
  const sortie = {};
  for (const [cleSite, colonne] of Object.entries(CORRESPONDANCE)) {
    if (!(cleSite in champs)) continue;
    let valeur = champs[cleSite];
    if (cleSite === "prixAncien") valeur = valeur ?? null;   // vide = pas de promotion
    if (cleSite === "image") valeur = valeur || null;        // vide = pas de photo
    sortie[colonne] = valeur;
  }
  return sortie;
}

/* ---------- Lecture ---------- */

/** Les produits en mémoire (instantané). Pour les visiteuses : seulement les produits visibles. */
export const getProducts = () => produits;

/** Vrai si le catalogue a été chargé au moins une fois. */
export const catalogueCharge = () => dernierChargement > 0;

/**
 * Lit le catalogue dans Supabase et remplace la copie en mémoire.
 * - Visiteuse : la base ne renvoie que les produits visibles (règle RLS).
 * - Admin connectée : la base renvoie tous les produits, y compris les masqués.
 * Lève une erreur (à afficher à l'utilisatrice) si la lecture échoue.
 */
export async function chargerCatalogue() {
  const arret = new AbortController();
  const minuteur = setTimeout(() => arret.abort(), DELAI_MAX_MS);
  try {
    const { data, error } = await supabase.from("products").select(COLONNES).order("id").abortSignal(arret.signal);
    if (error) throw error;
    produits = data.map(depuisDb);
    dernierChargement = Date.now();
  } finally {
    clearTimeout(minuteur);
  }
}

/**
 * À appeler avant d'afficher une page : relit le catalogue s'il est vieux (> 20 s),
 * ce qui montre rapidement aux clientes les changements faits dans l'admin.
 * Retourne true si on dispose d'un catalogue utilisable, sinon lève l'erreur.
 */
export async function assurerCatalogue() {
  if (catalogueCharge() && Date.now() - dernierChargement < FRAICHEUR_MS) return true;
  try {
    await chargerCatalogue();
  } catch (err) {
    if (!catalogueCharge()) throw err;   // jamais chargé : on ne peut rien afficher
    // sinon : on garde la copie en mémoire (connexion coupée un instant)
  }
  return true;
}

/* ---------- Écriture (réservée à l'admin connectée : sinon la base refuse) ---------- */

/** Erreur « action refusée » (la base n'a rien modifié : droits manquants ou session expirée). */
function erreurAcces() {
  const e = new Error("Action refusée");
  e.code = "ACCES_REFUSE";
  return e;
}

/** Ajoute un produit. Retourne le produit créé (avec son numéro). */
export async function ajouterProduit(champs) {
  const { data, error } = await supabase.from("products").insert(versDb(champs)).select(COLONNES).single();
  if (error) throw error;
  const p = depuisDb(data);
  produits = [...produits, p].sort((a, b) => a.id - b.id);
  return p;
}

/** Modifie un ou plusieurs champs d'un produit. Retourne le produit à jour. */
export async function modifierProduit(id, champs) {
  const { data, error } = await supabase.from("products").update(versDb(champs)).eq("id", id).select(COLONNES);
  if (error) throw error;
  if (!data || data.length === 0) throw erreurAcces();   // 0 ligne modifiée = droits refusés ou produit disparu
  const p = depuisDb(data[0]);
  produits = produits.map((x) => (x.id === p.id ? p : x));
  return p;
}

export const changerStock = (id, stock) => modifierProduit(id, { stock });
export const changerPrix = (id, prix) => modifierProduit(id, { prix });
export const changerVisibilite = (id, actif) => modifierProduit(id, { actif });

/** Supprime un produit, puis ses photos hébergées dans Supabase Storage. */
export async function supprimerProduit(id) {
  const ancien = produits.find((x) => x.id === id);
  const { data, error } = await supabase.from("products").delete().eq("id", id).select("id");
  if (error) throw error;
  if (!data || data.length === 0) throw erreurAcces();
  produits = produits.filter((x) => x.id !== id);
  if (ancien) await supprimerImages([ancien.image, ...(ancien.images || [])]);
}

/* ---------- Photos (Supabase Storage) ---------- */

/**
 * Envoie une photo (Blob) dans le bucket « product-images » et retourne son adresse publique (URL).
 * Le nom du fichier est unique : on ne remplace jamais une photo existante.
 */
export async function televerserImage(blob) {
  const chemin = `produits/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from(BUCKET_IMAGES).upload(chemin, blob, {
    contentType: blob.type || "image/jpeg",
    cacheControl: "31536000",   // les clientes gardent la photo 1 an en cache (le nom change si la photo change)
  });
  if (error) throw error;
  return supabase.storage.from(BUCKET_IMAGES).getPublicUrl(chemin).data.publicUrl;
}

/** Retrouve le chemin d'un fichier du bucket à partir de son URL publique (null si l'image est ailleurs). */
function cheminDansBucket(url) {
  const repere = `/storage/v1/object/public/${BUCKET_IMAGES}/`;
  const i = typeof url === "string" ? url.indexOf(repere) : -1;
  return i < 0 ? null : decodeURIComponent(url.slice(i + repere.length).split("?")[0]);
}

/**
 * Supprime du Storage les photos indiquées (liste d'URL). Les images qui ne sont pas dans notre bucket
 * (liens externes, dossier images/ du site) sont ignorées. Ne lève jamais d'erreur : au pire
 * une photo inutile reste dans le bucket, sans conséquence pour le site.
 */
export async function supprimerImages(urls) {
  const chemins = [...new Set((urls || []).map(cheminDansBucket).filter(Boolean))];
  if (!chemins.length) return;
  try {
    await supabase.storage.from(BUCKET_IMAGES).remove(chemins);
  } catch (e) {
    console.warn("Nettoyage des photos impossible :", e);
  }
}

/** Vrai si l'URL pointe vers une photo de notre bucket (utile pour l'affichage dans le formulaire). */
export const estImageDuBucket = (url) => cheminDansBucket(url) !== null;
