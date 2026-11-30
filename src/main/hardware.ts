import { execFileSync } from 'node:child_process'
import { cpus, totalmem } from 'node:os'

export type Hardware = {
  tipo: 'cuda' | 'mps' | 'cpu'
  aceleracion: string
  gpu: string | null
  vramMb: number | null
  cpu: string
  ramGb: number
  calidadRecomendada: 'alta' | 'rapida'
  tiempoEstimadoAlta: string
  tiempoEstimadoRapida: string
  aviso: string | null
}

let cache: Hardware | null = null

function detectarNvidia(): { nombre: string; vramMb: number | null } | null {
  try {
    const out = execFileSync('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'], {
      timeout: 2500,
      windowsHide: true,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    })
    const linea = out.trim().split(/\r?\n/)[0]?.trim()
    if (!linea) return null
    const [nombre, vram] = linea.split(',').map((s) => s.trim())
    if (!nombre) return null
    const vramNum = Number.parseInt(vram ?? '', 10)
    return { nombre, vramMb: Number.isFinite(vramNum) ? vramNum : null }
  } catch {
    return null
  }
}

function detectarGpuWindows(): string | null {
  try {
    const out = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-Command', '(Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name) -join "`n"'],
      { timeout: 2500, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    )
    const nombres = out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s && !/basic display|remote|virtual/i.test(s))
    return nombres.find((s) => /amd|radeon|arc|nvidia|geforce|rtx|gtx/i.test(s)) ?? nombres[0] ?? null
  } catch {
    return null
  }
}

/** Detecta el hardware del equipo (Apple Silicon MPS, NVIDIA CUDA o CPU) y recomienda la calidad óptima. */
export function detectarHardware(): Hardware {
  if (cache) return cache
  const infoCpu = cpus()
  const cpu = (infoCpu[0]?.model ?? 'Procesador').replace(/\s+/g, ' ').trim()
  const ramGb = Math.max(1, Math.round(totalmem() / 1024 ** 3))

  if (process.platform === 'darwin' && process.arch === 'arm64') {
    cache = {
      tipo: 'mps',
      aceleracion: 'Chip Apple (MPS)',
      gpu: cpu,
      vramMb: null,
      cpu,
      ramGb,
      calidadRecomendada: 'alta',
      tiempoEstimadoAlta: '~3–4 min por canción',
      tiempoEstimadoRapida: '~30–60 s por canción',
      aviso: null
    }
    return cache
  }

  if (process.platform === 'win32') {
    const nv = detectarNvidia()
    if (nv) {
      const pocaVram = nv.vramMb !== null && nv.vramMb < 3500
      cache = {
        tipo: 'cuda',
        aceleracion: 'GPU NVIDIA (CUDA)',
        gpu: nv.nombre,
        vramMb: nv.vramMb,
        cpu,
        ramGb,
        calidadRecomendada: pocaVram ? 'rapida' : 'alta',
        tiempoEstimadoAlta: pocaVram ? '~2–5 min por canción' : '~45–90 s por canción',
        tiempoEstimadoRapida: '~15–30 s por canción',
        aviso: pocaVram ? `Tu gráfica (${nv.nombre}) tiene menos de 4 GB de VRAM; recomendamos calidad Rápida.` : null
      }
      return cache
    }
    const gpuOtro = detectarGpuWindows()
    cache = {
      tipo: 'cpu',
      aceleracion: 'Solo procesador (CPU)',
      gpu: gpuOtro,
      vramMb: null,
      cpu,
      ramGb,
      calidadRecomendada: 'rapida',
      tiempoEstimadoAlta: '~15–40 min por canción',
      tiempoEstimadoRapida: '~3–8 min por canción',
      aviso: gpuOtro
        ? `Gráfica detectada: ${gpuOtro}. La IA solo acelera en tarjetas NVIDIA o Mac Apple Silicon, así que usará el procesador y recomendamos calidad Rápida.`
        : 'No se detectó tarjeta gráfica NVIDIA; se usará el procesador y recomendamos calidad Rápida.'
    }
    return cache
  }

  cache = {
    tipo: 'cpu',
    aceleracion: 'Procesador (CPU)',
    gpu: null,
    vramMb: null,
    cpu,
    ramGb,
    calidadRecomendada: 'rapida',
    tiempoEstimadoAlta: '~15–35 min por canción',
    tiempoEstimadoRapida: '~3–8 min por canción',
    aviso: 'Este equipo no dispone de aceleración por GPU compatible; recomendamos calidad Rápida.'
  }
  return cache
}
