import type { Analisis, Edicion, Efectos, Picos, PicosCrudos, VuDatos } from './types'

export function decodificarPicos(p: PicosCrudos): Picos {
  const bin = atob(p.datos)
  const datos = new Int8Array(bin.length)
  for (let i = 0; i < bin.length; i++) datos[i] = (bin.charCodeAt(i) << 24) >> 24
  return { pps: p.pps, n: p.n, escala: p.escala, datos }
}

export function decodificarVu(v: VuDatos): { fps: number; n: number; datos: Int8Array } {
  const bin = atob(v.datos || '')
  const datos = new Int8Array(bin.length)
  for (let i = 0; i < bin.length; i++) datos[i] = (bin.charCodeAt(i) << 24) >> 24
  return { fps: v.fps, n: v.n, datos }
}

export function fmt(s: number, dec = false): string {
  if (!isFinite(s) || s < 0) s = 0
  const m = Math.floor(s / 60)
  const r = s - m * 60
  return `${m}:${(dec ? r.toFixed(1) : Math.floor(r).toString()).padStart(dec ? 4 : 2, '0')}`
}

export function fmtMB(bytes: number): string {
  if (bytes > 1e9) return (bytes / 1e9).toFixed(1).replace('.', ',') + ' GB'
  return Math.max(1, Math.round(bytes / 1e6)) + ' MB'
}

/** m:ss.mmm (precisión de milisegundo) */
export function fmtMs(s: number): string {
  if (!isFinite(s) || s < 0) s = 0
  const m = Math.floor(s / 60)
  const r = s - m * 60
  return `${m}:${r.toFixed(3).padStart(6, '0')}`
}

/** Acepta «1:23.456», «83,5» o «83.5» y devuelve segundos (o null si no se entiende). */
export function leerTiempo(txt: string): number | null {
  const t = txt.trim().replace(',', '.')
  const m = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(t)
  if (!m) return null
  return (m[1] ? parseInt(m[1], 10) * 60 : 0) + parseFloat(m[2])
}

type Rango = { ini_s: number; fin_s: number }
/** Tiempo que se ve en el resultado -> tiempo del resultado sin cortes (los cortes se guardan sin cortes). */
export function aBruto(d: number, cs: Rango[]): number {
  let u = d
  for (const c of cs) {
    if (u >= c.ini_s - 1e-9) u += c.fin_s - c.ini_s
    else break
  }
  return u
}
/** Tiempo sin cortes -> tiempo que se ve en el resultado. */
export function aPantalla(u: number, cs: Rango[]): number {
  let d = u
  for (const c of cs) {
    if (u >= c.fin_s) d -= c.fin_s - c.ini_s
    else if (u > c.ini_s) d -= u - c.ini_s
  }
  return d
}

export const T4 = (an: Analisis): number => 4 * an.grid.T

/** Compás (índice entero relativo a la rejilla) más cercano a `t`. */
export const barK = (an: Analisis, t: number): number => Math.round((t - an.grid.t0) / T4(an))
export const barTime = (an: Analisis, k: number): number => an.grid.t0 + k * T4(an)
export const snapBar = (an: Analisis, t: number): number => barTime(an, barK(an, t))
/** Número de compás que ve el usuario (1 = primer compás completo). */
export const barNumber = (an: Analisis, k: number): number => k - an.j0 + 1

export const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x))

export const NOMBRE_AVISO: Record<string, string> = {
  intro_corta: 'La intro tiene menos de 28 tiempos de ritmo antes de la voz.',
  fx_salida_sin_acapela: 'Los efectos de salida necesitan la acapela final activada.',
  trozo_se_sale: 'El trozo elegido para la intro se sale del final de la canción: la parte que falta sonará en silencio.',
  acapela_recortada: 'La acapela es más corta de lo pedido: no queda más canción.'
}

/** Une y ordena los cortes igual que el motor (por si se solapan). */
export function normalizarCortes(c: { ini_s: number; fin_s: number }[]): { ini_s: number; fin_s: number }[] {
  const ord = c.filter((x) => x.fin_s - x.ini_s > 0.02).map((x) => ({ ...x })).sort((a, b) => a.ini_s - b.ini_s)
  const out: { ini_s: number; fin_s: number }[] = []
  for (const x of ord) {
    const u = out[out.length - 1]
    if (u && x.ini_s <= u.fin_s + 0.01) u.fin_s = Math.max(u.fin_s, x.fin_s)
    else out.push(x)
  }
  return out
}

/** Rango de corte sugerido para convertir la canción en Quick Hitter (versión corta). */
function inicioQuickHitter(ed: Edicion, an: Analisis): number {
  const sugerido = an.quick_hitter?.ini_s
  if (sugerido !== undefined && sugerido > ed.song.start_s + 2 * T4(an)) return sugerido
  return snapBar(an, ed.song.start_s + 16 * T4(an))
}

export function rangoQuickHitter(ed: Edicion, an: Analisis): { ini_s: number; fin_s: number } | null {
  const fin = ed.acapela.enabled && ed.acapela.start_s !== null ? ed.acapela.start_s : an.duracion_s
  const ini = inicioQuickHitter(ed, an)
  if (fin - ini < Math.max(8, 6 * T4(an))) return null
  return { ini_s: ini, fin_s: fin }
}

export function esQuickHitter(ed: Edicion, an: Analisis): boolean {
  const iniObj = inicioQuickHitter(ed, an)
  return (ed.cortes ?? []).some((c) => Math.abs(c.ini_s - iniObj) < 0.6 && c.fin_s - c.ini_s > 4)
}

export const PRESETS_FX_ORDEN = ['auto', 'suave', 'club', 'urbano', 'organico', 'intenso', 'epico', 'ninguno'] as const

export const NOMBRES_PRESET_FX: Record<string, [string, string]> = {
  auto: ['Auto (IA)', 'Auto (AI)'],
  suave: ['Suave', 'Soft'],
  club: ['Club / House', 'Club / House'],
  urbano: ['Urbano', 'Urban'],
  organico: ['Orgánico', 'Organic'],
  intenso: ['Intenso', 'Intense'],
  epico: ['Épico', 'Epic'],
  ninguno: ['Sin efectos', 'None'],
  personalizado: ['Personalizados', 'Custom'],
}

/** Clona un preset de efectos asegurando que existan las subestructuras nuevas (compatibilidad con presets guardados). */
export function clonarFx(rawFx: Efectos): Efectos {
  const fx = JSON.parse(JSON.stringify(rawFx)) as Efectos
  fx.intro.voz_reversa ??= { on: false, nivel_db: -6 }
  fx.intro.downlifter ??= { on: false, compases: 2, nivel_db: -12 }
  fx.intro.spinback ??= { on: false, tiempos: 1 }
  fx.transicion.washout ??= { on: false, compases: 2, nivel_db: -5 }
  fx.transicion.voz_reversa ??= { on: false, nivel_db: -6 }
  fx.transicion.spinback ??= { on: false, tiempos: 1 }
  fx.transicion.downlifter ??= { on: false, compases: 1, nivel_db: -13 }
  if (fx.transicion.eco && fx.transicion.eco.ping_pong === undefined) fx.transicion.eco.ping_pong = true
  if (fx.salida.eco && fx.salida.eco.ping_pong === undefined) fx.salida.eco.ping_pong = true
  fx.salida.spinback ??= { on: false, tiempos: 1 }
  return fx
}
