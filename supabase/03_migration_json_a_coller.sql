-- =====================================================================
--  DAROU SALAM BUSINESS — Import de votre ancien products.json (méthode « copier-coller »)
--
--  Quand l'utiliser : votre JSON contient des images sous forme de liens ou de
--  chemins (https://… ou images/…). Si vos photos sont intégrées dans le JSON
--  (texte qui commence par « data:image/… »), utilisez plutôt le script
--  migration/importer-catalogue.mjs qui les envoie dans Supabase Storage.
--
--  Mode d'emploi :
--   1. Ouvrez products.json dans un éditeur de texte, copiez TOUT son contenu.
--   2. Collez-le à la place de  []  ci-dessous (entre les deux lignes $json$).
--   3. Supabase > SQL Editor > Run.
--  On peut relancer le script : les produits ayant le même numéro sont mis à jour.
-- =====================================================================
with donnees as (
  select $json$
[]
  $json$::jsonb as j
)
insert into public.products
  (id, nom, categorie, prix, prix_ancien, stock, description, image_url, images, options, actif)
select
  (e->>'id')::bigint,
  btrim(e->>'nom'),
  btrim(e->>'categorie'),
  (e->>'prix')::integer,
  nullif(e->>'prixAncien', '')::integer,
  coalesce((e->>'stock')::integer, 0),
  coalesce(e->>'description', ''),
  -- Photo : on ignore l'image de secours et les photos « data: » (trop lourdes pour le SQL)
  case
    when coalesce(e->>'image', '') = ''                     then null
    when e->>'image' = 'images/placeholder.svg'             then null
    when e->>'image' like 'data:%'                          then null
    else e->>'image'
  end,
  -- Autres photos : on garde les liens/chemins, on ignore les photos « data: »
  coalesce(array(
    select x from (
      select jsonb_array_elements_text(e->'images') as x
      where jsonb_typeof(e->'images') = 'array'
    ) t where x not like 'data:%'
  ), '{}'),
  -- Tailles ou couleurs
  coalesce(array(
    select jsonb_array_elements_text(e->'options') as x
    where jsonb_typeof(e->'options') = 'array'
  ), '{}'),
  coalesce((e->>'actif')::boolean, true)
from donnees, jsonb_array_elements(donnees.j) as e
on conflict (id) do update set
  nom = excluded.nom, categorie = excluded.categorie, prix = excluded.prix,
  prix_ancien = excluded.prix_ancien, stock = excluded.stock,
  description = excluded.description, image_url = excluded.image_url,
  images = excluded.images, options = excluded.options, actif = excluded.actif;

-- Règle le compteur : le prochain produit ajouté aura le numéro suivant
select public.realigner_sequence_products();

-- Vérification
select id, nom, categorie, prix, stock, actif from public.products order by id;
