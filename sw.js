/* Service worker DAROU SALAM BUSINESS : le site reste ouvrable sans réseau.
   Stratégie « réseau d'abord » : on prend toujours la version en ligne (donc le catalogue à jour),
   et la copie gardée en mémoire ne sert qu'en cas de coupure.
   Les appels vers Supabase (autre adresse que le site) ne passent jamais par ce cache :
   le catalogue est donc toujours lu en direct. */
const CACHE = "darou-v4";   // nouvelle version : les anciennes copies gardées sont supprimées
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((cles) => Promise.all(cles.filter((c) => c !== CACHE).map((c) => caches.delete(c)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || !req.url.startsWith(self.location.origin)) return;
  e.respondWith(
    fetch(req).then((rep) => {
      if (rep.ok) { const copie = rep.clone(); caches.open(CACHE).then((c) => c.put(req, copie)); }
      return rep;
    }).catch(() => caches.match(req).then((r) => r || caches.match("index.html")))
  );
});
