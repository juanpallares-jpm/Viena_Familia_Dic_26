// Service worker de la guía de Viena: recibe los avisos de fotos nuevas.
// Se registra como /sw.js?k=CODIGO para poder consultar la API.
const KEY = new URL(self.location.href).searchParams.get("k") || "";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    let title = "Fotos nuevas en la guía de Viena";
    let body = "La familia ha subido fotos nuevas.";
    let place = "";
    try {
      const r = await fetch("/api/latest?k=" + encodeURIComponent(KEY), { cache: "no-store" });
      const d = await r.json();
      if (d && d.by) {
        const n = d.count || 1;
        if (d.kind === "place") {
          title = `${d.by} ha añadido un lugar nuevo`;
          body = `${d.name} · Toca para verlo`;
        } else {
          title = n > 1 ? `${d.by} ha subido ${n} fotos` : `${d.by} ha subido una foto`;
          body = d.name ? `${d.name} · Toca para verlas` : "Toca para verlas";
        }
        place = d.place || "";
      }
    } catch {}
    // Globo en el icono: fotos que este móvil aún no ha visto
    try {
      const [ph, c] = await Promise.all([
        fetch("/api/photos?k=" + encodeURIComponent(KEY), { cache: "no-store" }).then((r) => r.json()),
        caches.open("viena-meta").then((cc) => cc.match("/__seen")).then((r) => (r ? r.json() : [])),
      ]);
      const seenSet = new Set(c);
      let n = 0;
      for (const L of Object.values(ph.photos || {})) for (const x of L) if (!seenSet.has(x.id.slice(x.id.indexOf(".") + 1).split("-")[0])) n++;
      if (self.navigator.setAppBadge) { if (n) await self.navigator.setAppBadge(n); else await self.navigator.clearAppBadge(); }
    } catch {}
    await self.registration.showNotification(title, {
      body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: "fotos-" + (place || "viena"),
      renotify: true,
      data: { url: "/?k=" + encodeURIComponent(KEY) + (place ? "#" + place : "") },
    });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/";
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      if ("focus" in c) { await c.focus(); if ("navigate" in c) return c.navigate(url); return; }
    }
    return self.clients.openWindow(url);
  })());
});
