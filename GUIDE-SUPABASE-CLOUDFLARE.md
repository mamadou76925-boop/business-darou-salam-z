# DAROU SALAM BUSINESS — Passer à Supabase + Cloudflare Pages

Après cette mise en place, **tout ce que la gérante change dans l'espace gérante (produit, prix, stock, photo) est visible tout de suite par les clientes**. Plus de « Publier le catalogue », plus de fichier à remplacer, plus de remise en ligne.

```
Clientes ──► Site (Cloudflare Pages : HTML/CSS/JS)
                 │  clé « anon » publique, lecture seule
                 ▼
            Supabase ── table products (RLS) ── bucket product-images (photos)
                 ▲
Gérante ─────────┘  connexion email + mot de passe (Supabase Auth) → écriture autorisée
```

---

## 0. AVANT TOUT : récupérer votre vrai catalogue

Dans le dossier que vous m'avez envoyé, `data/products.json` est **vide** (`[]`). Vos produits sont donc probablement seulement dans le navigateur où vous utilisez l'espace gérante.

1. Ouvrez votre **ancien site** (même adresse, même navigateur qu'avant) → `#/admin` → entrez l'ancien mot de passe.
2. Cliquez **une dernière fois** sur « Publier le catalogue » : un fichier `products.json` se télécharge. **Gardez-le**, c'est votre catalogue.
3. Ne videz pas les données de ce navigateur avant d'avoir terminé l'étape 4.

---

## 1. Créer le projet Supabase

1. Allez sur **supabase.com** → *Start your project* → créez un compte (gratuit).
2. *New project* : nom `tysha-empire`, choisissez un **mot de passe de base de données** (notez-le), région la plus proche de vos clientes (une région d'Europe, par exemple), plan *Free*. Attendez 1–2 minutes.
3. **Récupérer l'URL et la clé** : *Project Settings* (roue dentée) → **API** :
   - **Project URL** → c'est votre `SUPABASE_URL`
   - clé **anon / public** (dans les projets récents : *Publishable key*) → c'est votre `SUPABASE_ANON_KEY`
4. Ouvrez le fichier **`js/config.js`** du site et collez ces deux valeurs entre les guillemets :
   ```js
   export const SUPABASE_URL = "https://abcdefghij.supabase.co";
   export const SUPABASE_ANON_KEY = "eyJhbGciOi…";   // ou sb_publishable_…
   ```
   > ⚠️ Ne collez **jamais** la clé « service_role » / « secret ». Le site refuse de démarrer si vous le faites.

## 2. Créer la base, la sécurité et le bucket photos

1. Supabase → **SQL Editor** → *New query*.
2. Ouvrez `supabase/01_schema.sql`, copiez **tout**, collez, cliquez **Run**. Résultat : « Success ». Ce script crée :
   - la table `products` (nom, catégorie, prix, ancien prix, stock, description, photo, autres photos, options, visible…),
   - la sécurité **RLS** : tout le monde lit les produits visibles ; seul l'admin ajoute, modifie, supprime,
   - le bucket **`product-images`** (public en lecture, écriture réservée à l'admin, images 5 Mo max).
3. Vérifiez : *Table Editor* → table `products` ; *Storage* → bucket `product-images` (marqué *Public*).

## 3. Créer le compte administrateur

1. **Authentication → Users → Add user → Create new user** : votre e-mail + un mot de passe solide, cochez **Auto Confirm User**.
2. **Interdire les inscriptions publiques** : *Authentication* → *Sign In / Providers* (ou *Providers → Email*) → désactivez **« Allow new users to sign up »**. (Même sans cela, personne d'autre ne pourrait modifier le catalogue, mais c'est plus propre.)
3. SQL Editor : ouvrez `supabase/02_declarer_admin.sql`, **remplacez l'adresse** par votre e-mail, *Run*. Le résultat doit afficher votre e-mail.

## 4. Importer votre ancien catalogue

**Cas A — vos photos sont des liens/chemins (ou il n'y a pas de photo)** : méthode copier-coller.
Ouvrez `supabase/03_migration_json_a_coller.sql`, remplacez `[]` par le contenu de votre `products.json`, *Run*.

**Cas B — vos photos ont été importées depuis votre téléphone/ordinateur** (dans le JSON, elles ressemblent à `"image": "data:image/jpeg;base64,…"`) : utilisez le script, qui envoie chaque photo dans le Storage.
1. Installez **Node.js** (nodejs.org, version LTS).
2. Dans Supabase → *Project Settings → API*, copiez la clé **service_role** (secrète). Elle ne doit servir **que** ici, dans votre terminal.
3. Dans un terminal :
   ```bash
   cd migration
   npm install
   # Mac / Linux
   SUPABASE_URL="https://xxxx.supabase.co" SUPABASE_SERVICE_ROLE_KEY="eyJ..." node importer-catalogue.mjs ../data/products.json --essai
   ```
   (Windows PowerShell : `$env:SUPABASE_URL="…"; $env:SUPABASE_SERVICE_ROLE_KEY="…"; node importer-catalogue.mjs ..\data\products.json --essai`)
   Copiez d'abord votre vrai `products.json` dans `data/`. Si l'essai est correct, relancez **sans** `--essai`.
4. Fermez le terminal (la clé disparaît). Ne l'enregistrez dans aucun fichier.

Vérifiez dans *Table Editor → products* que vos produits sont là.

## 5. Tester en local

Ouvrez le dossier avec **VS Code → Live Server** (clic droit sur `index.html` → *Open with Live Server*) ou XAMPP. (Ne double-cliquez pas sur `index.html` : les modules JavaScript exigent un serveur.) Vérifiez la boutique, puis `#/admin` (connexion). Passez ensuite la **checklist** plus bas.

## 6. Déployer sur Cloudflare Pages

Le site est 100 % statique : **aucune commande de build**.

### Option A — via GitHub (recommandé : chaque mise à jour du code se déploie toute seule)
1. Créez un dépôt GitHub (privé ou public) et envoyez-y le contenu du dossier du site. Le fichier `.gitignore` fourni évite d'envoyer `node_modules` et les fichiers `.env`.
2. Sur **dash.cloudflare.com** (compte gratuit) → **Workers & Pages** → **Create** → onglet **Pages** → **Connect to Git** → autorisez GitHub → choisissez le dépôt.
3. Configuration de build :
   | Champ | Valeur |
   |---|---|
   | Framework preset | **None** |
   | Build command | *(laisser vide)* |
   | Build output directory | **`/`** (ou laisser vide : la racine du dépôt contient `index.html`) |
   | Variables d'environnement | aucune |
4. **Save and Deploy**. Après ~1 minute, vous obtenez une adresse `https://nom-du-projet.pages.dev`.

### Option B — envoi direct (sans GitHub)
1. Cloudflare → **Workers & Pages** → **Create** → **Pages** → **Upload assets** (« Direct Upload »).
2. Nom du projet, puis glissez le **dossier du site** (celui qui contient `index.html`) → **Deploy**.
3. Pour une mise à jour du *code* : projet → **Create deployment** → glissez de nouveau le dossier.
   (Les changements de **produits** n'ont, eux, plus jamais besoin de redéploiement.)

### Votre nom de domaine
1. Projet Pages → **Custom domains** → **Set up a domain** → saisissez `tyshaempire.com` (ou `www.tyshaempire.com`).
2. Domaine acheté chez Cloudflare : tout est automatique. Domaine acheté ailleurs : Cloudflare vous indique soit de changer les *nameservers*, soit d'ajouter un enregistrement **CNAME** (`www` → `nom-du-projet.pages.dev`). Le certificat HTTPS est automatique.
3. Si vous utilisez les statistiques Plausible, mettez le domaine dans `ANALYTICS_DOMAINE` (`js/app.js`).

> Aucun réglage CORS ni « Site URL » n'est nécessaire côté Supabase : le site lit simplement l'API avec la clé anon.

## 7. Bascule définitive

1. Testez le site Cloudflare (checklist).
2. Diffusez la nouvelle adresse. L'ancien site peut être arrêté.
3. Les anciennes données du navigateur (`tysha_products`) sont ignorées par le nouveau site. Une fois sûre que le catalogue est bien dans Supabase, vous pouvez les effacer (outils du navigateur → données du site).

---

## Comment ça marche au quotidien

- **Gérante** : `#/admin` (lien « Espace gérante ») → e-mail + mot de passe → ajouter / modifier / supprimer, stock et prix modifiables directement dans le tableau, photos envoyées automatiquement. Tout est en ligne immédiatement.
- **Clientes** : le catalogue est relu à chaque visite et au plus toutes les 20 secondes pendant la navigation. Elles voient donc les changements en quelques secondes, au plus tard au prochain affichage d'une page.
- **Mot de passe oublié** : Supabase → *Authentication → Users* → trois points à côté de votre compte → envoyer un lien de réinitialisation ou définir un nouveau mot de passe.

## Ce qui a changé / limites à connaître

- **Stock et commandes** : comme avant, les commandes arrivent par **WhatsApp** (et Google Sheet si branché), et c'est la gérante qui met à jour le stock après confirmation. Le site ne diminue **pas** le stock tout seul : un visiteur anonyme n'a, par sécurité, aucun droit d'écriture. Avant de valider un panier, le site vérifie néanmoins le stock réel dans Supabase. Pour un stock 100 % automatique, il faudrait enregistrer les commandes dans une table Supabase (évolution possible).
- La liste « Commandes » de l'espace gérante n'affiche que les commandes passées depuis **le même navigateur**. Les vraies commandes sont dans WhatsApp / Google Sheet.
- Les produits masqués (« Visible » décoché) ne sont **pas** lisibles par le public, même en interrogeant directement l'API : seule l'admin les voit.
- Le plan gratuit de Supabase peut mettre un projet **en pause après une période sans activité** : un site visité régulièrement n'est pas concerné ; si cela arrive, un clic sur *Restore* dans Supabase le réveille. Vérifiez les conditions actuelles du plan.
- Les photos sont réduites (1200 px, JPEG) avant envoi ; 5 Mo max, formats JPG / PNG / WebP / GIF.

---

## ✅ Checklist de tests

À faire sur le site déployé (et avant, en local). Cochez chaque ligne.

**Site public (navigateur privé, non connecté)**
- [ ] La boutique affiche tous les produits visibles avec leurs photos ; le design est identique à avant.
- [ ] La recherche et les catégories fonctionnent ; la page « Promotions » ne montre que les produits avec ancien prix.
- [ ] Un produit « masqué » n'apparaît nulle part, et `#/produit/NUMERO` affiche « Produit introuvable ».
- [ ] Couper internet (ou mettre une mauvaise URL dans `config.js` pour tester) : un **message d'erreur clair** avec bouton « Réessayer » s'affiche, pas une page blanche.

**Accès admin refusé sans connexion**
- [ ] En navigation privée, `#/admin` montre **uniquement** le formulaire de connexion (pas de tableau, pas de formulaire produit).
- [ ] Mauvais mot de passe → « Email ou mot de passe incorrect ».
- [ ] Un compte créé dans Supabase mais **non déclaré** dans `admin_users` → « Accès refusé ».
- [ ] (Contrôle technique) Sans connexion, une écriture directe sur l'API est refusée : Supabase → *Authentication → Policies* montre la RLS active sur `products` ; essayez dans la console du navigateur d'un visiteur : `supabase.from("products").insert({nom:"x"})` ne doit pas créer de produit.

**Ajout de produit**
- [ ] Connexion admin OK → l'espace gérante s'affiche avec votre e-mail.
- [ ] « Ajouter un produit » (nom, catégorie, prix, stock, description, options) → « Produit ajouté ✓ » et la ligne apparaît dans le tableau.
- [ ] Ouvrir le site dans un autre navigateur / téléphone : le produit apparaît **sans aucune publication** (au plus quelques secondes).

**Photo**
- [ ] Ajouter un produit avec une photo prise sur le téléphone : la photo s'affiche dans le tableau et sur la boutique.
- [ ] Supabase → *Storage → product-images → produits* contient le fichier ; l'adresse (URL) est dans la colonne `image_url`.
- [ ] Bouton « 📷 Changer » dans le tableau : la photo change, l'ancienne disparaît du Storage.
- [ ] Ajouter « Autres photos » : les vignettes s'affichent sur la fiche produit.

**Modification du stock et du prix**
- [ ] Changer le stock dans le tableau → « Stock mis à jour ✓ » ; la boutique affiche « Plus que N » ou « Rupture de stock » selon la valeur.
- [ ] Mettre un stock ≤ 5 → le produit apparaît dans **« ⚠️ Stock à surveiller »**.
- [ ] Changer le prix dans le tableau, puis via « Modifier » ; ajouter un ancien prix → le produit apparaît dans « Promotions ».
- [ ] Décocher « Visible » → le produit disparaît de la boutique ; recocher → il revient.
- [ ] « Supprimer » : une confirmation s'affiche ; après validation le produit (et sa photo dans le Storage) disparaît.

**Mot de passe et déconnexion**
- [ ] « Changer le mot de passe » : un mauvais mot de passe actuel est refusé ; avec le bon, « Mot de passe modifié ✓ » ; se déconnecter puis se reconnecter avec le nouveau.
- [ ] « Se déconnecter » : retour à l'accueil ; revenir sur `#/admin` redemande la connexion (même après rechargement de la page).

**Commande (régression)**
- [ ] Panier → commande → message WhatsApp généré comme avant ; si le stock a changé entre-temps, le panier est ajusté avec un message.

**Déploiement**
- [ ] L'adresse `https://…pages.dev` (puis votre domaine) fonctionne en HTTPS ; l'espace gérante aussi.
- [ ] Après une modification du code et un nouveau déploiement, la nouvelle version s'affiche (le service worker a été renouvelé : `tysha-v2`).
