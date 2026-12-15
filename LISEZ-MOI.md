# DAROU SALAM BUSINESS — guide de la gérante

> **Important — catégories** : la page d'accueil a 4 rayons (« Téléphones », « Accessoires », « Coques », « Parfums »). Quand vous ajoutez un produit, choisissez (ou créez) exactement ces noms de catégorie pour que les rayons fonctionnent. Les anciens produits de TYSHA EMPIRE encore présents dans Supabase sont à supprimer dans l'espace gérante.

## 1. Ajouter des produits et les montrer à toutes les clientes
1. Allez sur `#/admin` (lien « Espace gérante » en bas du site) et connectez-vous avec votre **e-mail et votre mot de passe** (compte créé dans Supabase).
2. Ajoutez ou modifiez vos produits (photo, prix, stock, tailles/couleurs, autres photos). Le stock et le prix se changent directement dans le tableau.
3. **C'est tout** : les modifications sont enregistrées en ligne (Supabase) et visibles tout de suite par les clientes. Il n'y a plus de « Publier le catalogue ».
4. « Changer le mot de passe » et « Se déconnecter » sont en haut du tableau.

Mise en place complète (Supabase, import de l'ancien catalogue, Cloudflare Pages, tests) : voir **GUIDE-SUPABASE-CLOUDFLARE.md**.

## 2. Régler le site (fichier `js/app.js`, tout en haut)
| Réglage | À quoi il sert |
|---|---|
| `WHATSAPP_NUMERO` | Numéro qui reçoit les commandes |
| `WAVE_NUMERO`, `ORANGE_MONEY_NUMERO` | Numéros affichés aux clientes qui paient par Wave / Orange Money |
| `ZONES_LIVRAISON` | Zones et frais de livraison — **mettez vos vrais tarifs** |
| `CODES_PROMO` | Codes de réduction, ex. `{ BIENVENUE10: 10 }` = −10 % |
| `TEMOIGNAGES` | Vrais avis de clientes (la section n'apparaît que si la liste n'est pas vide) |
| `COMMANDES_WEBHOOK_URL` | Voir §4 |
| `ANALYTICS_DOMAINE` | Statistiques de visites (Plausible), ex. `"darousalam.com"` |
| `EMAIL_CONTACT`, `SOCIALS` | E-mail et liens Facebook / Instagram / YouTube |

Les textes « Conditions générales de vente » et « Politique de confidentialité » sont des modèles : relisez-les et adaptez-les (délais de livraison, retours…).

## 3. Mettre le site en ligne (gratuit)
Le site est hébergé sur **Cloudflare Pages** (voir GUIDE-SUPABASE-CLOUDFLARE.md, §6). Aucune commande de build. Vous ne redéployez que lorsque vous modifiez le **code** (par exemple `js/app.js`), jamais pour changer des produits.
- Vous branchez ensuite votre nom de domaine (ex. `tyshaempire.com`) dans Cloudflare Pages → Custom domains.
- Une fois en ligne, le site peut être « installé » sur l'écran d'accueil du téléphone.

## 4. Recevoir les commandes dans Google Sheets (recommandé)
Sans cette étape, vous ne recevez une commande que si la cliente envoie le message WhatsApp.
1. Créez une feuille Google Sheets vide.
2. Menu **Extensions → Apps Script**, collez le contenu de `google-apps-script/Code.gs` (renseignez votre e-mail si vous voulez une notification).
3. **Déployer → Nouveau déploiement → Application Web** ; « Exécuter en tant que » : moi ; « Qui a accès » : tout le monde. Autorisez, puis copiez l'adresse (URL) obtenue.
4. Collez cette adresse dans `COMMANDES_WEBHOOK_URL` (`js/app.js`) et remettez le site en ligne.
Chaque commande s'ajoute alors comme une ligne de la feuille.

## 5. Ce que le site ne fait pas (encore)
- Le **stock** n'est pas diminué automatiquement par les commandes : après chaque vente confirmée, mettez-le à jour dans l'espace gérante (c'est instantané pour les clientes).
- La liste « Commandes » de l'espace gérante ne montre que les commandes passées **sur votre navigateur**. Les vraies commandes sont dans WhatsApp et dans votre Google Sheet.
- Pas de paiement en ligne automatique (Wave/Orange Money se font à la main). PayDunya ou CinetPay pourront être ajoutés plus tard.

## 6. Organisation du code
| Fichier | Rôle |
|---|---|
| `js/config.js` | URL Supabase + clé publique « anon » (le seul fichier à remplir) |
| `js/supabase-client.js` | Crée la connexion Supabase, vérifie la configuration, messages d'erreur |
| `js/catalogue.js` | Lire / ajouter / modifier / supprimer les produits, envoyer les photos |
| `js/auth.js` | Connexion, déconnexion, changement de mot de passe de la gérante |
| `js/storage.js` | Panier, favoris et commandes gardés dans le navigateur |
| `js/app.js` | Pages du site et de l'espace gérante |
| `supabase/*.sql` | Base de données, sécurité, photos, compte admin, import |
| `migration/` | Script d'import de l'ancien `products.json` (à usage unique) |
