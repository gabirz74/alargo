"""Pruebas del motor sin modelos: montaje con pistas sintéticas y protocolo JSON-lines."""
import json
import os
import subprocess
import sys
import tempfile
import unittest

import numpy as np
import soundfile as sf

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from alargo_engine import dsp, render  # noqa: E402
from alargo_engine.common import SR  # noqa: E402

BPM = 120.0
T = 60 / BPM
T4 = 4 * T


def sintetico(duracion=120.0):
    n = int(duracion * SR)
    t = np.arange(n) / SR
    drums = np.zeros(n, dtype=np.float32)
    for k in range(int(duracion / T)):
        i = int(k * T * SR)
        m = min(n - i, int(0.08 * SR))
        drums[i:i + m] += (np.exp(-np.arange(m) / (0.02 * SR)) * np.sin(2 * np.pi * 60 * np.arange(m) / SR)).astype(np.float32)
    bass = (0.2 * np.sin(2 * np.pi * 55 * t)).astype(np.float32)
    voz = (0.3 * np.sin(2 * np.pi * 440 * t) * (np.sin(2 * np.pi * t / T4 / 2) > 0)).astype(np.float32)
    st = lambda x: np.stack([x, x], 1)
    S = dict(drums=st(drums), bass=st(bass), other=st(0 * drums), voz=st(voz))
    S["inst"] = S["drums"] + S["bass"]
    S["original"] = S["inst"] + S["voz"]
    nb = int(duracion // T4)
    F = np.zeros((nb, 6))
    F[:, 1] = -20
    F[:, 2] = -10
    F[:, 4] = 1
    an = dict(grid=dict(T=T, t0=0.0), j0=0, n_bar=nb, F=F.tolist(), duracion_s=duracion, bpm=BPM)
    return S, an


def edicion(**cambios):
    base = dict(intro=dict(start_s=8 * T4, bars=8), song=dict(start_s=8 * T4 - 1.0), acapela=dict(enabled=True, start_s=20 * T4))
    return render.normalizar_edicion(render._mezclar_dict(base, cambios))


class Montaje(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.S, cls.an = sintetico()

    def test_estructura_y_duracion(self):
        out, info = render.render(self.S, self.an, edicion())
        seg = {s["tipo"]: s for s in info["segmentos"]}
        self.assertEqual(set(seg), {"intro", "cancion", "acapela"})
        # intro = 8 compases menos la anacrusa de 1 s (+1 compás si el ritmo puro queda corto)
        self.assertAlmostEqual(seg["intro"]["fin"], 8 * T4 - 1.0, delta=T4 + 0.1)
        self.assertAlmostEqual(len(out) / SR, info["duracion_s"], places=2)
        self.assertTrue(np.isfinite(out).all())

    def test_ritmo_continuo_en_la_union(self):
        # con la batería sola, el golpe siguiente a la unión intro->canción debe caer en la rejilla de tiempos
        from alargo_engine import fx
        ed = edicion(intro=dict(source="drums", level_match=False, auto_extra=False), fx=fx.PRESETS["ninguno"])
        S = dict(self.S, original=self.S["drums"], voz=0 * self.S["voz"])  # sin voz ni bajo: solo importa el pulso
        out, info = render.render(S, self.an, ed)
        u = info["uniones"][0]
        env = np.abs(out.mean(1))
        # golpes: máximos locales cada T segundos; medir desfase respecto a la unión
        ventana = env[int((u - 3) * SR):int((u + 3) * SR)]
        picos = [i for i in range(1, len(ventana) - 1) if ventana[i] > 0.5 * ventana.max() and ventana[i] >= ventana[i - 1] and ventana[i] > ventana[i + 1]]
        t = np.array(picos) / SR + (u - 3)
        fase = (t - u) % T
        fase = np.where(fase > T / 2, fase - T, fase)
        antes, despues = fase[t < u - 0.05], fase[t > u + 0.05]
        self.assertGreater(len(antes), 3)
        self.assertGreater(len(despues), 3)
        self.assertLess(abs(np.median(antes) - np.median(despues)), 0.002)  # el ritmo no se desplaza más de 2 ms

    def test_variantes(self):
        for cambio in (dict(intro=dict(loop_bars=2)), dict(intro=dict(source="drums_bass", bars=16)),
                       dict(acapela=dict(enabled=False)), dict(intro=dict(enabled=False)), dict(acapela=dict(bars=16)),
                       dict(crossfade_ms=0), dict(end_fade_ms=2000, acapela=dict(enabled=False))):
            out, info = render.render(self.S, self.an, edicion(**cambio))
            self.assertGreater(len(out), SR * 10, cambio)
            self.assertTrue(np.isfinite(out).all(), cambio)

    def test_errores_claros(self):
        with self.assertRaises(ValueError):
            render.render(self.S, self.an, edicion(song=dict(start_s=119.5), acapela=dict(enabled=False), intro=dict(enabled=False)))

    def test_masterizado_no_satura(self):
        out, _ = render.render(self.S, self.an, edicion())
        m = render.masterizar(out * 3, 1.0)
        self.assertLessEqual(float(np.abs(m).max()), 0.995)

    def test_exportar_formatos(self):
        out, _ = render.render(self.S, self.an, edicion())
        with tempfile.TemporaryDirectory() as d:
            for fmt in ("wav", "flac", "mp3"):
                p = os.path.join(d, "x." + fmt)
                render.exportar(out[: SR * 5], p, fmt, {"title": "T", "artist": "A"})
                self.assertGreater(os.path.getsize(p), 1000)
            x, sr = sf.read(os.path.join(d, "x.flac"))
            self.assertEqual(sr, SR)

    def test_picos(self):
        p = dsp.picos(self.S["original"], 100)
        self.assertEqual(p["n"], len(self.S["original"]) // (SR // 100))


class Protocolo(unittest.TestCase):
    def test_ping_y_modelos(self):
        env = dict(os.environ, PYTHONPATH=os.path.join(os.path.dirname(__file__), ".."), ALARGO_MODELS=tempfile.mkdtemp())
        p = subprocess.Popen([sys.executable, "-m", "alargo_engine"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env=env,
                             cwd=os.path.join(os.path.dirname(__file__), ".."))
        try:
            self.assertEqual(json.loads(p.stdout.readline())["event"], "ready")
            p.stdin.write(json.dumps(dict(id=1, cmd="ping")) + "\n")
            p.stdin.write(json.dumps(dict(id=2, cmd="models_status", args=dict(calidad="alta"))) + "\n")
            p.stdin.flush()
            r1 = json.loads(p.stdout.readline())
            r2 = json.loads(p.stdout.readline())
            self.assertEqual(r1["event"], "result")
            self.assertEqual(r2["data"]["faltan"], ["beat_this", "demucs", "roformer"])
        finally:
            p.stdin.write(json.dumps(dict(cmd="quit")) + "\n")
            p.stdin.flush()
            p.wait(timeout=10)


class Portada(unittest.TestCase):
    def test_extraer_marca_y_exportar(self):
        from PIL import Image

        from alargo_engine import portada
        from alargo_engine.common import ffmpeg_exe, run_ffmpeg

        with tempfile.TemporaryDirectory() as d:
            jpg = os.path.join(d, "c.jpg")
            Image.new("RGB", (600, 600), (200, 40, 40)).save(jpg)
            wav = os.path.join(d, "a.wav")
            sf.write(wav, np.zeros((SR, 2), dtype="float32"), SR)
            mp3 = os.path.join(d, "a.mp3")
            run_ffmpeg(["-i", wav, "-i", jpg, "-map", "0:a", "-map", "1:v", "-c:v", "copy", "-id3v2_version", "3", mp3])
            ext = os.path.join(d, "ext.jpg")
            self.assertTrue(portada.extraer(mp3, ext))
            self.assertFalse(portada.extraer(wav, os.path.join(d, "no.jpg")))   # sin portada
            marca = os.path.join(d, "marca.jpg")
            portada.con_marca(ext, marca)
            self.assertNotEqual(open(ext, "rb").read(), open(marca, "rb").read())
            im = Image.open(marca)
            self.assertLess(sum(im.getpixel((300, 590))), 150)                   # la franja inferior es oscura
            for fmt in ("mp3", "flac"):
                dest = os.path.join(d, "o." + fmt)
                render.exportar(np.zeros((SR, 2), dtype="float32"), dest, fmt, {"title": "t"}, portada=marca)
                r = subprocess.run([ffmpeg_exe(), "-i", dest], capture_output=True, text=True)
                self.assertIn("Video", r.stderr, fmt)


class Efectos(unittest.TestCase):
    def test_presets_y_cola(self):
        from alargo_engine import fx

        S, an = sintetico()
        sin = render.render(S, an, edicion(fx=fx.PRESETS["ninguno"]))[0]
        con, info = render.render(S, an, edicion(fx=fx.PRESETS["intenso"]))
        self.assertGreater(len(con), len(sin))             # eco y reverb alargan el final
        self.assertTrue(np.isfinite(con).all())
        self.assertGreater(info["cola_efectos_s"], 1.0)
        # Los presets DJ no apagan ni bajan el arranque de la intro para permitir mezclar encima desde el compás 1
        for nombre in ("suave", "club", "urbano", "organico", "intenso", "epico"):
            fi = fx.PRESETS[nombre]["intro"]
            self.assertFalse(fi["filtro"]["on"], nombre)
            self.assertFalse(fi["crescendo"]["on"], nombre)
        rms_ini_sin = float(np.sqrt(np.mean(sin[: 2 * SR] ** 2)))
        rms_ini_con = float(np.sqrt(np.mean(con[: 2 * SR] ** 2)))
        self.assertGreaterEqual(rms_ini_con, rms_ini_sin * 0.9)
        # Cuando el usuario activa explícitamente el filtro LP, sí oscurece los agudos iniciales
        con_lp, _ = render.render(S, an, edicion(fx=dict(intro=dict(filtro=dict(on=True, tipo="lp", desde_hz=450, compases=4)))))
        a = np.abs(np.fft.rfft(sin[SR:2 * SR, 0]))
        b = np.abs(np.fft.rfft(con_lp[SR:2 * SR, 0]))
        hf = slice(int(4000 * 1.0), int(12000 * 1.0))
        self.assertLessEqual(b[hf].sum(), a[hf].sum() + 1e-6)

    def test_sin_acapela_avisa(self):
        from alargo_engine import fx
        S, an = sintetico()
        # activa un efecto de salida explícitamente para que el motor avise de que no hay acapela
        ed = edicion(acapela=dict(enabled=False), fx=dict(salida=dict(reverb=dict(on=True))))
        _, info = render.render(S, an, ed)
        self.assertIn("fx_salida_sin_acapela", info["avisos"])


class Capas(unittest.TestCase):
    def test_trozo_de_otra_parte_y_capas(self):
        from alargo_engine import fx

        S, an = sintetico()
        base, _ = render.render(S, an, edicion(fx=fx.PRESETS["ninguno"]))
        # misma duración, pero el audio de la intro cambia si se toma de otro compás
        otro, info = render.render(S, an, edicion(fx=fx.PRESETS["ninguno"], intro=dict(fuente_s=24.0 + 8 * T4 - 8 * T4 + 2 * T4)))
        self.assertEqual(len(base), len(otro))
        capas, _ = render.render(S, an, edicion(fx=fx.PRESETS["ninguno"], intro=dict(capas=dict(on=True, bajo=dict(on=False), melodia=dict(on=False)))))
        self.assertEqual(len(base), len(capas))
        self.assertFalse(np.allclose(base[: SR * 4], capas[: SR * 4]))   # solo batería: no suena el bajo

    def test_efectos_nuevos(self):
        from alargo_engine import fx

        S, an = sintetico()
        todo = {**fx.PRESETS["ninguno"], "intro": {k: {**v, "on": True} for k, v in fx.PRESETS["ninguno"]["intro"].items()},
                "salida": {k: {**v, "on": True} for k, v in fx.PRESETS["ninguno"]["salida"].items()}}
        out, info = render.render(S, an, edicion(fx=todo))
        self.assertTrue(np.isfinite(out).all())
        self.assertIn("epico", fx.PRESETS)

    def test_melodias(self):
        from alargo_engine import dsp

        S, an = sintetico(120.0)
        res = dsp.candidatos_melodia(S["bass"] + S["other"], an["grid"], 0, an["n_bar"], np.asarray(an["F"]), 0)
        self.assertGreater(len(res), 0)
        self.assertIn("start_s", res[0])


class Independencia(unittest.TestCase):
    def test_entrada_lejos_del_bloque_no_acorta_la_intro(self):
        from alargo_engine import fx

        S, an = sintetico()
        ed = edicion(fx=fx.PRESETS["ninguno"], intro=dict(fuente_s=40.0), song=dict(start_s=6.0))   # entrada lejos de start_s
        _, info = render.render(S, an, ed)
        self.assertGreater(info["intro"]["duracion_s"], 8 * T4 - 1.0)

    def test_cortes(self):
        from alargo_engine import fx

        S, an = sintetico()
        base, i0 = render.render(S, an, edicion(fx=fx.PRESETS["ninguno"]))
        cort, i1 = render.render(S, an, edicion(fx=fx.PRESETS["ninguno"], cortes=[{"ini_s": 30.0, "fin_s": 36.0}]))
        self.assertAlmostEqual((len(base) - len(cort)) / SR, 6.0, delta=0.02)
        self.assertEqual(len(i1["cortes_s"]), 1)
        self.assertGreater(len([s for s in i1["segmentos"] if s["tipo"] == "cancion"]), 1)

    def test_enlace_solapar_y_cola(self):
        from alargo_engine import fx

        S, an = sintetico()
        a, _ = render.render(S, an, edicion(fx=fx.PRESETS["ninguno"]))
        b, _ = render.render(S, an, edicion(fx=fx.PRESETS["ninguno"], intro=dict(enlace=dict(tipo="solapar", ms=2000, cola=True))))
        self.assertEqual(len(a), len(b))
        self.assertFalse(np.allclose(a, b))
        self.assertTrue(np.isfinite(b).all())


class CortesResultado(unittest.TestCase):
    def test_cortes_de_salida(self):
        from alargo_engine import fx

        S, an = sintetico()
        base, i0 = render.render(S, an, edicion(fx=fx.PRESETS["ninguno"]))
        cort, i1 = render.render(S, an, edicion(fx=fx.PRESETS["ninguno"], cortes_salida=[{"ini_s": 2.0, "fin_s": 4.0}, {"ini_s": 30.0, "fin_s": 33.0}]))
        self.assertAlmostEqual((len(base) - len(cort)) / SR, 5.0, delta=0.03)
        self.assertEqual(len(i1["cortes_s"]), 2)
        self.assertAlmostEqual(i1["duracion_s"], i0["duracion_s"] - 5.0, delta=0.03)
        self.assertTrue(np.isfinite(cort).all())

    def test_picos_bandas_y_ventana(self):
        from alargo_engine import dsp

        S, an = sintetico()
        b = dsp.picos_bandas(S["original"][: SR * 5], 200, 1.0)
        self.assertEqual(set(b), {"bajos", "medios", "altos"})
        self.assertEqual(b["bajos"]["ini"], 1.0)


class Transicion(unittest.TestCase):
    def test_efectos_antes_de_la_acapela(self):
        from alargo_engine import fx

        S, an = sintetico()
        base, i0 = render.render(S, an, edicion(fx=fx.PRESETS["ninguno"]))
        tr = {**fx.PRESETS["ninguno"], "transicion": {k: {**v, "on": True} for k, v in fx.PRESETS["ninguno"]["transicion"].items()}}
        out, info = render.render(S, an, edicion(fx=tr))
        t_ac = [s for s in info["segmentos"] if s["tipo"] == "acapela"][0]["ini"]
        self.assertEqual(len(out) >= len(base), True)
        self.assertTrue(np.isfinite(out).all())
        i = int(t_ac * SR)
        antes = slice(i - SR, i)      # el último segundo antes de la acapela cambia...
        self.assertFalse(np.allclose(out[antes], base[antes]))
        lejos = slice(int((t_ac - 15) * SR), int((t_ac - 10) * SR))   # ...pero lo anterior no
        self.assertTrue(np.allclose(out[lejos], base[lejos]))

    def test_presets_con_transicion(self):
        from alargo_engine import fx

        for n in ("suave", "intenso", "epico"):
            self.assertTrue(any(v["on"] for v in fx.PRESETS[n]["transicion"].values()), n)
        self.assertFalse(any(v["on"] for v in fx.PRESETS["ninguno"]["transicion"].values()))

    def test_tonalidad_y_etiquetas_export(self):
        from alargo_engine import dsp
        import mutagen

        # Acorde sostenido de La menor (A4 + C5 + E5) -> Am / 8A
        t = np.linspace(0, 6.0, 6 * SR, endpoint=False)
        acorde = (0.3 * np.sin(2 * np.pi * 440.0 * t) + 0.25 * np.sin(2 * np.pi * 523.25 * t) + 0.25 * np.sin(2 * np.pi * 659.25 * t)).astype(np.float32)
        key, cam = dsp.detectar_tonalidad(np.stack([acorde, acorde], 1))
        self.assertEqual((key, cam), ("Am", "8A"))

        with tempfile.TemporaryDirectory() as d:
            mp3 = os.path.join(d, "out.mp3")
            flac = os.path.join(d, "out.flac")
            seg = np.stack([acorde[: SR * 2], acorde[: SR * 2]], 1)
            render.exportar(seg, mp3, "mp3", {"title": "Test", "TBPM": "120", "TKEY": "8A", "genre": "House", "album": "Singles"})
            render.exportar(seg, flac, "flac", {"title": "Test", "BPM": "120", "INITIALKEY": "8A", "genre": "House"})
            m1 = mutagen.File(mp3)
            m2 = mutagen.File(flac)
            self.assertIn("TKEY", m1.tags)
            self.assertEqual(str(m1.tags["TKEY"]), "8A")
            self.assertEqual(m2.tags.get("initialkey"), ["8A"])

    def test_outro_con_y_sin_acapela(self):
        from alargo_engine import fx

        S, an = sintetico(140.0)
        # Caso A: Acapela + cola reverb/eco + Outro con bucle
        out_a, info_a = render.render(
            S, an,
            edicion(
                fx=fx.PRESETS["epico"],
                outro=dict(enabled=True, bars=8, source="drums_bass", loop_bars=2, fade_out_ms=600.0),
            ),
        )
        segs_a = [s["tipo"] for s in info_a["segmentos"]]
        self.assertEqual(segs_a, ["intro", "cancion", "acapela", "outro"])
        self.assertEqual(info_a["outro"]["compases"], 8)
        self.assertAlmostEqual(info_a["outro"]["duracion_s"], 8 * T4, places=2)
        self.assertEqual(len(info_a["uniones"]), 3)
        self.assertTrue(np.isfinite(out_a).all())
        self.assertAlmostEqual(len(out_a) / SR, info_a["duracion_s"], places=2)

        # Caso B: Sin acapela + solo Outro instrumental (batería)
        out_b, info_b = render.render(
            S, an,
            edicion(
                fx=fx.PRESETS["ninguno"],
                acapela=dict(enabled=False),
                outro=dict(enabled=True, bars=4, source="drums", level_match=False, fade_out_ms=400.0),
            ),
        )
        segs_b = [s["tipo"] for s in info_b["segmentos"]]
        self.assertEqual(segs_b, ["intro", "cancion", "outro"])
        self.assertAlmostEqual(info_b["outro"]["duracion_s"], 4 * T4, places=2)
        seg_c = [s for s in info_b["segmentos"] if s["tipo"] == "cancion"][-1]
        seg_o = [s for s in info_b["segmentos"] if s["tipo"] == "outro"][0]
        self.assertAlmostEqual(seg_o["ini"], seg_c["fin"], places=3)
        self.assertTrue(np.isfinite(out_b).all())

    def test_quick_hitter_sugerencia_y_render(self):
        from alargo_engine import fx

        S, an = sintetico(140.0)
        n_bar = an["n_bar"]
        n = n_bar - 7
        Sm = np.eye(n)
        c_bar = 40
        d_bar = 4
        Sm[c_bar, 16] = 0.85
        Sm[16, c_bar] = 0.85
        activo = np.ones(n_bar, dtype=bool)
        qh = dsp.sugerir_quick_hitter(Sm, an["grid"], 0, n_bar, d_bar, c_bar, activo, fase_fin=0)
        self.assertIsNotNone(qh)
        self.assertAlmostEqual(qh["ini_s"], 24 * T4, places=3)
        self.assertAlmostEqual(qh["fin_s"], 40 * T4, places=3)
        self.assertEqual(qh["compases_cuerpo"], 20)

        # Render con Quick Hitter + Outro
        ed_full = edicion(intro=dict(start_s=d_bar * T4, bars=8), song=dict(start_s=d_bar * T4 - 0.5), acapela=dict(enabled=True, start_s=c_bar * T4, bars=8), outro=dict(enabled=True, bars=4), fx=fx.PRESETS["ninguno"])
        ed_qh = edicion(intro=dict(start_s=d_bar * T4, bars=8), song=dict(start_s=d_bar * T4 - 0.5), acapela=dict(enabled=True, start_s=c_bar * T4, bars=8), outro=dict(enabled=True, bars=4), cortes=[{"ini_s": qh["ini_s"], "fin_s": qh["fin_s"]}], fx=fx.PRESETS["ninguno"])
        _, info_full = render.render(S, an, ed_full)
        out_qh, info_qh = render.render(S, an, ed_qh)
        self.assertAlmostEqual(info_full["duracion_s"] - info_qh["duracion_s"], qh["ahorro_s"], delta=0.1)
        self.assertEqual([s["tipo"] for s in info_qh["segmentos"]], ["intro", "cancion", "acapela", "outro"])
        self.assertTrue(np.isfinite(out_qh).all())

    def test_samples_cc0_y_ping_pong(self):
        from alargo_engine import fx

        for nombre in ("crash.wav", "cymb_swell.wav", "snare_acustica.wav", "snare_club.wav", "bdrum.wav", "kick_club.wav"):
            smp = fx._sample(nombre)
            self.assertIsNotNone(smp, nombre)
            self.assertEqual(smp.shape[1], 2)
            self.assertGreater(float(np.abs(smp).max()), 0.1)

        # Impacto, platillo invertido, redoble y riser usando samples reales
        for y in (
            fx.impacto(0.5),
            fx.platillo_invertido(SR * 2, 0.4),
            fx.redoble(SR * 2, T, 4, 0.5),
            fx.ruido_riser(SR * 2, 0.05),
            fx.bombo_extra(SR * 2, T, 0.4),
        ):
            self.assertTrue(np.isfinite(y).all())
            self.assertGreater(float(np.abs(y).max()), 0.01)

        # Eco ping-pong: 1.er tap domina L, 2.º tap domina R
        imp = np.zeros((int(0.1 * SR), 2), dtype=np.float32)
        imp[int(0.02 * SR)] = [1.0, 1.0]
        wet = fx.eco(imp, 0.5, realim=0.6, cola_s=2.0, ping_pong=True)
        tap1 = wet[int(0.45 * SR): int(0.65 * SR)]
        tap2 = wet[int(0.95 * SR): int(1.15 * SR)]
        self.assertGreater(float(np.sqrt((tap1[:, 0] ** 2).mean())), float(np.sqrt((tap1[:, 1] ** 2).mean())) * 2.0)
        self.assertGreater(float(np.sqrt((tap2[:, 1] ** 2).mean())), float(np.sqrt((tap2[:, 0] ** 2).mean())) * 2.0)

    def test_intro_progresiva_dos_mitades(self):
        from alargo_engine import fx

        S, an = sintetico()
        # añadir señal clara en melodía ("other") para distinguir 1.ª vs 2.ª mitad
        t = np.arange(len(S["drums"])) / SR
        mel = (0.25 * np.sin(2 * np.pi * 660 * t)).astype(np.float32)
        S["other"] = np.stack([mel, mel], 1)
        S["inst"] = S["drums"] + S["bass"] + S["other"]
        S["original"] = S["inst"] + S["voz"]

        ed_base = edicion(intro=dict(source="inst", bars=8, level_match=False, auto_extra=False), song=dict(start_s=8 * T4), fx=fx.PRESETS["ninguno"])
        ed_drums = edicion(intro=dict(source="drums", bars=8, level_match=False, auto_extra=False), song=dict(start_s=8 * T4), fx=fx.PRESETS["ninguno"])
        ed_prog = edicion(intro=dict(source="inst", bars=8, level_match=False, auto_extra=False, progresiva=dict(on=True, primera="drums")), song=dict(start_s=8 * T4), fx=fx.PRESETS["ninguno"])

        out_full, _ = render.render(S, an, ed_base)
        out_dr, _ = render.render(S, an, ed_drums)
        out_pr, _ = render.render(S, an, ed_prog)

        self.assertEqual(len(out_full), len(out_pr))
        m_1 = slice(int(0.5 * T4 * SR), int(3.5 * T4 * SR))   # 1.ª mitad = solo batería
        m_2 = slice(int(4.5 * T4 * SR), int(7.5 * T4 * SR))   # 2.ª mitad = instrumental completo
        self.assertTrue(np.allclose(out_pr[m_1], out_dr[m_1], atol=1e-4))
        self.assertTrue(np.allclose(out_pr[m_2], out_full[m_2], atol=1e-4))

        for modo in ("drums_bass", "filtro"):
            out_m, _ = render.render(S, an, edicion(intro=dict(source="inst", bars=8, progresiva=dict(on=True, primera=modo)), song=dict(start_s=8 * T4), fx=fx.PRESETS["ninguno"]))
            self.assertEqual(len(out_m), len(out_pr))
            self.assertTrue(np.isfinite(out_m).all())

    def test_niveles_vu_y_export_pack(self):
        import base64
        import mutagen
        from alargo_engine import fx, project, server

        S, an = sintetico(140.0)
        an["camelot"] = "8A"
        an["key"] = "Am"
        ed = edicion(intro=dict(bars=8), acapela=dict(enabled=True, start_s=40 * T4), outro=dict(enabled=True, bars=4), fx=fx.PRESETS["ninguno"])
        out, info = render.render(S, an, ed)
        out = render.masterizar(out, float(np.abs(S["original"]).max()), True)

        niv = info["niveles"]
        self.assertIsNotNone(niv["lufs_cancion"])
        self.assertIsNotNone(niv["lufs_intro"])
        self.assertIsNotNone(niv["dif_intro_db"])
        pico_master_db = round(float(20 * np.log10(max(float(np.abs(out).max()), 1e-6))), 1)
        self.assertLessEqual(pico_master_db, 0.0)

        vu = render.vu_estereo(out, 25)
        self.assertGreater(vu["n"], 100)
        raw = np.frombuffer(base64.b64decode(vu["datos"]), dtype=np.int8)
        self.assertEqual(len(raw), vu["n"] * 2)
        self.assertTrue((raw <= 0).all() and (raw >= -96).all())

        with tempfile.TemporaryDirectory() as d:
            proj = os.path.join(d, "proj")
            dest = os.path.join(d, "pack")
            os.makedirs(proj)
            for k, v in S.items():
                project.guardar_pista(proj, k, v)
            project.escribir_json(project.ruta(proj, "analisis.json"), an)
            project.escribir_json(project.ruta(proj, "edicion.json"), ed)
            res = server.cmd_export_pack(
                dict(
                    proyecto=proj,
                    edicion=ed,
                    carpeta=dest,
                    base_nombre="Mi Tema",
                    variantes=["extended", "quick_hitter", "instrumental", "acapela"],
                    formato="mp3",
                    kbps=192,
                    etiquetas={"title": "Mi Tema", "artist": "DJ Test"},
                    portada="ninguna",
                ),
                type("P", (), {"etapa": lambda *_: None, "set": lambda *_: None})(),
            )
            self.assertEqual(len(res["archivos"]), 4)
            nombres = sorted(os.path.basename(f) for f in res["archivos"])
            self.assertEqual(nombres, ["Mi Tema (Acapela).mp3", "Mi Tema (Extended).mp3", "Mi Tema (Instrumental).mp3", "Mi Tema (Quick Hitter).mp3"])
            m = mutagen.File(os.path.join(dest, "Mi Tema (Instrumental).mp3"))
            self.assertEqual(str(m.tags["TKEY"]), "8A")

    def test_cargar_sanitiza_nan_y_wav_valido(self):
        from alargo_engine import separate
        with tempfile.TemporaryDirectory() as d:
            malo = os.path.join(d, "nan.wav")
            bueno = os.path.join(d, "ok.wav")
            datos = np.zeros((SR, 2), dtype=np.float32)
            datos[100, 0] = np.nan
            datos[200, 1] = np.inf
            sf.write(malo, datos, SR, subtype="FLOAT")
            sf.write(bueno, np.zeros((SR, 2), dtype=np.float32), SR, subtype="FLOAT")
            self.assertFalse(separate._wav_valido(malo))
            self.assertTrue(separate._wav_valido(bueno))
            y = dsp.cargar(malo)
            self.assertTrue(np.isfinite(y).all())

    def test_separar_devuelve_todas_las_pistas_y_reintenta_fp32(self):
        from alargo_engine import common, separate

        with tempfile.TemporaryDirectory() as d:
            wav_in = os.path.join(d, "original.wav")
            sf.write(wav_in, np.zeros((SR, 2), dtype=np.float32), SR)
            llamadas = []

            class FakeSep:
                def __init__(self, out_dir, autocast=False):
                    self.output_dir = out_dir
                    self.use_autocast = autocast
                    self.torch_device = "cuda"

                def load_model(self, modelo):
                    self.modelo = modelo

                def separate(self, _wav, nombres):
                    llamadas.append((self.modelo, self.use_autocast))
                    if self.use_autocast and self.modelo == separate.ROFORMER and llamadas.count((separate.ROFORMER, True)) == 1:
                        raise RuntimeError("Audio data must contain only finite values")
                    for v in nombres.values():
                        sf.write(os.path.join(self.output_dir, v + ".wav"), np.zeros((SR, 2), dtype=np.float32), SR)

            orig_sep = separate._separador
            separate._separador = lambda out_dir, autocast=None, batch=None: FakeSep(out_dir, True if autocast is None else autocast)
            try:
                prog = common.Progress(1)
                res = separate.separar(wav_in, os.path.join(d, "work"), "alta", prog)
            finally:
                separate._separador = orig_sep

            self.assertEqual(set(res.keys()), {"drums", "bass", "other", "voz_demucs", "voz_roformer", "inst_roformer"})
            self.assertTrue(all(os.path.exists(p) for p in res.values()))
            self.assertIn((separate.ROFORMER, True), llamadas)
            self.assertIn((separate.ROFORMER, False), llamadas)
            self.assertEqual(json.loads(json.dumps(common._limpiar_json({"x": float("nan"), "y": 1.5}), allow_nan=False)), {"x": None, "y": 1.5})

    def test_capas_desplazadas_sin_error_tamano(self):
        S, an = sintetico(80.0)
        ed = {
            "intro": {
                "enabled": True,
                "bars": 4,
                "start_s": 8 * T4,
                "fuente_s": 2 * T4,
                "capas": {
                    "on": True,
                    "bateria": {"on": True, "desde_s": 2 * T4, "nivel_db": 0.0},
                    "bajo": {"on": True, "desde_s": 4 * T4 + 0.000011, "nivel_db": 0.0},
                    "melodia": {"on": False, "desde_s": None, "nivel_db": 0.0},
                    "voz": {"on": False, "desde_s": None, "nivel_db": -6.0, "efecto": False},
                },
            },
            "song": {"start_s": 8 * T4},
            "acapela": {"enabled": False},
        }
        out, info = render.render(S, an, ed)
        self.assertGreater(len(out), SR)

    def test_analizar_respeta_titulo_y_artista_fijos(self):
        from alargo_engine import analysis, common

        S, _ = sintetico(60.0)
        with tempfile.TemporaryDirectory() as d:
            pistas = {}
            for k, name in (("drums", "drums"), ("bass", "bass"), ("other", "other"), ("voz", "voz_demucs")):
                p = os.path.join(d, f"{name}.wav")
                sf.write(p, S[k], SR)
                pistas[name] = p
            orig_wav = os.path.join(d, "_fuente.wav")
            sf.write(orig_wav, S["original"], SR)
            orig_beats = analysis._beats
            beats = np.arange(0.0, 60.0, T)
            analysis._beats = lambda _arr: (beats, beats[::4])
            try:
                res = analysis.analizar(
                    os.path.join(d, "proj"),
                    orig_wav,
                    "rapida",
                    common.Progress(1),
                    pistas_listas=pistas,
                    titulo_fijo="Mi Canción",
                    artista_fijo="DJ Prueba",
                )
            finally:
                analysis._beats = orig_beats
            self.assertEqual(res["proyecto"]["titulo"], "Mi Canción")
            self.assertEqual(res["proyecto"]["artista"], "DJ Prueba")
            self.assertEqual(res["analisis"]["titulo"], "Mi Canción")
            self.assertEqual(res["analisis"]["artista"], "DJ Prueba")


class RegresionesV204(unittest.TestCase):
    def test_solapar_con_bateria_intro_fx(self):
        S, an = sintetico(60.0)
        ed = edicion(
            intro=dict(join="solapar", cola_s=2.0),
            fx=dict(intro=dict(bateria=dict(on=True, nivel_db=3.0))),
        )
        out, info = render.render(S, an, ed)
        self.assertGreater(len(out), SR)
        self.assertGreater(info["duracion_s"], 10.0)

    def test_corte_intro_corta_y_eco_sobre_silencio_y_grid_shift(self):
        S, an = sintetico(60.0)
        ed = edicion(
            grid=dict(shift_s=0.05),
            intro=dict(bars=1, start_s=2 * T4, extra_pre=0, extra_post=0, join="corte"),
            song=dict(start_s=2 * T4),
            acapela=dict(enabled=True, start_s=20 * T4, bars=4),
            fx=dict(
                intro=dict(corte=dict(on=True, tiempos=2)),
                transicion=dict(
                    silencio=dict(on=True, tiempos=1),
                    eco=dict(on=True, division=0.5, mezcla_db=-3.0, ping_pong=True),
                ),
            ),
        )
        out, info = render.render(S, an, ed)
        self.assertGreater(len(out), SR)
        ac_seg = next(s for s in info["segmentos"] if s["tipo"] == "acapela")
        i_ac = int(ac_seg["ini"] * SR)
        self.assertGreater(float(np.abs(out[max(0, i_ac - int(0.08 * SR)) : i_ac + int(0.3 * SR)]).max()), 0.005)

    def test_outro_reverb_con_cola_corta_y_cortes_salida(self):
        S, an = sintetico(60.0)
        ed = edicion(
            intro=dict(enabled=False, start_s=2 * T4),
            song=dict(start_s=2 * T4),
            acapela=dict(enabled=True, start_s=27 * T4, bars=2),
            cortes_salida=[{"ini_s": 2.0, "fin_s": 4.0}],
            fx=dict(salida=dict(reverb=dict(on=True, seg=3.0, mezcla=0.5))),
        )
        out, info = render.render(S, an, ed)
        self.assertGreater(len(out), SR)
        self.assertEqual(len(info["cortes_s"]), 1)

    def test_instrumental_silencio_y_picos_en_el_borde(self):
        sil = np.zeros((SR * 4, 2), dtype=np.float32)
        self.assertEqual(dsp.entradas_voz(sil), [])
        self.assertEqual(dsp.lag_entre(sil, sil), 0)
        S, _ = sintetico(12.0)
        p = dsp.picos(S["original"][int(12.0 * SR) :], 100, 1.0, 12.0)
        self.assertEqual(p["n"], 0)
        pb = dsp.picos_bandas(S["original"][int(12.0 * SR) :], 100, 12.0)
        self.assertEqual(pb["bajos"]["n"], 0)

    def test_export_pack_quick_hitter_con_cortes_salida_e_intro_movida(self):
        from unittest import mock
        from alargo_engine import common, server

        S, an = sintetico(80.0)
        an["quick_hitter"] = {"ini_s": 12 * T4, "fin_s": 28 * T4, "compases_cuerpo": 12, "ahorro_s": 32.0}
        an["titulo"] = "QH"
        an["artista"] = "DJ"
        ed = edicion(
            intro=dict(enabled=True, start_s=18 * T4, bars=4),
            song=dict(start_s=18 * T4),
            acapela=dict(enabled=True, start_s=32 * T4, bars=4),
            cortes_salida=[{"ini_s": 5.0, "fin_s": 7.0}],
        )
        with tempfile.TemporaryDirectory() as d:
            carpeta_sal = os.path.join(d, "sal")
            with mock.patch("alargo_engine.project.cargar", return_value=(S, an)):
                res = server.cmd_export_pack(
                    {
                        "proyecto": d,
                        "edicion": ed,
                        "carpeta": carpeta_sal,
                        "formato": "wav",
                        "base_nombre": "QH",
                        "variantes": ["quick_hitter"],
                    },
                    common.Progress(1),
                )
                self.assertEqual(len(res["archivos"]), 1)
                self.assertTrue(os.path.exists(res["archivos"][0]))

                pv = server.cmd_picos_ventana({"proyecto": d, "ini_s": 90.0, "fin_s": 95.0, "pps": 1000, "escala": 1.0}, common.Progress(2))
                self.assertEqual(pv["original"]["n"], 0)





class ConflictosV210(unittest.TestCase):
    def test_efectos_que_se_pisan_quedan_solo_uno(self):
        ed = render.normalizar_edicion({})
        for k in ("corte", "freno", "tartamudeo"):
            ed["fx"]["intro"][k]["on"] = True
        for k in ("silencio", "freno", "tartamudeo"):
            ed["fx"]["transicion"][k]["on"] = True
        ed["fx"]["salida"]["corte_ritmico"]["on"] = True
        ed["fx"]["salida"]["freno"]["on"] = True
        ed = render.normalizar_edicion(ed)
        self.assertEqual([k for k in ("corte", "freno", "tartamudeo") if ed["fx"]["intro"][k]["on"]], ["corte"])
        self.assertEqual([k for k in ("silencio", "freno", "tartamudeo") if ed["fx"]["transicion"][k]["on"]], ["silencio"])
        self.assertFalse(ed["fx"]["salida"]["freno"]["on"])

    def test_solapar_apaga_silencio_y_freno_de_intro(self):
        ed = render.normalizar_edicion({})
        ed["intro"]["enlace"]["tipo"] = "solapar"
        ed["fx"]["intro"]["corte"]["on"] = True
        ed["fx"]["intro"]["freno"]["on"] = True
        ed = render.normalizar_edicion(ed)
        self.assertFalse(ed["fx"]["intro"]["corte"]["on"])
        self.assertFalse(ed["fx"]["intro"]["freno"]["on"])

    def test_capas_sin_ninguna_capa_se_desactivan(self):
        ed = render.normalizar_edicion({})
        ed["intro"]["capas"]["on"] = True
        for k in ("bateria", "bajo", "melodia", "voz"):
            ed["intro"]["capas"][k]["on"] = False
        self.assertFalse(render.normalizar_edicion(ed)["intro"]["capas"]["on"])


class MejorasV230(unittest.TestCase):
    def test_detectar_genero_y_tag_id3(self):
        S, an = sintetico(40.0)
        # 120 BPM con bombo en cada tiempo -> club/house
        gen = dsp.detectar_genero(S, an["grid"])
        self.assertEqual(gen["clave"], "club")
        self.assertEqual(gen["preset_fx"], "club")
        for campo in ("clave", "etiqueta", "etiqueta_en", "preset_fx", "energia", "confianza"):
            self.assertIn(campo, gen)

        # Con sinte brillante agudo + pegada -> edm
        t = np.arange(len(S["original"]), dtype=np.float32) / SR
        S_edm = dict(S)
        sinte = (0.35 * np.sin(2 * np.pi * 3800 * t)).astype(np.float32)
        S_edm["other"] = np.stack([sinte, sinte], 1)
        S_edm["original"] = S["drums"] + S["bass"] + S_edm["other"]
        gen_edm = dsp.detectar_genero(S_edm, dict(T=60.0 / 128.0, t0=0.0))
        self.assertEqual(gen_edm["clave"], "edm")

        # 96 BPM + tag ID3 Reggaeton -> urbano
        grid_urb = dict(T=60.0 / 96.0, t0=0.0)
        gen_reg = dsp.detectar_genero(S, grid_urb, tag_genre="Reggaeton / Latin")
        self.assertEqual(gen_reg["clave"], "reggaeton")
        self.assertEqual(gen_reg["preset_fx"], "urbano")

        # Tag Rock/Indie -> organico
        gen_ac = dsp.detectar_genero(S, dict(T=60.0 / 116.0, t0=0.0), tag_genre="Acoustic Rock")
        self.assertEqual(gen_ac["clave"], "acustico")
        self.assertEqual(gen_ac["preset_fx"], "organico")

    def test_fx_nuevos_y_tonalidad(self):
        from alargo_engine import fx

        self.assertAlmostEqual(fx.tonica_hz("Am"), 55.0, places=2)
        f_hi = fx.tonica_hz("C", octava_grave=False)
        self.assertTrue(220.0 <= f_hi <= 440.0)

        t = np.arange(SR, dtype=np.float32) / SR
        v = np.stack([0.3 * np.sin(2 * np.pi * 440 * t)] * 2, 1).astype(np.float32)
        rev = fx.voz_reversa(v, pico=0.4, dur_s=0.8)
        self.assertEqual(rev.shape, (int(round(0.8 * SR)), 2))
        self.assertGreater(float(np.abs(rev[-2000:]).max()), float(np.abs(rev[:2000]).max()))
        self.assertEqual(float(np.abs(fx.voz_reversa(np.zeros_like(v))).max()), 0.0)

        w_in, w_cola = fx.washout(v, 0.5, division=0.5, mezcla_db=-6)
        self.assertEqual(w_in.shape, v.shape)
        self.assertGreater(len(w_cola), 0)
        self.assertGreater(float(np.abs(w_cola).max()), 1e-4)

        sp = fx.spinback(v)
        self.assertEqual(sp.shape, v.shape)
        self.assertTrue(np.all(np.isfinite(sp)))

        dl = fx.downlifter(int(1.2 * SR), 0.35, tonica=55.0)
        self.assertEqual(dl.shape, (int(1.2 * SR), 2))
        self.assertGreater(float(np.abs(dl).max()), 0.05)

        inst = np.ones((SR, 2), dtype=np.float32) * 0.5
        voz_mitad = np.zeros((SR, 2), dtype=np.float32)
        voz_mitad[: SR // 2] = 0.4
        ducked = fx.duck_por_voz(inst, voz_mitad, reduccion_db=-6.0)
        self.assertLess(float(np.abs(ducked[SR // 4]).mean()), float(np.abs(ducked[3 * SR // 4]).mean()))

        swept = fx.barrido_filtro(v, 350.0, 8000.0, "lp", q=1.8)
        self.assertEqual(swept.shape, v.shape)
        self.assertTrue(np.all(np.isfinite(swept)))

    def test_sugerir_para_genero_spinback_conflictos_y_render(self):
        from alargo_engine import fx

        suave_club = fx.sugerir_para_genero({"preset_fx": "club", "energia": 0.2})
        self.assertEqual(suave_club["preset"], "club")
        self.assertLess(suave_club["intro"]["impacto"]["nivel_db"], fx.PRESETS["club"]["intro"]["impacto"]["nivel_db"])

        # Conflictos con spinback
        ed_conf = render.normalizar_edicion({})
        ed_conf["intro"]["enlace"]["tipo"] = "solapar"
        ed_conf["fx"]["intro"]["spinback"]["on"] = True
        self.assertFalse(render.normalizar_edicion(ed_conf)["fx"]["intro"]["spinback"]["on"])

        ed_sp = render.normalizar_edicion({})
        ed_sp["fx"]["intro"]["corte"]["on"] = True
        ed_sp["fx"]["intro"]["spinback"]["on"] = True
        ed_sp["fx"]["transicion"]["freno"]["on"] = True
        ed_sp["fx"]["transicion"]["spinback"]["on"] = True
        ed_sp["fx"]["salida"]["corte_ritmico"]["on"] = True
        ed_sp["fx"]["salida"]["spinback"]["on"] = True
        res = render.normalizar_edicion(ed_sp)
        self.assertFalse(res["fx"]["intro"]["spinback"]["on"])
        self.assertFalse(res["fx"]["transicion"]["spinback"]["on"])
        self.assertFalse(res["fx"]["salida"]["spinback"]["on"])

        # Render completo con los FX nuevos activos + spinback en zonas limpias
        S, an = sintetico(80.0)
        an["key"], an["camelot"] = "Am", "8A"
        ed = edicion(
            fx=dict(
                preset="club",
                intro=dict(
                    voz_reversa=dict(on=True, nivel_db=-6),
                    downlifter=dict(on=True, compases=2, nivel_db=-12),
                    spinback=dict(on=True, tiempos=1),
                ),
                transicion=dict(
                    washout=dict(on=True, compases=2, nivel_db=-6),
                    voz_reversa=dict(on=True, nivel_db=-6),
                    downlifter=dict(on=True, compases=1, nivel_db=-12),
                    spinback=dict(on=True, tiempos=1),
                ),
                salida=dict(
                    eco=dict(on=True, division=0.75, mezcla_db=-8, ping_pong=True),
                    reverb=dict(on=True, seg=2.0, mezcla=0.3),
                    spinback=dict(on=True, tiempos=1),
                ),
            )
        )
        out, info = render.render(S, an, ed)
        self.assertGreater(len(out), SR * 10)
        self.assertTrue(np.all(np.isfinite(out)))
        self.assertEqual([s["tipo"] for s in info["segmentos"]], ["intro", "cancion", "acapela"])

    def test_server_open_backfill_genero_y_preset_auto(self):
        from unittest import mock
        from alargo_engine import common, project, server

        S, an = sintetico(60.0)
        an["key"], an["camelot"] = "Am", "8A"
        an["quick_hitter"] = None
        an["activo"] = [True] * an["n_bar"]
        an["genre"] = "House Club"
        with tempfile.TemporaryDirectory() as d:
            project.escribir_json(project.ruta(d, "proyecto.json"), {"id": "p1", "titulo": "Club", "artista": "DJ"})
            project.escribir_json(project.ruta(d, "analisis.json"), an)
            project.escribir_json(project.ruta(d, "edicion.json"), edicion())
            project.escribir_json(project.ruta(d, "sugerencia.json"), edicion())
            project.escribir_json(project.ruta(d, "picos.json"), {"pps": 100, "n": 0, "escala": 1.0, "bandas": {}})
            with mock.patch("alargo_engine.project.cargar", return_value=(S, dict(an))):
                res = server.cmd_open({"proyecto": d}, common.Progress(1))
            self.assertIn("genero", res["analisis"])
            self.assertEqual(res["analisis"]["genero"]["clave"], "club")
            self.assertEqual(res["proyecto"]["genero_clave"], "club")
            self.assertIn("auto", res["fx_presets"])
            self.assertEqual(res["fx_presets"]["auto"]["preset"], "club")


if __name__ == "__main__":
    unittest.main()


class PistasSueltasV240(unittest.TestCase):
    def _pistas(self):
        def cte(v):
            return np.full((SR, 2), v, dtype=np.float32)

        return dict(original=cte(0.5), voz=cte(0.2), drums=cte(0.1), bass=cte(0.05), other=cte(0.02), inst=cte(0.3))

    def test_solo_las_elegidas(self):
        S = self._pistas()
        out = render.mezclar_pistas(S, {"drums": 0.0, "bass": 0.0, "voz": None})
        self.assertAlmostEqual(float(out[0, 0]), 0.15, places=5)

    def test_tres_instrumentos_al_mismo_nivel_usan_la_instrumental(self):
        S = self._pistas()
        out = render.mezclar_pistas(S, {"drums": 0.0, "bass": 0.0, "other": 0.0})
        self.assertAlmostEqual(float(out[0, 0]), 0.3, places=5)
        distinto = render.mezclar_pistas(S, {"drums": -6.0, "bass": 0.0, "other": 0.0})
        self.assertAlmostEqual(float(distinto[0, 0]), 0.1 * 10 ** (-6 / 20) + 0.07, places=4)

    def test_sin_ninguna_pista_da_error_claro(self):
        with self.assertRaises(ValueError):
            render.mezclar_pistas(self._pistas(), {})

    def test_no_modifica_las_pistas_originales(self):
        S = self._pistas()
        render.masterizar(render.mezclar_pistas(S, {"voz": 6.0}), 0.5, True)
        self.assertAlmostEqual(float(S["voz"][0, 0]), 0.2, places=6)
