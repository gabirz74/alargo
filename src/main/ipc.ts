import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { existsSync, mkdirSync, readdirSync, rmSync, renameSync, writeFileSync } from 'node:fs'
import { join, extname, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { randomBytes } from 'node:crypto'
import { motorEditor } from './engine'
import { dirs } from './paths'
import * as proy from './projects'
import { guardarAjustes, leerAjustes, type Ajustes } from './settings'
import { desinstalarMotor, descargarModelos, estadoMotor, instalarMotor } from './setup'
import { detectarHardware } from './hardware'
import { parsearEnlaceSpotify, metadatosSpotify, consultas, ordenarCandidatos } from './spotifytrack'
import { buscarEnYoutube, descargarAudio, borrarTmp } from './ytdlp'

const aTodas = (canal: string, dato: unknown): void => {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(canal, dato)
}

let contadorPrev = 0
const limpio = (s: string): string => s.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim()

export function registrarIpc(): void {
  proy.alCambiarProyecto((p) => aTodas('proy:evento', p))

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    plataforma: process.platform,
    arch: process.arch,
    locale: app.getLocale(),
    empaquetada: app.isPackaged,
    hardware: detectarHardware()
  }))

  ipcMain.handle('app:buscar-actualizacion', async () => {
    const actual = app.getVersion()
    try {
      const r = await fetch('https://atrapo.vercel.app/alargo/version.json', { signal: AbortSignal.timeout(5000) })
      if (!r.ok) return { hay: false, actual }
      const d = (await r.json()) as { version?: string; date?: string; downloads?: Record<string, { url?: string }> }
      const nueva = (d.version ?? '').trim()
      if (!nueva) return { hay: false, actual }
      const cmp = (a: string, b: string): number => {
        const pa = a.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0)
        const pb = b.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0)
        for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0)
        return 0
      }
      if (cmp(nueva, actual) <= 0) return { hay: false, actual }
      const clave = process.platform === 'darwin' ? (process.arch === 'arm64' ? 'mac-arm64' : 'mac-x64') : 'win-x64'
      const url = d.downloads?.[clave]?.url ?? 'https://atrapo.vercel.app/alargo'
      return { hay: true, actual, nueva, url, fecha: d.date }
    } catch {
      return { hay: false, actual }
    }
  })

  ipcMain.handle('ajustes:leer', () => leerAjustes())
  ipcMain.handle('ajustes:guardar', (_e, a: Partial<Ajustes>) => guardarAjustes(a))

  ipcMain.handle('motor:estado', (_e, calidad: 'alta' | 'rapida') => estadoMotor(calidad))
  ipcMain.handle('motor:instalar', async (_e, calidad: 'alta' | 'rapida') => {
    try {
      await instalarMotor(calidad, (p) => aTodas('motor:progreso', p))
      return { ok: true }
    } catch (e: any) {
      return { ok: false, error: e.message as string }
    }
  })
  ipcMain.handle('motor:modelos', async (_e, calidad: 'alta' | 'rapida') => {
    try {
      await descargarModelos(calidad, (p) => aTodas('motor:progreso', p))
      return { ok: true }
    } catch (e: any) {
      return { ok: false, error: e.message as string }
    }
  })
  ipcMain.handle('motor:desinstalar', () => {
    motorEditor().parar()
    desinstalarMotor()
  })

  ipcMain.handle('proy:listar', () => proy.listar())
  ipcMain.handle('proy:crear', (_e, rutas: string[]) => proy.crear(rutas, leerAjustes().calidad))
  ipcMain.handle('proy:elegir', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const r = await dialog.showOpenDialog(win!, {
      title: 'Elige canciones',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'opus', 'aif', 'aiff', 'wma', 'mp4', 'mov', 'mkv', 'webm'] }]
    })
    return r.canceled ? [] : proy.crear(r.filePaths, leerAjustes().calidad)
  })
  ipcMain.handle('proy:borrar', (_e, id: string) => proy.borrar(id))
  ipcMain.handle('proy:cancelar', (_e, id: string) => proy.cancelar(id))
  ipcMain.handle('proy:reintentar', (_e, id: string) => {
    try {
      proy.reintentar(id)
      return { ok: true }
    } catch (e: any) {
      return { ok: false, error: e.message as string }
    }
  })
  ipcMain.handle('proy:reanalizar', (_e, id: string, calidad?: 'alta' | 'rapida') => {
    try {
      proy.reanalizar(id, calidad)
      return { ok: true }
    } catch (e: any) {
      return { ok: false, error: e.message as string }
    }
  })
  ipcMain.handle('proy:renombrar', (_e, id: string, t: string, a: string) => proy.renombrar(id, t, a))

  // Busca coincidencias en YouTube para un enlace de Spotify (para elegir versión manualmente si se desea).
  ipcMain.handle('proy:buscar-spotify', async (_e, enlace: string) => {
    try {
      const id = parsearEnlaceSpotify(enlace)
      const pista = await metadatosSpotify(id)
      const todos: Record<string, unknown>[] = []
      for (const q of consultas(pista)) {
        const resultados = await buscarEnYoutube(q, 6)
        todos.push(...resultados)
        if (ordenarCandidatos(todos, pista).length >= 3) break
      }
      const candidatos = ordenarCandidatos(todos, pista).slice(0, 5)
      return { ok: true, pista, candidatos }
    } catch (e: any) {
      return { ok: false, error: e.message as string }
    }
  })

  // Descarga una canción de Spotify (solo track individual), la analiza y borra el temporal.
  ipcMain.handle('proy:desde-spotify', async (_e, enlace: string, ytUrlElegida?: string) => {
    const aviso = (d: unknown): void => aTodas('spotify:estado', d)
    let dirTmp: string | null = null
    try {
      // 1. Validar el enlace (solo canciones individuales)
      const id = parsearEnlaceSpotify(enlace)

      // 2. Metadatos desde Spotify
      aviso({ fase: 'buscando', mensaje: 'Buscando la canción en Spotify…' })
      const pista = await metadatosSpotify(id)

      // 3. Buscar la mejor coincidencia en YouTube (o usar la elegida manualmente)
      let ytUrl: string | null = ytUrlElegida ?? null
      let ytNombre = ''
      if (!ytUrl) {
        for (const q of consultas(pista)) {
          aviso({ fase: 'buscando', mensaje: `Buscando «${pista.titulo}» en YouTube…` })
          const resultados = await buscarEnYoutube(q, 8)
          const mejor = ordenarCandidatos(resultados, pista)[0]
          if (mejor) {
            ytUrl = mejor.url
            ytNombre = `${mejor.titulo} (${mejor.canal})`
            break
          }
        }
      }
      if (!ytUrl) throw new Error('No se encontró una coincidencia fiable de esta canción en YouTube.')

      // 4. Descargar a un directorio temporal del sistema
      dirTmp = join(tmpdir(), `alargo-spotify-${randomBytes(4).toString('hex')}`)
      aviso({ fase: 'descargando', mensaje: ytNombre ? `Descargando: ${ytNombre}` : 'Descargando el audio…', progreso: 0 })
      const tmpAudio = await descargarAudio(ytUrl, dirTmp, (p) =>
        aviso({ fase: 'descargando', mensaje: ytNombre ? `Descargando: ${ytNombre}` : 'Descargando el audio…', progreso: p })
      )

      // 5. Renombrar el archivo con artista - título para que la biblioteca lo parsee
      const ext = extname(tmpAudio).toLowerCase()
      const artista = pista.artistas[0] ?? ''
      const nombre = (artista ? `${artista} - ${pista.titulo}` : pista.titulo).replace(/[\\/:*?"<>|]/g, '_')
      const tmpFinal = join(dirTmp, `${nombre}${ext}`)
      if (tmpFinal !== tmpAudio) renameSync(tmpAudio, tmpFinal)

      // 6. Crear el proyecto (arranca el análisis)
      const creados = proy.crear([tmpFinal], leerAjustes().calidad)
      if (creados.length === 0) throw new Error('No se pudo crear el proyecto a partir de la descarga.')
      const p = creados[0]

      // 6b. Descargar la portada de Spotify al proyecto (el audio de YouTube no la trae incrustada)
      if (pista.portadaUrl) {
        try {
          const r = await fetch(pista.portadaUrl, { signal: AbortSignal.timeout(15000) })
          if (r.ok) {
            const buf = Buffer.from(await r.arrayBuffer())
            if (buf.length > 0) {
              const dirPistas = join(proy.dirProyecto(p.id), 'pistas')
              mkdirSync(dirPistas, { recursive: true })
              writeFileSync(join(dirPistas, 'portada.jpg'), buf)
            }
          }
        } catch {
          /* sin portada: no es fatal */
        }
      }

      // 7. Borrar el temporal cuando el análisis termine (o falle, o se borre el proyecto)
      const dir = dirTmp
      const darseDeBaja = proy.alCambiarProyecto((ev) => {
        if (ev.id !== p.id) return
        if (ev.estado === 'listo' || ev.estado === 'error') {
          darseDeBaja()
          void borrarTmp(dir)
        }
      })

      aviso({ fase: 'listo' })
      return { ok: true, id: p.id }
    } catch (e: any) {
      if (dirTmp) void borrarTmp(dirTmp)
      const msg = e.message === 'Cancelado' ? 'Descarga cancelada' : (e.message as string)
      aviso({ fase: 'error', error: msg })
      return { ok: false, error: msg }
    }
  })

  ipcMain.handle('proy:abrir', async (_e, id: string) => {
    const r = await motorEditor().pedir('open', { proyecto: proy.dirProyecto(id) })
    return r
  })
  ipcMain.handle('proy:picos-ventana', (_e, id: string, ini: number, fin: number, pps: number, escala: number) =>
    motorEditor().pedir('picos_ventana', { proyecto: proy.dirProyecto(id), ini_s: ini, fin_s: fin, pps, escala })
  )
  ipcMain.handle('proy:cerrar', async () => {
    try {
      await motorEditor().pedir('close')
    } catch {
      /* nada abierto */
    }
  })
  ipcMain.handle('proy:guardar-edicion', (_e, id: string, ed: unknown) => proy.guardarEdicion(id, ed))

  ipcMain.handle('proy:render', async (_e, id: string, edicion: unknown) => {
    const carpeta = join(proy.dirProyecto(id), 'prev')
    mkdirSync(carpeta, { recursive: true })
    const n = ++contadorPrev
    const salida = join(carpeta, `p${Date.now()}_${n}.wav`)
    const info = await motorEditor().pedir('render', { proyecto: proy.dirProyecto(id), edicion, salida })
    try {
      const viejos = readdirSync(carpeta).filter((f) => f.endsWith('.wav')).sort()
      for (const f of viejos.slice(0, Math.max(0, viejos.length - 3))) rmSync(join(carpeta, f), { force: true })
    } catch {
      /* limpieza opcional */
    }
    const nombre = salida.split(/[\\/]/).pop()
    return { ...info, url: `media://p/${id}/prev/${nombre}` }
  })

  ipcMain.handle(
    'proy:exportar',
    async (e, id: string, edicion: unknown, opciones: { formato: 'mp3' | 'wav' | 'flac'; nombre: string; etiquetas: Record<string, string> }) => {
      const aj = leerAjustes()
      const ext = opciones.formato
      const nombre = limpio(opciones.nombre) || 'Extended'
      let destino: string
      if (aj.preguntarDonde) {
        mkdirSync(aj.carpetaSalida, { recursive: true })
        const win = BrowserWindow.fromWebContents(e.sender)
        const r = await dialog.showSaveDialog(win!, {
          title: 'Guardar el extended',
          defaultPath: join(aj.carpetaSalida, `${nombre}.${ext}`),
          filters: [{ name: ext.toUpperCase(), extensions: [ext] }]
        })
        if (r.canceled || !r.filePath) return { cancelado: true }
        destino = r.filePath
        // recordar la última carpeta usada
        try {
          guardarAjustes({ carpetaSalida: dirname(destino) })
        } catch {
          /* sin permisos: se ignora */
        }
      } else {
        mkdirSync(aj.carpetaSalida, { recursive: true })
        destino = join(aj.carpetaSalida, `${nombre}.${ext}`)
        let i = 2
        while (existsSync(destino)) destino = join(aj.carpetaSalida, `${nombre} (${i++}).${ext}`)
      }
      const info = await motorEditor().pedir(
        'export',
        { proyecto: proy.dirProyecto(id), edicion, destino, formato: ext, bits: aj.bits, kbps: aj.kbps, etiquetas: opciones.etiquetas, portada: aj.portada },
        (p) => aTodas('export:progreso', p)
      )
      return { archivo: destino, duracion_s: info.duracion_s }
    }
  )

  ipcMain.handle(
    'proy:exportar-pack',
    async (
      e,
      id: string,
      edicion: unknown,
      opciones: { formato: 'mp3' | 'wav' | 'flac'; baseNombre: string; variantes: string[]; etiquetas: Record<string, string> }
    ) => {
      const aj = leerAjustes()
      let carpeta = aj.carpetaSalida
      mkdirSync(carpeta, { recursive: true })
      if (aj.preguntarDonde) {
        const win = BrowserWindow.fromWebContents(e.sender)
        const r = await dialog.showOpenDialog(win!, {
          title: 'Carpeta para el paquete DJ',
          defaultPath: carpeta,
          properties: ['openDirectory', 'createDirectory']
        })
        if (r.canceled || !r.filePaths[0]) return { cancelado: true }
        carpeta = r.filePaths[0]
        try {
          guardarAjustes({ carpetaSalida: carpeta })
        } catch {
          /* ignorar */
        }
      }
      const res = await motorEditor().pedir(
        'export_pack',
        {
          proyecto: proy.dirProyecto(id),
          edicion,
          carpeta,
          base_nombre: limpio(opciones.baseNombre) || 'Alargo',
          variantes: opciones.variantes,
          formato: opciones.formato,
          bits: aj.bits,
          kbps: aj.kbps,
          etiquetas: opciones.etiquetas,
          portada: aj.portada
        },
        (p) => aTodas('export:progreso', p)
      )
      return { carpeta: res.carpeta, archivos: res.archivos }
    }
  )

  ipcMain.handle('sis:mostrar', (_e, ruta: string) => shell.showItemInFolder(ruta))
  ipcMain.handle('sis:abrir-enlace', (_e, url: string) => {
    if (typeof url === 'string' && url.startsWith('https://')) return shell.openExternal(url)
    return undefined
  })
  ipcMain.handle('sis:carpeta', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const r = await dialog.showOpenDialog(win!, { title: 'Carpeta de salida', properties: ['openDirectory', 'createDirectory'] })
    return r.canceled ? null : r.filePaths[0]
  })
  ipcMain.handle('sis:almacenamiento', () => {
    const d = dirs()
    const lista = proy.listar()
    return {
      motor: proy.tamanoDir(d.venv) + proy.tamanoDir(d.python),
      modelos: proy.tamanoDir(d.models),
      proyectos: proy.tamanoDir(d.proyectos),
      carpeta: d.root,
      n: lista.length
    }
  })
  ipcMain.handle('sis:abrir-datos', () => shell.openPath(dirs().root))
}
