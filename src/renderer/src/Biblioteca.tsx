import { useEffect, useRef, useState } from 'react'
import { useIdioma, useTr } from './i18n'
import { useStore } from './store'
import type { Proyecto } from './types'
import { Barra, Btn, BtnIcono, Icono, Segmentado } from './ui'
import { fmt } from './util'

export function Cabecera({ derecha }: { derecha?: React.ReactNode }): JSX.Element {
  const { irA, ajustes, guardarAjustes } = useStore()
  const idioma = useIdioma()
  const tr = useTr()
  const mac = useStore((s) => s.info?.plataforma === 'darwin')
  return (
    <header className={`drag flex h-14 shrink-0 items-center justify-between pr-4 ${mac ? 'pl-24' : 'pl-6'}`}>
      <div className="display text-[22px] font-extrabold tracking-tight">Alargo</div>
      <div className="flex items-center gap-1">
        {derecha}
        {ajustes && (
          <button
            type="button"
            title={tr('Cambiar idioma a inglés', 'Switch language to Spanish')}
            onClick={() => void guardarAjustes({ idioma: idioma === 'es' ? 'en' : 'es' })}
            className="no-drag mr-1 h-7 rounded-lg bg-sunken px-2 text-[11px] font-semibold uppercase tracking-wide text-soft hover:text-ink"
          >
            {idioma.toUpperCase()}
          </button>
        )}
        <BtnIcono n="ajustes" titulo={tr('Ajustes', 'Settings')} onClick={() => irA('ajustes')} />
      </div>
    </header>
  )
}

function Instalador(): JSX.Element {
  const { motor, instalacion, instalar, ajustes, info } = useStore()
  const tr = useTr()
  const hw = info?.hardware
  const [calidad, setCalidad] = useState<'alta' | 'rapida'>(ajustes?.calidad ?? hw?.calidadRecomendada ?? 'alta')
  const activa = instalacion?.activa
  const rec = hw?.calidadRecomendada
  return (
    <div className="mx-auto w-full max-w-[640px] rounded-3xl bg-surface p-10 shadow-[0_1px_0_var(--line)]">
      <h1 className="display text-[30px] font-bold leading-tight">{tr('Antes de empezar', 'Before you start')}</h1>
      <p className="mt-3 max-w-[52ch] text-[15px] text-soft">
        {tr(
          'Alargo trabaja con modelos de inteligencia artificial que se ejecutan en tu ordenador. Hay que descargarlos una sola vez; después funciona sin internet y sin límites.',
          'Alargo uses local AI models running on your computer. They download once; after that it works offline with no limits.'
        )}
      </p>
      {hw && (
        <div className="mt-5 rounded-2xl bg-sunken px-4 py-3 text-[13px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-ink">{hw.aceleracion}</span>
            <span className="text-soft">{hw.gpu ? `${hw.gpu}${hw.vramMb ? ` · ${Math.round(hw.vramMb / 1024)} GB VRAM` : ''}` : hw.cpu} · {hw.ramGb} GB RAM</span>
          </div>
          {hw.aviso && <p className="mt-1.5 text-[12px] leading-snug text-soft">{hw.aviso}</p>}
        </div>
      )}
      <div className="mt-6 flex flex-col gap-3">
        {([
          ['alta', tr('Alta calidad', 'High quality'), tr(`Separa la voz con el mejor modelo disponible (BS-Roformer).${hw ? ` ${hw.tiempoEstimadoAlta}.` : ''}`, `Best vocal separation using BS-Roformer.${hw ? ` ${hw.tiempoEstimadoAlta}.` : ''}`), '2,1 GB'],
          ['rapida', tr('Rápida', 'Fast'), tr(`Muy buena calidad y mucho más veloz.${hw ? ` ${hw.tiempoEstimadoRapida}.` : ''}`, `Great quality and much faster.${hw ? ` ${hw.tiempoEstimadoRapida}.` : ''}`), '1,5 GB']
        ] as const).map(([v, t, d, peso]) => (
          <button key={v} type="button" disabled={activa} onClick={() => setCalidad(v)} className={`flex items-start gap-4 rounded-2xl border p-4 text-left transition-colors ${calidad === v ? 'border-accent bg-accent-soft' : 'border-line hover:border-faint'}`}>
            <span className={`mt-1 grid h-4 w-4 shrink-0 place-items-center rounded-full border-2 ${calidad === v ? 'border-accent' : 'border-faint'}`}>{calidad === v && <span className="h-2 w-2 rounded-full bg-accent" />}</span>
            <span className="flex-1">
              <span className="flex items-center gap-2 font-semibold">
                {t}
                {rec === v && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">{tr('Recomendada para tu equipo', 'Recommended for your PC')}</span>}
              </span>
              <span className="mt-0.5 block text-[13px] text-soft">{d}</span>
            </span>
            <span className="num text-[13px] text-soft">{peso}</span>
          </button>
        ))}
      </div>
      {activa ? (
        <div className="mt-8">
          <div className="mb-2 flex items-baseline justify-between text-[13px]">
            <span className="font-medium">{instalacion?.fase}</span>
            <span className="num text-soft">{Math.round((instalacion?.fraction ?? 0) * 100)} %</span>
          </div>
          <Barra valor={instalacion?.fraction ?? 0} />
          <p className="mt-2 truncate text-[12px] text-faint">{instalacion?.detalle ?? tr('Puede tardar unos minutos según tu conexión.', 'This may take a few minutes depending on your connection.')}</p>
        </div>
      ) : (
        <div className="mt-8 flex items-center gap-4">
          <Btn variante="primario" tam="lg" icono="bajar" onClick={() => void instalar(calidad)}>
            {tr('Descargar e instalar', 'Download & install')}
          </Btn>
          <span className="text-[13px] text-faint">{motor?.motorListo ? tr('Faltan solo los modelos.', 'Only models missing.') : tr('Necesitas conexión a internet.', 'Internet connection required.')}</span>
        </div>
      )}
      {instalacion?.error && (
        <div role="alert" className="mt-5 rounded-xl bg-sunken p-3 text-[13px] text-danger">
          {tr('No se pudo completar: ', 'Setup failed: ')}{instalacion.error}
        </div>
      )}
    </div>
  )
}

type TamSoltar = 'grande' | 'normal' | 'compacto'

// Barras del icono de la app (y1, y2 en una caja de 1024): la misma onda que se ve en el Dock / la barra de tareas.
const ONDA: [number, number][] = [[385, 640], [388, 637], [395, 630], [342, 684], [312, 714], [361, 664], [365, 660], [316, 710], [341, 685], [399, 627], [403, 623]]

/**
 * Logotipo = el icono de la app, quieto. Solo reacciona con un destello que lo cruza una vez
 * (al pasar el ratón o cuando `latido` cambia, p. ej. al añadir una canción).
 */
function Marca({ tam = 40, latido = 0 }: { tam?: number; latido?: number }): JSX.Element {
  const [brillo, setBrillo] = useState(false)
  const primero = useRef(true)
  useEffect(() => {
    if (primero.current) {
      primero.current = false
      return
    }
    setBrillo(true)
  }, [latido])
  useEffect(() => {
    if (!brillo) return
    const t = window.setTimeout(() => setBrillo(false), 900)
    return () => window.clearTimeout(t)
  }, [brillo])
  return (
    <span
      className="marca relative block shrink-0 overflow-hidden rounded-[24%] shadow-[0_6px_18px_-8px_rgb(58_63_240/0.7)]"
      style={{ width: tam, height: tam }}
      onMouseEnter={() => setBrillo(true)}
      aria-hidden="true"
    >
      <svg viewBox="0 0 1024 1024" width={tam} height={tam} className="block">
        <defs>
          <linearGradient id="marca-fondo" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#4549f2" />
            <stop offset="1" stopColor="#2f33d6" />
          </linearGradient>
        </defs>
        <rect width="1024" height="1024" fill="url(#marca-fondo)" />
        {ONDA.map(([y1, y2], i) => (
          <rect key={i} x={136 + i * 71} y={y1} width={42} height={y2 - y1} rx={21} fill="#fff" opacity={0.68 + (i / (ONDA.length - 1)) * 0.32} />
        ))}
      </svg>
      {brillo && <span className="destello pointer-events-none absolute inset-y-0 w-1/2" />}
    </span>
  )
}

/** Retrasa el paso a compacto para que primero se vea el rebote y luego se pliegue hacia arriba. */
function useRetrasado<T>(valor: T, ms: number, cuando: (v: T) => boolean): T {
  const [v, setV] = useState(valor)
  useEffect(() => {
    if (!cuando(valor)) {
      setV(valor)
      return
    }
    const t = window.setTimeout(() => setV(valor), ms)
    return () => window.clearTimeout(t)
  }, [valor]) // eslint-disable-line react-hooks/exhaustive-deps
  return v
}

/** Mantiene en pantalla los elementos que desaparecen de una lista durante `ms`, marcados como `fuera`, para animar su salida. */
function useConSalida<T>(items: T[], clave: (x: T) => string, ms = 360): { x: T; fuera: boolean }[] {
  const [salientes, setSalientes] = useState<Map<string, { x: T; i: number }>>(new Map())
  const previos = useRef<T[]>(items)
  const claves = items.map(clave).join('|')
  useEffect(() => {
    const ahora = new Set(items.map(clave))
    const idos = previos.current.map((x, i) => ({ x, i })).filter(({ x }) => !ahora.has(clave(x)))
    previos.current = items
    if (!idos.length) return
    setSalientes((m) => {
      const n = new Map(m)
      idos.forEach((o) => n.set(clave(o.x), o))
      return n
    })
    window.setTimeout(() => {
      setSalientes((m) => {
        const n = new Map(m)
        idos.forEach((o) => n.delete(clave(o.x)))
        return n
      })
    }, ms)
  }, [claves]) // eslint-disable-line react-hooks/exhaustive-deps
  const res = items.map((x) => ({ x, fuera: false }))
  salientes.forEach(({ x, i }, k) => {
    if (!items.some((y) => clave(y) === k)) res.splice(Math.min(i, res.length), 0, { x, fuera: true })
  })
  return res
}

function Soltar({ tam: tamPedido, latido }: { tam: TamSoltar; latido: number }): JSX.Element {
  const { elegirArchivos, ajustes, irA } = useStore()
  const tr = useTr()
  const [rebote, setRebote] = useState(false)
  const [entrando, setEntrando] = useState(true) // animación de despliegue (al montar y al volver a ser grande)
  const tam = useRetrasado(tamPedido, 420, (t) => t === 'compacto')
  const previo = useRef(tam)
  useEffect(() => {
    // Cada vez que vuelve a ser la zona grande (p. ej. al borrar la última canción) se despliega otra vez.
    if (tam === 'grande' && previo.current !== 'grande') setEntrando(true)
    previo.current = tam
  }, [tam])
  useEffect(() => {
    if (!entrando) return
    const t = window.setTimeout(() => setEntrando(false), 800)
    return () => window.clearTimeout(t)
  }, [entrando])
  useEffect(() => {
    if (!rebote) return
    const t = window.setTimeout(() => setRebote(false), 460)
    return () => window.clearTimeout(t)
  }, [rebote])
  const compacto = tam === 'compacto'
  const grande = tam === 'grande'
  const mac = useStore((s) => s.info?.plataforma === 'darwin')
  return (
    <div
      className={`${entrando ? 'extender' : ''} no-drag relative mx-auto w-full text-center transition-[padding,max-width,border-radius,background-color,border-color,box-shadow] duration-500 ease-[cubic-bezier(0.3,0.8,0.2,1)] ${
        compacto
          ? 'max-w-[min(100%,1040px)] rounded-[20px] border border-line bg-surface p-2 shadow-[0_1px_0_var(--line),0_12px_32px_-18px_rgb(0_0_0/0.35)]'
          : `rounded-[32px] border-2 border-dashed ${grande ? 'max-w-[900px] border-accent/35 bg-surface/50 px-12 pb-11 pt-12' : 'max-w-[800px] border-line px-10 py-10'}`
      } ${rebote ? 'rebote' : ''}`}
    >
      {grande && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[30px]">
          <div className="absolute -top-32 left-1/2 h-72 w-[560px] -translate-x-1/2 rounded-full bg-accent/15 blur-3xl" />
        </div>
      )}
      <div className="plegable" data-cerrado={compacto}>
        <div className="relative flex flex-col items-center">
          <Marca tam={grande ? 76 : 56} latido={latido} />
          <h1 className={`display font-bold leading-[1.05] tracking-tight transition-[font-size,margin] duration-500 ${grande ? 'mt-7 text-[clamp(34px,3.6vw,50px)]' : 'mt-5 text-[clamp(28px,3vw,36px)]'} text-balance`}>
            {tr('Suelta una canción para alargarla', 'Drop a track to extend it')}
          </h1>
          <p className={`mt-3 max-w-[54ch] text-soft ${grande ? 'text-[16px]' : 'text-[15px]'}`}>
            {tr('Alargo añade una intro instrumental con ritmo para mezclar y deja el último estribillo en acapela. Después lo ajustas todo a tu gusto.', 'Alargo adds a rhythm-tight instrumental intro and tail acapella/outro. Fine-tune everything afterwards.')}
          </p>
          <div className="mt-7 flex items-center gap-3">
            <Btn variante="primario" tam="lg" icono="subir" onClick={() => void elegirArchivos()}>
              {tr('Elegir archivos', 'Choose files')}
            </Btn>
            <button type="button" onClick={() => irA('ajustes')} className="no-drag text-[13px] text-soft underline-offset-4 hover:text-ink hover:underline">
              {ajustes?.calidad === 'alta' ? tr('Calidad alta', 'High quality') : tr('Calidad rápida', 'Fast quality')}
            </button>
          </div>
          <p className="mt-4 text-[12px] text-faint">{tr('MP3, WAV, FLAC, M4A, OGG y más. Todo ocurre en tu ordenador.', 'MP3, WAV, FLAC, M4A, OGG & more. Everything runs locally.')}</p>
          <div className="mb-5 mt-7 flex w-full max-w-[560px] items-center gap-3 text-[12px] text-faint">
            <span className="h-px flex-1 bg-line" />
            {tr('o pega un enlace de Spotify', 'or paste a Spotify link')}
            <span className="h-px flex-1 bg-line" />
          </div>
        </div>
      </div>
      <div className={`relative flex items-center ${compacto ? 'gap-2' : 'justify-center'}`}>
        {compacto && (
          <>
            <Marca tam={44} latido={latido} />
            <button
              type="button"
              onClick={() => void elegirArchivos()}
              title={tr('O arrastra archivos a la ventana', 'Or drag files onto the window')}
              className="no-drag flex h-11 shrink-0 items-center gap-2 rounded-[14px] px-3.5 text-[14px] font-medium text-ink transition-colors hover:bg-sunken"
            >
              <Icono n="mas" size={17} trazo={2} className="text-accent" />
              {tr('Añadir canción', 'Add track')}
            </button>
            <span className="h-7 w-px shrink-0 bg-line" />
          </>
        )}
        <EntradaSpotify variante={compacto ? 'barra' : 'hero'} grande={grande} mac={mac} onEnviar={() => setRebote(true)} />
      </div>
    </div>
  )
}

type CandidatoYt = { url: string; titulo: string; canal: string; duracionS: number; puntos: number }

const esEnlaceSpotify = (t: string): boolean => /open\.spotify\.com\/(intl-[a-z]+\/)?track\/|^spotify:track:/i.test(t.trim())

function EntradaSpotify({ variante, grande, mac, onEnviar }: { variante: 'hero' | 'barra'; grande?: boolean; mac?: boolean; onEnviar: () => void }): JSX.Element {
  const tr = useTr()
  const estado = useStore((s) => s.spotify)
  const setEstado = useStore((s) => s.setSpotify)
  const activo = estado?.fase === 'buscando' || estado?.fase === 'descargando'
  const [enlace, setEnlace] = useState('')
  const [buscandoOpc, setBuscandoOpc] = useState(false)
  const [candidatos, setCandidatos] = useState<CandidatoYt[] | null>(null)
  const [realce, setRealce] = useState(false)
  useEffect(() => {
    if (!realce) return
    const t = window.setTimeout(() => setRealce(false), 720)
    return () => window.clearTimeout(t)
  }, [realce])

  useEffect(() => {
    if (estado?.fase === 'listo') {
      setEnlace('')
      setCandidatos(null)
    }
  }, [estado?.fase])

  const enviar = (ytUrl?: string): void => {
    const url = enlace.trim()
    if (!url || activo || buscandoOpc) return
    onEnviar()
    setEstado({ fase: 'buscando', mensaje: tr('Buscando la canción…', 'Fetching track…') })
    setCandidatos(null)
    void window.api.proyectos.desdeSpotify(url, ytUrl)
  }

  const verOpciones = async (): Promise<void> => {
    const url = enlace.trim()
    if (!url || activo || buscandoOpc) return
    setBuscandoOpc(true)
    setEstado({ fase: 'buscando', mensaje: tr('Buscando versiones en YouTube…', 'Searching YouTube versions…') })
    setCandidatos(null)
    try {
      const r = await window.api.proyectos.buscarSpotify(url)
      if (!r.ok) {
        setEstado({ fase: 'error', error: r.error ?? tr('No se pudieron buscar versiones', 'Could not fetch versions') })
        return
      }
      if (!r.candidatos?.length) {
        setEstado({ fase: 'error', error: tr('No se encontraron coincidencias fiables en YouTube.', 'No reliable YouTube match found.') })
        return
      }
      setEstado(null)
      setCandidatos(r.candidatos)
    } catch (e: any) {
      setEstado({ fase: 'error', error: e?.message ?? tr('No se pudieron buscar versiones', 'Could not fetch versions') })
    } finally {
      setBuscandoOpc(false)
    }
  }

  const ocupado = activo || buscandoOpc
  const valido = esEnlaceSpotify(enlace)
  const conTexto = enlace.trim().length > 0
  const barra = variante === 'barra'
  const caja = barra
    ? `h-11 rounded-[14px] px-2 ${valido ? 'bg-accent-soft/60' : 'hover:bg-sunken/70 focus-within:bg-sunken/70'}`
    : `rounded-2xl border bg-surface pl-4 pr-1.5 shadow-sm ${grande ? 'h-14' : 'h-12'} ${valido ? 'border-accent' : 'border-line focus-within:border-accent'}`
  return (
    <div className={`relative min-w-0 flex-1 text-left ${barra ? '' : grande ? 'max-w-[600px]' : 'max-w-[580px]'}`}>
      <div className={`flex items-center gap-2 transition-[background-color,border-color] duration-200 ${caja} ${realce ? 'realce' : ''}`}>
        <Icono n="enlace" size={grande ? 18 : 16} className={`shrink-0 transition-colors ${valido ? 'text-accent' : 'text-faint'}`} />
        <input
          type="text"
          value={enlace}
          aria-label={tr('Enlace de una canción de Spotify', 'Spotify track link')}
          onChange={(e) => {
            setEnlace(e.target.value)
            setCandidatos(null)
            if (estado?.fase === 'error') setEstado(null)
          }}
          onPaste={(e) => {
            const t = e.clipboardData.getData('text')
            if (esEnlaceSpotify(t) && !ocupado) {
              e.preventDefault()
              setEnlace(t.trim())
              setRealce(true)
            }
          }}
          onKeyDown={(e) => e.key === 'Enter' && enviar()}
          disabled={ocupado}
          placeholder={barra ? tr('Pega un enlace de Spotify', 'Paste a Spotify link') : 'https://open.spotify.com/track/…'}
          className={`sin-anillo no-drag min-w-0 flex-1 bg-transparent outline-none placeholder:text-faint disabled:opacity-60 ${grande ? 'text-[15px]' : 'text-[14px]'}`}
        />
        {!conTexto && !ocupado && (
          <kbd className="hidden shrink-0 rounded-md border border-line px-1.5 py-0.5 font-sans text-[11px] text-faint sm:inline">{mac ? '⌘ V' : 'Ctrl V'}</kbd>
        )}
        <div className={`flex shrink-0 items-center gap-1 overflow-hidden transition-[max-width,opacity] duration-300 ease-out ${conTexto || ocupado ? 'max-w-[320px] opacity-100' : 'max-w-0 opacity-0'}`}>
          <Btn tam="sm" variante="fantasma" onClick={() => void verOpciones()} disabled={!conTexto || ocupado} titulo={tr('Ver varias coincidencias de YouTube antes de descargar', 'Pick YouTube version before downloading')}>
            {buscandoOpc ? '…' : tr('Elegir versión', 'Pick audio')}
          </Btn>
          <Btn variante="primario" tam="sm" icono="bajar" onClick={() => enviar()} disabled={!conTexto || ocupado}>
            {tr('Descargar', 'Download')}
          </Btn>
        </div>
      </div>
      {candidatos && (
        <ul className="aparecer absolute inset-x-0 top-full z-30 mt-2 rounded-2xl border border-line bg-surface p-1.5 shadow-xl">
          {candidatos.map((c) => (
            <li key={c.url}>
              <button type="button" onClick={() => enviar(c.url)} className="no-drag flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-[12px] hover:bg-sunken">
                <span className="min-w-0 flex-1 truncate">
                  <b className="font-medium text-ink">{c.titulo}</b>
                  <span className="ml-2 text-faint">{c.canal}</span>
                </span>
                {c.duracionS > 0 && <span className="num shrink-0 text-soft">{fmt(c.duracionS)}</span>}
              </button>
            </li>
          ))}
          <li>
            <button type="button" onClick={() => setCandidatos(null)} className="no-drag w-full rounded-xl px-3 py-1.5 text-[12px] text-faint hover:text-ink">
              {tr('Cerrar', 'Close')}
            </button>
          </li>
        </ul>
      )}
      {estado?.fase === 'error' && (
        <p role="alert" className="aparecer absolute inset-x-0 top-full z-20 mt-2 px-2 text-[12px] text-danger">
          {estado.error ?? tr('Error desconocido', 'Unknown error')}
        </p>
      )}
    </div>
  )
}

type EstadoSpotify = NonNullable<ReturnType<typeof useStore.getState>['spotify']>

/** Tarjeta que aparece (y se pliega al terminar) cuando se descarga una canción desde Spotify. */
function TarjetaDescarga(): JSX.Element {
  const tr = useTr()
  const actual = useStore((s) => s.spotify)
  const setEstado = useStore((s) => s.setSpotify)
  const visible = !!actual && actual.fase !== 'error'
  const ultimo = useRef<EstadoSpotify | null>(null)
  if (visible) ultimo.current = actual
  const estado = ultimo.current
  const listo = estado?.fase === 'listo'
  const conProgreso = estado?.fase === 'descargando' && estado.progreso != null
  return (
    <div className="plegable" data-cerrado={!visible}>
      <div>
        {estado && (
          <div className="aparecer mt-5 flex items-center gap-4 rounded-3xl bg-surface p-5 shadow-[0_1px_0_var(--line)]">
            <div className={`grid h-14 w-14 shrink-0 place-items-center rounded-2xl transition-colors duration-300 ${listo ? 'bg-accent text-accent-ink' : 'bg-accent-soft text-accent'}`}>
              {listo ? <Icono n="ok" size={26} trazo={2.4} className="portada-in" /> : <Icono n="bajar" size={24} className="flotar" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate text-[15px] font-semibold">
                  {listo ? tr('Descargada. Empezando el análisis…', 'Downloaded. Starting analysis…') : estado.fase === 'buscando' ? tr('Buscando la canción', 'Looking up the track') : tr('Descargando', 'Downloading')}
                </span>
                {conProgreso && <span className="num text-[13px] text-soft">{Math.round((estado.progreso ?? 0) * 100)} %</span>}
              </div>
              <div className="mt-0.5 truncate text-[13px] text-soft">{estado.mensaje ?? ''}</div>
              {conProgreso || listo ? <Barra valor={listo ? 1 : (estado.progreso ?? 0)} className="mt-3" /> : <div className="indeterminada mt-3 h-[3px] w-full rounded-full bg-line" />}
            </div>
            {!listo && (
              <Btn
                tam="sm"
                variante="fantasma"
                onClick={() => {
                  void window.api.proyectos.cancelarSpotify()
                  setEstado(null)
                }}
              >
                {tr('Cancelar', 'Cancel')}
              </Btn>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/** Portada del proyecto con animación de aparición cuando llega (o un marcador quieto mientras tanto). */
function Portada({ p, tam, animar }: { p: Proyecto; tam: number; animar?: boolean }): JSX.Element {
  const [error, setError] = useState(false)
  const radio = tam >= 64 ? 'rounded-2xl' : 'rounded-xl'
  if (p.portada && !error) {
    return (
      <img
        src={`media://p/${p.id}/pistas/portada.jpg`}
        alt=""
        onError={() => setError(true)}
        className={`${radio} shrink-0 object-cover shadow-md ${animar ? 'portada-in' : ''}`}
        style={{ width: tam, height: tam }}
        draggable={false}
      />
    )
  }
  return (
    <div className={`${radio} grid shrink-0 place-items-center bg-sunken text-faint`} style={{ width: tam, height: tam }}>
      <Icono n="nota" size={Math.round(tam * 0.4)} />
    </div>
  )
}

const PASOS_ALTA = [
  { t: 'Preparar el audio', d: 'Se convierte la canción a un formato de trabajo.' },
  { t: 'Separar el ritmo y el bajo', d: 'La IA aísla la batería y el bajo para poder hacer la intro con ritmo.' },
  { t: 'Separar la voz', d: 'La IA aísla la voz del resto. Es el paso más largo y el que da la mejor calidad para la acapela.' },
  { t: 'Buscar el ritmo y la estructura', d: 'Se detectan el tempo, los compases, dónde entra la voz y cuál es el último estribillo.' }
]
const PASOS_RAPIDA = [PASOS_ALTA[0], { t: 'Separar las pistas', d: 'La IA separa la voz, la batería, el bajo y el resto de la canción.' }, PASOS_ALTA[3]]

function indicePaso(etapa: string | undefined, alta: boolean): number {
  const e = (etapa ?? '').toLowerCase()
  if (e.includes('preparando')) return 0
  if (e.includes('separando la voz')) return 2
  if (e.includes('separando')) return 1
  return alta ? 3 : 2
}

const mmss = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function Analizando({ p, posicion }: { p: Proyecto; posicion: number }): JSX.Element {
  const tr = useTr()
  const idioma = useIdioma()
  const [ahora, setAhora] = useState(Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setAhora(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])
  const alta = p.calidad === 'alta'
  const pasos = alta
    ? (idioma === 'en'
        ? [
            { t: 'Prepare audio', d: 'Converting the track to a working audio format.' },
            { t: 'Separate rhythm & bass', d: 'AI isolates drums and bass for the intro groove.' },
            { t: 'Separate vocals', d: 'AI isolates vocals with highest clarity for the acapella.' },
            { t: 'Detect tempo & structure', d: 'Finding BPM, bars, vocal entry cues, and final chorus.' }
          ]
        : PASOS_ALTA)
    : (idioma === 'en'
        ? [
            { t: 'Prepare audio', d: 'Converting the track to a working audio format.' },
            { t: 'Separate stems', d: 'AI splits vocals, drums, bass, and instruments.' },
            { t: 'Detect tempo & structure', d: 'Finding BPM, bars, vocal entry cues, and final chorus.' }
          ]
        : PASOS_RAPIDA)
  const enCola = p.estado === 'en_cola'
  const i = enCola ? -1 : indicePaso(p.etapa, alta)
  const frac = p.progreso ?? 0
  const transcurrido = p.inicio ? ahora - p.inicio : 0
  const restante = !enCola && frac > 0.08 && p.inicio ? (transcurrido / frac) * (1 - frac) : null
  return (
    <div className={`@container relative overflow-hidden rounded-3xl bg-surface shadow-[0_1px_0_var(--line)] transition-[padding] duration-500 ${enCola ? 'p-5' : 'p-7'}`}>
      {p.portada && (
        <img
          src={`media://p/${p.id}/pistas/portada.jpg`}
          alt=""
          aria-hidden="true"
          className={`pointer-events-none absolute -right-16 -top-16 h-72 w-72 scale-125 object-cover blur-3xl transition-opacity duration-700 ${enCola ? 'opacity-15' : 'opacity-30'}`}
          draggable={false}
        />
      )}
      <div className="relative flex items-center justify-between gap-4">
        <Portada p={p} tam={enCola ? 64 : 96} animar />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[12px] text-accent">
            <span className={`inline-block h-2 w-2 rounded-full ${enCola ? 'bg-faint' : 'pulso bg-accent'}`} />
            <span className={enCola ? 'text-soft' : ''}>
              {enCola
                ? posicion <= 1
                  ? tr('En cola: empieza cuando termine la canción de arriba', 'Queued: starts after the track above')
                  : tr(`En cola: ${posicion} canciones por delante`, `Queued: ${posicion} tracks ahead`)
                : tr('Analizando con inteligencia artificial', 'Analyzing with local AI')}
            </span>
          </div>
          <h2 className={`display mt-1 truncate font-bold leading-tight ${enCola ? 'text-[19px]' : 'text-[26px]'}`}>{p.titulo || tr('Canción', 'Track')}</h2>
          {p.artista && <div className="truncate text-[13px] text-soft">{p.artista}</div>}
        </div>
        <Btn tam="sm" variante="fantasma" onClick={() => void window.api.proyectos.cancelar(p.id)}>{enCola ? tr('Quitar', 'Remove') : tr('Cancelar', 'Cancel')}</Btn>
      </div>

      {!enCola && (
        <div className="relative mt-6 grid gap-x-10 gap-y-6 @2xl:grid-cols-[1fr_minmax(260px,0.9fr)]">
          <div>
            <div className="flex items-baseline justify-between text-[13px]">
              <span className="font-medium">{pasos[i]?.t}…</span>
              <span className="num text-[15px] font-semibold text-ink">{Math.round(frac * 100)} %</span>
            </div>
            <Barra valor={frac} className="mt-2" />
            <div className="num mt-2 flex flex-wrap gap-x-5 text-[12px] text-faint">
              <span>{tr('Llevamos ', 'Elapsed ')}{mmss(transcurrido)}</span>
              {restante !== null && <span>{restante < 90000 ? tr('Quedan unos segundos (aprox.)', 'Seconds left (approx.)') : tr(`Quedan unos ${Math.max(1, Math.round(restante / 60000))} min (aprox.)`, `About ${Math.max(1, Math.round(restante / 60000))} min left (approx.)`)}</span>}
            </div>
            <p className="mt-5 text-[12px] leading-relaxed text-faint">
              {alta
                ? tr('La calidad alta usa modelos grandes: varios minutos por canción es normal.', 'High quality uses large models: a few minutes per track is normal.')
                : tr('Unos minutos por canción es normal.', 'A few minutes per track is normal.')}{' '}
              {tr('Puedes usar otras apps, pero no cierres Alargo. Solo se hace una vez: después, editar es instantáneo.', 'Feel free to switch apps, just keep Alargo open. It only happens once: editing afterwards is instant.')}
            </p>
          </div>
          <ol className="grid content-start gap-3">
            {pasos.map((x, k) => (
              <li key={x.t} className={`flex gap-3 transition-opacity duration-500 ${k > i ? 'opacity-45' : ''}`}>
                <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] transition-colors duration-500 ${k < i ? 'bg-accent text-accent-ink' : k === i ? 'border-2 border-accent text-accent' : 'border border-faint text-faint'}`}>
                  {k < i ? <Icono n="ok" size={12} trazo={2.4} className="portada-in" /> : k + 1}
                </span>
                <span className="min-w-0">
                  <span className={`block text-[14px] ${k === i ? 'font-semibold' : ''}`}>{x.t}</span>
                  {k === i && <span className="aparecer block text-[13px] leading-snug text-soft">{x.d}</span>}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  )
}

function Fila({ p, orden }: { p: Proyecto; orden: number }): JSX.Element {
  const { abrir, avisar } = useStore()
  const tr = useTr()
  const [confirmar, setConfirmar] = useState(false)
  const [menuRe, setMenuRe] = useState(false)
  const api = window.api.proyectos
  const listo = p.estado === 'listo'
  const lanzarReanalisis = (cal: 'alta' | 'rapida'): void => {
    setMenuRe(false)
    void api.reanalizar(p.id, cal).then((r: { ok: boolean; error?: string }) => {
      if (!r.ok) avisar(r.error ?? tr('No se pudo re-analizar', 'Could not re-analyze'), 'error')
      else avisar(tr(`Re-analizando «${p.titulo}» en calidad ${cal === 'alta' ? 'alta' : 'rápida'}…`, `Re-analyzing "${p.titulo}" in ${cal === 'alta' ? 'high' : 'fast'} quality…`), 'info')
    })
  }
  return (
    <div className="aparecer group relative" style={{ animationDelay: `${Math.min(orden, 12) * 45}ms` }}>
      <div role={listo ? 'button' : undefined} tabIndex={listo ? 0 : -1} onClick={() => listo && void abrir(p.id)} onKeyDown={(e) => listo && (e.key === 'Enter' || e.key === ' ') && void abrir(p.id)} className={`flex items-center gap-4 rounded-2xl px-4 py-3 transition-[background-color,transform] duration-200 ${listo ? 'cursor-pointer hover:-translate-y-px hover:bg-surface' : ''}`}>
        <Portada p={p} tam={48} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{p.titulo || tr('Sin título', 'Untitled')}</div>
          <div className="truncate text-[13px] text-soft">
            {p.estado === 'error' ? <span className="text-danger">{p.error}</span> : p.estado === 'listo' ? p.artista || tr('Artista desconocido', 'Unknown artist') : (p.estado === 'en_cola' ? tr('En cola', 'Queued') : p.etapa || tr('Analizando', 'Analyzing')) + (p.estado === 'analizando' ? '…' : '')}
          </div>
          {(p.estado === 'analizando' || p.estado === 'en_cola') && <Barra valor={p.progreso ?? 0} className="mt-2 max-w-[360px]" />}
        </div>
        {listo && (
          <div className="num hidden text-right text-[13px] text-soft sm:block">
            <div>
              {Math.round(p.bpm ?? 0)} BPM{p.camelot ? ` · ${p.camelot}` : ''}
              <span className="ml-2 rounded-md bg-sunken px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-faint">
                {p.calidad === 'alta' ? tr('Alta', 'High') : tr('Rápida', 'Fast')}
              </span>
            </div>
            <div>{fmt(p.duracion_s ?? 0)}</div>
          </div>
        )}
        <div className="relative flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {p.estado === 'error' && <Btn tam="sm" icono="repetir" onClick={() => void api.reintentar(p.id).then((r: { ok: boolean; error?: string }) => !r.ok && avisar(r.error ?? tr('No se pudo reintentar', 'Retry failed'), 'error'))}>{tr('Reintentar', 'Retry')}</Btn>}
          {listo && (
            <div className="relative opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
              <BtnIcono n="repetir" titulo={tr('Re-analizar (cambiar calidad rápida ↔ alta)', 'Re-analyze (switch fast ↔ high quality)')} onClick={() => setMenuRe((v) => !v)} />
              {menuRe && (
                <div className="absolute right-0 top-full z-40 mt-1 min-w-[215px] rounded-2xl bg-surface py-1.5 shadow-xl" onMouseLeave={() => setMenuRe(false)}>
                  <button type="button" onClick={() => lanzarReanalisis('alta')} className="no-drag flex w-full items-center justify-between px-4 py-2 text-left text-[13px] hover:bg-sunken">
                    <span>{tr('Re-analizar en Alta', 'Re-analyze High')}</span>
                    <span className="text-[11px] text-faint">Roformer</span>
                  </button>
                  <button type="button" onClick={() => lanzarReanalisis('rapida')} className="no-drag flex w-full items-center justify-between px-4 py-2 text-left text-[13px] hover:bg-sunken">
                    <span>{tr('Re-analizar en Rápida', 'Re-analyze Fast')}</span>
                    <span className="text-[11px] text-faint">Demucs</span>
                  </button>
                </div>
              )}
            </div>
          )}
          {(p.estado === 'analizando' || p.estado === 'en_cola') && <Btn tam="sm" variante="fantasma" onClick={() => void api.cancelar(p.id)}>{tr('Cancelar', 'Cancel')}</Btn>}
          {listo && (
            <button
              type="button"
              onClick={() => void abrir(p.id)}
              aria-label={tr(`Abrir «${p.titulo}»`, `Open "${p.titulo}"`)}
              title={tr('Abrir', 'Open')}
              className="no-drag grid h-8 w-8 place-items-center rounded-lg text-faint transition-[color,background-color,transform] hover:bg-sunken hover:text-ink group-hover:translate-x-0.5"
            >
              <Icono n="derecha" size={16} />
            </button>
          )}
          {p.estado !== 'analizando' && p.estado !== 'en_cola' && (confirmar ? (
            <Btn tam="sm" variante="peligro" onClick={() => void api.borrar(p.id)}>{tr('¿Quitar y borrar pistas?', 'Delete stems & remove?')}</Btn>
          ) : (
            <BtnIcono n="papelera" titulo={tr('Quitar de la biblioteca', 'Remove from library')} onClick={() => { setConfirmar(true); window.setTimeout(() => setConfirmar(false), 3500) }} />
          ))}
        </div>
      </div>
    </div>
  )
}

export function Biblioteca(): JSX.Element {
  const { proyectos, motor, actualizacion, actualizando, instalarActualizacion, descartarActualizacion } = useStore()
  const tr = useTr()
  const [busqueda, setBusqueda] = useState('')
  const spotifyFase = useStore((s) => s.spotify?.fase)
  const spotifyActivo = spotifyFase === 'buscando' || spotifyFase === 'descargando' || spotifyFase === 'listo'
  const listoMotor = !!motor && motor.motorListo && motor.faltan.length === 0
  const vacia = listoMotor && proyectos.length === 0 && !spotifyActivo && !actualizacion?.hay
  const enCurso = proyectos.filter((p) => p.estado === 'analizando' || p.estado === 'en_cola').sort((a, b) => (a.estado === b.estado ? 0 : a.estado === 'analizando' ? -1 : 1))
  const resto = proyectos.filter((p) => p.estado !== 'analizando' && p.estado !== 'en_cola')
  const q = busqueda.trim().toLowerCase()
  const filtrados = q
    ? resto.filter((p) => {
        const texto = `${p.titulo} ${p.artista} ${p.bpm ? Math.round(p.bpm) : ''} ${p.camelot ?? ''} ${p.key ?? ''}`.toLowerCase()
        return texto.includes(q)
      })
    : resto
  const tarjetas = useConSalida(enCurso, (p) => p.id)
  const filas = useConSalida(filtrados, (p) => p.id)
  // El logotipo «late» cuando entra una canción nueva o empieza una descarga
  const latido = proyectos.length + (spotifyActivo ? 1000 : 0)
  const hayLista = resto.length > 0 || filas.length > 0
  const tamSoltar: TamSoltar = enCurso.length > 0 || spotifyActivo ? 'compacto' : resto.length === 0 ? 'grande' : 'normal'
  const barraFija = tamSoltar === 'compacto'
  return (
    <div className="flex h-full flex-col">
      <Cabecera />
      <main className="flex-1 overflow-y-auto px-[clamp(20px,4vw,64px)] pb-12">
        <div className={`mx-auto max-w-[min(100%,1040px)] transition-[padding] duration-700 ease-[cubic-bezier(0.3,0.8,0.2,1)] ${vacia ? 'pt-[max(8px,calc(50vh-400px))]' : 'pt-2'}`}>
          {actualizacion?.hay && (
            <div className="mb-6 rounded-2xl bg-accent-soft px-5 py-3 text-[13px]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <b className="font-semibold text-accent">{tr(`Nueva versión ${actualizacion.nueva} disponible`, `New version ${actualizacion.nueva} available`)}</b>
                  <span className="ml-2 text-soft">{tr(`Tienes Alargo ${actualizacion.actual}.`, `You have Alargo ${actualizacion.actual}.`)}</span>
                </div>
                {!actualizando?.activa && (
                  <div className="flex items-center gap-2">
                    {(actualizacion.url || actualizacion.webUrl) && (
                      <>
                        {actualizacion.url?.startsWith('https://github.com/gabirz74/alargo/releases/download/') && (
                          <Btn tam="sm" variante="primario" icono="bajar" onClick={() => void instalarActualizacion()}>
                            {tr('Actualizar e instalar', 'Update & install')}
                          </Btn>
                        )}
                        <Btn
                          tam="sm"
                          variante={actualizacion.url?.startsWith('https://github.com/gabirz74/alargo/releases/download/') ? 'fantasma' : 'primario'}
                          onClick={() => void window.api.sistema.abrirEnlace((actualizacion.webUrl ?? actualizacion.url)!)}
                        >
                          {actualizacion.url?.startsWith('https://github.com/gabirz74/alargo/releases/download/') ? tr('Manual', 'Manual') : tr('Descargar', 'Download')}
                        </Btn>
                      </>
                    )}
                    <BtnIcono n="cerrar" titulo={tr('Ocultar aviso', 'Dismiss')} onClick={descartarActualizacion} />
                  </div>
                )}
              </div>
              {actualizando?.activa && (
                <div className="mt-2.5">
                  <div className="mb-1 flex items-center justify-between text-[12px] text-soft">
                    <span>{actualizando.fase}</span>
                    <span className="num">{Math.round(actualizando.fraction * 100)}%</span>
                  </div>
                  <Barra valor={actualizando.fraction} />
                </div>
              )}
            </div>
          )}
          {!motor ? null : listoMotor ? (
            <div className={`${barraFija ? 'sticky top-0 z-20 bg-gradient-to-b from-bg from-70% to-transparent' : ''} -mx-2 px-2 pb-3 pt-1`}>
              <Soltar tam={tamSoltar} latido={latido} />
              <TarjetaDescarga />
            </div>
          ) : (
            <Instalador />
          )}
          <div className="mt-4">
            {tarjetas.map(({ x: p, fuera }) => (
              <div key={p.id} className="plegable" data-cerrado={fuera}>
                <div>
                  <div className="aparecer pb-4">
                    <Analizando p={p} posicion={Math.max(0, enCurso.findIndex((y) => y.id === p.id))} />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="plegable libre mt-6" data-cerrado={!hayLista}>
            <section>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3 px-4">
                <h2 className="display text-[19px] font-semibold">
                  {tr('Tus canciones', 'Your tracks')}
                  <span className="num ml-2 text-[14px] font-normal text-faint">{resto.length}</span>
                </h2>
                <div className="flex items-center gap-2">
                  <input
                    type="search"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    placeholder={tr('Buscar título, artista, BPM o key…', 'Search title, artist, BPM or key…')}
                    className="no-drag h-9 w-[clamp(200px,24vw,300px)] rounded-xl border border-line bg-surface px-3 text-[13px] outline-none transition-colors focus:border-accent"
                  />
                  {busqueda && <BtnIcono n="cerrar" titulo={tr('Limpiar búsqueda', 'Clear search')} onClick={() => setBusqueda('')} />}
                </div>
              </div>
              {filas.length > 0 ? (
                <ul>
                  {filas.map(({ x: p, fuera }, k) => (
                    <li key={p.id} className="plegable libre" data-cerrado={fuera}>
                      <div>
                        <Fila p={p} orden={k} />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                q && <p className="aparecer px-4 py-6 text-[13px] text-faint">{tr(`No hay canciones que coincidan con «${busqueda}».`, `No tracks matching "${busqueda}".`)}</p>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  )
}

export { Segmentado }
