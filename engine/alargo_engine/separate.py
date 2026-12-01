"""Separación de pistas con modelos locales (audio-separator): BS-Roformer (voz) y Demucs (batería, bajo, resto)."""
import gc
import os
import sys

from .common import models_dir

ROFORMER = "model_bs_roformer_ep_317_sdr_12.9755.ckpt"
DEMUCS = "htdemucs.yaml"
BEAT_THIS_URL = "https://cloud.cp.jku.at/public.php/dav/files/7ik4RrBKTS273gp/final0.ckpt"
BEAT_THIS_FILE = "beat_this-final0.ckpt"

# nombre -> (archivos que deben existir, tamaño aproximado en MB)
MODELOS = {
    "beat_this": ([BEAT_THIS_FILE], 78),
    "demucs": (["htdemucs.yaml", "955717e8-8726e21a.th"], 85),
    "roformer": ([ROFORMER, ROFORMER.replace(".ckpt", ".yaml")], 610),
}


def estado_modelos():
    d = models_dir()
    out = {}
    for nombre, (archivos, mb) in MODELOS.items():
        out[nombre] = dict(listo=all(os.path.exists(os.path.join(d, a)) for a in archivos), mb=mb)
    return out


def modelos_necesarios(calidad):
    return ["beat_this", "demucs"] + (["roformer"] if calidad == "alta" else [])


_prog = None
_barras = {"n": 1, "i": 0}


class _Nulo:
    def write(self, _):
        return 0

    def flush(self):
        pass


_DEVNULL = _Nulo()


def instalar_progreso(prog):
    """Convierte las barras tqdm de las librerías (separación, descargas) en avances del protocolo."""
    global _prog
    _prog = prog
    import tqdm.std as std

    if getattr(std.tqdm, "_alargo", False):
        return
    original_update = std.tqdm.update
    original_init = std.tqdm.__init__

    def init(self, *a, **kw):
        kw["file"] = _DEVNULL
        original_init(self, *a, **kw)
        try:
            if self.total and self.total > 1:
                _barras["i"] += 1
        except Exception:
            pass

    def update(self, n=1):
        r = original_update(self, n)
        try:
            if _prog is not None and self.total and self.total > 1:
                n = max(1, _barras["n"])
                i = min(max(1, _barras["i"]), n)
                _prog.set(((i - 1) + min(1.0, self.n / self.total)) / n)
        except Exception:
            pass
        return r

    std.tqdm.__init__ = init
    std.tqdm.update = update
    std.tqdm._alargo = True


def _dispositivo_gpu():
    import torch

    if torch.cuda.is_available():
        return "cuda"
    if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
        return "mps"
    return "cpu"


def _cuda_soporta_fp16():
    """Las GTX 10xx/16xx (ej. 1660 Super, Turing 7.5 sin Tensor Cores FP16 estables) producen NaN con autocast FP16."""
    import torch

    if not torch.cuda.is_available():
        return False
    try:
        major, _ = torch.cuda.get_device_capability(0)
        nombre = (torch.cuda.get_device_name(0) or "").upper()
        if "GTX" in nombre or major < 8:
            return False
        return True
    except Exception:
        return False


def info_dispositivo():
    """Devuelve el backend real que usará PyTorch en tiempo de ejecución."""
    try:
        import torch

        dev = _dispositivo_gpu()
        gpu = torch.cuda.get_device_name(0) if dev == "cuda" else None
        fp16 = _cuda_soporta_fp16() if dev == "cuda" else False
        return dict(dispositivo=dev, gpu=gpu, fp16=fp16)
    except Exception:
        return dict(dispositivo="cpu", gpu=None, fp16=False)


def _separador(dir_salida, autocast=None, batch=None):
    import torch
    from audio_separator.separator import Separator

    dev = _dispositivo_gpu()
    if dev == "cuda":
        try:
            torch.backends.cudnn.benchmark = True
        except Exception:
            pass
    usar_autocast = (_cuda_soporta_fp16() if autocast is None else bool(autocast)) if dev == "cuda" else False
    # Ajustar batch en GPUs con <= 6.5 GB de VRAM (ej. GTX 1660 Super) para evitar OOM.
    if batch is None:
        batch = 4 if dev in ("cuda", "mps") else 1
        if dev == "cuda":
            try:
                vram_gb = torch.cuda.get_device_properties(0).total_memory / (1024 ** 3)
                if vram_gb <= 4.5:
                    batch = 1
                elif vram_gb <= 6.5:
                    batch = 2
            except Exception:
                pass
    sep = Separator(
        output_dir=dir_salida,
        output_format="WAV",
        normalization_threshold=1.0,
        use_soundfile=True,
        model_file_dir=models_dir(),
        log_level=40,
        use_autocast=usar_autocast,
        demucs_params={"segment_size": "Default", "shifts": 0, "overlap": 0.25, "segments_enabled": True},
        mdxc_params={"segment_size": 256, "override_model_segment_size": False, "batch_size": batch, "overlap": 2, "pitch_shift": 0},
    )
    print(f"[alargo] separator device={getattr(sep, 'torch_device', dev)} autocast={usar_autocast} batch={batch}", file=sys.stderr, flush=True)
    return sep


def _liberar_gpu(sep=None):
    try:
        if sep is not None:
            del sep
        gc.collect()
        import torch

        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        elif hasattr(torch, "mps") and hasattr(torch.mps, "empty_cache"):
            torch.mps.empty_cache()
    except Exception:
        pass


def _wav_valido(ruta):
    import numpy as np
    import soundfile as sf

    y, _ = sf.read(ruta, dtype="float32")
    return bool(y.size > 0 and np.isfinite(y).all())


def descargar_beat_this(prog=None):
    import urllib.request

    destino = os.path.join(models_dir(), BEAT_THIS_FILE)
    if os.path.exists(destino):
        return destino
    tmp = destino + ".part"
    with urllib.request.urlopen(BEAT_THIS_URL, timeout=60) as r, open(tmp, "wb") as f:
        total = int(r.headers.get("Content-Length") or 0)
        hecho = 0
        while True:
            b = r.read(1 << 20)
            if not b:
                break
            f.write(b)
            hecho += len(b)
            if prog and total:
                prog.set(hecho / total)
    os.replace(tmp, destino)
    return destino


def descargar_modelo(nombre, prog):
    """Descarga un modelo (si falta). Para los de audio-separator basta cargarlo: él los baja a `models_dir()`."""
    if nombre == "beat_this":
        descargar_beat_this(prog)
        return
    instalar_progreso(prog)
    sep = _separador(os.path.join(models_dir(), "_tmp"))
    sep.load_model(ROFORMER if nombre == "roformer" else DEMUCS)


def separar(wav, dir_trabajo, calidad, prog):
    """Devuelve {nombre: ruta_wav}. 'alta': voz/instrumental con BS-Roformer + Demucs; 'rapida': solo Demucs."""
    instalar_progreso(prog)
    os.makedirs(dir_trabajo, exist_ok=True)
    res = {}

    def pasada(modelo, nombres, base, span, etiqueta, barras=1):
        prog.etapa(etiqueta, base, span)
        _barras.update(n=barras, i=0)
        sep = _separador(dir_trabajo)
        sep.load_model(modelo)
        intento_fp16 = bool(getattr(sep, "use_autocast", False))
        ok = False
        reintentar_oom = False
        try:
            sep.separate(wav, nombres)
            ok = all(
                os.path.exists(os.path.join(dir_trabajo, v + ".wav"))
                and _wav_valido(os.path.join(dir_trabajo, v + ".wav"))
                for v in nombres.values()
            )
        except Exception as e:
            msg = str(e).lower()
            if "out of memory" in msg or "cuda" in msg:
                reintentar_oom = True
                print(f"[alargo] fallo en GPU ({e}), reintentando con batch=1 en FP32", file=sys.stderr, flush=True)
            elif not intento_fp16:
                raise
            else:
                print(f"[alargo] error con autocast FP16 ({e}), reintentando en FP32 sin autocast", file=sys.stderr, flush=True)
        finally:
            _liberar_gpu(sep)
            sep = None

        if not ok:
            if not intento_fp16 and not reintentar_oom:
                for v in nombres.values():
                    p = os.path.join(dir_trabajo, v + ".wav")
                    if not os.path.exists(p):
                        raise RuntimeError(f"El modelo no generó la pista {v}")
                raise RuntimeError("El modelo generó audio con valores no válidos (NaN/Inf)")
            print("[alargo] reintentando separación en FP32 con batch=1", file=sys.stderr, flush=True)
            _barras.update(n=barras, i=0)
            prog.last = -1.0
            sep2 = _separador(dir_trabajo, autocast=False, batch=1)
            try:
                sep2.load_model(modelo)
                sep2.separate(wav, nombres)
            finally:
                _liberar_gpu(sep2)
                sep2 = None

        for v in nombres.values():
            p = os.path.join(dir_trabajo, v + ".wav")
            if not os.path.exists(p):
                raise RuntimeError(f"El modelo no generó la pista {v}")
            if not _wav_valido(p):
                raise RuntimeError(f"La pista {v} contiene muestras no válidas (NaN/Inf)")
            res[v] = p

    if calidad == "alta":
        pasada(DEMUCS, {"Drums": "drums", "Bass": "bass", "Other": "other", "Vocals": "voz_demucs"}, 0.04, 0.2, "Separando el ritmo", 1)
        pasada(ROFORMER, {"Vocals": "voz_roformer", "Instrumental": "inst_roformer"}, 0.24, 0.56, "Separando la voz", 1)
    else:
        pasada(DEMUCS, {"Drums": "drums", "Bass": "bass", "Other": "other", "Vocals": "voz_demucs"}, 0.04, 0.76, "Separando las pistas", 1)
    return res
