// Montaje de la película del viaje: selecciona las mejores fotos (sin casi-duplicados),
// las monta con títulos, movimiento y fundidos, y codifica un MP4 1080p con la música.
{
  const $ = (id) => document.getElementById(id);
  const log = (t) => { $("log").textContent += t + "\n"; $("st").textContent = t; };
  const q = new URL(location.href).searchParams;
  const KEY = q.get("k") || "", ADMIN = q.get("admin") || "";
  const DUR = +q.get("dur") || 600, FPS = 30, W = 1920, H = 1080, BITRATE = 4_000_000;
  const api = (p, o = {}) => fetch(p, { ...o, headers: { "x-key": KEY, ...(o.headers || {}) } }).then(async (r) => { if (!r.ok) throw new Error(p + " → " + r.status + " " + (await r.text()).slice(0, 120)); return r; });
  const imgUrl = (id) => "/api/photo/" + encodeURIComponent(id) + "?k=" + encodeURIComponent(KEY);
  const NAMES = { "rathausplatz": "Rathausplatz", "maria-theresien-platz": "Maria-Theresien-Platz", "schonbrunn": "Schönbrunn", "naschmarkt": "Naschmarkt", "karlskirche": "Karlskirche", "belvedere": "Belvedere", "hundertwasserhaus": "Hundertwasserhaus", "hofburg": "Hofburg", "opera": "Ópera Estatal", "prater": "Prater" };
  const PLAN = { "rathausplatz": [20, 16, 0], "maria-theresien-platz": [20, 18, 0], "schonbrunn": [21, 9, 0], "naschmarkt": [21, 12, 30], "karlskirche": [21, 14, 15], "belvedere": [21, 15, 45], "hundertwasserhaus": [22, 9, 30], "hofburg": [22, 11, 0], "opera": [22, 15, 15], "prater": [22, 17, 0] };
  const whenOf = (p) => p.taken || p.t;
  const fmtDay = (t) => new Date(t).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Vienna" });
  let seedN = 7; const rnd = () => ((seedN = (seedN * 16807) % 2147483647) / 2147483647);

  // ---------- análisis de cada foto ----------
  async function analyse(ph) {
    const blob = await (await api(imgUrl(ph.id))).blob();
    const bmp = await createImageBitmap(blob);
    ph.blob = blob; ph.w = bmp.width; ph.h = bmp.height;
    // calidad en 384 px
    const s = 384 / Math.max(bmp.width, bmp.height), w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
    const c = new OffscreenCanvas(w, h), x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(bmp, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
    let sum = 0, clip = 0, rg = 0, yb = 0, rg2 = 0, yb2 = 0;
    for (let i = 0, j = 0; i < d.length; i += 4, j++) {
      const r = d[i], gg = d[i + 1], b = d[i + 2], y = 0.299 * r + 0.587 * gg + 0.114 * b;
      g[j] = y; sum += y; if (y < 6 || y > 250) clip++;
      const a = r - gg, bb = 0.5 * (r + gg) - b; rg += a; yb += bb; rg2 += a * a; yb2 += bb * bb;
    }
    const n = w * h, mean = sum / n / 255;
    let lap = 0, lap2 = 0;
    for (let yy = 1; yy < h - 1; yy++) for (let xx = 1; xx < w - 1; xx++) {
      const k = yy * w + xx, L = 4 * g[k] - g[k - 1] - g[k + 1] - g[k - w] - g[k + w]; lap += L; lap2 += L * L;
    }
    const m = (w - 2) * (h - 2), sharp = lap2 / m - (lap / m) ** 2;
    const sdrg = Math.sqrt(rg2 / n - (rg / n) ** 2), sdyb = Math.sqrt(yb2 / n - (yb / n) ** 2);
    const color = Math.sqrt(sdrg ** 2 + sdyb ** 2) + 0.3 * Math.sqrt((rg / n) ** 2 + (yb / n) ** 2);
    ph.score = Math.log(1 + sharp) * 1.0 + color / 40 - Math.abs(mean - 0.47) * 3 - (clip / n) * 4 + (ph.w > ph.h ? 0.35 : 0);
    // huella perceptiva (dHash 16x16 -> 240 bits)
    const hc = new OffscreenCanvas(17, 16), hx = hc.getContext("2d", { willReadFrequently: true });
    hx.drawImage(bmp, 0, 0, 17, 16);
    const hd = hx.getImageData(0, 0, 17, 16).data, bits = [];
    for (let yy = 0; yy < 16; yy++) for (let xx = 0; xx < 16; xx++) {
      const a = (yy * 17 + xx) * 4, b = a + 4;
      bits.push(hd[a] + hd[a + 1] + hd[a + 2] > hd[b] + hd[b + 1] + hd[b + 2] ? 1 : 0);
    }
    ph.hash = bits; bmp.close();
  }
  const ham = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) n += a[i] !== b[i]; return n; };

  // ---------- montaje ----------
  async function main() {
    log("Cargando lugares y fotos…");
    const places = (await (await api("/api/places")).json()).places;
    const photos = (await (await api("/api/photos")).json()).photos;
    const pname = (id) => NAMES[id] || places.find((p) => p.id === id)?.name || id;
    const groups = Object.entries(photos).map(([pid, L]) => ({ pid, name: pname(pid), items: L.slice().sort((a, b) => whenOf(a) - whenOf(b)) }))
      .filter((g) => g.items.length);
    for (const g of groups) g.start = Math.min(...g.items.map(whenOf));
    groups.sort((a, b) => a.start - b.start);

    let done = 0, total = groups.reduce((s, g) => s + g.items.filter((x) => !x.v).length, 0);
    for (const g of groups) for (const ph of g.items) if (!ph.v) {
      try { await analyse(ph); } catch (e) { ph.bad = 1; }
      if (++done % 10 === 0) log("Analizando fotos " + done + "/" + total);
    }
    // casi-duplicados: misma escena con huella parecida -> se queda la mejor
    let removed = 0;
    for (const g of groups) {
      const imgs = g.items.filter((x) => !x.v && !x.bad);
      const keep = [];
      for (const ph of imgs.sort((a, b) => b.score - a.score)) {
        const dup = keep.find((k) => { const dh = ham(k.hash, ph.hash); const dt = Math.abs(whenOf(k) - whenOf(ph)); return dh <= 38 || (dh <= 62 && dt < 180000); });
        if (dup) { removed++; continue; }
        keep.push(ph);
      }
      g.keep = keep; g.vids = g.items.filter((x) => x.v);
    }
    log("Casi-duplicados descartados: " + removed);
    for (const g of groups) {
      const ok = [];
      for (const v of g.vids) {
        const el = document.createElement("video"); el.muted = true; el.preload = "auto"; el.src = imgUrl(v.id);
        const good = await new Promise((res) => { el.onloadeddata = () => res(el.videoWidth > 0); el.onerror = () => res(false); setTimeout(() => res(false), 20000); });
        el.removeAttribute("src"); el.load();
        if (good) ok.push(v); else log("Vídeo no compatible, se omite: " + v.id);
      }
      g.vids = ok;
    }

    // presupuesto de tiempo
    const TITLE = 8, END = 9, SLOT = 4.4, FIRST = 6.0, CLIP = 6.0, XF = 1.1;
    const vids = groups.flatMap((g) => g.vids.map((v) => ({ ...v, place: g.pid })));
    const clipTime = vids.length * CLIP;
    const chapters = groups.filter((g) => g.keep.length || g.vids.length).length;
    let N = Math.floor((DUR - TITLE - END - clipTime - chapters * (FIRST - SLOT)) / SLOT);
    const avail = groups.reduce((s, g) => s + g.keep.length, 0);
    N = Math.min(N, avail);
    // reparto por lugar: raíz cuadrada del número de fotos buenas, mínimo 2
    const wsum = groups.reduce((s, g) => s + Math.sqrt(g.keep.length), 0);
    for (const g of groups) g.quota = Math.min(g.keep.length, Math.max(Math.min(2, g.keep.length), Math.round(N * Math.sqrt(g.keep.length) / wsum)));
    let diff = N - groups.reduce((s, g) => s + g.quota, 0);
    while (diff !== 0) {
      const cand = groups.filter((g) => (diff > 0 ? g.quota < g.keep.length : g.quota > 2)).sort((a, b) => (diff > 0 ? b.keep.length / (b.quota + 1) - a.keep.length / (a.quota + 1) : a.keep.length / a.quota - b.keep.length / b.quota));
      if (!cand.length) break;
      cand[0].quota += diff > 0 ? 1 : -1; diff += diff > 0 ? -1 : 1;
    }
    // secuencia final
    const seq = [];
    for (const g of groups) {
      const chosen = g.keep.slice().sort((a, b) => b.score - a.score).slice(0, g.quota);
      const items = [...chosen.map((p) => ({ kind: "img", ph: p })), ...g.vids.map((v) => ({ kind: "vid", ph: v }))].sort((a, b) => whenOf(a.ph) - whenOf(b.ph));
      if (!items.length) continue;
      // el primer elemento del lugar: su mejor foto horizontal, con el título
      const best = items.filter((i) => i.kind === "img").sort((a, b) => (b.ph.w > b.ph.h) - (a.ph.w > a.ph.h) || b.ph.score - a.ph.score)[0];
      if (best) { items.splice(items.indexOf(best), 1); items.unshift(best); best.title = g.name; best.sub = fmtDay(whenOf(best.ph)); }
      seq.push(...items);
    }
    // duraciones y ajuste fino al total
    for (const it of seq) it.dur = it.kind === "vid" ? CLIP : it.title ? FIRST : SLOT;
    const bestAll = seq.filter((i) => i.kind === "img" && !i.title && i.ph.w > i.ph.h).sort((a, b) => b.ph.score - a.ph.score)[0] || seq.find((i) => i.kind === "img");
    if (!bestAll.title) seq.splice(seq.indexOf(bestAll), 1);
    const intro = { kind: "img", ph: bestAll.ph, dur: TITLE, intro: true };
    const outro = { kind: "img", ph: bestAll.ph, dur: END, outro: true };
    const all = [intro, ...seq, outro];
    const sumD = all.reduce((s, i) => s + i.dur, 0), overlap = (all.length - 1) * XF;
    const k = (DUR + overlap) / sumD; all.forEach((i) => (i.dur *= k));
    let t = 0; for (const it of all) { it.t0 = t; t += it.dur - XF; it.t1 = it.t0 + it.dur; }
    log("Secuencia: " + seq.filter((i) => i.kind === "img").length + " fotos, " + vids.length + " vídeos, " + chapters + " lugares · " + (all[all.length - 1].t1).toFixed(1) + " s");
    $("summary").textContent = groups.map((g) => g.name + ": " + g.quota + "/" + g.items.length).join(" · ");

    // ---------- preparación de cada plano ----------
    async function prepare(it) {
      if (it.ready) return;
      if (it.kind === "img") {
        const bmp = await createImageBitmap(it.ph.blob, { resizeWidth: it.ph.w >= it.ph.h ? Math.min(2400, it.ph.w) : undefined, resizeHeight: it.ph.w < it.ph.h ? Math.min(1600, it.ph.h) : undefined, resizeQuality: "high" });
        it.bmp = bmp;
        it.portrait = bmp.width / bmp.height < 1.25;
        if (it.portrait) it.bg = await blurredBg(bmp);
        const r = rnd(); it.zoomIn = r < 0.5; it.px = (rnd() - 0.5) * 0.08; it.py = (rnd() - 0.5) * 0.06;
      } else {
        const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "auto"; v.crossOrigin = "anonymous";
        v.src = imgUrl(it.ph.id);
        await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error("vídeo")); setTimeout(res, 15000); });
        it.video = v; it.vdur = v.duration || 0; it.vstart = Math.max(0, Math.min(1, it.vdur - it.dur));
        it.portrait = v.videoWidth / v.videoHeight < 1.25;
        if (it.portrait && v.videoWidth) { v.currentTime = it.vstart; await seekDone(v); it.bg = await blurredBg(v); }
      }
      it.ready = true;
    }
    const seekDone = (v) => new Promise((res) => { const f = () => { v.removeEventListener("seeked", f); res(); }; v.addEventListener("seeked", f); setTimeout(res, 3000); });
    async function blurredBg(src) {
      const c = new OffscreenCanvas(W, H), x = c.getContext("2d");
      const sw = src.videoWidth || src.width, sh = src.videoHeight || src.height, s = Math.max(W / sw, H / sh) * 1.15;
      x.filter = "blur(38px) brightness(0.55) saturate(1.2)";
      x.drawImage(src, (W - sw * s) / 2, (H - sh * s) / 2, sw * s, sh * s);
      return c.transferToImageBitmap();
    }
    function release(it) { if (it.bmp) { it.bmp.close(); it.bmp = null; } if (it.bg) { it.bg.close(); it.bg = null; } if (it.video) { it.video.removeAttribute("src"); it.video.load(); it.video = null; } it.ready = false; }

    const cv = new OffscreenCanvas(W, H), cx = cv.getContext("2d");
    const ease = (u) => u * u * (3 - 2 * u);
    async function drawItem(it, tl, alpha) {
      const u = Math.min(1, Math.max(0, tl / it.dur));
      cx.globalAlpha = alpha;
      if (it.kind === "img") {
        const b = it.bmp, z = it.zoomIn ? 1.0 + 0.10 * ease(u) : 1.10 - 0.10 * ease(u);
        if (it.portrait) {
          cx.drawImage(it.bg, 0, 0);
          const s = (H * 0.94 / b.height) * (1 + 0.04 * ease(u)), w = b.width * s, h = b.height * s;
          cx.shadowColor = "rgba(0,0,0,.55)"; cx.shadowBlur = 40;
          cx.drawImage(b, (W - w) / 2, (H - h) / 2, w, h); cx.shadowBlur = 0;
        } else {
          const s = Math.max(W / b.width, H / b.height) * z, w = b.width * s, h = b.height * s;
          const ox = (W - w) / 2 + it.px * W * (u - 0.5), oy = (H - h) / 2 + it.py * H * (u - 0.5);
          cx.drawImage(b, ox, oy, w, h);
        }
      } else if (it.video) {
        const v = it.video, target = Math.min(it.vdur - 0.05, it.vstart + tl);
        if (Math.abs(v.currentTime - target) > 0.01) { v.currentTime = Math.max(0, target); await seekDone(v); }
        const vw = v.videoWidth, vh = v.videoHeight;
        if (it.portrait) { if (it.bg) cx.drawImage(it.bg, 0, 0); const s = H / vh, w = vw * s; cx.drawImage(v, (W - w) / 2, 0, w, H); }
        else { const s = Math.max(W / vw, H / vh), w = vw * s, h = vh * s; cx.drawImage(v, (W - w) / 2, (H - h) / 2, w, h); }
      }
      // textos
      const ta = (a0, a1, b0, b1) => Math.min(1, Math.max(0, (tl - a0) / (a1 - a0))) * Math.min(1, Math.max(0, (b1 - tl) / (b1 - b0)));
      if (it.title || it.intro || it.outro) {
        const k = it.intro ? ta(0.6, 2.0, it.dur - 2.2, it.dur - 0.8) : it.outro ? ta(1.0, 2.6, it.dur, it.dur + 1) : ta(0.5, 1.4, it.dur - 1.9, it.dur - 0.9);
        if (k > 0) {
          cx.globalAlpha = alpha * k;
          const gr = cx.createLinearGradient(0, H * 0.45, 0, H); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,0.72)");
          if (it.intro || it.outro) { cx.fillStyle = "rgba(0,0,0,0.38)"; cx.fillRect(0, 0, W, H); } else { cx.fillStyle = gr; cx.fillRect(0, H * 0.45, W, H * 0.55); }
          cx.fillStyle = "#fff"; cx.shadowColor = "rgba(0,0,0,.6)"; cx.shadowBlur = 18;
          if (it.intro) {
            cx.textAlign = "center";
            cx.font = "500 46px 'Cormorant Garamond', Georgia, serif"; cx.fillText("Familia " + FAMILY, W / 2, H / 2 - 120);
            cx.font = "700 150px 'Playfair Display', Georgia, serif"; cx.fillText("Viena", W / 2, H / 2 + 40);
            cx.font = "500 44px 'Cormorant Garamond', Georgia, serif"; cx.fillText("19 – 23 de diciembre de 2026", W / 2, H / 2 + 130);
          } else if (it.outro) {
            cx.textAlign = "center";
            cx.font = "700 110px 'Playfair Display', Georgia, serif"; cx.fillText("Auf Wiedersehen, Wien", W / 2, H / 2);
            cx.font = "500 44px 'Cormorant Garamond', Georgia, serif"; cx.fillText("Familia " + FAMILY + " · Navidad 2026", W / 2, H / 2 + 90);
          } else {
            cx.textAlign = "left";
            cx.font = "700 96px 'Playfair Display', Georgia, serif"; cx.fillText(it.title, 110, H - 150);
            cx.font = "italic 500 44px 'Cormorant Garamond', Georgia, serif"; cx.fillText(it.sub.charAt(0).toUpperCase() + it.sub.slice(1), 114, H - 85);
          }
          cx.shadowBlur = 0;
        }
      }
      cx.globalAlpha = 1;
    }

    // ---------- codificación ----------
    const vcfg = { codec: "avc1.640028", width: W, height: H, bitrate: BITRATE, framerate: FPS, avc: { format: "avc" }, latencyMode: "quality" };
    const sup = await VideoEncoder.isConfigSupported(vcfg);
    if (!sup.supported) throw new Error("Este navegador no codifica H.264");
    log("Descargando música…");
    const aac = new Uint8Array(await (await fetch("/vals.aac")).arrayBuffer());
    const frames = []; for (let p = 0; p + 7 < aac.length;) {
      if (aac[p] !== 0xff || (aac[p + 1] & 0xf0) !== 0xf0) { p++; continue; }
      const prot = !(aac[p + 1] & 1), len = ((aac[p + 3] & 3) << 11) | (aac[p + 4] << 3) | (aac[p + 5] >> 5), hl = prot ? 9 : 7;
      frames.push({ h: aac.subarray(p, p + 7), d: aac.subarray(p + hl, p + len) }); p += len;
    }
    const h0 = frames[0].h, profile = ((h0[2] >> 6) & 3) + 1, fi = (h0[2] >> 2) & 15, chc = ((h0[2] & 1) << 2) | (h0[3] >> 6);
    const SRATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350], sr = SRATES[fi];
    const asc = new Uint8Array([(profile << 3) | (fi >> 1), ((fi & 1) << 7) | (chc << 3)]);
    const muxer = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: "avc", width: W, height: H, frameRate: FPS }, audio: { codec: "aac", numberOfChannels: chc, sampleRate: sr }, fastStart: "in-memory" });
    const fdur = 1024 / sr * 1e6;
    frames.forEach((f, i) => { const ts = Math.round(i * fdur); if (ts < DUR * 1e6) muxer.addAudioChunkRaw(f.d, "key", ts, Math.round(fdur), i === 0 ? { decoderConfig: { codec: "mp4a.40." + profile, numberOfChannels: chc, sampleRate: sr, description: asc } } : undefined); });
    log("Música lista (" + frames.length + " bloques AAC)");

    let encErr = null;
    const enc = new VideoEncoder({ output: (ch, meta) => muxer.addVideoChunk(ch, meta), error: (e) => (encErr = e) });
    enc.configure(vcfg);
    const NF = DUR * FPS; let idx = 0; const t0 = performance.now();
    const prev = $("prev").getContext("2d");
    for (let f = 0; f < NF; f++) {
      if (encErr) throw encErr;
      const tt = f / FPS;
      while (idx < all.length - 1 && all[idx].t1 <= tt) { release(all[idx]); idx++; }
      const cur = all[idx], nxt = all[idx + 1];
      await prepare(cur); if (nxt && tt > nxt.t0 - 3) await prepare(nxt);
      cx.fillStyle = "#000"; cx.fillRect(0, 0, W, H);
      await drawItem(cur, tt - cur.t0, 1);
      if (nxt && tt >= nxt.t0) { const a = Math.min(1, (tt - nxt.t0) / XF); await drawItem(nxt, tt - nxt.t0, ease(a)); }
      if (tt < 1.2) { cx.fillStyle = "rgba(0,0,0," + (1 - tt / 1.2) + ")"; cx.fillRect(0, 0, W, H); }
      if (tt > DUR - 3) { cx.fillStyle = "rgba(0,0,0," + Math.min(1, (tt - (DUR - 3)) / 2.5) + ")"; cx.fillRect(0, 0, W, H); }
      const vf = new VideoFrame(cv, { timestamp: Math.round(tt * 1e6), duration: Math.round(1e6 / FPS) });
      enc.encode(vf, { keyFrame: f % (FPS * 2) === 0 }); vf.close();
      while (enc.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 5));
      if (f % 150 === 0) {
        const el = (performance.now() - t0) / 1000, eta = el / (f + 1) * (NF - f - 1);
        log("Montando " + Math.round(tt) + " / " + DUR + " s · faltan ~" + Math.round(eta / 60) + " min");
        prev.drawImage(cv, 0, 0, 480, 270);
      }
    }
    await enc.flush(); muxer.finalize();
    const buf = muxer.target.buffer;
    log("Película lista: " + (buf.byteLength / 1e6).toFixed(1) + " MB. Subiendo…");
    const P = 20_000_000, parts = Math.ceil(buf.byteLength / P);
    for (let i = 0; i < parts; i++) {
      await api("/api/movie/part?i=" + i, { method: "PUT", headers: { "x-del": ADMIN, "content-type": "application/octet-stream" }, body: buf.slice(i * P, Math.min(buf.byteLength, (i + 1) * P)) });
      log("Subida parte " + (i + 1) + "/" + parts);
    }
    await api("/api/movie/commit", { method: "POST", headers: { "x-del": ADMIN, "content-type": "application/json" }, body: JSON.stringify({ parts, size: buf.byteLength, duration: DUR, photos: seq.filter((i) => i.kind === "img").length, videos: vids.length }) });
    log("✅ TERMINADO: película subida (" + (buf.byteLength / 1e6).toFixed(1) + " MB)");
    $("done").hidden = false;
  }
  let FAMILY = "";
  $("go").addEventListener("click", async () => {
    $("go").disabled = true;
    try { FAMILY = $("fam").value.trim(); await Promise.all(["700 96px 'Playfair Display'", "500 44px 'Cormorant Garamond'", "italic 500 44px 'Cormorant Garamond'"].map((f) => document.fonts.load(f))); await main(); }
    catch (e) { log("❌ ERROR: " + e.message); console.error(e); }
  });
  (async () => {
    const sup = typeof VideoEncoder !== "undefined" ? (await VideoEncoder.isConfigSupported({ codec: "avc1.640028", width: W, height: H, bitrate: BITRATE, framerate: FPS })).supported : false;
    $("cap").textContent = "H.264 1080p en este navegador: " + (sup ? "sí" : "NO");
  })();
}
