/* ==========================================================
   auth.js — Connexion de la gérante (Supabase Auth, email + mot de passe)
   Remplace l'ancien mot de passe stocké dans le navigateur.
   ========================================================== */
import { supabase } from "./supabase-client.js";

/** Retourne la session en cours (objet avec .user.email) ou null si personne n'est connecté. */
export async function sessionCourante() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session || null;
}

/**
 * Vrai si le compte connecté est déclaré administrateur dans la table admin_users.
 * (La fonction SQL is_admin() est celle qui protège aussi les écritures.)
 */
export async function estAdmin() {
  const { data, error } = await supabase.rpc("is_admin");
  if (error) throw error;
  return data === true;
}

/** Connexion par email + mot de passe. Lève une erreur si les identifiants sont faux. */
export async function connecter(email, motDePasse) {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: motDePasse });
  if (error) throw error;
}

/** Déconnexion. */
export async function deconnecter() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

/**
 * Change le mot de passe : on revérifie d'abord l'ancien (re-connexion), puis on enregistre le nouveau.
 */
export async function changerMotDePasse(email, actuel, nouveau) {
  const { error: errActuel } = await supabase.auth.signInWithPassword({ email, password: actuel });
  if (errActuel) {
    const e = new Error("Le mot de passe actuel est incorrect.");
    e.code = "MDP_ACTUEL";
    throw e;
  }
  const { error } = await supabase.auth.updateUser({ password: nouveau });
  if (error) throw error;
}

/** Appelle `rappel(evenement)` à chaque changement de connexion (SIGNED_IN, SIGNED_OUT…). */
export function surChangementAuth(rappel) {
  supabase.auth.onAuthStateChange((evenement) => {
    // setTimeout : évite de bloquer supabase-js si le rappel refait un appel réseau.
    setTimeout(() => rappel(evenement), 0);
  });
}
