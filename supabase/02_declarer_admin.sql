-- =====================================================================
--  DAROU SALAM BUSINESS — Déclarer le compte administrateur
--
--  À faire APRÈS avoir créé l'utilisateur dans Supabase :
--    Authentication > Users > Add user > Create new user
--    (email + mot de passe, case « Auto Confirm User » cochée)
--
--  Remplacez l'adresse ci-dessous par l'email de ce compte, puis cliquez sur Run.
--  Résultat attendu : « 1 row » ajoutée. Si « 0 rows » : l'email est mal écrit
--  ou l'utilisateur n'a pas encore été créé.
-- =====================================================================
insert into public.admin_users (user_id)
select id from auth.users
where email = 'REMPLACEZ-PAR-VOTRE-EMAIL@exemple.com'
on conflict (user_id) do nothing;

-- Vérification : doit afficher votre email
select u.email, a.created_at
from public.admin_users a
join auth.users u on u.id = a.user_id;
