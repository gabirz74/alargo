"""Montaje del extended a partir de las pistas y de la edición (un diccionario JSON que la interfaz modifica)."""
import copy
import os

import numpy as np
import soundfile as sf

from .common import BARS_BLOCK, SR, run_ffmpeg
from . import fx as efectos
from .dsp import nivelar, picos, sonoridad, t_compas

EDICION_BASE = {
    "version": 1,
    "intro": {
        "enabled": True,
        "source": "inst",          # inst | drums | drums_bass
        "start_s": 0.0,            # inicio (en la canción) del bloque que se usa de intro; cae en un compás
        "bars": 8,                 # compases de intro
        "loop_bars": 0,            # 0 = sin bucle; 1/2/4 = repite ese número de compases hasta llenar la intro
        "auto_extra": True,        # añade un compás si la intro queda corta (ritmo puro < min_beats)
        "extra_pre": 0,
        "extra_post": 0,
        "min_beats": 28,
        "level_match": True,       # iguala la sonoridad de la intro con la de la canción
        "level_cap_db": 5.0,
        "gain_db": 0.0,
        "fade_in_ms": 0.0,
        "enlace": {                # cómo se une el final de la intro con la entrada de la canción
            "tipo": "corte",       # corte | solapar (la intro se desvanece por debajo de la canción)
            "ms": 1500,
            "cola": False,         # cola de reverb de la última nota de la intro
            "cola_seg": 1.8,
        },
        "progresiva": {            # 1.ª mitad más limpia (batería/bajo/filtro) y en la 2.ª mitad entra todo
            "on": False,
            "primera": "drums",    # drums | drums_bass | filtro
        },
        "fuente_s": None,          # de dónde se toma el audio de la intro (None = el mismo compás donde entra la frase)
        "capas": {                 # mezclador: cada capa puede salir de un trozo distinto de la canción
            "on": False,
            "bateria": {"on": True, "desde_s": None, "nivel_db": 0.0},
            "bajo": {"on": True, "desde_s": None, "nivel_db": 0.0},
            "melodia": {"on": True, "desde_s": None, "nivel_db": 0.0},
            "voz": {"on": False, "desde_s": None, "nivel_db": -6.0, "efecto": True},
        },
    },
    "song": {
        "start_s": 0.0,            # dónde retoma la canción original (inicio de la frase con su anacrusa)
        "end_s": None,             # solo si no hay acapela: dónde termina la canción (None = final del archivo)
    },
    "acapela": {
        "enabled": True,
        "start_s": None,           # inicio (en la canción) del bloque que se deja solo con voz; cae en un compás
        "bars": 8,
        "gain_db": 0.0,
        "inst_fade_ms": 120.0,     # el instrumental se apaga en este tiempo al entrar la acapela
        "tail_fade_ms": 80.0,      # fundido del final
    },
    "outro": {
        "enabled": False,
        "source": "drums_bass",    # inst | drums | drums_bass
        "bars": 8,
        "loop_bars": 0,            # 0 = sin bucle; 1/2/4 = repite ese número de compases
        "fuente_s": None,          # None = usa el mismo trozo que la intro
        "level_match": True,
        "gain_db": 0.0,
        "fade_out_ms": 600.0,
    },
    "cortes_salida": [],           # trozos del RESULTADO que se quitan (segundos del extended): [{"ini_s": .., "fin_s": ..}]
    "cortes": [],                  # trozos de la canción que se quitan: [{"ini_s": .., "fin_s": ..}]
    "crossfade_ms": 6.0,
    "end_fade_ms": 0.0,            # fundido final cuando no hay acapela
    "master": {"limiter": True},
    "fx": efectos.FX_BASE,
    "grid": {"shift_s": 0.0},
}


def _mezclar_dict(base, extra):
    out = copy.deepcopy(base)
    for k, v in (extra or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _mezclar_dict(out[k], v)
        else:
            out[k] = v
    return out


def limpiar_rangos(lista):
    cs = sorted(({"ini_s": float(c["ini_s"]), "fin_s": float(c["fin_s"])} for c in (lista or []) if float(c["fin_s"]) - float(c["ini_s"]) > 0.02),
                key=lambda c: c["ini_s"])
    fus = []
    for c in cs:
        if fus and c["ini_s"] <= fus[-1]["fin_s"] + 0.01:
            fus[-1]["fin_s"] = max(fus[-1]["fin_s"], c["fin_s"])
        else:
            fus.append(c)
    return fus


def quitar_tramos(out, rangos, xf):
    """Quita rangos (segundos) del audio ya montado, con fundido corto en cada unión. Devuelve (audio, función tiempo->tiempo nuevo)."""
    n = len(out)
    xs = xf / SR
    rr = [(max(0.0, c["ini_s"]), min(n / SR, c["fin_s"])) for c in rangos if c["fin_s"] > 0 and c["ini_s"] < n / SR]
    rr = [(a, b) for a, b in rr if b - a > 0.005]
    if not rr:
        return out, (lambda t: t)
    piezas = []
    pos = 0.0
    for a, b in rr:
        if a - pos > 0.01:
            piezas.append((pos, a))
        pos = max(pos, b)
    if n / SR - pos > 0.01:
        piezas.append((pos, n / SR))
    if not piezas:
        raise ValueError("Has cortado todo el extended")
    res = None
    for k, (a, b) in enumerate(piezas):
        ultimo = k == len(piezas) - 1
        seg = out[int(round(a * SR)): min(n, int(round((b + (0 if ultimo else xs)) * SR)))]
        res = seg if res is None else unir(res, seg, xf)

    def mapa(t):
        quitado = 0.0
        for a, b in rr:
            if t >= b:
                quitado += b - a
            elif t > a:
                quitado += t - a
        return t - quitado

    return res, mapa


def normalizar_edicion(ed):
    ed = _mezclar_dict(EDICION_BASE, ed)
    it, ac = ed["intro"], ed["acapela"]
    it["bars"] = int(min(32, max(1, it["bars"])))
    it["loop_bars"] = int(it["loop_bars"] or 0)
    if it["loop_bars"] not in (0, 1, 2, 4, 8):
        it["loop_bars"] = 0
    if it["source"] not in ("inst", "drums", "drums_bass"):
        it["source"] = "inst"
    it["extra_pre"] = int(min(4, max(0, it["extra_pre"])))
    it["extra_post"] = int(min(4, max(0, it["extra_post"])))
    ac["bars"] = int(min(64, max(1, ac["bars"])))
    if ac["start_s"] is None:
        ac["enabled"] = False
    ou = ed["outro"]
    ou["bars"] = int(min(32, max(1, ou["bars"])))
    ou["loop_bars"] = int(ou["loop_bars"] or 0)
    if ou["loop_bars"] not in (0, 1, 2, 4, 8):
        ou["loop_bars"] = 0
    if ou["source"] not in ("inst", "drums", "drums_bass"):
        ou["source"] = "drums_bass"
    ou["fade_out_ms"] = float(min(6000.0, max(0.0, ou["fade_out_ms"])))
    ed["crossfade_ms"] = float(min(200.0, max(0.0, ed["crossfade_ms"])))
    if it["enlace"]["tipo"] not in ("corte", "solapar"):
        it["enlace"]["tipo"] = "corte"
    it["enlace"]["ms"] = int(min(6000, max(100, it["enlace"]["ms"])))
    if it["progresiva"]["primera"] not in ("drums", "drums_bass", "filtro"):
        it["progresiva"]["primera"] = "drums"
    ed["cortes"] = limpiar_rangos(ed.get("cortes"))
    ed["cortes_salida"] = limpiar_rangos(ed.get("cortes_salida"))
    resolver_conflictos(ed)
    return ed


def _solo_uno(grupo, claves):
    """Deja activo solo el primer efecto encendido de `claves` (actúan sobre los mismos últimos tiempos)."""
    visto = False
    for k in claves:
        if k in grupo and grupo[k].get("on"):
            if visto:
                grupo[k]["on"] = False
            visto = True


def resolver_conflictos(ed):
    """Apaga combinaciones que se contradicen (la interfaz ya las bloquea; esto cubre presets y ediciones antiguas)."""
    it, fx = ed["intro"], ed.get("fx") or {}
    capas = it.get("capas") or {}
    if capas.get("on") and not any(capas.get(k, {}).get("on") for k in ("bateria", "bajo", "melodia", "voz")):
        capas["on"] = False  # mezcla por capas sin ninguna capa = intro muda
    fi, ft, fs = fx.get("intro"), fx.get("transicion"), fx.get("salida")
    if fi:
        if it["enlace"]["tipo"] == "solapar":
            for k in ("corte", "freno", "spinback"):
                if k in fi:
                    fi[k]["on"] = False
        _solo_uno(fi, ("corte", "freno", "spinback", "tartamudeo"))
        if it.get("progresiva", {}).get("on") and it["progresiva"].get("primera") == "filtro" and "filtro" in fi:
            fi["filtro"]["on"] = False
    if ft:
        _solo_uno(ft, ("silencio", "freno", "spinback", "tartamudeo"))
    if fs:
        _solo_uno(fs, ("corte_ritmico", "freno", "spinback"))
    return ed


# ----------------------------------------------------------------------------- utilidades
def corte(x, a, b):
    a, b = int(round(a * SR)), int(round(b * SR))
    pad_i = max(0, -a)
    seg = x[max(a, 0): max(b, 0)]
    return np.pad(seg, ((pad_i, max(0, (b - a) - len(seg) - pad_i)), (0, 0)))


def mezcla(a, b):
    x = np.linspace(0, 1, len(a))[:, None]
    return a * (1 - x) + b * x


def unir(a, b, xf):
    xf = min(xf, len(a), len(b))
    if xf <= 0:
        return np.concatenate([a, b])
    return np.concatenate([a[:-xf], mezcla(a[-xf:], b[:xf]), b[xf:]])


def _bucle_bloque(tomar_fn, ts, L, T4, loop_bars, xf, xf_s, extra_s=0.0):
    """Construye un bloque de duración `L + xf_s + extra_s` desde `ts`, repitiendo `loop_bars` si se pide."""
    if loop_bars:
        k = loop_bars * T4
        base = tomar_fn(ts, ts + k + xf_s)
        n_rep = int(np.ceil(L / k))
        paso = int(round(k * SR))
        buf = np.zeros((n_rep * paso + xf + 8, 2), dtype=np.float32)
        fin_ = np.linspace(0, 1, xf)[:, None]
        for i in range(n_rep):
            seg = base.copy()
            if i > 0:
                seg[:xf] *= fin_
            if i < n_rep - 1:
                seg[-xf:] *= 1 - fin_
            a = i * paso
            n = min(len(seg), len(buf) - a)
            buf[a:a + n] += seg[:n]
        return buf[: int(round(L * SR)) + xf]
    return tomar_fn(ts, ts + L + xf_s + extra_s)


def fuente(S, nombre):
    if nombre == "drums":
        return S["drums"]
    if nombre == "drums_bass":
        return S["drums"] + S["bass"]
    return S["inst"]


PISTAS_MEZCLA = ("voz", "drums", "bass", "other")


def mezclar_pistas(S, niveles):
    """Suma las pistas elegidas (`niveles`: nombre -> ganancia en dB; ausente o None = apagada).

    Si batería, bajo y resto van juntos y al mismo nivel se usa la pista instrumental, que en calidad alta es más
    limpia que la suma. La vista «Pistas» de la app aplica esta misma regla para que se oiga lo que se descarga.
    """
    on = {k: float(niveles[k]) for k in PISTAS_MEZCLA if niveles.get(k) is not None}
    if not on:
        raise ValueError("Elige al menos una pista")
    largo = len(S["original"])
    out = np.zeros((largo, 2), np.float32)

    def sumar(x, ganancia_db):
        n = min(largo, len(x))
        out[:n] += x[:n] * np.float32(10 ** (ganancia_db / 20))

    ritmo = ("drums", "bass", "other")
    if all(k in on for k in ritmo) and max(on[k] for k in ritmo) - min(on[k] for k in ritmo) < 0.05:
        sumar(S["inst"], on["drums"])
        on = {k: v for k, v in on.items() if k not in ritmo}
    for k, v in on.items():
        sumar(S[k], v)
    return out


# ----------------------------------------------------------------------------- render
def render(S, an, ed):
    """Devuelve (audio float32 sin limitar, info). `S`: pistas alineadas; `an`: análisis; `ed`: edición."""
    ed = normalizar_edicion(ed)
    g = dict(an["grid"])
    g["t0"] = float(g["t0"]) + float((ed.get("grid") or {}).get("shift_s") or 0.0)
    T, T4 = g["T"], 4 * g["T"]
    j0 = an["j0"]
    F = np.asarray(an["F"]) if an.get("F") is not None else None
    original = S["original"]
    dur = len(original) / SR
    tonica_sub = efectos.tonica_hz(an.get("key"), True)
    tonica_sirena = efectos.tonica_hz(an.get("key"), False)
    xf = max(2, int(ed["crossfade_ms"] / 1000 * SR))
    xf_s = xf / SR
    it, ac, so = ed["intro"], ed["acapela"], ed["song"]
    R = float(so["start_s"])
    avisos = []
    info = {}

    # ---- fin del cuerpo y acapela
    hay_acapela = bool(ac["enabled"] and ac["start_s"] is not None)
    hay_outro = bool(ed["outro"]["enabled"])
    if hay_acapela:
        tc = float(ac["start_s"])
        fin_cuerpo = tc
    else:
        fin_cuerpo = float(so["end_s"]) if so["end_s"] else dur
        fin_cuerpo = min(fin_cuerpo, dur)
        if hay_outro:
            if not so["end_s"] and F is not None and len(F) > 4:
                med = float(np.median(F[:, 1]))
                act = [b for b in range(len(F)) if F[b, 1] >= med - 12]
                b_fin = (act[-1] + 1) if act else len(F) - 1
                fin_cuerpo = min(dur - 0.1, t_compas(g, j0 + b_fin))
            else:
                fin_cuerpo = min(dur - 0.1, t_compas(g, int(round((fin_cuerpo - g["t0"]) / T4))))
    if fin_cuerpo <= R + 1.0:
        raise ValueError("La canción termina antes de empezar: revisa dónde retoma y dónde acaba")

    # ---- intro
    intro = None
    L = 0.0
    pico_ref = float(np.percentile(np.abs(original[::8]), 99.5)) + 1e-6
    if it["enabled"]:
        td = float(it["start_s"])                 # compás donde arranca la frase en la canción (el «golpe» de entrada)
        if R - td < -2.6 * T4 or R - td > 0.6 * T4:
            # la entrada se ha movido lejos del golpe guardado: el golpe pasa a ser el tiempo más cercano a la entrada
            td = g["t0"] + round((R - g["t0"]) / T) * T
        fs = float(it["fuente_s"]) if it.get("fuente_s") is not None else td   # de dónde se toma el audio de la intro
        N = it["bars"]
        pre, post = it["extra_pre"], it["extra_post"]
        L = N * T4 + (R - td)
        if it["auto_extra"] and not it["loop_bars"] and L / T < it["min_beats"] and F is not None:
            med = float(np.median(F[:, 1]))
            d_bar = int(round((fs - t_compas(g, j0)) / T4))
            if 1 <= d_bar <= len(F) and F[d_bar - 1, 1] >= med - 12:
                pre, post = 1, 0
            elif 0 <= d_bar + N < len(F) and F[d_bar + N, 1] >= med - 12:
                pre, post = 0, 1
        ts = fs - pre * T4
        L += (pre + post) * T4
        if L < 1.0:
            raise ValueError("La intro queda vacía: la entrada de la canción está demasiado cerca del inicio del bloque. Sube la duración de la intro o mueve la entrada.")
        if fs + (N + pre + post) * T4 > dur + 0.5:
            avisos.append("trozo_se_sale")
        enl = it["enlace"]
        cola_s = enl["ms"] / 1000 if enl["tipo"] == "solapar" else 0.0
        capas = it["capas"]
        usa_capas = bool(capas["on"])
        src = fuente(S, it["source"])

        def _sumar_capa(y, seg):
            if y is None:
                return seg
            n = min(len(y), len(seg))
            if len(y) != len(seg):
                out = y.copy()
                out[:n] += seg[:n]
                return out
            return y + seg

        def tomar(a, b):
            """Audio de la intro entre `a` y `b` (segundos de la canción): una pista o la mezcla de capas."""
            if not usa_capas:
                return corte(src, a, b)
            y = None
            for nombre, stem in (("bateria", S["drums"]), ("bajo", S["bass"]), ("melodia", S["other"]), ("voz", S["voz"])):
                c = capas[nombre]
                if not c["on"]:
                    continue
                off = (float(c["desde_s"]) - fs) if c.get("desde_s") is not None else 0.0
                seg = corte(stem, a + off, b + off) * efectos._db(c["nivel_db"])
                if nombre == "voz" and c.get("efecto"):
                    seg = efectos.reverb(seg, 1.8, 0.35)[: len(seg)]
                    seg = efectos.barrido_filtro(seg, 5000, 5000, "lp")
                y = _sumar_capa(y, seg)
            return y if y is not None else np.zeros((int(round((b - a) * SR)), 2), dtype=np.float32)

        intro = _bucle_bloque(tomar, ts, L, T4, it["loop_bars"], xf, xf_s, cola_s)
        prog = it["progresiva"]
        nL = int(round(L * SR))
        m_idx = min(nL, int(round(((N + pre + post) // 2) * T4 * SR))) if (prog["on"] and (N + pre + post) >= 2) else 0
        if m_idx > SR // 2:
            if prog["primera"] == "filtro":
                intro_p1 = intro[: m_idx + xf].copy()
                intro_p1[:m_idx] = efectos.barrido_filtro(intro_p1[:m_idx], 450.0, 900.0, "lp")
            else:
                def tomar_p1(a, b):
                    if not usa_capas:
                        return corte(fuente(S, prog["primera"]), a, b)
                    permitidas = ("bateria",) if prog["primera"] == "drums" else ("bateria", "bajo")
                    y = None
                    for nombre, stem in (("bateria", S["drums"]), ("bajo", S["bass"])):
                        if nombre not in permitidas or not capas[nombre]["on"]:
                            continue
                        c = capas[nombre]
                        off = (float(c["desde_s"]) - fs) if c.get("desde_s") is not None else 0.0
                        seg = corte(stem, a + off, b + off) * efectos._db(c["nivel_db"])
                        y = _sumar_capa(y, seg)
                    return y if y is not None else np.zeros((int(round((b - a) * SR)), 2), dtype=np.float32)

                intro_p1 = _bucle_bloque(tomar_p1, ts, L, T4, it["loop_bars"], xf, xf_s, cola_s)
            xf_m = min(xf, len(intro) - m_idx, len(intro_p1) - m_idx)
            intro[:m_idx] = intro_p1[:m_idx]
            if xf_m > 0:
                intro[m_idx:m_idx + xf_m] = mezcla(intro_p1[m_idx:m_idx + xf_m], intro[m_idx:m_idx + xf_m])
        fxi = ed["fx"]["intro"]
        if fxi["bateria"]["on"] and not it["loop_bars"] and it["source"] != "drums" and not usa_capas:
            drums_in = corte(S["drums"], ts, ts + L + xf_s + cola_s) * efectos._db(fxi["bateria"]["nivel_db"])
            md = min(len(intro), len(drums_in))
            intro[:md] = intro[:md] + drums_in[:md]
        obj = sonoridad(corte(original, td, td + N * T4))
        gan = 1.0
        if it["level_match"] and obj is not None:
            ref_intro = intro[m_idx:nL] if (m_idx > 0 and len(intro[m_idx:nL]) > SR // 2) else intro
            gan = nivelar(ref_intro, obj, float(it["level_cap_db"]))
        gan *= 10 ** (float(it["gain_db"]) / 20)
        intro = (intro * gan).astype(np.float32)
        if it["fade_in_ms"] > 0:
            f = min(len(intro), int(it["fade_in_ms"] / 1000 * SR))
            intro[:f] *= np.linspace(0, 1, f)[:, None]
        # --- efectos sobre la propia intro (de dentro hacia fuera)
        if fxi["crescendo"]["on"]:
            intro[:nL] = efectos.crescendo(intro[:nL], float(fxi["crescendo"]["desde_db"]))
        if fxi["bombeo"]["on"]:
            intro[:nL] = efectos.bombeo(intro[:nL], T, float(fxi["bombeo"]["profundidad"]))
        if fxi["bombo"]["on"]:
            intro[:nL] += efectos.bombo_extra(nL, T, pico_ref * efectos._db(fxi["bombo"]["nivel_db"]))
        fl = fxi["filtro"]
        if fl["on"]:
            n_sw = int(fl["compases"] * T4 * SR)
            f0 = float(fl["desde_hz"])
            f1 = 20000.0 if fl["tipo"] == "lp" else 30.0
            intro[:nL] = efectos.barrido_filtro(intro[:nL], f0, f1, fl["tipo"], mantener=max(0, nL - n_sw))
        if fxi["tartamudeo"]["on"]:
            m = min(nL, int(fxi["tartamudeo"]["tiempos"] * T * SR))
            intro[nL - m:nL] = efectos.tartamudeo(intro[nL - m:nL], T, float(fxi["tartamudeo"]["division"]))
        if fxi["freno"]["on"]:
            m = min(nL, int(fxi["freno"]["tiempos"] * T * SR))
            intro[nL - m:nL] = efectos.freno(intro[nL - m:nL])
        if fxi.get("spinback", {}).get("on"):
            m = min(nL, int(fxi["spinback"]["tiempos"] * T * SR))
            intro[nL - m:nL] = efectos.spinback(intro[nL - m:nL])
        if fxi["corte"]["on"]:
            m = min(nL, int(fxi["corte"]["tiempos"] * T * SR))
            r = int(0.012 * SR)
            intro[nL - m:nL] *= 0.0
            a_c = max(0, nL - m - r)
            if nL - m > a_c:
                intro[a_c:nL - m] *= np.linspace(1, 0, (nL - m) - a_c)[:, None]
        cola_intro = None
        if cola_s > 0 and len(intro) > nL + xf:
            cola_intro = intro[nL + xf:].copy()
            intro = intro[: nL + xf]
            fade = np.cos(np.linspace(0, np.pi / 2, len(cola_intro)))[:, None] ** 2
            cola_intro = (cola_intro * fade * 0.85).astype(np.float32)
        info["intro"] = dict(duracion_s=round(L, 3), tiempos=round(L / T, 1), extra_pre=pre, extra_post=post,
                             ganancia_db=round(20 * np.log10(max(gan, 1e-6)), 1))
        if L / T < 28 and not it["loop_bars"]:
            avisos.append("intro_corta")

    # ---- cuerpo (con los trozos que el usuario ha cortado)
    ext = xf_s if (hay_acapela or hay_outro) else 0.0
    cortes = [c for c in ed["cortes"] if c["fin_s"] > R + 0.2 and c["ini_s"] < fin_cuerpo - 0.2]
    puntos = [(R, fin_cuerpo)]
    if cortes:
        puntos = []
        a = R
        for c in cortes:
            ini, fin = max(c["ini_s"], R), min(c["fin_s"], fin_cuerpo)
            if ini - a > 0.05:
                puntos.append((a, ini))
            a = max(a, fin)
        if fin_cuerpo - a > 0.05:
            puntos.append((a, fin_cuerpo))
        if not puntos:
            raise ValueError("Has cortado toda la canción")
    cuerpo = None
    quitado = 0.0
    piezas = []        # (inicio en la canción, fin en la canción, inicio en el resultado relativo al cuerpo)
    pos = 0.0
    cortes_rel = []
    for k, (a, b) in enumerate(puntos):
        ultimo = k == len(puntos) - 1
        seg = corte(original, a, b + (ext if ultimo else xf_s))
        piezas.append((a, b, pos))
        pos += b - a
        if cuerpo is None:
            cuerpo = seg
        else:
            cortes_rel.append(pos - (b - a))
            cuerpo = unir(cuerpo, seg, xf)
    quitado = (fin_cuerpo - R) - pos

    t_hit = None
    if intro is not None:
        out = unir(intro, cuerpo, xf)
        t_cuerpo = L
        nLs = int(round(L * SR))
        if cola_intro is not None:
            a0 = nLs
            m = min(len(cola_intro), len(out) - a0)
            out[a0:a0 + m] += cola_intro[:m]
        if enl["cola"]:
            nb = int(T * SR)
            x = intro[max(0, nLs - nb):nLs]
            if len(x) > 1000:
                rv = efectos.reverb(x, float(enl["cola_seg"]), 0.9)[len(x):]
                rv = rv * 0.6
                m = min(len(rv), len(out) - nLs)
                out[nLs:nLs + m] += rv[:m]
        # ---- efectos que se superponen en el golpe de entrada (el compás donde empieza la frase cantada)
        t_hit = (N + pre + post) * T4
        i_hit = int(round(t_hit * SR))

        def sumar(a, y):
            a = max(0, a)
            m = min(len(y), len(out) - a)
            if m > 0:
                out[a:a + m] += y[:m]

        if i_hit < len(out):
            voz_ent = corte(S["voz"], R, R + 3.0)
            if fxi["riser"]["on"]:
                n_r = min(i_hit, int(fxi["riser"]["compases"] * T4 * SR))
                ref = out[max(0, i_hit - 4 * SR):i_hit]
                rms = float(np.sqrt((ref ** 2).mean())) if len(ref) else 0.05
                sumar(i_hit - n_r, efectos.ruido_riser(n_r, rms * efectos._db(fxi["riser"]["nivel_db"])))
            if fxi["sirena"]["on"]:
                n_s2 = min(i_hit, int(fxi["sirena"]["compases"] * T4 * SR))
                sumar(i_hit - n_s2, efectos.sirena(n_s2, pico_ref * efectos._db(fxi["sirena"]["nivel_db"]), tonica=tonica_sirena))
            if fxi["platillo_inv"]["on"]:
                n_p = min(i_hit, int(fxi["platillo_inv"]["tiempos"] * T * SR))
                sumar(i_hit - n_p, efectos.platillo_invertido(n_p, pico_ref * efectos._db(fxi["platillo_inv"]["nivel_db"])))
            if fxi["redoble"]["on"]:
                m = min(i_hit, int(fxi["redoble"]["tiempos"] * T * SR))
                dr_ref = corte(S["drums"], max(0.0, fs + L - m / SR), fs + L)
                sumar(i_hit - m, efectos.redoble(m, T, fxi["redoble"]["tiempos"], pico_ref * efectos._db(fxi["redoble"]["nivel_db"]), drums_propio=dr_ref))
            if fxi.get("voz_reversa", {}).get("on"):
                vr = efectos.voz_reversa(voz_ent, pico=pico_ref * efectos._db(fxi["voz_reversa"]["nivel_db"]), dur_s=min(1.4, max(0.45, 2.2 * T)))
                sumar(i_hit - len(vr), vr)
            if fxi["impacto"]["on"]:
                imp = efectos.duck_por_voz(efectos.impacto(pico_ref * efectos._db(fxi["impacto"]["nivel_db"]), tonica=tonica_sub), voz_ent)
                sumar(i_hit, imp)
            if fxi.get("downlifter", {}).get("on"):
                n_dl = int(fxi["downlifter"]["compases"] * T4 * SR)
                dl = efectos.downlifter(n_dl, pico_ref * efectos._db(fxi["downlifter"]["nivel_db"]), tonica=tonica_sub)
                dl = efectos.duck_por_voz(dl, corte(S["voz"], R, R + max(1.0, n_dl / SR)))
                sumar(i_hit, dl)
            if fxi["caida_graves"]["on"]:
                sb = efectos.duck_por_voz(efectos.sub_grave(pico_ref * efectos._db(fxi["caida_graves"]["nivel_db"]), tonica=tonica_sub), voz_ent, -5.0)
                sumar(i_hit, sb)
        info["golpe_s"] = round(t_hit, 3)
    else:
        out = cuerpo
        t_cuerpo = 0.0
    t_ac = t_cuerpo + (fin_cuerpo - R) - quitado

    # ---- acapela
    t_fin = t_ac if not hay_acapela else None
    ftr = ed["fx"]["transicion"]
    i_ac = int(round(t_ac * SR))
    envio_eco = None
    cola_washout = None
    if hay_acapela and i_ac <= len(out):
        # --- efectos sobre la propia canción, justo antes de que entre la acapela
        if ftr["filtro"]["on"]:
            n_f = min(i_ac, int(ftr["filtro"]["compases"] * T4 * SR))
            out[i_ac - n_f:i_ac] = efectos.barrido_filtro(out[i_ac - n_f:i_ac], 20000.0, float(ftr["filtro"]["hasta_hz"]), "lp")
        if ftr.get("washout", {}).get("on"):
            n_w = min(i_ac, int(ftr["washout"]["compases"] * T4 * SR))
            proc_wo, cola_washout = efectos.washout(out[i_ac - n_w:i_ac], T, mezcla_db=float(ftr["washout"].get("nivel_db", -5.0)))
            out[i_ac - n_w:i_ac] = proc_wo
        if ftr["tartamudeo"]["on"]:
            m = min(i_ac, int(ftr["tartamudeo"]["tiempos"] * T * SR))
            out[i_ac - m:i_ac] = efectos.tartamudeo(out[i_ac - m:i_ac], T, float(ftr["tartamudeo"]["division"]))
        if ftr["freno"]["on"]:
            m = min(i_ac, int(ftr["freno"]["tiempos"] * T * SR))
            out[i_ac - m:i_ac] = efectos.freno(out[i_ac - m:i_ac])
        if ftr.get("spinback", {}).get("on"):
            m = min(i_ac, int(ftr["spinback"]["tiempos"] * T * SR))
            out[i_ac - m:i_ac] = efectos.spinback(out[i_ac - m:i_ac])
        if ftr["eco"]["on"]:
            m_eco = min(i_ac, int(T * SR))
            envio_eco = out[i_ac - m_eco:i_ac].copy()  # capturado antes de que silencio calle el tramo
        if ftr["silencio"]["on"]:
            m = min(i_ac, int(ftr["silencio"]["tiempos"] * T * SR))
            r = int(0.012 * SR)
            out[i_ac - m:min(len(out), i_ac + xf)] *= 0.0
            a_s = max(0, i_ac - m - r)
            if i_ac - m > a_s:
                out[a_s:i_ac - m] *= np.linspace(1, 0, (i_ac - m) - a_s)[:, None]
    if hay_acapela:
        voz = S["voz"]
        n_s = min(ac["bars"] * T4, max(0.0, dur - tc)) if tc < dur else 0.0
        if n_s < 0.2:
            raise ValueError("No queda canción para la acapela en ese punto")
        if n_s < ac["bars"] * T4 - 1e-3:
            avisos.append("acapela_recortada")
        cola = corte(voz, tc, tc + n_s) * float(10 ** (ac["gain_db"] / 20))
        fi = int(min(ac["inst_fade_ms"], 2000) / 1000 * SR)
        if fi > 8:
            resto = corte(S["inst"], tc, tc + fi / SR)
            resto = resto * (np.cos(np.linspace(0, np.pi / 2, len(resto)))[:, None] ** 2)
            cola[: len(resto)] += resto
        fxs = ed["fx"]["salida"]
        if fxs["bateria"]["on"]:
            cola = cola + corte(S["drums"], tc, tc + n_s) * efectos._db(fxs["bateria"]["nivel_db"])
        if fxs["filtro"]["on"]:
            n_f = min(len(cola), int(fxs["filtro"]["compases"] * T4 * SR))
            cola[-n_f:] = efectos.barrido_filtro(cola[-n_f:], 20000.0, float(fxs["filtro"]["hasta_hz"]), "lp")
        if fxs["corte_ritmico"]["on"]:
            n_g = min(len(cola), int(fxs["corte_ritmico"]["compases"] * T4 * SR))
            cola[-n_g:] = efectos.puerta_ritmica(cola[-n_g:], T, float(fxs["corte_ritmico"]["division"]))
        if fxs["freno"]["on"]:
            m = min(len(cola), int(fxs["freno"]["tiempos"] * T * SR))
            cola[-m:] = efectos.freno(cola[-m:])
        if fxs.get("spinback", {}).get("on"):
            m = min(len(cola), int(fxs["spinback"]["tiempos"] * T * SR))
            cola[-m:] = efectos.spinback(cola[-m:])
        cola = cola.astype(np.float32)
        antes_fade = cola.copy()
        f = min(len(cola), int(max(ac["tail_fade_ms"], 5) / 1000 * SR))
        cola[-f:] *= np.linspace(1, 0, f)[:, None]
        # ---- eco y reverb: alargan el final (cola de efectos tras la última nota)
        extra = 0.0
        wet_eco = wet_rev = None
        if fxs["eco"]["on"]:
            m = min(len(cola), int(2 * T * SR))
            wet_eco = efectos.eco(antes_fade[-m:], float(fxs["eco"]["division"]) * T, 0.5, 3.0, ping_pong=bool(fxs["eco"].get("ping_pong", True))) * efectos._db(fxs["eco"]["mezcla_db"])
            wet_eco_ini = len(cola) - m
            extra = max(extra, (wet_eco_ini + len(wet_eco) - len(cola)) / SR)
        if fxs["reverb"]["on"]:
            rv = efectos.reverb(cola, float(fxs["reverb"]["seg"]), float(fxs["reverb"]["mezcla"]))
            wet_rev = rv[len(cola):]
            wet_rev_dentro = rv[:len(cola)] - cola
            extra = max(extra, len(wet_rev) / SR)
        if fxs["impacto_final"]["on"]:
            extra = max(extra, 2.2)
        if extra > 0:
            total = len(cola) + int(extra * SR)
            ext = np.zeros((total, 2), dtype=np.float32)
            ext[:len(cola)] = cola
            if wet_eco is not None:
                ext[wet_eco_ini:wet_eco_ini + len(wet_eco)] += wet_eco[: total - wet_eco_ini]
            if wet_rev is not None:
                ext[:len(cola)] += wet_rev_dentro
                ext[len(cola):len(cola) + len(wet_rev)] += wet_rev[: total - len(cola)]
            if fxs["impacto_final"]["on"]:
                h = efectos.impacto(pico_ref * efectos._db(fxs["impacto_final"]["nivel_db"]), tonica=tonica_sub)
                a0 = max(0, len(cola) - int(0.08 * SR))
                m = min(len(h), total - a0)
                ext[a0:a0 + m] += h[:m]
            ff = min(len(ext), int(0.35 * SR))
            ext[-ff:] *= np.linspace(1, 0, ff)[:, None]
            cola = ext
            info["cola_efectos_s"] = round(extra, 2)
        out = unir(out, cola.astype(np.float32), xf)

        def sumar_ac(a, y):
            a = max(0, a)
            m = min(len(y), len(out) - a)
            if m > 0:
                out[a:a + m] += y[:m]

        if i_ac <= len(out):
            voz_ac = corte(S["voz"], tc, tc + 3.0)
            if ftr["riser"]["on"]:
                n_r = min(i_ac, int(ftr["riser"]["compases"] * T4 * SR))
                ref = out[max(0, i_ac - 4 * SR):i_ac]
                rms = float(np.sqrt((ref ** 2).mean())) if len(ref) else 0.05
                sumar_ac(i_ac - n_r, efectos.ruido_riser(n_r, rms * efectos._db(ftr["riser"]["nivel_db"])))
            if ftr["sirena"]["on"]:
                n_s2 = min(i_ac, int(ftr["sirena"]["compases"] * T4 * SR))
                sumar_ac(i_ac - n_s2, efectos.sirena(n_s2, pico_ref * efectos._db(ftr["sirena"]["nivel_db"]), tonica=tonica_sirena))
            if ftr["platillo_inv"]["on"]:
                n_p = min(i_ac, int(ftr["platillo_inv"]["tiempos"] * T * SR))
                sumar_ac(i_ac - n_p, efectos.platillo_invertido(n_p, pico_ref * efectos._db(ftr["platillo_inv"]["nivel_db"])))
            if ftr["redoble"]["on"]:
                m = min(i_ac, int(ftr["redoble"]["tiempos"] * T * SR))
                dr_tr = corte(S["drums"], max(0.0, tc - m / SR), tc)
                sumar_ac(i_ac - m, efectos.redoble(m, T, ftr["redoble"]["tiempos"], pico_ref * efectos._db(ftr["redoble"]["nivel_db"]), drums_propio=dr_tr))
            if ftr.get("voz_reversa", {}).get("on"):
                vr = efectos.voz_reversa(voz_ac, pico=pico_ref * efectos._db(ftr["voz_reversa"]["nivel_db"]), dur_s=min(1.4, max(0.45, 2.2 * T)))
                sumar_ac(i_ac - len(vr), vr)
            if cola_washout is not None and len(cola_washout) > 0:
                cola_wo = efectos.duck_por_voz(cola_washout, corte(S["voz"], tc, tc + len(cola_washout) / SR), -6.5)
                sumar_ac(i_ac, cola_wo)
            if ftr["eco"]["on"]:
                m = min(i_ac, int(T * SR))
                envio = envio_eco if envio_eco is not None else out[i_ac - m:i_ac].copy()
                ec_tr = efectos.eco(envio, float(ftr["eco"]["division"]) * T, 0.5, 2.5, ping_pong=bool(ftr["eco"].get("ping_pong", True))) * efectos._db(ftr["eco"]["mezcla_db"])
                if len(ec_tr) > m:
                    ec_tr[m:] = efectos.duck_por_voz(ec_tr[m:], corte(S["voz"], tc, tc + (len(ec_tr) - m) / SR), -6.0)
                sumar_ac(i_ac - m, ec_tr)
            if ftr["impacto"]["on"]:
                imp_ac = efectos.duck_por_voz(efectos.impacto(pico_ref * efectos._db(ftr["impacto"]["nivel_db"]), tonica=tonica_sub), voz_ac)
                sumar_ac(i_ac, imp_ac)
            if ftr.get("downlifter", {}).get("on"):
                n_dl = int(ftr["downlifter"]["compases"] * T4 * SR)
                dl_ac = efectos.duck_por_voz(efectos.downlifter(n_dl, pico_ref * efectos._db(ftr["downlifter"]["nivel_db"]), tonica=tonica_sub), corte(S["voz"], tc, tc + max(1.0, n_dl / SR)))
                sumar_ac(i_ac, dl_ac)
            if ftr["caida_graves"]["on"]:
                sb_ac = efectos.duck_por_voz(efectos.sub_grave(pico_ref * efectos._db(ftr["caida_graves"]["nivel_db"]), tonica=tonica_sub), voz_ac, -5.0)
                sumar_ac(i_ac, sb_ac)
        t_fin = t_ac + n_s
        info["acapela"] = dict(duracion_s=round(n_s, 3), compases=round(n_s / T4, 2))
    elif ed["end_fade_ms"] > 0 and not hay_outro:
        f = min(len(out), int(ed["end_fade_ms"] / 1000 * SR))
        out[-f:] *= np.linspace(1, 0, f)[:, None]

    # ---- outro instrumental (opcional, para mezclar la salida en directo)
    t_outro = None
    if hay_outro:
        ou = ed["outro"]
        t_outro = t_fin if hay_acapela else t_ac
        fs_out = float(ou["fuente_s"]) if ou.get("fuente_s") is not None else float(it.get("fuente_s") if it.get("fuente_s") is not None else it["start_s"])
        L_out = ou["bars"] * T4
        src_out = fuente(S, ou["source"])
        out_blk = _bucle_bloque(lambda a, b: corte(src_out, a, b), fs_out, L_out, T4, ou["loop_bars"], xf, xf_s)
        obj_out = sonoridad(corte(original, fs_out, fs_out + min(ou["bars"], 8) * T4))
        gan_out = nivelar(out_blk, obj_out, float(it["level_cap_db"])) if (ou["level_match"] and obj_out is not None) else 1.0
        gan_out *= 10 ** (float(ou["gain_db"]) / 20)
        out_blk = (out_blk * gan_out).astype(np.float32)[: int(round(L_out * SR))]
        if ou["fade_out_ms"] > 0:
            fo = min(len(out_blk), int(ou["fade_out_ms"] / 1000 * SR))
            if fo > 0:
                out_blk[-fo:] *= np.linspace(1, 0, fo)[:, None]
        i_out = int(round(t_outro * SR))
        cola_fx = out[i_out:].copy() if (hay_acapela and len(out) > i_out) else None
        if hay_acapela:
            base_out = np.pad(out[:i_out], ((0, xf), (0, 0)))
        else:
            base_out = out[: i_out + xf] if len(out) >= i_out + xf else np.pad(out[:i_out], ((0, max(0, i_out + xf - len(out[:i_out]))), (0, 0)))
        out = unir(base_out, out_blk, xf)
        if cola_fx is not None and len(cola_fx) > 0:
            falta = (i_out + len(cola_fx)) - len(out)
            if falta > 0:
                out = np.pad(out, ((0, falta), (0, 0)))
            out[i_out:i_out + len(cola_fx)] += cola_fx
        info["outro"] = dict(duracion_s=round(L_out, 3), compases=ou["bars"], ganancia_db=round(20 * np.log10(max(gan_out, 1e-6)), 1))

    if not hay_acapela and (any(v["on"] for v in ed["fx"]["salida"].values()) or any(v["on"] for v in ed["fx"]["transicion"].values())):
        avisos.append("fx_salida_sin_acapela")

    segmentos = []
    if intro is not None:
        segmentos.append(dict(tipo="intro", ini=0.0, fin=t_cuerpo, origen_ini=float(ts)))
    for (a_, b_, p_) in piezas:
        segmentos.append(dict(tipo="cancion", ini=t_cuerpo + p_, fin=t_cuerpo + p_ + (b_ - a_), origen_ini=a_))
    if hay_acapela:
        segmentos.append(dict(tipo="acapela", ini=t_ac, fin=t_fin, origen_ini=tc))
    if t_outro is not None:
        segmentos.append(dict(tipo="outro", ini=t_outro, fin=t_outro + L_out, origen_ini=fs_out))
    info["cortes_s"] = [round(t_cuerpo + c, 3) for c in cortes_rel]
    mapa = None
    if ed["cortes_salida"]:
        dur_pre = len(out) / SR
        out, mapa = quitar_tramos(out, ed["cortes_salida"], max(xf, int(0.008 * SR)))
        nuevos = []
        for sg in segmentos:
            ini2, fin2 = mapa(sg["ini"]), mapa(sg["fin"])
            if fin2 - ini2 > 0.02:
                nuevos.append(dict(sg, ini=ini2, fin=fin2))
        segmentos = nuevos
        cortes_body_map = [round(mapa(t_cuerpo + c), 3) for c in cortes_rel]
        cortes_sal_map = [round(mapa(c["ini_s"]), 3) for c in ed["cortes_salida"] if c["ini_s"] < dur_pre]
        info["cortes_s"] = sorted(cortes_sal_map + cortes_body_map)
        info["quitado_salida_s"] = round(sum(c["fin_s"] - c["ini_s"] for c in ed["cortes_salida"]), 3)
    uniones_base = ([t_cuerpo] if intro is not None else []) + ([t_ac] if hay_acapela else []) + ([t_outro] if t_outro is not None else [])
    l_song = sonoridad(corte(original, R, min(dur, R + 16.0)))
    s_in = next((s for s in segmentos if s["tipo"] == "intro"), None)
    s_ou = next((s for s in segmentos if s["tipo"] == "outro"), None)
    l_in = sonoridad(out[int(round(s_in["ini"] * SR)): int(round(s_in["fin"] * SR))]) if s_in and s_in["fin"] - s_in["ini"] > 0.6 else None
    l_ou = sonoridad(out[int(round(s_ou["ini"] * SR)): int(round(s_ou["fin"] * SR))]) if s_ou and s_ou["fin"] - s_ou["ini"] > 0.6 else None
    def _r1(v):
        return round(float(v), 1) if (v is not None and np.isfinite(v)) else None

    info["niveles"] = dict(
        lufs_cancion=_r1(l_song),
        lufs_intro=_r1(l_in),
        dif_intro_db=_r1(l_in - l_song) if (l_in is not None and l_song is not None and np.isfinite(l_in) and np.isfinite(l_song)) else None,
        lufs_outro=_r1(l_ou),
        dif_outro_db=_r1(l_ou - l_song) if (l_ou is not None and l_song is not None and np.isfinite(l_ou) and np.isfinite(l_song)) else None,
        pico_db=round(float(20 * np.log10(max(float(np.abs(out).max()), 1e-6))), 1),
    )
    info.update(duracion_s=round(len(out) / SR, 3), segmentos=segmentos, avisos=avisos,
                uniones=[round(mapa(x) if mapa else x, 3) for x in uniones_base])
    info["quitado_s"] = round(quitado, 3)
    return out.astype(np.float32), info


def vu_estereo(out, fps=25):
    """Picos L/R en dBFS (-96..0) por ventana `1/fps` s, codificados como int8 interleaved base64."""
    import base64

    w = max(1, int(SR // fps))
    n = len(out) // w
    if n <= 0:
        return dict(fps=fps, n=0, datos="")
    bloques = np.abs(out[: n * w]).reshape(n, w, 2).max(1)
    db = np.clip(np.round(20 * np.log10(np.maximum(bloques, 1e-5))), -96, 0).astype(np.int8)
    return dict(fps=fps, n=n, datos=base64.b64encode(db.tobytes()).decode("ascii"))


# ----------------------------------------------------------------------------- masterizado y exportación
def masterizar(out, pico_original, limitador=True):
    """Un solo ajuste de volumen para todo el archivo (el mínimo que evite saturar la canción original) y un limitador
    suave para los picos que pudieran sobrar en la intro o la acapela."""
    esc = min(1.0, 0.98 / max(pico_original, 1e-9))
    out = out * esc
    if limitador:
        techo, ancho = 0.92, 0.06
        exceso = np.abs(out) > techo
        out[exceso] = np.sign(out[exceso]) * (techo + ancho * np.tanh((np.abs(out[exceso]) - techo) / ancho))
    return np.clip(out, -0.995, 0.995).astype(np.float32)


def guardar_wav(ruta, out, bits=16):
    sf.write(str(ruta), out, SR, subtype="PCM_24" if bits == 24 else "PCM_16")


def exportar(out, destino, formato="mp3", etiquetas=None, bits=16, kbps=320, portada=None):
    """Escribe `destino` (con su extensión) en mp3 / wav / flac."""
    etiquetas = etiquetas or {}
    formato = formato.lower()
    carpeta = os.path.dirname(os.path.abspath(str(destino)))
    if carpeta:
        os.makedirs(carpeta, exist_ok=True)
    if formato == "wav":
        guardar_wav(destino, out, bits)
        return
    tmp = str(destino) + ".tmp.wav"
    guardar_wav(tmp, out, 24 if (formato == "flac" and bits == 24) else 16)
    meta = []
    for k, v in etiquetas.items():
        if v:
            meta += ["-metadata", f"{k}={v}"]
    try:
        con = portada and os.path.exists(portada)
        entrada = ["-i", tmp] + (["-i", portada, "-map", "0:a", "-map", "1:v"] if con else [])
        if formato == "mp3":
            extra = ["-c:v", "copy", "-metadata:s:v", "title=Album cover", "-metadata:s:v", "comment=Cover (front)"] if con else []
            run_ffmpeg(entrada + extra + ["-b:a", f"{int(kbps)}k", "-id3v2_version", "3", "-map_metadata", "-1"] + meta + [str(destino)])
        elif formato == "flac":
            extra = ["-c:v", "copy", "-disposition:v", "attached_pic"] if con else []
            run_ffmpeg(entrada + extra + ["-compression_level", "8", "-map_metadata", "-1"] + meta + [str(destino)])
        else:
            raise ValueError("Formato no soportado: " + formato)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
