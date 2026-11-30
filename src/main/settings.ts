import { app } from 'electron'
import { join } from 'node:path'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { detectarHardware } from './hardware'

export type PresetUsuario = { id: string; nombre: string; fx: Record<string, unknown> }

export type Ajustes = {
  calidad: 'alta' | 'rapida'
  tema: 'sistema' | 'claro' | 'oscuro'
  idioma: 'sistema' | 'es' | 'en'
  vistaEditor: 'rapido' | 'pro'
  carpetaSalida: string
  formato: 'mp3' | 'wav' | 'flac'
  kbps: number
  bits: 16 | 24
  patron: string // {titulo} {artista} {bpm}
  preguntarDonde: boolean
  portada: 'marca' | 'igual' | 'ninguna'
  presetsFx: PresetUsuario[]
}

const PREDETERMINADOS = (): Ajustes => ({
  calidad: detectarHardware().calidadRecomendada,
  tema: 'sistema',
  idioma: 'sistema',
  vistaEditor: 'pro',
  carpetaSalida: join(app.getPath('music'), 'Alargo'),
  formato: 'mp3',
  kbps: 320,
  bits: 16,
  patron: '{titulo} (Extended)',
  preguntarDonde: true,
  portada: 'marca',
  presetsFx: []
})

let cache: Ajustes | null = null
const archivo = () => join(app.getPath('userData'), 'ajustes.json')

export function leerAjustes(): Ajustes {
  if (cache) return cache
  let guardado: Partial<Ajustes> = {}
  try {
    guardado = JSON.parse(readFileSync(archivo(), 'utf8'))
  } catch {
    /* primera vez */
  }
  cache = { ...PREDETERMINADOS(), ...guardado }
  return cache
}

export function guardarAjustes(parcial: Partial<Ajustes>): Ajustes {
  cache = { ...leerAjustes(), ...parcial }
  try {
    mkdirSync(app.getPath('userData'), { recursive: true })
    writeFileSync(archivo(), JSON.stringify(cache, null, 2))
  } catch {
    /* sin permisos: se usa solo en memoria */
  }
  return cache
}
