"""Servidor JSON-lines: lee órdenes por stdin y responde por stdout.

  → {"id": 1, "cmd": "render", "args": {...}}
  ← {"id": 1, "event": "progress", "stage": "...", "fraction": 0.4}
  ← {"id": 1, "event": "result", "data": {...}}   |   {"id": 1, "event": "error", "message": "...", "code": "..."}
"""
import json
import os
import sys
import traceback

import numpy as np

from . import __version__, project, separate
from .common import SR, Progress, asegurar_ffmpeg_en_path, emit, init_protocol, models_dir


def cmd_ping(a, prog):
    return dict(version=__version__, python=sys.version.split()[0], models=models_dir())


def cmd_models_status(a, prog):
    est = separate.estado_modelos()
    necesarios = separate.modelos_necesarios(a.get("calidad", "alta"))
    faltan = [n for n in necesarios if not est[n]["listo"]]
    disp = separate.info_dispositivo()
    return dict(modelos=est, necesarios=necesarios, faltan=faltan, mb_pendientes=sum(est[n]["mb"] for n in faltan), **disp)


def cmd_models_download(a, prog):
    nombres = a.get("nombres") or separate.modelos_necesarios(a.get("calidad", "alta"))
    est = separate.estado_modelos()
    pend = [n for n in nombres if not est[n]["listo"]]
    total = sum(est[n]["mb"] for n in pend) or 1
    hecho = 0
    for n in pend:
        peso = est[n]["mb"] / total
        prog.etapa({"beat_this": "Descargando el detector de ritmo", "demucs": "Descargando el modelo de ritmo y bajo",
                    "roformer": "Descargando el modelo de voz"}[n], hecho, peso)
        separate.descargar_modelo(n, prog)
        hecho += peso
    prog.etapa("Listo", 1.0, 0.0)
    return cmd_models_status(a, prog)


def cmd_analyze(a, prog):
    from . import analysis

    return analysis.analizar(
        a["proyecto"],
        a["entrada"],
        a.get("calidad", "alta"),
        prog,
        a.get("pistas_listas"),
        a.get("titulo"),
        a.get("artista"),
    )


def cmd_open(a, prog):
    proj = a["proyecto"]
    S, an = project.cargar(proj)
    from .fx import PRESETS
    from .render import normalizar_edicion

    ed = project.leer_json(project.ruta(proj, "edicion.json"))
    sug = project.leer_json(project.ruta(proj, "sugerencia.json"))
    pic = project.leer_json(project.ruta(proj, "picos.json"))
    if pic is not None and "bandas" not in pic:   # onda por frecuencias (proyectos de versiones anteriores)
        from .dsp import picos_bandas

        pic["bandas"] = picos_bandas(S["original"], 100)
        project.escribir_json(project.ruta(proj, "picos.json"), pic)
    if an is not None and not an.get("camelot"):
        from .dsp import detectar_tonalidad

        k_mus, cam = detectar_tonalidad(S["other"] + S["bass"])
        if cam:
            an["key"], an["camelot"] = k_mus, cam
            project.escribir_json(project.ruta(proj, "analisis.json"), an)
            meta = project.leer_json(project.ruta(proj, "proyecto.json")) or {}
            meta["key"], meta["camelot"] = k_mus, cam
            project.escribir_json(project.ruta(proj, "proyecto.json"), meta)
    if an is not None and "quick_hitter" not in an:
        from .dsp import rasgos_voz, similitud, sugerir_quick_hitter

        g = an["grid"]
        t0, t4 = g["t0"], 4 * g["T"]
        j0 = an["j0"]
        d_s = (sug or {}).get("intro", {}).get("start_s")
        c_s = (sug or {}).get("acapela", {}).get("start_s")
        d_bar = int(round((d_s - t0) / t4)) - j0 if d_s is not None else 0
        c_bar = int(round((c_s - t0) / t4)) - j0 if c_s is not None else None
        sm = similitud(rasgos_voz(S["voz"], g["T"], t0, j0, an["n_bar"]), an["n_bar"])
        ff = (an.get("fase") or {}).get("final", 0)
        an["quick_hitter"] = sugerir_quick_hitter(sm, g, j0, an["n_bar"], max(0, d_bar), c_bar, np.asarray(an["activo"]), ff)
        project.escribir_json(project.ruta(proj, "analisis.json"), an)
    if an is not None and "genero" not in an:
        from .dsp import detectar_genero

        F_arr = np.asarray(an["F"]) if an.get("F") is not None else None
        gen = detectar_genero(S, an["grid"], F_arr, an.get("genre", ""))
        an["genero"] = gen
        project.escribir_json(project.ruta(proj, "analisis.json"), an)
        meta = project.leer_json(project.ruta(proj, "proyecto.json")) or {}
        meta["genero"], meta["genero_clave"] = gen["etiqueta"], gen["clave"]
        project.escribir_json(project.ruta(proj, "proyecto.json"), meta)
    fx_presets = dict(PRESETS)
    if an is not None:
        from .fx import sugerir_para_genero

        fx_presets["auto"] = sugerir_para_genero(an.get("genero"))
    return dict(analisis=an, edicion=normalizar_edicion(ed) if ed else None, fx_presets=fx_presets,
                sugerencia=normalizar_edicion(sug) if sug else None,
                picos=pic,
                proyecto=project.leer_json(project.ruta(proj, "proyecto.json")))


def _montar(a):
    from .render import masterizar, render

    S, an = project.cargar(a["proyecto"])
    ed = a.get("edicion") or project.leer_json(project.ruta(a["proyecto"], "edicion.json"))
    out, info = render(S, an, ed)
    pico = float(np.abs(S["original"]).max())
    out = masterizar(out, pico, bool((ed.get("master") or {}).get("limiter", True)))
    if isinstance(info.get("niveles"), dict):
        info["niveles"]["pico_db"] = round(float(20 * np.log10(max(float(np.abs(out).max()), 1e-6))), 1)
    return out, info, an, pico


def cmd_render(a, prog):
    """Prepara la previsualización: un WAV de 16 bits en `salida` y los picos del resultado."""
    from .dsp import detectar_silencios, picos
    from .render import guardar_wav, vu_estereo

    out, info, an, pico = _montar(a)
    destino = a["salida"]
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    guardar_wav(destino, out, 16)
    info["picos"] = picos(out, 100, max(pico, 1e-6))
    info["vu"] = vu_estereo(out, 25)
    info["silencios"] = detectar_silencios(out)
    info["archivo"] = destino
    return info


def _escribir_salida(out, an, a, destino, titulo_sufijo=None, portada_modo=None):
    from .render import exportar

    et = dict(a.get("etiquetas") or {})
    if titulo_sufijo is not None:
        base_tit = et.get("title") or an.get("titulo") or ""
        et["title"] = f"{base_tit} ({titulo_sufijo})" if base_tit else titulo_sufijo
    fmt = a.get("formato", "mp3").lower()
    et["TBPM" if fmt == "mp3" else "BPM"] = str(int(round(an["bpm"])))
    if an.get("camelot"):
        et["TKEY" if fmt == "mp3" else "INITIALKEY"] = str(an["camelot"])
    if an.get("album"):
        et["album"] = str(an["album"])
    if an.get("genre"):
        et["genre"] = str(an["genre"])
    if an.get("date"):
        et["date"] = str(an["date"])
    portada = None
    modo = portada_modo if portada_modo is not None else a.get("portada", "marca")
    original = project.ruta(a["proyecto"], "pistas", "portada.jpg")
    if modo != "ninguna" and os.path.exists(original):
        portada = original
        if modo == "marca":
            from . import portada as pt

            portada = destino + ".portada.jpg"
            pt.con_marca(original, portada)
    try:
        exportar(out, destino, fmt, et, int(a.get("bits", 16)), int(a.get("kbps", 320)), portada)
    finally:
        if portada and portada != original and os.path.exists(portada):
            os.remove(portada)


def cmd_export(a, prog):
    prog.etapa("Creando el archivo", 0.0, 1.0)
    out, info, an, pico = _montar(a)
    prog.set(0.5)
    _escribir_salida(out, an, a, a["destino"])
    prog.set(1.0)
    info["archivo"] = a["destino"]
    return info


def cmd_export_pistas(a, prog):
    """Exporta una mezcla de pistas sueltas (solo voz, solo batería, bajo + batería…), sin montar el extended."""
    from .render import masterizar, mezclar_pistas

    prog.etapa("Creando el archivo", 0.0, 1.0)
    S, an = project.cargar(a["proyecto"])
    try:
        pico = float(np.abs(S["original"]).max())
        out = masterizar(mezclar_pistas(S, a.get("niveles") or {}), pico, True)
        prog.set(0.5)
        modo = a.get("portada", "marca")
        # la franja «EXTENDED» no tiene sentido en una pista suelta: se usa la portada tal cual
        _escribir_salida(out, an, a, a["destino"], portada_modo="igual" if modo == "marca" else modo)
    finally:
        project.soltar()  # no dejar ~500 MB de pistas en memoria ni datos viejos si luego se re-analiza
    prog.set(1.0)
    return dict(archivo=a["destino"], duracion_s=round(len(out) / SR, 3))


def cmd_export_pack(a, prog):
    """Exporta varias versiones de golpe (Extended, Quick Hitter, Instrumental, Acapela)."""
    import copy
    from .render import masterizar, render

    prog.etapa("Exportando paquete DJ", 0.0, 1.0)
    S, an = project.cargar(a["proyecto"])
    ed = a.get("edicion") or project.leer_json(project.ruta(a["proyecto"], "edicion.json"))
    pico = float(np.abs(S["original"]).max())
    lim = bool((ed.get("master") or {}).get("limiter", True))
    carpeta = a["carpeta"]
    os.makedirs(carpeta, exist_ok=True)
    fmt = a.get("formato", "mp3").lower()
    base = a.get("base_nombre") or an.get("titulo") or "Alargo"
    variantes = a.get("variantes") or ["extended", "quick_hitter", "acapela"]
    archivos = []
    n = max(1, len(variantes))
    et_labels = {"extended": "Extended", "quick_hitter": "Quick Hitter", "instrumental": "Instrumental", "acapela": "Acapela"}
    for idx, var in enumerate(variantes):
        etiqueta = et_labels.get(var, var)
        destino = os.path.join(carpeta, f"{base} ({etiqueta}).{fmt}")
        k = 2
        while os.path.exists(destino):
            destino = os.path.join(carpeta, f"{base} ({etiqueta}) ({k}).{fmt}")
            k += 1
        if var == "extended":
            audio_out, _ = render(S, an, ed)
            audio_out = masterizar(audio_out, pico, lim)
            pm = a.get("portada", "marca")
        elif var == "quick_hitter":
            ed_qh = copy.deepcopy(ed)
            ed_qh["cortes_salida"] = []
            qh = an.get("quick_hitter")
            t4 = 4 * an["grid"]["T"]
            r_s = float(ed_qh["song"]["start_s"])
            if not ed_qh["acapela"]["enabled"] and not ed_qh.get("outro", {}).get("enabled"):
                if ed_qh["acapela"]["start_s"] is not None:
                    ed_qh["acapela"]["enabled"] = True
                else:
                    ed_qh.setdefault("outro", {})["enabled"] = True
            fin = float(ed_qh["acapela"]["start_s"]) if (ed_qh["acapela"]["enabled"] and ed_qh["acapela"]["start_s"] is not None) else an["duracion_s"]
            ini = float(qh["ini_s"]) if (qh and float(qh["ini_s"]) > r_s + 2 * t4) else min(fin - 8.0, r_s + 16 * t4)
            cortes_cur = [c for c in (ed_qh.get("cortes") or []) if not (abs(c["ini_s"] - ini) < 0.6 and c["fin_s"] - c["ini_s"] > 4)]
            if ini > r_s + 1.0 and fin - ini > 4.0:
                cortes_cur.append({"ini_s": ini, "fin_s": fin})
            ed_qh["cortes"] = cortes_cur
            audio_out, _ = render(S, an, ed_qh)
            audio_out = masterizar(audio_out, pico, lim)
            pm = a.get("portada", "marca")
        elif var == "instrumental":
            audio_out = masterizar(S["inst"].copy(), pico, lim)
            pm = "igual" if a.get("portada", "marca") == "marca" else a.get("portada", "marca")
        elif var == "acapela":
            audio_out = masterizar(S["voz"].copy(), pico, lim)
            pm = "igual" if a.get("portada", "marca") == "marca" else a.get("portada", "marca")
        else:
            continue
        _escribir_salida(audio_out, an, a, destino, titulo_sufijo=etiqueta, portada_modo=pm)
        archivos.append(destino)
        prog.set((idx + 1) / n)
    return dict(archivos=archivos, carpeta=carpeta)


def cmd_picos_ventana(a, prog):
    """Picos de alta resolución de un tramo de la canción original (para el zoom de precisión)."""
    from .dsp import picos, picos_bandas

    S, an = project.cargar(a["proyecto"])
    dur = len(S["original"]) / SR
    pps = int(min(4000, max(100, a.get("pps", 1000))))
    ini = min(dur, max(0.0, float(a["ini_s"])))
    fin = min(dur, max(ini, float(a["fin_s"])))
    i0, i1 = int(ini * SR), int(fin * SR)
    esc = float(a.get("escala") or np.abs(S["original"]).max() or 1.0)
    return dict(ini=ini, fin=fin, pps=pps, original=picos(S["original"][i0:i1], pps, esc, ini), voz=picos(S["voz"][i0:i1], pps, esc, ini),
                inst=picos(S["inst"][i0:i1], pps, esc, ini), bandas=picos_bandas(S["original"][i0:i1], pps, ini))


def cmd_close(a, prog):
    project.soltar()
    return {}


COMANDOS = dict(ping=cmd_ping, models_status=cmd_models_status, models_download=cmd_models_download, analyze=cmd_analyze,
                open=cmd_open, picos_ventana=cmd_picos_ventana, render=cmd_render, export=cmd_export, export_pack=cmd_export_pack,
                export_pistas=cmd_export_pistas, close=cmd_close)


def atender(msg):
    rid = msg.get("id")
    prog = Progress(rid)
    try:
        f = COMANDOS.get(msg.get("cmd"))
        if f is None:
            raise ValueError("Orden desconocida: %s" % msg.get("cmd"))
        emit(dict(id=rid, event="result", data=f(msg.get("args") or {}, prog)))
    except Exception as e:  # noqa: BLE001
        traceback.print_exc()
        code = type(e).__name__
        emit(dict(id=rid, event="error", message=str(e) or code, code=code))


def servir():
    init_protocol()
    try:
        asegurar_ffmpeg_en_path()
    except Exception as e:  # noqa: BLE001
        print('ffmpeg no disponible:', e, file=sys.stderr)
    emit(dict(event="ready", version=__version__))
    for linea in sys.stdin:
        linea = linea.strip()
        if not linea:
            continue
        try:
            msg = json.loads(linea)
        except ValueError:
            continue
        if msg.get("cmd") == "quit":
            break
        atender(msg)
