import { flushSync } from 'react-dom'
import { create } from 'zustand'
import { audio } from './audio'
import { resolverIdioma, tx, type Idioma } from './i18n'
import type { Actualizacion, Ajustes, Analisis, Edicion, Efectos, EstadoMotor, Hardware, InfoRender, Picos, Proyecto } from './types'
import { clamp, decodificarPicos, decodificarVu, esQuickHitter, normalizarCortes, rangoQuickHitter, snapBar } from './util'

/**
 * Cambia de pantalla con una transición animada (View Transitions de Chromium): se captura la pantalla
 * de salida, se aplica el cambio y se animan las dos según el sentido (Ajustes sube/baja, el editor se abre/cierra).
 */
function transicionVista(desde: Vista, hacia: Vista, aplicar: () => void): void {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } }
  if (desde === hacia || !doc.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    aplicar()
    return
  }
  const tipo = hacia === 'ajustes' ? 'ajustes-in' : desde === 'ajustes' ? 'ajustes-out' : hacia === 'editor' || hacia === 'pistas' ? 'editor-in' : 'editor-out'
  document.documentElement.dataset.trans = tipo
  try {
    const t = doc.startViewTransition(() => flushSync(aplicar))
    void t.finished.finally(() => {
      if (document.documentElement.dataset.trans === tipo) delete document.documentElement.dataset.trans
    })
  } catch {
    delete document.documentElement.dataset.trans
    aplicar()
  }
}

type Abierto = {
  id: string
  proyecto: Proyecto
  analisis: Analisis
  t0Base: number
  picos: { original: Picos; voz: Picos; inst: Picos; bandas?: { bajos: Picos; medios: Picos; altos: Picos } }
  sugerencia: Edicion
  edicion: Edicion
  deshacer: Edicion[]
  rehacer: Edicion[]
}
type Preview = { info: InfoRender | null; picos: Picos | null; vu: { fps: number; n: number; datos: Int8Array } | null; renderizando: boolean; error: string | null }
type Instalacion = { activa: boolean; fase: string; fraction: number; detalle?: string; error?: string }
export type Aviso = { id: number; texto: string; tipo: 'ok' | 'error' | 'info'; accion?: { texto: string; ruta?: string; abrir?: string } }
type Vista = 'biblioteca' | 'editor' | 'ajustes' | 'pistas'
export type Zona = 'intro' | 'acapela' | 'fin' | 'introTodo' | 'corte' | 'outro'
export type Resalte = { zona: Zona; hasta: number } | null

type Store = {
  vista: Vista
  idioma: Idioma
  actualizacion: Actualizacion | null
  actualizando: { activa: boolean; fase: string; fraction: number } | null
  info: { version: string; plataforma: string; arch: string; locale?: string; empaquetada: boolean; hardware?: Hardware } | null
  ajustes: Ajustes | null
  motor: EstadoMotor | null
  instalacion: Instalacion | null
  spotify: { fase: 'buscando' | 'descargando' | 'listo' | 'error'; mensaje?: string; progreso?: number; error?: string } | null
  setSpotify: (v: { fase: 'buscando' | 'descargando' | 'listo' | 'error'; mensaje?: string; progreso?: number; error?: string } | null) => void
  proyectos: Proyecto[]
  abierto: Abierto | null
  /** Proyecto que se está abriendo (para mostrar su cabecera mientras carga). */
  abriendo: string | null
  /** Proyecto cuya portada lleva el nombre de la transición compartida biblioteca ↔ editor. */
  portadaVT: string | null
  /** Canción abierta en la vista «Pistas» (descargar voz, batería… sin hacer extended). */
  pistasId: string | null
  abrirPistas: (id: string) => void
  cerrarPistas: () => void
  exportarPistas: (id: string, op: { niveles: Record<string, number | null>; etiqueta: string; formato: 'mp3' | 'wav' | 'flac' }) => Promise<void>
  preview: Preview
  avisos: Aviso[]
  exportando: { activo: boolean; fraction: number }
  zoom: number // píxeles por segundo; 0 = ajustar a la ventana
  fxPresets: Record<string, Efectos>
  iman: 'auto' | 'compas' | 'tiempo' | 'libre'
  seguir: boolean
  ondaModo: 'voz' | 'frecuencias'
  alto: number
  zoomFit: number
  setVista: (v: Partial<Pick<Store, 'iman' | 'seguir' | 'ondaModo' | 'alto' | 'zoomFit'>>) => void
  seleccionando: false | 'intro' | 'corte' | 'outro'
  setSeleccionando: (v: false | 'intro' | 'corte' | 'outro') => void
  moverEntrada: (nuevoR: number, clave?: string) => void
  anadirCorte: (ini: number, fin: number) => void
  quitarCorte: (i: number) => void
  escucharCorte: (i: number) => void
  elegirTrozo: (startS: number | null) => void
  elegirTrozoOutro: (startS: number | null) => void
  alternarQuickHitter: () => void
  autoEscuchar: boolean
  resalte: Resalte
  guiaVista: boolean

  init: () => Promise<void>
  irA: (v: Vista) => void
  guardarAjustes: (a: Partial<Ajustes>) => Promise<void>
  refrescarMotor: () => Promise<void>
  instalar: (calidad: 'alta' | 'rapida') => Promise<void>
  descargarModelos: () => Promise<void>
  crear: (rutas: string[]) => Promise<void>
  elegirArchivos: () => Promise<void>
  abrir: (id: string) => Promise<void>
  cerrar: () => Promise<void>
  cambiar: (f: (e: Edicion) => void, clave?: string) => void
  deshacer: () => void
  rehacer: () => void
  restablecer: () => void
  restablecerSeccion: (z: 'intro' | 'voz' | 'acapela' | 'outro' | 'sonido' | 'efectos' | 'transicion') => void
  escucharZona: (z: Zona) => void
  setAutoEscuchar: (v: boolean) => void
  cerrarGuia: () => void
  moverRejilla: (delta: number) => void
  reiniciarRejilla: () => void
  render: () => void
  exportar: () => Promise<void>
  exportarPack: (variantes: ('extended' | 'quick_hitter' | 'instrumental' | 'acapela')[]) => Promise<void>
  guardarPresetFx: (nombre: string) => Promise<void>
  borrarPresetFx: (id: string) => Promise<void>
  comprobarActualizacion: (manual?: boolean) => Promise<void>
  instalarActualizacion: () => Promise<void>
  descartarActualizacion: () => void
  setZoom: (z: number) => void
  avisar: (texto: string, tipo?: Aviso['tipo'], accion?: Aviso['accion']) => void
  quitarAviso: (id: number) => void
}

let idAviso = 1
let sesionAbierto = 0
let temporizadorRender: number | undefined
let temporizadorGuardar: number | undefined
let renderEnCurso = false
let renderPendiente = false
let ultimaClave = ''
let ultimoCambio = 0
let arrastrando = false
let zonaPendiente: Zona | null = null
let corteIdx = 0

function programarGuardar(): void {
  window.clearTimeout(temporizadorGuardar)
  temporizadorGuardar = window.setTimeout(() => {
    const b = useStore.getState().abierto
    if (b) void window.api.proyectos.guardarEdicion(b.id, b.edicion)
  }, 700)
}

const leerLS = (k: string, def: string): string => {
  try {
    return localStorage.getItem(k) ?? def
  } catch {
    return def
  }
}
const guardarLS = (k: string, v: string): void => {
  try {
    localStorage.setItem(k, v)
  } catch {
    /* sin almacenamiento */
  }
}

/** Mientras se arrastra un marcador no se recalcula el audio; al soltar sí. */
export function ponerArrastre(b: boolean): void {
  arrastrando = b
  if (!b) window.setTimeout(() => useStore.getState().render(), 0)
}

export function aplicarTema(tema: Ajustes['tema']): void {
  const oscuro = tema === 'oscuro' || (tema === 'sistema' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = oscuro ? 'dark' : 'light'
}

const clonar = <T,>(x: T): T => JSON.parse(JSON.stringify(x))

/** La rejilla que ve el usuario = la detectada + el desplazamiento que haya aplicado (solo afecta a la interfaz). */
function conRejilla(a: Abierto, e: Edicion): Analisis {
  return { ...a.analisis, grid: { ...a.analisis.grid, t0: a.t0Base + (e.grid?.shift_s ?? 0) } }
}

/** Mantiene la edición dentro de límites razonables. */
function sanear(e: Edicion, an: Analisis): void {
  const dur = an.duracion_s
  e.intro.start_s = clamp(e.intro.start_s, 0, Math.max(0, dur - 4))
  if (e.intro.fuente_s !== null && e.intro.fuente_s !== undefined) e.intro.fuente_s = clamp(e.intro.fuente_s, 0, Math.max(0, dur - 4))
  e.song.start_s = clamp(e.song.start_s, 0, Math.max(0, dur - 2))
  if (e.acapela.start_s !== null) {
    const minAc = Math.min(1, dur)
    e.acapela.start_s = clamp(e.acapela.start_s, minAc, Math.max(minAc, dur - 1))
  }
  e.acapela.bars = clamp(Math.round(e.acapela.bars), 1, 64)
  if (e.outro) {
    e.outro.bars = clamp(Math.round(e.outro.bars), 1, 32)
    if (e.outro.fuente_s !== null && e.outro.fuente_s !== undefined) e.outro.fuente_s = clamp(e.outro.fuente_s, 0, Math.max(0, dur - 4))
  }
  e.cortes = e.cortes ?? []
  e.cortes_salida = e.cortes_salida ?? []
  e.intro.bars = clamp(Math.round(e.intro.bars), 1, 32)
}

export const useStore = create<Store>((set, get) => ({
  vista: 'biblioteca',
  idioma: resolverIdioma(),
  actualizacion: null,
  actualizando: null,
  info: null,
  ajustes: null,
  motor: null,
  instalacion: null,
  spotify: null,
  setSpotify: (spotify) => set({ spotify }),
  proyectos: [],
  abierto: null,
  abriendo: null,
  portadaVT: null,
  pistasId: null,
  preview: { info: null, picos: null, vu: null, renderizando: false, error: null },
  avisos: [],
  exportando: { activo: false, fraction: 0 },
  zoom: 0,
  fxPresets: {},
  iman: (leerLS('alargo-iman', 'auto') as Store['iman']),
  seguir: leerLS('alargo-seguir', '1') === '1',
  ondaModo: (leerLS('alargo-onda', 'voz') as Store['ondaModo']),
  alto: parseFloat(leerLS('alargo-alto', '1')) || 1,
  zoomFit: 1,
  seleccionando: false,
  autoEscuchar: leerLS('alargo-auto', '1') === '1',
  resalte: null,
  guiaVista: leerLS('alargo-guia', '1') === '1',

  async init() {
    const api = window.api
    const [info, ajustes, proyectos] = await Promise.all([api.info(), api.ajustes.leer(), api.proyectos.listar()])
    aplicarTema(ajustes.tema)
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => aplicarTema(get().ajustes?.tema ?? 'sistema'))
    set({ info, ajustes, proyectos, idioma: resolverIdioma(ajustes.idioma, info.locale) })
    void get().comprobarActualizacion(false)
    // El progreso del análisis llega muchas veces por segundo: se agrupa (≤ 4 por segundo) para no repintar la biblioteca sin parar.
    const retenidos = new Map<string, Proyecto>()
    let temporizadorProgreso = 0
    const aplicarProyecto = (p: Proyecto): void => {
      set((s) => {
        if (p.error === '__borrado__') return { proyectos: s.proyectos.filter((x) => x.id !== p.id) }
        const i = s.proyectos.findIndex((x) => x.id === p.id)
        if (i >= 0 && s.proyectos[i].estado !== 'listo' && p.estado === 'listo') {
          window.setTimeout(() => get().avisar(tx(get().idioma, `«${p.titulo}» está lista para editar`, `"${p.titulo}" is ready to edit`), 'ok', { texto: tx(get().idioma, 'Abrir', 'Open'), abrir: p.id }), 0)
        }
        if (i < 0) return { proyectos: [p, ...s.proyectos] }
        const copia = s.proyectos.slice()
        copia[i] = { ...p }
        return { proyectos: copia }
      })
    }
    api.proyectos.alEvento((p: Proyecto) => {
      const previo = get().proyectos.find((x) => x.id === p.id)
      const soloProgreso = !!previo && previo.estado === 'analizando' && p.estado === 'analizando' && previo.portada === p.portada && previo.color === p.color
      if (!soloProgreso) {
        retenidos.delete(p.id)
        aplicarProyecto(p)
        return
      }
      retenidos.set(p.id, p)
      if (!temporizadorProgreso) {
        temporizadorProgreso = window.setTimeout(() => {
          temporizadorProgreso = 0
          const lote = [...retenidos.values()]
          retenidos.clear()
          lote.forEach(aplicarProyecto)
        }, 250)
      }
    })
    api.motor.alProgreso((p: { fase: string; fraction: number; detalle?: string }) => {
      set((s) => (s.instalacion?.activa ? { instalacion: { ...s.instalacion, fase: p.fase, fraction: p.fraction, detalle: p.detalle } } : {}))
    })
    api.alProgresoActualizacion((p: { fase: string; fraction: number }) => {
      const idm = get().idioma
      const textoFase =
        p.fase === 'verificando'
          ? tx(idm, 'Verificando firma SHA-256…', 'Verifying SHA-256 checksum…')
          : p.fase === 'instalando'
            ? tx(idm, 'Instalando y reiniciando…', 'Installing and restarting…')
            : tx(idm, 'Descargando actualización…', 'Downloading update…')
      set({ actualizando: { activa: true, fase: textoFase, fraction: p.fraction } })
    })
    api.proyectos.alExportar((p: { fraction: number }) => set({ exportando: { activo: true, fraction: p.fraction } }))
    api.proyectos.alEstadoSpotify((d: { fase: 'buscando' | 'descargando' | 'listo' | 'error'; mensaje?: string; progreso?: number; error?: string }) => {
      set({ spotify: d })
      if (d.fase === 'listo') {
        window.setTimeout(() => {
          if (get().spotify?.fase === 'listo') set({ spotify: null })
        }, 1800)
      }
    })
    audio.alTerminar(() => set({}))
    await get().refrescarMotor()
  },

  irA: (v) => {
    flushSync(() => set({ portadaVT: null }))
    transicionVista(get().vista, v, () => set({ vista: v }))
  },

  async guardarAjustes(a) {
    const r = await window.api.ajustes.guardar(a)
    set((s) => ({ ajustes: r, idioma: resolverIdioma(r.idioma, s.info?.locale) }))
    if (a.tema) aplicarTema(a.tema)
    if (a.calidad) await get().refrescarMotor()
  },

  async refrescarMotor() {
    const calidad = get().ajustes?.calidad ?? 'alta'
    const motor = await window.api.motor.estado(calidad)
    set({ motor })
  },

  async instalar(calidad) {
    if (get().instalacion?.activa) return
    await get().guardarAjustes({ calidad })
    set({ instalacion: { activa: true, fase: 'Preparando', fraction: 0 } })
    try {
      const r = await window.api.motor.instalar(calidad)
      if (!r.ok) set({ instalacion: { activa: false, fase: '', fraction: 0, error: r.error } })
      else set({ instalacion: null })
    } catch (e) {
      set({ instalacion: { activa: false, fase: '', fraction: 0, error: String(e) } })
    } finally {
      await get().refrescarMotor()
    }
  },

  async descargarModelos() {
    if (get().instalacion?.activa) return
    const calidad = get().ajustes?.calidad ?? 'alta'
    set({ instalacion: { activa: true, fase: 'Descargando modelos', fraction: 0 } })
    try {
      const r = await window.api.motor.modelos(calidad)
      set({ instalacion: r.ok ? null : { activa: false, fase: '', fraction: 0, error: r.error } })
    } catch (e) {
      set({ instalacion: { activa: false, fase: '', fraction: 0, error: String(e) } })
    } finally {
      await get().refrescarMotor()
    }
  },

  async crear(rutas) {
    if (!rutas.length) return
    const m = get().motor
    if (!m?.motorListo || m.faltan.length) {
      get().avisar(tx(get().idioma, 'Primero instala el motor de IA (una sola vez).', 'Install the AI engine first (one-time setup).'), 'info')
      return
    }
    const nuevos: Proyecto[] = await window.api.proyectos.crear(rutas)
    if (!nuevos.length) get().avisar(tx(get().idioma, 'No he encontrado audio en lo que soltaste.', 'No supported audio files found.'), 'error')
    else get().avisar(nuevos.length === 1 ? tx(get().idioma, 'Analizando la canción…', 'Analyzing track…') : tx(get().idioma, `Analizando ${nuevos.length} canciones…`, `Analyzing ${nuevos.length} tracks…`), 'info')
  },

  async elegirArchivos() {
    const m = get().motor
    if (!m?.motorListo || m.faltan.length) {
      get().avisar(tx(get().idioma, 'Primero instala el motor de IA (una sola vez).', 'Install the AI engine first (one-time setup).'), 'info')
      return
    }
    await window.api.proyectos.elegir()
  },

  async abrir(id) {
    const p = get().proyectos.find((x) => x.id === id)
    if (!p || p.estado !== 'listo') return
    const sesion = ++sesionAbierto
    window.clearTimeout(temporizadorRender)
    window.clearTimeout(temporizadorGuardar)
    renderPendiente = false
    zonaPendiente = null
    arrastrando = false
    audio.liberar()
    const prev = get().abierto
    flushSync(() => set({ portadaVT: id }))
    set({ abierto: null, abriendo: id, preview: { info: null, picos: null, vu: null, renderizando: true, error: null } })
    transicionVista(get().vista, 'editor', () => set({ vista: 'editor' }))
    try {
      if (prev) await window.api.proyectos.guardarEdicion(prev.id, prev.edicion)
      if (sesion !== sesionAbierto) return
      const r = await window.api.proyectos.abrir(id)
      if (sesion !== sesionAbierto) return
      const edicion: Edicion = r.edicion ?? r.sugerencia
      const abierto: Abierto = {
        id,
        proyecto: r.proyecto ?? p,
        analisis: r.analisis,
        t0Base: r.analisis.grid.t0,
        picos: {
          original: decodificarPicos(r.picos.original),
          voz: decodificarPicos(r.picos.voz),
          inst: decodificarPicos(r.picos.inst),
          bandas: r.picos.bandas ? { bajos: decodificarPicos(r.picos.bandas.bajos), medios: decodificarPicos(r.picos.bandas.medios), altos: decodificarPicos(r.picos.bandas.altos) } : undefined
        },
        sugerencia: r.sugerencia,
        edicion,
        deshacer: [],
        rehacer: []
      }
      set({ fxPresets: r.fx_presets ?? {} })
      audio.parar()
      audio.cargarOriginal(`media://p/${id}/pistas/original.flac`)
      audio.usar('resultado')
      abierto.analisis = conRejilla(abierto, edicion)
      set({ abierto, abriendo: null })
      get().render()
    } catch (e: any) {
      if (sesion !== sesionAbierto) return
      set({ vista: 'biblioteca', abriendo: null, preview: { info: null, picos: null, vu: null, renderizando: false, error: null } })
      get().avisar(tx(get().idioma, 'No se pudo abrir: ', 'Could not open: ') + e.message, 'error')
    }
  },

  async cerrar() {
    ++sesionAbierto
    audio.liberar()
    window.clearTimeout(temporizadorRender)
    window.clearTimeout(temporizadorGuardar)
    renderPendiente = false
    zonaPendiente = null
    arrastrando = false
    const a = get().abierto
    transicionVista(get().vista, 'biblioteca', () => set({ vista: 'biblioteca', abierto: null, abriendo: null, preview: { info: null, picos: null, vu: null, renderizando: false, error: null } }))
    if (a) await window.api.proyectos.guardarEdicion(a.id, a.edicion)
    void window.api.proyectos.cerrar()
  },

  cambiar(f, clave) {
    const a = get().abierto
    if (!a) return
    const nueva = clonar(a.edicion)
    f(nueva)
    sanear(nueva, a.analisis)
    if (JSON.stringify(nueva) === JSON.stringify(a.edicion)) return
    const cambioIntro = JSON.stringify([a.edicion.intro, a.edicion.song]) !== JSON.stringify([nueva.intro, nueva.song])
    const cambioAcap = JSON.stringify(a.edicion.acapela) !== JSON.stringify(nueva.acapela)
    const cambioFxIntro = JSON.stringify(a.edicion.fx?.intro) !== JSON.stringify(nueva.fx?.intro)
    const cambioFxTrans = JSON.stringify(a.edicion.fx?.transicion) !== JSON.stringify(nueva.fx?.transicion)
    const cambioFxSalida = JSON.stringify(a.edicion.fx?.salida) !== JSON.stringify(nueva.fx?.salida)
    const cambioOutro = JSON.stringify(a.edicion.outro) !== JSON.stringify(nueva.outro)
    const cambioFuente = JSON.stringify([a.edicion.intro.fuente_s, a.edicion.intro.capas]) !== JSON.stringify([nueva.intro.fuente_s, nueva.intro.capas])
    const cambioCortes = JSON.stringify([a.edicion.cortes, a.edicion.cortes_salida]) !== JSON.stringify([nueva.cortes, nueva.cortes_salida])
    zonaPendiente = cambioCortes ? 'corte' : cambioFuente ? 'introTodo' : cambioIntro || cambioFxIntro ? 'intro' : cambioAcap || cambioFxTrans ? 'acapela' : cambioOutro ? 'outro' : cambioFxSalida ? 'fin' : null
    const ahora = Date.now()
    const fusionar = !!clave && clave === ultimaClave && ahora - ultimoCambio < 900
    ultimaClave = clave ?? ''
    ultimoCambio = ahora
    const deshacer = fusionar ? a.deshacer : [...a.deshacer.slice(-60), a.edicion]
    set({ abierto: { ...a, edicion: nueva, analisis: conRejilla(a, nueva), deshacer, rehacer: [] } })
    window.clearTimeout(temporizadorRender)
    if (!arrastrando) temporizadorRender = window.setTimeout(() => get().render(), 280)
    programarGuardar()
  },

  deshacer() {
    const a = get().abierto
    if (!a || !a.deshacer.length) return
    const previa = a.deshacer[a.deshacer.length - 1]
    set({ abierto: { ...a, edicion: previa, analisis: conRejilla(a, previa), deshacer: a.deshacer.slice(0, -1), rehacer: [...a.rehacer, a.edicion] } })
    ultimaClave = ''
    window.clearTimeout(temporizadorRender)
    temporizadorRender = window.setTimeout(() => get().render(), 120)
    programarGuardar()
  },

  rehacer() {
    const a = get().abierto
    if (!a || !a.rehacer.length) return
    const sig = a.rehacer[a.rehacer.length - 1]
    set({ abierto: { ...a, edicion: sig, analisis: conRejilla(a, sig), rehacer: a.rehacer.slice(0, -1), deshacer: [...a.deshacer, a.edicion] } })
    ultimaClave = ''
    window.clearTimeout(temporizadorRender)
    temporizadorRender = window.setTimeout(() => get().render(), 120)
    programarGuardar()
  },

  restablecer() {
    const a = get().abierto
    if (!a) return
    ultimaClave = ''
    set({ abierto: { ...a, edicion: clonar(a.sugerencia), analisis: conRejilla(a, a.sugerencia), deshacer: [...a.deshacer.slice(-60), a.edicion], rehacer: [] } })
    window.clearTimeout(temporizadorRender)
    temporizadorRender = window.setTimeout(() => get().render(), 80)
    programarGuardar()
  },

  restablecerSeccion(z) {
    const a = get().abierto
    if (!a) return
    const sug = a.sugerencia
    get().cambiar((e) => {
      if (z === 'intro') e.intro = { ...sug.intro, start_s: e.intro.start_s }
      if (z === 'voz') {
        e.intro.start_s = sug.intro.start_s
        e.song.start_s = sug.song.start_s
      }
      if (z === 'acapela') e.acapela = { ...sug.acapela }
      if (z === 'outro' && sug.outro) e.outro = { ...sug.outro }
      if (z === 'efectos') e.fx = JSON.parse(JSON.stringify(sug.fx))
      if (z === 'transicion') {
        e.fx.transicion = JSON.parse(JSON.stringify(sug.fx.transicion))
        e.fx.preset = 'personalizado'
      }
      if (z === 'sonido') {
        e.crossfade_ms = sug.crossfade_ms
        e.end_fade_ms = sug.end_fade_ms
        e.master = { ...sug.master }
      }
    })
  },

  escucharZona(z) {
    const info = get().preview.info
    if (!info) return
    if (z === 'corte') {
      const t = info.cortes_s?.[corteIdx]
      if (t !== undefined) audio.tramo(Math.max(0, t - 4), t + 5)
      return
    }
    if (z === 'introTodo') {
      const sg = info.segmentos.find((x) => x.tipo === 'cancion')
      audio.tramo(0, Math.min(info.duracion_s, (sg?.ini ?? 12) + 3))
      return
    }
    if (z === 'fin') {
      audio.tramo(Math.max(0, info.duracion_s - 14), info.duracion_s)
      return
    }
    if (z === 'outro') {
      const segOut = info.segmentos.find((s) => s.tipo === 'outro')
      if (segOut) audio.tramo(Math.max(0, segOut.ini - 4), Math.min(info.duracion_s, segOut.ini + 8))
      return
    }
    const seg = info.segmentos.find((s) => (z === 'intro' ? s.tipo === 'cancion' : s.tipo === 'acapela'))
    if (!seg) {
      if (z === 'intro') audio.tramo(0, Math.min(10, info.duracion_s))
      return
    }
    if (z === 'intro') audio.tramo(Math.max(0, seg.ini - 5), seg.ini + 6)
    else audio.tramo(Math.max(0, seg.ini - 4), seg.ini + 8)
  },

  setSeleccionando: (v) => set({ seleccionando: v }),

  setVista(v) {
    if (v.iman) guardarLS('alargo-iman', v.iman)
    if (v.seguir !== undefined) guardarLS('alargo-seguir', v.seguir ? '1' : '0')
    if (v.ondaModo) guardarLS('alargo-onda', v.ondaModo)
    if (v.alto) guardarLS('alargo-alto', String(v.alto))
    set(v)
  },

  moverEntrada(nuevoR, clave) {
    const a = get().abierto
    if (!a) return
    const T = a.analisis.grid.T
    get().cambiar((e) => {
      // si la intro no tiene trozo propio, se fija ahora el origen para que el bloque no se desplace al mover la entrada
      if (e.intro.fuente_s === null || e.intro.fuente_s === undefined) e.intro.fuente_s = e.intro.start_s
      const d = nuevoR - e.song.start_s
      e.intro.start_s += Math.round(d / T) * T   // el golpe acompaña a la entrada, para que la intro no cambie de longitud
      e.song.start_s = nuevoR
    }, clave)
  },

  anadirCorte(ini, fin) {
    if (fin - ini < 0.05) return
    get().cambiar((e) => {
      const lista = normalizarCortes([...(e.cortes_salida ?? []), { ini_s: ini, fin_s: fin }])
      e.cortes_salida = lista
      corteIdx = Math.max(0, lista.findIndex((c) => ini >= c.ini_s - 0.02 && ini <= c.fin_s + 0.02))
    })
  },

  quitarCorte(i) {
    get().cambiar((e) => {
      const l = (e.cortes_salida ?? []).slice()
      l.splice(i, 1)
      e.cortes_salida = l
      corteIdx = Math.min(corteIdx, Math.max(0, l.length - 1))
    })
  },

  escucharCorte(i) {
    const t = get().preview.info?.cortes_s?.[i]
    if (t !== undefined) audio.tramo(Math.max(0, t - 4), t + 5)
  },

  elegirTrozo(startS) {
    get().cambiar((e) => {
      e.intro.fuente_s = startS === null || Math.abs(startS - e.intro.start_s) < 0.01 ? null : startS
    }, 'trozo')
  },

  elegirTrozoOutro(startS) {
    get().cambiar((e) => {
      e.outro.fuente_s = startS === null ? null : startS
    }, 'trozoOutro')
  },

  alternarQuickHitter() {
    const a = get().abierto
    if (!a) return
    const an = a.analisis
    const activo = esQuickHitter(a.edicion, an)
    const iniSug = an.quick_hitter?.ini_s
    const iniObj = iniSug !== undefined && iniSug > a.edicion.song.start_s + 2 * 4 * an.grid.T ? iniSug : snapBar(an, a.edicion.song.start_s + 4 * 4 * an.grid.T)
    if (!activo) {
      const prueba = clonar(a.edicion)
      if (!prueba.acapela.enabled && !prueba.outro.enabled) {
        if (prueba.acapela.start_s !== null) prueba.acapela.enabled = true
        else prueba.outro.enabled = true
      }
      if (!rangoQuickHitter(prueba, an)) {
        get().avisar(tx(get().idioma, 'No hay suficiente canción tras la intro para un Quick Hitter.', 'Not enough track body after the intro for a Quick Hitter.'), 'info')
        return
      }
    }
    get().cambiar((e) => {
      if (activo) {
        e.cortes = (e.cortes ?? []).filter((c) => !(Math.abs(c.ini_s - iniObj) < 0.6 && c.fin_s - c.ini_s > 4))
        return
      }
      if (!e.acapela.enabled && !e.outro.enabled) {
        if (e.acapela.start_s !== null) e.acapela.enabled = true
        else e.outro.enabled = true
      }
      const r = rangoQuickHitter(e, an)
      if (!r) return
      e.cortes = normalizarCortes([...(e.cortes ?? []), r])
    }, 'quickHitter')
  },

  setAutoEscuchar(v) {
    guardarLS('alargo-auto', v ? '1' : '0')
    set({ autoEscuchar: v })
  },

  cerrarGuia() {
    guardarLS('alargo-guia', '0')
    set({ guiaVista: false })
  },

  moverRejilla(delta) {
    const a = get().abierto
    if (!a) return
    const shift = (a.edicion.grid?.shift_s ?? 0) + delta
    const nuevo = { ...a.analisis, grid: { ...a.analisis.grid, t0: a.t0Base + shift } }
    get().cambiar((e) => {
      e.grid = { shift_s: shift }
      e.intro.start_s = snapBar(nuevo, e.intro.start_s)
      if (e.acapela.start_s !== null) e.acapela.start_s = snapBar(nuevo, e.acapela.start_s)
    }, 'rejilla')
  },

  reiniciarRejilla() {
    const a = get().abierto
    if (!a) return
    get().moverRejilla(-(a.edicion.grid?.shift_s ?? 0))
  },

  render() {
    const a = get().abierto
    if (!a) return
    if (renderEnCurso) {
      renderPendiente = true
      return
    }
    const id = a.id
    const sesion = sesionAbierto
    renderEnCurso = true
    set((s) => ({ preview: { ...s.preview, renderizando: true, error: null } }))
    const edicion = a.edicion
    window.api.proyectos
      .render(id, edicion)
      .then((info: InfoRender) => {
        if (sesion !== sesionAbierto || get().abierto?.id !== id) return
        const quedabaSonando = audio.sonando
        audio.cargarResultado(info.url)
        set({
          preview: {
            info,
            picos: decodificarPicos(info.picos),
            vu: info.vu ? decodificarVu(info.vu) : null,
            renderizando: false,
            error: null
          }
        })
        if (zonaPendiente) {
          const z = zonaPendiente
          zonaPendiente = null
          set({ resalte: { zona: z, hasta: Date.now() + 2200 } })
          if (get().autoEscuchar && !quedabaSonando && !arrastrando) get().escucharZona(z)
        }
      })
      .catch((e: Error) => {
        if (sesion !== sesionAbierto || get().abierto?.id !== id) return
        set((s) => ({ preview: { ...s.preview, renderizando: false, error: e.message.replace(/^Error invoking remote method '[^']+': Error: /, '') } }))
      })
      .finally(() => {
        renderEnCurso = false
        if (renderPendiente) {
          renderPendiente = false
          if (sesion === sesionAbierto && get().abierto?.id === id) get().render()
        }
      })
  },

  async exportar() {
    const { abierto, ajustes, idioma, exportando } = get()
    if (!abierto || !ajustes || exportando.activo) return
    const { analisis: an, proyecto } = abierto
    const nombre = ajustes.patron
      .replaceAll('{titulo}', an.titulo || proyecto.titulo)
      .replaceAll('{artista}', an.artista || proyecto.artista)
      .replaceAll('{bpm}', String(Math.round(an.bpm)))
    set({ exportando: { activo: true, fraction: 0 } })
    try {
      const r = await window.api.proyectos.exportar(abierto.id, abierto.edicion, {
        formato: ajustes.formato,
        nombre,
        etiquetas: { title: `${an.titulo} (Extended)`, artist: an.artista, comment: 'Creado con Alargo' }
      })
      if (!r.cancelado) get().avisar(tx(idioma, 'Extended guardado', 'Extended saved'), 'ok', { texto: tx(idioma, 'Mostrar en carpeta', 'Show in folder'), ruta: r.archivo })
    } catch (e: any) {
      get().avisar(tx(idioma, 'No se pudo exportar: ', 'Export failed: ') + e.message, 'error')
    } finally {
      set({ exportando: { activo: false, fraction: 0 } })
    }
  },

  abrirPistas(id) {
    const p = get().proyectos.find((x) => x.id === id)
    if (!p || p.estado !== 'listo') return
    flushSync(() => set({ portadaVT: id }))
    transicionVista(get().vista, 'pistas', () => set({ vista: 'pistas', pistasId: id }))
  },

  cerrarPistas() {
    transicionVista(get().vista, 'biblioteca', () => set({ vista: 'biblioteca' }))
  },

  async exportarPistas(id, { niveles, etiqueta, formato }) {
    const { proyectos, ajustes, idioma, exportando } = get()
    const p = proyectos.find((x) => x.id === id)
    if (!p || !ajustes || exportando.activo) return
    const base =
      ajustes.patron
        .replaceAll('{titulo}', p.titulo)
        .replaceAll('{artista}', p.artista)
        .replaceAll('{bpm}', String(Math.round(p.bpm ?? 0)))
        .replace(/\s*\(Extended\)\s*$/i, '')
        .trim() || p.titulo
    set({ exportando: { activo: true, fraction: 0 } })
    try {
      const r = await window.api.proyectos.exportarPistas(id, {
        formato,
        nombre: `${base} (${etiqueta})`,
        niveles,
        etiquetas: { title: `${p.titulo} (${etiqueta})`, artist: p.artista, comment: 'Creado con Alargo' }
      })
      if (!r.cancelado) get().avisar(tx(idioma, `«${etiqueta}» guardada`, `"${etiqueta}" saved`), 'ok', { texto: tx(idioma, 'Mostrar en carpeta', 'Show in folder'), ruta: r.archivo })
    } catch (e: any) {
      get().avisar(tx(idioma, 'No se pudo exportar: ', 'Export failed: ') + e.message, 'error')
    } finally {
      set({ exportando: { activo: false, fraction: 0 } })
    }
  },

  async exportarPack(variantes) {
    const { abierto, ajustes, idioma, exportando } = get()
    if (!abierto || !ajustes || !variantes.length || exportando.activo) return
    const { analisis: an, proyecto } = abierto
    const baseRaw = ajustes.patron
      .replaceAll('{titulo}', an.titulo || proyecto.titulo)
      .replaceAll('{artista}', an.artista || proyecto.artista)
      .replaceAll('{bpm}', String(Math.round(an.bpm)))
    const baseNombre = baseRaw.replace(/\s*\(Extended\)\s*$/i, '').trim() || an.titulo || proyecto.titulo
    set({ exportando: { activo: true, fraction: 0 } })
    try {
      const r = await window.api.proyectos.exportarPack(abierto.id, abierto.edicion, {
        formato: ajustes.formato,
        baseNombre,
        variantes,
        etiquetas: { title: an.titulo || proyecto.titulo, artist: an.artista, comment: 'Creado con Alargo' }
      })
      if (!r.cancelado && r.archivos?.length) {
        get().avisar(
          tx(idioma, `${r.archivos.length} versiones exportadas`, `${r.archivos.length} versions exported`),
          'ok',
          { texto: tx(idioma, 'Mostrar en carpeta', 'Show in folder'), ruta: r.archivos[0] }
        )
      }
    } catch (e: any) {
      get().avisar(tx(idioma, 'No se pudo exportar el paquete: ', 'Pack export failed: ') + e.message, 'error')
    } finally {
      set({ exportando: { activo: false, fraction: 0 } })
    }
  },

  async guardarPresetFx(nombre) {
    const a = get().abierto
    const aj = get().ajustes
    const clean = nombre.trim()
    if (!a || !aj || !clean) return
    const id = 'fx-' + Date.now().toString(36)
    const fx = clonar(a.edicion.fx)
    fx.preset = 'personalizado'
    const actual = aj.presetsFx ?? []
    await get().guardarAjustes({ presetsFx: [...actual, { id, nombre: clean, fx }] })
    get().avisar(tx(get().idioma, `Preset «${clean}» guardado`, `Preset "${clean}" saved`), 'ok')
  },

  async borrarPresetFx(id) {
    const aj = get().ajustes
    if (!aj) return
    await get().guardarAjustes({ presetsFx: (aj.presetsFx ?? []).filter((p) => p.id !== id) })
  },

  async comprobarActualizacion(manual = false) {
    try {
      const res: Actualizacion = await window.api.buscarActualizacion()
      if (res.hay) set({ actualizacion: res })
      else if (manual) get().avisar(tx(get().idioma, `Tienes la última versión (${res.actual})`, `You are up to date (${res.actual})`), 'ok')
    } catch {
      if (manual) get().avisar(tx(get().idioma, 'No se pudo comprobar si hay actualizaciones', 'Could not check for updates'), 'info')
    }
  },

  descartarActualizacion: () => set({ actualizacion: null }),

  async instalarActualizacion() {
    const act = get().actualizacion
    if (!act?.url?.startsWith('https://github.com/gabirz74/alargo/releases/download/') || get().actualizando?.activa) return
    set({ actualizando: { activa: true, fase: tx(get().idioma, 'Descargando actualización…', 'Downloading update…'), fraction: 0 } })
    try {
      const r = await window.api.instalarActualizacion({ url: act.url, sha256: act.sha256 })
      if (r?.modo === 'manual') {
        set({ actualizando: null })
        get().avisar(
          tx(get().idioma, 'Se abrió el instalador descargado; complétalo para terminar la actualización.', 'Opened the downloaded installer; follow it to finish updating.'),
          'info'
        )
      }
    } catch (e) {
      set({ actualizando: null })
      get().avisar(e instanceof Error ? e.message : tx(get().idioma, 'No se pudo instalar la actualización', 'Could not install update'), 'error')
    }
  },

  setZoom: (z) => set({ zoom: z }),

  avisar(texto, tipo = 'info', accion) {
    const id = idAviso++
    set((s) => ({ avisos: [...s.avisos, { id, texto, tipo, accion }] }))
    window.setTimeout(() => get().quitarAviso(id), accion ? 9000 : 4500)
  },
  quitarAviso: (id) => set((s) => ({ avisos: s.avisos.filter((a) => a.id !== id) }))
}))
