"""Efectos de DJ para la entrada y la salida del extended (samples CC0 reales + DSP numpy/scipy)."""
import copy
from functools import lru_cache
import os

import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, sosfilt

from .common import SR

_SAMPLES_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "samples")


@lru_cache(maxsize=16)
def _sample(nombre):
    """Carga un WAV incluido en `samples/` (44.1 kHz estéreo float32) o devuelve None si no existe."""
    ruta = os.path.join(_SAMPLES_DIR, nombre)
    if not os.path.exists(ruta):
        return None
    y, sr = sf.read(ruta, always_2d=True, dtype="float32")
    if y.shape[1] == 1:
        y = np.repeat(y, 2, axis=1)
    y = np.ascontiguousarray(y[:, :2])
    if sr != SR and len(y) > 4:
        n_dst = max(4, int(round(len(y) * SR / sr)))
        idx_src = np.arange(len(y), dtype=np.float64)
        idx_dst = np.linspace(0, len(y) - 1, n_dst)
        y = np.stack([np.interp(idx_dst, idx_src, y[:, c]) for c in range(2)], 1).astype(np.float32)
    return y


def _ajustar_duracion(x, n):
    """Estira o comprime linealmente un fragmento estéreo hasta exactamente `n` muestras."""
    if n <= 0 or len(x) == 0:
        return np.zeros((max(0, n), 2), dtype=np.float32)
    if len(x) == n:
        return x.copy()
    idx_src = np.arange(len(x), dtype=np.float64)
    idx_dst = np.linspace(0, len(x) - 1, n)
    return np.stack([np.interp(idx_dst, idx_src, x[:, c]) for c in range(2)], 1).astype(np.float32)

# ----------------------------------------------------------------------------- ajustes por defecto
FX_APAGADO = {
    "preset": "ninguno",
    "intro": {
        "filtro": {"on": False, "tipo": "lp", "desde_hz": 700, "compases": 4},   # filtro que se abre hasta la canción
        "riser": {"on": False, "compases": 2, "nivel_db": -14},                  # barrido de ruido que sube
        "impacto": {"on": False, "nivel_db": -12},                               # golpe grave + platillo al entrar
        "corte": {"on": False, "tiempos": 1},                                    # silencio justo antes de la voz
        "redoble": {"on": False, "tiempos": 4, "nivel_db": -12},                 # redoble de caja que acelera
        "bateria": {"on": False, "nivel_db": 0},                                 # refuerza la batería de la intro
        "platillo_inv": {"on": False, "tiempos": 8, "nivel_db": -14},            # platillo invertido que sube hasta el golpe
        "sirena": {"on": False, "compases": 2, "nivel_db": -22},                 # sirena que sube de tono
        "caida_graves": {"on": False, "nivel_db": -8},                           # sub grave largo tras el golpe
        "freno": {"on": False, "tiempos": 1},                                    # freno de vinilo en el último tiempo
        "tartamudeo": {"on": False, "tiempos": 1, "division": 0.25},             # repite un trocito al final de la intro
        "bombeo": {"on": False, "profundidad": 0.5},                             # el sonido «respira» con cada bombo
        "bombo": {"on": False, "nivel_db": -12},                                 # bombo extra en cada tiempo
        "crescendo": {"on": False, "desde_db": -15},                             # la intro sube de volumen poco a poco
    },
    "transicion": {              # justo ANTES de la acapela: terminan exactamente donde ella entra
        "filtro": {"on": False, "hasta_hz": 700, "compases": 2},               # la canción se va apagando (sin agudos)
        "riser": {"on": False, "compases": 2, "nivel_db": -14},                # subida de ruido
        "platillo_inv": {"on": False, "tiempos": 4, "nivel_db": -14},          # platillo invertido
        "sirena": {"on": False, "compases": 2, "nivel_db": -22},               # sirena que sube
        "redoble": {"on": False, "tiempos": 4, "nivel_db": -12},               # redoble de caja
        "silencio": {"on": False, "tiempos": 1},                               # silencio justo antes de entrar
        "freno": {"on": False, "tiempos": 1},                                  # freno de vinilo
        "tartamudeo": {"on": False, "tiempos": 1, "division": 0.25},           # beat repeat
        "eco": {"on": False, "division": 0.75, "mezcla_db": -8, "ping_pong": True},  # eco estéreo ping-pong estilo Pioneer DJM
        "impacto": {"on": False, "nivel_db": -10},                             # golpe al entrar la acapela
        "caida_graves": {"on": False, "nivel_db": -8},                         # sub grave al entrar la acapela
    },
    "salida": {
        "eco": {"on": False, "division": 0.75, "mezcla_db": -8, "ping_pong": True},  # eco estéreo en la última frase de la voz
        "reverb": {"on": False, "seg": 2.5, "mezcla": 0.25},                     # cola de reverb tras la acapela
        "filtro": {"on": False, "hasta_hz": 500, "compases": 2},                 # filtro que se cierra
        "bateria": {"on": False, "nivel_db": -6},                                # batería de fondo bajo la acapela
        "corte_ritmico": {"on": False, "compases": 1, "division": 0.5},          # voz cortada al ritmo
        "freno": {"on": False, "tiempos": 1},                                    # freno de vinilo al final
        "impacto_final": {"on": False, "nivel_db": -12},                         # golpe final
    },
}

PRESETS = {
    "ninguno": copy.deepcopy(FX_APAGADO),
}


def _preset(nombre, intro, salida, trans=None):
    d = copy.deepcopy(FX_APAGADO)
    d["preset"] = nombre
    for k, v in (trans or {}).items():
        d["transicion"][k].update(v, on=True)
    for k, v in intro.items():
        d["intro"][k].update(v, on=True)
    for k, v in salida.items():
        d["salida"][k].update(v, on=True)
    return d


PRESETS["suave"] = _preset(
    "suave",
    {"filtro": {"tipo": "lp", "desde_hz": 800, "compases": 4}, "impacto": {"nivel_db": -14}},
    {"eco": {"division": 0.75, "mezcla_db": -10}, "reverb": {"seg": 2.2, "mezcla": 0.2}},
    {"filtro": {"hasta_hz": 900, "compases": 2}, "riser": {"compases": 1, "nivel_db": -16}, "impacto": {"nivel_db": -14}},
)
PRESETS["intenso"] = _preset(
    "intenso",
    {"filtro": {"tipo": "lp", "desde_hz": 400, "compases": 6}, "riser": {"compases": 2, "nivel_db": -12}, "impacto": {"nivel_db": -9},
     "redoble": {"tiempos": 4, "nivel_db": -12}, "bateria": {"nivel_db": 0}},
    {"eco": {"division": 0.75, "mezcla_db": -6}, "reverb": {"seg": 3.0, "mezcla": 0.3}, "filtro": {"hasta_hz": 600, "compases": 2},
     "bateria": {"nivel_db": -6}},
    {"filtro": {"hasta_hz": 600, "compases": 2}, "riser": {"compases": 2, "nivel_db": -12}, "platillo_inv": {"tiempos": 4, "nivel_db": -13},
     "redoble": {"tiempos": 4, "nivel_db": -12}, "impacto": {"nivel_db": -9}},
)

PRESETS["epico"] = _preset(
    "epico",
    {"filtro": {"tipo": "lp", "desde_hz": 350, "compases": 6}, "riser": {"compases": 2, "nivel_db": -12},
     "platillo_inv": {"tiempos": 8, "nivel_db": -13}, "impacto": {"nivel_db": -7}, "caida_graves": {"nivel_db": -7},
     "redoble": {"tiempos": 4, "nivel_db": -11}, "bateria": {"nivel_db": 2}, "bombo": {"nivel_db": -13},
     "bombeo": {"profundidad": 0.4}, "crescendo": {"desde_db": -14}},
    {"eco": {"division": 0.75, "mezcla_db": -6}, "reverb": {"seg": 3.0, "mezcla": 0.3}, "filtro": {"hasta_hz": 600, "compases": 2},
     "bateria": {"nivel_db": -6}, "impacto_final": {"nivel_db": -10}},
    {"filtro": {"hasta_hz": 500, "compases": 2}, "riser": {"compases": 2, "nivel_db": -11}, "platillo_inv": {"tiempos": 8, "nivel_db": -12},
     "sirena": {"compases": 2, "nivel_db": -22}, "redoble": {"tiempos": 4, "nivel_db": -11}, "silencio": {"tiempos": 1},
     "impacto": {"nivel_db": -7}, "caida_graves": {"nivel_db": -7}, "eco": {"division": 0.75, "mezcla_db": -7}},
)

FX_BASE = copy.deepcopy(FX_APAGADO)


# ----------------------------------------------------------------------------- utilidades
def _db(x):
    return float(10 ** (x / 20))


def barrido_filtro(x, f0, f1, tipo="lp", bloque=1024, mantener=0):
    """Filtro de 2.º orden cuya frecuencia de corte va (exponencialmente) de f0 a f1 a lo largo de `x`
    (se queda en f0 durante las primeras `mantener` muestras)."""
    n = len(x)
    if n < bloque * 2:
        return x
    out = np.empty_like(x)
    zi = None
    for a in range(0, n, bloque):
        e = min(n, a + bloque)
        prog = max(0.0, ((a + e) / 2 - mantener) / max(1, n - mantener))
        fc = f0 * (f1 / f0) ** prog
        fc = float(np.clip(fc, 30, 0.45 * SR))
        sos = butter(2, fc / (SR / 2), btype="low" if tipo == "lp" else "high", output="sos")
        if zi is None:
            zi = np.zeros((sos.shape[0], 2, x.shape[1]))
        out[a:e], zi = sosfilt(sos, x[a:e], axis=0, zi=zi)
    return out


def _rng(semilla):
    return np.random.default_rng(semilla)


def ruido_riser(n, rms, semilla=7):
    """Barrido de ruido estéreo + shimmer real de platillo que crece en brillo y volumen hasta el final."""
    if n <= 0:
        return np.zeros((0, 2), dtype=np.float32)
    r = _rng(semilla)
    x = r.standard_normal((n, 2)).astype(np.float32)
    x = barrido_filtro(x, 450, 9500, "hp")
    env = (np.linspace(0, 1, n) ** 2.1)[:, None]
    x = x * env
    swell = _sample("cymb_swell.wav")
    if swell is not None:
        tex = _ajustar_duracion(swell, n)
        tex = barrido_filtro(tex, 1800, 9000, "hp") if n > 4096 else tex
        tex_env = (np.linspace(0.05, 1.0, n) ** 1.9)[:, None]
        tex = tex * tex_env
        t_rms = float(np.sqrt((tex ** 2).mean())) + 1e-9
        x_rms = float(np.sqrt((x ** 2).mean())) + 1e-9
        x = 0.6 * (x / x_rms) + 0.45 * (tex / t_rms)
    p = float(np.sqrt((x ** 2).mean())) + 1e-9
    return (x * (rms / p)).astype(np.float32)


def impacto(pico, semilla=11):
    """Golpe club con bombo real de estudio + sub grave descendente + crash real (≈2,2 s)."""
    n = int(2.2 * SR)
    t = np.arange(n) / SR
    f = 38 + 64 * np.exp(-t / 0.10)
    fase = 2 * np.pi * np.cumsum(f) / SR
    boom = np.sin(fase) * np.exp(-t / 0.34) * (1 - np.exp(-t / 0.002))
    x = np.stack([boom, boom], 1) * 0.65

    bdrum = _sample("bdrum.wav")
    if bdrum is not None:
        m = min(n, len(bdrum))
        x[:m] += bdrum[:m] * 0.45

    crash = _sample("crash.wav")
    if crash is not None:
        m = min(n, len(crash))
        c = barrido_filtro(crash[:m], 220, 220, "hp") if m > 2048 else crash[:m]
        x[:m] += c * 0.65
    else:
        r = _rng(semilla)
        ruido = barrido_filtro(r.standard_normal((n, 2)).astype(np.float32), 3500, 3500, "hp")
        x += ruido * np.exp(-t / 0.45)[:, None] * 0.28

    fo = min(n, int(0.15 * SR))
    x[-fo:] *= np.linspace(1, 0, fo)[:, None]
    mx = float(np.abs(x).max()) + 1e-9
    return (x / mx * pico).astype(np.float32)


def redoble(n_total, T, tiempos, pico, semilla=3):
    """Redoble de caja con samples reales (corcheas -> semicorcheas -> fusas) y apertura progresiva."""
    out = np.zeros((n_total, 2), dtype=np.float32)
    r = _rng(semilla)
    dur = tiempos * T
    golpes = []
    t = 0.0
    while t < dur - 1e-6:
        frac = t / dur
        paso = T / 2 if frac < 0.5 else T / 4 if frac < 0.8 else T / 8
        golpes.append((t, 0.25 + 0.75 * frac, frac))
        t += paso

    sn_club = _sample("snare_club.wav")
    sn_ac = _sample("snare_acustica.wav")
    for k_idx, (t, a, frac) in enumerate(golpes):
        i = int(round(t * SR))
        if sn_club is not None or sn_ac is not None:
            m_ac = min(len(sn_ac) if sn_ac is not None else 0, n_total - i)
            m_cl = min(len(sn_club) if sn_club is not None else 0, n_total - i)
            m = max(m_ac, m_cl)
            if m <= 0:
                continue
            hit = np.zeros((m, 2), dtype=np.float32)
            if sn_club is not None and m_cl > 0:
                hit[:m_cl] += sn_club[:m_cl] * 0.65
            if sn_ac is not None and m_ac > 0:
                hit[:m_ac] += sn_ac[:m_ac] * (0.42 + 0.22 * frac)
            # sutil alternancia estéreo al acelerar para que el redoble abra
            if frac > 0.45:
                pan = (1.0, 0.84) if k_idx % 2 == 0 else (0.84, 1.0)
                hit[:, 0] *= pan[0]
                hit[:, 1] *= pan[1]
            out[i:i + m] += (hit * a).astype(np.float32)
        else:
            m = min(int(0.09 * SR), n_total - i)
            if m <= 0:
                continue
            tt = np.arange(m) / SR
            ruido = r.standard_normal((m, 2)).astype(np.float32)
            ruido = barrido_filtro(ruido, 1500, 1500, "hp") if m > 2048 else ruido
            hit = ruido * np.exp(-tt / 0.03)[:, None] + 0.6 * np.sin(2 * np.pi * 190 * tt)[:, None] * np.exp(-tt / 0.04)[:, None]
            out[i:i + m] += (hit * a).astype(np.float32)
    mx = np.abs(out).max()
    return out / mx * pico if mx > 0 else out


def eco(x_envio, retardo_s, realim=0.5, cola_s=3.0, ping_pong=True):
    """Eco estilo Pioneer DJM: limpia graves (<180 Hz), oscurece cada repetición y alterna L/R si ping_pong=True."""
    if len(x_envio) == 0:
        return np.zeros((0, 2), dtype=np.float32)
    sos_hp = butter(2, 180 / (SR / 2), btype="high", output="sos")
    base = sosfilt(sos_hp, x_envio, axis=0)
    if ping_pong and base.shape[1] == 2:
        mono = base.mean(1, keepdims=True)
        base = 0.65 * base + 0.35 * mono

    d = max(1, int(round(retardo_s * SR)))
    n = len(x_envio) + int(cola_s * SR)
    wet = np.zeros((n, x_envio.shape[1]), dtype=np.float32)
    k, g, cut = 1, realim, 5000.0
    while g > 0.03 and k * d < n:
        sos = butter(1, min(cut, 0.45 * SR) / (SR / 2), output="sos")
        rep = sosfilt(sos, base, axis=0) * g
        if ping_pong and rep.shape[1] == 2:
            pan = np.array([1.0, 0.28], dtype=np.float32) if k % 2 == 1 else np.array([0.28, 1.0], dtype=np.float32)
            rep = rep * pan[None, :]
        a = k * d
        m = min(len(rep), n - a)
        wet[a:a + m] += rep[:m].astype(np.float32)
        k += 1
        g *= realim
        cut *= 0.8
    return wet


def reverb(x, rt60, mezcla, semilla=5):
    """Reverb estéreo estilo plate: limpia graves (<160 Hz), amortigua agudos y deja 20 ms de pre-delay."""
    if len(x) == 0:
        return np.zeros((0, 2), dtype=np.float32)
    rt60 = max(0.05, float(rt60))
    n_ir = max(int(0.025 * SR), int(rt60 * SR))
    t = np.arange(n_ir) / SR
    r = _rng(semilla)
    ir = r.standard_normal((n_ir, 2)) * np.exp(-6.9 * t / rt60)[:, None]
    ir[: int(0.020 * SR)] = 0
    sos_lp = butter(1, 4800 / (SR / 2), output="sos")
    sos_hp = butter(1, 160 / (SR / 2), btype="high", output="sos")
    ir = sosfilt(sos_lp, sosfilt(sos_hp, ir, axis=0), axis=0)
    ir /= np.sqrt((ir ** 2).sum(0, keepdims=True)) + 1e-9
    n = len(x) + n_ir - 1
    wet = np.stack([fftconvolve(x[:, c], ir[:, c]) for c in range(2)], 1)[:n].astype(np.float32)
    out = np.zeros((n, 2), dtype=np.float32)
    out[: len(x)] += x
    out += wet * mezcla
    return out


def puerta_ritmica(x, T, division, rampa_ms=4):
    """Corta la señal al ritmo: suena la primera mitad de cada división y calla la segunda."""
    n = len(x)
    ciclo = max(int(T * division * 2 * SR), 64)
    mitad = ciclo // 2
    env = np.zeros(n, dtype=np.float32)
    for a in range(0, n, ciclo):
        env[a:a + mitad] = 1
    r = max(2, int(rampa_ms / 1000 * SR))
    env = np.convolve(env, np.ones(r) / r, mode="same")
    return x * env[:, None]


# ----------------------------------------------------------------------------- efectos nuevos
def platillo_invertido(n, pico, semilla=21):
    """Platillo real invertido (reverse crash): crece hasta el golpe final sin clics."""
    if n <= 0:
        return np.zeros((0, 2), dtype=np.float32)
    crash = _sample("crash.wav")
    if crash is not None:
        # quitar los primeros 25 ms de golpe de baqueta para que termine suave en el drop
        rec = crash[int(0.025 * SR):][::-1].copy()
        x = _ajustar_duracion(rec, n)
        x = barrido_filtro(x, 600, 600, "hp") if n > 4096 else x
        curve = (0.12 + 0.88 * (np.linspace(0, 1, n) ** 2.2))[:, None]
        x = x * curve
        fi = min(n // 4, int(0.005 * SR))
        if fi > 2:
            x[-fi:] *= np.linspace(1, 0, fi)[:, None]
        return (x / (np.abs(x).max() + 1e-9) * pico).astype(np.float32)
    r = _rng(semilla)
    t = np.arange(n) / SR
    x = r.standard_normal((n, 2)).astype(np.float32)
    x = barrido_filtro(x, 4000, 4000, "hp")
    env = np.exp((t - t[-1]) / 0.7) * (0.4 + 0.6 * t / max(t[-1], 1e-6))
    x = x * env[:, None]
    return (x / (np.abs(x).max() + 1e-9) * pico).astype(np.float32)


def sirena(n, pico, f0=300.0, f1=1500.0):
    """Tono que sube exponencialmente (con un poco de vibrato) y crece en volumen."""
    t = np.arange(n) / SR
    f = f0 * (f1 / f0) ** (t / max(t[-1], 1e-6)) * (1 + 0.012 * np.sin(2 * np.pi * 5.5 * t))
    fase = 2 * np.pi * np.cumsum(f) / SR
    y = (np.sin(fase) + 0.35 * np.sin(2 * fase)) * (np.linspace(0, 1, n) ** 1.6)
    y = np.stack([y, y], 1).astype(np.float32)
    return (y / (np.abs(y).max() + 1e-9) * pico).astype(np.float32)


def sub_grave(pico, seg=1.3):
    n = int(seg * SR)
    t = np.arange(n) / SR
    f = 40 + 30 * np.exp(-t / 0.15)
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.55) * (1 - np.exp(-t / 0.004))
    return (np.stack([y, y], 1) * pico).astype(np.float32)


def freno(x):
    """Freno de vinilo: la reproducción se va frenando hasta pararse (el tono cae)."""
    n = len(x)
    if n < 64:
        return x
    t = np.linspace(0, 1, n)
    vel = np.clip(1 - t ** 1.5, 0.0, 1.0)
    pos = np.cumsum(vel)
    pos = pos / pos[-1] * (n * 0.55)
    idx = np.arange(n)
    y = np.stack([np.interp(pos, idx, x[:, c]) for c in range(x.shape[1])], 1)
    return (y * ((1 - t) ** 0.6)[:, None]).astype(np.float32)


def tartamudeo(x, T, division):
    """Repite una y otra vez el primer trocito de `x` (efecto «beat repeat»)."""
    m = max(int(T * division * SR), 256)
    if m >= len(x):
        return x
    trozo = x[:m].copy()
    r = int(0.004 * SR)
    trozo[:r] *= np.linspace(0, 1, r)[:, None]
    trozo[-r:] *= np.linspace(1, 0, r)[:, None]
    reps = int(np.ceil(len(x) / m))
    return np.tile(trozo, (reps, 1))[: len(x)].astype(np.float32)


def bombeo(x, T, profundidad):
    """Sidechain de mentira: el volumen cae con cada bombo (cada tiempo) y se recupera."""
    n = len(x)
    fase = (np.arange(n) / SR) % T
    g = 1 - profundidad * np.exp(-fase / 0.11) * (1 - np.exp(-fase / 0.004))
    return (x * g[:, None]).astype(np.float32)


def bombo_extra(n, T, pico):
    out = np.zeros((n, 2), dtype=np.float32)
    kick_real = _sample("kick_club.wav")
    if kick_real is not None:
        m = min(len(kick_real), int(0.25 * SR))
        k = (kick_real[:m] * pico).astype(np.float32)
        fo = min(m, int(0.02 * SR))
        if fo > 2:
            k[-fo:] *= np.linspace(1, 0, fo)[:, None]
    else:
        m = int(0.2 * SR)
        t = np.arange(m) / SR
        f = 48 + 90 * np.exp(-t / 0.035)
        k = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.09) * (1 - np.exp(-t / 0.002))
        k = (np.stack([k, k], 1) * pico).astype(np.float32)
    i = 0.0
    while int(i * SR) < n:
        a = int(i * SR)
        e = min(n, a + m)
        out[a:e] += k[: e - a]
        i += T
    return out


def crescendo(x, desde_db):
    g = 10 ** (np.linspace(desde_db, 0, len(x)) / 20)
    return (x * g[:, None]).astype(np.float32)
