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

  if (url.searchParams.get("admin")) LS.set("vienaAdmin", url.searchParams.get("admin"));
  const ADMIN = LS.get("vienaAdmin", "");
  const who = document.getElementById("who");
  who.value = LS.get("vienaName", "");
  who.addEventListener("change", () => LS.set("vienaName", who.value.trim()));

  const mine = LS.get("vienaMine", {}); // id -> token de borrado
  const albums = {}; // place -> [{id,by,t,local?}]
  // ---- Fotos vistas por este móvil (para destacar las nuevas) ----
  const seenKey = (id) => id.slice(id.indexOf(".") + 1).split("-")[0]; // hora de subida: no cambia al mover o mejorar
  const seen = new Set(LS.get("vienaSeen", []));
  let seenTimer;
  function saveSeen() {
    clearTimeout(seenTimer);
    seenTimer = setTimeout(() => {
      LS.set("vienaSeen", [...seen]);
      try { caches.open("viena-meta").then((c) => c.put("/__seen", new Response(JSON.stringify([...seen])))); } catch {}
      updateNew();
    }, 300);
  }
  const isNew = (ph) => !ph.pending && !seen.has(seenKey(ph.id));
  function markSeen(ph) {
    if (!ph || ph.pending) return;
    const k = seenKey(ph.id);
    if (!seen.has(k)) { seen.add(k); saveSeen(); }
    document.querySelectorAll('.th[data-k="' + k + '"]').forEach((el) => el.classList.remove("new"));
  }
  function updateNew() {
    let total = 0;
    document.querySelectorAll(".th[data-k]").forEach((el) => el.classList.toggle("new", !seen.has(el.dataset.k)));
    for (const [place, L] of Object.entries(albums)) {
      const n = L.filter(isNew).length; total += n;
      const sec = document.querySelector('.fam[data-place="' + place + '"]');
      const tag = sec && sec.querySelector(".newtag");
      if (tag) { tag.textContent = n ? n + (n > 1 ? " nuevas" : " nueva") : ""; tag.hidden = !n; }
    }
    const bar = document.getElementById("newbar");
    if (bar) { bar.hidden = !total; bar.textContent = "🆕 " + total + (total > 1 ? " fotos nuevas · Verlas" : " foto nueva · Verla"); }
    try { if (total && navigator.setAppBadge) navigator.setAppBadge(total); else if (navigator.clearAppBadge) navigator.clearAppBadge(); } catch {}
  }
  let sections = [...document.querySelectorAll(".fam")];
  const mineP = LS.get("vienaMinePlaces", {}); // lugar añadido -> token de borrado
  const formSec = document.getElementById("descubiertos");
  const addCard = (el) => formSec.parentNode.insertBefore(el, formSec);
  // Hora prevista de cada parada de la ruta (hora de Viena, UTC+1)
  const PLAN = { "rathausplatz": [20, 16, 0], "maria-theresien-platz": [20, 18, 0], "schonbrunn": [21, 9, 0], "naschmarkt": [21, 12, 30], "karlskirche": [21, 14, 15], "belvedere": [21, 15, 45], "hundertwasserhaus": [22, 9, 30], "hofburg": [22, 11, 0], "opera": [22, 15, 15], "prater": [22, 17, 0] };
  const placeData = {}; // lugares descubiertos: id -> {name, cover, ...}
  function coverOf(place) {
    const list = (albums[place] || []).filter((x) => !x.pending && !x.v);
    const c = placeData[place] && placeData[place].cover;
    return list.find((x) => x.id === c) || list[0] || null;
  }
  function showCover(place) {
    const img = document.querySelector(`#${place} .cover`);
    if (!img) return;
    const ph = coverOf(place);
    if (!ph) { img.hidden = true; img.removeAttribute("src"); return; }
    const src = ph.local || imgUrl(ph.id);
    if (img.getAttribute("src") !== src) img.src = src;
    img.hidden = false;
  }
  const fmtWhen = (t) => { const d = new Date(t); return d.toLocaleDateString("es-ES", { weekday: "long", day: "numeric" }) + ", " + d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }); };

  const imgUrl = (id) => `/api/photo/${encodeURIComponent(id)}?k=${encodeURIComponent(KEY)}`;
  const posterUrl = (id) => `/api/poster/${encodeURIComponent(id)}?k=${encodeURIComponent(KEY)}`;
  const thumbSrc = (ph) => ph.v ? (ph.poster || posterUrl(ph.id)) : (ph.local || imgUrl(ph.id));
  const MAX_VIDEO = 25 * 1000 * 1000;
  // Primer fotograma de un vídeo como miniatura (JPEG)
  function videoPoster(file) {
    return new Promise((res) => {
      const v = document.createElement("video"), url = URL.createObjectURL(file);
      let done = false;
      const fin = (b) => { if (done) return; done = true; URL.revokeObjectURL(url); res(b); };
      v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
      v.addEventListener("loadeddata", () => { try { v.currentTime = Math.min(0.5, (v.duration || 1) / 2); } catch { fin(null); } });
      v.addEventListener("seeked", () => {
        try {
          const W = 720, k = Math.min(1, W / Math.max(v.videoWidth, v.videoHeight));
          const c = document.createElement("canvas"); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
          c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
          c.toBlob((b) => fin(b), "image/jpeg", 0.8);
        } catch { fin(null); }
      });
      v.addEventListener("error", () => fin(null));
      setTimeout(() => fin(null), 8000);
      v.load();
    });
  }

  function render(place) {
    const sec = document.querySelector(`.fam[data-place="${place}"]`);
    const list = albums[place] || [];
    const grid = sec.querySelector(".grid");
    grid.textContent = "";
    list.forEach((ph, i) => {
      const b = document.createElement("button");
      b.className = "th" + (ph.pending ? " pending" : "") + (isNew(ph) ? " new" : "");
      if (!ph.pending) b.dataset.k = seenKey(ph.id);
      b.setAttribute("aria-label", `Foto de ${ph.by}`);
      const im = document.createElement("img");
      im.loading = "lazy";
      im.alt = "";
      im.src = thumbSrc(ph);
      if (ph.v) { b.classList.add("vid"); im.onerror = () => { im.removeAttribute("src"); }; }
      const tag = document.createElement("span");
      tag.textContent = ph.by;
      b.append(im, tag);
      if (!ph.pending) b.addEventListener("click", () => openLb(place, i));
      grid.append(b);
    });
    sec.querySelector(".empty").hidden = list.length > 0;
    sec.querySelector("[data-count]").textContent = list.length ? `· ${list.length}` : "";
    if (!sec.querySelector(".newtag")) { const t = document.createElement("span"); t.className = "newtag"; t.hidden = true; sec.querySelector(".fam-h h3").append(t); }
    if (placeData[place]) showCover(place);
    let sb = sec.querySelector(".slides");
    const shown = list.filter((x) => !x.pending).length;
    if (!sb && shown) {
      sb = document.createElement("button"); sb.type = "button"; sb.className = "slides";
      sb.addEventListener("click", () => openAll(place));
      sec.querySelector(".fam-h").append(sb);
    }
    if (sb) { sb.hidden = !shown; sb.textContent = "▶ Diapositivas"; }
    let ib = sec.querySelector(".improve");
    const todo = list.filter((x) => !x.pending && !x.v && !x.enh && (mine[x.id] || ADMIN));
    if (!ib && todo.length) {
      ib = document.createElement("button"); ib.type = "button"; ib.className = "improve";
      ib.addEventListener("click", () => improveAll(place, ib));
      sec.querySelector(".fam-h").append(ib);
    }
    if (ib && !ib.dataset.busy) { ib.hidden = !todo.length; ib.textContent = "✨ Mejorar " + todo.length + (todo.length > 1 ? " fotos" : " foto"); }
  }
  async function improveAll(place, ib) {
    const todo = (albums[place] || []).filter((x) => !x.pending && !x.v && !x.enh && (mine[x.id] || ADMIN));
    if (!todo.length) return;
    ib.dataset.busy = "1"; ib.disabled = true; msg(place, "");
    let done = 0, fails = 0;
    for (const ph of todo) {
      ib.textContent = "Mejorando " + (done + fails + 1) + " de " + todo.length + "…";
      try {
        const blob0 = await fetch(imgUrl(ph.id)).then((r) => { if (!r.ok) throw new Error("descarga"); return r.blob(); });
        const bmp = await createImageBitmap(blob0);
        const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
        const ctx = c.getContext("2d", { willReadFrequently: true }); ctx.drawImage(bmp, 0, 0);
        enhance(ctx, c.width, c.height);
        const blob = await new Promise((res) => c.toBlob(res, "image/jpeg", 0.85));
        const tok = mine[ph.id] || ADMIN;
        const r = await api("/api/photo/" + encodeURIComponent(ph.id) + "/replace", { method: "POST", headers: { "content-type": "image/jpeg", "x-del": tok }, body: blob });
        if (mine[ph.id]) { mine[r.id] = mine[ph.id]; delete mine[ph.id]; LS.set("vienaMine", mine); }
        if (placeData[place] && placeData[place].cover === ph.id) placeData[place].cover = r.id;
        Object.assign(ph, { id: r.id, enh: 1, local: URL.createObjectURL(blob) });
        done++;
      } catch (e) { fails++; }
      render(place);
    }
    delete ib.dataset.busy; ib.disabled = false; render(place);
    msg(place, fails ? "Se mejoraron " + done + "; " + fails + " no se pudieron mejorar." : "");
    if (!fails) { ib.hidden = true; }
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
      await loadPlaces();
      const { photos } = await api("/api/photos");
      if (!LS.get("vienaSeenInit", false)) {
        for (const L of Object.values(photos)) for (const ph of L) seen.add(seenKey(ph.id));
        LS.set("vienaSeenInit", true); saveSeen();
      }
      // Si una foto se mejoró desde otro móvil cambia de id: conserva aquí el permiso para borrarla
      const pre = (id) => id.slice(0, id.lastIndexOf("-"));
      const suf = (id) => id.slice(id.indexOf("."));
      for (const L of Object.values(photos)) for (const ph of L) if (!mine[ph.id]) {
        const old = Object.keys(mine).find((k) => k !== ph.id && (pre(k) === pre(ph.id) || suf(k) === suf(ph.id)));
        if (old) { mine[ph.id] = mine[old]; delete mine[old]; LS.set("vienaMine", mine); }
      }
      for (const sec of sections) {
        const p = sec.dataset.place;
        const pend = (albums[p] || []).filter((x) => x.pending);
        const server = photos[p] || [];
        // conserva las recién subidas que la lista todavía no muestra (KV tarda unos segundos)
        const extra = (albums[p] || []).filter((x) => !x.pending && !server.some((s) => s.id === x.id) && Date.now() - x.t < 120000);
        albums[p] = [...server, ...extra].sort((a, b) => whenOf(a) - whenOf(b)).concat(pend);
        render(p);
      }
      orderPlaces();
      updateNew();
    } catch (e) {
      sections.forEach((s) => msg(s.dataset.place, e.message === "Código familiar incorrecto" ? "El enlace no es correcto: pide el enlace completo." : "No se han podido cargar las fotos. Revisa la conexión."));
    }
  }

  // Fecha en que se hizo la foto (EXIF DateTimeOriginal); null si no la tiene.
  async function photoDate(file) {
    try {
      const v = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
      if (v.getUint16(0) !== 0xffd8) return null;
      let o = 2;
      while (o + 4 < v.byteLength) {
        const mk = v.getUint16(o), len = v.getUint16(o + 2);
        if (mk === 0xffe1 && v.getUint32(o + 4) === 0x45786966) {
          const t = o + 10, le = v.getUint16(t) === 0x4949;
          const u16 = (x) => v.getUint16(t + x, le), u32 = (x) => v.getUint32(t + x, le);
          const str = (x, n) => { let r = ""; for (let i = 0; i < n; i++) { const c = v.getUint8(t + x + i); if (!c) break; r += String.fromCharCode(c); } return r; };
          const find = (ifd, tag) => { const n = u16(ifd); for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; if (u16(e) === tag) return e; } return -1; };
          const ifd0 = u32(4);
          let txt = "";
          const ex = find(ifd0, 0x8769);
          if (ex >= 0) { const e2 = find(u32(ex + 8), 0x9003); if (e2 >= 0) txt = str(u32(e2 + 8), 19); }
          if (!txt) { const e3 = find(ifd0, 0x0132); if (e3 >= 0) txt = str(u32(e3 + 8), 19); }
          const m = txt.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
          if (!m) return null;
          const d = new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
          return d > 946684800000 && d < Date.now() + 864e5 ? d : null;
        }
        if ((mk & 0xff00) !== 0xff00) break;
        o += 2 + len;
      }
    } catch {}
    return null;
  }
  const whenOf = (ph) => ph.taken || ph.t;

  // Mejora automática: luz y contraste (niveles), un poco más de color y nitidez suave.
  const enh = document.getElementById("enh");
  enh.checked = LS.get("vienaEnhance", true);
  enh.addEventListener("change", () => LS.set("vienaEnhance", enh.checked));
  const enhanceOn = () => enh.checked;
  function enhance(ctx, w, h) {
    const img = ctx.getImageData(0, 0, w, h), d = img.data, n = w * h;
    // 1) Histograma de luminancia (muestreado) para niveles automáticos
    const hist = new Uint32Array(256); let cnt = 0, sum = 0;
    const step = Math.max(1, Math.floor(n / 200000)) * 4;
    for (let i = 0; i < d.length; i += step) { const y = (d[i] * 54 + d[i + 1] * 183 + d[i + 2] * 19) >> 8; hist[y]++; cnt++; sum += y; }
    const pct = (q) => { let acc = 0; for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= cnt * q) return v; } return 255; };
    let lo = pct(0.01), hi = pct(0.99);
    lo = Math.min(lo, 40); hi = Math.max(hi, 200);            // no forzar en exceso
    const gain = Math.min(1.6, 255 / Math.max(1, hi - lo));
    const mean = Math.min(0.95, Math.max(0.05, (sum / cnt - lo) * gain / 255));
    const gamma = Math.min(1.15, Math.max(0.78, Math.log(0.45) / Math.log(mean)));  // lleva el brillo medio hacia un punto natural
    const lut = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) {
      let x = Math.min(1, Math.max(0, ((v - lo) * gain) / 255));
      x = Math.pow(x, gamma);
      x = x + 0.06 * Math.sin(Math.PI * x) * (x - 0.5) * 2;     // curva en S suave (más contraste en medios)
      lut[v] = Math.round(Math.min(1, Math.max(0, x)) * 255);
    }
    // 2) Niveles + saturación (+15 %, menos en tonos ya saturados)
    for (let i = 0; i < d.length; i += 4) {
      let r = lut[d[i]], g = lut[d[i + 1]], b = lut[d[i + 2]];
      const y = 0.299 * r + 0.587 * g + 0.114 * b;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const s = 1 + 0.2 * (1 - (mx - mn) / 255);
      d[i] = y + (r - y) * s; d[i + 1] = y + (g - y) * s; d[i + 2] = y + (b - y) * s;
    }
    // 3) Nitidez suave (máscara de enfoque 3x3)
    const src = new Uint8ClampedArray(d), a = 0.35, row = w * 4;
    for (let yy = 1; yy < h - 1; yy++) {
      for (let xx = 1; xx < w - 1; xx++) {
        const i = yy * row + xx * 4;
        for (let ch = 0; ch < 3; ch++) {
          const k = i + ch, nb = (src[k - 4] + src[k + 4] + src[k - row] + src[k + row]) / 4;
          d[k] = src[k] + a * (src[k] - nb);
        }
      }
    }
    ctx.putImageData(img, 0, 0);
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
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(src, 0, 0, c.width, c.height);
    if (enhanceOn()) { try { enhance(ctx, c.width, c.height); } catch {} }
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
      const isVid = /^video\//.test(file.type) || /\.(mov|mp4|m4v|webm)$/i.test(file.name || "");
      if (isVid) { temp.v = 1; temp.local = null; }
      try {
        if (isVid) {
          if (file.size > MAX_VIDEO) throw new Error("el vídeo pesa " + Math.round(file.size / 1e6) + " MB y el máximo es 25 MB (unos 20–30 s)");
          const poster = await videoPoster(file);
          if (poster) { temp.poster = URL.createObjectURL(poster); render(place); }
          const type = /^video\/(mp4|quicktime|webm)$/.test(file.type) ? file.type : (/\.webm$/i.test(file.name) ? "video/webm" : /\.mp4$/i.test(file.name) ? "video/mp4" : "video/quicktime");
          const lm = file.lastModified, taken = lm > 946684800000 && lm < Date.now() + 864e5 ? lm : 0;
          const r = await api(`/api/photos?place=${place}`, { method: "POST", headers: { "content-type": type, "x-name": encodeURIComponent(who.value.trim()), ...(taken ? { "x-taken": String(taken) } : {}) }, body: file });
          if (poster) await api("/api/poster/" + encodeURIComponent(r.id), { method: "POST", headers: { "content-type": "image/jpeg" }, body: poster }).catch(() => {});
          mine[r.id] = r.delToken; LS.set("vienaMine", mine);
          seen.add(seenKey(r.id)); saveSeen();
          Object.assign(temp, { id: r.id, by: r.by, t: r.t, taken: r.taken, v: 1, pending: false, localVid: URL.createObjectURL(file) });
          albums[place].sort((a, b) => (a.pending - b.pending) || (whenOf(a) - whenOf(b)));
          render(place);
          continue;
        }
        const taken = await photoDate(file);
        const blob = await shrink(file);
        const wasEnh = enhanceOn();
        const r = await api(`/api/photos?place=${place}`, {
          method: "POST",
          headers: { "content-type": "image/jpeg", "x-name": encodeURIComponent(who.value.trim()), ...(taken ? { "x-taken": String(taken) } : {}), ...(wasEnh ? { "x-enh": "1" } : {}) },
          body: blob,
        });
        mine[r.id] = r.delToken;
        LS.set("vienaMine", mine);
        seen.add(seenKey(r.id)); saveSeen();
        Object.assign(temp, { id: r.id, by: r.by, t: r.t, taken: r.taken, enh: wasEnh ? 1 : 0, pending: false, local: URL.createObjectURL(blob) });
        albums[place].sort((a, b) => (a.pending - b.pending) || (whenOf(a) - whenOf(b)));
      } catch (e) {
        fails++;
        const L = albums[place], j = L.indexOf(temp);
        if (j >= 0) L.splice(j, 1);
        msg(place, `No se pudo subir ${fails > 1 ? fails + " archivos" : isVid ? "un vídeo" : "una foto"}: ${e.message}`);
      }
      render(place);
    }
    btn.removeAttribute("aria-busy");
    orderPlaces();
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
  const lbImg = lb.querySelector("img"), lbTxt = lb.querySelector("p"), lbVid = lb.querySelector("video");
  let cur = { place: null, i: 0 };
  function openLb(place, i) { cur = { place, i }; showLb(); lb.classList.add("on"); lb.querySelector('[data-a="close"]').focus(); }
  function showLb() {
    const list = (albums[cur.place] || []).filter((x) => !x.pending);
    if (!list.length) return closeLb();
    cur.i = (cur.i + list.length) % list.length;
    const ph = list[cur.i];
    markSeen(ph);
    lbVid.pause();
    if (ph.v) { lbImg.hidden = true; lbImg.removeAttribute("src"); lbVid.hidden = false; lbVid.poster = thumbSrc(ph); lbVid.src = ph.localVid || imgUrl(ph.id); }
    else { lbVid.hidden = true; lbVid.removeAttribute("src"); lbVid.load(); lbImg.hidden = false; lbImg.src = ph.local || imgUrl(ph.id); }
    const d = new Date(whenOf(ph));
    lbTxt.textContent = `${ph.by} · ${d.toLocaleDateString("es-ES", { weekday: "long", day: "numeric" })} ${d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })} · ${cur.i + 1}/${list.length}`;
    lb.querySelector('[data-a="open"]').href = imgUrl(ph.id);
    lb.querySelector('[data-a="del"]').hidden = !mine[ph.id];
    lb.querySelector(".mv").hidden = true;
    const cb = lb.querySelector('[data-a="cover"]');
    cb.hidden = !placeData[cur.place];
    const isCov = coverOf(cur.place) === ph;
    cb.textContent = isCov ? "★ Es la portada" : "Poner de portada";
    cb.disabled = isCov;
  }
  function closeLb() { lb.classList.remove("on"); lbVid.pause(); }
  lb.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-a]")?.dataset.a;
    if (e.target === lb || a === "close") return closeLb();
    if (a === "prev") { cur.i--; showLb(); }
    if (a === "next") { cur.i++; showLb(); }
    if (a === "move") {
      const box = lb.querySelector(".mv");
      if (!box.hidden) { box.hidden = true; return; }
      box.textContent = "";
      const t = document.createElement("p"); t.textContent = "¿A qué lugar la movemos?"; box.append(t);
      for (const card of formSec.parentNode.querySelectorAll(":scope > article.card")) {
        if (card.id === cur.place) continue;
        const b = document.createElement("button"); b.type = "button"; b.dataset.to = card.id;
        b.textContent = card.querySelector("h2")?.textContent || card.id; box.append(b);
      }
      box.hidden = false;
      return;
    }
    const toBtn = e.target.closest("[data-to]");
    if (toBtn) {
      const pid = cur.place, to = toBtn.dataset.to;
      const ph = albums[pid].filter((x) => !x.pending)[cur.i];
      const box = lb.querySelector(".mv");
      box.querySelectorAll("button").forEach((b) => (b.disabled = true));
      try {
        const r = await api("/api/photo/" + encodeURIComponent(ph.id) + "/move?to=" + encodeURIComponent(to), { method: "POST" });
        if (mine[ph.id]) { mine[r.id] = mine[ph.id]; delete mine[ph.id]; LS.set("vienaMine", mine); }
        if (placeData[pid] && placeData[pid].cover === ph.id) placeData[pid].cover = "";
        albums[pid].splice(albums[pid].indexOf(ph), 1);
        (albums[to] ||= []).push(Object.assign(ph, { id: r.id }));
        albums[to].sort((x, y) => (x.pending - y.pending) || (whenOf(x) - whenOf(y)));
        render(pid); render(to); orderPlaces();
        lbTxt.textContent = "Movida a " + toBtn.textContent + ".";
        box.hidden = true;
        setTimeout(showLb, 1200);
      } catch (err) { lbTxt.textContent = err.message; box.querySelectorAll("button").forEach((b) => (b.disabled = false)); }
      return;
    }
    if (a === "cover") {
      const pid = cur.place;
      const ph = albums[pid].filter((x) => !x.pending)[cur.i];
      const cb = e.target.closest("button");
      cb.disabled = true; cb.textContent = "Guardando…";
      try {
        coverPending[pid] = 1;
        await api("/api/places/cover?id=" + encodeURIComponent(pid) + "&photo=" + encodeURIComponent(ph.id), { method: "PUT" });
        placeData[pid].cover = ph.id;
        showCover(pid);
        showLb();
        setTimeout(() => { delete coverPending[pid]; }, 90000);
      } catch (err) { delete coverPending[pid]; lbTxt.textContent = err.message; cb.disabled = false; cb.textContent = "Poner de portada"; }
      return;
    }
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

  function bindSection(sec) {
    const place = sec.dataset.place;
    const input = sec.querySelector('input[type="file"]');
    const btn = sec.querySelector(".up");
    input.addEventListener("change", () => {
      const files = [...input.files];
      input.value = "";
      if (files.length) upload(place, files, btn);
    });
  }
  sections.forEach(bindSection);

  // ---- Lugares descubiertos (añadidos por la familia) ----
  function placeCard(pl) {
    const art = document.createElement("article");
    art.className = "card extra-card";
    art.id = pl.id;
    const head = document.createElement("div"); head.className = "head";
    const no = document.createElement("span"); no.className = "no"; no.textContent = "★";
    const hd = document.createElement("div");
    const h2 = document.createElement("h2"); h2.textContent = pl.name;
    const sub = document.createElement("div"); sub.className = "sub"; sub.textContent = "Añadido por " + pl.by + " · " + fmtWhen(pl.t);
    hd.append(h2, sub); head.append(no, hd); art.append(head);
    placeData[pl.id] = pl;
    const cov = document.createElement("img"); cov.className = "heroimg cover"; cov.alt = pl.name; cov.hidden = true;
    cov.addEventListener("click", () => { const ph = coverOf(pl.id); const L = (albums[pl.id] || []).filter((x) => !x.pending); if (ph) openLb(pl.id, L.indexOf(ph)); });
    art.append(cov);
    if (pl.note) { const pn = document.createElement("p"); pn.textContent = pl.note; art.append(pn); }
    const sec = document.createElement("section");
    sec.className = "fam"; sec.dataset.place = pl.id;
    sec.innerHTML = '<div class="fam-h"><h3>Fotos de la familia <span class="fam-n" data-count></span></h3><label class="up"><input type="file" accept="image/*,video/*" multiple>＋ Subir fotos</label></div><div class="grid"></div><p class="empty"></p><p class="msg" hidden></p>';
    sec.querySelector(".empty").textContent = "Todavía no hay fotos de " + pl.name + ".";
    art.append(sec);
    if (mineP[pl.id]) {
      const del = document.createElement("button"); del.type = "button"; del.className = "delplace"; del.textContent = "Quitar este lugar";
      del.addEventListener("click", async () => {
        if (del.dataset.sure !== "1") { del.dataset.sure = "1"; del.textContent = "¿Seguro? Pulsa otra vez"; setTimeout(() => { del.dataset.sure = ""; del.textContent = "Quitar este lugar"; }, 4000); return; }
        try {
          await api("/api/places?id=" + encodeURIComponent(pl.id), { method: "DELETE", headers: { "x-del": mineP[pl.id] } });
          delete mineP[pl.id]; LS.set("vienaMinePlaces", mineP);
          art.remove(); sections = sections.filter((x) => x !== sec); delete albums[pl.id]; known.delete(pl.id);
        } catch (e) { msg(pl.id, e.message); del.dataset.sure = ""; del.textContent = "Quitar este lugar"; }
      });
      art.append(del);
    }
    return { art, sec };
  }
  const known = new Set();
  const coverPending = {};
  async function loadPlaces() {
    const { places } = await api("/api/places");
    const ids = new Set(places.map((p) => p.id));
    for (const pl of places) {
      if (known.has(pl.id)) { if (placeData[pl.id] && !coverPending[pl.id]) { placeData[pl.id].cover = pl.cover || ""; showCover(pl.id); } continue; }
      known.add(pl.id);
      const { art, sec } = placeCard(pl);
      addCard(art);
      sections.push(sec);
      bindSection(sec);
      render(pl.id);
    }
    for (const id of [...known]) if (!ids.has(id) && !(Date.now() - (justAdded[id] || 0) < 120000)) {
      document.getElementById(id)?.remove(); known.delete(id); sections = sections.filter((x) => x.dataset.place !== id);
    }
    document.getElementById("extra-empty").hidden = known.size > 0;
  }
  const justAdded = {};
  // Ordena los lugares descubiertos por la fecha de su primera foto (o la de alta si aún no tiene)
  // Ordena todas las paradas (ruta y descubiertas) según se visitan:
  // fecha de la primera foto; si aún no hay fotos, la hora prevista (ruta) o la de alta (descubiertos).
  function orderPlaces() {
    const cards = [...formSec.parentNode.querySelectorAll(":scope > article.card")];
    const key = (el) => {
      const L = (albums[el.id] || []).filter((x) => !x.pending);
      if (L.length) return Math.min(...L.map(whenOf));
      const pl = PLAN[el.id];
      if (pl) return Date.UTC(2026, 11, pl[0], pl[1] - 1, pl[2]);
      return placeData[el.id]?.t || 0;
    };
    const keys = new Map(cards.map((el, i) => [el, [key(el), i]]));
    const sorted = [...cards].sort((a, b) => (keys.get(a)[0] - keys.get(b)[0]) || (keys.get(a)[1] - keys.get(b)[1]));
    if (sorted.some((el, i) => el !== cards[i])) sorted.forEach((el) => addCard(el));
  }

  const addf = document.getElementById("addf");
  addf.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("np-name"), note = document.getElementById("np-note"), m = document.getElementById("np-msg"), b = addf.querySelector("button");
    m.hidden = true;
    if (!who.value.trim()) { m.textContent = "Escribe tu nombre arriba (en «El recorrido») antes de añadir un lugar."; m.hidden = false; who.focus(); return; }
    if (!name.value.trim()) { name.focus(); return; }
    b.disabled = true;
    try {
      const pl = await api("/api/places", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: name.value.trim(), note: note.value.trim(), by: who.value.trim(), me: LS.get("vienaSubId", "") }) });
      mineP[pl.id] = pl.delToken; LS.set("vienaMinePlaces", mineP);
      justAdded[pl.id] = Date.now();
      known.add(pl.id);
      const { art, sec } = placeCard(pl);
      addCard(art); sections.push(sec); bindSection(sec); render(pl.id);
      document.getElementById("extra-empty").hidden = true;
      name.value = ""; note.value = "";
      art.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) { m.textContent = "No se pudo añadir: " + err.message; m.hidden = false; }
    b.disabled = false;
  });

  if (!KEY) {
    // Sin código: si el servidor no exige código, funciona igual; si lo exige, avisamos.
    fetch("/api/photos").then((r) => {
      if (r.status === 401) {
        document.getElementById("nokey").hidden = false;
        sections.forEach((s) => (s.hidden = true));
        document.getElementById("descubiertos").hidden = true;
      } else loadAll();
    }).catch(() => {});
  } else loadAll();

  // Refresca al volver a la pestaña y cada minuto, para ver lo que suben los demás.
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !lb.classList.contains("on")) loadAll(); });
  setInterval(() => { if (!document.hidden && !lb.classList.contains("on")) loadAll(); }, 60000);

  // ---- Ver todo: todas las fotos a pantalla completa, en orden de visita ----
  const ss = document.getElementById("ss"), track = document.getElementById("ss-track");
  const ssPos = document.getElementById("ss-pos"), ssSel = document.getElementById("ss-sel");
  const ssBot = document.getElementById("ss-bot"), ssDl = document.getElementById("ss-dl"), ssAll = document.getElementById("ss-all"), ssMsg = document.getElementById("ss-msg");
  let slides = [], ssIdx = 0, selMode = false;
  const chosen = new Map(); // id -> Promise<File>
  const placeTitle = (id) => document.querySelector("#" + CSS.escape(id) + " h2")?.textContent || "";
  function allPhotos(only) {
    const out = [];
    for (const card of formSec.parentNode.querySelectorAll(":scope > article.card")) {
      if (typeof only === "string" && card.id !== only) continue;
      for (const ph of (albums[card.id] || []).filter((x) => !x.pending)) if (typeof only !== "function" || only(ph)) out.push({ ...ph, place: card.id, pname: placeTitle(card.id) });
    }
    return out;
  }
  function loadNear(i) {
    if (slides[i]) markSeen(slides[i].ph);
    for (let j = i - 2; j <= i + 2; j++) {
      const sl = slides[j]; if (!sl) continue;
      const im = sl.el.querySelector(".ss-media");
      if (!im.getAttribute("src")) im.src = sl.ph.v ? (sl.ph.localVid || imgUrl(sl.ph.id)) : (sl.ph.local || imgUrl(sl.ph.id));
    }
  }
  function updPos() {
    ssPos.textContent = slides.length ? (ssIdx + 1) + " / " + slides.length : "Todavía no hay fotos";
    ssDl.textContent = "Guardar (" + chosen.size + ")";
    ssDl.disabled = chosen.size === 0;
  }
  function fileFor(ph, n) {
    const slug = (ph.pname || "viena").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
    return fetch(ph.v ? (ph.localVid || imgUrl(ph.id)) : (ph.local || imgUrl(ph.id))).then((r) => { if (!r.ok) throw new Error("No se pudo descargar un archivo"); return r.blob(); })
      .then((b) => { const t = b.type || (ph.v ? "video/mp4" : "image/jpeg"); const ext = t.includes("quicktime") ? "mov" : t.includes("webm") ? "webm" : t.includes("mp4") ? "mp4" : "jpg"; return new File([b], "viena-" + slug + "-" + n + "." + ext, { type: t }); });
  }
  function toggleSel(i) {
    const sl = slides[i]; if (!sl) return;
    if (chosen.has(sl.ph.id)) { chosen.delete(sl.ph.id); sl.el.classList.remove("sel"); }
    else { const p = fileFor(sl.ph, i + 1); p.catch(() => {}); chosen.set(sl.ph.id, p); sl.el.classList.add("sel"); }
    updPos();
  }
  function openAll(only) {
    slides = allPhotos(typeof only === "string" || typeof only === "function" ? only : null).map((ph, i) => {
      const el = document.createElement("figure"); el.className = "ss-slide";
      let im;
      if (ph.v) { im = document.createElement("video"); im.controls = true; im.playsInline = true; im.preload = "none"; im.poster = thumbSrc(ph); im.dataset.v = "1"; }
      else { im = document.createElement("img"); im.alt = ph.pname; im.decoding = "async"; }
      im.className = "ss-media";
      const cap = document.createElement("figcaption");
      const b = document.createElement("b"); b.textContent = ph.pname;
      const d = new Date(whenOf(ph));
      cap.append(b, document.createTextNode(ph.by + " · " + d.toLocaleDateString("es-ES", { weekday: "long", day: "numeric" }) + ", " + d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })));
      const chk = document.createElement("span"); chk.className = "chk"; chk.textContent = "✓";
      el.append(chk, im, cap);
      if (chosen.has(ph.id)) el.classList.add("sel");
      el.addEventListener("click", () => { if (selMode) toggleSel(i); });
      return { el, ph };
    });
    for (const id of [...chosen.keys()]) if (!slides.some((s) => s.ph.id === id)) chosen.delete(id);
    track.replaceChildren(...slides.map((s) => s.el));
    ssIdx = 0; ss.hidden = false; document.body.style.overflow = "hidden";
    track.scrollLeft = 0; loadNear(0); updPos(); ssMsg.textContent = "";
    if (typeof only === "string" && slides.length > 1) play(true); else play(false);
  }
  function closeAll() { track.querySelectorAll("video").forEach((v) => v.pause()); play(false); ss.hidden = true; document.body.style.overflow = ""; track.replaceChildren(); }
  // Presentación automática (cada 4 s); se para al tocar o deslizar
  const ssPlay = document.getElementById("ss-play");
  let timer = null;
  function play(on) {
    clearInterval(timer); timer = null;
    if (on && slides.length > 1) timer = setInterval(() => { const v = slides[ssIdx]?.el.querySelector("video"); if (v && !v.paused && !v.ended) return; go(ssIdx + 1 >= slides.length ? 0 : ssIdx + 1); }, 4000);
    ssPlay.textContent = timer ? "⏸ Pausa" : "▶ Presentar";
    ssPlay.classList.toggle("on", !!timer);
  }
  ssPlay.addEventListener("click", () => play(!timer));
  track.addEventListener("touchstart", () => { if (timer) play(false); }, { passive: true });
  function go(i) { i = Math.max(0, Math.min(slides.length - 1, i)); track.scrollTo({ left: i * track.clientWidth, behavior: "smooth" }); }
  let st;
  track.addEventListener("scroll", () => {
    clearTimeout(st);
    st = setTimeout(() => { const i = Math.min(slides.length - 1, Math.max(0, Math.round(track.scrollLeft / track.clientWidth))); if (i !== ssIdx) { ssIdx = i; updPos(); slides.forEach((s2, j) => { if (j !== i) s2.el.querySelector("video")?.pause(); }); } loadNear(ssIdx); }, 60);
  }, { passive: true });
  document.querySelectorAll("[data-seeall]").forEach((b) => b.addEventListener("click", () => openAll()));
  document.getElementById("newbar").addEventListener("click", () => openAll(isNew));
  document.getElementById("ss-close").addEventListener("click", closeAll);
  document.getElementById("ss-prev").addEventListener("click", () => go(ssIdx - 1));
  document.getElementById("ss-next").addEventListener("click", () => go(ssIdx + 1));
  addEventListener("keydown", (e) => {
    if (ss.hidden) return;
    if (e.key === "Escape") closeAll();
    if (e.key === "ArrowLeft") go(ssIdx - 1);
    if (e.key === "ArrowRight") go(ssIdx + 1);
  });
  ssSel.addEventListener("click", () => {
    selMode = !selMode;
    ss.classList.toggle("selmode", selMode); ssSel.classList.toggle("on", selMode);
    ssSel.textContent = selMode ? "Listo" : "Seleccionar";
    ssBot.hidden = !selMode; ssMsg.textContent = selMode ? "Toca las fotos que quieras guardar." : "";
  });
  ssAll.addEventListener("click", () => {
    const all = slides.every((s) => chosen.has(s.ph.id));
    slides.forEach((s, i) => { if (all === chosen.has(s.ph.id)) toggleSel(i); });
  });
  ssDl.addEventListener("click", async () => {
    if (!chosen.size) return;
    ssDl.disabled = true; ssMsg.textContent = "Preparando " + chosen.size + (chosen.size > 1 ? " fotos…" : " foto…");
    let files;
    try { files = await Promise.all([...chosen.values()]); }
    catch (e) { ssMsg.textContent = e.message + ". Revisa la conexión y vuelve a intentarlo."; ssDl.disabled = false; return; }
    try {
      if (navigator.canShare && navigator.canShare({ files })) {
        await navigator.share({ files });
        ssMsg.textContent = "Listo. En iPhone elige «Guardar imágenes» para pasarlas a Fotos.";
      } else {
        files.forEach((f, i) => setTimeout(() => {
          const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name;
          document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        }, i * 400));
        ssMsg.textContent = "Descargando " + files.length + (files.length > 1 ? " fotos." : " foto.");
      }
    } catch (e) {
      if (e.name === "AbortError") ssMsg.textContent = "";
      else ssMsg.textContent = "Las fotos ya están preparadas: pulsa «Guardar» otra vez.";
    }
    ssDl.disabled = false;
  });
  // Botón flotante «Ver todo» visible cuando ya hay fotos
  const fab = document.querySelector(".fab");
  setInterval(() => { fab.hidden = !Object.values(albums).some((L) => L.some((x) => !x.pending)); }, 2000);

  // ---- Película del viaje (versiones vertical, horizontal u original) ----
  (async () => {
    try {
      const all = await api("/api/movie?all=1");
      const vers = [["v", "📱 Vertical (móvil)"], ["h", "📺 Horizontal (tele)"], ["o", "Película anterior"]].filter(([k]) => all[k] && all[k].parts);
      const list = all.v || all.h ? vers.filter(([k]) => k !== "o") : vers;
      if (!list.length) return;
      const b = document.getElementById("moviebtn"); b.hidden = false;
      const m0 = all[list[0][0]];
      b.textContent = "🎬 Ver la película del viaje (" + Math.round((m0.duration || 600) / 60) + " min)";
      const box = document.getElementById("movie"), v = box.querySelector("video"), a = box.querySelector("a"), info = box.querySelector(".mv-info");
      const bar = box.querySelector(".mv-bar");
      let sw = null;
      if (list.length > 1) { sw = document.createElement("div"); sw.className = "mv-ver"; bar.before(sw); }
      const pick = (k, play) => {
        const m = all[k];
        const src = "/api/movie.mp4?k=" + encodeURIComponent(KEY) + (k === "o" ? "" : "&v=" + k) + "&t=" + (m.t || 0);
        v.src = src; a.href = src + "&dl=1";
        a.setAttribute("download", "Viena-familia-2026" + (k === "v" ? "-vertical" : k === "h" ? "-horizontal" : "") + ".mp4");
        info.textContent = (m.photos || "") + " fotos y " + (m.videos || 0) + " vídeos · " + Math.round((m.duration || 0) / 60) + " min · " + Math.round((m.size || 0) / 1e6) + " MB";
        if (sw) sw.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x.dataset.k === k));
        if (play) v.play().catch(() => {});
      };
      if (sw) for (const [k, label] of list) { const x = document.createElement("button"); x.type = "button"; x.dataset.k = k; x.textContent = label; x.addEventListener("click", () => pick(k, true)); sw.append(x); }
      b.addEventListener("click", () => { pick(list[0][0], true); box.hidden = false; document.body.style.overflow = "hidden"; });
      bar.querySelector("button").addEventListener("click", () => { v.pause(); box.hidden = true; document.body.style.overflow = ""; });
    } catch {}
  })();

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
