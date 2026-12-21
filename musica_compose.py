"""Vals original para la película de Viena (≈10 min), sintetizado con GeneralUser GS.
Melodías generadas por reglas (motivo + secuencia + cadencia); nada copiado de obras existentes."""
import random, numpy as np, tinysoundfont as tsf, wave, sys

SR = 44100
TARGET = float(sys.argv[1]) if len(sys.argv) > 1 else 600.0
rng = random.Random(1897)  # año de la noria del Prater

MAJOR = [0, 2, 4, 5, 7, 9, 11]
def deg2midi(tonic, d):  # d = índice diatónico (0 = tónica)
    o, r = divmod(d, 7)
    return tonic + 12 * o + MAJOR[r]

# acordes como grados (raíz diatónica)
CH = {"I": 0, "ii": 1, "iii": 2, "IV": 3, "V": 4, "vi": 5, "V7": 4}
def chord_degs(sym):
    r = CH[sym]
    ds = [r, r + 2, r + 4]
    if sym == "V7": ds.append(r + 6)
    return ds

PHR_A = ["I", "I", "V7", "V7", "V7", "V7", "I", "I", "I", "I", "IV", "IV", "I", "V7", "I", "I"]
PHR_B = ["vi", "vi", "ii", "ii", "V7", "V7", "I", "I", "IV", "IV", "I", "vi", "ii", "V7", "I", "I"]
PHR_HALF = ["I", "I", "IV", "IV", "I", "I", "V7", "V7", "I", "I", "IV", "ii", "I", "V7", "V7", "V7"]

RHYTHMS = [  # (inicio en negras, duración) dentro de un compás de 3
    [(0, 2), (2, 1)], [(0, 3)], [(0, 1), (1, 1), (2, 1)], [(0, 1), (1, 2)], [(0, 2.5), (2.5, 0.5)],
]

def make_theme(seed):
    r = random.Random(seed)
    motif_rh = [r.choice(RHYTHMS[:2] + RHYTHMS[3:]), r.choice(RHYTHMS)]
    shape = [r.choice([-2, -1, 1, 2, 3]) for _ in range(6)]
    return {"rh": motif_rh, "shape": shape, "start": r.choice([2, 4, 7]), "seed": seed}

def melody_for(theme, prog, cadence_bar_rest=True):
    """Devuelve lista de (compás, inicio_negra, dur, grado)."""
    r = random.Random(theme["seed"] * 7 + len(prog))
    notes, cur = [], theme["start"]
    for b, sym in enumerate(prog):
        cds = chord_degs(sym)
        phrase_pos = b % 4
        rh = theme["rh"][b % 2] if phrase_pos < 3 else [(0, 3)]
        if b == len(prog) - 1: rh = [(0, 3)]
        for j, (st, du) in enumerate(rh):
            if j == 0:  # tiempo fuerte: nota del acorde más cercana
                cands = [c + 7 * k for c in cds for k in (0, 1, 2)]
                target = cur + theme["shape"][(b + j) % len(theme["shape"])] * (1 if b % 8 < 4 else -1)
                cur = min(cands, key=lambda c: (abs(c - target), r.random()))
            else:
                cur += r.choice([-1, 1, 1, 2, -2])
            cur = max(2, min(12, cur))
            if b == len(prog) - 1 and sym == "I":
                cur = min([7, 9, 11], key=lambda c: abs(c - cur))
            notes.append((b, st, du, cur))
    return notes

EVENTS = []  # (t, kind, ch, key, vel)
def note(t, dur, ch, key, vel):
    EVENTS.append((t, 1, ch, int(key), int(max(1, min(127, vel)))))
    EVENTS.append((t + dur, 0, ch, int(key), 0))

# canales / instrumentos GM
PROG = {0: 40, 1: 73, 2: 48, 3: 45, 4: 46, 5: 9, 6: 60, 7: 47, 8: 0, 9: 42, 10: 49, 11: 8}
#        violín flauta cuerdas pizz arpa glock trompas timbal piano chelo cuerdas2 celesta

def section(t0, bpm, key_tonic, theme, prog, orch, dyn=1.0):
    beat = 60 / bpm; bar = 3 * beat
    mel = melody_for(theme, prog)
    for (b, st, du, d) in mel:
        t = t0 + b * bar + st * beat; L = du * beat * 0.95
        m = deg2midi(key_tonic, d)
        v = (78 + 10 * (b % 4 == 0)) * dyn
        if "vln" in orch: note(t, L, 0, m, v)
        if "fl" in orch: note(t, L, 1, m + 12, v * 0.8)
        if "pno" in orch: note(t, L * 0.9, 8, m + 12, v * 0.85)
        if "cel" in orch: note(t, L, 11, m + 12, v * 0.7)
        if "hrn" in orch and st == 0: note(t, L, 6, m - 12, v * 0.6)
    for b, sym in enumerate(prog):
        t = t0 + b * bar
        cds = chord_degs(sym)
        root = deg2midi(key_tonic - 24, cds[0])
        fifth = deg2midi(key_tonic - 24, cds[2])
        bass = root if b % 2 == 0 else fifth
        if "pizz" in orch: note(t, beat * 0.9, 3, bass, 88 * dyn)
        if "cello" in orch: note(t, beat * 0.95, 9, bass, 80 * dyn)
        chord = [deg2midi(key_tonic, c) for c in cds[1:]] + [deg2midi(key_tonic, cds[0]) + 12]
        for beat_i in (1, 2):
            for c in chord:
                if "str" in orch: note(t + beat_i * beat, beat * 0.55, 2, c, 58 * dyn)
                if "pchd" in orch: note(t + beat_i * beat, beat * 0.4, 8, c, 50 * dyn)
        if "pad" in orch:
            for c in chord: note(t, bar * 0.98, 10, c - 12, 46 * dyn)
        if "harp" in orch:
            arp = sorted(chord + [chord[0] + 12])
            for i, c in enumerate(arp[:3]): note(t + i * beat, beat * 1.5, 4, c, 55 * dyn)
        if "glock" in orch and b % 4 == 3: note(t + 2 * beat, beat, 5, chord[-1] + 24, 50 * dyn)
        if "timp" in orch and b % 8 == 7: note(t, beat, 7, root + 12, 70 * dyn)
    return t0 + len(prog) * bar

def intro(t0, key):
    bpm = 96; beat = 60 / bpm; bar = 3 * beat
    prog = ["I", "vi", "IV", "V7", "I", "iii", "IV", "V7", "vi", "IV", "ii", "V7"]
    for b, sym in enumerate(prog):
        t = t0 + b * bar; cds = chord_degs(sym)
        for c in cds[:3]: note(t, bar * 1.02, 10, deg2midi(key, c), 52 + 2 * b)
        note(t, bar, 9, deg2midi(key - 24, cds[0]), 60)
        for i in range(6): note(t + i * beat / 2, beat * 1.2, 4, deg2midi(key, cds[i % 3] + 7 * (i // 3)), 50)
        if b % 2 == 1: note(t + beat, beat * 2, 11, deg2midi(key + 12, cds[2]), 48)
    return t0 + len(prog) * bar

def coda(t0, key, bpm=168):
    beat = 60 / bpm; bar = 3 * beat
    prog = ["I", "IV", "I", "V7"] * 3 + ["I", "I", "IV", "IV", "V7", "V7", "I", "I"]
    for b, sym in enumerate(prog):
        t = t0 + b * bar; cds = chord_degs(sym)
        top = deg2midi(key + 12, cds[0] + 7)
        note(t, beat * 2, 0, top, 90); note(t, beat * 2, 1, top + 12, 70)
        note(t, beat, 3, deg2midi(key - 24, cds[0]), 92); note(t, beat, 9, deg2midi(key - 24, cds[0]), 85)
        for bi in (1, 2):
            for c in cds[1:]: note(t + bi * beat, beat * 0.5, 2, deg2midi(key, c), 62)
        if b % 4 == 3: note(t, beat, 7, deg2midi(key - 12, cds[0]), 80)
    t = t0 + len(prog) * bar
    for c in [0, 2, 4, 7, 9, 11, 14]:  # acorde final largo
        note(t, 7.5, 10, deg2midi(key - 12, c), 70); note(t, 7.5, 2, deg2midi(key, c), 64)
    note(t, 7.5, 7, deg2midi(key - 12, 0), 90); note(t, 7.0, 4, deg2midi(key + 12, 7), 60)
    note(t + 0.4, 6.5, 5, deg2midi(key + 24, 4), 55)
    return t + 8.5

# ---- plan de la pieza ----
D, G, Bb, A, F = 62, 55, 58, 57, 53
themes = {k: make_theme(s) for k, s in [("A", 11), ("B", 23), ("C", 37), ("D", 41)]}
themes["A"]["rh"] = [[(0, 2), (2, 1)], [(0, 1), (1, 1), (2, 1)]]
themes["B"]["rh"] = [[(0, 1), (1, 2)], [(0, 3)]]
themes["C"]["rh"] = [[(0, 2.5), (2.5, 0.5)], [(0, 2), (2, 1)]]
themes["D"]["rh"] = [[(0, 1), (1, 1), (2, 1)], [(0, 2), (2, 1)]]
plan = [  # (tema, tonalidad, frase1, frase2, orquestación, dinámica)
    ("A", D, PHR_A, PHR_HALF, {"fl", "pizz", "str", "harp"}, 0.8),
    ("A", D, PHR_A, PHR_A, {"vln", "fl", "pizz", "cello", "str", "pad"}, 1.0),
    ("B", G, PHR_B, PHR_A, {"vln", "cello", "str", "harp"}, 0.9),
    ("B", G, PHR_B, PHR_A, {"vln", "fl", "pizz", "cello", "str", "glock"}, 1.0),
    ("A", D, PHR_A, PHR_A, {"cel", "pizz", "harp", "pad"}, 0.75),
    ("C", Bb, PHR_HALF, PHR_A, {"hrn", "vln", "cello", "pad", "harp"}, 0.85),
    ("C", Bb, PHR_B, PHR_A, {"vln", "fl", "cello", "str", "timp"}, 1.0),
    ("A", D, PHR_A, PHR_A, {"vln", "fl", "pizz", "cello", "str", "glock", "timp"}, 1.05),
    ("D", A, PHR_A, PHR_HALF, {"pno", "pchd", "pizz"}, 0.8),
    ("D", A, PHR_B, PHR_A, {"vln", "pno", "cello", "str", "pad"}, 1.0),
    ("B", G, PHR_B, PHR_A, {"fl", "cel", "pizz", "harp"}, 0.8),
    ("A", D, PHR_A, PHR_A, {"pno", "pchd", "cello"}, 0.75),
    ("C", Bb, PHR_B, PHR_A, {"vln", "hrn", "cello", "str", "pad", "timp"}, 1.05),
    ("D", A, PHR_A, PHR_A, {"vln", "fl", "pizz", "cello", "str", "glock"}, 1.05),
    ("B", G, PHR_B, PHR_A, {"vln", "fl", "cello", "str", "harp", "timp"}, 1.1),
    ("A", D, PHR_A, PHR_A, {"vln", "fl", "hrn", "pizz", "cello", "str", "pad", "glock", "timp"}, 1.15),
]
# tempo que ajusta la duración total al objetivo
def total_len(bpm):
    return 12 * 3 * 60 / 96 + len(plan) * 32 * 3 * 60 / bpm + 20 * 3 * 60 / bpm + 8.5
bpm = 168
for _ in range(50): bpm *= total_len(bpm) / TARGET
t = intro(0.0, D)
for (th, key, p1, p2, orch, dyn) in plan:
    t = section(t, bpm, key, themes[th], p1, orch, dyn)
    t = section(t, bpm, key, themes[th], p2, orch, dyn * 1.03)
t = coda(t, D, bpm)
DUR = TARGET
print("bpm %.2f  fin %.2f s" % (bpm, t))

# ---- síntesis ----
syn = tsf.Synth(samplerate=SR, gain=-6)
sf = syn.sfload("/home/claude/mrbumpy409/generaluser-gs/GeneralUser-GS.sf2")
for ch, pr in PROG.items(): syn.program_select(ch, sf, 0, pr)
for ch, pan in {0: 52, 1: 80, 2: 40, 3: 70, 4: 30, 5: 90, 6: 60, 7: 64, 8: 64, 9: 76, 10: 50, 11: 84}.items():
    syn.control_change(ch, 10, pan); syn.control_change(ch, 7, 100)
EVENTS.sort(key=lambda e: (e[0], e[1]))
N = int(DUR * SR); out = np.zeros((N, 2), np.float32); pos = 0
for (et, kind, ch, key, vel) in EVENTS + [(DUR, -1, 0, 0, 0)]:
    s = min(N, int(et * SR))
    if s > pos:
        buf = np.frombuffer(syn.generate(s - pos), dtype=np.float32).reshape(-1, 2)
        out[pos:s] = buf; pos = s
    if kind == 1: syn.noteon(ch, key, vel)
    elif kind == 0: syn.noteoff(ch, key)
if pos < N: out[pos:] = np.frombuffer(syn.generate(N - pos), dtype=np.float32).reshape(-1, 2)

# reverberación de sala (Schroeder) suave
def reverb(x, mix=0.22):
    y = np.zeros_like(x)
    for ch in range(2):
        s = x[:, ch].astype(np.float64); acc = np.zeros_like(s)
        for d, g in [(1557, .84), (1617, .83), (1491, .835), (1422, .845), (1277, .85), (1356, .84)]:
            d += 23 * ch; buf = np.zeros_like(s)
            for i in range(0, len(s), d):
                seg = s[i:i + d]; prev = buf[i - d:i - d + len(seg)] if i >= d else 0
                buf[i:i + len(seg)] = seg + g * prev
            acc += buf
        acc /= 6
        y[:, ch] = acc
    return (1 - mix) * x + mix * y.astype(np.float32)
out = reverb(out)
# fundido final y normalización
fade = int(6 * SR); out[-fade:] *= np.linspace(1, 0, fade)[:, None] ** 1.5
fin = int(0.8 * SR); out[:fin] *= np.linspace(0, 1, fin)[:, None]
out /= max(1e-6, np.abs(out).max()) / 0.89
pcm = (out * 32767).astype(np.int16)
with wave.open("/home/claude/music/vals.wav", "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print("ok", len(pcm) / SR)
