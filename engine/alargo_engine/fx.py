"""Efectos de DJ para entrada, transición y salida del extended (samples CC0/usuario + DSP numpy/scipy)."""
import copy
from functools import lru_cache
import glob
import math
import os

import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, sosfilt

from .common import SR, models_dir

_SAMPLES_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "samples")

_NOTAS_HZ = {
    "C": 65.41, "B#": 65.41, "C#": 69.30, "Db": 69.30, "D": 73.42, "D#": 77.78, "Eb": 77.78,
    "E": 82.41, "Fb": 82.41, "F": 43.65, "E#": 43.65, "F#": 46.25, "Gb": 46.25, "G": 49.00,
    "G#": 51.91, "Ab": 51.91, "A": 55.00, "A#": 58.27, "Bb": 58.27, "B": 61.74, "Cb": 61.74,
}


def tonica_hz(key_str, octava_grave=True):
    """Devuelve la frecuencia fundamental (Hz) de la tonalidad detectada (grave 44..82 Hz o aguda 220..440 Hz)."""
    base = 55.0
    if key_str:
        k = str(key_str).strip()
        if k.endswith("m"):
            k = k[:-1]
        if k in _NOTAS_HZ:
            base = _NOTAS_HZ[k]
    if octava_grave:
        return base
    f = base * 4.0
    while f < 220.0:
        f *= 2.0
    while f > 440.0:
        f *= 0.5
    return f


def _dir_samples_usuario():
    home = os.environ.get("ALARGO_HOME")
    if home:
        return os.path.join(home, "samples")
    return os.path.join(os.path.dirname(os.path.abspath(models_dir())), "samples")


@lru_cache(maxsize=24)
def _cargar_wav_ruta(ruta):
    if not ruta or not os.path.exists(ruta):
        return None
    try:
        y, sr = sf.read(ruta, always_2d=True, dtype="float32")
    except Exception:  # noqa: BLE001
        return None
    if len(y) == 0:
        return None
    if y.shape[1] == 1:
        y = np.repeat(y, 2, axis=1)
    y = np.ascontiguousarray(y[:, :2])
    if sr != SR and len(y) > 4:
        n_dst = max(4, int(round(len(y) * SR / sr)))
        idx_src = np.arange(len(y), dtype=np.float64)
        idx_dst = np.linspace(0, len(y) - 1, n_dst)
        y = np.stack([np.interp(idx_dst, idx_src, y[:, c]) for c in range(2)], 1).astype(np.float32)
    return y


@lru_cache(maxsize=24)
def _sample(nombre):
    """Carga un WAV incluido en `samples/` (44.1 kHz estéreo float32) o devuelve None si no existe."""
    return _cargar_wav_ruta(os.path.join(_SAMPLES_DIR, nombre))


def _elegir_sample(categoria, nombre_defecto=None, semilla=0):
    """Busca primero samples del usuario en `userData/Alargo/samples/<categoria>/` y cae al banco interno."""
    u_dir = os.path.join(_dir_samples_usuario(), categoria)
    if os.path.isdir(u_dir):
        candidatos = sorted(
            f for ext in ("*.wav", "*.flac", "*.ogg") for f in glob.glob(os.path.join(u_dir, ext))
        )
        if candidatos:
            elegido = candidatos[abs(int(semilla)) % len(candidatos)]
            s = _cargar_wav_ruta(elegido)
            if s is not None:
                return s
    return _sample(nombre_defecto) if nombre_defecto else None


def _ajustar_duracion(x, n, preservar_tono=False):
    """Ajusta un fragmento estéreo a `n` muestras. Con `preservar_tono=True` usa time-stretch sin desafinar."""
    if n <= 0 or len(x) == 0:
        return np.zeros((max(0, n), 2), dtype=np.float32)
    if len(x) == n:
        return x.copy()
    rate = len(x) / float(n)
    if preservar_tono and 0.35 <= rate <= 2.8 and min(len(x), n) >= 4096:
        try:
            import librosa

            ch = [librosa.effects.time_stretch(np.ascontiguousarray(x[:, c], dtype=np.float32), rate=rate) for c in range(2)]
            m = min(len(ch[0]), len(ch[1]))
            y = np.stack([ch[0][:m], ch[1][:m]], 1).astype(np.float32)
            if len(y) >= n:
                return y[:n]
            if len(y) > 0:
                return _ajustar_duracion(y, n, preservar_tono=False)
        except Exception:  # noqa: BLE001
            pass
    idx_src = np.arange(len(x), dtype=np.float64)
    idx_dst = np.linspace(0, len(x) - 1, n)
    return np.stack([np.interp(idx_dst, idx_src, x[:, c]) for c in range(2)], 1).astype(np.float32)


# ----------------------------------------------------------------------------- ajustes por defecto
FX_APAGADO = {
    "preset": "ninguno",
    "intro": {
        "filtro": {"on": False, "tipo": "lp", "desde_hz": 700, "compases": 4},     # filtro resonante que se abre hasta la canción
        "riser": {"on": False, "compases": 2, "nivel_db": -14},                    # barrido de ruido + shimmer
        "platillo_inv": {"on": False, "tiempos": 8, "nivel_db": -14},              # platillo invertido preservando tono
        "sirena": {"on": False, "compases": 2, "nivel_db": -22},                   # subida armónica afinada al tema
        "redoble": {"on": False, "tiempos": 4, "nivel_db": -12},                   # redoble de caja que acelera
        "voz_reversa": {"on": False, "nivel_db": -6},                              # voz invertida con reverb aspirada hacia la entrada
        "impacto": {"on": False, "nivel_db": -12},                                 # golpe grave + platillo al entrar
        "downlifter": {"on": False, "compases": 2, "nivel_db": -12},               # caída aérea + sub suave tras el golpe
        "caida_graves": {"on": False, "nivel_db": -8},                             # sub grave largo afinado tras el golpe
        "corte": {"on": False, "tiempos": 1},                                      # silencio justo antes de la voz
        "freno": {"on": False, "tiempos": 1},                                      # freno de vinilo en el último tiempo
        "spinback": {"on": False, "tiempos": 1},                                   # retroceso rápido estilo plato DJ
        "tartamudeo": {"on": False, "tiempos": 1, "division": 0.25},               # beat repeat ascendente al final de la intro
        "bateria": {"on": False, "nivel_db": 0},                                   # refuerza la batería de la intro
        "bombo": {"on": False, "nivel_db": -12},                                   # bombo extra en cada tiempo
        "bombeo": {"on": False, "profundidad": 0.5},                               # sidechain con cada bombo
        "crescendo": {"on": False, "desde_db": -15},                               # subida progresiva de volumen
    },
    "transicion": {              # justo ANTES de la acapela: terminan exactamente donde ella entra
        "filtro": {"on": False, "hasta_hz": 700, "compases": 2},                   # la canción se va apagando con resonancia
        "washout": {"on": False, "compases": 2, "nivel_db": -5},                   # paso high-pass + reverb densa + eco flotante
        "riser": {"on": False, "compases": 2, "nivel_db": -14},                    # subida de ruido
        "platillo_inv": {"on": False, "tiempos": 4, "nivel_db": -14},              # platillo invertido
        "sirena": {"on": False, "compases": 2, "nivel_db": -22},                   # subida tonal
        "redoble": {"on": False, "tiempos": 4, "nivel_db": -12},                   # redoble de caja
        "voz_reversa": {"on": False, "nivel_db": -6},                              # aspiración de la voz de acapela con reverb
        "silencio": {"on": False, "tiempos": 1},                                   # silencio justo antes de entrar
        "freno": {"on": False, "tiempos": 1},                                      # freno de vinilo
        "spinback": {"on": False, "tiempos": 1},                                   # giro atrás rápido antes de la voz
        "tartamudeo": {"on": False, "tiempos": 1, "division": 0.25},               # beat repeat ascendente
        "eco": {"on": False, "division": 0.75, "mezcla_db": -8, "ping_pong": True},
        "impacto": {"on": False, "nivel_db": -10},                                 # golpe al entrar la acapela
        "downlifter": {"on": False, "compases": 1, "nivel_db": -13},               # caída aérea suave al entrar la acapela
        "caida_graves": {"on": False, "nivel_db": -8},                             # sub grave afinado al entrar la acapela
    },
    "salida": {
        "eco": {"on": False, "division": 0.75, "mezcla_db": -8, "ping_pong": True},
        "reverb": {"on": False, "seg": 2.5, "mezcla": 0.25},
        "filtro": {"on": False, "hasta_hz": 500, "compases": 2},
        "bateria": {"on": False, "nivel_db": -6},
        "corte_ritmico": {"on": False, "compases": 1, "division": 0.5},
        "freno": {"on": False, "tiempos": 1},
        "spinback": {"on": False, "tiempos": 1},
        "impacto_final": {"on": False, "nivel_db": -12},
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
    {"voz_reversa": {"nivel_db": -6}, "impacto": {"nivel_db": -13}, "downlifter": {"compases": 1, "nivel_db": -15}},
    {"eco": {"division": 0.75, "mezcla_db": -10}, "reverb": {"seg": 2.4, "mezcla": 0.22}},
    {"filtro": {"hasta_hz": 900, "compases": 2}, "voz_reversa": {"nivel_db": -6}, "eco": {"division": 0.75, "mezcla_db": -10}},
)
PRESETS["club"] = _preset(
    "club",
    {"bateria": {"nivel_db": 0.5}, "riser": {"compases": 2, "nivel_db": -13},
     "platillo_inv": {"tiempos": 8, "nivel_db": -13}, "redoble": {"tiempos": 4, "nivel_db": -12},
     "voz_reversa": {"nivel_db": -7}, "impacto": {"nivel_db": -9},
     "downlifter": {"compases": 2, "nivel_db": -12}, "bombeo": {"profundidad": 0.25}},
    {"eco": {"division": 0.75, "mezcla_db": -7}, "reverb": {"seg": 2.8, "mezcla": 0.28},
     "filtro": {"hasta_hz": 550, "compases": 2}, "bateria": {"nivel_db": -6}},
    {"washout": {"compases": 2, "nivel_db": -6}, "platillo_inv": {"tiempos": 4, "nivel_db": -13},
     "eco": {"division": 0.75, "mezcla_db": -8}, "downlifter": {"compases": 1, "nivel_db": -13}},
)
PRESETS["urbano"] = _preset(
    "urbano",
    {"bateria": {"nivel_db": 1.0}, "voz_reversa": {"nivel_db": -5}, "redoble": {"tiempos": 4, "nivel_db": -12},
     "corte": {"tiempos": 1}, "impacto": {"nivel_db": -10}, "caida_graves": {"nivel_db": -8}},
    {"eco": {"division": 0.5, "mezcla_db": -6}, "reverb": {"seg": 2.6, "mezcla": 0.26}},
    {"voz_reversa": {"nivel_db": -5}, "silencio": {"tiempos": 1}, "eco": {"division": 0.75, "mezcla_db": -7},
     "caida_graves": {"nivel_db": -9}},
)
PRESETS["organico"] = _preset(
    "organico",
    {"platillo_inv": {"tiempos": 4, "nivel_db": -14}, "voz_reversa": {"nivel_db": -7},
     "downlifter": {"compases": 1, "nivel_db": -15}},
    {"eco": {"division": 1.0, "mezcla_db": -11}, "reverb": {"seg": 2.4, "mezcla": 0.22}},
    {"filtro": {"hasta_hz": 1100, "compases": 2}, "voz_reversa": {"nivel_db": -7}, "eco": {"division": 0.75, "mezcla_db": -10}},
)
PRESETS["intenso"] = _preset(
    "intenso",
    {"bateria": {"nivel_db": 1.5}, "riser": {"compases": 2, "nivel_db": -11},
     "platillo_inv": {"tiempos": 8, "nivel_db": -13}, "redoble": {"tiempos": 4, "nivel_db": -11},
     "voz_reversa": {"nivel_db": -6}, "impacto": {"nivel_db": -8},
     "downlifter": {"compases": 2, "nivel_db": -11}, "caida_graves": {"nivel_db": -8}},
    {"eco": {"division": 0.75, "mezcla_db": -6}, "reverb": {"seg": 3.0, "mezcla": 0.3}, "filtro": {"hasta_hz": 600, "compases": 2},
     "bateria": {"nivel_db": -6}},
    {"filtro": {"hasta_hz": 600, "compases": 2}, "riser": {"compases": 2, "nivel_db": -12}, "platillo_inv": {"tiempos": 4, "nivel_db": -13},
     "redoble": {"tiempos": 4, "nivel_db": -12}, "impacto": {"nivel_db": -9}},
)
PRESETS["epico"] = _preset(
    "epico",
    {"bateria": {"nivel_db": 2.0}, "bombo": {"nivel_db": -13}, "bombeo": {"profundidad": 0.32},
     "riser": {"compases": 2, "nivel_db": -11}, "platillo_inv": {"tiempos": 8, "nivel_db": -12},
     "sirena": {"compases": 2, "nivel_db": -21}, "redoble": {"tiempos": 4, "nivel_db": -10},
     "voz_reversa": {"nivel_db": -5}, "tartamudeo": {"tiempos": 2, "division": 0.25},
     "impacto": {"nivel_db": -7}, "downlifter": {"compases": 2, "nivel_db": -10}, "caida_graves": {"nivel_db": -7}},
    {"eco": {"division": 0.75, "mezcla_db": -6}, "reverb": {"seg": 3.0, "mezcla": 0.3}, "filtro": {"hasta_hz": 600, "compases": 2},
     "bateria": {"nivel_db": -6}, "impacto_final": {"nivel_db": -10}},
    {"washout": {"compases": 2, "nivel_db": -5}, "riser": {"compases": 2, "nivel_db": -11}, "platillo_inv": {"tiempos": 8, "nivel_db": -12},
     "sirena": {"compases": 2, "nivel_db": -22}, "redoble": {"tiempos": 4, "nivel_db": -11}, "silencio": {"tiempos": 1},
     "impacto": {"nivel_db": -7}, "downlifter": {"compases": 1, "nivel_db": -12}, "caida_graves": {"nivel_db": -7},
     "eco": {"division": 0.75, "mezcla_db": -7}},
)

FX_BASE = copy.deepcopy(FX_APAGADO)


def sugerir_para_genero(genero_info):
    """Elige y ajusta automáticamente la cadena de efectos según el género y la energía de la canción."""
    g = genero_info or {}
    preset = g.get("preset_fx") or "suave"
    if preset not in PRESETS:
        preset = "suave"
    fx_out = copy.deepcopy(PRESETS[preset])
    energia = float(g.get("energia") if g.get("energia") is not None else 0.55)
    # Si el tema es muy tranquilo, suavizar risers/golpes para no invadir la mezcla
    if energia < 0.35:
        for zona in ("intro", "transicion"):
            if fx_out[zona].get("impacto", {}).get("on"):
                fx_out[zona]["impacto"]["nivel_db"] = max(-20, fx_out[zona]["impacto"]["nivel_db"] - 3)
            if fx_out[zona].get("riser", {}).get("on"):
                fx_out[zona]["riser"]["nivel_db"] = max(-22, fx_out[zona]["riser"]["nivel_db"] - 3)
    return fx_out


# ----------------------------------------------------------------------------- utilidades
def _db(x):
    return float(10 ** (x / 20))


def _biquad_sos(fc, tipo, q=0.7071):
    """Coeficientes RBJ biquad en formato SOS (1x6) para LP/HP con resonancia DJ real."""
    fc = float(np.clip(fc, 25.0, 0.45 * SR))
    q = float(np.clip(q, 0.5, 6.0))
    w0 = 2.0 * math.pi * fc / SR
    c = math.cos(w0)
    s = math.sin(w0)
    alpha = s / (2.0 * q)
    a0 = 1.0 + alpha
    if tipo == "lp":
        b0 = (1.0 - c) * 0.5
        b1 = 1.0 - c
        b2 = b0
    else:
        b0 = (1.0 + c) * 0.5
        b1 = -(1.0 + c)
        b2 = b0
    a1 = -2.0 * c
    a2 = 1.0 - alpha
    return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]], dtype=np.float64)


def barrido_filtro(x, f0, f1, tipo="lp", bloque=512, mantener=0, q=1.55):
    """Filtro resonante estilo mesa DJ: barre exponencialmente de `f0` a `f1` manteniendo estado continuo."""
    n = len(x)
    if n < 64:
        return x
    if abs(f0 - f1) < 1.0:
        sos = butter(2, float(np.clip(f0, 30.0, 0.45 * SR)) / (SR / 2), btype="low" if tipo == "lp" else "high", output="sos")
        return sosfilt(sos, x, axis=0).astype(np.float32)
    out = np.empty_like(x)
    zi = np.zeros((1, 2, x.shape[1]), dtype=np.float64)
    q = max(0.7071, float(q))
    for a in range(0, n, bloque):
        e = min(n, a + bloque)
        prog = max(0.0, min(1.0, ((a + e) / 2 - mantener) / max(1, n - mantener)))
        fc = f0 * (f1 / max(f0, 1.0)) ** prog
        # La resonancia crece con elegancia en la parte activa del barrido y vuelve limpia al extremo
        q_cur = 0.78 + (q - 0.78) * math.sin(prog * math.pi)
        sos = _biquad_sos(fc, "lp" if tipo == "lp" else "hp", q_cur)
        out[a:e], zi = sosfilt(sos, x[a:e], axis=0, zi=zi)
    return np.clip(out, -1.5, 1.5).astype(np.float32)


def _rng(semilla):
    return np.random.default_rng(semilla)


def duck_por_voz(efecto, voz_seg, reduccion_db=-7.5):
    """Atenúa suavemente la cola de un efecto cuando entra la voz para que nunca tape al cantante."""
    if len(efecto) == 0 or len(voz_seg) == 0:
        return efecto
    m = min(len(efecto), len(voz_seg))
    v_mono = np.abs(voz_seg[:m].mean(1) if voz_seg.ndim == 2 else voz_seg[:m]).astype(np.float32)
    pico_v = float(np.percentile(v_mono, 98)) if m > 100 else float(v_mono.max())
    if pico_v < 1e-4:
        return efecto
    # Envolvente suave de ~45 ms
    w = max(32, int(0.045 * SR))
    ker = np.ones(w, dtype=np.float32) / w
    env = np.convolve(np.clip(v_mono / (pico_v + 1e-6), 0.0, 1.0), ker, mode="same")
    act = np.clip((env - 0.12) / 0.55, 0.0, 1.0)
    min_g = _db(reduccion_db)
    gan = 1.0 - (1.0 - min_g) * act
    out = efecto.copy()
    out[:m] *= gan[:, None]
    return out


# ----------------------------------------------------------------------------- efectos clásicos mejorados
def ruido_riser(n, rms, semilla=7):
    """Barrido de ruido estéreo resonante + shimmer real de platillo preservando el tono."""
    if n <= 0:
        return np.zeros((0, 2), dtype=np.float32)
    r = _rng(semilla)
    x = r.standard_normal((n, 2)).astype(np.float32)
    x = barrido_filtro(x, 380, 11000, "hp", q=1.85)
    # Movimiento estéreo sutil que se abre al final
    t_norm = np.linspace(0.0, 1.0, n, dtype=np.float32)
    pan = 0.22 * (1.0 - t_norm) * np.sin(2.0 * np.pi * 1.5 * t_norm)
    x[:, 0] *= 1.0 - pan
    x[:, 1] *= 1.0 + pan
    x *= (t_norm ** 2.1)[:, None]
    swell = _elegir_sample("swells", "cymb_swell.wav", semilla=semilla)
    if swell is not None:
        tex = _ajustar_duracion(swell, n, preservar_tono=True)
        tex = barrido_filtro(tex, 1600, 9500, "hp", q=1.35) if n > 4096 else tex
        tex_env = (np.linspace(0.06, 1.0, n) ** 1.9)[:, None]
        tex = tex * tex_env
        t_rms = float(np.sqrt((tex ** 2).mean())) + 1e-9
        x_rms = float(np.sqrt((x ** 2).mean())) + 1e-9
        x = 0.55 * (x / x_rms) + 0.50 * (tex / t_rms)
    p = float(np.sqrt((x ** 2).mean())) + 1e-9
    return (x * (rms / p)).astype(np.float32)


def impacto(pico, semilla=11, tonica=None):
    """Golpe club con bombo real + sub grave afinado a la tónica + crash real con cola de aire."""
    n = int(2.3 * SR)
    t = np.arange(n) / SR
    f0 = float(tonica) if tonica else 44.0
    f = f0 + 68.0 * np.exp(-t / 0.095)
    fase = 2 * np.pi * np.cumsum(f) / SR
    boom = np.sin(fase) * np.exp(-t / 0.36) * (1 - np.exp(-t / 0.002))
    x = np.stack([boom, boom], 1) * 0.65

    bdrum = _elegir_sample("impacts", "bdrum.wav", semilla=semilla)
    if bdrum is not None:
        m = min(n, len(bdrum))
        x[:m] += bdrum[:m] * 0.45

    crash = _elegir_sample("crashes", "crash.wav", semilla=semilla)
    if crash is not None:
        m = min(n, len(crash))
        c = barrido_filtro(crash[:m], 240, 240, "hp") if m > 2048 else crash[:m]
        x[:m] += c * 0.65
    else:
        r = _rng(semilla)
        ruido = barrido_filtro(r.standard_normal((n, 2)).astype(np.float32), 3500, 3500, "hp")
        x += ruido * np.exp(-t / 0.45)[:, None] * 0.28

    fo = min(n, int(0.18 * SR))
    x[-fo:] *= np.linspace(1, 0, fo)[:, None]
    mx = float(np.abs(x).max()) + 1e-9
    return (x / mx * pico).astype(np.float32)


def _golpes_drums_propios(drums, T):
    """Extrae hasta 2 transientes limpias (bombo/caja) de la propia batería del tema para fills orgánicos."""
    if drums is None or len(drums) < int(0.4 * SR):
        return None
    m_all = np.abs(drums.mean(1))
    hop = int(0.05 * SR)
    m_hit = min(len(drums), int(0.14 * SR))
    golpes = []
    pos = 0
    step = max(hop, int(0.25 * T * SR))
    while pos + m_hit < len(drums) and len(golpes) < 3:
        pk = float(m_all[pos:pos + step].max())
        if pk > 0.05:
            idx = pos + int(np.argmax(m_all[pos:pos + step]))
            a = max(0, idx - int(0.004 * SR))
            e = min(len(drums), a + m_hit)
            g = drums[a:e].copy()
            fo = min(len(g), int(0.025 * SR))
            if fo > 2:
                g[-fo:] *= np.linspace(1, 0, fo)[:, None]
            g /= float(np.abs(g).max()) + 1e-9
            golpes.append(g.astype(np.float32))
            pos = e + hop
        else:
            pos += step
    return golpes or None


def redoble(n_total, T, tiempos, pico, semilla=3, drums_propio=None):
    """Redoble dinámico que acelera (corcheas -> semicorcheas -> fusas) usando samples y/o la batería del tema."""
    out = np.zeros((n_total, 2), dtype=np.float32)
    r = _rng(semilla)
    dur = tiempos * T
    golpes = []
    t = 0.0
    while t < dur - 1e-6:
        frac = t / max(dur, 1e-6)
        paso = T / 2 if frac < 0.5 else T / 4 if frac < 0.8 else T / 8
        golpes.append((t, 0.28 + 0.72 * (frac ** 1.15), frac))
        t += paso

    sn_club = _elegir_sample("fills", "snare_club.wav", semilla=semilla)
    sn_ac = _sample("snare_acustica.wav")
    prop = _golpes_drums_propios(drums_propio, T) if drums_propio is not None else None
    for k_idx, (t, a, frac) in enumerate(golpes):
        i = int(round(t * SR))
        if prop is not None and sn_club is not None:
            g_prop = prop[k_idx % len(prop)]
            m = min(max(len(sn_club), len(g_prop)), n_total - i)
            if m <= 0:
                continue
            hit = np.zeros((m, 2), dtype=np.float32)
            mc = min(m, len(sn_club))
            mp = min(m, len(g_prop))
            hit[:mc] += sn_club[:mc] * 0.55
            hit[:mp] += g_prop[:mp] * 0.55
        elif sn_club is not None or sn_ac is not None:
            m_ac = min(len(sn_ac) if sn_ac is not None else 0, n_total - i)
            m_cl = min(len(sn_club) if sn_club is not None else 0, n_total - i)
            m = max(m_ac, m_cl)
            if m <= 0:
                continue
            hit = np.zeros((m, 2), dtype=np.float32)
            if sn_club is not None and m_cl > 0:
                hit[:m_cl] += sn_club[:m_cl] * 0.65
            if sn_ac is not None and m_ac > 0:
                hit[:m_ac] += sn_ac[:m_ac] * (0.42 + 0.25 * frac)
        else:
            m = min(int(0.09 * SR), n_total - i)
            if m <= 0:
                continue
            tt = np.arange(m) / SR
            ruido = r.standard_normal((m, 2)).astype(np.float32)
            ruido = barrido_filtro(ruido, 1500, 1500, "hp") if m > 2048 else ruido
            hit = ruido * np.exp(-tt / 0.03)[:, None] + 0.6 * np.sin(2 * np.pi * 190 * tt)[:, None] * np.exp(-tt / 0.04)[:, None]
        if frac > 0.4:
            pan = (1.0, 0.80) if k_idx % 2 == 0 else (0.80, 1.0)
            hit[:, 0] *= pan[0]
            hit[:, 1] *= pan[1]
        out[i:i + len(hit)] += (hit * a).astype(np.float32)
    # Apertura progresiva con high-pass en el último 35% para que suene a build-up de DJ
    i_sub = int(0.65 * n_total)
    if n_total - i_sub > 2048:
        out[i_sub:] = barrido_filtro(out[i_sub:], 180.0, 620.0, "hp", q=1.2)
    mx = np.abs(out).max()
    return out / mx * pico if mx > 0 else out


def eco(x_envio, retardo_s, realim=0.5, cola_s=3.0, ping_pong=True):
    """Eco estilo Pioneer DJM: limpia graves (<180 Hz), oscurece cada repetición y alterna L/R."""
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
    k, g, cut = 1, realim, 5200.0
    while g > 0.03 and k * d < n:
        sos = butter(1, min(cut, 0.45 * SR) / (SR / 2), output="sos")
        rep = sosfilt(sos, base, axis=0) * g
        if ping_pong and rep.shape[1] == 2:
            pan = np.array([1.0, 0.25], dtype=np.float32) if k % 2 == 1 else np.array([0.25, 1.0], dtype=np.float32)
            rep = rep * pan[None, :]
        a = k * d
        m = min(len(rep), n - a)
        wet[a:a + m] += rep[:m].astype(np.float32)
        k += 1
        g *= realim
        cut *= 0.80
    return wet


def reverb(x, rt60, mezcla, semilla=5):
    """Reverb estéreo híbrida de estudio: reflexiones tempranas asimétricas + cola difusa modulada."""
    if len(x) == 0:
        return np.zeros((0, 2), dtype=np.float32)
    rt60 = max(0.05, float(rt60))
    n_ir = max(int(0.045 * SR), int(rt60 * SR))
    t = np.arange(n_ir, dtype=np.float64) / SR
    r = _rng(semilla)

    # Cola difusa estéreo decorrelacionada con caída ligeramente más cálida en agudos
    ir = r.standard_normal((n_ir, 2)) * np.exp(-6.9 * t / rt60)[:, None]
    ir[: int(0.018 * SR)] = 0.0
    # Reflexiones tempranas (8..44 ms, tiempos primos L/R para anchura natural de sala)
    for dt_ms, gan in ((9.3, 0.55), (14.7, 0.48), (21.1, 0.42), (28.9, 0.35), (37.3, 0.28), (43.7, 0.22)):
        idx_l = min(n_ir - 1, int(dt_ms * 0.001 * SR))
        idx_r = min(n_ir - 1, int((dt_ms + 2.7) * 0.001 * SR))
        ir[idx_l, 0] += gan * (1.0 if int(dt_ms) % 2 == 0 else -1.0)
        ir[idx_r, 1] += gan * (-1.0 if int(dt_ms) % 2 == 0 else 1.0)

    sos_lp = butter(2, 4600 / (SR / 2), output="sos")
    sos_hp = butter(2, 160 / (SR / 2), btype="high", output="sos")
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


# ----------------------------------------------------------------------------- efectos nuevos / orgánicos
def platillo_invertido(n, pico, semilla=21):
    """Platillo real invertido preservando su timbre natural hasta el golpe final sin clics."""
    if n <= 0:
        return np.zeros((0, 2), dtype=np.float32)
    crash = _elegir_sample("crashes", "crash.wav", semilla=semilla)
    if crash is not None:
        rec = crash[int(0.025 * SR):][::-1].copy()
        x = _ajustar_duracion(rec, n, preservar_tono=True)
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


def sirena(n, pico, f0=300.0, f1=1500.0, tonica=None):
    """Sweep tonal cálido afinado a la tónica del tema con ancho estéreo y vibrato sutil."""
    if n <= 0:
        return np.zeros((0, 2), dtype=np.float32)
    t = np.arange(n, dtype=np.float64) / SR
    if tonica:
        f0 = float(tonica)
        f1 = f0 * 4.0
    f = f0 * (f1 / max(f0, 1.0)) ** (t / max(t[-1], 1e-6)) * (1.0 + 0.01 * np.sin(2 * np.pi * 5.2 * t))
    fase_l = 2 * np.pi * np.cumsum(f * 0.996) / SR
    fase_r = 2 * np.pi * np.cumsum(f * 1.004) / SR
    # Forma rica con armónicos pares e impares suavizados (evita pitido plano de seno puro)
    osc_l = np.tanh(1.5 * (np.sin(fase_l) + 0.45 * np.sin(2 * fase_l) + 0.2 * np.sin(3 * fase_l)))
    osc_r = np.tanh(1.5 * (np.sin(fase_r) + 0.45 * np.sin(2 * fase_r) + 0.2 * np.sin(3 * fase_r)))
    env = np.linspace(0.0, 1.0, n, dtype=np.float32) ** 1.8
    y = np.stack([osc_l, osc_r], 1).astype(np.float32) * env[:, None]
    y = barrido_filtro(y, 700.0, 5500.0, "lp", q=1.2)
    return (y / (np.abs(y).max() + 1e-9) * pico).astype(np.float32)


def sub_grave(pico, seg=1.3, tonica=None):
    """Caída de sub-graves afinada en la tonalidad del tema."""
    n = int(seg * SR)
    t = np.arange(n) / SR
    f_end = float(tonica) if tonica else 45.0
    f = f_end + 32.0 * np.exp(-t / 0.14)
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.55) * (1 - np.exp(-t / 0.004))
    return (np.stack([y, y], 1) * pico).astype(np.float32)


def downlifter(n, pico, tonica=None, semilla=31):
    """Cola descendente de aire filtrado + caída grave suave para asentar la entrada o la acapela."""
    if n <= 0:
        return np.zeros((0, 2), dtype=np.float32)
    dl = _elegir_sample("downlifters", semilla=semilla)
    if dl is not None:
        x = _ajustar_duracion(dl, n, preservar_tono=True)
        fo = min(n, int(0.12 * SR))
        if fo > 2:
            x[-fo:] *= np.linspace(1, 0, fo)[:, None]
        return (x / (np.abs(x).max() + 1e-9) * pico).astype(np.float32)
    r = _rng(semilla)
    t = np.linspace(0.0, 1.0, n, dtype=np.float32)
    x = r.standard_normal((n, 2)).astype(np.float32)
    x = barrido_filtro(x, 6200.0, 220.0, "lp", q=1.45)
    x = barrido_filtro(x, 120.0, 120.0, "hp") if n > 2048 else x
    env = (np.exp(-3.4 * t) * (1.0 - np.exp(-t * 90.0)))[:, None]
    x = x * env
    # Sub sutil que cae al empezar el downlifter
    sub = np.zeros((n, 2), dtype=np.float32)
    sb = sub_grave(0.65, min(1.4, n / SR), tonica=tonica)
    ms = min(n, len(sb))
    sub[:ms] = sb[:ms]
    mix = x / (float(np.abs(x).max()) + 1e-9) * 0.75 + sub * 0.45
    return (mix / (float(np.abs(mix).max()) + 1e-9) * pico).astype(np.float32)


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


def spinback(x):
    """Giro rápido hacia atrás tipo plato Technics / CDJ antes de un corte o caída."""
    n = len(x)
    if n < 64:
        return x
    t = np.linspace(0, 1, n)
    vel = 0.3 + 2.6 * (t ** 1.45)
    pos_bw = np.cumsum(vel)
    pos_bw = pos_bw / pos_bw[-1] * (n - 1)
    pos = (n - 1) - pos_bw
    idx = np.arange(n)
    y = np.stack([np.interp(pos, idx, x[:, c]) for c in range(x.shape[1])], 1)
    env = np.clip(1.0 - (t ** 1.8), 0.0, 1.0) * (1.0 - np.exp(-t * 80.0))
    return (y * env[:, None]).astype(np.float32)


def tartamudeo(x, T, division):
    """Beat repeat ascendente: repite el trocito abriendo brillo y volumen para empujar hacia la caída."""
    m = max(int(T * division * SR), 256)
    if m >= len(x):
        return x
    trozo = x[:m].copy()
    r = min(m // 4, int(0.004 * SR))
    if r > 1:
        trozo[:r] *= np.linspace(0, 1, r)[:, None]
        trozo[-r:] *= np.linspace(1, 0, r)[:, None]
    reps = int(np.ceil(len(x) / m))
    bloques = []
    for i in range(reps):
        frac = i / max(1, reps - 1)
        g = _db(-4.5 + 5.0 * frac)
        b = trozo * g
        if reps >= 3 and i >= reps // 2:
            pan = (1.0, 0.78) if i % 2 == 0 else (0.78, 1.0)
            b = b.copy()
            b[:, 0] *= pan[0]
            b[:, 1] *= pan[1]
        bloques.append(b)
    out = np.concatenate(bloques, axis=0)[: len(x)].astype(np.float32)
    if len(out) > 2048:
        out = barrido_filtro(out, 140.0, 520.0, "hp", q=1.15)
    return out


def voz_reversa(voz_ref, pico=0.45, rt60=2.1, dur_s=1.35):
    """Crea una entrada vocal invertida con reverb («aspiración») a partir de la primera frase real de `voz_ref`."""
    n_out = max(64, int(round(dur_s * SR)))
    if voz_ref is None or len(voz_ref) < int(0.15 * SR):
        return np.zeros((n_out, 2), dtype=np.float32)
    v = voz_ref[: min(len(voz_ref), int(2.6 * SR))]
    m = np.abs(v.mean(1) if v.ndim == 2 else v)
    pk = float(m.max())
    if pk < 1e-4:
        return np.zeros((n_out, 2), dtype=np.float32)
    # Saltar el micro-silencio inicial hasta encontrar el ataque real de la voz
    act = np.flatnonzero(m >= pk * 0.14)
    ini = int(act[0]) if len(act) else 0
    toma = v[ini:min(len(v), ini + int(0.60 * SR))].copy()
    if len(toma) < int(0.10 * SR):
        return np.zeros((n_out, 2), dtype=np.float32)
    fi = min(len(toma) // 4, int(0.015 * SR))
    if fi > 2:
        toma[:fi] *= np.linspace(0, 1, fi)[:, None]
        toma[-fi:] *= np.linspace(1, 0, fi)[:, None]
    # Invertir -> bañar en reverb larga -> recortar y subir progresivamente hacia la última muestra
    rv = reverb(toma[::-1].copy(), rt60, 0.85, semilla=17)
    sw = rv[::-1][:n_out].copy()
    if len(sw) < n_out:
        sw = np.pad(sw, ((n_out - len(sw), 0), (0, 0)))
    env = (np.linspace(0.0, 1.0, len(sw), dtype=np.float32) ** 2.3)[:, None]
    sw *= env
    fo = min(len(sw), int(0.018 * SR))
    if fo > 2:
        sw[-fo:] *= np.linspace(1, 0, fo)[:, None]
    mx = float(np.abs(sw).max()) + 1e-9
    return (sw / mx * pico).astype(np.float32)


def washout(x_tramo, T, division=0.5, mezcla_db=-5.0):
    """Echo Freeze / Washout DJ: estrecha graves, sube reverb y suelta cola difusa sobre la entrada."""
    if len(x_tramo) < 512:
        return x_tramo, np.zeros((0, 2), dtype=np.float32)
    hp = barrido_filtro(x_tramo, 150.0, 2400.0, "hp", q=1.65)
    t = np.linspace(0.0, 1.0, len(x_tramo), dtype=np.float32)
    rv = reverb(hp, max(1.6, 4.0 * T), 0.72, semilla=23)
    in_proc = hp * (1.0 - 0.35 * t[:, None]) + rv[:len(x_tramo)] * (0.25 + 0.65 * t[:, None])
    # Dejar solo el eco/cola del último compás flotando tras el corte
    m_cola = min(len(hp), int(round(T * SR)))
    cola_ec = eco(hp[-m_cola:], float(division) * T, realim=0.52, cola_s=2.4, ping_pong=True) * _db(mezcla_db)
    cola_rv = rv[len(x_tramo):] * 0.65
    n_cola = max(len(cola_ec), len(cola_rv))
    cola = np.zeros((n_cola, 2), dtype=np.float32)
    cola[:len(cola_ec)] += cola_ec
    cola[:len(cola_rv)] += cola_rv
    return in_proc.astype(np.float32), cola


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
