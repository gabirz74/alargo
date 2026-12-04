import { spawn } from 'node:child_process'
import { nativeImage } from 'electron'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { lstat, readdir } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { Motor } from './engine'
import { dirs, modelosDir } from './paths'

export type Proyecto = {
  id: string
  titulo: string
  artista: string
  archivo: string
  creado: string
  calidad: 'alta' | 'rapida'
  duracion_s?: number
  bpm?: number
  key?: string
  camelot?: string
  genero?: string
  genero_clave?: string
  portada?: boolean
  color?: string
  estado: 'en_cola' | 'analizando' | 'listo' | 'error'
  error?: string
  progreso?: number
  etapa?: string
  inicio?: number
}

type Oyente = (p: Proyecto) => void
const oyentes = new Set<Oyente>()
export function alCambiarProyecto(f: Oyente): () => void {
  oyentes.add(f)
  return () => oyentes.delete(f)
}
const avisar = (p: Proyecto): void => oyentes.forEach((f) => f(p))

export const dirProyecto = (id: string): string => join(dirs().proyectos, id)
const archivoMeta = (id: string): string => join(dirProyecto(id), 'proyecto.json')

function leerMeta(id: string): Proyecto | null {
  try {
    return JSON.parse(readFileSync(archivoMeta(id), 'utf8'))
  } catch {
    return null
  }
}
function escribirMeta(p: Proyecto): void {
  const { progreso: _p, etapa: _e, inicio: _i, ...resto } = p
  writeFileSync(archivoMeta(p.id), JSON.stringify(resto, null, 1))
}

const enMemoria = new Map<string, Proyecto>() // estado vivo (progreso) de los que se están analizando

export function listar(): Proyecto[] {
  const raiz = dirs().proyectos
  if (!existsSync(raiz)) return []
  const out: Proyecto[] = []
  for (const id of readdirSync(raiz)) {
    const vivo = enMemoria.get(id)
    if (vivo) {
      if (vivo.portada && !vivo.color) vivo.color = colorPortada(id)
      out.push(vivo)
      continue
    }
    const m = leerMeta(id)
    if (!m) continue
    if (!m.portada && existsSync(join(dirProyecto(id), 'pistas', 'portada.jpg'))) m.portada = true
    if (m.portada && !m.color) m.color = colorPortada(id)
    if (m.estado === 'en_cola' || m.estado === 'analizando') {
      m.estado = 'error'
      m.error = 'El análisis se interrumpió al cerrar la app'
    }
    out.push(m)
  }
  return out.sort((a, b) => (a.creado < b.creado ? 1 : -1))
}

function nuevoId(): string {
  const d = new Date()
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${Math.random().toString(16).slice(2, 6)}`
}

const EXT = new Set(['.mp3', '.wav', '.flac', '.m4a', '.aac', '.ogg', '.opus', '.aif', '.aiff', '.wma', '.mp4', '.mov', '.mkv', '.webm'])
export const esAudio = (f: string): boolean => EXT.has(extname(f).toLowerCase())

/** Guarda `portada-min.jpg` (320 px) junto a la portada: la interfaz la usa para ir más ligera. */
function crearMiniatura(portada: string): void {
  try {
    const mini = join(dirname(portada), 'portada-min.jpg')
    if (existsSync(mini)) return
    const img = nativeImage.createFromPath(portada)
    if (img.isEmpty()) return
    const { width } = img.getSize()
    writeFileSync(mini, (width > 320 ? img.resize({ width: 320, quality: 'better' }) : img).toJPEG(82))
  } catch {
    /* la miniatura es opcional: si falta se usa la portada original */
  }
}

const colores = new Map<string, string>()
/** Color medio (algo avivado) de la portada, para teñir tarjetas sin usar filtros de desenfoque en la interfaz. */
export function colorPortada(id: string): string | undefined {
  const c = colores.get(id)
  if (c) return c
  for (const f of ['portada-min.jpg', 'portada.jpg']) {
    try {
      const ruta = join(dirProyecto(id), 'pistas', f)
      if (!existsSync(ruta)) continue
      const img = nativeImage.createFromPath(ruta)
      if (img.isEmpty()) continue
      const px = img.resize({ width: 1, height: 1, quality: 'good' }).toBitmap() // BGRA
      const media = (px[0] + px[1] + px[2]) / 3
      const viva = (v: number): number => Math.round(Math.max(0, Math.min(255, media + (v - media) * 1.3)))
      const col = `rgb(${viva(px[2])} ${viva(px[1])} ${viva(px[0])})`
      colores.set(id, col)
      return col
    } catch {
      /* sin color: la interfaz usa el de la marca */
    }
  }
  return undefined
}

/** Saca la portada incrustada nada más añadir la canción, para que se vea también mientras espera en la cola. */
function extraerPortadaTemprana(id: string, ruta: string): void {
  const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
  // El motor publica su ffmpeg en <carpeta de modelos>/../bin (normalmente userData/Alargo/engine/bin)
  const ff = [join(dirname(modelosDir()), 'bin', exe), join(dirs().engine, 'bin', exe)].find((r) => existsSync(r))
  if (!ff) return // aún sin motor: la sacará el análisis
  const dir = join(dirProyecto(id), 'pistas')
  const destino = join(dir, 'portada.jpg')
  const tmp = join(dir, 'portada.tmp.jpg')
  try {
    mkdirSync(dir, { recursive: true })
  } catch {
    return
  }
  const p = spawn(ff, ['-y', '-loglevel', 'error', '-nostdin', '-i', ruta, '-an', '-frames:v', '1', '-vf', "scale='min(1400,iw)':-2", '-q:v', '2', tmp], {
    windowsHide: true,
    stdio: 'ignore'
  })
  p.on('error', () => undefined)
  p.on('exit', (code) => {
    try {
      if (code !== 0 || !existsSync(tmp) || statSync(tmp).size < 500) {
        rmSync(tmp, { force: true })
        return
      }
      if (!existsSync(destino)) renameSync(tmp, destino)
      else rmSync(tmp, { force: true })
      crearMiniatura(destino)
      const vivo = enMemoria.get(id)
      if (vivo && !vivo.portada) {
        vivo.portada = true
        vivo.color = colorPortada(id)
        avisar({ ...vivo })
      }
    } catch {
      /* la portada es opcional */
    }
  })
}

export function crear(rutas: string[], calidad: 'alta' | 'rapida'): Proyecto[] {
  const creados: Proyecto[] = []
  for (const ruta of rutas) {
    if (!esAudio(ruta) || !existsSync(ruta)) continue
    const id = nuevoId()
    mkdirSync(dirProyecto(id), { recursive: true })
    const nombre = basename(ruta, extname(ruta))
    const [artista, titulo] = nombre.includes(' - ') ? [nombre.split(' - ')[0], nombre.split(' - ').slice(1).join(' - ')] : ['', nombre]
    const p: Proyecto = { id, titulo, artista, archivo: ruta, creado: new Date().toISOString(), calidad, estado: 'en_cola', progreso: 0 }
    escribirMeta(p)
    enMemoria.set(id, p)
    cola.push(id)
    creados.push(p)
    avisar(p)
    extraerPortadaTemprana(id, ruta)
  }
  void siguiente()
  return creados
}

/** Crea un proyecto copiando un audio temporal (p. ej. descarga de Spotify) dentro del proyecto para conservarlo si hay que reintentar. */
export function crearDesdeTemporal(
  rutaTmp: string,
  titulo: string,
  artista: string,
  calidad: 'alta' | 'rapida',
  extras?: { portada?: Buffer }
): Proyecto {
  if (!existsSync(rutaTmp)) throw new Error('No se encuentra el archivo descargado')
  const id = nuevoId()
  const dir = dirProyecto(id)
  mkdirSync(dir, { recursive: true })
  const ext = extname(rutaTmp).toLowerCase() || '.m4a'
  const fuente = join(dir, `_fuente${ext}`)
  copyFileSync(rutaTmp, fuente)
  if (extras?.portada && extras.portada.length > 0) {
    const dirPistas = join(dir, 'pistas')
    mkdirSync(dirPistas, { recursive: true })
    writeFileSync(join(dirPistas, 'portada.jpg'), extras.portada)
    crearMiniatura(join(dirPistas, 'portada.jpg'))
  }
  const p: Proyecto = {
    id,
    titulo,
    artista,
    portada: !!(extras?.portada && extras.portada.length > 0),
    color: extras?.portada && extras.portada.length > 0 ? colorPortada(id) : undefined,
    archivo: fuente,
    creado: new Date().toISOString(),
    calidad,
    estado: 'en_cola',
    progreso: 0
  }
  escribirMeta(p)
  enMemoria.set(id, p)
  cola.push(id)
  avisar(p)
  void siguiente()
  return p
}

const cola: string[] = []
const entradaRespaldo = new Map<string, string>()
const borrados = new Set<string>()
let corriendo: { id: string; motor: Motor } | null = null

async function siguiente(): Promise<void> {
  if (corriendo) return
  const id = cola.shift()
  if (!id) return
  const p = enMemoria.get(id)
  if (!p) return void siguiente()
  const motor = new Motor()
  corriendo = { id, motor }
  p.estado = 'analizando'
  p.inicio = Date.now()
  avisar(p)
  const alt = entradaRespaldo.get(id)
  entradaRespaldo.delete(id)
  const tituloPrev = p.titulo
  const artistaPrev = p.artista
  try {
    const esFuenteTemp = basename(p.archivo).startsWith('_fuente')
    const r = await motor.pedir(
      'analyze',
      {
        proyecto: dirProyecto(id),
        entrada: alt ?? p.archivo,
        calidad: p.calidad,
        ...(esFuenteTemp || alt ? { titulo: tituloPrev, artista: artistaPrev } : {})
      },
      (pr) => {
        p.progreso = pr.fraction
        p.etapa = pr.stage
        if (!p.portada && (pr.message === 'portada' || existsSync(join(dirProyecto(id), 'pistas', 'portada.jpg')))) p.portada = true
        if (p.portada && !p.color) p.color = colorPortada(id)
        avisar(p)
      }
    )
    const meta = r.proyecto as Proyecto
    if (borrados.has(id) || !existsSync(dirProyecto(id))) return
    const archivoPrev = p.archivo
    Object.assign(p, meta, { estado: 'listo' as const, progreso: 1, error: undefined })
    if (alt || esFuenteTemp) {
      p.titulo = tituloPrev || p.titulo
      p.artista = artistaPrev || p.artista
      p.archivo = meta.archivo || p.archivo
    }
    escribirMeta(p)
    // Si venía de una descarga temporal guardada dentro del proyecto (`_fuente.*`), ya tenemos pistas/original.flac y podemos borrarla.
    if (basename(archivoPrev).startsWith('_fuente') && existsSync(archivoPrev)) {
      try {
        rmSync(archivoPrev, { force: true, maxRetries: 4, retryDelay: 100 })
      } catch {
        /* limpieza opcional */
      }
    }
    enMemoria.delete(id)
    avisar({ ...p })
  } catch (e: any) {
    if (borrados.has(id) || !existsSync(dirProyecto(id))) return
    p.estado = 'error'
    p.error = e.message === 'Cancelado' ? 'Análisis cancelado' : e.message
    escribirMeta(p)
    enMemoria.delete(id)
    avisar({ ...p })
  } finally {
    motor.parar()
    corriendo = null
    void siguiente()
  }
}

export function pararAnalisisEnCurso(): void {
  cola.length = 0
  if (corriendo) corriendo.motor.matar()
}

export function cancelar(id: string): void {
  const i = cola.indexOf(id)
  if (i >= 0) {
    cola.splice(i, 1)
    borrar(id)
    return
  }
  if (corriendo?.id === id) corriendo.motor.matar()
}

export function reintentar(id: string): void {
  reanalizar(id)
}

export function reanalizar(id: string, calidad?: 'alta' | 'rapida'): void {
  const m = leerMeta(id)
  if (!m) throw new Error('Proyecto no encontrado: ' + id)
  if (enMemoria.has(id) || cola.includes(id)) return
  const respaldo = join(dirProyecto(id), 'pistas', 'original.flac')
  const tieneOrig = existsSync(m.archivo)
  if (!tieneOrig && !existsSync(respaldo)) {
    if (m.archivo.includes('alargo-spotify-')) {
      throw new Error('La descarga temporal de esa canción ya no existe. Quítala con la papelera y pégala otra vez.')
    }
    throw new Error('No se encuentra el archivo original: ' + m.archivo)
  }
  if (!tieneOrig) entradaRespaldo.set(id, respaldo)
  const p: Proyecto = { ...m, calidad: calidad ?? m.calidad, estado: 'en_cola', error: undefined, progreso: 0 }
  enMemoria.set(id, p)
  cola.push(id)
  avisar(p)
  void siguiente()
}

export function borrar(id: string): void {
  borrados.add(id)
  const qi = cola.indexOf(id)
  if (qi >= 0) cola.splice(qi, 1)
  if (corriendo?.id === id) corriendo.motor.matar()
  enMemoria.delete(id)
  rmSync(dirProyecto(id), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  avisar({ id, estado: 'error', titulo: '', artista: '', archivo: '', creado: '', calidad: 'alta', error: '__borrado__' })
}

export function renombrar(id: string, titulo: string, artista: string): void {
  const m = leerMeta(id)
  if (!m) return
  const act = { ...m, titulo, artista }
  escribirMeta(act)
  const anPath = join(dirProyecto(id), 'analisis.json')
  try {
    if (existsSync(anPath)) {
      const an = JSON.parse(readFileSync(anPath, 'utf8'))
      an.titulo = titulo
      an.artista = artista
      writeFileSync(anPath, JSON.stringify(an, null, 1))
    }
  } catch {
    /* actualización opcional */
  }
  avisar(act)
}

export function leerEdicion(id: string): any {
  try {
    return JSON.parse(readFileSync(join(dirProyecto(id), 'edicion.json'), 'utf8'))
  } catch {
    return null
  }
}
export function guardarEdicion(id: string, ed: unknown): void {
  writeFileSync(join(dirProyecto(id), 'edicion.json'), JSON.stringify(ed))
}

let cacheMotorTam: { venv: number; python: number; models: number; hasta: number } | null = null

export function invalidarTamanoMotor(): void {
  cacheMotorTam = null
}

/** Recorre un directorio de forma asíncrona sin bloquear el hilo principal (evita tirones en Windows con venv grandes). */
export async function tamanoDirAsync(ruta: string): Promise<number> {
  let total = 0
  const pila = [ruta]
  let paso = 0
  while (pila.length) {
    const d = pila.pop() as string
    let ents
    try {
      ents = await readdir(d, { withFileTypes: true })
    } catch {
      continue
    }
    const archivos: string[] = []
    for (const e of ents) {
      const f = join(d, e.name)
      if (e.isDirectory()) pila.push(f)
      else if (e.isFile()) archivos.push(f)
    }
    for (let i = 0; i < archivos.length; i += 32) {
      const lote = archivos.slice(i, i + 32)
      const stats = await Promise.all(lote.map((f) => lstat(f).catch(() => null)))
      for (const s of stats) if (s) total += s.size
      if (++paso % 8 === 0) await new Promise<void>((r) => setImmediate(r))
    }
  }
  return total
}

export async function calcularAlmacenamiento(): Promise<{
  motor: number
  modelos: number
  proyectos: number
  carpeta: string
  n: number
}> {
  const d = dirs()
  const ahora = Date.now()
  if (!cacheMotorTam || ahora > cacheMotorTam.hasta) {
    const [venv, python, models] = await Promise.all([tamanoDirAsync(d.venv), tamanoDirAsync(d.python), tamanoDirAsync(d.models)])
    cacheMotorTam = { venv, python, models, hasta: Date.now() + 600_000 }
  }
  const [proyectos, lista] = await Promise.all([tamanoDirAsync(d.proyectos), Promise.resolve(listar())])
  return {
    motor: cacheMotorTam.venv + cacheMotorTam.python,
    modelos: cacheMotorTam.models,
    proyectos,
    carpeta: d.root,
    n: lista.length
  }
}

export function tamanoDir(ruta: string): number {
  let total = 0
  const pila = [ruta]
  while (pila.length) {
    const d = pila.pop() as string
    let ents: string[]
    try {
      ents = readdirSync(d)
    } catch {
      continue
    }
    for (const e of ents) {
      const f = join(d, e)
      try {
        const s = statSync(f)
        if (s.isDirectory()) pila.push(f)
        else total += s.size
      } catch {
        /* se ignora */
      }
    }
  }
  return total
}
