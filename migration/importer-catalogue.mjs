/* ==========================================================
   importer-catalogue.mjs — Importe votre ancien products.json dans Supabase
   (à lancer UNE SEULE FOIS, sur votre ordinateur — jamais sur le site)

   Ce script :
     1. lit votre fichier products.json
     2. envoie les photos intégrées au JSON (« data:image/… ») dans le bucket product-images
     3. insère / met à jour les produits dans la table « products » (mêmes numéros qu'avant)
     4. règle le compteur pour que les prochains produits aient le bon numéro

   ⚠️ Il utilise la clé « service_role » (tous les droits). Elle est lue dans une variable
      d'environnement, tapée dans votre terminal : ne l'écrivez dans AUCUN fichier du site
      et ne l'envoyez jamais sur GitHub.

   Mode d'emploi (Node.js 18 ou plus récent) :
     cd migration
     npm install @supabase/supabase-js@2.119.0
     # Mac / Linux :
     SUPABASE_URL="https://xxxx.supabase.co" SUPABASE_SERVICE_ROLE_KEY="eyJ..." node importer-catalogue.mjs ../data/products.json
     # Windows (PowerShell) :
     $env:SUPABASE_URL="https://xxxx.supabase.co"; $env:SUPABASE_SERVICE_ROLE_KEY="eyJ..."; node importer-catalogue.mjs ..\data\products.json

   Option : ajoutez --essai pour tout vérifier SANS rien envoyer.
   On peut relancer le script sans risque : un produit déjà importé est simplement mis à jour.
   ========================================================== */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const BUCKET = "product-images";
const args = process.argv.slice(2);
const essai = args.includes("--essai");
const fichier = args.find((a) => !a.startsWith("--"));
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;

if (!fichier || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Usage : SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node importer-catalogue.mjs chemin/vers/products.json [--essai]");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

// --- 1. Lecture du JSON ---
let anciens;
try {
  anciens = JSON.parse(readFileSync(fichier, "utf8"));
  if (!Array.isArray(anciens)) throw new Error("le fichier doit contenir une liste [ … ] de produits");
} catch (e) {
  console.error("Lecture de " + fichier + " impossible : " + e.message);
  process.exit(1);
}
console.log(`${anciens.length} produit(s) trouvé(s) dans ${fichier}${essai ? " (MODE ESSAI : rien ne sera envoyé)" : ""}`);
if (anciens.length === 0) {
  console.log("Le fichier est vide ([]). Si votre vrai catalogue est dans votre navigateur, ouvrez l'ANCIEN site → Espace gérante → « Publier le catalogue » pour obtenir un products.json rempli.");
  process.exit(0);
}

/** Envoie une photo « data:image/… » dans Storage et retourne son adresse publique. */
async function envoyerPhotoData(dataUrl, idProduit) {
  const m = /^data:(image\/[a-z+.-]+);base64,(.+)$/i.exec(dataUrl);
  if (!m) throw new Error("photo illisible");
  const type = m[1].toLowerCase();
  const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : type.includes("gif") ? "gif" : "jpg";
  const chemin = `produits/migration-${idProduit}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const octets = Buffer.from(m[2], "base64");
  const { error } = await supabase.storage.from(BUCKET).upload(chemin, octets, { contentType: type, cacheControl: "31536000" });
  if (error) throw error;
  return supabase.storage.from(BUCKET).getPublicUrl(chemin).data.publicUrl;
}

/** Photo -> adresse utilisable : « data: » envoyée dans Storage, liens et chemins conservés, image de secours = aucune. */
async function traiterImage(valeur, idProduit) {
  if (!valeur || valeur === "images/placeholder.svg") return null;
  if (valeur.startsWith("data:")) return essai ? "(photo à envoyer)" : envoyerPhotoData(valeur, idProduit);
  return valeur;
}

// --- 2 & 3. Conversion + insertion ---
const lignes = [];
let nbPhotos = 0;
for (const [i, a] of anciens.entries()) {
  const id = Number(a.id) || i + 1;
  try {
    const image_url = await traiterImage(a.image, id);
    if (a.image?.startsWith?.("data:")) nbPhotos++;
    const images = [];
    for (const extra of Array.isArray(a.images) ? a.images : []) {
      const u = await traiterImage(extra, id);
      if (u) { images.push(u); if (extra.startsWith("data:")) nbPhotos++; }
    }
    lignes.push({
      id,
      nom: String(a.nom || "").trim(),
      categorie: String(a.categorie || "Divers").trim(),
      prix: Math.max(0, Math.round(Number(a.prix) || 0)),
      prix_ancien: Number(a.prixAncien) > Number(a.prix) ? Math.round(Number(a.prixAncien)) : null,
      stock: Math.max(0, Math.round(Number(a.stock) || 0)),
      description: String(a.description || ""),
      image_url,
      images,
      options: Array.isArray(a.options) ? a.options.map(String) : [],
      actif: a.actif !== false,
    });
    console.log(`  ✓ #${id} ${a.nom}`);
  } catch (e) {
    console.error(`  ✗ #${id} ${a.nom} — ignoré : ${e.message}`);
  }
}

if (essai) {
  console.log(`\nEssai terminé : ${lignes.length} produit(s) prêts, ${nbPhotos} photo(s) intégrée(s) à envoyer. Relancez sans --essai pour importer.`);
  process.exit(0);
}

const { error } = await supabase.from("products").upsert(lignes, { onConflict: "id" });
if (error) { console.error("\nÉchec de l'import :", error.message); process.exit(1); }

// --- 4. Compteur de numéros ---
const { error: errSeq } = await supabase.rpc("realigner_sequence_products");
if (errSeq) console.error("Compteur non réglé (" + errSeq.message + ") : vérifiez que 01_schema.sql a bien été exécuté en entier.");

console.log(`\n✅ ${lignes.length} produit(s) importé(s), ${nbPhotos} photo(s) envoyée(s) dans « ${BUCKET} ».`);
