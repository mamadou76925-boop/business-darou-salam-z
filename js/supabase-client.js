/* ==========================================================
   supabase-client.js — Création du client Supabase
   Le code de supabase-js est chargé dans index.html (balise <script> CDN) :
   il fournit la variable globale « supabase ». Ce fichier en tire UN client
   partagé par tout le site, après avoir vérifié la configuration.
   ========================================================== */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

/** Lit le rôle contenu dans une clé de type JWT (« anon », « service_role »…). */
function roleDeLaCle(cle) {
  try {
    const charge = cle.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(charge)).role || "";
  } catch (e) {
    return "";
  }
}

/** Retourne un message d'erreur si la configuration est inutilisable, sinon "". */
function verifierConfiguration() {
  if (!SUPABASE_URL || SUPABASE_URL.includes("VOTRE") || !/^https?:\/\//.test(SUPABASE_URL)) {
    return "L'adresse Supabase (SUPABASE_URL) n'est pas renseignée dans js/config.js.";
  }
  if (!SUPABASE_ANON_KEY || SUPABASE_ANON_KEY.includes("VOTRE")) {
    return "La clé publique « anon » (SUPABASE_ANON_KEY) n'est pas renseignée dans js/config.js.";
  }
  if (roleDeLaCle(SUPABASE_ANON_KEY) === "service_role" || SUPABASE_ANON_KEY.startsWith("sb_secret_")) {
    return "DANGER : vous avez collé une clé secrète (service_role) dans js/config.js. Retirez-la tout de suite et utilisez la clé « anon » / « publishable ». Pensez à régénérer la clé secrète dans Supabase.";
  }
  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    return "La bibliothèque supabase-js n'a pas pu être chargée (vérifiez votre connexion internet et la balise <script> dans index.html).";
  }
  return "";
}

/** Texte de l'erreur de configuration ("" si tout va bien). */
export const erreurConfiguration = verifierConfiguration();

/** Le client Supabase (null si la configuration est incorrecte). */
export const supabase = erreurConfiguration
  ? null
  : window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });

/**
 * Transforme une erreur technique (Supabase, réseau) en phrase simple en français.
 * À utiliser partout où l'on affiche une erreur à l'utilisatrice.
 */
export function messageErreur(err) {
  const texte = String(err?.message || err || "");
  const code = String(err?.code || "");
  if (code === "ACCES_REFUSE") return "Action refusée : votre session a peut-être expiré. Reconnectez-vous.";
  if (/invalid login credentials/i.test(texte)) return "Email ou mot de passe incorrect.";
  if (/same password|different from the old/i.test(texte)) return "Le nouveau mot de passe doit être différent de l'ancien.";
  if (/email not confirmed/i.test(texte)) return "Ce compte n'est pas encore confirmé (voir Supabase > Authentication > Users).";
  if (/rate limit|too many/i.test(texte)) return "Trop de tentatives. Patientez une minute puis réessayez.";
  if (/failed to fetch|networkerror|network request|load failed|abort|timeout|timed out/i.test(texte))
    return "Connexion impossible. Vérifiez votre connexion internet puis réessayez.";
  if (code === "42501" || /row-level security|permission denied|jwt/i.test(texte)) return "Accès refusé. Reconnectez-vous puis réessayez.";
  if (code === "23514" || /check constraint/i.test(texte)) return "Une valeur est refusée par la base (prix, ancien prix ou stock invalide).";
  if (code === "23502" || /not-null/i.test(texte)) return "Un champ obligatoire est vide.";
  if (/mime type|not supported|exceeded the maximum|too large|payload/i.test(texte)) return "Image refusée (format non pris en charge ou fichier trop lourd, 5 Mo maximum).";
  return texte || "Erreur inconnue.";
}
