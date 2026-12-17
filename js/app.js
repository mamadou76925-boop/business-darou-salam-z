/* ==========================================================
   app.js — Application DAROU SALAM BUSINESS (SPA avec navigation par hash)
   Routes : #/  #/boutique  #/promotions  #/produit/ID  #/a-propos  #/contact  #/panier  #/admin
   Le catalogue vient de Supabase (catalogue.js) ; la connexion gérante, de Supabase Auth (auth.js).
   ========================================================== */
import {
  getOrders, saveOrders, addOrder, getCart, saveCart, getFavs, saveFavs, nettoyerAnciennesDonnees,
} from "./storage.js";
import { erreurConfiguration, messageErreur } from "./supabase-client.js";
import {
  getProducts, catalogueCharge, chargerCatalogue, assurerCatalogue,
  ajouterProduit, modifierProduit, changerStock, changerPrix, changerVisibilite, supprimerProduit,
  televerserImage, supprimerImages, estImageDuBucket,
} from "./catalogue.js";
import { sessionCourante, estAdmin, connecter, deconnecter, changerMotDePasse, surChangementAuth } from "./auth.js";

const SEUIL_STOCK_FAIBLE = 3;      // badge « Plus que N » côté client
const SEUIL_STOCK_ADMIN = 5;       // alerte « Stock faible » dans l'espace gérante
const IMAGE_SECOURS = "images/placeholder.svg"; // image neutre si un produit n'a pas de photo
// Nombre de produits affichés dans « Nos coups de cœur » (4 par ligne sur ordinateur).
const NB_COUPS_DE_COEUR = 8;
// Adresse e-mail de la boutique (affichée dans le pied de page). Laisser vide pour ne rien afficher.
const EMAIL_CONTACT = "";
// Réseaux sociaux : renseigner l'adresse de la page pour rendre l'icône cliquable.
// Tant que l'adresse est vide, l'icône est affichée mais n'est pas cliquable.
const SOCIALS = [
  { nom: "Facebook", url: "https://www.facebook.com/share/1E9uGHVyAa/?mibextid=wwXIfr", icone: '<path d="M17 3h-3a4 4 0 0 0-4 4v3H7v4h3v7h4v-7h3l1-4h-4V7a1 1 0 0 1 1-1h2z"/>' },
  { nom: "Instagram", url: "https://www.instagram.com/zora_fall_", icone: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".6" fill="currentColor"/>' },
  { nom: "TikTok", url: "https://www.tiktok.com/@darousalambusiness0", icone: '<path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 3c.4 2.6 2.1 4.2 5 4.4"/>' },
  { nom: "YouTube", url: "", icone: '<rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 5 3-5 3z" fill="currentColor"/>' },
];
// Numéro WhatsApp de la boutique, format international sans « + » ni espaces (ex. "221770000000").
// Laisser vide tant que le numéro n'est pas renseigné : le bouton WhatsApp n'est alors pas affiché.
const WHATSAPP_NUMERO = "221763962858";
// Numéros pour recevoir les paiements mobiles (format affiché au client, ex. "76 396 28 58").
// Laisser vide : le client est alors invité à vous écrire sur WhatsApp pour recevoir le numéro.
const WAVE_NUMERO = "";
const ORANGE_MONEY_NUMERO = "";
// Frais de livraison par zone (FCFA) — À ADAPTER à vos vrais tarifs.
const ZONES_LIVRAISON = [
  { nom: "Mbacké (ville)", frais: 500 },
  { nom: "Touba", frais: 1000 },
  { nom: "Dakar", frais: 2500 },
  { nom: "Autres régions du Sénégal", frais: 3500 },
];
// Codes promo : "CODE": pourcentage de réduction sur les produits. Mettre {} pour désactiver.
const CODES_PROMO = { BIENVENUE10: 10 };
// Avis clients (à remplir avec de VRAIS avis) : [{ nom: "Awa D.", texte: "…" }]. Vide = section masquée.
const TEMOIGNAGES = [];
// Google Apps Script : adresse du webhook qui enregistre chaque commande dans votre Google Sheet
// (voir le fichier LISEZ-MOI.md). Vide = désactivé.
const COMMANDES_WEBHOOK_URL = "";
// Statistiques de visite (Plausible) : nom de domaine du site, ex. "darousalam.com". Vide = désactivé.
const ANALYTICS_DOMAINE = "";
const PAIEMENTS = ["Paiement à la livraison", "Wave", "Orange Money"];

const app = document.getElementById("app");
const toastEl = document.getElementById("toast");

// Numéro de la navigation en cours : permet d'abandonner un affichage devenu inutile
// (ex. la visiteuse a changé de page pendant qu'on chargeait le catalogue).
let jetonNavigation = 0;
// Email de la gérante connectée (affiché dans l'espace gérante)
let emailAdmin = "";

/* ---------------- Utilitaires ---------------- */

/** Échappe le HTML (protège contre le contenu importé). */
const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Formate un prix en FCFA : 18 500 FCFA */
const fcfa = (n) => new Intl.NumberFormat("fr-FR").format(Number(n) || 0).replace(/ | /g, " ") + " FCFA";

const trouver = (id) => getProducts().find((p) => p.id === Number(id));
const visibles = () => getProducts().filter((p) => p.actif);

function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add("visible");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => toastEl.classList.remove("visible"), 2400);
}

/** Image de secours si le fichier est introuvable. */
document.addEventListener("error", (e) => {
  const el = e.target;
  if (el.tagName === "IMG" && !el.dataset.secours) {
    el.dataset.secours = "1";
    el.src = IMAGE_SECOURS;
  }
}, true);

/** Remise en % si le produit a un « ancien prix » supérieur au prix actuel, sinon 0. */
const remise = (p) => (Number(p.prixAncien) > Number(p.prix) ? Math.round((1 - p.prix / p.prixAncien) * 100) : 0);

/** Prix affiché, avec l'ancien prix barré en cas de promotion. */
const prixHtml = (p) => remise(p)
  ? `<span class="prix"><s class="prix-ancien">${fcfa(p.prixAncien)}</s> ${fcfa(p.prix)}</span>`
  : `<span class="prix">${fcfa(p.prix)}</span>`;

/** « Nouveau » : les 3 derniers produits ajoutés au catalogue (ou « -X % » en promotion). */
function badgeNouveau(p) {
  if (remise(p) && p.stock > 0) return `<span class="badge badge-nouveau badge-promo">-${remise(p)} %</span>`;
  const maxId = Math.max(...getProducts().map((x) => x.id));
  return maxId - p.id < 3 && p.stock > 0 ? '<span class="badge badge-nouveau">Nouveau</span>' : "";
}

function badgeStock(p) {
  if (p.stock <= 0) return '<span class="badge badge-rupture">Rupture de stock</span>';
  if (p.stock <= SEUIL_STOCK_FAIBLE) return `<span class="badge badge-faible">Plus que ${p.stock}</span>`;
  return '<span class="badge badge-stock">En stock</span>';
}

/* ---------------- Panier ---------------- */

const cleLigne = (l) => l.id + "|" + (l.option || "");

/** Nettoie le panier (produits supprimés / stock réduit). */
function panierValide() {
  const panier = getCart()
    .map((l) => ({ id: Number(l.id), qte: Number(l.qte), option: String(l.option || "") }))
    .filter((l) => {
      const p = trouver(l.id);
      return p && p.actif && p.stock > 0 && l.qte > 0;
    })
    .map((l) => ({ ...l, qte: Math.min(l.qte, trouver(l.id).stock) }));
  saveCart(panier);
  return panier;
}

function ajouterAuPanier(id, qte = 1, option = "") {
  const p = trouver(id);
  if (!p || p.stock <= 0) return toast("Produit indisponible");
  const panier = panierValide();
  const ligne = panier.find((l) => l.id === p.id && l.option === option);
  const dejaLa = panier.filter((l) => l.id === p.id).reduce((s, l) => s + l.qte, 0);
  if (dejaLa + qte > p.stock) return toast(`Stock limité : ${p.stock} disponible(s)`);
  if (ligne) ligne.qte += qte; else panier.push({ id: p.id, qte, option });
  saveCart(panier);
  majCompteurPanier();
  toast(`« ${p.nom} » ajouté au panier ✓`);
}

function majCompteurPanier() {
  const total = getCart().reduce((s, l) => s + (Number(l.qte) || 0), 0);
  document.getElementById("cartCount").textContent = total;
}

/* ---------------- Composants ---------------- */

function carteProduit(p) {
  const dispo = p.stock > 0;
  const fav = getFavs().includes(p.id);
  // Sur les cartes, « En stock » n'est pas répété : seuls « Plus que N » et « Rupture » s'affichent.
  const stock = p.stock > SEUIL_STOCK_FAIBLE ? "" : badgeStock(p);
  return `
    <article class="card">
      <div class="card-media">
        <a class="card-img" href="#/produit/${p.id}" aria-label="Voir ${esc(p.nom)}">
          <img src="${esc(p.image || IMAGE_SECOURS)}" alt="${esc(p.nom)}" loading="lazy" decoding="async">
        </a>
        <div class="card-badges">${badgeNouveau(p)}${stock}</div>
        <button type="button" class="fav ${fav ? "actif" : ""}" data-fav="${p.id}" aria-pressed="${fav}" aria-label="Ajouter ${esc(p.nom)} aux favoris" title="Favoris">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="${fav ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>
        </button>
      </div>
      <div class="card-body">
        <h3 class="card-nom"><a href="#/produit/${p.id}">${esc(p.nom)}</a></h3>
        ${prixHtml(p)}
        <div class="card-actions">
          <button class="btn" data-add="${p.id}" ${dispo ? "" : "disabled"}>${dispo ? (p.options?.length ? "Choisir" : "Ajouter au panier") : "Indisponible"}</button>
        </div>
      </div>
    </article>`;
}

const ICONES = {
  paiement: '<path d="M12 3 5 6v5c0 4.4 3 8.2 7 10 4-1.8 7-5.6 7-10V6z"/><path d="m9 12 2 2 4-4"/>',
  livraison: '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="17.5" r="1.6"/><circle cx="17" cy="17.5" r="1.6"/>',
  client: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="13" width="4" height="6" rx="1.5"/><rect x="17" y="13" width="4" height="6" rx="1.5"/><path d="M19 19c0 1.5-1.5 2-4 2"/>',
  qualite: '<circle cx="12" cy="9" r="5"/><path d="m9 13.5-1.5 7L12 18l4.5 2.5-1.5-7"/>',
};
const icone = (nom) => `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[nom]}</svg>`;

const AVANTAGES = [
  ["paiement", "Paiement sécurisé et fiable", "Réglez votre commande en toute confiance."],
  ["livraison", "Livraison rapide partout au Sénégal", "Vos articles soigneusement emballés."],
  ["client", "Service client à votre écoute", "Des conseils personnalisés avant et après l'achat."],
  ["qualite", "Qualité garantie", "Des produits sélectionnés avec exigence."],
];

/* ---------------- Pages client ---------------- */

/** Sélection « coups de cœur » : on alterne les catégories pour varier chaque ligne. */
function coupsDeCoeur() {
  const produits = visibles();
  const listes = [...new Set(produits.map((p) => p.categorie))].map((c) => produits.filter((p) => p.categorie === c));
  const choix = [];
  for (let i = 0; choix.length < NB_COUPS_DE_COEUR && listes.some((l) => l[i]); i++) {
    listes.forEach((l) => { if (l[i] && choix.length < NB_COUPS_DE_COEUR) choix.push(l[i]); });
  }
  return choix;
}

const ICO = (d) => `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
// Rayons de l'accueil : « cat » doit être EXACTEMENT le nom de la catégorie choisie dans l'espace gérante.
const RAYONS = [
  { cat: "Téléphones", sous: "Smartphones neufs et d'occasion", icone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>' },
  { cat: "Accessoires", sous: "Chargeurs, écouteurs, câbles", icone: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>' },
  { cat: "Coques", sous: "Protégez votre téléphone avec style", icone: '<rect x="6" y="2.5" width="12" height="19" rx="3"/><circle cx="10" cy="7" r="1.6"/><circle cx="14" cy="7" r="1.6"/>' },
  { cat: "Parfums", sous: "Parfums et senteurs de qualité", icone: '<path d="M9 3h6v3H9z"/><path d="M8 6h8l1 3v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V9z"/><path d="M10 13h4"/>' },
];

const GARANTIES = [
  ['<path d="M12 3 5 6v5c0 4.4 3 8.2 7 10 4-1.8 7-5.6 7-10V6z"/><path d="m9 12 2 2 4-4"/>', "Produits authentiques", "Articles vérifiés avant la vente"],
  ['<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="17.5" r="1.6"/><circle cx="17" cy="17.5" r="1.6"/>', "Livraison rapide", "Mbacké, Touba, Dakar et régions"],
  ['<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18M7 15h3"/>', "Paiement flexible", "À la livraison, Wave, Orange Money"],
  ['<path d="M3 21l1.6-4.7A8.5 8.5 0 1 1 8 19.4z"/>', "Conseil sur WhatsApp", "Zora Fall vous répond directement"],
];

function pageAccueil() {
  app.innerHTML = `
    <section class="hero">
      <img class="hero-photo" src="images/hero/hero-boutique.webp" alt="" width="1458" height="972" fetchpriority="high">
      <div class="container hero-inner">
        <div class="hero-texte">
          <h1>Votre téléphone, vos accessoires, vos <em>parfums</em>.</h1>
          <p>Darou Salam Business, à Mbacké : téléphones portables, coques, accessoires et parfums de qualité, livrés chez vous.</p>
          <div class="hero-actions">
            <a class="btn btn-or" href="#/boutique">Découvrir la boutique</a>
            <a class="btn btn-contour" href="#/contact">Nous trouver</a>
          </div>
        </div>
      </div>
    </section>

    <section class="bienvenue" aria-label="Bienvenue">
      <div class="container bienvenue-inner">
        <span class="bienvenue-ligne" aria-hidden="true"></span>
        <p class="bienvenue-intro">Bienvenue chez</p>
        <h2 class="bienvenue-nom">Darou Salam Business</h2>
        <p class="bienvenue-devise">Innovation <i>•</i> Qualité <i>•</i> Confiance</p>
        <span class="bienvenue-ligne" aria-hidden="true"></span>
      </div>
    </section>

    <section class="garanties" aria-label="Nos garanties">
      <div class="container garanties-inner">
        ${GARANTIES.map((g) => `<div class="garantie"><span class="garantie-icone">${ICO(g[0])}</span><div><strong>${g[1]}</strong><small>${g[2]}</small></div></div>`).join("")}
      </div>
    </section>

    <section class="container" aria-labelledby="titreRayons">
      <div class="section-titre"><h2 id="titreRayons">Nos rayons</h2></div>
      <div class="rayons">${RAYONS.map((r) => `
        <a class="rayon" href="#/boutique?cat=${encodeURIComponent(r.cat)}">
          <span class="rayon-icone">${ICO(r.icone)}</span>
          <strong>${esc(r.cat)}</strong>
          <small>${esc(r.sous)}</small>
        </a>`).join("")}
      </div>
    </section>

    <section class="container" aria-labelledby="titreCoeur">
      <div class="section-titre"><h2 id="titreCoeur">Nos produits du moment</h2></div>
      ${coupsDeCoeur().length
        ? `<div class="grid">${coupsDeCoeur().map(carteProduit).join("")}</div>`
        : '<p class="vide">Nos produits arrivent très bientôt.</p>'}
    </section>

    <section class="container" style="margin-top:56px" aria-label="Smartphones et high-tech">
      <div class="bandeau">
        <div class="bandeau-img"><img src="images/hero/high-tech.webp" alt="Smartphones, tablettes et appareils connectés" width="1000" height="440" loading="lazy"></div>
        <div class="bandeau-texte">
          <h2>Le high-tech à portée de main</h2>
          <p>Smartphones, tablettes et accessoires : demandez-nous conseil, nous trouvons l'appareil qui correspond à votre budget.</p>
          <a class="btn btn-or" href="#/boutique?cat=${encodeURIComponent("Téléphones")}">Voir les téléphones</a>
        </div>
      </div>
    </section>

    ${TEMOIGNAGES.length ? `
    <section class="container" aria-labelledby="titreAvis">
      <div class="section-titre"><h2 id="titreAvis">Ce que disent nos clients</h2></div>
      <div class="avis-liste">${TEMOIGNAGES.map((t) => `<blockquote class="avis"><p>« ${esc(t.texte)} »</p><footer>— ${esc(t.nom)}</footer></blockquote>`).join("")}</div>
    </section>` : ""}

    <section class="container" aria-labelledby="titreEtapes">
      <div class="section-titre"><h2 id="titreEtapes">Commander en 3 étapes</h2></div>
      <ol class="etapes">
        <li><span class="etape-num">1</span><strong>Choisissez</strong><small>Parcourez la boutique et ajoutez vos produits au panier.</small></li>
        <li><span class="etape-num">2</span><strong>Envoyez votre commande</strong><small>Validez le panier : votre commande part sur WhatsApp.</small></li>
        <li><span class="etape-num">3</span><strong>Recevez et payez</strong><small>Livraison chez vous. Paiement à la livraison, Wave ou Orange Money.</small></li>
      </ol>
    </section>

    <section class="container" style="margin-bottom:8px" aria-labelledby="titreAdresse">
      <div class="section-titre"><h2 id="titreAdresse">Passez nous voir</h2></div>
      <div class="adresse-bloc">
        <div class="adresse-carte"><strong>Adresse</strong>Mbacké, côté marché Mama Rama</div>
        <div class="adresse-carte"><strong>Gérante</strong>Zora Fall</div>
        <div class="adresse-carte"><strong>Téléphone / WhatsApp</strong><a href="tel:+221763962858">+221 76 396 28 58</a></div>
      </div>
    </section>
`;
}

const PAGES_LEGALES = {
  confidentialite: ["Politique de confidentialité", `
    <h3>Les informations que nous demandons</h3>
    <p>Pour traiter votre commande, nous vous demandons votre nom, votre numéro de téléphone et votre adresse de livraison.</p>
    <h3>À quoi elles servent</h3>
    <p>Ces informations servent uniquement à préparer, livrer et confirmer votre commande. Elles nous sont transmises par WhatsApp quand vous envoyez votre commande.</p>
    <h3>Ce que nous ne faisons pas</h3>
    <p>Nous ne vendons pas vos informations et nous ne les donnons pas à d'autres entreprises, sauf au livreur quand c'est nécessaire pour vous livrer.</p>
    <h3>Sur votre téléphone</h3>
    <p>Le site garde dans votre navigateur votre panier et vos produits favoris. Vous pouvez les effacer à tout moment en vidant les données du site dans votre navigateur.</p>
    <h3>Vos droits</h3>
    <p>Vous pouvez nous demander de corriger ou de supprimer vos informations en nous écrivant sur WhatsApp ou au +221 76 396 28 58.</p>`],
  cgv: ["Conditions générales de vente", `
    <h3>Produits et prix</h3>
    <p>Les prix sont indiqués en francs CFA (FCFA). Les produits sont vendus dans la limite du stock disponible. Les photos sont données à titre indicatif.</p>
    <h3>Commande</h3>
    <p>Vous validez votre panier, puis vous envoyez votre commande à la boutique sur WhatsApp. La commande est confirmée quand la boutique vous répond.</p>
    <h3>Paiement</h3>
    <p>Vous pouvez payer à la livraison, par Wave ou par Orange Money. En cas de paiement mobile, la boutique vous indique le numéro à utiliser.</p>
    <h3>Livraison</h3>
    <p>Nous livrons à Mbacké, Touba, Dakar et dans les autres régions du Sénégal. Les frais dépendent de la zone et sont affichés dans le panier avant de valider. Le délai est confirmé par la boutique à la commande.</p>
    <h3>Produit défectueux ou erreur</h3>
    <p>Si un produit est abîmé ou ne correspond pas à votre commande, contactez-nous rapidement après la livraison, avec une photo. Nous trouvons ensemble une solution : échange ou remboursement.</p>
    <h3>Contact</h3>
    <p>WhatsApp ou téléphone : +221 76 396 28 58.</p>`],
};

function pageLegale(cle) {
  const [titre, texte] = PAGES_LEGALES[cle];
  app.innerHTML = `
    <div class="section-titre" style="margin-top:8px"><h2>${titre}</h2></div>
    <div class="apropos legal">${texte}<p><a class="btn" href="#/contact">Nous contacter</a></p></div>`;
}

function pageAPropos() {
  app.innerHTML = `
    <div class="section-titre" style="margin-top:8px"><h2>À propos</h2></div>
    <div class="apropos">
      <p>DAROU SALAM BUSINESS est une boutique installée à Mbacké, côté marché Mama Rama, gérée par Zora Fall. Nous vendons des téléphones portables, des accessoires, des coques, des parfums et bien d'autres articles.</p>
      <p>Les commandes sont livrées à Mbacké, Touba, Dakar et dans le reste du Sénégal. Le paiement et la livraison se règlent directement avec nous après votre commande.</p>
      <p>Une question sur un produit ? Écrivez-nous sur WhatsApp ou appelez le +221 76 396 28 58.</p>
      <p><a class="btn" href="#/boutique">Voir la boutique</a></p>
    </div>`;
}

function pageBoutique(params, promo = false) {
  const tousProduits = promo ? visibles().filter((p) => remise(p) > 0) : visibles();
  const categories = [...new Set(tousProduits.map((p) => p.categorie))];
  const etat = { cat: params.get("cat") || "", q: (params.get("q") || "").trim().toLowerCase(), tri: "" };

  app.innerHTML = `
    <div class="section-titre" style="margin-top:8px"><h2>${promo ? "Promotions" : "La boutique"}</h2></div>
    <div class="filtres">
      <input type="search" id="recherche" placeholder="Rechercher un produit…" aria-label="Rechercher" value="${esc(params.get("q") || "")}">
      <select id="tri" aria-label="Trier par prix">
        <option value="">Trier par…</option>
        <option value="asc">Prix croissant</option>
        <option value="desc">Prix décroissant</option>
      </select>
    </div>
    <div class="pastilles" id="pastilles" style="margin-bottom:22px">
      ${["", ...categories].map((c) => `<button type="button" class="pastille ${c === etat.cat ? "actif" : ""}" data-cat="${esc(c)}">${c ? esc(c) : "Tout"}</button>`).join("")}
      ${promo ? '<a class="pastille" href="#/boutique">Toute la boutique</a>' : '<a class="pastille" href="#/promotions">Promotions</a>'}
    </div>
    <div id="resultats" class="grid"></div>`;

  const zone = document.getElementById("resultats");
  function afficher() {
    let liste = tousProduits.filter((p) =>
      (!etat.cat || p.categorie === etat.cat) &&
      (!etat.q || (p.nom + " " + p.description + " " + p.categorie).toLowerCase().includes(etat.q))
    );
    if (etat.tri === "asc") liste.sort((a, b) => a.prix - b.prix);
    if (etat.tri === "desc") liste.sort((a, b) => b.prix - a.prix);
    zone.innerHTML = liste.length
      ? liste.map(carteProduit).join("")
      : `<p class="vide" style="grid-column:1/-1">${promo && !tousProduits.length ? "Aucune promotion en cours pour le moment. Revenez bientôt !" : "Aucun produit ne correspond à votre recherche."}</p>`;
  }
  document.getElementById("recherche").addEventListener("input", (e) => { etat.q = e.target.value.trim().toLowerCase(); afficher(); });
  document.getElementById("pastilles").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cat]");
    if (!b) return;
    etat.cat = b.dataset.cat;
    document.querySelectorAll(".pastille").forEach((x) => x.classList.toggle("actif", x === b));
    afficher();
  });
  document.getElementById("tri").addEventListener("change", (e) => { etat.tri = e.target.value; afficher(); });
  afficher();
}

function pageProduit(id) {
  const p = trouver(id);
  if (!p || !p.actif) {
    app.innerHTML = '<p class="vide">Produit introuvable.</p><p style="text-align:center"><a class="btn" href="#/boutique">Retour à la boutique</a></p>';
    return;
  }
  document.title = `${p.nom} — DAROU SALAM BUSINESS`;
  let qte = 1;
  const photos = [p.image || IMAGE_SECOURS, ...(p.images || [])];
  const options = p.options || [];
  const similaires = visibles().filter((x) => x.categorie === p.categorie && x.id !== p.id).slice(0, 4);
  app.innerHTML = `
    <a class="retour" href="#/boutique">← Retour à la boutique</a>
    <div class="fiche">
      <div>
        <div class="fiche-img"><img id="photoPrincipale" src="${esc(photos[0])}" alt="${esc(p.nom)}"></div>
        ${photos.length > 1 ? `<div class="miniatures">${photos.map((src, i) => `<button type="button" class="miniature ${i === 0 ? "actif" : ""}" data-photo="${i}" aria-label="Photo ${i + 1}"><img src="${esc(src)}" alt="" loading="lazy"></button>`).join("")}</div>` : ""}
      </div>
      <div class="fiche-info">
        <span class="card-cat">${esc(p.categorie)}</span>
        <h1>${esc(p.nom)}</h1>
        <div class="trait-or"></div>
        <div class="fiche-prix">${prixHtml(p)}</div>
        ${badgeStock(p)}
        <p class="fiche-desc">${esc(p.description)}</p>
        ${p.stock > 0 ? `
          ${options.length ? `<label class="choix-option">Choisir : <select id="option">${options.map((o) => `<option>${esc(o)}</option>`).join("")}</select></label>` : ""}
          <div class="fiche-ligne">
            <div class="qte">
              <button type="button" id="moins" aria-label="Diminuer">−</button>
              <span id="qte">1</span>
              <button type="button" id="plus" aria-label="Augmenter">+</button>
            </div>
            <span class="admin-note">${p.stock} en stock</span>
          </div>
          <button class="btn" id="ajouter">Ajouter au panier</button>
          ${WHATSAPP_NUMERO ? '<a class="btn btn-whatsapp" id="commanderWa" target="_blank" rel="noopener" href="#">Commander sur WhatsApp</a>' : ""}`
          : '<p><strong>Ce produit est momentanément indisponible.</strong></p>'}
      </div>
    </div>
    ${similaires.length ? `<div class="section-titre"><h2>Vous aimerez aussi</h2></div><div class="grid">${similaires.map(carteProduit).join("")}</div>` : ""}`;

  const principale = document.getElementById("photoPrincipale");
  app.querySelectorAll("[data-photo]").forEach((b) => (b.onclick = () => {
    principale.src = photos[Number(b.dataset.photo)];
    app.querySelectorAll(".miniature").forEach((m) => m.classList.toggle("actif", m === b));
  }));
  if (p.stock <= 0) return;
  const affQte = document.getElementById("qte");
  const choix = () => (options.length ? document.getElementById("option").value : "");
  const majLienWa = () => {
    const lien = document.getElementById("commanderWa");
    if (!lien) return;
    const o = choix();
    const msg = `Bonjour DAROU SALAM BUSINESS, je veux commander :\n• ${p.nom}${o ? ` (${o})` : ""} × ${qte} — ${fcfa(p.prix * qte)}\nMerci de me confirmer la disponibilité et la livraison.`;
    lien.href = `https://wa.me/${WHATSAPP_NUMERO.replace(/\D/g, "")}?text=${encodeURIComponent(msg)}`;
  };
  document.getElementById("moins").onclick = () => { qte = Math.max(1, qte - 1); affQte.textContent = qte; majLienWa(); };
  document.getElementById("plus").onclick = () => { qte = Math.min(p.stock, qte + 1); affQte.textContent = qte; majLienWa(); };
  document.getElementById("option")?.addEventListener("change", majLienWa);
  document.getElementById("ajouter").onclick = () => ajouterAuPanier(p.id, qte, choix());
  majLienWa();
}

function pageContact() {
  const wa = WHATSAPP_NUMERO.replace(/\D/g, "");
  app.innerHTML = `
    <div class="section-titre" style="margin-top:8px"><h2>Contact</h2></div>
    <p class="contact-intro">Une question, un conseil, un suivi de commande ? Zora Fall et l'équipe Darou Salam Business sont à votre écoute.</p>
    <div class="contact-grille">
      <div class="contact-carte"><strong>Adresse</strong><span>Mbacké, côté marché Mama Rama</span></div>
      <div class="contact-carte"><strong>Gérante</strong><span>Zora Fall</span></div>
      ${wa ? `<div class="contact-carte"><strong>WhatsApp</strong><a href="https://wa.me/${wa}" target="_blank" rel="noopener">Écrire sur WhatsApp</a></div>` : ""}
      <div class="contact-carte"><strong>Commande</strong><span>Après validation de votre panier, la boutique vous contacte pour confirmer la livraison.</span></div>
    </div>
    <p style="text-align:center"><a class="btn" href="#/boutique">Découvrir la boutique</a></p>`;
}

function pagePanier() {
  const panier = panierValide();
  majCompteurPanier();
  if (!panier.length) {
    app.innerHTML = `
      <div class="section-titre" style="margin-top:8px"><h2>Mon panier</h2></div>
      <p class="vide">Votre panier est vide.</p>
      <p style="text-align:center"><a class="btn" href="#/boutique">Découvrir la boutique</a></p>`;
    return;
  }
  const sousTotal = panier.reduce((t, l) => t + trouver(l.id).prix * l.qte, 0);
  let pourcentPromo = 0, codeAppliqué = "";
  app.innerHTML = `
    <div class="section-titre" style="margin-top:8px"><h2>Mon panier</h2></div>
    ${panier.map((l) => {
      const p = trouver(l.id);
      const k = esc(cleLigne(l));
      return `
      <div class="panier-ligne">
        <img src="${esc(p.image || IMAGE_SECOURS)}" alt="${esc(p.nom)}">
        <div>
          <h3><a href="#/produit/${p.id}">${esc(p.nom)}</a></h3>
          ${l.option ? `<span class="admin-note">${esc(l.option)}</span><br>` : ""}
          <span class="prix">${fcfa(p.prix)}</span>
        </div>
        <div class="panier-bas">
          <div class="qte">
            <button data-moins="${k}" aria-label="Diminuer">−</button>
            <span>${l.qte}</span>
            <button data-plus="${k}" aria-label="Augmenter">+</button>
          </div>
          <strong>${fcfa(p.prix * l.qte)}</strong>
          <button class="lien-suppr" data-suppr="${k}">Supprimer</button>
        </div>
      </div>`;
    }).join("")}

    <div class="carte-bloc">
      <h3>Finaliser ma commande</h3>
      <form class="form" id="formCommande">
        <label>Nom complet <input name="nom" required autocomplete="name"></label>
        <label>Téléphone <input name="tel" type="tel" required autocomplete="tel" placeholder="77 000 00 00"></label>
        <label>Adresse de livraison <textarea name="adresse" rows="2" required></textarea></label>
        <label>Zone de livraison
          <select name="zone" required>
            ${ZONES_LIVRAISON.map((z, i) => `<option value="${i}">${esc(z.nom)} — ${fcfa(z.frais)}</option>`).join("")}
          </select>
        </label>
        <label>Mode de paiement
          <select name="paiement" required>${PAIEMENTS.map((m) => `<option>${esc(m)}</option>`).join("")}</select>
        </label>
        ${Object.keys(CODES_PROMO).length ? `
        <div class="code-promo">
          <input name="code" placeholder="Code promo" autocomplete="off" aria-label="Code promo">
          <button type="button" class="btn btn-sec btn-petit" id="appliquerCode">Appliquer</button>
        </div>
        <small class="admin-note" id="msgCode"></small>` : ""}
        <div class="recap">
          <div><span>Produits</span><span>${fcfa(sousTotal)}</span></div>
          <div id="ligneRemise" hidden><span>Réduction</span><span id="valRemise"></span></div>
          <div><span>Livraison</span><span id="valLivraison"></span></div>
          <div class="recap-total"><span>Total</span><strong id="valTotal"></strong></div>
        </div>
        <button class="btn" type="submit">Valider la commande</button>
        <p class="admin-note">Après validation, vous envoyez votre commande à la boutique sur WhatsApp.</p>
      </form>
    </div>`;

  const form = document.getElementById("formCommande");
  const montants = () => {
    const remiseVal = Math.round(sousTotal * pourcentPromo / 100);
    const frais = ZONES_LIVRAISON[Number(form.zone.value)].frais;
    return { remiseVal, frais, total: sousTotal - remiseVal + frais };
  };
  const majTotaux = () => {
    const m = montants();
    document.getElementById("valLivraison").textContent = fcfa(m.frais);
    document.getElementById("ligneRemise").hidden = !m.remiseVal;
    document.getElementById("valRemise").textContent = "− " + fcfa(m.remiseVal);
    document.getElementById("valTotal").textContent = fcfa(m.total);
  };
  form.zone.addEventListener("change", majTotaux);
  document.getElementById("appliquerCode")?.addEventListener("click", () => {
    const saisi = form.code.value.trim().toUpperCase();
    const msg = document.getElementById("msgCode");
    if (CODES_PROMO[saisi]) { pourcentPromo = CODES_PROMO[saisi]; codeAppliqué = saisi; msg.textContent = `Code ${saisi} appliqué : −${pourcentPromo} % sur les produits ✓`; }
    else { pourcentPromo = 0; codeAppliqué = ""; msg.textContent = saisi ? "Ce code n'est pas valide." : ""; }
    majTotaux();
  });
  majTotaux();

  const modifier = (cle, delta) => {
    const ligne = getCart().find((l) => cleLigne(l) === cle);
    if (!ligne) return;
    const p = trouver(ligne.id);
    const autres = getCart().filter((l) => l.id === ligne.id && cleLigne(l) !== cle).reduce((t, l) => t + l.qte, 0);
    const nouveau = getCart()
      .map((l) => cleLigne(l) === cle ? { ...l, qte: Math.min(p.stock - autres, l.qte + delta) } : l)
      .filter((l) => l.qte > 0);
    saveCart(nouveau); pagePanier();
  };
  app.querySelectorAll("[data-moins]").forEach((b) => (b.onclick = () => modifier(b.dataset.moins, -1)));
  app.querySelectorAll("[data-plus]").forEach((b) => (b.onclick = () => modifier(b.dataset.plus, 1)));
  app.querySelectorAll("[data-suppr]").forEach((b) => (b.onclick = () => { saveCart(getCart().filter((l) => cleLigne(l) !== b.dataset.suppr)); pagePanier(); }));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const bouton = form.querySelector('button[type="submit"]');
    bouton.disabled = true;
    // Juste avant de valider, on relit le stock réel dans Supabase : un autre achat ou une
    // modification de la gérante a pu avoir lieu depuis que la cliente a rempli son panier.
    const avantVerif = JSON.stringify(panierValide());
    try { await chargerCatalogue(); } catch (err) { /* connexion coupée : on garde les données déjà chargées */ }
    const lignes = panierValide();
    if (JSON.stringify(lignes) !== avantVerif) {
      toast("Le stock a changé : votre panier a été mis à jour. Vérifiez-le avant de valider.");
      return pagePanier();
    }
    if (!lignes.length) return pagePanier();
    // NB : le stock en ligne est modifié par la gérante (espace gérante) après confirmation de la commande.
    const m = montants();
    const zone = ZONES_LIVRAISON[Number(f.get("zone"))];
    const paiement = String(f.get("paiement"));
    const commande = addOrder({
      client: { nom: f.get("nom").trim(), tel: f.get("tel").trim(), adresse: f.get("adresse").trim(), zone: zone.nom },
      paiement,
      lignes: lignes.map((l) => ({ id: l.id, nom: trouver(l.id).nom, option: l.option, prix: trouver(l.id).prix, qte: l.qte })),
      sousTotal: sousTotal, codePromo: codeAppliqué, remise: m.remiseVal, fraisLivraison: m.frais,
      total: m.total,
    });
    saveCart([]); majCompteurPanier();
    envoyerCommandeAuSheet(commande);

    // Message WhatsApp prêt à envoyer à la boutique (notification de commande)
    const wa = WHATSAPP_NUMERO.replace(/\D/g, "");
    const message = [
      `🛍️ *Nouvelle commande DAROU SALAM BUSINESS* — ${commande.id}`,
      "",
      ...commande.lignes.map((l) => `• ${l.nom}${l.option ? ` (${l.option})` : ""} × ${l.qte} — ${fcfa(l.prix * l.qte)}`),
      "",
      ...(commande.remise ? [`Réduction (${commande.codePromo}) : − ${fcfa(commande.remise)}`] : []),
      `Livraison (${zone.nom}) : ${fcfa(commande.fraisLivraison)}`,
      `*Total : ${fcfa(commande.total)}*`,
      `💳 Paiement : ${paiement}`,
      "",
      `👤 ${commande.client.nom}`,
      `📞 ${commande.client.tel}`,
      `📍 ${commande.client.adresse}`,
    ].join("\n");
    const lienWa = wa ? `https://wa.me/${wa}?text=${encodeURIComponent(message)}` : "";
    if (lienWa) window.open(lienWa, "_blank", "noopener");

    const numeroMobile = paiement === "Wave" ? WAVE_NUMERO : paiement === "Orange Money" ? ORANGE_MONEY_NUMERO : "";
    const consignePaiement = paiement === "Paiement à la livraison" ? ""
      : numeroMobile
        ? `<p>Pour payer par <strong>${esc(paiement)}</strong>, envoyez <strong>${fcfa(commande.total)}</strong> au <strong>${esc(numeroMobile)}</strong>, puis envoyez-nous la capture sur WhatsApp.</p>`
        : `<p>Pour payer par <strong>${esc(paiement)}</strong>, la boutique vous enverra le numéro sur WhatsApp.</p>`;
    app.innerHTML = `
      <div class="confirmation">
        <div class="gros">✅</div>
        <h2>Merci pour votre commande !</h2>
        <p>Numéro : <strong>${esc(commande.id)}</strong><br>Total : <strong>${fcfa(commande.total)}</strong></p>
        ${consignePaiement}
        ${lienWa ? `<p><strong>Dernière étape :</strong> envoyez votre commande à la boutique sur WhatsApp pour qu'elle soit traitée.</p>
        <p><a class="btn btn-whatsapp" href="${lienWa}" target="_blank" rel="noopener">Envoyer ma commande sur WhatsApp</a></p>` : ""}
        <p>DAROU SALAM BUSINESS vous contactera très vite pour confirmer la livraison.</p>
        <a class="btn" href="#/boutique">Continuer mes achats</a>
      </div>`;
  });
}

/** Envoie la commande au Google Sheet de la boutique (si le webhook est configuré). */
function envoyerCommandeAuSheet(c) {
  if (!COMMANDES_WEBHOOK_URL) return;
  const ligne = {
    id: c.id, date: c.date, nom: c.client.nom, telephone: c.client.tel, adresse: c.client.adresse, zone: c.client.zone,
    paiement: c.paiement, produits: c.lignes.map((l) => `${l.nom}${l.option ? ` (${l.option})` : ""} x${l.qte}`).join(" | "),
    sousTotal: c.sousTotal, codePromo: c.codePromo, remise: c.remise, livraison: c.fraisLivraison, total: c.total,
  };
  try {
    fetch(COMMANDES_WEBHOOK_URL, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(ligne), keepalive: true }).catch(() => {});
  } catch (e) { /* la commande reste envoyée par WhatsApp */ }
}

/** Page « Suivre ma commande » : le statut est donné par la boutique sur WhatsApp. */
function pageSuivi() {
  const wa = WHATSAPP_NUMERO.replace(/\D/g, "");
  const mes = getOrders().slice(0, 5);
  app.innerHTML = `
    <div class="section-titre" style="margin-top:8px"><h2>Suivre ma commande</h2></div>
    <div class="apropos">
      <p>Entrez votre numéro de commande (ex. CMD-XXXX). Nous ouvrons WhatsApp pour que la boutique vous réponde avec l'état de votre commande.</p>
      <form class="form" id="formSuivi">
        <label>Numéro de commande <input name="num" required placeholder="CMD-XXXX" value="${esc(mes[0]?.id || "")}" autocapitalize="characters"></label>
        <button class="btn btn-whatsapp" type="submit">Demander l'état sur WhatsApp</button>
      </form>
      ${mes.length ? `<h3>Mes dernières commandes sur cet appareil</h3>
        <ul class="liste-simple">${mes.map((c) => `<li><strong>${esc(c.id)}</strong> — ${new Date(c.date).toLocaleDateString("fr-FR")} — ${fcfa(c.total)}</li>`).join("")}</ul>` : ""}
    </div>`;
  document.getElementById("formSuivi").addEventListener("submit", (e) => {
    e.preventDefault();
    const num = new FormData(e.target).get("num").toString().trim().toUpperCase();
    const msg = `Bonjour DAROU SALAM BUSINESS, pouvez-vous me donner l'état de ma commande ${num} ?`;
    window.open(`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
  });
}

/* ---------------- Admin ---------------- */

/** Étiquette d'alerte de stock pour le tableau admin. */
function etiquetteStock(p) {
  if (p.stock <= 0) return '<span class="badge-admin epuise">Épuisé</span>';
  if (p.stock <= SEUIL_STOCK_ADMIN) return '<span class="badge-admin faible">Stock faible</span>';
  return "";
}

let rechercheAdmin = ""; // terme de recherche conservé entre deux affichages

/**
 * Affiche une erreur d'une action de l'admin (message en français).
 * Si l'accès est refusé (session expirée), on revient à l'écran de connexion.
 */
function erreurAdmin(err) {
  console.error(err);
  alert(messageErreur(err));
  pageAdmin();   // réaffiche tout (ou le formulaire de connexion si la session a expiré)
}

/**
 * Espace gérante.
 *  - rapide: true  -> réaffiche seulement avec les données déjà en mémoire (après une modification)
 *  - sinon         -> vérifie la connexion + recharge le catalogue complet depuis Supabase
 */
async function pageAdmin({ ouvrirAjout = false, surligner = null, rapide = false } = {}) {
  const jeton = jetonNavigation;
  const perime = () => jeton !== jetonNavigation;   // la gérante a changé de page pendant le chargement
  let email = emailAdmin;

  if (!rapide) {
    app.innerHTML = '<p class="vide">Chargement de l\'espace gérante…</p>';
    try {
      // 1) Il faut être connecté (sinon : formulaire de connexion)
      const session = await sessionCourante();
      if (perime()) return;
      if (!session) { emailAdmin = ""; return pageConnexionAdmin(); }
      email = emailAdmin = session.user.email;
      // 2) Le compte doit être déclaré administrateur (table admin_users)
      const admin = await estAdmin();
      if (perime()) return;
      if (!admin) return pageAccesRefuse(email);
      // 3) Catalogue complet (produits masqués inclus : la base les donne à l'admin)
      await chargerCatalogue();
      if (perime()) return;
    } catch (err) {
      if (perime()) return;
      return pageErreurAdmin(err);
    }
  }

  const produits = getProducts();
  const commandes = getOrders();
  const ca = commandes.reduce((s, c) => s + (c.total || 0), 0);
  const ruptures = produits.filter((p) => p.stock <= 0).length;

  app.innerHTML = `
    <div class="section-titre" style="margin-top:8px"><h2>Espace gérante</h2></div>
    <p class="admin-note" style="text-align:center">Connectée : <strong>${esc(email)}</strong></p>
    <details class="bloc-ajout" id="blocAjout" ${ouvrirAjout || window.matchMedia("(min-width: 700px)").matches ? "open" : ""}>
      <summary>➕ Ajouter un produit</summary>
      <div class="contenu" id="zoneForm"></div>
    </details>

    <div class="stat-grid">
      <div class="stat">Produits<strong>${produits.length}</strong></div>
      <div class="stat">Commandes<strong>${commandes.length}</strong></div>
      <div class="stat">Chiffre d'affaires<strong style="font-size:1.1rem">${fcfa(ca)}</strong></div>
      <div class="stat">Ruptures<strong>${ruptures}</strong></div>
    </div>

    ${(() => {
      const alertes = produits.filter((p) => p.stock <= SEUIL_STOCK_ADMIN).sort((a, b) => a.stock - b.stock);
      return alertes.length ? `
        <div class="alerte-stock"><strong>⚠️ Stock à surveiller (${alertes.length})</strong>
          <ul>${alertes.map((p) => `<li><a href="#/admin" data-modifier-alerte="${p.id}">${esc(p.nom)}</a> — ${p.stock <= 0 ? "épuisé" : `${p.stock} restant${p.stock > 1 ? "s" : ""}`}</li>`).join("")}</ul>
        </div>` : "";
    })()}

    <div class="admin-barre">
      <button class="btn btn-sec btn-petit" id="changerMdp">Changer le mot de passe</button>
      <button class="btn btn-sec btn-petit" id="deconnexion">Se déconnecter</button>
      <input type="file" id="fichierPhoto" accept="image/*" hidden>
    </div>
    <p class="admin-note"><strong>En ligne :</strong> chaque modification est enregistrée directement et visible tout de suite par les clientes. Il n'y a rien à publier.</p>

    <div id="zoneForm"></div>

    <h3>Produits</h3>
    <div class="barre-recherche"><input type="search" id="rechercheProduit" placeholder="🔍 Rechercher un produit ou une catégorie…" value="${esc(rechercheAdmin)}" aria-label="Rechercher un produit"></div>
    <div class="table-wrap"><table>
      <thead><tr><th>Photo</th><th>Nom</th><th>Catégorie</th><th>Prix</th><th>Stock</th><th>Visible</th><th>Actions</th></tr></thead>
      <tbody>
      ${produits.map((p) => `
        <tr id="ligne-${p.id}" class="${p.id === surligner ? "ligne-nouvelle" : ""}" data-recherche="${esc((p.nom + " " + p.categorie).toLowerCase())}">
          <td><div class="cellule-photo">
            <img class="mini" src="${esc(p.image || IMAGE_SECOURS)}" alt="">
            <button class="btn-photo" type="button" data-photo="${p.id}" aria-label="Changer l'image de ${esc(p.nom)}">📷 Changer</button>
          </div></td>
          <td>${esc(p.nom)}</td><td>${esc(p.categorie)}</td>
          <td><input type="number" min="0" step="1" value="${p.prix}" data-prix="${p.id}" aria-label="Prix de ${esc(p.nom)} (FCFA)" style="width:96px;padding:6px;border:1px solid var(--gris-bord);border-radius:8px"></td>
          <td><input type="number" min="0" value="${p.stock}" data-stock="${p.id}" aria-label="Stock de ${esc(p.nom)}" style="width:72px;padding:6px;border:1px solid var(--gris-bord);border-radius:8px">${etiquetteStock(p)}</td>
          <td><input type="checkbox" data-actif="${p.id}" ${p.actif ? "checked" : ""} aria-label="Visible"></td>
          <td class="actions-cell">
            <button class="btn btn-sec btn-petit" data-edit="${p.id}">Modifier</button>
            <button class="btn btn-danger btn-petit" data-del="${p.id}">Supprimer</button>
          </td>
        </tr>`).join("")}
      </tbody>
    </table></div>
    <p class="vide" id="aucunResultat" hidden>Aucun produit ne correspond à votre recherche.</p>

    <h3 style="margin-top:32px">Commandes passées sur ce navigateur</h3>
    <p class="admin-note">Cette liste ne montre que les commandes faites depuis cet appareil. Les vraies commandes de vos clientes arrivent sur WhatsApp (et dans votre Google Sheet si vous l'avez branché).</p>
    ${commandes.length ? `
    <div class="table-wrap"><table>
      <thead><tr><th>N°</th><th>Date</th><th>Client</th><th>Articles</th><th>Total</th><th>Statut</th></tr></thead>
      <tbody>
      ${commandes.map((c) => `
        <tr>
          <td>${esc(c.id)}</td>
          <td>${new Date(c.date).toLocaleDateString("fr-FR")}</td>
          <td>${esc(c.client?.nom)}<br><small>${esc(c.client?.tel)}<br>${esc(c.client?.adresse)}</small></td>
          <td>${(c.lignes || []).map((l) => `${esc(l.nom)} × ${Number(l.qte)}`).join("<br>")}</td>
          <td>${fcfa(c.total)}</td>
          <td>
            <select data-statut="${esc(c.id)}" style="padding:6px;border-radius:8px;border:1px solid var(--gris-bord)">
              ${["Nouvelle", "Confirmée", "Livrée", "Annulée"].map((s) => `<option ${c.statut === s ? "selected" : ""}>${s}</option>`).join("")}
            </select>
          </td>
        </tr>`).join("")}
      </tbody>
    </table></div>
    <div class="admin-barre" style="margin-top:12px"><button class="btn btn-danger btn-petit" id="viderCommandes">Effacer l'historique des commandes de ce navigateur</button></div>`
    : '<p class="vide">Aucune commande pour le moment.</p>'}`;

  // --- Prix, stock et visibilité directement dans le tableau (enregistrés dans Supabase) ---
  app.querySelectorAll("[data-prix]").forEach((i) => i.addEventListener("change", async () => {
    const id = Number(i.dataset.prix);
    const p = trouver(id);
    const prix = parseInt(i.value, 10);
    if (!Number.isInteger(prix) || prix < 0) { toast("Prix invalide"); return pageAdmin({ rapide: true }); }
    if (p.prixAncien && prix >= p.prixAncien) {
      alert("Le prix doit rester inférieur à l'ancien prix (" + fcfa(p.prixAncien) + "). Modifiez le produit pour changer la promotion.");
      return pageAdmin({ rapide: true });
    }
    i.disabled = true;
    try { await changerPrix(id, prix); toast("Prix mis à jour ✓"); pageAdmin({ rapide: true }); }
    catch (err) { erreurAdmin(err); }
  }));
  app.querySelectorAll("[data-stock]").forEach((i) => i.addEventListener("change", async () => {
    const stock = Math.max(0, parseInt(i.value, 10) || 0);
    i.disabled = true;
    try { await changerStock(Number(i.dataset.stock), stock); toast("Stock mis à jour ✓"); pageAdmin({ rapide: true }); }
    catch (err) { erreurAdmin(err); }
  }));
  app.querySelectorAll("[data-actif]").forEach((i) => i.addEventListener("change", async () => {
    i.disabled = true;
    try { await changerVisibilite(Number(i.dataset.actif), i.checked); toast("Visibilité mise à jour ✓"); i.disabled = false; }
    catch (err) { erreurAdmin(err); }
  }));
  app.querySelectorAll("[data-statut]").forEach((s) => s.addEventListener("change", () => {
    const liste = getOrders(); liste.find((c) => c.id === s.dataset.statut).statut = s.value; saveOrders(liste); toast("Statut mis à jour");
  }));
  app.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => {
    const bloc = document.getElementById("blocAjout");
    bloc.open = true;
    formulaireProduit(trouver(b.dataset.edit));
    bloc.scrollIntoView({ behavior: "smooth", block: "start" });
  }));
  app.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => {
    const p = trouver(b.dataset.del);
    if (!confirm(`Supprimer « ${p.nom} » définitivement ?`)) return;
    b.disabled = true;
    try { await supprimerProduit(p.id); toast("Produit supprimé"); pageAdmin({ rapide: true }); }
    catch (err) { erreurAdmin(err); }
  }));

  // Bouton « Changer » : choisir une nouvelle photo, envoyée tout de suite dans Supabase Storage
  const champPhoto = document.getElementById("fichierPhoto");
  let produitPhoto = null;
  app.querySelectorAll("[data-photo]").forEach((b) => (b.onclick = () => { produitPhoto = Number(b.dataset.photo); champPhoto.value = ""; champPhoto.click(); }));
  champPhoto.onchange = async () => {
    const f = champPhoto.files[0]; if (!f || produitPhoto == null) return;
    if (!f.type.startsWith("image/")) return alert("Choisissez un fichier image (JPG, PNG…).");
    if (f.size > 10 * 1024 * 1024) return alert("Image trop lourde (10 Mo maximum).");
    const id = produitPhoto;
    const ancienneUrl = trouver(id).image;
    let nouvelleUrl = "";
    try {
      toast("Envoi de la photo…");
      nouvelleUrl = await televerserImage(await compresserImage(f));
      await modifierProduit(id, { image: nouvelleUrl });
      await supprimerImages([ancienneUrl]);   // l'ancienne photo n'est plus utilisée
      toast("Image mise à jour ✓");
      pageAdmin({ rapide: true, surligner: id });
    } catch (err) {
      if (nouvelleUrl) await supprimerImages([nouvelleUrl]);
      erreurAdmin(err);
    }
  };

  // Recherche instantanée dans le tableau des produits
  const champRecherche = document.getElementById("rechercheProduit");
  function filtrerTableau() {
    const terme = champRecherche.value.trim().toLowerCase();
    rechercheAdmin = champRecherche.value;
    let trouves = 0;
    app.querySelectorAll("tr[data-recherche]").forEach((tr) => {
      const ok = tr.dataset.recherche.includes(terme);
      tr.hidden = !ok; if (ok) trouves++;
    });
    document.getElementById("aucunResultat").hidden = trouves > 0;
  }
  champRecherche.addEventListener("input", filtrerTableau);
  filtrerTableau();

  // Formulaire d'ajout (toujours prêt) puis positionnement après un enregistrement
  formulaireProduit(null);
  if (ouvrirAjout) {
    document.getElementById("blocAjout").scrollIntoView({ behavior: "smooth", block: "start" });
    document.querySelector("#formProduit [name=nom]").focus({ preventScroll: true });
  } else if (surligner != null) {
    document.getElementById("ligne-" + surligner)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  document.getElementById("deconnexion").onclick = async () => {
    try { await deconnecter(); } catch (err) { console.error(err); }
    emailAdmin = "";
    location.hash = "#/";
    toast("Vous êtes déconnectée");
  };
  app.querySelectorAll("[data-modifier-alerte]").forEach((a) => (a.onclick = (ev) => {
    ev.preventDefault();
    const prod = trouver(a.dataset.modifierAlerte);
    if (prod) { document.getElementById("blocAjout").open = true; formulaireProduit(prod); document.getElementById("blocAjout").scrollIntoView({ behavior: "smooth" }); }
  }));

  // Changer le mot de passe (Supabase Auth)
  document.getElementById("changerMdp").onclick = () => {
    const zone = document.getElementById("zoneForm");
    zone.innerHTML = `
      <div class="carte-bloc" style="max-width:420px;margin-bottom:22px">
        <h3>Changer le mot de passe</h3>
        <form class="form" id="formMdp">
          <label>Mot de passe actuel <input type="password" name="actuel" required autocomplete="current-password"></label>
          <label>Nouveau mot de passe (6 caractères minimum) <input type="password" name="nouveau" required minlength="6" autocomplete="new-password"></label>
          <label>Confirmer le nouveau mot de passe <input type="password" name="confirmation" required minlength="6" autocomplete="new-password"></label>
          <p class="admin-note" id="erreurMdp" style="color:var(--rouge)"></p>
          <div class="admin-barre" style="margin:0">
            <button class="btn btn-petit" type="submit">Enregistrer</button>
            <button class="btn btn-sec btn-petit" type="button" id="annulerMdp">Annuler</button>
          </div>
        </form>
      </div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
    document.getElementById("annulerMdp").onclick = () => { zone.innerHTML = ""; formulaireProduit(null); };
    document.getElementById("formMdp").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target, err = document.getElementById("erreurMdp");
      if (f.nouveau.value.length < 6) return (err.textContent = "Le nouveau mot de passe doit contenir au moins 6 caractères.");
      if (f.nouveau.value !== f.confirmation.value) return (err.textContent = "Les deux mots de passe ne correspondent pas.");
      const bouton = f.querySelector('button[type="submit"]');
      bouton.disabled = true;
      try {
        await changerMotDePasse(email, f.actuel.value, f.nouveau.value);
        toast("Mot de passe modifié ✓");
        pageAdmin({ rapide: true });
      } catch (e2) {
        err.textContent = messageErreur(e2);
        bouton.disabled = false;
      }
    });
  };

  // Historique local des commandes (ce navigateur seulement) : action avec confirmation
  const btnVider = document.getElementById("viderCommandes");
  if (btnVider) btnVider.onclick = () => {
    if (!confirm("Effacer l'historique des commandes enregistré sur ce navigateur ?\n\nLe catalogue en ligne n'est PAS touché.")) return;
    saveOrders([]);
    toast("Historique effacé");
    pageAdmin({ rapide: true });
  };
}

/** Écran de connexion de l'espace gérante (Supabase Auth : email + mot de passe). */
function pageConnexionAdmin() {
  app.innerHTML = `
    <div class="section-titre" style="margin-top:8px"><h2>Espace gérante</h2></div>
    <div class="carte-bloc" style="max-width:420px;margin:0 auto">
      <form class="form" id="formLogin">
        <label>Adresse e-mail <input type="email" id="emailLogin" required autocomplete="username"></label>
        <label>Mot de passe <input type="password" id="mdp" required autocomplete="current-password"></label>
        <button class="btn" type="submit">Se connecter</button>
        <p class="admin-note" id="erreurLogin" style="color:var(--rouge)" role="alert"></p>
      </form>
    </div>`;
  document.getElementById("emailLogin").focus();
  document.getElementById("formLogin").addEventListener("submit", async (e) => {
    e.preventDefault();
    const bouton = e.target.querySelector('button[type="submit"]');
    const erreur = document.getElementById("erreurLogin");
    erreur.textContent = "";
    bouton.disabled = true; bouton.textContent = "Connexion…";
    try {
      await connecter(document.getElementById("emailLogin").value, document.getElementById("mdp").value);
      pageAdmin();   // vérifie les droits admin et affiche l'espace gérante
    } catch (err) {
      erreur.textContent = messageErreur(err);
      bouton.disabled = false; bouton.textContent = "Se connecter";
    }
  });
}

/** Compte connecté mais non déclaré administrateur. */
function pageAccesRefuse(email) {
  app.innerHTML = `
    <div class="section-titre" style="margin-top:8px"><h2>Espace gérante</h2></div>
    <div class="avertissement"><strong>Accès refusé.</strong><br>Le compte <strong>${esc(email)}</strong> n'est pas autorisé à gérer la boutique.
      <br><small>Si c'est votre compte, déclarez-le comme administrateur (fichier supabase/02_declarer_admin.sql).</small></div>
    <p style="text-align:center"><button class="btn btn-sec" id="quitter">Se déconnecter</button></p>`;
  document.getElementById("quitter").onclick = async () => {
    try { await deconnecter(); } catch (e) { console.error(e); }
    pageConnexionAdmin();
  };
}

/** Erreur de chargement de l'espace gérante (réseau, base…). */
function pageErreurAdmin(err) {
  console.error(err);
  app.innerHTML = `
    <div class="section-titre" style="margin-top:8px"><h2>Espace gérante</h2></div>
    <div class="avertissement"><strong>Impossible de charger l'espace gérante.</strong><br>${esc(messageErreur(err))}</div>
    <p style="text-align:center"><button class="btn" id="reessayer">Réessayer</button></p>`;
  document.getElementById("reessayer").onclick = () => pageAdmin();
}

/**
 * Réduit une photo (1200 px de large max, JPEG) avant l'envoi : le site reste rapide
 * et les photos prises avec un téléphone (plusieurs Mo) ne pèsent plus que ~150 Ko.
 * Retourne un Blob (fichier image) prêt à être envoyé dans Supabase Storage.
 */
function compresserImage(fichier, largeurMax = 1200, qualite = 0.82) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(fichier);
    const img = new Image();
    img.onload = () => {
      const ratio = Math.min(1, largeurMax / img.width);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * ratio));
      canvas.height = Math.max(1, Math.round(img.height * ratio));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff"; // fond blanc pour les PNG transparents
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Compression impossible"))), "image/jpeg", qualite);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Image illisible")); };
    img.src = url;
  });
}

/**
 * Formulaire d'ajout (p = null) ou de modification d'un produit.
 * Il s'affiche dans la section « Ajouter un produit » de l'espace gérante.
 *
 * Photos : choisies sur l'appareil, réduites, puis envoyées dans Supabase Storage au moment
 * de « Enregistrer ». L'adresse (URL) de la photo est enregistrée dans le produit.
 */
function formulaireProduit(p) {
  const modif = Boolean(p);
  const categories = [...new Set(getProducts().map((x) => x.categorie).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "fr"));
  const zone = document.getElementById("zoneForm");
  document.querySelector("#blocAjout > summary").textContent = modif ? `✏️ Modifier : ${p.nom}` : "➕ Ajouter un produit";

  // Photo principale : fichier choisi (pas encore envoyé) OU photo déjà en ligne OU lien saisi
  let photoFichier = null;                 // Blob réduit, en attente d'envoi
  let photoApercu = "";                    // adresse locale (blob:) pour l'aperçu
  const photoActuelle = modif ? (p.image || "") : "";                       // photo déjà enregistrée
  const lienInitial = modif && photoActuelle && !estImageDuBucket(photoActuelle) ? photoActuelle : "";
  // Autres photos : { url } = déjà en ligne ; { blob, apercu } = nouvelle, à envoyer
  let autresPhotos = modif ? (p.images || []).map((url) => ({ url, apercu: url })) : [];
  const MAX_DESC = 400;

  zone.innerHTML = `
    <div class="ajout-grille">
      <form class="form" id="formProduit" novalidate>
        <label><span>Nom du produit <span class="req">*</span></span>
          <input name="nom" maxlength="80" autocomplete="off" placeholder="Ex. Vase doré en céramique" value="${esc(p?.nom)}">
          <small class="erreur-champ" data-err="nom"></small>
        </label>

        <label><span>Catégorie <span class="req">*</span></span>
          <select name="categorie">
            <option value="">— Choisir une catégorie —</option>
            ${categories.map((c) => `<option value="${esc(c)}" ${p?.categorie === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
            <option value="__nouvelle__">➕ Nouvelle catégorie…</option>
          </select>
          <input name="nouvelleCategorie" maxlength="50" placeholder="Nom de la nouvelle catégorie" hidden>
          <small class="erreur-champ" data-err="categorie"></small>
        </label>

        <label><span>Prix (FCFA) <span class="req">*</span></span>
          <input name="prix" type="number" inputmode="numeric" min="0" step="1" placeholder="Ex. 18500" value="${p?.prix ?? ""}">
          <small class="erreur-champ" data-err="prix"></small>
        </label>

        <label><span>Ancien prix en FCFA (promotion, facultatif)</span>
          <input name="prixAncien" type="number" inputmode="numeric" min="0" step="1" placeholder="Laisser vide s'il n'y a pas de promotion" value="${p?.prixAncien ?? ""}">
          <small class="admin-note">Doit être supérieur au prix actuel : le produit apparaît alors dans « Promotions ».</small>
          <small class="erreur-champ" data-err="prixAncien"></small>
        </label>

        <label><span>Quantité en stock <span class="req">*</span></span>
          <input name="stock" type="number" inputmode="numeric" min="0" step="1" placeholder="Ex. 10" value="${p?.stock ?? ""}">
          <small class="erreur-champ" data-err="stock"></small>
        </label>

        <label>Description (facultative)
          <textarea name="description" rows="3" maxlength="${MAX_DESC}" placeholder="Matière, dimensions, utilisation…">${esc(p?.description)}</textarea>
          <span class="compteur" id="compteur">0 / ${MAX_DESC}</span>
        </label>

        <label>Photo du produit
          <input type="file" name="photo" accept="image/*">
          <small class="admin-note">Réduite automatiquement, puis hébergée en ligne (Supabase) au moment de l'enregistrement.</small>
          <small class="erreur-champ" data-err="photo"></small>
        </label>
        <p class="ou">— ou —</p>
        <label>Lien ou chemin de l'image
          <input name="lienImage" placeholder="https://… ou images/mon-produit.jpg" value="${esc(lienInitial)}">
        </label>

        <label>Autres photos du produit (facultatif)
          <input type="file" name="photos" accept="image/*" multiple>
          <small class="admin-note">Elles s'affichent en petites vignettes sur la fiche produit.</small>
        </label>
        <div class="vignettes-admin" id="vignettes"></div>

        <label>Tailles ou couleurs (facultatif)
          <input name="options" maxlength="200" placeholder="Ex. S, M, L, XL — ou — Noir, Rouge, Doré" value="${esc((p?.options || []).join(", "))}">
          <small class="admin-note">Séparez par des virgules. La cliente choisit avant d'ajouter au panier.</small>
        </label>

        <label style="display:flex;gap:8px;align-items:center">
          <input type="checkbox" name="actif" style="width:auto" ${p?.actif !== false ? "checked" : ""}> Visible dans la boutique
        </label>

        <p class="erreur-form" id="erreurForm" role="alert" hidden></p>
        <div class="actions-cell">
          <button class="btn" type="submit" data-mode="simple">${modif ? "Enregistrer les modifications" : "Enregistrer le produit"}</button>
          ${modif ? "" : '<button class="btn btn-sec" type="submit" data-mode="autre">Enregistrer et en ajouter un autre</button>'}
          <button class="btn btn-sec" type="button" id="annuler">Annuler</button>
        </div>
      </form>

      <aside class="apercu-zone" aria-label="Aperçu de la carte produit">
        <h4>Aperçu côté client</h4>
        <article class="card">
          <div class="card-img"><img id="apImg" alt=""><span id="apBadge" style="display:contents"></span></div>
          <div class="card-body">
            <span class="card-cat" id="apCat"></span>
            <h3 class="card-nom" id="apNom"></h3>
            <span class="prix" id="apPrix"></span>
          </div>
        </article>
        <p class="admin-note" id="apMasque" hidden>Produit masqué : il n'apparaîtra pas dans la boutique.</p>
      </aside>
    </div>`;

  const form = document.getElementById("formProduit");
  const apercu = {
    img: document.getElementById("apImg"), badge: document.getElementById("apBadge"),
    cat: document.getElementById("apCat"), nom: document.getElementById("apNom"),
    prix: document.getElementById("apPrix"), masque: document.getElementById("apMasque"),
  };

  const categorieChoisie = () => (form.categorie.value === "__nouvelle__" ? form.nouvelleCategorie.value.trim() : form.categorie.value);

  /** Met à jour la carte d'aperçu et le compteur de caractères. */
  function majApercu() {
    const stock = parseInt(form.stock.value, 10);
    const fictif = { stock: Number.isFinite(stock) ? stock : 1 };
    const src = photoApercu || form.lienImage.value.trim() || photoActuelle || IMAGE_SECOURS;
    if (apercu.img.getAttribute("src") !== src) { delete apercu.img.dataset.secours; apercu.img.src = src; }
    apercu.badge.innerHTML = badgeStock(fictif);
    apercu.cat.textContent = categorieChoisie() || "Catégorie";
    apercu.nom.textContent = form.nom.value.trim() || "Nom du produit";
    apercu.prix.textContent = fcfa(form.prix.value);
    apercu.masque.hidden = form.actif.checked;
    document.getElementById("compteur").textContent = `${form.description.value.length} / ${MAX_DESC}`;
  }

  /** Affiche (ou efface) le message d'erreur d'un champ. */
  function message(champ, texte, controle) {
    form.querySelector(`[data-err="${champ}"]`).textContent = texte;
    if (controle) { if (texte) controle.setAttribute("aria-invalid", "true"); else controle.removeAttribute("aria-invalid"); }
  }

  const entierPositif = (txt) => txt.trim() !== "" && Number.isInteger(Number(txt)) && Number(txt) >= 0;

  /** Valide le formulaire : retourne les données (sans les photos) ou null (focus sur le 1er champ en erreur). */
  function valider() {
    let premier = null;
    const verifier = (champ, texte, controle) => { message(champ, texte, controle); if (texte && !premier) premier = controle; };

    const nom = form.nom.value.trim();
    verifier("nom", !nom ? "Le nom est obligatoire." : nom.length < 2 ? "Au moins 2 caractères." : "", form.nom);

    const nouvelle = form.categorie.value === "__nouvelle__";
    const cat = categorieChoisie();
    verifier("categorie", cat ? "" : (nouvelle ? "Saisissez le nom de la catégorie." : "Choisissez une catégorie."),
      nouvelle ? form.nouvelleCategorie : form.categorie);

    verifier("prix", form.prix.value.trim() === "" ? "Le prix est obligatoire."
      : entierPositif(form.prix.value) ? "" : "Entrez un nombre entier supérieur ou égal à 0.", form.prix);
    verifier("stock", form.stock.value.trim() === "" ? "La quantité est obligatoire."
      : entierPositif(form.stock.value) ? "" : "Entrez un nombre entier supérieur ou égal à 0.", form.stock);

    const ancien = form.prixAncien.value.trim();
    verifier("prixAncien", ancien === "" ? "" : !entierPositif(ancien) ? "Entrez un nombre entier."
      : Number(ancien) <= Number(form.prix.value) ? "L'ancien prix doit être supérieur au prix actuel." : "", form.prixAncien);

    if (premier) { premier.focus(); return null; }
    return {
      nom, categorie: cat, prix: Number(form.prix.value), stock: Number(form.stock.value),
      prixAncien: ancien === "" ? undefined : Number(ancien),
      description: form.description.value.trim(),
      options: form.options.value.split(",").map((o) => o.trim()).filter(Boolean),
      actif: form.actif.checked,
    };
  }

  // --- Interactions ---
  form.addEventListener("input", majApercu);
  form.addEventListener("change", majApercu);
  form.categorie.addEventListener("change", () => {
    const nouvelle = form.categorie.value === "__nouvelle__";
    form.nouvelleCategorie.hidden = !nouvelle;
    if (nouvelle) form.nouvelleCategorie.focus();
    message("categorie", "", form.categorie);
  });
  form.nom.addEventListener("input", () => message("nom", "", form.nom));
  form.prix.addEventListener("input", () => message("prix", "", form.prix));
  form.stock.addEventListener("input", () => message("stock", "", form.stock));

  // Photo principale -> réduction -> aperçu (l'envoi dans Supabase se fait à l'enregistrement)
  form.photo.addEventListener("change", async () => {
    const f = form.photo.files[0];
    message("photo", "");
    if (!f) return;
    if (!f.type.startsWith("image/")) { message("photo", "Choisissez un fichier image."); form.photo.value = ""; return; }
    if (f.size > 10 * 1024 * 1024) { message("photo", "Image trop lourde (10 Mo maximum)."); form.photo.value = ""; return; }
    try {
      photoFichier = await compresserImage(f);
      if (photoApercu) URL.revokeObjectURL(photoApercu);
      photoApercu = URL.createObjectURL(photoFichier);
      form.lienImage.value = "";
      toast("Photo prête ✓ (envoyée à l'enregistrement)");
    } catch (err) {
      message("photo", "Impossible de lire cette image."); form.photo.value = "";
    }
    majApercu();
  });
  // Saisir un lien remplace la photo choisie
  form.lienImage.addEventListener("input", () => {
    if (form.lienImage.value.trim()) { photoFichier = null; photoApercu = ""; form.photo.value = ""; }
  });

  // Photos supplémentaires : réduction puis vignettes avec bouton « retirer »
  const zoneVignettes = document.getElementById("vignettes");
  const dessinerVignettes = () => {
    zoneVignettes.innerHTML = autresPhotos.map((ph, i) => `<span class="vignette-admin"><img src="${esc(ph.apercu)}" alt=""><button type="button" data-retirer="${i}" aria-label="Retirer cette photo">×</button></span>`).join("");
    zoneVignettes.querySelectorAll("[data-retirer]").forEach((b) => (b.onclick = () => { autresPhotos.splice(Number(b.dataset.retirer), 1); dessinerVignettes(); }));
  };
  dessinerVignettes();
  form.photos.addEventListener("change", async () => {
    for (const f of form.photos.files) {
      if (!f.type.startsWith("image/") || f.size > 10 * 1024 * 1024) continue;
      try { const blob = await compresserImage(f); autresPhotos.push({ blob, apercu: URL.createObjectURL(blob) }); }
      catch (err) { /* image illisible : ignorée */ }
    }
    form.photos.value = "";
    dessinerVignettes();
    toast("Photos ajoutées ✓");
  });

  document.getElementById("annuler").onclick = () => pageAdmin({ rapide: true });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const erreurForm = document.getElementById("erreurForm");
    erreurForm.hidden = true;
    const donnees = valider();
    if (!donnees) return;

    const mode = e.submitter?.dataset.mode;
    const boutons = form.querySelectorAll('button[type="submit"]');
    boutons.forEach((b) => { b.disabled = true; });
    const envoyees = [];   // photos envoyées pendant cet enregistrement (retirées si la suite échoue)
    try {
      // 1) Photo principale : nouveau fichier -> Storage ; sinon lien saisi ; sinon photo déjà en ligne
      const lien = form.lienImage.value.trim();
      if (photoFichier) { donnees.image = await televerserImage(photoFichier); envoyees.push(donnees.image); }
      else if (lien) donnees.image = lien;
      else if (lienInitial) donnees.image = "";          // lien effacé volontairement
      else donnees.image = photoActuelle;                // on garde la photo déjà en ligne

      // 2) Autres photos : on envoie les nouvelles, on garde les anciennes
      donnees.images = [];
      for (const ph of autresPhotos) {
        if (ph.blob) { const url = await televerserImage(ph.blob); envoyees.push(url); donnees.images.push(url); }
        else donnees.images.push(ph.url);
      }

      // 3) Enregistrement dans la table products
      const enregistre = modif ? await modifierProduit(p.id, donnees) : await ajouterProduit(donnees);

      // 4) Ménage : photos remplacées ou retirées (seulement celles hébergées dans notre bucket)
      if (modif) {
        const gardees = new Set([enregistre.image, ...enregistre.images]);
        await supprimerImages([p.image, ...(p.images || [])].filter((u) => u && !gardees.has(u)));
      }
      rechercheAdmin = "";
      toast(modif ? "Modifications enregistrées ✓" : "Produit ajouté ✓");
      pageAdmin({ rapide: true, ouvrirAjout: mode === "autre", surligner: enregistre.id });
    } catch (err) {
      console.error(err);
      await supprimerImages(envoyees);   // on ne laisse pas de photos orphelines
      erreurForm.textContent = "Enregistrement impossible : " + messageErreur(err);
      erreurForm.hidden = false;
      boutons.forEach((b) => { b.disabled = false; });
      if (err?.code === "ACCES_REFUSE") pageAdmin();
    }
  });

  majApercu();
  if (modif) form.nom.focus({ preventScroll: true });
}

/* ---------------- Routeur ---------------- */

// Pages qui n'ont pas besoin du catalogue : elles s'affichent même si Supabase est injoignable
const PAGES_SANS_CATALOGUE = new Set(["a-propos", "contact", "suivi", "confidentialite", "cgv", "admin"]);

/** Message clair (avec bouton « Réessayer ») quand le catalogue ne peut pas être chargé. */
function afficherErreurCatalogue(err) {
  console.error(err);
  app.innerHTML = `<div class="avertissement"><strong>Impossible de charger les produits pour le moment.</strong><br>
    ${esc(messageErreur(err))}<br><small>Si le problème continue, écrivez-nous sur WhatsApp.</small></div>
    <p style="text-align:center"><button class="btn" id="reessayerCatalogue">Réessayer</button></p>`;
  document.getElementById("reessayerCatalogue").onclick = () => router();
}

async function router() {
  const jeton = ++jetonNavigation;
  const [chemin, requete = ""] = (location.hash.slice(1) || "/").split("?");
  const params = new URLSearchParams(requete);
  const [, page = "", arg] = chemin.split("/");
  const routes = { "": ["accueil", () => pageAccueil()], boutique: ["boutique", () => pageBoutique(params)],
    produit: ["boutique", () => pageProduit(arg)], panier: ["panier", () => pagePanier()], admin: ["admin", () => pageAdmin()],
    promotions: ["promotions", () => pageBoutique(params, true)], contact: ["contact", () => pageContact()],
    "a-propos": ["a-propos", () => pageAPropos()], suivi: ["suivi", () => pageSuivi()],
    confidentialite: ["", () => pageLegale("confidentialite")], cgv: ["", () => pageLegale("cgv")] };
  const [nav, rendu] = routes[page] || routes[""];
  // L'accueil gère lui-même sa largeur (bannière pleine largeur) ; les autres pages sont centrées.
  app.classList.toggle("container", nav !== "accueil");
  app.classList.toggle("accueil", nav === "accueil");
  const TITRES = { "": "Téléphones, accessoires et parfums", boutique: "La boutique", promotions: "Promotions", panier: "Mon panier", contact: "Contact",
    "a-propos": "À propos", suivi: "Suivre ma commande", confidentialite: "Politique de confidentialité", cgv: "Conditions générales de vente", admin: "Espace gérante" };
  document.title = `${TITRES[page] ? (page === "" ? "DAROU SALAM BUSINESS — " + TITRES[page] : TITRES[page] + " — DAROU SALAM BUSINESS") : "DAROU SALAM BUSINESS"}`;
  // Les pages boutique ont besoin du catalogue : on le charge (ou le rafraîchit s'il est ancien)
  if (!PAGES_SANS_CATALOGUE.has(page)) {
    if (!catalogueCharge()) app.innerHTML = '<p class="vide">Chargement des produits…</p>';
    try { await assurerCatalogue(); }
    catch (err) { if (jeton === jetonNavigation) afficherErreurCatalogue(err); return; }
    if (jeton !== jetonNavigation) return;   // la visiteuse est déjà sur une autre page
  }
  rendu();
  document.querySelectorAll("[data-route]").forEach((a) => a.classList.toggle("actif", a.dataset.route === nav));
  document.getElementById("nav").classList.remove("ouvert");
  document.getElementById("menuToggle").setAttribute("aria-expanded", "false");
  window.scrollTo({ top: 0 });
}

// Clic sur « Ajouter au panier » (délégation d'événements)
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-add]");
  if (b) {
    const prod = trouver(b.dataset.add);
    if (prod?.options?.length) location.hash = `#/produit/${prod.id}`;   // il faut d'abord choisir une option
    else ajouterAuPanier(b.dataset.add, 1);
  }
  const f = e.target.closest("[data-fav]");
  if (f) basculerFavori(Number(f.dataset.fav));
});

/** Ajoute / retire un produit des favoris et met à jour tous les cœurs visibles. */
function basculerFavori(id) {
  const favs = getFavs();
  const present = favs.includes(id);
  saveFavs(present ? favs.filter((x) => x !== id) : [...favs, id]);
  document.querySelectorAll(`[data-fav="${id}"]`).forEach((btn) => {
    btn.classList.toggle("actif", !present);
    btn.setAttribute("aria-pressed", String(!present));
    btn.querySelector("svg").setAttribute("fill", present ? "none" : "currentColor");
  });
  const p = trouver(id);
  toast(present ? "Retiré des favoris" : `« ${p ? p.nom : "Produit"} » ajouté aux favoris ♥`);
}

/** Icônes des réseaux sociaux (en-tête et pied de page) + e-mail du pied de page. */
function rendreContactEtReseaux() {
  document.querySelectorAll("[data-socials]").forEach((zone) => {
    const avecNom = zone.dataset.socials === "labels";
    zone.innerHTML = SOCIALS.map((r) => {
      const svg = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${r.icone}</svg>`;
      const contenu = `${svg}${avecNom ? `<span>${r.nom}</span>` : ""}`;
      return r.url
        ? `<a class="social" href="${esc(r.url)}" target="_blank" rel="noopener" aria-label="${r.nom}" title="${r.nom}">${contenu}</a>`
        : `<span class="social inactif" aria-label="${r.nom}" title="${r.nom}">${contenu}</span>`;
    }).join("");
  });
  const mail = document.getElementById("footEmail");
  if (EMAIL_CONTACT) { mail.href = `mailto:${EMAIL_CONTACT}`; mail.textContent = EMAIL_CONTACT; mail.hidden = false; }
}

document.getElementById("menuToggle").addEventListener("click", (e) => {
  const ouvert = document.getElementById("nav").classList.toggle("ouvert");
  e.currentTarget.setAttribute("aria-expanded", String(ouvert));
});
// Recherche de l'en-tête : ouvre la boutique filtrée
document.getElementById("searchForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const champ = document.getElementById("searchInput");
  const q = champ.value.trim();
  location.hash = q ? `#/boutique?q=${encodeURIComponent(q)}` : "#/boutique";
  champ.value = "";
  champ.blur();
});
document.getElementById("annee").textContent = new Date().getFullYear();
rendreContactEtReseaux();
{
  const wa = WHATSAPP_NUMERO.replace(/\D/g, "");
  const btnWa = document.getElementById("whatsappBtn");
  if (wa) { btnWa.href = `https://wa.me/${wa}?text=${encodeURIComponent("Bonjour DAROU SALAM BUSINESS, j'ai une question.")}`; btnWa.hidden = false; }
}

/* ---------------- Statistiques et application installable ---------------- */
if (ANALYTICS_DOMAINE) {
  const sc = document.createElement("script");
  sc.defer = true; sc.dataset.domain = ANALYTICS_DOMAINE; sc.src = "https://plausible.io/js/script.js";
  document.head.appendChild(sc);
}
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

/* ---------------- Démarrage ---------------- */
(function demarrer() {
  // Configuration Supabase incorrecte (config.js non rempli, clé interdite…) : message clair, pas de page blanche
  if (erreurConfiguration) {
    app.innerHTML = `<div class="avertissement"><strong>Configuration du site incomplète.</strong><br>${esc(erreurConfiguration)}</div>`;
    return;
  }
  nettoyerAnciennesDonnees();
  majCompteurPanier();
  window.addEventListener("hashchange", router);
  // Déconnexion détectée (session expirée, autre onglet…) alors qu'on est dans l'espace gérante
  surChangementAuth((evenement) => {
    if (evenement === "SIGNED_OUT" && location.hash.startsWith("#/admin")) { emailAdmin = ""; pageAdmin(); }
  });
  router();   // affiche la page demandée (charge le catalogue si besoin)
})();
