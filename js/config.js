/* ==========================================================
   config.js — Réglages de connexion à Supabase
   ==========================================================
   C'est le SEUL fichier à modifier pour brancher le site sur votre projet Supabase.

   Où trouver ces deux valeurs ?
     Supabase > votre projet > Project Settings (roue dentée) > API
       - « Project URL »                      -> SUPABASE_URL
       - clé « anon » « public »              -> SUPABASE_ANON_KEY
         (dans les projets récents, elle peut s'appeler « Publishable key » :
          c'est la même idée, utilisez celle-ci)

   ⚠️ SÉCURITÉ — très important :
     - La clé « anon / publishable » est FAIBLE et PUBLIQUE par conception : elle est visible
       par tous les visiteurs dans le code du site. Ce n'est pas un problème, car la sécurité
       est assurée par les règles RLS de la base de données.
     - Ne collez JAMAIS ici la clé « service_role » (ou « secret ») : elle donne tous les
       droits sur votre base. Le site refuse de démarrer si on le fait.
   ========================================================== */

// Adresse de votre projet, ex. "https://abcdefghijklmnop.supabase.co"
export const SUPABASE_URL = "https://oatkjouzluzqicklvfrm.supabase.co";

// Clé publique « anon » (ou « publishable »), ex. "eyJhbGciOi…" ou "sb_publishable_…"
export const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9hdGtqb3V6bHV6cWlja2x2ZnJtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4NzUyMjAsImV4cCI6MjExMTQ1MTIyMH0.HIH2lZNUcTUFHQEiImXBAY7PVPFlKSZq52ivH3DoMvE";

// Nom du bucket Storage qui contient les photos des produits (créé par supabase/01_schema.sql)
export const BUCKET_IMAGES = "product-images";
