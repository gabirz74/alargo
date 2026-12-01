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

function Soltar({ compacto }: { compacto?: boolean }): JSX.Element {
  const { elegirArchivos, ajustes, irA } = useStore()
  const tr = useTr()
  return (
    <div className={`mx-auto flex w-full max-w-[760px] flex-col items-center rounded-[28px] border-2 border-dashed border-line px-10 text-center transition-colors ${compacto ? 'py-8' : 'py-14'}`}>
      <div className="grid h-14 w-14 place-items-center rounded-2xl bg-accent-soft text-accent">
        <Icono n="nota" size={26} />
      </div>
      <h1 className="display mt-6 text-[34px] font-bold leading-tight">{tr('Suelta una canción para alargarla', 'Drop a track to extend it')}</h1>
      <p className={`mt-3 max-w-[50ch] text-[15px] text-soft ${compacto ? 'hidden' : ''}`}>
        {tr('Alargo añade una intro instrumental con ritmo para mezclar y deja el último estribillo en acapela. Después lo ajustas todo a tu gusto.', 'Alargo adds a rhythm-tight instrumental intro and tail acapella/outro. Fine-tune everything afterwards.')}
      </p>
      <div className="mt-7 flex items-center gap-3">
        <Btn variante="primario" tam="lg" onClick={() => void elegirArchivos()}>
          {tr('Elegir archivos', 'Choose files')}
        </Btn>
        <button type="button" onClick={() => irA('ajustes')} className="no-drag text-[13px] text-soft underline-offset-4 hover:text-ink hover:underline">
          {ajustes?.calidad === 'alta' ? tr('Calidad alta', 'High quality') : tr('Calidad rápida', 'Fast quality')}
        </button>
      </div>
      <p className="mt-6 text-[12px] text-faint">{tr('MP3, WAV, FLAC, M4A, OGG y más. Todo ocurre en tu ordenador.', 'MP3, WAV, FLAC, M4A, OGG & more. Everything runs locally.')}</p>
      <EntradaSpotify />
    </div>
  )
}

type CandidatoYt = { url: string; titulo: string; canal: string; duracionS: number; puntos: number }

function EntradaSpotify(): JSX.Element {
  const tr = useTr()
  const estado = useStore((s) => s.spotify)
  const setEstado = useStore((s) => s.setSpotify)
  const activo = estado?.fase === 'buscando' || estado?.fase === 'descargando'
  const [abierto, setAbierto] = useState(activo)
  const [enlace, setEnlace] = useState('')
  const [buscandoOpc, setBuscandoOpc] = useState(false)
  const [candidatos, setCandidatos] = useState<CandidatoYt[] | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (estado?.fase === 'listo') {
      setEnlace('')
      setCandidatos(null)
    }
  }, [estado?.fase])

  useEffect(() => {
    if (abierto) window.setTimeout(() => inputRef.current?.focus(), 50)
  }, [abierto])

  const enviar = (ytUrl?: string): void => {
    const url = enlace.trim()
    if (!url || activo || buscandoOpc) return
    setEstado({ fase: 'buscando', mensaje: tr('Buscando enlace…', 'Fetching track…') })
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

  const faseMensaje = (): string => {
    if (!estado) return ''
    if (estado.fase === 'listo') return tr('✓ Descargado, analizando…', '✓ Downloaded, analyzing…')
    if (estado.fase === 'error') return estado.error ?? tr('Error desconocido', 'Unknown error')
    if (estado.fase === 'descargando' && estado.progreso != null) {
      const base = estado.mensaje ? `${estado.mensaje} · ` : tr('Descargando… ', 'Downloading… ')
      return `${base}${Math.round(estado.progreso * 100)} %`
    }
    return estado.mensaje ?? ''
  }

  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} className="no-drag mt-4 text-[13px] text-soft underline-offset-4 hover:text-ink hover:underline">
        {tr('O pega un enlace de Spotify', 'Or paste a Spotify track link')}
      </button>
    )
  }

  return (
    <div className="mt-5 w-full max-w-[540px]">
      <div className="flex gap-2">
        <input
          ref={inputRef}
          type="text"
          value={enlace}
          onChange={(e) => { setEnlace(e.target.value); setCandidatos(null) }}
          onKeyDown={(e) => e.key === 'Enter' && enviar()}
          disabled={activo || buscandoOpc}
          placeholder="https://open.spotify.com/track/…"
          className="no-drag min-w-0 flex-1 rounded-xl border border-line bg-sunken px-3 py-2 text-[13px] outline-none focus:border-accent disabled:opacity-60"
        />
        <Btn variante="primario" tam="sm" onClick={() => enviar()} disabled={!enlace.trim() || activo || buscandoOpc}>
          {activo ? '…' : tr('Descargar', 'Download')}
        </Btn>
        <Btn tam="sm" variante="fantasma" onClick={() => void verOpciones()} disabled={!enlace.trim() || activo || buscandoOpc} titulo={tr('Ver varias coincidencias de YouTube antes de descargar', 'Pick YouTube version before downloading')}>
          {buscandoOpc ? '…' : tr('Elegir versión', 'Pick audio')}
        </Btn>
        {activo || buscandoOpc ? (
          <Btn
            tam="sm"
            variante="fantasma"
            onClick={() => {
              void window.api.proyectos.cancelarSpotify()
              setBuscandoOpc(false)
              setEstado(null)
            }}
          >
            {tr('Cancelar', 'Cancel')}
          </Btn>
        ) : (
          <BtnIcono n="cerrar" titulo={tr('Cerrar', 'Close')} onClick={() => { setAbierto(false); setEnlace(''); setEstado(null); setCandidatos(null) }} />
        )}
      </div>
      {candidatos && (
        <ul className="mt-2 rounded-2xl border border-line bg-sunken p-1.5 text-left">
          {candidatos.map((c) => (
            <li key={c.url}>
              <button
                type="button"
                onClick={() => enviar(c.url)}
                className="no-drag flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-[12px] hover:bg-surface"
              >
                <span className="min-w-0 flex-1 truncate">
                  <b className="font-medium text-ink">{c.titulo}</b>
                  <span className="ml-2 text-faint">{c.canal}</span>
                </span>
                {c.duracionS > 0 && <span className="num shrink-0 text-soft">{fmt(c.duracionS)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {estado && (
        <p className={`mt-2 truncate text-[12px] ${estado.fase === 'error' ? 'text-danger' : estado.fase === 'listo' ? 'text-accent' : 'text-soft'}`}>
          {faseMensaje()}
        </p>
      )}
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
    <div className="rounded-3xl bg-surface p-7 shadow-[0_1px_0_var(--line)]">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[12px] text-accent">
            <span className="pulso inline-block h-2 w-2 rounded-full bg-accent" />
            {enCola ? tr(`En cola (${posicion} por delante)`, `Queued (${posicion} ahead)`) : tr('Analizando con inteligencia artificial', 'Analyzing with local AI')}
          </div>
          <h2 className="display mt-1 truncate text-[24px] font-bold leading-tight">{p.titulo || tr('Canción', 'Track')}</h2>
          {p.artista && <div className="truncate text-[13px] text-soft">{p.artista}</div>}
        </div>
        <Btn tam="sm" variante="fantasma" onClick={() => void window.api.proyectos.cancelar(p.id)}>{tr('Cancelar', 'Cancel')}</Btn>
      </div>

      {!enCola && (
        <>
          <div className="mt-6 flex items-baseline justify-between text-[13px]">
            <span className="font-medium">{pasos[i]?.t}…</span>
            <span className="num text-soft">{Math.round(frac * 100)} %</span>
          </div>
          <Barra valor={frac} className="mt-2" />
          <div className="num mt-2 flex flex-wrap gap-x-5 text-[12px] text-faint">
            <span>{tr('Llevamos ', 'Elapsed ')}{mmss(transcurrido)}</span>
            {restante !== null && <span>{restante < 90000 ? tr('Quedan unos segundos (aprox.)', 'Seconds left (approx.)') : tr(`Quedan unos ${Math.max(1, Math.round(restante / 60000))} min (aprox.)`, `About ${Math.max(1, Math.round(restante / 60000))} min left (approx.)`)}</span>}
          </div>
          <ol className="mt-6 grid gap-3">
            {pasos.map((x, k) => (
              <li key={x.t} className={`flex gap-3 ${k > i ? 'opacity-45' : ''}`}>
                <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] ${k < i ? 'bg-accent text-accent-ink' : k === i ? 'border-2 border-accent text-accent' : 'border border-faint text-faint'}`}>
                  {k < i ? <Icono n="ok" size={12} trazo={2.4} /> : k + 1}
                </span>
                <span className="min-w-0">
                  <span className={`block text-[14px] ${k === i ? 'font-semibold' : ''}`}>{x.t}</span>
                  {k === i && <span className="block text-[13px] leading-snug text-soft">{x.d}</span>}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
      <p className="mt-6 rounded-2xl bg-sunken px-4 py-3 text-[13px] leading-relaxed text-soft">
        {alta
          ? tr('Es normal que tarde varios minutos por canción: la calidad alta trabaja con modelos muy grandes. No se ha colgado.', 'High quality takes a few minutes per track using large vocal isolation models. It has not frozen.')
          : tr('Es normal que tarde unos minutos por canción. No se ha colgado.', 'Fast analysis takes a couple of minutes per track. It has not frozen.')}{' '}
        {tr('Puedes usar otras apps mientras tanto, pero no cierres Alargo. Sólo se hace una vez por canción: después, editar y escuchar es instantáneo.', 'You can switch apps meanwhile, just keep Alargo open. Done once per track: editing afterwards is instant.')}
      </p>
    </div>
  )
}

function Fila({ p }: { p: Proyecto }): JSX.Element {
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
    <li className="group relative">
      <div role={listo ? 'button' : undefined} tabIndex={listo ? 0 : -1} onClick={() => listo && void abrir(p.id)} onKeyDown={(e) => listo && (e.key === 'Enter' || e.key === ' ') && void abrir(p.id)} className={`flex items-center gap-4 rounded-2xl px-4 py-3 transition-colors ${listo ? 'cursor-pointer hover:bg-surface' : ''}`}>
        {p.portada ? (
          <img src={`media://p/${p.id}/pistas/portada.jpg`} alt="" className="h-10 w-10 shrink-0 rounded-xl object-cover" draggable={false} />
        ) : (
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sunken text-soft">
            <Icono n="nota" size={18} />
          </div>
        )}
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
          {listo && <Icono n="derecha" size={16} className="text-faint transition-transform group-hover:translate-x-0.5" />}
          {p.estado !== 'analizando' && p.estado !== 'en_cola' && (confirmar ? (
            <Btn tam="sm" variante="peligro" onClick={() => void api.borrar(p.id)}>{tr('¿Quitar y borrar pistas?', 'Delete stems & remove?')}</Btn>
          ) : (
            <BtnIcono n="papelera" titulo={tr('Quitar de la biblioteca', 'Remove from library')} onClick={() => { setConfirmar(true); window.setTimeout(() => setConfirmar(false), 3500) }} />
          ))}
        </div>
      </div>
    </li>
  )
}

export function Biblioteca(): JSX.Element {
  const { proyectos, motor, actualizacion, actualizando, instalarActualizacion, descartarActualizacion } = useStore()
  const tr = useTr()
  const [busqueda, setBusqueda] = useState('')
  const listoMotor = !!motor && motor.motorListo && motor.faltan.length === 0
  const enCurso = proyectos.filter((p) => p.estado === 'analizando' || p.estado === 'en_cola').sort((a, b) => (a.estado === b.estado ? 0 : a.estado === 'analizando' ? -1 : 1))
  const resto = proyectos.filter((p) => p.estado !== 'analizando' && p.estado !== 'en_cola')
  const q = busqueda.trim().toLowerCase()
  const filtrados = q
    ? resto.filter((p) => {
        const texto = `${p.titulo} ${p.artista} ${p.bpm ? Math.round(p.bpm) : ''} ${p.camelot ?? ''} ${p.key ?? ''}`.toLowerCase()
        return texto.includes(q)
      })
    : resto
  return (
    <div className="flex h-full flex-col">
      <Cabecera />
      <main className="flex-1 overflow-y-auto px-8 pb-10">
        <div className="mx-auto max-w-[860px]">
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
          {enCurso.length > 0 && (
            <div className="mb-8 grid gap-4">
              {enCurso.map((p, k) => (
                <Analizando key={p.id} p={p} posicion={Math.max(0, k)} />
              ))}
            </div>
          )}
          {!motor ? null : listoMotor ? <Soltar compacto={enCurso.length > 0} /> : <Instalador />}
          {resto.length > 0 && (
            <section className="mt-12">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3 px-4">
                <h2 className="display text-[18px] font-semibold">{tr('Tus canciones', 'Your tracks')}</h2>
                <div className="flex items-center gap-2">
                  <input
                    type="search"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    placeholder={tr('Buscar título, artista, BPM o key…', 'Search title, artist, BPM or key…')}
                    className="no-drag h-8 w-64 rounded-xl border border-line bg-surface px-3 text-[13px] outline-none focus:border-accent"
                  />
                  {busqueda && <BtnIcono n="cerrar" titulo={tr('Limpiar búsqueda', 'Clear search')} onClick={() => setBusqueda('')} />}
                </div>
              </div>
              {filtrados.length > 0 ? (
                <ul>{filtrados.map((p) => <Fila key={p.id} p={p} />)}</ul>
              ) : (
                <p className="px-4 py-6 text-[13px] text-faint">{tr(`No hay canciones que coincidan con «${busqueda}».`, `No tracks matching "${busqueda}".`)}</p>
              )}
            </section>
          )}
        </div>
      </main>
    </div>
  )
}

export { Segmentado }
