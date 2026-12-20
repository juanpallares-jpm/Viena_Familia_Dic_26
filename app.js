// Álbum familiar por lugar: subir, ver y borrar (solo las propias) fotos.
{
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };

  // Código familiar: llega en el enlace (?k=...) y se recuerda en este teléfono.
  const url = new URL(location.href);
  let KEY = url.searchParams.get("k") || LS.get("vienaKey", "");
  if (url.searchParams.get("k")) LS.set("vienaKey", KEY);

  const who = document.getElementById("who");
  who.value = LS.get("vienaName", "");
  who.addEventListener("change", () => LS.set("vienaName", who.value.trim()));

  const mine = LS.get("vienaMine", {}); // id -> token de borrado
  const albums = {}; // place -> [{id,by,t,local?}]
  const sections = [...document.querySelectorAll(".fam")];

  const imgUrl = (id) => `/api/photo/${encodeURIComponent(id)}?k=${encodeURIComponent(KEY)}`;

  function render(place) {
    const sec = document.querySelector(`.fam[data-place="${place}"]`);
    const list = albums[place] || [];
    const grid = sec.querySelector(".grid");
    grid.textContent = "";
    list.forEach((ph, i) => {
      const b = document.createElement("button");
      b.className = "th" + (ph.pending ? " pending" : "");
      b.setAttribute("aria-label", `Foto de ${ph.by}`);
      const im = document.createElement("img");
      im.loading = "lazy";
      im.alt = "";
      im.src = ph.local || imgUrl(ph.id);
      const tag = document.createElement("span");
      tag.textContent = ph.by;
      b.append(im, tag);
      if (!ph.pending) b.addEventListener("click", () => openLb(place, i));
      grid.append(b);
    });
    sec.querySelector(".empty").hidden = list.length > 0;
    sec.querySelector("[data-count]").textContent = list.length ? `· ${list.length}` : "";
  }

  function msg(place, text) {
    const m = document.querySelector(`.fam[data-place="${place}"] .msg`);
    m.textContent = text || "";
    m.hidden = !text;
  }

  async function api(path, opts = {}) {
    const r = await fetch(path, { ...opts, headers: { "x-key": KEY, ...(opts.headers || {}) } });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `Error ${r.status}`);
    return data;
  }

  async function loadAll() {
    try {
      const { photos } = await api("/api/photos");
      for (const sec of sections) {
        const p = sec.dataset.place;
        const pend = (albums[p] || []).filter((x) => x.pending);
        const server = photos[p] || [];
        // conserva las recién subidas que la lista todavía no muestra (KV tarda unos segundos)
        const extra = (albums[p] || []).filter((x) => !x.pending && !server.some((s) => s.id === x.id) && Date.now() - x.t < 120000);
        albums[p] = [...server, ...extra, ...pend];
        render(p);
      }
    } catch (e) {
      sections.forEach((s) => msg(s.dataset.place, e.message === "Código familiar incorrecto" ? "El enlace no es correcto: pide el enlace completo." : "No se han podido cargar las fotos. Revisa la conexión."));
    }
  }

  // Reduce la foto en el propio teléfono (máx. 1600 px) para que suba rápido.
  async function shrink(file) {
    const MAX = 1600;
    let src;
    try { src = await createImageBitmap(file, { imageOrientation: "from-image" }); }
    catch {
      src = await new Promise((res, rej) => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = () => rej(new Error("Formato de foto no compatible"));
        im.src = URL.createObjectURL(file);
      });
    }
    const w = src.width, h = src.height, k = Math.min(1, MAX / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.round(w * k);
    c.height = Math.round(h * k);
    c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, "image/jpeg", 0.82));
    if (!blob) throw new Error("No se pudo preparar la foto");
    return blob;
  }

  async function upload(place, files, btn) {
    if (!who.value.trim()) { who.focus(); msg(place, "Escribe tu nombre arriba (en «El recorrido») antes de subir."); document.getElementById("who").scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    LS.set("vienaName", who.value.trim());
    msg(place, "");
    btn.setAttribute("aria-busy", "true");
    albums[place] ||= [];
    let fails = 0;
    for (const file of files) {
      const temp = { id: "tmp" + Math.random(), by: who.value.trim(), t: Date.now(), pending: true, local: URL.createObjectURL(file) };
      albums[place].push(temp);
      render(place);
      try {
        const blob = await shrink(file);
        const r = await api(`/api/photos?place=${place}`, {
          method: "POST",
          headers: { "content-type": "image/jpeg", "x-name": encodeURIComponent(who.value.trim()) },
          body: blob,
        });
        mine[r.id] = r.delToken;
        LS.set("vienaMine", mine);
        Object.assign(temp, { id: r.id, by: r.by, t: r.t, pending: false, local: URL.createObjectURL(blob) });
      } catch (e) {
        fails++;
        const L = albums[place], j = L.indexOf(temp);
        if (j >= 0) L.splice(j, 1);
        msg(place, `No se pudo subir ${fails > 1 ? fails + " fotos" : "una foto"}: ${e.message}`);
      }
      render(place);
    }
    btn.removeAttribute("aria-busy");
    const ok = files.length - fails;
    if (ok > 0) {
      api("/api/notify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ place, count: ok, by: who.value.trim(), me: LS.get("vienaSubId", "") }),
      }).catch(() => {});
    }
  }

  // Visor a pantalla completa
  const lb = document.getElementById("lb");
  const lbImg = lb.querySelector("img"), lbTxt = lb.querySelector("p");
  let cur = { place: null, i: 0 };
  function openLb(place, i) { cur = { place, i }; showLb(); lb.classList.add("on"); lb.querySelector('[data-a="close"]').focus(); }
  function showLb() {
    const list = (albums[cur.place] || []).filter((x) => !x.pending);
    if (!list.length) return closeLb();
    cur.i = (cur.i + list.length) % list.length;
    const ph = list[cur.i];
    lbImg.src = ph.local || imgUrl(ph.id);
    const d = new Date(ph.t);
    lbTxt.textContent = `${ph.by} · ${d.toLocaleDateString("es-ES", { weekday: "long", day: "numeric" })} ${d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })} · ${cur.i + 1}/${list.length}`;
    lb.querySelector('[data-a="open"]').href = imgUrl(ph.id);
    lb.querySelector('[data-a="del"]').hidden = !mine[ph.id];
  }
  function closeLb() { lb.classList.remove("on"); }
  lb.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-a]")?.dataset.a;
    if (e.target === lb || a === "close") return closeLb();
    if (a === "prev") { cur.i--; showLb(); }
    if (a === "next") { cur.i++; showLb(); }
    if (a === "del") {
      const list = albums[cur.place].filter((x) => !x.pending);
      const ph = list[cur.i];
      const btn = e.target.closest("button");
      if (btn.dataset.sure !== "1") { btn.dataset.sure = "1"; btn.textContent = "¿Seguro? Pulsa otra vez"; setTimeout(() => { btn.dataset.sure = ""; btn.textContent = "Borrar"; }, 4000); return; }
      btn.dataset.sure = ""; btn.textContent = "Borrar";
      try {
        await api(`/api/photo/${encodeURIComponent(ph.id)}`, { method: "DELETE", headers: { "x-del": mine[ph.id] } });
        delete mine[ph.id];
        LS.set("vienaMine", mine);
        albums[cur.place].splice(albums[cur.place].indexOf(ph), 1);
        render(cur.place);
        showLb();
      } catch (err) { lbTxt.textContent = err.message; }
    }
  });
  addEventListener("keydown", (e) => {
    if (!lb.classList.contains("on")) return;
    if (e.key === "Escape") closeLb();
    if (e.key === "ArrowLeft") { cur.i--; showLb(); }
    if (e.key === "ArrowRight") { cur.i++; showLb(); }
  });

  for (const sec of sections) {
    const place = sec.dataset.place;
    const input = sec.querySelector('input[type="file"]');
    const btn = sec.querySelector(".up");
    input.addEventListener("change", () => {
      const files = [...input.files];
      input.value = "";
      if (files.length) upload(place, files, btn);
    });
  }

  if (!KEY) {
    // Sin código: si el servidor no exige código, funciona igual; si lo exige, avisamos.
    fetch("/api/photos").then((r) => {
      if (r.status === 401) {
        document.getElementById("nokey").hidden = false;
        sections.forEach((s) => (s.hidden = true));
      } else loadAll();
    }).catch(() => {});
  } else loadAll();

  // Refresca al volver a la pestaña y cada minuto, para ver lo que suben los demás.
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !lb.classList.contains("on")) loadAll(); });
  setInterval(() => { if (!document.hidden && !lb.classList.contains("on")) loadAll(); }, 60000);

  // ---- Avisos en el móvil (Web Push) ----
  const VAPID = "BBbrzN5qM844SKd8pdvle41p7y-jjfQIYIZUmvgPOj2K8FHK_2VJKkf9P0M80tGpUYVI9y1d_8tZhgqgfzTS0RI";
  const nTxt = document.getElementById("notif-txt"), nAct = document.getElementById("notif-act");
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const canPush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const b64u = (s) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };
  function setUI(state, extra) {
    nAct.textContent = "";
    const btn = (label, fn, sec) => { const b = document.createElement("button"); b.type = "button"; b.textContent = label; if (sec) b.className = "sec"; b.addEventListener("click", fn); nAct.append(b); };
    if (state === "ios-install") {
      nTxt.textContent = "En iPhone, primero añade la guía a la pantalla de inicio:";
      const ol = document.createElement("ol");
      for (const t of ["Pulsa el botón Compartir de Safari (el cuadrado con la flecha).", "Elige «Añadir a pantalla de inicio» y pulsa Añadir.", "Abre la guía desde el nuevo icono y pulsa aquí «Activar avisos»."]) { const li = document.createElement("li"); li.textContent = t; ol.append(li); }
      nAct.append(ol);
    } else if (state === "unsupported") {
      nTxt.textContent = "Este navegador no admite avisos. En Android usa Chrome; en iPhone, Safari con la guía en la pantalla de inicio.";
    } else if (state === "denied") {
      nTxt.textContent = "Los avisos están bloqueados. Actívalos en los ajustes del móvil para esta web y vuelve a intentarlo.";
    } else if (state === "on") {
      nTxt.textContent = "Avisos activados en este móvil. Te avisaremos cuando otros suban fotos.";
      btn("Desactivar", disable, true);
    } else {
      nTxt.textContent = extra || "Recibe una notificación en el móvil cuando alguien de la familia suba fotos.";
      btn("Activar avisos", enable);
    }
  }
  async function reg() { return navigator.serviceWorker.register("/sw.js?k=" + encodeURIComponent(KEY), { scope: "/" }); }
  async function enable() {
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setUI(perm === "denied" ? "denied" : "off", "No se han activado los avisos. Puedes intentarlo de nuevo.");
      const r = await reg();
      await navigator.serviceWorker.ready;
      const sub = (await r.pushManager.getSubscription()) || (await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(VAPID) }));
      const res = await api("/api/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub: sub.toJSON(), name: who.value.trim() }) });
      LS.set("vienaSubId", res.id);
      setUI("on");
    } catch (e) { setUI("off", "No se pudieron activar los avisos: " + e.message); }
  }
  async function disable() {
    try {
      const r = await navigator.serviceWorker.getRegistration("/");
      const sub = r && (await r.pushManager.getSubscription());
      const id = LS.get("vienaSubId", "");
      if (id) await api("/api/subscribe?id=" + encodeURIComponent(id), { method: "DELETE" }).catch(() => {});
      if (sub) await sub.unsubscribe();
      LS.set("vienaSubId", "");
    } catch {}
    setUI("off");
  }
  (async () => {
    if (!KEY) { document.getElementById("notif").hidden = true; return; }
    if (isIOS && !standalone) return setUI("ios-install");
    if (!canPush) return setUI("unsupported");
    if (Notification.permission === "denied") return setUI("denied");
    try {
      const r = await navigator.serviceWorker.getRegistration("/");
      const sub = r && (await r.pushManager.getSubscription());
      setUI(sub && Notification.permission === "granted" ? "on" : "off");
      if (r) reg().catch(() => {});
    } catch { setUI("off"); }
  })();
}
