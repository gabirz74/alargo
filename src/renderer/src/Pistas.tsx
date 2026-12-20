import { useEffect, useRef, useState } from 'react'
import { useIdioma, useTr } from './i18n'
import { Mezclador, nivelesParaExportar, PISTAS_MEZCLA, type Niveles, type PistaMezcla } from './mezclador'
import { useStore } from './store'
import { Barra, BotonT, Btn, BtnIcono, Icono, Interruptor, Portada, Segmentado } from './ui'
import { fmt } from './util'

const DEF: Record<PistaMezcla, { es: string; en: string; ayudaEs: string; ayudaEn: string; color: string }> = {
  voz: { es: 'Voz', en: 'Vocals', ayudaEs: 'La parte cantada', ayudaEn: 'Sung parts', color: '--accent' },
  drums: { es: 'Batería', en: 'Drums', ayudaEs: 'Bombo, caja y platos', ayudaEn: 'Kick, snare and cymbals', color: '--kick' },
  bass: { es: 'Bajo', en: 'Bass', ayudaEs: 'Las notas graves', ayudaEn: 'Low notes', color: '--ok' },
  other: { es: 'Melodía y resto', en: 'Melody & other', ayudaEs: 'Sintes, piano, guitarra…', ayudaEn: 'Synths, piano, guitar…', color: '--graphite' }
}

const PRESETS: { id: string; es: string; en: string; on: PistaMezcla[] }[] = [
  { id: 'instrumental', es: 'Instrumental', en: 'Instrumental', on: ['drums', 'bass', 'other'] },
  { id: 'acapela', es: 'Acapela', en: 'Acapella', on: ['voz'] },
  { id: 'bateria', es: 'Batería', en: 'Drums', on: ['drums'] },
  { id: 'bajo', es: 'Bajo', en: 'Bass', on: ['bass'] },
  { id: 'ritmo', es: 'Batería + bajo', en: 'Drums + bass', on: ['drums', 'bass'] },
  { id: 'todo', es: 'Todo', en: 'Everything', on: ['voz', 'drums', 'bass', 'other'] }
]

const inicial = (): Niveles => ({ voz: { on: false, db: 0 }, drums: { on: true, db: 0 }, bass: { on: true, db: 0 }, other: { on: true, db: 0 } })

const mismas = (a: PistaMezcla[], b: PistaMezcla[]): boolean => a.length === b.length && a.every((k) => b.includes(k))

/** Nombre corto de lo elegido: se usa en el botón, en el nombre del archivo y en sus etiquetas. */
function nombreSeleccion(niveles: Niveles, en: boolean): string | null {
  const on = PISTAS_MEZCLA.filter((k) => niveles[k].on)
  if (!on.length) return null
  const preset = PRESETS.find((p) => mismas(p.on, on))
  if (preset) return preset.id === 'todo' ? (en ? 'Full mix' : 'Mezcla completa') : en ? preset.en : preset.es
  const nombre = (k: PistaMezcla): string => (k === 'other' ? (en ? 'Melody' : 'Melodía') : en ? DEF[k].en : DEF[k].es)
  if (on.length === 3) {
    const falta = PISTAS_MEZCLA.find((k) => !on.includes(k)) as PistaMezcla
    return `${en ? 'No' : 'Sin'} ${nombre(falta).toLowerCase()}`
  }
  return on.map(nombre).join(' + ')
}

function useTema(): string {
  const [tema, setTema] = useState(document.documentElement.dataset.theme ?? 'light')
  useEffect(() => {
    const o = new MutationObserver(() => setTema(document.documentElement.dataset.theme ?? 'light'))
    o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => o.disconnect()
  }, [])
  return tema
}

/** Forma de onda de una pista (barras finas, como el logotipo). Solo se redibuja si cambia el tamaño o el tema. */
function Onda({ picos, maximo, color, activa }: { picos: Float32Array; maximo: number; color: string; activa: boolean }): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  const tema = useTema()
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const dibujar = (): void => {
      const w = cv.clientWidth
      const h = cv.clientHeight
      const ctx = cv.getContext('2d')
      if (!ctx || !w || !h) return
      const dpr = window.devicePixelRatio || 1
      cv.width = Math.round(w * dpr)
      cv.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(color).trim()
      for (let x = 0; x < w; x += 3) {
        const a = Math.floor((x / w) * picos.length)
        const b = Math.max(a + 1, Math.floor(((x + 3) / w) * picos.length))
        let m = 0
        for (let i = a; i < b && i < picos.length; i++) if (picos[i] > m) m = picos[i]
        const alto = Math.max(1.5, (m / maximo) * (h - 12))
        ctx.fillRect(x, (h - alto) / 2, 2, alto)
      }
    }
    const obs = new ResizeObserver(dibujar)
    obs.observe(cv)
    return () => obs.disconnect()
  }, [picos, maximo, color, tema])
  return <canvas ref={ref} className={`absolute inset-0 h-full w-full transition-opacity duration-300 ${activa ? 'opacity-95' : 'opacity-20 grayscale'}`} />
}

/** Hora y barra de posición. Se actualiza solo, sin repintar el resto de la pantalla. */
function Reloj({ mez, duracion }: { mez: React.RefObject<Mezclador | null>; duracion: number }): JSX.Element {
  const tr = useTr()
  const [t, setT] = useState(0)
  useEffect(() => {
    const id = window.setInterval(() => setT(mez.current?.posicion() ?? 0), 100)
    return () => window.clearInterval(id)
  }, [mez])
  return (
    <>
      <span className="num w-[112px] shrink-0 text-[14px]">
        {fmt(t, true)} <span className="text-faint">/ {fmt(duracion)}</span>
      </span>
      <input
        type="range"
        aria-label={tr('Posición', 'Position')}
        className="min-w-[120px] flex-1"
        min={0}
        max={Math.max(0.1, duracion)}
        step={0.01}
        value={t}
        style={{ ['--p' as string]: `${duracion ? (t / duracion) * 100 : 0}%` }}
        onChange={(e) => {
          mez.current?.ir(parseFloat(e.target.value))
          setT(parseFloat(e.target.value))
        }}
      />
    </>
  )
}

export function Pistas(): JSX.Element | null {
  const id = useStore((s) => s.pistasId)
  const p = useStore((s) => s.proyectos.find((x) => x.id === s.pistasId))
  const cerrar = useStore((s) => s.cerrarPistas)
  const abrir = useStore((s) => s.abrir)
  const exportarPistas = useStore((s) => s.exportarPistas)
  const exportando = useStore((s) => s.exportando)
  const formatoAjustes = useStore((s) => s.ajustes?.formato ?? 'mp3')
  const mac = useStore((s) => s.info?.plataforma === 'darwin')
  const idioma = useIdioma()
  const tr = useTr()
  const en = idioma === 'en'

  const mez = useRef<Mezclador | null>(null)
  const zona = useRef<HTMLDivElement>(null)
  const [niveles, setNiveles] = useState<Niveles>(inicial)
  const nivelesRef = useRef(niveles)
  nivelesRef.current = niveles
  const [picos, setPicos] = useState<Record<PistaMezcla, Float32Array> | null>(null)
  const [avance, setAvance] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [duracion, setDuracion] = useState(p?.duracion_s ?? 0)
  const [sonando, setSonando] = useState(false)
  const [bucle, setBucle] = useState(false)
  const [volumen, setVolumen] = useState(1)
  const [silencio, setSilencio] = useState(false)
  const [formato, setFormato] = useState<'mp3' | 'wav' | 'flac'>(formatoAjustes)
  const calidad = p?.calidad
  const listo = !!picos

  // cargar las pistas de esta canción
  useEffect(() => {
    if (!id) return
    const m = new Mezclador()
    mez.current = m
    let vivo = true
    setPicos(null)
    setError(null)
    setAvance(0)
    setSonando(false)
    const base = `media://p/${id}/pistas/`
    const urls: Record<string, string> = { voz: `${base}voz.flac`, drums: `${base}drums.flac`, bass: `${base}bass.flac`, other: `${base}other.flac` }
    // en calidad alta la instrumental es mejor que sumar batería + bajo + melodía
    if (calidad === 'alta') urls.inst = `${base}inst.flac`
    m.alTerminar = () => setSonando(false)
    m.cargar(urls, (f) => vivo && setAvance(f))
      .then(async () => {
        if (!vivo) return
        m.aplicar(nivelesRef.current)
        setDuracion(m.duracion)
        const ondas = {} as Record<PistaMezcla, Float32Array>
        for (const k of PISTAS_MEZCLA) {
          // una pista por turno: calcular las cuatro de golpe congela la animación de entrada
          await new Promise<void>((r) => window.setTimeout(r, 0))
          if (!vivo) return
          ondas[k] = m.picos(k)
        }
        setPicos(ondas)
      })
      .catch((e: Error) => vivo && setError(e.message))
    return () => {
      vivo = false
      m.pausar()
      // liberar cientos de MB de audio en plena transición se nota como un tirón: se hace cuando ya ha terminado
      window.setTimeout(() => m.cerrar(), 700)
    }
  }, [id, calidad])

  useEffect(() => {
    mez.current?.aplicar(niveles)
  }, [niveles])

  useEffect(() => {
    mez.current?.volumen(silencio ? 0 : volumen)
  }, [volumen, silencio, listo])

  // cursor sobre las ondas
  useEffect(() => {
    let raf = 0
    let previo = -1
    const paso = (): void => {
      raf = requestAnimationFrame(paso)
      const m = mez.current
      const frac = m && m.duracion ? m.posicion() / m.duracion : 0
      if (Math.abs(frac - previo) < 0.0002) return
      previo = frac
      zona.current?.style.setProperty('--pos', String(frac))
    }
    raf = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(raf)
  }, [])

  const alternar = (): void => {
    const m = mez.current
    if (!m || !listo) return
    if (m.sonando) {
      m.pausar()
      setSonando(false)
    } else {
      setSonando(true)
      void m.tocar()
    }
  }
  const saltar = (s: number): void => mez.current?.ir((mez.current?.posicion() ?? 0) + s)
  const cambiarPista = (k: PistaMezcla, f: (x: { on: boolean; db: number }) => { on: boolean; db: number }): void => setNiveles((n) => ({ ...n, [k]: f(n[k]) }))
  const elegir = (on: PistaMezcla[]): void => setNiveles((n) => Object.fromEntries(PISTAS_MEZCLA.map((k) => [k, { on: on.includes(k), db: n[k].db }])) as Niveles)
  const alternarBucle = (): void => {
    mez.current?.repetir(!bucle)
    setBucle(!bucle)
  }

  useEffect(() => {
    const h = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement
      if (t?.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'range') return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.code === 'Space') {
        e.preventDefault()
        if (t?.tagName === 'BUTTON') t.blur()
        alternar()
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        saltar(e.key === 'ArrowLeft' ? -5 : 5)
      } else if (e.key === 'Home') {
        mez.current?.ir(0)
      } else if (e.key.toLowerCase() === 'm') {
        setSilencio((v) => !v)
      } else if (e.key.toLowerCase() === 'l') {
        alternarBucle()
      } else if (e.key === 'Escape') {
        cerrar()
      } else if (['1', '2', '3', '4'].includes(e.key)) {
        cambiarPista(PISTAS_MEZCLA[Number(e.key) - 1], (x) => ({ ...x, on: !x.on }))
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  if (!id || !p) return null

  const activas = PISTAS_MEZCLA.filter((k) => niveles[k].on)
  const etiqueta = nombreSeleccion(niveles, en)
  const maximo = picos ? Math.max(0.05, ...PISTAS_MEZCLA.map((k) => picos[k].reduce((a, v) => (v > a ? v : a), 0))) : 1

  return (
    <div className="flex h-full flex-col">
      <header className={`drag flex h-16 shrink-0 items-center gap-2 pr-4 ${mac ? 'pl-24' : 'pl-4'}`}>
        <BtnIcono n="atras" titulo={tr('Volver a la biblioteca (Esc)', 'Back to library (Esc)')} onClick={cerrar} />
        <Portada p={p} tam={44} vt />
        <div className="ml-1 min-w-0">
          <div className="display truncate text-[17px] font-semibold leading-tight">{p.titulo}</div>
          <div className="mt-0.5 flex items-center gap-1.5 truncate text-[12px] leading-tight text-soft">
            <span className="truncate">{p.artista || tr('Artista desconocido', 'Unknown artist')}</span>
            {p.bpm && <span className="num shrink-0 rounded-md bg-sunken px-1.5 py-px text-[11px] font-medium">{Math.round(p.bpm)} BPM</span>}
            {p.camelot && <span className="num shrink-0 rounded-md bg-sunken px-1.5 py-px text-[11px] font-medium">{p.camelot}</span>}
            {p.genero && <span className="shrink-0 rounded-md bg-accent-soft px-1.5 py-px text-[11px] font-medium text-accent">{p.genero}</span>}
          </div>
        </div>
        <div className="flex-1" />
        <Btn icono="alargar" onClick={() => void abrir(p.id)} titulo={tr('Abrir el editor del extended', 'Open the extended editor')}>
          {tr('Crear extended', 'Make extended')}
        </Btn>
      </header>
      {exportando.activo && <Barra valor={exportando.fraction} className="absolute inset-x-0 top-0 rounded-none" />}

      <main className="flex min-h-0 flex-1 justify-center px-6 pb-4">
        <div className="flex min-h-0 w-full max-w-[1240px] flex-col gap-3">
          <div className="entra flex flex-wrap items-center gap-1.5 rounded-2xl bg-surface p-1.5 shadow-[0_1px_0_var(--line)]" style={{ ['--i' as string]: 1 }}>
            <span className="display pl-2.5 pr-2 text-[14px] font-semibold">{tr('¿Qué quieres oír?', 'What do you want to hear?')}</span>
            {PRESETS.map((pr) => {
              const activo = mismas(pr.on, activas)
              return (
                <button key={pr.id} type="button" aria-pressed={activo} onClick={() => elegir(pr.on)} className={`no-drag h-9 rounded-xl px-3.5 text-[13px] transition-colors ${activo ? 'bg-accent-soft font-medium text-accent' : 'bg-sunken text-soft hover:text-ink'}`}>
                  {en ? pr.en : pr.es}
                </button>
              )
            })}
            {!listo && !error && (
              <span className="num ml-auto pr-2.5 text-[12px] text-faint">
                {tr('Cargando pistas…', 'Loading stems…')} {Math.round(avance * 100)} %
              </span>
            )}
          </div>

          {error && (
            <div role="alert" className="flex items-start gap-3 rounded-2xl bg-surface p-4 text-[13px] text-danger">
              <Icono n="aviso" size={18} className="mt-0.5 shrink-0" />
              <span>
                {tr('No se pudieron cargar las pistas. Re-analiza la canción desde la biblioteca.', 'Could not load the stems. Re-analyze the track from the library.')} ({error})
              </span>
            </div>
          )}

          <div ref={zona} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto [@media(min-height:780px)]:gap-3">
            {PISTAS_MEZCLA.map((k, i) => {
              const d = DEF[k]
              const x = niveles[k]
              const sola = mismas(activas, [k])
              const nombre = en ? d.en : d.es
              return (
                <div key={k} className="entra flex max-h-[176px] min-h-[74px] flex-1 items-stretch gap-4 rounded-2xl bg-surface p-2 [@media(min-height:780px)]:p-3" style={{ ['--i' as string]: 2 + i }}>
                  <div className="flex w-[240px] shrink-0 flex-col justify-center gap-1 pl-1 [@media(min-height:780px)]:gap-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full transition-transform duration-300" style={{ background: `var(${d.color})`, transform: x.on ? 'scale(1.25)' : 'scale(0.8)' }} />
                      <div className="min-w-0 flex-1">
                        <div className={`display truncate text-[16px] font-semibold leading-tight transition-colors ${x.on ? '' : 'text-faint'}`}>{nombre}</div>
                        <div className="hidden truncate text-[12px] leading-tight text-faint [@media(min-height:780px)]:block">{en ? d.ayudaEn : d.ayudaEs}</div>
                      </div>
                      <Interruptor etiqueta={nombre} valor={x.on} onChange={(v) => cambiarPista(k, (a) => ({ ...a, on: v }))} />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-pressed={sola}
                        title={tr(`Oír solo: ${nombre}`, `Solo: ${nombre}`)}
                        onClick={() => elegir([k])}
                        className={`no-drag h-7 shrink-0 rounded-lg px-2.5 text-[12px] transition-colors ${sola ? 'bg-accent-soft font-medium text-accent' : 'bg-sunken text-soft hover:text-ink'}`}
                      >
                        Solo
                      </button>
                      <input
                        type="range"
                        aria-label={tr(`Volumen de ${nombre}`, `${nombre} volume`)}
                        title={tr('Doble clic para volver a 0 dB', 'Double-click to reset to 0 dB')}
                        className={`min-w-0 flex-1 transition-opacity ${x.on ? '' : 'opacity-35'}`}
                        min={-12}
                        max={6}
                        step={0.5}
                        value={x.db}
                        style={{ ['--p' as string]: `${((x.db + 12) / 18) * 100}%` }}
                        onChange={(ev) => cambiarPista(k, (a) => ({ ...a, db: parseFloat(ev.target.value) }))}
                        onDoubleClick={() => cambiarPista(k, (a) => ({ ...a, db: 0 }))}
                      />
                      <span className="num w-[50px] shrink-0 text-right text-[12px] text-soft">
                        {x.db > 0 ? '+' : ''}
                        {en ? x.db : String(x.db).replace('.', ',')} dB
                      </span>
                    </div>
                  </div>
                  <div
                    className={`relative min-w-0 flex-1 cursor-pointer overflow-hidden rounded-xl ${listo ? 'bg-sunken' : error ? 'bg-sunken' : 'esqueleto'}`}
                    onPointerDown={(ev) => {
                      const r = ev.currentTarget.getBoundingClientRect()
                      if (listo) mez.current?.ir(((ev.clientX - r.left) / r.width) * duracion)
                    }}
                  >
                    {picos && (
                      <div className="aparecer absolute inset-0">
                        <Onda picos={picos[k]} maximo={maximo} color={d.color} activa={x.on} />
                      </div>
                    )}
                    {listo && (
                      <div className="pointer-events-none absolute inset-0" style={{ transform: 'translateX(calc(var(--pos, 0) * 100%))' }}>
                        <div className="h-full w-[2px] bg-ink" />
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          <div className="entra shrink-0 rounded-2xl bg-surface px-4 py-3 shadow-[0_-12px_32px_-20px_rgb(0_0_0/0.35),0_1px_0_var(--line)]" style={{ ['--i' as string]: 6 }}>
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
              <BotonT n="inicio" titulo={tr('Ir al principio (Inicio)', 'Go to start (Home)')} onClick={() => mez.current?.ir(0)} />
              <BotonT n="atras5" titulo={tr('Retroceder 5 segundos (←)', 'Back 5 seconds (←)')} onClick={() => saltar(-5)} />
              <BotonT grande n={sonando ? 'pause' : 'play'} titulo={sonando ? tr('Pausar (Espacio)', 'Pause (Space)') : tr('Reproducir (Espacio)', 'Play (Space)')} onClick={alternar} />
              <BotonT n="adelante5" titulo={tr('Adelantar 5 segundos (→)', 'Forward 5 seconds (→)')} onClick={() => saltar(5)} />
              <BotonT n="repetir" titulo={tr('Repetir en bucle (L)', 'Loop (L)')} activo={bucle} onClick={alternarBucle} />
              <div className="ml-3 flex min-w-[260px] flex-1 items-center gap-3">
                <Reloj mez={mez} duracion={duracion} />
              </div>
              <BotonT n={silencio || volumen === 0 ? 'silencio' : 'volumen'} titulo={tr('Silenciar (M)', 'Mute (M)')} activo={silencio} onClick={() => setSilencio((v) => !v)} />
              <input type="range" aria-label={tr('Volumen', 'Volume')} style={{ width: 74, ['--p' as string]: `${(silencio ? 0 : volumen) * 100}%` }} min={0} max={1} step={0.01} value={silencio ? 0 : volumen} onChange={(e) => { setVolumen(parseFloat(e.target.value)); setSilencio(false) }} />
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14px]">
                  {etiqueta ? (
                    <>
                      <span className="text-faint">{tr('Vas a descargar:', 'You will download:')}</span> <b className="font-semibold">{etiqueta}</b>
                    </>
                  ) : (
                    <span className="text-faint">{tr('Enciende al menos una pista para descargar.', 'Turn on at least one stem to download.')}</span>
                  )}
                </div>
                <div className="hidden truncate text-[12px] text-faint [@media(min-height:780px)]:block">{tr('Un solo archivo, con lo que estás oyendo y su volumen.', 'One file with exactly what you hear, at those levels.')}</div>
              </div>
              <Segmentado valor={formato} opciones={[{ v: 'mp3', t: 'MP3' }, { v: 'wav', t: 'WAV' }, { v: 'flac', t: 'FLAC' }]} onChange={setFormato} />
              <Btn variante="primario" tam="lg" icono="bajar" disabled={!etiqueta || !listo || exportando.activo} onClick={() => etiqueta && void exportarPistas(p.id, { niveles: nivelesParaExportar(niveles), etiqueta, formato })}>
                {exportando.activo ? tr('Guardando…', 'Saving…') : `${tr('Descargar', 'Download')} ${formato.toUpperCase()}`}
              </Btn>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
