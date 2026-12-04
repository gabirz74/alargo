// Envuelve el binario yt-dlp: búsqueda en YouTube y descarga de audio.
import { app } from 'electron'
import { chmodSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { dirs } from './paths'

function ffmpegArgs(): string[] {
  const binDir = join(dirs().engine, 'bin')
  const ff = join(binDir, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
  return existsSync(ff) ? ['--ffmpeg-location', binDir] : []
}

function ytdlpBin(): string {
  const plat = `${process.platform}-${process.arch}`
  const exe = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'
  return app.isPackaged
    ? join(process.resourcesPath, 'bin', plat, exe)
    : join(app.getAppPath(), 'resources', 'bin', plat, exe)
}

let listo = false
function preparar(): void {
  if (listo) return
  const bin = ytdlpBin()
  if (!existsSync(bin)) return
  try { chmodSync(bin, 0o755) } catch { /* ya tiene permisos */ }
  if (process.platform === 'darwin') {
    spawnSync('xattr', ['-d', 'com.apple.quarantine', bin], { stdio: 'ignore' })
  }
  listo = true
}

function ejecutar(args: string[], signal?: AbortSignal, timeoutMs = 90_000): Promise<string> {
  preparar()
  return new Promise((resolve, reject) => {
    const bin = ytdlpBin()
    if (!existsSync(bin)) {
      return reject(new Error('yt-dlp no está instalado. Ejecuta npm run fetch-tools antes de distribuir.'))
    }
    const proc = spawn(bin, args, { windowsHide: true })
    let expiro = false
    const timer = setTimeout(() => {
      expiro = true
      proc.kill()
    }, timeoutMs)
    if (signal) {
      const parar = (): void => { proc.kill() }
      signal.addEventListener('abort', parar, { once: true })
    }
    const trozos: Buffer[] = []
    proc.stdout.on('data', (d: Buffer) => trozos.push(d))
    const errTrozos: string[] = []
    proc.stderr.on('data', (d: Buffer) => errTrozos.push(d.toString()))
    proc.on('close', (code) => {
      clearTimeout(timer)
      if (signal?.aborted) return reject(new Error('Cancelado'))
      if (expiro) return reject(new Error('La búsqueda de la canción tardó demasiado'))
      if (code !== 0) {
        const msg = errTrozos.join('').trim() || `yt-dlp terminó con código ${code}`
        return reject(new Error(msg.slice(-300)))
      }
      resolve(Buffer.concat(trozos).toString('utf8'))
    })
    proc.on('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
  })
}

/** Busca en YouTube con yt-dlp y devuelve los resultados como JSON bruto. */
export async function buscarEnYoutube(consulta: string, n = 8, signal?: AbortSignal): Promise<Record<string, unknown>[]> {
  const salida = await ejecutar(
    ['--encoding', 'utf-8', '--ignore-config', '--no-warnings', '-q', '--flat-playlist', '-j', '--', `ytsearch${n}:${consulta}`],
    signal
  )
  return salida.trim().split(/\r?\n/).filter(Boolean).flatMap((l) => {
    try { return [JSON.parse(l) as Record<string, unknown>] } catch { return [] }
  })
}

/** Descarga el mejor audio disponible a un directorio temporal. Devuelve la ruta del archivo. */
export async function descargarAudio(
  url: string,
  dirTmp: string,
  onProgreso: (p: number) => void,
  signal?: AbortSignal
): Promise<string> {
  preparar()
  mkdirSync(dirTmp, { recursive: true })
  const bin = ytdlpBin()
  if (!existsSync(bin)) throw new Error('yt-dlp no está instalado. Ejecuta npm run fetch-tools antes de distribuir.')

  await new Promise<void>((resolve, reject) => {
    const args = [
      '--encoding', 'utf-8',
      '--ignore-config', '--no-warnings',
      '--no-playlist', '--socket-timeout', '20',
      ...ffmpegArgs(),
      '-f', 'bestaudio[ext=m4a]/bestaudio[ext=opus]/bestaudio',
      '--newline', '--progress',
      '--progress-template', 'download:PCT %(progress._percent_str)s',
      '-P', dirTmp, '-o', 'audio.%(ext)s',
      '--',
      url
    ]
    const proc = spawn(bin, args, { windowsHide: true })
    let expiro = false
    const timer = setTimeout(() => {
      expiro = true
      proc.kill()
    }, 240_000)
    if (signal) {
      const parar = (): void => { proc.kill() }
      signal.addEventListener('abort', parar, { once: true })
    }
    proc.stdout.on('data', (d: Buffer) => {
      for (const linea of d.toString().split(/\r?\n|\r/)) {
        const m = linea.match(/download:PCT\s+([\d.]+)%/)
        if (m) onProgreso(parseFloat(m[1]) / 100)
      }
    })
    const errTrozos: string[] = []
    proc.stderr.on('data', (d: Buffer) => errTrozos.push(d.toString()))
    proc.on('close', (code) => {
      clearTimeout(timer)
      if (signal?.aborted) return reject(new Error('Cancelado'))
      if (expiro) return reject(new Error('La descarga de audio tardó demasiado'))
      if (code !== 0) return reject(new Error((errTrozos.join('').trim() || `yt-dlp terminó con código ${code}`).slice(-300)))
      resolve()
    })
    proc.on('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
  })

  const archivos = readdirSync(dirTmp)
  const audio = archivos.find((f) => f.startsWith('audio.'))
  if (!audio) throw new Error('No se descargó ningún archivo de audio')
  return join(dirTmp, audio)
}

/** Borra un directorio temporal (sin lanzar errores). */
export async function borrarTmp(dir: string): Promise<void> {
  try { await rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 }) } catch { /* nada */ }
}
