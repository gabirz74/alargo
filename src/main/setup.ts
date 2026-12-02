import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Motor } from './engine'
import { detectarHardware } from './hardware'
import { dirs, modelosDir, motorSrc, pythonDelEntorno, uvPath } from './paths'
import { invalidarTamanoMotor } from './projects'

export type EstadoMotor = {
  motorListo: boolean
  modelos: Record<string, { listo: boolean; mb: number }> | null
  faltan: string[]
  mbPendientes: number
  instalando: boolean
  aceleracionActual?: 'cuda' | 'mps' | 'cpu'
  gpuNombre?: string | null
  fp16?: boolean
  error?: string
}

export type ProgresoInstalacion = { fase: string; fraction: number; detalle?: string }

let instalando = false

function archivoReq(modo: 'cuda' | 'cpu'): string {
  return join(motorSrc(), modo === 'cuda' ? 'requirements-gpu.txt' : 'requirements.txt')
}

function hashRequisitos(modo: 'cuda' | 'cpu'): string {
  try {
    const h = createHash('sha1').update(readFileSync(archivoReq(modo))).digest('hex').slice(0, 12)
    return modo === 'cuda' ? `cuda-${h}` : h
  } catch {
    return 'x'
  }
}

const marca = (): string => join(dirs().venv, '.alargo-ok')
const marcaModo = (): string => join(dirs().venv, '.alargo-modo')

function modoEsperado(): 'cuda' | 'cpu' {
  return detectarHardware().tipo === 'cuda' ? 'cuda' : 'cpu'
}

export function aceleracionInstalada(): 'cuda' | 'mps' | 'cpu' {
  try {
    const m = readFileSync(marcaModo(), 'utf8').trim()
    if (m === 'cuda' || m === 'mps' || m === 'cpu') return m
  } catch {
    /* inferir */
  }
  return detectarHardware().tipo === 'mps' ? 'mps' : 'cpu'
}

export function motorInstalado(): boolean {
  if (process.env.ALARGO_PYTHON) return existsSync(process.env.ALARGO_PYTHON)
  try {
    if (!existsSync(pythonDelEntorno())) return false
    const guardado = readFileSync(marca(), 'utf8').trim()
    const esperado = modoEsperado()
    if (guardado === hashRequisitos(esperado)) return true
    // Si falló CUDA en la instalación y quedó en modo CPU válido, no forzar bucle infinito de reinstalación
    if (esperado === 'cuda' && existsSync(marcaModo()) && readFileSync(marcaModo(), 'utf8').trim() === 'cpu-fallback') {
      return guardado === hashRequisitos('cpu')
    }
    return false
  } catch {
    return false
  }
}

export async function estadoMotor(calidad: 'alta' | 'rapida'): Promise<EstadoMotor> {
  const base: EstadoMotor = { motorListo: false, modelos: null, faltan: [], mbPendientes: 0, instalando }
  if (!motorInstalado()) {
    base.faltan = ['motor']
    base.mbPendientes = calidad === 'alta' ? 2100 : 1450
    return base
  }
  base.motorListo = true
  base.aceleracionActual = aceleracionInstalada()
  const m = new Motor()
  try {
    const r = await m.pedir('models_status', { calidad })
    base.modelos = r.modelos
    base.faltan = r.faltan
    base.mbPendientes = r.mb_pendientes
    if (r.dispositivo === 'cuda' || r.dispositivo === 'mps' || r.dispositivo === 'cpu') {
      base.aceleracionActual = r.dispositivo
      base.gpuNombre = r.gpu ?? null
      base.fp16 = r.fp16
    }
  } catch (e: any) {
    base.error = e.message
  } finally {
    m.matar()
  }
  return base
}

function ejecutar(
  exe: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  alLinea: (l: string) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(exe, args, { env, windowsHide: true })
    let cola: string[] = []
    const leer = (b: Buffer): void => {
      for (const l of b.toString().split(/\r?\n|\r/)) {
        if (!l.trim()) continue
        cola.push(l.trim())
        if (cola.length > 30) cola = cola.slice(-30)
        alLinea(l.trim())
      }
    }
    p.stdout.on('data', leer)
    p.stderr.on('data', leer)
    p.on('error', (e) => reject(new Error(`No se pudo ejecutar ${exe}: ${e.message}`)))
    p.on('exit', (c) => (c === 0 ? resolve() : reject(new Error(`${exe} terminó con error ${c}\n${cola.slice(-6).join('\n')}`))))
  })
}

export async function instalarMotor(
  calidad: 'alta' | 'rapida',
  enviar: (p: ProgresoInstalacion) => void
): Promise<void> {
  if (instalando) throw new Error('Ya se está instalando')
  instalando = true
  try {
    const d = dirs()
    mkdirSync(d.engine, { recursive: true })
    if (!motorInstalado()) {
      const hw = detectarHardware()
      const uv = uvPath()
      const env = {
        ...process.env,
        UV_PYTHON_INSTALL_DIR: d.python,
        UV_LINK_MODE: 'copy',
        UV_NO_PROGRESS: '1',
        UV_PYTHON_DOWNLOADS: 'automatic'
      }
      enviar({ fase: 'Preparando Python', fraction: 0.01 })
      await ejecutar(uv, ['python', 'install', '3.12'], env, (l) => enviar({ fase: 'Preparando Python', fraction: 0.04, detalle: l }))
      enviar({ fase: 'Creando el entorno', fraction: 0.09 })
      rmSync(d.venv, { recursive: true, force: true })
      await ejecutar(uv, ['venv', d.venv, '--python', '3.12', '--managed-python'], env, () => {})

      let descargas = 0
      const alLog = (l: string): void => {
        if (/^(Downloading|Building|Prepared|Installed|\+)/.test(l) || /Downloading/.test(l)) descargas++
        const f = 0.1 + 0.4 * (1 - Math.exp(-descargas / 14))
        enviar({ fase: 'Instalando los componentes de audio', fraction: f, detalle: l.slice(0, 90) })
      }

      let modoFinal: 'cuda' | 'mps' | 'cpu' = hw.tipo === 'mps' ? 'mps' : 'cpu'
      let fallbackCpu = false

      if (hw.tipo === 'cuda') {
        // CUDA 12.6 (drivers NVIDIA recientes) y, si falla, CUDA 11.8 (drivers más antiguos). Solo si ambas fallan, CPU.
        const variantes = ['cu126', 'cu118'] as const
        const errores: string[] = []
        for (const cu of variantes) {
          try {
            const indice = `https://download.pytorch.org/whl/${cu}`
            enviar({ fase: `Instalando aceleración NVIDIA (CUDA ${cu === 'cu126' ? '12.6' : '11.8'})`, fraction: 0.12, detalle: hw.gpu ?? undefined })
            if (errores.length) {
              rmSync(d.venv, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 })
              await ejecutar(uv, ['venv', d.venv, '--python', '3.12', '--managed-python'], env, () => {})
            }
            await ejecutar(uv, ['pip', 'install', '--python', pythonDelEntorno(), '--no-cache', '--index-url', indice, 'torch', 'torchaudio', 'torchvision'], env, alLog)
            // Fijar exactamente el torch CUDA instalado: así el resto de paquetes (de PyPI) nunca lo cambian por la versión solo-CPU de PyPI.
            const versiones: string[] = []
            await ejecutar(
              pythonDelEntorno(),
              ['-c', 'import importlib.metadata as m\nfor p in ("torch","torchaudio","torchvision"): print(p + "==" + m.version(p))'],
              env,
              (l) => /^torch(audio|vision)?==/.test(l) && versiones.push(l)
            )
            if (!versiones.some((v) => v.startsWith('torch==') && v.includes('+cu'))) throw new Error('PyTorch instalado sin CUDA: ' + versiones.join(', '))
            const restricciones = join(d.engine, 'torch-cuda.txt')
            writeFileSync(restricciones, versiones.join('\n') + '\n')
            await ejecutar(
              uv,
              ['pip', 'install', '--python', pythonDelEntorno(), '--no-cache', '-c', restricciones, '--extra-index-url', indice, '--index-strategy', 'unsafe-best-match', '-r', archivoReq('cuda')],
              env,
              alLog
            )
            await ejecutar(
              pythonDelEntorno(),
              ['-c', 'import torch; assert torch.cuda.is_available(); assert torch.zeros(1, device="cuda").sum().item() == 0'],
              env,
              () => {}
            )
            modoFinal = 'cuda'
            break
          } catch (errCuda: any) {
            errores.push(`${cu}: ${errCuda?.message ?? errCuda}`)
          }
        }
        if (modoFinal !== 'cuda') {
          // Si el driver NVIDIA no soporta ninguna versión de CUDA o falla la red de PyTorch, registrar y volver limpiamente a CPU
          try {
            mkdirSync(d.logs, { recursive: true })
            writeFileSync(join(d.logs, 'motor.log'), `[setup] CUDA fallback a CPU:\n${errores.join('\n')}\n`, { flag: 'a' })
          } catch {
            /* opcional */
          }
          fallbackCpu = true
          enviar({ fase: 'Instalando los componentes de audio (procesador)', fraction: 0.3 })
          rmSync(d.venv, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 })
          await ejecutar(uv, ['venv', d.venv, '--python', '3.12', '--managed-python'], env, () => {})
          await ejecutar(uv, ['pip', 'install', '--python', pythonDelEntorno(), '--no-cache', '-r', archivoReq('cpu')], env, alLog)
          modoFinal = 'cpu'
        }
      } else {
        await ejecutar(uv, ['pip', 'install', '--python', pythonDelEntorno(), '--no-cache', '-r', archivoReq('cpu')], env, alLog)
      }

      writeFileSync(marcaModo(), fallbackCpu ? 'cpu-fallback' : modoFinal)
      writeFileSync(marca(), hashRequisitos(modoFinal === 'cuda' ? 'cuda' : 'cpu'))
    }
    await descargarModelos(calidad, (p) => enviar({ ...p, fraction: 0.5 + 0.5 * p.fraction }))
    invalidarTamanoMotor()
    enviar({ fase: 'Listo', fraction: 1 })
  } finally {
    instalando = false
  }
}

export async function descargarModelos(
  calidad: 'alta' | 'rapida',
  enviar: (p: ProgresoInstalacion) => void
): Promise<void> {
  mkdirSync(modelosDir(), { recursive: true })
  const m = new Motor()
  try {
    await m.pedir('models_download', { calidad }, (p) => enviar({ fase: p.stage, fraction: p.fraction }))
    invalidarTamanoMotor()
  } finally {
    m.parar()
  }
}

export function desinstalarMotor(): void {
  const d = dirs()
  rmSync(d.venv, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 })
  rmSync(d.python, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 })
  rmSync(d.models, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 })
  invalidarTamanoMotor()
}
