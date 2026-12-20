/**
 * Reproductor de pistas sueltas (vista «Pistas»). Carga las pistas en memoria y las hace sonar a la vez con Web Audio,
 * así encender, apagar o subir una se oye al instante y sin desincronizarse.
 */
export const PISTAS_MEZCLA = ['voz', 'drums', 'bass', 'other'] as const
export type PistaMezcla = (typeof PISTAS_MEZCLA)[number]
export type Niveles = Record<PistaMezcla, { on: boolean; db: number }>

const RITMO: PistaMezcla[] = ['drums', 'bass', 'other']

/** Ganancias que se envían al motor al exportar: solo las pistas encendidas. */
export const nivelesParaExportar = (n: Niveles): Record<string, number | null> =>
  Object.fromEntries(PISTAS_MEZCLA.map((k) => [k, n[k].on ? n[k].db : null]))

export class Mezclador {
  duracion = 0
  sonando = false
  bucle = false
  alTerminar: (() => void) | null = null

  private ctx = new AudioContext({ sampleRate: 44100 })
  private salida = this.ctx.createGain()
  private buffers = new Map<string, AudioBuffer>()
  private ganancias = new Map<string, GainNode>()
  private fuentes: AudioBufferSourceNode[] = []
  private inicio = 0 // instante del reloj de audio que corresponde al segundo 0
  private pos = 0
  private cerrado = false

  constructor() {
    this.salida.connect(this.ctx.destination)
    this.salida.gain.value = 0.98
  }

  /**
   * `urls`: nombre de pista -> media://…flac. La pista `inst` (opcional) sustituye a batería + bajo + melodía
   * cuando van los tres juntos al mismo nivel, igual que hace el motor al exportar.
   */
  async cargar(urls: Record<string, string>, alAvanzar: (fraccion: number) => void): Promise<void> {
    const nombres = Object.keys(urls)
    let hechas = 0
    await Promise.all(
      nombres.map(async (n) => {
        const r = await fetch(urls[n])
        if (!r.ok) throw new Error(`No se pudo leer la pista ${n}`)
        const audio = await this.ctx.decodeAudioData(await r.arrayBuffer())
        if (this.cerrado) return
        this.buffers.set(n, audio)
        const g = this.ctx.createGain()
        g.gain.value = 0
        g.connect(this.salida)
        this.ganancias.set(n, g)
        this.duracion = Math.max(this.duracion, audio.duration)
        alAvanzar(++hechas / nombres.length)
      })
    )
  }

  aplicar(niveles: Niveles): void {
    const lin = (db: number): number => 10 ** (db / 20)
    const juntos =
      this.buffers.has('inst') &&
      RITMO.every((k) => niveles[k].on) &&
      Math.max(...RITMO.map((k) => niveles[k].db)) - Math.min(...RITMO.map((k) => niveles[k].db)) < 0.05
    const poner = (nombre: string, valor: number): void => {
      // rampa corta: sin chasquidos al encender o apagar
      this.ganancias.get(nombre)?.gain.setTargetAtTime(valor, this.ctx.currentTime, 0.015)
    }
    for (const k of PISTAS_MEZCLA) poner(k, niveles[k].on && !(juntos && RITMO.includes(k)) ? lin(niveles[k].db) : 0)
    poner('inst', juntos ? lin(niveles.drums.db) : 0)
  }

  volumen(v: number): void {
    this.salida.gain.setTargetAtTime(0.98 * v, this.ctx.currentTime, 0.015)
  }

  posicion(): number {
    if (!this.sonando) return this.pos
    const t = Math.max(0, this.ctx.currentTime - this.inicio)
    return this.bucle && this.duracion > 0 ? t % this.duracion : Math.min(t, this.duracion)
  }

  async tocar(): Promise<void> {
    if (this.sonando || this.cerrado || !this.buffers.size) return
    await this.ctx.resume()
    if (this.sonando || this.cerrado) return
    if (this.pos >= this.duracion - 0.05) this.pos = 0
    const cuando = this.ctx.currentTime + 0.03
    this.fuentes = [...this.buffers].map(([nombre, buffer]) => {
      const f = this.ctx.createBufferSource()
      f.buffer = buffer
      f.loop = this.bucle
      f.connect(this.ganancias.get(nombre) as GainNode)
      f.start(cuando, Math.min(this.pos, buffer.duration - 0.01))
      return f
    })
    this.inicio = cuando - this.pos
    this.sonando = true
    const primera = this.fuentes[0]
    primera.onended = (): void => {
      if (!this.sonando || this.bucle) return
      this.detener()
      this.pos = 0
      this.alTerminar?.()
    }
  }

  private detener(): void {
    for (const f of this.fuentes) {
      f.onended = null
      try {
        f.stop()
      } catch {
        /* ya parada */
      }
      f.disconnect()
    }
    this.fuentes = []
    this.sonando = false
  }

  pausar(): void {
    if (!this.sonando) return
    this.pos = this.posicion()
    this.detener()
  }

  ir(t: number): void {
    const sonaba = this.sonando
    if (sonaba) this.detener()
    this.pos = Math.max(0, Math.min(t, Math.max(0, this.duracion - 0.02)))
    if (sonaba) void this.tocar()
  }

  repetir(activo: boolean): void {
    const t = this.posicion()
    this.bucle = activo
    for (const f of this.fuentes) f.loop = activo
    if (this.sonando) this.inicio = this.ctx.currentTime - t
  }

  /** Forma de onda (pico por columna) de una pista ya cargada. */
  picos(nombre: string, columnas = 2400): Float32Array {
    const out = new Float32Array(columnas)
    const b = this.buffers.get(nombre)
    if (!b) return out
    const canales = [b.getChannelData(0), b.getChannelData(b.numberOfChannels > 1 ? 1 : 0)]
    const paso = b.length / columnas
    for (let c = 0; c < columnas; c++) {
      const fin = Math.min(b.length, Math.floor((c + 1) * paso))
      let max = 0
      for (let i = Math.floor(c * paso); i < fin; i += 4) {
        const v = Math.max(Math.abs(canales[0][i]), Math.abs(canales[1][i]))
        if (v > max) max = v
      }
      out[c] = max
    }
    return out
  }

  cerrar(): void {
    if (this.cerrado) return
    this.cerrado = true
    this.detener()
    this.buffers.clear()
    this.ganancias.clear()
    void this.ctx.close()
  }
}
