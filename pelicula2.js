// Película «de cine» del viaje: música de Mozart (grabaciones libres de Wikimedia Commons),
// cortes al ritmo, picados y contrapicados simulados, barridos, trípticos, cámara lenta,
// etalonaje, grano, títulos y créditos. Versión vertical (1080x1920) u horizontal (1920x1080).
{
  const $ = (id) => document.getElementById(id);
  const log = (t) => { $("log").textContent += t + "\n"; $("st").textContent = t; };
  const q = new URL(location.href).searchParams;
  const KEY = q.get("k") || "", ADMIN = q.get("admin") || "";
  const TEST = +q.get("test") || 1;            // escala de duración (pruebas)
  const NOUP = !!q.get("noup");                // no subir (pruebas)
  const STILLS = (q.get("still") || "").split(",").filter(Boolean).map(Number);
  const MBASE = q.get("mbase") || "";          // música alternativa (pruebas locales)
  const FFBASE = q.get("ffbase") || "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd/";
  const FPS = 30;
  let MODE = "v", W = 1080, H = 1920, BITRATE = 3_200_000, VERT = true;
  const api = (p, o = {}) => fetch(p, { ...o, headers: { "x-key": KEY, ...(o.headers || {}) } }).then(async (r) => { if (!r.ok) throw new Error(p + " → " + r.status + " " + (await r.text()).slice(0, 120)); return r; });
  const imgUrl = (id) => "/api/photo/" + encodeURIComponent(id) + "?k=" + encodeURIComponent(KEY);
  const NAMES = { "rathausplatz": "Rathausplatz", "maria-theresien-platz": "Maria-Theresien-Platz", "schonbrunn": "Schönbrunn", "naschmarkt": "Naschmarkt", "karlskirche": "Karlskirche", "belvedere": "Belvedere", "hundertwasserhaus": "Hundertwasserhaus", "hofburg": "Hofburg", "opera": "Ópera Estatal", "prater": "Prater" };
  const whenOf = (p) => p.taken || p.t;
  const fmtDay = (t) => { const s = new Date(t).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Vienna" }); return s.charAt(0).toUpperCase() + s.slice(1); };
  let seedN = 11; const rnd = () => ((seedN = (seedN * 16807) % 2147483647) / 2147483647);
  const pickW = (opts) => { let s = 0; for (const k in opts) s += opts[k]; let r = rnd() * s; for (const k in opts) { r -= opts[k]; if (r <= 0) return k; } return Object.keys(opts)[0]; };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const ease = (u) => u * u * (3 - 2 * u);
  const easeOut = (u) => 1 - (1 - u) ** 3;
  const easeIO = (u) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);

  const C = "https://upload.wikimedia.org/wikipedia/commons/";
  const MUSIC = [
    { key: "figaro", url: C + "e/e2/Mozart%2C_The_Marriage_of_Figaro_%28overture%29.ogg", from: 0, len: 120, style: "fast", title: "Viena", credit: ["Obertura de «Las bodas de Fígaro»", "Musopen Symphony Orchestra · CC0"] },
    { key: "nacht", url: C + "2/24/Mozart_-_Eine_kleine_Nachtmusik_-_1._Allegro.ogg", from: 0, len: 100, style: "mid", title: "La ciudad imperial", credit: ["«Pequeña serenata nocturna», I. Allegro", "Wikimedia Commons · CC BY-SA 2.0"] },
    { key: "s40", url: C + "a/a8/Mozart_-_Symphony_No._40_in_G_minor%2C_K550_-_I._Molto_allegro_%28Musopen_Symphony%29.flac", from: 0, len: 95, style: "fast", title: "Semmering", credit: ["Sinfonía n.º 40, I. Molto allegro", "Musopen Symphony · dominio público"] },
    { key: "turca", url: C + "4/4e/Mozart-Marsz_turecki-%28Romuald_Greiss%29.ogg", from: 0, len: 100, style: "fun", title: "Sabores de Viena", credit: ["Rondó «alla turca»", "Romuald Greiss · dominio público"] },
    { key: "dies", url: C + "d/d9/Mozart_-_Requiem_%28Krips%29_-_III._Dies_ir%C3%A6.flac", from: 0, len: 110, style: "epic", title: "Catedral y Parlamento", credit: ["Réquiem, «Dies irae»", "Josef Krips · dominio público"] },
    { key: "adagio", url: C + "a/aa/Mozart_Piano_Concerto_23_in_A_major%2C_K_488%2C_II_Adagio._MYAC_Symphony_Orchestra%2C_Amir_Siraj.ogg", from: 0, len: 120, style: "slow", title: "Luces de Viena", credit: ["Concierto para piano n.º 23, Adagio", "Amir Siraj y MYAC Symphony Orchestra · CC BY 3.0"] },
    { key: "jupiter", url: C + "6/6b/Wolfgang_Amadeus_Mozart_-_Symphony_No._41_4th_Movement_%28Jupiter%29%2C_K.551.ogg", from: -105, len: 105, style: "finale", title: "", credit: ["Sinfonía n.º 41 «Júpiter», IV. Molto allegro", "Wikimedia Commons · CC BY-SA 3.0"] },
  ];
  const SR = 48000, OV = 1.6, CREDITS = 26;

  // ---------------- música ----------------
  async function buildAudio() {
    const dctx = new OfflineAudioContext(2, SR, SR);
    const segs = [];
    for (let i = 0; i < MUSIC.length; i++) {
      const M = MUSIC[i];
      log("Descargando música " + (i + 1) + "/" + MUSIC.length + "…");
      const url = MBASE ? MBASE + M.key + ".ogg" : M.url;
      const ab = await (await fetch(url)).arrayBuffer();
      const buf = await dctx.decodeAudioData(ab);
      const L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
      let first = 0; while (first < L.length && Math.abs(L[first]) < 0.004 && Math.abs(R[first]) < 0.004) first++;
      let last = L.length - 1; while (last > 0 && Math.abs(L[last]) < 0.006 && Math.abs(R[last]) < 0.006) last--;
      const startS = first / SR, endS = last / SR + 0.4;
      const len = Math.min(M.len * TEST, endS - startS);
      const from = M.from < 0 ? Math.max(startS, endS - len) : startS + M.from;
      segs.push({ M, L, R, from, len, natEnd: M.from < 0 || from + len >= endS - 0.5 });
    }
    let t = 0;
    for (let i = 0; i < segs.length; i++) { segs[i].t0 = t; segs[i].t1 = t + segs[i].len; t = segs[i].t1 - (i < segs.length - 1 ? OV : 0); }
    const total = segs[segs.length - 1].t1 + 0.6;
    const N = Math.ceil(total * SR), OL = new Float32Array(N), OR = new Float32Array(N);
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i], a = Math.floor(s.from * SR), n = Math.floor(s.len * SR), o = Math.floor(s.t0 * SR);
      let e = 0, c = 0; for (let k = 0; k < n; k += 7) { const v = s.L[a + k] || 0, w = s.R[a + k] || 0; e += v * v + w * w; c += 2; }
      const g = clamp(0.13 / Math.sqrt(e / c + 1e-9), 0.4, 4);
      const fin = i === 0 ? 0.02 : OV, fout = i === segs.length - 1 ? (s.natEnd ? 0.3 : 3) : OV;
      for (let k = 0; k < n && o + k < N; k++) {
        const tt = k / SR; let env = 1;
        if (tt < fin) env = Math.sin((tt / fin) * Math.PI / 2);
        const tr = s.len - tt; if (tr < fout) env *= Math.sin(clamp(tr / fout, 0, 1) * Math.PI / 2);
        OL[o + k] += (s.L[a + k] || 0) * g * env; OR[o + k] += (s.R[a + k] || 0) * g * env;
      }
    }
    // limitador suave
    let pk = 0; for (let k = 0; k < N; k += 3) pk = Math.max(pk, Math.abs(OL[k]), Math.abs(OR[k]));
    const pre = pk > 0.9 ? 1.15 : 1, d = Math.tanh(pre);
    for (let k = 0; k < N; k++) { OL[k] = Math.tanh(OL[k] * pre) / d * 0.95; OR[k] = Math.tanh(OR[k] * pre) / d * 0.95; }
    for (const s of segs) { s.L = s.R = null; }
    return { L: OL, R: OR, total, segs };
  }

  function findOnsets(L, R) {
    const hop = 512, n = Math.floor(L.length / hop), e = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; const b = i * hop; for (let k = 1; k < hop; k++) { const x = L[b + k] - L[b + k - 1], y = R[b + k] - R[b + k - 1]; s += x * x + y * y; } e[i] = Math.log(1e-7 + s); }
    const fl = new Float32Array(n); for (let i = 1; i < n; i++) fl[i] = Math.max(0, e[i] - e[i - 1]);
    const win = Math.round(0.6 * SR / hop), out = [];
    for (let i = 3; i < n - 3; i++) {
      let m = 0, c = 0; for (let k = Math.max(0, i - win); k < Math.min(n, i + win); k++) { m += fl[k]; c++; } m /= c;
      if (fl[i] > m * 1.8 + 0.15 && fl[i] >= fl[i - 1] && fl[i] >= fl[i + 1] && fl[i] >= fl[i - 2] && fl[i] >= fl[i + 2]) out.push({ t: i * hop / SR, s: fl[i] / (m + 1e-3) });
    }
    return out;
  }

  // ---------------- fotos ----------------
  async function analyse(ph) {
    const blob = await (await api(imgUrl(ph.id))).blob();
    const bmp = await createImageBitmap(blob);
    ph.blob = blob; ph.w = bmp.width; ph.h = bmp.height;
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
    let lap = 0, lap2 = 0, fx = 0, fy = 0, fw = 0;
    for (let yy = 1; yy < h - 1; yy++) for (let xx = 1; xx < w - 1; xx++) {
      const k = yy * w + xx, Lp = 4 * g[k] - g[k - 1] - g[k + 1] - g[k - w] - g[k + w]; lap += Lp; lap2 += Lp * Lp;
      const a = Lp * Lp; fx += a * xx; fy += a * yy; fw += a;
    }
    const m = (w - 2) * (h - 2), sharp = lap2 / m - (lap / m) ** 2;
    const sdrg = Math.sqrt(rg2 / n - (rg / n) ** 2), sdyb = Math.sqrt(yb2 / n - (yb / n) ** 2);
    const color = Math.sqrt(sdrg ** 2 + sdyb ** 2) + 0.3 * Math.sqrt((rg / n) ** 2 + (yb / n) ** 2);
    ph.lum = mean;
    ph.score = Math.log(1 + sharp) + color / 40 - Math.abs(mean - 0.45) * 2.2 - (clip / n) * 4;
    // punto de interés: centro del detalle, suavizado hacia el centro
    ph.fx = fw ? 0.5 + ((fx / fw) / w - 0.5) * 0.7 : 0.5; ph.fy = fw ? 0.5 + ((fy / fw) / h - 0.5) * 0.7 : 0.45;
    const hc = new OffscreenCanvas(17, 16), hx = hc.getContext("2d", { willReadFrequently: true });
    hx.drawImage(bmp, 0, 0, 17, 16);
    const hd = hx.getImageData(0, 0, 17, 16).data, bits = [];
    for (let yy = 0; yy < 16; yy++) for (let xx = 0; xx < 16; xx++) { const a = (yy * 17 + xx) * 4, b = a + 4; bits.push(hd[a] + hd[a + 1] + hd[a + 2] > hd[b] + hd[b + 1] + hd[b + 2] ? 1 : 0); }
    ph.hash = bits; bmp.close();
  }
  const ham = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) n += a[i] !== b[i]; return n; };
  const catOf = (name, id) => {
    const s = (name + " " + id).toLowerCase();
    if (/semmering|ski|nieve|sky/.test(s)) return "snow";
    if (/catedral|esteban|stephan|parlament/.test(s)) return "epic";
    if (/fabrik|lindt|route|restaur|choco|cumple|cena|café|cafe|steak|comida|pastel|tarta/.test(s)) return "food";
    return "city";
  };

  // etalonaje de cine: contraste suave, saturación +10 %, luces cálidas y sombras frías
  const LUT = (() => {
    const r = new Uint8ClampedArray(256), g = new Uint8ClampedArray(256), b = new Uint8ClampedArray(256);
    for (let i = 0; i < 256; i++) {
      const c = i / 255, s = c * c * (3 - 2 * c), v = c * 0.72 + s * 0.28;
      r[i] = 255 * (v * 1.0 + 0.035 * Math.max(0, v - 0.45));
      g[i] = 255 * (v * 0.995 + 0.008);
      b[i] = 255 * (v * 0.96 + 0.035 * (1 - v) * (1 - v));
    }
    return { r, g, b };
  })();
  async function gradedBitmap(blob) {
    const bmp = await createImageBitmap(blob);
    const c = new OffscreenCanvas(bmp.width, bmp.height), x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(bmp, 0, 0); bmp.close();
    const im = x.getImageData(0, 0, c.width, c.height), d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2], y = 0.3 * r + 0.59 * g + 0.11 * b;
      d[i] = LUT.r[clamp(Math.round(y + (r - y) * 1.1), 0, 255)];
      d[i + 1] = LUT.g[clamp(Math.round(y + (g - y) * 1.1), 0, 255)];
      d[i + 2] = LUT.b[clamp(Math.round(y + (b - y) * 1.1), 0, 255)];
    }
    x.putImageData(im, 0, 0);
    return c.transferToImageBitmap();
  }
  function blurSmall(src) {
    const sw = src.videoWidth || src.width, sh = src.videoHeight || src.height;
    const bw = Math.round(W / 6), bh = Math.round(H / 6), c = new OffscreenCanvas(bw, bh), x = c.getContext("2d");
    const s = Math.max(bw / sw, bh / sh) * 1.25;
    x.filter = "blur(7px) brightness(0.5) saturate(1.15)";
    x.drawImage(src, (bw - sw * s) / 2, (bh - sh * s) / 2, sw * s, sh * s);
    return c;
  }

  // ---------------- plan ----------------
  async function plan() {
    log("Cargando lugares y fotos…");
    const places = (await (await api("/api/places")).json()).places;
    const photos = (await (await api("/api/photos")).json()).photos;
    const pname = (id) => NAMES[id] || places.find((p) => p.id === id)?.name || id;
    const all = [], vids = [];
    for (const [pid, L] of Object.entries(photos)) for (const ph of L) {
      ph.place = pid; ph.pname = pname(pid); ph.cat = catOf(ph.pname, pid);
      (ph.v ? vids : all).push(ph);
    }
    let done = 0;
    const queue = all.slice(); const workers = [];
    for (let w = 0; w < 4; w++) workers.push((async () => { while (queue.length) { const ph = queue.shift(); try { await analyse(ph); } catch { ph.bad = 1; } if (++done % 20 === 0) log("Analizando fotos " + done + "/" + all.length); } })());
    await Promise.all(workers);
    // casi-duplicados por lugar
    const keep = []; let removed = 0;
    const byPlace = {}; for (const ph of all) if (!ph.bad) (byPlace[ph.place] ||= []).push(ph);
    for (const L of Object.values(byPlace)) {
      const k = [];
      for (const ph of L.sort((a, b) => b.score - a.score)) {
        if (k.find((o) => { const dh = ham(o.hash, ph.hash), dt = Math.abs(whenOf(o) - whenOf(ph)); return dh <= 36 || (dh <= 58 && dt < 150000); })) { removed++; continue; }
        k.push(ph);
      }
      keep.push(...k);
    }
    log("Fotos útiles: " + keep.length + " (casi-duplicados descartados: " + removed + ")");
    const okV = [];
    for (const v of vids) {
      const el = document.createElement("video"); el.muted = true; el.preload = "auto"; el.src = imgUrl(v.id);
      const good = await new Promise((res) => { el.onloadeddata = () => res(el.videoWidth > 0 ? [el.videoWidth, el.videoHeight, el.duration] : null); el.onerror = () => res(null); setTimeout(() => res(null), 20000); });
      el.removeAttribute("src"); el.load();
      if (good) { v.vw = good[0]; v.vh = good[1]; v.vdur = good[2] || 3; okV.push(v); } else log("Vídeo no compatible, se omite: " + v.id);
    }
    return { keep, vids: okV };
  }

  // ---------------- pulso musical ----------------
  // envolvente de ataques (flujo espectral simple) a ~94 fotogramas por segundo
  function onsetEnv(L, R) {
    const hop = 512, n = Math.floor(L.length / hop), e = new Float32Array(n), env = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; const b = i * hop; for (let k = 1; k < hop; k++) { const x = L[b + k] - L[b + k - 1], y = R[b + k] - R[b + k - 1]; s += x * x + y * y; } e[i] = Math.log(1e-7 + s); }
    for (let i = 1; i < n; i++) env[i] = Math.max(0, e[i] - e[i - 1]);
    // normaliza por media local (2 s) para que valga igual en pasajes suaves y fuertes
    const w = 94, out = new Float32Array(n); let acc = 0; const pre = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + env[i];
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - w), b = Math.min(n, i + w); acc = (pre[b] - pre[a]) / (b - a); out[i] = env[i] / (acc + 1e-3); }
    return { env: out, fps: SR / hop };
  }
  // seguimiento de pulsos (programación dinámica, Ellis 2007) en el tramo [t0, t1]
  function trackBeats(E, t0, t1) {
    const { env, fps } = E, a = Math.max(0, Math.floor(t0 * fps)), b = Math.min(env.length, Math.floor(t1 * fps));
    const seg = env.subarray(a, b), n = seg.length; if (n < fps * 2) return [];
    // tempo por autocorrelación, prefiriendo ~100-130 pulsos por minuto
    let bestL = Math.round(0.55 * fps), bestS = -1;
    for (let L = Math.round(0.3 * fps); L <= Math.round(1.05 * fps); L++) {
      let s = 0; for (let i = L; i < n; i++) s += seg[i] * seg[i - L];
      s /= n - L; const wgt = Math.exp(-0.5 * (Math.log2(L / fps / 0.52) / 0.9) ** 2); s *= wgt;
      if (s > bestS) { bestS = s; bestL = L; }
    }
    const p = bestL, C = new Float32Array(n), P = new Int32Array(n).fill(-1), tight = 40;
    for (let t = 0; t < n; t++) {
      let m = 0, mi = -1;
      for (let tau = t - 2 * p; tau <= t - Math.round(p / 2); tau++) { if (tau < 0) continue; const v = C[tau] - tight * Math.log((t - tau) / p) ** 2; if (mi < 0 || v > m) { m = v; mi = tau; } }
      C[t] = seg[t] + (mi >= 0 ? Math.max(0, m) : 0); P[t] = mi >= 0 && m > 0 ? mi : -1;
    }
    let t = n - 1, bv = -1; for (let i = Math.max(0, n - p); i < n; i++) if (C[i] > bv) { bv = C[i]; t = i; }
    const beats = []; while (t >= 0) { beats.push((a + t) / fps); t = P[t]; }
    beats.reverse();
    // rellena huecos (pasajes sin ataques) con el periodo estimado
    const out = []; for (let i = 0; i < beats.length; i++) { out.push(beats[i]); if (i < beats.length - 1) { const g = beats[i + 1] - beats[i], per = p / fps; if (g > per * 1.6) { const k = Math.round(g / per); for (let j = 1; j < k; j++) out.push(beats[i] + (g * j) / k); } } }
    if (out.length && out[0] - t0 > p / fps * 1.5) { const per = p / fps; for (let x = out[0] - per; x > t0; x -= per) out.unshift(x); }
    return out.filter((x) => x > t0 + 0.05 && x < t1 - 0.05);
  }

  // ---------------- reparto: cada lugar entero, en orden, en el bloque musical que le va ----------------
  const KB = { fast: [1, 4], fun: [1, 4], mid: [2, 6], epic: [2, 8], slow: [4, 12], finale: [1, 4] };   // pulsos por plano (mín, máx)
  function assign(keep, vids, segs, E) {
    const S = {}; for (const s of segs) S[s.M.key] = { ...s, items: [], style: s.M.style, places: [] };
    const order = MUSIC.map((m) => S[m.key]);
    order.forEach((s, si) => {
      s.a = si === 0 ? 0 : s.t0 + OV * 0.5; s.b = si === order.length - 1 ? s.t1 + 0.6 : order[si + 1].t0 + OV * 0.5;
      s.beats = trackBeats(E, s.a, s.b);
      if (s.M.key === "jupiter") s.beats = s.beats.filter((x) => x < s.b - CREDITS * TEST);
      if (s.M.key === "figaro") s.beats = s.beats.filter((x) => x > 9);
      s.capItems = Math.max(4, Math.floor((s.beats.length / KB[s.style][0]) * 1.1));
    });
    // capítulos (lugares) con sus fotos y vídeos en orden de captura
    const chap = {};
    for (const p of keep.concat(vids)) (chap[p.place] ||= { place: p.place, name: p.pname, cat: p.cat, items: [] }).items.push(p);
    const chapters = Object.values(chap);
    for (const c of chapters) { c.items.sort((x, y) => whenOf(x) - whenOf(y)); c.start = whenOf(c.items[0]); }
    chapters.sort((x, y) => x.start - y.start);
    const theme = { snow: "s40", food: "turca", epic: "dies" };
    const cityKeys = ["figaro", "nacht", "adagio", "jupiter"];
    for (const c of chapters) if (theme[c.cat] && S[theme[c.cat]]) S[theme[c.cat]].places.push(c);
    // bloques temáticos vacíos: se suman al reparto de la ciudad
    for (const k of Object.values(theme)) if (!S[k].places.length) cityKeys.push(k);
    let city = chapters.filter((c) => !theme[c.cat] || !S[theme[c.cat]].places.includes(c));
    // la ciudad va en dos parejas de bloques seguidos (Fígaro+Serenata y Adagio+Júpiter) para que un lugar
    // nunca quede partido por otros: los lugares enteros se reparten en orden cronológico entre las parejas,
    // y dentro de cada pareja se cortan en un tramo contiguo
    const cityOrder = MUSIC.map((m) => m.key).filter((k) => cityKeys.includes(k));
    const groups = []; let g = [];
    MUSIC.forEach((m) => { if (cityOrder.includes(m.key)) g.push(m.key); else if (g.length) { groups.push(g); g = []; } });
    if (g.length) groups.push(g);
    const gcap = groups.map((G) => G.reduce((s, k) => s + S[k].beats.length + 1, 0)), gtot = gcap.reduce((a, b) => a + b, 0);
    const ctot = city.reduce((s, c) => s + c.items.length, 0);
    const gOf = new Map(); let accN = 0, gi = 0, run = gcap[0] / gtot;
    city.forEach((c, ci) => {
      const mid = (accN + c.items.length / 2) / Math.max(1, ctot); accN += c.items.length;
      while (gi < groups.length - 1 && mid > run && city.length - ci >= groups.length - gi - 1 + 0) { gi++; run += gcap[gi] / gtot; }
      gOf.set(c, gi);
    });
    // cada pareja con algo: si una se queda vacía, se le pasa el lugar más cercano
    for (let k = 0; k < groups.length; k++) if (![...gOf.values()].includes(k) && city.length > groups.length - 1) {
      const cand = k === 0 ? city[0] : city[city.length - 1]; gOf.set(cand, k);
    }
    groups.forEach((G, k) => {
      const flat = city.filter((c) => gOf.get(c) === k).flatMap((c) => c.items.map((p) => ({ p, c })));
      const cs = G.reduce((s, key) => s + S[key].capItems, 0); let pos = 0;
      G.forEach((key, j) => {
        const n = j === G.length - 1 ? flat.length - pos : Math.round((flat.length * S[key].capItems) / cs);
        const slice = flat.slice(pos, pos + n); pos += n;
        const byC = new Map(); for (const { p, c } of slice) { if (!byC.has(c)) byC.set(c, []); byC.get(c).push(p); }
        for (const [c, items] of byC) S[key].places.push({ ...c, items, cont: items[0] !== c.items[0], start: whenOf(items[0]) });
      });
    });
    for (const k of Object.values(theme)) if (S[k].places.length && !cityKeys.includes(k)) S[k].themed = true;
    // ningún bloque vacío: se parte el lugar más grande del bloque vecino (sigue siendo contiguo)
    for (let si = 0; si < order.length; si++) {
      const s = order[si]; if (s.places.length) continue;
      const nb = [order[si - 1], order[si + 1]].filter(Boolean).filter((x) => x.places.length).sort((x, y) => y.places.reduce((a, c) => a + c.items.length, 0) - x.places.reduce((a, c) => a + c.items.length, 0))[0];
      if (!nb) continue;
      const donorIsPrev = nb === order[si - 1];
      const big = donorIsPrev ? nb.places[nb.places.length - 1] : nb.places[0];
      if (big.items.length < 6) { nb.places.splice(nb.places.indexOf(big), 1); s.places.push(big); continue; }
      const half = Math.floor(big.items.length / 2);
      const part = { ...big, items: donorIsPrev ? big.items.slice(half) : big.items.slice(0, half), cont: true };
      big.items = donorIsPrev ? big.items.slice(0, half) : big.items.slice(half);
      s.places.push(part);
    }
    // recorte por capacidad: se quitan las peores de cada lugar (mínimo 2 por lugar), manteniendo el orden
    for (const s of order) {
      const all = s.places.reduce((a, c) => a + c.items.length, 0);
      if (all > s.capItems) {
        const ratio = s.capItems / all;
        for (const c of s.places) {
          const n = Math.max(Math.min(2, c.items.length), Math.round(c.items.length * ratio));
          const vidsC = c.items.filter((p) => p.v).slice(0, 2);
          const best = c.items.filter((p) => !p.v).sort((x, y) => y.score - x.score).slice(0, Math.max(1, n - vidsC.length));
          const set = new Set([...best, ...vidsC]); c.items = c.items.filter((p) => set.has(p));
        }
      } else for (const c of s.places) { const v = c.items.filter((p) => p.v); if (v.length > 3) { const keepV = new Set(v.slice(0, 3)); c.items = c.items.filter((p) => !p.v || keepV.has(p)); } }
      s.places.sort((x, y) => x.start - y.start);
      s.items = s.places.flatMap((c) => c.items);
    }
    const first = order[0].places[0];
    const intro = first ? first.items.filter((p) => !p.v).sort((x, y) => y.score - x.score)[0] : keep[0];
    if (first) first.items = first.items.filter((p) => p !== intro), order[0].items = order[0].places.flatMap((c) => c.items);
    return { S, intro };
  }

  // ---------------- planos al pulso ----------------
  function buildShots(S, intro, onsets, total) {
    const shots = [];
    const order = MUSIC.map((m) => S[m.key]);
    const thin = (p) => (VERT ? p.w > p.h * 1.1 : p.h > p.w * 1.1);
    for (let si = 0; si < order.length; si++) {
      const sec = order[si], st = sec.style, [kmin, kmax] = KB[st];
      const list = [];
      if (si === 0) list.push({ type: "intro", items: [intro], fixed: true, t0: 0, t1: sec.beats[0] || 9 });
      for (const c of sec.places) {
        const it = c.items.slice(); let sinceTrip = 3, firstOfPlace = true;
        while (it.length) {
          const p = it.shift(); let sh;
          if (p.v) sh = { type: "video", items: [p], w: st === "slow" ? 1.6 : 2, speed: st === "slow" ? 0.5 : st === "mid" || st === "finale" ? 0.75 : 1 };
          else if (!firstOfPlace && thin(p) && st !== "slow" && sinceTrip >= 3 && it.length >= 2 && !it[0].v && !it[1].v && thin(it[0]) && thin(it[1]) && rnd() < 0.5) { sh = { type: "trip", items: [p, it.shift(), it.shift()], w: 2 }; sinceTrip = 0; }
          else {
            sinceTrip++;
            const type = !thin(p)
              ? pickW({ fast: { kb: 4, punch: 3, tilt: 3 }, mid: { kb: 5, tilt: 3, punch: 2 }, fun: { kb: 4, punch: 4, tilt: 2 }, epic: { tilt: 6, kb: 3, punch: 1 }, slow: { kb: 1 }, finale: { kb: 4, tilt: 3, punch: 3 } }[st])
              : pickW({ fast: { band: 4, full: 3, tilt: 3 }, mid: { band: 4, pan: 4, tilt: 2 }, fun: { band: 5, full: 3, tilt: 2 }, epic: { tilt: 5, pan: 3, band: 2 }, slow: { band: 5, pan: 5 }, finale: { band: 4, pan: 2, tilt: 2, full: 2 } }[st]);
            sh = { type, items: [p], w: type === "tilt" || type === "pan" ? 1.5 : 1, contra: p.cat !== "food", zin: rnd() < 0.6, dir: rnd() < 0.5 ? -1 : 1 };
          }
          if (firstOfPlace) { sh.w += 1; sh.label = c.cont ? null : c.name; sh.sub = fmtDay(whenOf(p)); firstOfPlace = false; }
          list.push(sh);
        }
      }
      if (si > 0) { const f = list.find((x) => !x.fixed); if (f) { const fp = sec.places[0]; f.title = sec.themed && sec.M.title ? sec.M.title : fp ? fp.name : sec.M.title; if (sec.M.key === "dies" && sec.places.length === 1) f.title = fp.name; f.label = null; f.w += 1.5; } }
      // tiempos: cada plano dura un número entero de pulsos
      const B = [...sec.beats]; const endT = si === order.length - 1 ? total : sec.b;
      const startT = si === 0 ? (B[0] || 9) : sec.a;
      if (!B.length || B[0] > startT + 0.05) B.unshift(startT);
      B.push(endT);
      const free = list.filter((x) => !x.fixed), NB = B.length - 1, Wt = free.reduce((s, x) => s + x.w, 0);
      let cw = 0, prevIdx = 0;
      free.forEach((x, j) => {
        cw += x.w;
        let idx = j === free.length - 1 ? NB : Math.round((NB * cw) / Wt);
        idx = clamp(idx, prevIdx + 1, NB - (free.length - 1 - j));
        if (idx <= prevIdx) idx = prevIdx + 1;
        x.t0 = B[Math.min(prevIdx, B.length - 1)]; x.t1 = B[Math.min(idx, B.length - 1)]; x.bi0 = prevIdx; x.bi1 = idx; prevIdx = idx;
        // planos con muchos pulsos en bloques rápidos: cortes «punch» al pulso dentro del mismo plano
        const nbeats = idx - x.bi0;
        if ((st === "fast" || st === "fun" || st === "finale") && nbeats > kmax && !["video", "trip"].includes(x.type)) {
          x.cuts = []; for (let q = x.bi0 + 2; q < idx - 1 && x.cuts.length < 3; q += 2) x.cuts.push(B[q]);
          if (x.type === "kb" || x.type === "full") x.type = "punch";
        }
      });
      for (const x of list) { x.style = st; x.sec = si; if (x.t1 <= x.t0) x.t1 = x.t0 + 0.4; }
      // fuerza del ataque en cada corte (para destellos)
      const strength = (t) => { let m = 0; for (const o of onsets) { if (o.t > t + 0.08) break; if (Math.abs(o.t - t) < 0.08) m = Math.max(m, o.s); } return m; };
      list.forEach((x, k) => {
        if (x.fixed) { x.tr = { k: "none", d: 0 }; return; }
        if (k === 0 || (si === 0 && k === 1)) { x.tr = si === 0 ? { k: "xf", d: 1.0 } : { k: "dip", d: 1.0 }; return; }
        const kind = pickW({ fast: { cut: 6, whip: 2, zoom: 2 }, fun: { cut: 5, whip: 3, zoom: 2 }, mid: { xf: 4, cut: 3, whip: 3 }, epic: { cut: 5, xf: 3, zoom: 2 }, slow: { xf: 1 }, finale: { cut: 4, whip: 3, xf: 1, zoom: 2 } }[st]);
        const beat = x.t0 - list[k - 1].t0;
        x.tr = { k: kind, d: kind === "xf" ? Math.min(st === "slow" ? 1.4 : 0.55, beat * 0.6) : kind === "whip" ? 0.24 : kind === "zoom" ? 0.3 : 0 };
        if (x.label) x.tr = { k: st === "slow" ? "xf" : "whip", d: st === "slow" ? 1.2 : 0.3 };
        const s0 = strength(x.t0);
        if ((st === "epic" && s0 > 4) || (st === "finale" && s0 > 5 && rnd() < 0.5)) x.flash = true;
      });
      shots.push(...list);
    }
    // continuidad: cada plano empieza donde acaba el anterior
    for (let i = 1; i < shots.length; i++) shots[i].t0 = shots[i - 1].t1;
    shots[shots.length - 1].t1 = total;
    return shots;
  }

  // ---------------- dibujo ----------------
  let cv, cx, vign, grains = [], flakes = [];
  function setupCanvas() {
    cv = new OffscreenCanvas(W, H); cx = cv.getContext("2d");
    cx.imageSmoothingQuality = "high";
    vign = new OffscreenCanvas(W, H); const v = vign.getContext("2d");
    const g = v.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.55);
    g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0.5)"); v.fillStyle = g; v.fillRect(0, 0, W, H);
    for (let k = 0; k < 4; k++) {
      const c = new OffscreenCanvas(512, 512), x = c.getContext("2d"), im = x.createImageData(512, 512);
      for (let i = 0; i < im.data.length; i += 4) { const n = 128 + (rnd() - 0.5) * 180; im.data[i] = im.data[i + 1] = im.data[i + 2] = n; im.data[i + 3] = 255; }
      x.putImageData(im, 0, 0); grains.push(c);
    }
    for (let i = 0; i < 160; i++) flakes.push({ x: rnd(), y: rnd(), r: 1.5 + rnd() * 4.5, s: 0.03 + rnd() * 0.07, w: rnd() * 6.28 });
  }

  async function prepare(sh) {
    if (sh.ready) return; sh.ready = true;
    for (const p of sh.items) {
      if (p.v) {
        const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "auto";
        v.src = imgUrl(p.id);
        await new Promise((res) => { v.onloadeddata = res; v.onerror = res; setTimeout(res, 15000); });
        p.video = v; const need = (sh.t1 - sh.t0 + 0.6) * (sh.speed || 1);
        p.vstart = Math.max(0, Math.min((p.vdur || v.duration || 0) * 0.15, (p.vdur || v.duration || 0) - need));
        v.currentTime = p.vstart; await seekDone(v);
        p.bg = blurSmall(v);
      } else if (!p.bmp) {
        p.bmp = await gradedBitmap(p.blob);
        p.bg = blurSmall(p.bmp);
      }
    }
  }
  function release(sh) { for (const p of sh.items) { if (p.bmp) { p.bmp.close(); p.bmp = null; } p.bg = null; if (p.video) { p.video.removeAttribute("src"); p.video.load(); p.video = null; } } sh.ready = false; }
  const seekDone = (v) => new Promise((res) => { const f = () => { v.removeEventListener("seeked", f); res(); }; v.addEventListener("seeked", f); setTimeout(res, 3000); });

  // dibuja la foto p recortada para llenar la caja (x,y,w,h) con zoom z y centro (fx,fy)
  function photoBox(p, x, y, w, h, z, fx, fy) {
    const src = p.video || p.bmp; if (!src) return;
    const bw = p.video ? src.videoWidth : src.width, bh = p.video ? src.videoHeight : src.height; if (!bw) return;
    const s = Math.max(w / bw, h / bh) * z, sw = w / s, sh = h / s;
    const sx = clamp(fx * bw - sw / 2, 0, bw - sw), sy = clamp(fy * bh - sh / 2, 0, bh - sh);
    cx.drawImage(src, sx, sy, sw, sh, x, y, w, h);
  }
  function bgFill(p) { if (p.bg) cx.drawImage(p.bg, 0, 0, W, H); else { cx.fillStyle = "#000"; cx.fillRect(0, 0, W, H); } }
  // picado / contrapicado: plano inclinado en perspectiva, dibujado por franjas
  function tilt(p, theta, z, fy) {
    const src = p.bmp; if (!src) return;
    const bw = src.width, bh = src.height, f = H * 1.25, d = f, cs = Math.cos(theta), sn = Math.sin(theta);
    const S = Math.max(W / bw, H / bh) * 1.32 * z;
    const cyS = clamp(fy * bh, (H * 0.62) / S, bh - (H * 0.62) / S);
    const step = 4;
    for (let y = 0; y < H; y += step) {
      const py0 = y - H / 2, py1 = y + step - H / 2;
      const ys0 = (py0 * d) / (f * cs - py0 * sn), ys1 = (py1 * d) / (f * cs - py1 * sn);
      const k = f / (d + ((ys0 + ys1) / 2) * sn);
      const sy0 = cyS + ys0 / S, sy1 = cyS + ys1 / S;
      if (sy1 <= 0 || sy0 >= bh) continue;
      const dw = bw * S * k, sxw = Math.min(bw, (W / dw) * bw * 1.0);
      const sx = clamp(p.fx * bw - sxw / 2, 0, bw - sxw);
      const ddw = sxw / bw * dw;
      cx.drawImage(src, sx, Math.max(0, sy0), sxw, Math.max(0.5, Math.min(bh, sy1) - Math.max(0, sy0)), (W - ddw) / 2, y, ddw, step + 0.6);
    }
  }

  function drawShot(sh, tAbs) {
    const tl = tAbs - sh.t0, D = sh.t1 - sh.t0, u = clamp(tl / D, 0, 1.2), p = sh.items[0];
    const slow = sh.style === "slow";
    switch (sh.type) {
      case "intro": {
        bgFill(p);
        const z = 1.22 - 0.14 * easeOut(clamp(tl / 9, 0, 1));
        photoBox(p, 0, 0, W, H, z, p.fx, p.fy);
        break;
      }
      case "kb": case "full": {
        const amt = slow ? 0.07 : 0.15, e = ease(clamp(u, 0, 1));
        const z = sh.zin ? 1 + amt * e : 1 + amt - amt * e;
        photoBox(p, 0, 0, W, H, z * (sh.type === "full" ? 1.04 : 1), p.fx + sh.dir * 0.04 * (e - 0.5), p.fy);
        break;
      }
      case "punch": {
        const cuts = sh.cuts || [sh.t0 + D / 2]; let seg = 0; while (seg < cuts.length && tAbs >= cuts[seg]) seg++;
        const zs = [1.0, 1.32, 1.6, 1.85], s0 = seg === 0 ? sh.t0 : cuts[seg - 1], s1 = seg < cuts.length ? cuts[seg] : sh.t1;
        const uu = clamp((tAbs - s0) / (s1 - s0), 0, 1);
        const pop = seg > 0 ? 0.06 * (1 - easeOut(clamp((tAbs - s0) / 0.25, 0, 1))) : 0;
        photoBox(p, 0, 0, W, H, zs[seg] * (1 + 0.05 * uu) + pop, p.fx + (seg % 2 ? 0.06 : -0.03) * sh.dir, p.fy + (seg ? 0.03 : 0));
        break;
      }
      case "tilt": {
        const th = (sh.contra ? -1 : 1) * (0.30 - 0.20 * easeIO(clamp(u, 0, 1)));
        const z = 1 + 0.08 * ease(clamp(u, 0, 1));
        bgFill(p);
        tilt(p, th, z, p.fy + (sh.contra ? -0.04 : 0.04) * (1 - u));
        break;
      }
      case "band": {
        bgFill(p);
        const e = ease(clamp(u, 0, 1)), z = 1 + (slow ? 0.06 : 0.1) * (sh.zin ? e : 1 - e);
        let bw, bh;
        if (VERT) { const ar = clamp(p.w / p.h, 1.2, 1.9); bw = W; bh = Math.round(W / ar * 1.12); }
        else { const ar = clamp(p.w / p.h, 0.5, 0.85); bh = H; bw = Math.round(H * ar * 1.1); }
        const x0 = (W - bw) / 2, y0 = (H - bh) / 2 + (VERT ? -H * 0.02 : 0);
        cx.shadowColor = "rgba(0,0,0,.6)"; cx.shadowBlur = 50; cx.fillStyle = "#000"; cx.fillRect(x0, y0, bw, bh); cx.shadowBlur = 0;
        photoBox(p, x0, y0, bw, bh, z, p.fx + sh.dir * 0.05 * (e - 0.5), p.fy);
        break;
      }
      case "pan": {
        bgFill(p);
        const e = easeIO(clamp(u, 0, 1)), a = sh.dir > 0 ? e : 1 - e;
        if (VERT) { const bw = W, bh = Math.round(W * 1.25), y0 = (H - bh) / 2; photoBox(p, 0, y0, bw, bh, 1.02, a, p.fy); }
        else { const bh = H, bw = Math.round(H * 0.8), x0 = (W - bw) / 2; photoBox(p, x0, 0, bw, bh, 1.02, p.fx, sh.contra ? 1 - e : e); }
        break;
      }
      case "trip": {
        cx.fillStyle = "#0b0b0b"; cx.fillRect(0, 0, W, H);
        const g = 14;
        for (let k = 0; k < 3; k++) {
          const ph = sh.items[k]; const ap = easeOut(clamp((tl - k * 0.09) / 0.38, 0, 1)), dir = k % 2 ? -1 : 1;
          const drift = (clamp(u, 0, 1) - 0.5) * 0.12 * dir;
          if (VERT) { const bh = (H - 4 * g) / 3, y = g + k * (bh + g), off = (1 - ap) * W * dir; cx.save(); cx.beginPath(); cx.rect(0, y, W, bh); cx.clip(); photoBox(ph, off, y, W, bh, 1.08, ph.fx + drift, ph.fy); cx.restore(); }
          else { const bw = (W - 4 * g) / 3, x = g + k * (bw + g), off = (1 - ap) * H * dir; cx.save(); cx.beginPath(); cx.rect(x, 0, bw, H); cx.clip(); photoBox(ph, x, off, bw, H, 1.08, ph.fx, ph.fy + drift); cx.restore(); }
        }
        break;
      }
      case "video": {
        const v = p.video;
        bgFill(p);
        if (v && v.videoWidth) {
          const vw = v.videoWidth, vh = v.videoHeight, same = VERT ? vh >= vw : vw >= vh;
          if (same) photoBox(p, 0, 0, W, H, 1.0, 0.5, 0.5);
          else if (VERT) { const h = (W * vh) / vw; cx.drawImage(v, 0, (H - h) / 2, W, h); }
          else { const w = (H * vw) / vh; cx.drawImage(v, (W - w) / 2, 0, w, H); }
        }
        break;
      }
    }
  }
  async function syncVideo(sh, tAbs) {
    for (const p of sh.items) if (p.video) {
      const target = Math.min((p.vdur || p.video.duration || 1) - 0.05, p.vstart + (tAbs - sh.t0) * (sh.speed || 1));
      if (Math.abs(p.video.currentTime - target) > 0.008) { p.video.currentTime = Math.max(0, target); await seekDone(p.video); }
    }
  }

  // ---------------- textos ----------------
  const FT = (w, px, fam, it) => (it ? "italic " : "") + w + " " + px + "px " + (fam === "p" ? "'Playfair Display', Georgia, serif" : "'Cormorant Garamond', Georgia, serif");
  function spaced(text, x, y, sp) {
    if (!sp) { cx.fillText(text, x, y); return; }
    const chars = [...text], ws = chars.map((c) => cx.measureText(c).width), tw = ws.reduce((a, b) => a + b, 0) + sp * (chars.length - 1);
    let xx = cx.textAlign === "center" ? x - tw / 2 : x; const al = cx.textAlign; cx.textAlign = "left";
    chars.forEach((c, i) => { cx.fillText(c, xx, y); xx += ws[i] + sp; }); cx.textAlign = al;
  }
  const win = (t, a0, a1, b0, b1) => clamp((t - a0) / (a1 - a0), 0, 1) * clamp((b1 - t) / (b1 - b0), 0, 1);
  function texts(sh, tAbs, FAMILY, total) {
    const tl = tAbs - sh.t0, D = sh.t1 - sh.t0;
    if (sh.type !== "intro" && tAbs > total - CREDITS * TEST - 0.5) return;
    cx.fillStyle = "#fff"; cx.shadowColor = "rgba(0,0,0,.65)"; cx.shadowBlur = 24; cx.textAlign = "center";
    const big = VERT ? 1 : 1.05, cxm = W / 2, cym = H / 2;
    if (sh.type === "intro") {
      cx.save(); cx.shadowBlur = 0; cx.fillStyle = "rgba(0,0,0," + (0.55 - 0.25 * clamp(tl / 9, 0, 1)) + ")"; cx.fillRect(0, 0, W, H); cx.restore();
      let a = win(tl, 0.6, 1.8, 3.6, 4.4);
      if (a > 0) { cx.globalAlpha = a; cx.font = FT(600, 44 * big, "c"); spaced("LA FAMILIA", cxm, cym - 70, 14); cx.font = FT(700, (VERT ? 58 : 66) * big, "p"); wrapCenter(FAMILY, cxm, cym + 10, W * 0.86, 70 * big); cx.font = FT(500, 44 * big, "c", 1); cx.fillText("presenta", cxm, cym + (VERT ? 170 : 120)); }
      a = win(tl, 4.4, 5.6, 8.2, 9.0);
      if (a > 0) {
        cx.globalAlpha = a; const sp = 10 + 30 * easeOut(clamp((tl - 4.4) / 4.5, 0, 1));
        cx.font = FT(900, (VERT ? 200 : 210), "p"); spaced("VIENA", cxm, cym + 40, sp);
        cx.font = FT(500, 46 * big, "c", 1); cx.fillText("Navidad · 19 – 23 de diciembre de 2026", cxm, cym + (VERT ? 150 : 140));
      }
    } else if (sh.title) {
      const a = win(tl, 0.25, 0.9, Math.min(D, 3.4) - 0.6, Math.min(D, 3.4));
      if (a > 0) {
        cx.save(); cx.shadowBlur = 0; cx.globalAlpha = a * 0.5; cx.fillStyle = "#000"; cx.fillRect(0, 0, W, H); cx.restore();
        cx.globalAlpha = a; const sp = 4 + 14 * easeOut(clamp(tl / 3, 0, 1));
        cx.font = FT(900, (VERT ? 104 : 120), "p"); wrapCenter(sh.title.toUpperCase(), cxm, cym, W * 0.9, VERT ? 118 : 130, sp);
        const p = sh.items[0]; cx.font = FT(500, 44 * big, "c", 1); cx.fillText(fmtDay(whenOf(p)), cxm, cym + (VERT ? 150 : 120));
        cx.fillRect(cxm - 60, cym + (VERT ? 80 : 60), 120, 3);
      }
    } else if (sh.label) {
      const a = win(tl, 0.15, 0.6, Math.min(D, 2.6) - 0.5, Math.min(D, 2.6));
      if (a > 0) {
        cx.globalAlpha = a; cx.textAlign = "left"; const x = VERT ? 70 : 110, y = VERT ? H - 330 : H - 140;
        const g = cx.createLinearGradient(0, y - 120, 0, H); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.55)");
        cx.save(); cx.shadowBlur = 0; cx.fillStyle = g; cx.fillRect(0, y - 120, W, H - y + 120); cx.restore();
        const off = (1 - easeOut(clamp(tl / 0.6, 0, 1))) * 40;
        cx.font = FT(700, VERT ? 64 : 70, "p"); cx.fillText(sh.label, x - off, y);
        cx.fillRect(x - off, y + 22, 90, 3);
        cx.font = FT(500, VERT ? 40 : 40, "c", 1); cx.fillText(sh.sub || "", x - off, y + 72);
      }
    }
    cx.globalAlpha = 1; cx.shadowBlur = 0; cx.textAlign = "center";
  }
  function wrapCenter(text, x, y, maxW, lh, sp) {
    const words = text.split(" "), lines = []; let cur = "";
    for (const w of words) { const t = cur ? cur + " " + w : w; if (cx.measureText(t).width + (sp || 0) * t.length > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    const y0 = y - ((lines.length - 1) * lh) / 2;
    lines.forEach((l, i) => spaced(l, x, y0 + i * lh, sp || 0));
  }
  function credits(tAbs, total, info) {
    const start = total - CREDITS * TEST; if (tAbs < start) return;
    const tl = tAbs - start, a = clamp(tl / 1.5, 0, 1);
    cx.fillStyle = "rgba(0,0,0," + 0.72 * a + ")"; cx.fillRect(0, 0, W, H);
    const fontOf = (L) => (L.h ? FT(700, VERT ? 54 : 50, "p") : L.s === 1 ? FT(600, VERT ? 30 : 28, "c") : L.s === 2 ? FT(500, VERT ? 28 : 26, "c") : FT(500, VERT ? 38 : 34, "c", L.i));
    if (!info.layout) {
      let y = 0; info.layout = [];
      for (const L of info) {
        cx.font = fontOf(L); const lines = [];
        let cur = ""; for (const w of L.t.split(" ")) { const t = cur ? cur + " " + w : w; if (cx.measureText(t).width > W * 0.84 && cur) { lines.push(cur); cur = w; } else cur = t; }
        lines.push(cur);
        const lh = L.h ? (VERT ? 70 : 62) : L.s === 2 ? (VERT ? 40 : 36) : L.g ? (VERT ? 18 : 14) : (VERT ? 52 : 46);
        for (const l of lines) { info.layout.push({ L, l, y }); y += lh; }
        if (!L.t) y += L.g ? 0 : lh * 0.4;
      }
      info.height = y;
    }
    const endHold = 7 * TEST, scrollT = CREDITS * TEST - endHold - 1.5;
    const y0 = H + 40 - (H + 40 + info.height - H * 0.15) * clamp((tl - 1.5) / scrollT, 0, 1);
    cx.textAlign = "center"; cx.fillStyle = "#fff"; cx.shadowColor = "rgba(0,0,0,.6)"; cx.shadowBlur = 12;
    if (tl < CREDITS * TEST - endHold) {
      const fadeEnd = clamp((CREDITS * TEST - endHold - tl) / 0.8, 0, 1);
      for (const it of info.layout) { const y = y0 + it.y; if (y < -80 || y > H + 80) continue; cx.globalAlpha = a * fadeEnd * (it.L.s === 2 ? 0.75 : 1); cx.font = fontOf(it.L); spaced(it.l, W / 2, y, it.L.s === 1 ? 6 : 0); }
    } else {
      const b = win(tl, CREDITS * TEST - endHold, CREDITS * TEST - endHold + 1.5, CREDITS * TEST - 1.2, CREDITS * TEST - 0.2);
      cx.globalAlpha = b; cx.font = FT(700, VERT ? 92 : 104, "p", 1); wrapCenter("Auf Wiedersehen, Wien", W / 2, H / 2 - 20, W * 0.86, VERT ? 110 : 120);
      cx.font = FT(500, VERT ? 42 : 44, "c", 1); cx.fillText("Navidad 2026", W / 2, H / 2 + (VERT ? 140 : 110));
    }
    cx.globalAlpha = 1; cx.shadowBlur = 0;
  }

  // ---------------- composición de un fotograma ----------------
  function postFX(sh, tAbs, f) {
    // nieve en Semmering y en las escenas nocturnas
    const p = sh.items[0];
    if (sh.style !== "fast" || p.cat === "snow") if (p.cat === "snow" || (sh.style === "slow" && p.lum < 0.33)) {
      cx.fillStyle = "rgba(255,255,255,0.75)";
      for (const fl of flakes) { const y = ((fl.y + tAbs * fl.s) % 1) * H, x = (fl.x + Math.sin(tAbs * 0.7 + fl.w) * 0.01) * W; cx.beginPath(); cx.arc(x, y, fl.r * (W / 1080), 0, 6.283); cx.fill(); }
    }
    // destello cálido en los bloques lentos
    if (sh.style === "slow" || sh.type === "intro") {
      const lx = W * (0.2 + 0.6 * (0.5 + 0.5 * Math.sin(tAbs * 0.13))), ly = H * 0.25;
      const g = cx.createRadialGradient(lx, ly, 0, lx, ly, Math.max(W, H) * 0.6);
      g.addColorStop(0, "rgba(255,170,90,0.16)"); g.addColorStop(1, "rgba(255,170,90,0)");
      cx.globalCompositeOperation = "screen"; cx.fillStyle = g; cx.fillRect(0, 0, W, H); cx.globalCompositeOperation = "source-over";
    }
    cx.drawImage(vign, 0, 0);
    cx.globalCompositeOperation = "overlay"; cx.globalAlpha = 0.07;
    const gtile = grains[f % 4], ox = -Math.floor(rnd() * 512), oy = -Math.floor(rnd() * 512);
    for (let y = oy; y < H; y += 512) for (let x = ox; x < W; x += 512) cx.drawImage(gtile, x, y);
    cx.globalAlpha = 1; cx.globalCompositeOperation = "source-over";
  }

  async function frame(shots, idx, tAbs, f, total, FAMILY, info) {
    const sh = shots[idx], prev = shots[idx - 1];
    cx.fillStyle = "#000"; cx.fillRect(0, 0, W, H);
    const tl = tAbs - sh.t0, tr = sh.tr || { k: "none", d: 0 };
    await syncVideo(sh, tAbs);
    if (prev && tl < tr.d && (tr.k === "xf" || tr.k === "whip" || tr.k === "dip")) {
      const a = clamp(tl / tr.d, 0, 1);
      await syncVideo(prev, tAbs);
      if (tr.k === "xf") { drawShot(prev, tAbs); cx.globalAlpha = ease(a); drawShot(sh, tAbs); cx.globalAlpha = 1; }
      else if (tr.k === "dip") {
        if (a < 0.5) { drawShot(prev, tAbs); cx.fillStyle = "rgba(0,0,0," + a * 2 + ")"; cx.fillRect(0, 0, W, H); }
        else { drawShot(sh, tAbs); cx.fillStyle = "rgba(0,0,0," + (1 - a) * 2 + ")"; cx.fillRect(0, 0, W, H); }
      } else {
        const e = easeIO(a), dir = sh.dir || 1, dx = (VERT ? W : W) * e * dir;
        cx.save(); for (let k = 0; k < 4; k++) { cx.globalAlpha = k === 0 ? 1 : 0.28; cx.setTransform(1, 0, 0, 1, -dx - k * 26 * dir * Math.sin(a * Math.PI), 0); drawShot(prev, tAbs); }
        for (let k = 0; k < 4; k++) { cx.globalAlpha = k === 0 ? 1 : 0.28; cx.setTransform(1, 0, 0, 1, W * dir - dx + k * 26 * dir * Math.sin(a * Math.PI), 0); drawShot(sh, tAbs); }
        cx.restore(); cx.globalAlpha = 1;
      }
    } else if (tr.k === "zoom" && tl < tr.d) {
      const a = easeOut(clamp(tl / tr.d, 0, 1)), z = 1 + 0.22 * (1 - a);
      cx.save(); cx.setTransform(z, 0, 0, z, (W - W * z) / 2, (H - H * z) / 2); drawShot(sh, tAbs); cx.restore();
    } else drawShot(sh, tAbs);
    if (sh.flash && tl < 0.22) { cx.fillStyle = "rgba(255,250,240," + (1 - tl / 0.22) ** 2 * 0.85 + ")"; cx.fillRect(0, 0, W, H); }
    postFX(sh, tAbs, f);
    texts(sh, tAbs, FAMILY, total);
    credits(tAbs, total, info);
    if (tAbs < 1.0) { cx.fillStyle = "rgba(0,0,0," + (1 - tAbs) + ")"; cx.fillRect(0, 0, W, H); }
    if (tAbs > total - 1.2) { cx.fillStyle = "rgba(0,0,0," + clamp((tAbs - (total - 1.2)) / 1.0, 0, 1) + ")"; cx.fillRect(0, 0, W, H); }
  }


  // AAC con ffmpeg.wasm (Chrome en Linux no trae codificador AAC). Devuelve los bloques ADTS.
  async function aacWasm(L, R) {
    if (typeof createFFmpegCore === "undefined") await new Promise((res, rej) => { const sc = document.createElement("script"); sc.src = FFBASE + "ffmpeg-core.js"; sc.onload = res; sc.onerror = () => rej(new Error("No se pudo cargar ffmpeg")); document.head.append(sc); });
    const core = await createFFmpegCore({ mainScriptUrlOrBlob: FFBASE + "ffmpeg-core.js#" + btoa(JSON.stringify({ wasmURL: FFBASE + "ffmpeg-core.wasm" })) });
    const n = L.length, wav = new Uint8Array(44 + n * 4), dv = new DataView(wav.buffer);
    const wr = (o, s) => { for (let i = 0; i < s.length; i++) wav[o + i] = s.charCodeAt(i); };
    wr(0, "RIFF"); dv.setUint32(4, 36 + n * 4, true); wr(8, "WAVEfmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true);
    dv.setUint32(24, SR, true); dv.setUint32(28, SR * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true); wr(36, "data"); dv.setUint32(40, n * 4, true);
    for (let i = 0, o = 44; i < n; i++, o += 4) { dv.setInt16(o, clamp(Math.round(L[i] * 32767), -32768, 32767), true); dv.setInt16(o + 2, clamp(Math.round(R[i] * 32767), -32768, 32767), true); }
    core.FS.writeFile("a.wav", wav);
    core.exec("-i", "a.wav", "-c:a", "aac", "-b:a", "192k", "-f", "adts", "a.aac");
    const aac = core.FS.readFile("a.aac");
    if (!aac || aac.length < 1000) throw new Error("ffmpeg no generó AAC");
    const frames = [];
    for (let p = 0; p + 7 < aac.length;) {
      if (aac[p] !== 0xff || (aac[p + 1] & 0xf0) !== 0xf0) { p++; continue; }
      const prot = !(aac[p + 1] & 1), len = ((aac[p + 3] & 3) << 11) | (aac[p + 4] << 3) | (aac[p + 5] >> 5), hl = prot ? 9 : 7;
      frames.push({ h: aac.slice(p, p + 7), d: aac.slice(p + hl, p + len) }); p += len;
    }
    const h0 = frames[0].h, profile = ((h0[2] >> 6) & 3) + 1, fi = (h0[2] >> 2) & 15, chc = ((h0[2] & 1) << 2) | (h0[3] >> 6);
    const asc = new Uint8Array([(profile << 3) | (fi >> 1), ((fi & 1) << 7) | (chc << 3)]);
    return { frames, profile, chc, asc };
  }

  // ---------------- principal ----------------
  async function main(FAMILY) {
    setupCanvas();
    const audio = await buildAudio();
    log("Música lista: " + audio.total.toFixed(1) + " s");
    const onsets = findOnsets(audio.L, audio.R);
    const E = onsetEnv(audio.L, audio.R);
    log("Golpes musicales detectados: " + onsets.length);
    const { keep, vids } = await plan();
    const { S, intro } = assign(keep, vids, audio.segs, E);
    const shots = buildShots(S, intro, onsets, audio.total);
    const nPh = new Set(shots.flatMap((s) => s.items.filter((p) => !p.v))).size, nV = new Set(shots.flatMap((s) => s.items.filter((p) => p.v))).size;
    $("summary").textContent = MUSIC.map((m) => m.key + ": " + S[m.key].places.map((c) => c.name + " " + c.items.length).join(", ") + " [" + S[m.key].beats.length + " pulsos]").join(" · ") + " · planos: " + shots.length;
    log("Montaje: " + shots.length + " planos, " + nPh + " fotos, " + nV + " vídeos, " + audio.total.toFixed(0) + " s");
    const authors = [...new Set(keep.concat(vids).map((p) => (p.by || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
    const info = [{ t: "VIENA · NAVIDAD 2026", s: 1 }, { t: "" }, { t: "Una película de la familia", i: 1 }, { t: FAMILY, h: 1 }, { t: "" }, { t: "FOTOS Y VÍDEOS", s: 1 }, ...authors.map((a) => ({ t: a })), { t: "" }, { t: "MÚSICA", s: 1 }, { t: "Wolfgang Amadeus Mozart", h: 1 }, ...MUSIC.flatMap((m) => [{ t: m.credit[0], i: 1 }, { t: m.credit[1], s: 2 }, { t: "", g: 1 }]), { t: "" }, { t: "Grabaciones libres de Wikimedia Commons", i: 1 }, { t: "" }, { t: nPh + " fotos · " + nV + " vídeos · 19 – 23 de diciembre de 2026", s: 1 }];

    const idxAt = (t) => { let lo = 0, hi = shots.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (shots[m].t0 <= t) lo = m; else hi = m - 1; } return lo; };
    if (STILLS.length) {
      for (const t of STILLS) {
        const i = idxAt(t); await prepare(shots[i]); if (shots[i - 1]) await prepare(shots[i - 1]);
        await frame(shots, i, t, Math.round(t * FPS), audio.total, FAMILY, info);
        const blob = await cv.convertToBlob({ type: "image/jpeg", quality: 0.85 });
        const img = document.createElement("img"); img.src = URL.createObjectURL(blob); img.title = t + " s · " + shots[i].type + " · " + shots[i].style; $("stills").append(img);
      }
      window.__stills = true; log("✅ Fotogramas de prueba listos"); return;
    }

    // audio: AAC (nativo o ffmpeg.wasm) para que funcione en iPhone, Apple TV y Fotos
    const aacCfg = { codec: "mp4a.40.2", sampleRate: SR, numberOfChannels: 2, bitrate: 192000 };
    const nativeAac = typeof AudioEncoder !== "undefined" && (await AudioEncoder.isConfigSupported(aacCfg)).supported;
    let wasm = null;
    if (!nativeAac) { log("Codificando el audio en AAC…"); try { wasm = await aacWasm(audio.L, audio.R); } catch (e) { log("AAC no disponible (" + e.message + "), uso Opus"); } }
    const useAac = nativeAac || !!wasm;
    log("Audio: " + (nativeAac ? "AAC" : wasm ? "AAC (ffmpeg)" : "Opus"));
    const vcfg = { codec: "avc1.640028", width: W, height: H, bitrate: BITRATE, framerate: FPS, avc: { format: "avc" }, latencyMode: "quality" };
    if (!(await VideoEncoder.isConfigSupported(vcfg)).supported) throw new Error("Este navegador no codifica H.264 " + W + "x" + H);
    const muxer = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: "avc", width: W, height: H, frameRate: FPS }, audio: { codec: useAac ? "aac" : "opus", numberOfChannels: 2, sampleRate: SR }, fastStart: "in-memory", firstTimestampBehavior: "offset" });
    if (wasm) {
      const fd = (1024 / SR) * 1e6;
      wasm.frames.forEach((fr, i) => muxer.addAudioChunkRaw(fr.d, "key", Math.round(i * fd), Math.round(fd), i === 0 ? { decoderConfig: { codec: "mp4a.40." + wasm.profile, numberOfChannels: wasm.chc, sampleRate: SR, description: wasm.asc } } : undefined));
    } else {
      let aErr = null;
      const acfg = nativeAac ? aacCfg : { codec: "opus", sampleRate: SR, numberOfChannels: 2, bitrate: 160000 };
      const aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => (aErr = e) });
      aenc.configure(acfg);
      const CH = 4800, NS = Math.floor(audio.total * SR);
      for (let o = 0; o < NS; o += CH) {
        const n = Math.min(CH, NS - o), buf = new Float32Array(n * 2);
        buf.set(audio.L.subarray(o, o + n), 0); buf.set(audio.R.subarray(o, o + n), n);
        const ad = new AudioData({ format: "f32-planar", sampleRate: SR, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((o / SR) * 1e6), data: buf });
        aenc.encode(ad); ad.close();
        if (aenc.encodeQueueSize > 20) await new Promise((r) => setTimeout(r, 1));
        if (aErr) throw aErr;
      }
      await aenc.flush(); if (aErr) throw aErr;
    }
    audio.L = audio.R = null; wasm = null;

    let encErr = null;
    const enc = new VideoEncoder({ output: (ch, meta) => muxer.addVideoChunk(ch, meta), error: (e) => (encErr = e) });
    enc.configure(vcfg);
    const NF = Math.floor(audio.total * FPS); const t0 = performance.now(); const prevC = $("prev").getContext("2d");
    let lastIdx = 0;
    for (let f = 0; f < NF; f++) {
      if (encErr) throw encErr;
      const tt = f / FPS, idx = idxAt(tt);
      for (let j = lastIdx; j < idx - 1; j++) release(shots[j]);
      if (idx - 1 > lastIdx) lastIdx = idx - 1;
      await prepare(shots[idx]); if (idx > 0) await prepare(shots[idx - 1]);
      for (let j = idx + 1; j < shots.length && shots[j].t0 < tt + 2.5; j++) await prepare(shots[j]);
      await frame(shots, idx, tt, f, audio.total, FAMILY, info);
      const vf = new VideoFrame(cv, { timestamp: Math.round(tt * 1e6), duration: Math.round(1e6 / FPS) });
      enc.encode(vf, { keyFrame: f % (FPS * 2) === 0 }); vf.close();
      while (enc.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 4));
      if (f % 150 === 0) {
        const el = (performance.now() - t0) / 1000, eta = (el / (f + 1)) * (NF - f - 1);
        log("Montando " + Math.round(tt) + " / " + Math.round(audio.total) + " s · faltan ~" + Math.round(eta / 60) + " min");
        prevC.drawImage(cv, 0, 0, $("prev").width, $("prev").height);
      }
    }
    await enc.flush(); muxer.finalize();
    const buf = muxer.target.buffer;
    log("Película lista: " + (buf.byteLength / 1e6).toFixed(1) + " MB");
    window.__movieSize = buf.byteLength;
    if (NOUP) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([buf], { type: "video/mp4" })); a.download = "prueba-" + MODE + ".mp4"; a.id = "dl"; a.textContent = "Descargar prueba"; document.body.append(a); window.__done = true; log("✅ TERMINADO (sin subir)"); return; }
    const P = 20_000_000, parts = Math.ceil(buf.byteLength / P);
    for (let i = 0; i < parts; i++) {
      for (let tries = 0; ; tries++) {
        try { await api("/api/movie/part?v=" + MODE + "&i=" + i, { method: "PUT", headers: { "x-del": ADMIN, "content-type": "application/octet-stream" }, body: buf.slice(i * P, Math.min(buf.byteLength, (i + 1) * P)) }); break; }
        catch (e) { if (tries >= 3) throw e; log("Reintentando parte " + (i + 1) + "…"); await new Promise((r) => setTimeout(r, 3000)); }
      }
      log("Subida parte " + (i + 1) + "/" + parts);
    }
    await api("/api/movie/commit?v=" + MODE, { method: "POST", headers: { "x-del": ADMIN, "content-type": "application/json" }, body: JSON.stringify({ parts, size: buf.byteLength, duration: audio.total, photos: nPh, videos: nV, w: W, h: H, part: P }) });
    log("✅ TERMINADO: película " + (MODE === "v" ? "vertical" : "horizontal") + " subida (" + (buf.byteLength / 1e6).toFixed(1) + " MB)");
    window.__done = true; $("done").hidden = false;
  }

  async function start(mode) {
    MODE = mode; VERT = mode === "v"; W = VERT ? 1080 : 1920; H = VERT ? 1920 : 1080; BITRATE = VERT ? 3_200_000 : 2_800_000;
    if (!VERT) { $("prev").width = 480; $("prev").height = 270; }
    $("gov").disabled = $("goh").disabled = true;
    try {
      await Promise.all(["900 100px 'Playfair Display'", "700 60px 'Playfair Display'", "italic 700 60px 'Playfair Display'", "600 40px 'Cormorant Garamond'", "500 40px 'Cormorant Garamond'", "italic 500 40px 'Cormorant Garamond'"].map((f) => document.fonts.load(f)));
      await main($("fam").value.trim());
    } catch (e) { log("❌ ERROR: " + (e && e.message)); console.error(e); window.__err = String(e && e.message); }
  }
  $("gov").addEventListener("click", () => start("v"));
  $("goh").addEventListener("click", () => start("h"));
  if (q.get("auto")) setTimeout(() => start(q.get("auto") === "h" ? "h" : "v"), 300);
  (async () => {
    const v = typeof VideoEncoder !== "undefined" ? (await VideoEncoder.isConfigSupported({ codec: "avc1.640028", width: 1080, height: 1920, bitrate: 3e6, framerate: FPS })).supported : false;
    const a = typeof AudioEncoder !== "undefined" ? (await AudioEncoder.isConfigSupported({ codec: "mp4a.40.2", sampleRate: SR, numberOfChannels: 2, bitrate: 192000 })).supported : false;
    const o = typeof AudioEncoder !== "undefined" ? (await AudioEncoder.isConfigSupported({ codec: "opus", sampleRate: SR, numberOfChannels: 2, bitrate: 160000 })).supported : false;
    $("cap").textContent = "H.264 vertical: " + (v ? "sí" : "NO") + " · AAC: " + (a ? "sí" : "no") + " · Opus: " + (o ? "sí" : "no");
  })();
}
