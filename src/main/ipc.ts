import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { accessSync, constants, createWriteStream, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, extname, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { motorEditor, pararMotores } from './engine'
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
/** Ruta donde guardar un archivo exportado: diálogo «Guardar como» o la carpeta de salida sin pisar nada. */
async function elegirDestino(e: IpcMainInvokeEvent, nombre: string, ext: string, titulo: string): Promise<string | null> {
  const aj = leerAjustes()
  if (aj.preguntarDonde) {
    const base = existsSync(aj.carpetaSalida) ? aj.carpetaSalida : app.getPath('music')
    const win = BrowserWindow.fromWebContents(e.sender) ?? BrowserWindow.getFocusedWindow()
    const op = { title: titulo, defaultPath: join(base, `${nombre}.${ext}`), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] }
    const r = win ? await dialog.showSaveDialog(win, op) : await dialog.showSaveDialog(op)
    if (r.canceled || !r.filePath) return null
    // recordar la última carpeta usada
    try {
      guardarAjustes({ carpetaSalida: dirname(r.filePath) })
    } catch {
      /* sin permisos: se ignora */
    }
    return r.filePath
  }
  mkdirSync(aj.carpetaSalida, { recursive: true })
  let destino = join(aj.carpetaSalida, `${nombre}.${ext}`)
  let i = 2
  while (existsSync(destino)) destino = join(aj.carpetaSalida, `${nombre} (${i++}).${ext}`)
  return destino
}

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
      const r = await fetch(`https://atrapo.vercel.app/alargo/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(6000)
      })
      if (!r.ok) return { hay: false, actual }
      const d = (await r.json()) as {
        version?: string
        date?: string
        downloads?: Record<string, { url?: string; size?: number; sha256?: string }>
      }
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
      const dl = d.downloads?.[clave]
      return {
        hay: true,
        actual,
        nueva,
        url: dl?.url,
        webUrl: 'https://atrapo.vercel.app/alargo',
        size: dl?.size,
        sha256: dl?.sha256,
        fecha: d.date
      }
    } catch {
      return { hay: false, actual }
    }
  })

  ipcMain.handle('app:instalar-actualizacion', async (_e, op?: { url?: string; sha256?: string }) => {
    const url = op?.url ?? ''
    if (!url.startsWith('https://github.com/gabirz74/alargo/releases/download/')) {
      throw new Error('URL de actualización no válida')
    }
    const emitir = (fase: string, fraction: number): void => aTodas('app:progreso-actualizacion', { fase, fraction })
    emitir('descargando', 0)
    const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(900000) })
    if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`)
    const total = Number(r.headers.get('content-length') || 0)
    const nombre = decodeURIComponent(url.split('/').pop() || 'Alargo-Update')
    const destino = join(tmpdir(), `alargo-upd-${Date.now()}-${nombre}`)
    const hash = createHash('sha256')
    const ws = createWriteStream(destino)
    let hecho = 0
    try {
      const reader = r.body.getReader()
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (value) {
          hash.update(value)
          if (!ws.write(value)) await once(ws, 'drain')
          hecho += value.byteLength
          if (total > 0) emitir('descargando', Math.min(0.95, hecho / total))
        }
      }
      await new Promise<void>((res, rej) => {
        ws.on('finish', () => res())
        ws.on('error', rej)
        ws.end()
      })
    } catch (err) {
      ws.destroy()
      rmSync(destino, { force: true })
      throw err
    }

    emitir('verificando', 0.96)
    const real = hash.digest('hex')
    if (op?.sha256 && real.toLowerCase() !== op.sha256.toLowerCase()) {
      rmSync(destino, { force: true })
      throw new Error('La comprobación SHA256 del instalador falló')
    }

    emitir('instalando', 1.0)
    const logsDir = dirs().logs
    try {
      mkdirSync(logsDir, { recursive: true })
    } catch {
      /* opcional */
    }
    const logFile = join(logsDir, 'updater.log')

    if (process.platform === 'win32' && app.isPackaged) {
      const exeActual = process.execPath
      const ps1 = join(tmpdir(), `alargo-upd-${Date.now()}.ps1`)
      const esc = (s: string): string => s.replace(/'/g, "''")
      // BOM UTF-8 para Windows PowerShell 5.1; `cwd: tmpdir()` evita bloquear la carpeta de instalación.
      writeFileSync(
        ps1,
        '\uFEFF' +
          [
            "$ErrorActionPreference = 'Continue'",
            `$log = '${esc(logFile)}'`,
            'function Log($m) { Add-Content -LiteralPath $log -Value ("$(Get-Date -Format \'s\') $m") -ErrorAction SilentlyContinue }',
            `$exe = '${esc(exeActual)}'`,
            `$inst = '${esc(destino)}'`,
            `Log "Inicio actualizacion Windows PID=${process.pid} exe=$exe inst=$inst"`,
            `Wait-Process -Id ${process.pid} -Timeout 15 -ErrorAction SilentlyContinue`,
            'for ($i = 0; $i -lt 25; $i++) {',
            '  $vivos = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }',
            '  if (-not $vivos) { break }',
            '  Start-Sleep -Milliseconds 300',
            '}',
            'Add-Type -AssemblyName System.Windows.Forms -ErrorAction SilentlyContinue',
            '$frm = $null',
            'try {',
            '  $frm = New-Object System.Windows.Forms.Form',
            "  $frm.Text = 'Alargo'; $frm.Width = 370; $frm.Height = 120",
            "  $frm.FormBorderStyle = 'FixedDialog'; $frm.StartPosition = 'CenterScreen'",
            '  $frm.ControlBox = $false; $frm.TopMost = $true',
            '  $lbl = New-Object System.Windows.Forms.Label',
            '  $lbl.Text = "Instalando actualización de Alargo...`r`nLa app se volverá a abrir sola al terminar."',
            "  $lbl.Dock = 'Fill'; $lbl.TextAlign = 'MiddleCenter'",
            '  $frm.Controls.Add($lbl); $frm.Show(); [System.Windows.Forms.Application]::DoEvents()',
            '} catch { Log "UI aviso: $_" }',
            '$antes = if (Test-Path -LiteralPath $exe) { (Get-Item -LiteralPath $exe).LastWriteTimeUtc.Ticks } else { 0 }',
            "$p = Start-Process -FilePath $inst -ArgumentList '/S' -WorkingDirectory $env:TEMP -Wait -PassThru",
            'Log "Instalador /S termino con codigo=$($p.ExitCode)"',
            'if ($frm) { try { $frm.Close(); $frm.Dispose() } catch {} }',
            '$app = $exe',
            "if (-not (Test-Path -LiteralPath $app)) { $app = Join-Path $env:LOCALAPPDATA 'Programs\\Alargo\\Alargo.exe' }",
            '$despues = if (Test-Path -LiteralPath $app) { (Get-Item -LiteralPath $app).LastWriteTimeUtc.Ticks } else { 0 }',
            '$ok = ($p.ExitCode -eq 0) -and ($despues -ne 0) -and ($despues -ne $antes)',
            'if ($ok) {',
            '  Log "Instalado OK ($antes -> $despues). Relanzando $app"',
            '  Start-Process -FilePath $app -WorkingDirectory (Split-Path -Parent $app)',
            '  Remove-Item -LiteralPath $inst -Force -ErrorAction SilentlyContinue',
            '} else {',
            '  Log "El instalador silencioso fallo o no modifico el ejecutable; abriendo asistente visible"',
            '  Start-Process -FilePath $inst -WorkingDirectory $env:TEMP',
            '}',
            `Remove-Item -LiteralPath '${esc(ps1)}' -Force -ErrorAction SilentlyContinue`
          ].join('\r\n'),
        'utf8'
      )
      const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ps1], {
        cwd: tmpdir(),
        detached: true,
        stdio: 'ignore',
        windowsHide: true
      })
      child.unref()
      proy.pararAnalisisEnCurso()
      pararMotores()
      setTimeout(() => app.exit(0), 400)
      return { ok: true, modo: 'auto' }
    }

    if (process.platform === 'darwin' && app.isPackaged && process.execPath.includes('.app/Contents/MacOS/')) {
      let appDestino = process.execPath.replace(/\/Contents\/MacOS\/.*$/, '')
      if (appDestino.includes('/AppTranslocation/')) appDestino = '/Applications/Alargo.app'
      let escribible = false
      try {
        accessSync(dirname(appDestino), constants.W_OK)
        escribible = true
      } catch {
        escribible = false
      }
      if (!escribible) {
        await shell.openPath(destino)
        return { ok: true, modo: 'manual' }
      }
      const sh = join(tmpdir(), `alargo-upd-${Date.now()}.sh`)
      const q = (s: string): string => `'${s.replace(/'/g, "'\\''")}'`
      writeFileSync(
        sh,
        [
          '#!/bin/bash',
          `LOG=${q(logFile)}`,
          `DESTINO=${q(destino)}`,
          `APP=${q(appDestino)}`,
          'exec >> "$LOG" 2>&1',
          `echo "=== Actualizando macOS $(date) PID=${process.pid} APP=$APP ==="`,
          `osascript -e 'display notification "Instalando actualización de Alargo…" with title "Alargo"' 2>/dev/null || true`,
          `for i in $(seq 1 40); do if ! kill -0 ${process.pid} 2>/dev/null; then break; fi; sleep 0.3; done`,
          'MNT=$(mktemp -d /tmp/alargo-mnt.XXXXXX)',
          'STG=$(mktemp -d /tmp/alargo-stg.XXXXXX)',
          'limpiar() { hdiutil detach "$MNT" -quiet 2>/dev/null || true; rm -rf "$MNT" "$STG" 2>/dev/null || true; }',
          'trap limpiar EXIT',
          'if ! hdiutil attach -nobrowse -quiet "$DESTINO" -mountpoint "$MNT"; then echo "ERROR: hdiutil attach"; open "$DESTINO"; exit 1; fi',
          'if [ ! -d "$MNT/Alargo.app" ]; then echo "ERROR: DMG sin Alargo.app"; open "$DESTINO"; exit 1; fi',
          'if ! ditto "$MNT/Alargo.app" "$STG/Alargo.app" || [ ! -x "$STG/Alargo.app/Contents/MacOS/Alargo" ]; then echo "ERROR: ditto staging"; open "$DESTINO"; exit 1; fi',
          'BAK="${APP}.bak.$$"',
          'if [ -e "$APP" ] && ! mv "$APP" "$BAK"; then echo "ERROR: sin permisos para reemplazar $APP"; open "$DESTINO"; exit 1; fi',
          'if ! mv "$STG/Alargo.app" "$APP"; then [ -e "$BAK" ] && mv "$BAK" "$APP" || true; echo "ERROR: mv staging"; open "$DESTINO"; exit 1; fi',
          'rm -rf "$BAK" 2>/dev/null || true',
          'xattr -dr com.apple.quarantine "$APP" 2>/dev/null || true',
          '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$APP" 2>/dev/null || true',
          'rm -f "$DESTINO" "$0" 2>/dev/null || true',
          'echo "Actualizado OK, relanzando $APP"',
          'open -n "$APP" || open "$APP"'
        ].join('\n'),
        { mode: 0o755 }
      )
      const child = spawn('/bin/bash', [sh], { cwd: tmpdir(), detached: true, stdio: 'ignore' })
      child.unref()
      proy.pararAnalisisEnCurso()
      pararMotores()
      setTimeout(() => app.exit(0), 400)
      return { ok: true, modo: 'auto' }
    }

    await shell.openPath(destino)
    return { ok: true, modo: 'manual' }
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
  ipcMain.handle('motor:desinstalar', async () => {
    proy.pararAnalisisEnCurso()
    motorEditor().matar()
    await new Promise((r) => setTimeout(r, 300))
    desinstalarMotor()
  })

  ipcMain.handle('proy:listar', () => proy.listar())
  ipcMain.handle('proy:crear', (_e, rutas: string[]) => proy.crear(rutas, leerAjustes().calidad))
  ipcMain.handle('proy:elegir', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender) ?? BrowserWindow.getFocusedWindow()
    const op = {
      title: 'Elige canciones',
      properties: ['openFile', 'multiSelections'] as Array<'openFile' | 'multiSelections'>,
      filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'opus', 'aif', 'aiff', 'wma', 'mp4', 'mov', 'mkv', 'webm'] }]
    }
    const r = win ? await dialog.showOpenDialog(win, op) : await dialog.showOpenDialog(op)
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

  let spotifyAbort: AbortController | null = null
  ipcMain.handle('proy:cancelar-spotify', () => {
    spotifyAbort?.abort()
    spotifyAbort = null
  })

  // Busca coincidencias en YouTube para un enlace de Spotify (para elegir versión manualmente si se desea).
  ipcMain.handle('proy:buscar-spotify', async (_e, enlace: string) => {
    spotifyAbort?.abort()
    const ctrl = new AbortController()
    spotifyAbort = ctrl
    try {
      const id = parsearEnlaceSpotify(enlace)
      const pista = await metadatosSpotify(id, ctrl.signal)
      const todos: Record<string, unknown>[] = []
      for (const q of consultas(pista)) {
        const resultados = await buscarEnYoutube(q, 6, ctrl.signal)
        todos.push(...resultados)
        if (ordenarCandidatos(todos, pista).length >= 3) break
      }
      const candidatos = ordenarCandidatos(todos, pista).slice(0, 5)
      return { ok: true, pista, candidatos }
    } catch (e: any) {
      return { ok: false, error: e.message === 'Cancelado' ? 'Búsqueda cancelada' : (e.message as string) }
    } finally {
      if (spotifyAbort === ctrl) spotifyAbort = null
    }
  })

  // Descarga una canción de Spotify (solo track individual), la analiza y borra el temporal.
  ipcMain.handle('proy:desde-spotify', async (_e, enlace: string, ytUrlElegida?: string) => {
    spotifyAbort?.abort()
    const ctrl = new AbortController()
    spotifyAbort = ctrl
    const aviso = (d: unknown): void => aTodas('spotify:estado', d)
    let dirTmp: string | null = null
    try {
      // 1. Validar el enlace (solo canciones individuales)
      const id = parsearEnlaceSpotify(enlace)

      // 2. Metadatos desde Spotify
      aviso({ fase: 'buscando', mensaje: 'Buscando la canción para descargarla…' })
      const pista = await metadatosSpotify(id, ctrl.signal)

      // 3. Buscar la mejor coincidencia en YouTube (o usar la elegida manualmente)
      let ytUrl: string | null = ytUrlElegida ?? null
      let ytNombre = ''
      if (!ytUrl) {
        for (const q of consultas(pista)) {
          aviso({ fase: 'buscando', mensaje: `Buscando «${pista.titulo}» para descargarla…` })
          const resultados = await buscarEnYoutube(q, 8, ctrl.signal)
          const mejor = ordenarCandidatos(resultados, pista)[0]
          if (mejor) {
            ytUrl = mejor.url
            ytNombre = `${mejor.titulo} (${mejor.canal})`
            break
          }
        }
      }
      if (!ytUrl) throw new Error('No se encontró una coincidencia fiable para descargar esta canción.')

      // 4. Descargar a un directorio temporal del sistema
      dirTmp = join(tmpdir(), `alargo-spotify-${randomBytes(4).toString('hex')}`)
      aviso({ fase: 'descargando', mensaje: ytNombre ? `Descargando: ${ytNombre}` : 'Descargando el audio…', progreso: 0 })
      const tmpAudio = await descargarAudio(
        ytUrl,
        dirTmp,
        (p) => aviso({ fase: 'descargando', mensaje: ytNombre ? `Descargando: ${ytNombre}` : 'Descargando el audio…', progreso: p }),
        ctrl.signal
      )

      // 5. Descargar portada de Spotify si existe y crear el proyecto copiando el audio temporal dentro de él
      //    (así «Reintentar» sigue funcionando si el análisis falla o se reinicia la app), y borrar `dirTmp` al instante.
      let portadaBuf: Buffer | undefined
      if (pista.portadaUrl) {
        try {
          const r = await fetch(pista.portadaUrl, { signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(15000)]) })
          if (r.ok) {
            const buf = Buffer.from(await r.arrayBuffer())
            if (buf.length > 0) portadaBuf = buf
          }
        } catch {
          /* sin portada: no es fatal */
        }
      }
      const artista = pista.artistas[0] ?? ''
      const p = proy.crearDesdeTemporal(tmpAudio, pista.titulo, artista, leerAjustes().calidad, { portada: portadaBuf })
      void borrarTmp(dirTmp)
      dirTmp = null

      aviso({ fase: 'listo' })
      return { ok: true, id: p.id }
    } catch (e: any) {
      if (dirTmp) void borrarTmp(dirTmp)
      const msg = e.message === 'Cancelado' || e.name === 'AbortError' ? 'Descarga cancelada' : (e.message as string)
      aviso({ fase: 'error', error: msg })
      return { ok: false, error: msg }
    } finally {
      if (spotifyAbort === ctrl) spotifyAbort = null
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
    const n = String(++contadorPrev).padStart(6, '0')
    const salida = join(carpeta, `p${Date.now()}_${n}.wav`)
    const info = await motorEditor().pedir('render', { proyecto: proy.dirProyecto(id), edicion, salida })
    try {
      const viejos = readdirSync(carpeta).filter((f) => f.endsWith('.wav')).sort()
      for (const f of viejos.slice(0, Math.max(0, viejos.length - 3))) {
        try {
          rmSync(join(carpeta, f), { force: true })
        } catch {
          /* archivo aún abierto por audio en Windows */
        }
      }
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
      const destino = await elegirDestino(e, nombre, ext, 'Guardar el extended')
      if (!destino) return { cancelado: true }
      const info = await motorEditor().pedir(
        'export',
        { proyecto: proy.dirProyecto(id), edicion, destino, formato: ext, bits: aj.bits, kbps: aj.kbps, etiquetas: opciones.etiquetas, portada: aj.portada },
        (p) => aTodas('export:progreso', p)
      )
      return { archivo: destino, duracion_s: info.duracion_s }
    }
  )

  ipcMain.handle(
    'proy:exportar-pistas',
    async (e, id: string, opciones: { formato: 'mp3' | 'wav' | 'flac'; nombre: string; niveles: Record<string, number | null>; etiquetas: Record<string, string> }) => {
      const aj = leerAjustes()
      const ext = opciones.formato
      const destino = await elegirDestino(e, limpio(opciones.nombre) || 'Pista', ext, 'Guardar las pistas')
      if (!destino) return { cancelado: true }
      const info = await motorEditor().pedir(
        'export_pistas',
        { proyecto: proy.dirProyecto(id), niveles: opciones.niveles, destino, formato: ext, bits: aj.bits, kbps: aj.kbps, etiquetas: opciones.etiquetas, portada: aj.portada },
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
      if (aj.preguntarDonde) {
        const base = existsSync(carpeta) ? carpeta : app.getPath('music')
        const win = BrowserWindow.fromWebContents(e.sender) ?? BrowserWindow.getFocusedWindow()
        const op = {
          title: 'Carpeta para el paquete DJ',
          defaultPath: base,
          properties: ['openDirectory', 'createDirectory'] as Array<'openDirectory' | 'createDirectory'>
        }
        const r = win ? await dialog.showOpenDialog(win, op) : await dialog.showOpenDialog(op)
        if (r.canceled || !r.filePaths[0]) return { cancelado: true }
        carpeta = r.filePaths[0]
        try {
          guardarAjustes({ carpetaSalida: carpeta })
        } catch {
          /* ignorar */
        }
      }
      mkdirSync(carpeta, { recursive: true })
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
    const win = BrowserWindow.fromWebContents(e.sender) ?? BrowserWindow.getFocusedWindow()
    const op = { title: 'Carpeta de salida', properties: ['openDirectory', 'createDirectory'] as Array<'openDirectory' | 'createDirectory'> }
    const r = win ? await dialog.showOpenDialog(win, op) : await dialog.showOpenDialog(op)
    return r.canceled ? null : r.filePaths[0]
  })
  ipcMain.handle('sis:almacenamiento', () => proy.calcularAlmacenamiento())
  ipcMain.handle('sis:abrir-datos', () => shell.openPath(dirs().root))
}
