import { Fragment, memo, useEffect, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { audio } from './audio'
import { AVISOS_EN, useIdioma, useTr } from './i18n'
import { Inspector } from './Inspector'
import { ModoRapido } from './ModoRapido'
import { Timeline } from './Timeline'
import { useStore } from './store'
import type { Proyecto } from './types'
import { abrirSeccion, Barra, Btn, BtnIcono, Icono, Interruptor, Portada, Segmentado } from './ui'
import { fmt, NOMBRE_AVISO, T4 } from './util'

/** Se vuelve a pintar mientras suena (y al instante cuando algo cambia en el reproductor). */
function useReproductor(): void {
  const [, forzar] = useState(0)
  useEffect(() => {
    const els = [audio.resultado, audio.original]
    const evs = ['play', 'pause', 'ended', 'seeked', 'loadedmetadata']
    const h = (): void => forzar((n) => n + 1)
    els.forEach((a) => evs.forEach((ev) => a.addEventListener(ev, h)))
    return () => els.forEach((a) => evs.forEach((ev) => a.removeEventListener(ev, h)))
  }, [])
}

function Posicion(): JSX.Element {
  const tr = useTr()
  const [t, setT] = useState(0)
  const [d, setD] = useState(0)
  useEffect(() => {
    let raf = 0
    let ultimo = 0
    let activo = true
    const sync = (): void => {
      setT(audio.tiempo)
      setD(audio.duracion)
    }
    const f = (n: number): void => {
      if (!activo) return
      raf = 0
      if (n - ultimo > 50) {
        ultimo = n
        sync()
      }
      if (audio.sonando) raf = requestAnimationFrame(f)
    }
    const arrancar = (): void => {
      sync()
      if (!raf && audio.sonando && activo) raf = requestAnimationFrame(f)
    }
    arrancar()
    const els = [audio.resultado, audio.original]
    const evs = ['play', 'pause', 'ended', 'seeked', 'loadedmetadata']
    els.forEach((a) => evs.forEach((ev) => a.addEventListener(ev, arrancar)))
    return () => {
      activo = false
      cancelAnimationFrame(raf)
      els.forEach((a) => evs.forEach((ev) => a.removeEventListener(ev, arrancar)))
    }
  }, [])
  const p = d > 0 ? (t / d) * 100 : 0
  return (
    <>
      <span className="num w-[112px] shrink-0 text-[14px]">
        {fmt(t, true)} <span className="text-faint">/ {fmt(d)}</span>
      </span>
      <input type="range" aria-label={tr('Posición', 'Position')} className="min-w-[120px] flex-1" min={0} max={Math.max(0.1, d)} step={0.01} value={t} style={{ ['--p' as string]: `${p}%` }} onChange={(e) => audio.ir(parseFloat(e.target.value))} />
    </>
  )
}

function BotonT({ n, titulo, onClick, activo, grande }: { n: string; titulo: string; onClick: () => void; activo?: boolean; grande?: boolean }): JSX.Element {
  return (
    <button type="button" title={titulo} aria-label={titulo} onClick={onClick} className={`no-drag grid shrink-0 place-items-center rounded-full transition ${grande ? 'h-11 w-11 bg-accent text-accent-ink hover:brightness-110' : `h-9 w-9 ${activo ? 'bg-accent-soft text-accent' : 'text-soft hover:bg-sunken hover:text-ink'}`}`}>
      <Icono n={n} size={grande ? 20 : 17} />
    </button>
  )
}

function MedidorNiveles(): JSX.Element | null {
  const preview = useStore((s) => s.preview)
  const idioma = useIdioma()
  const tr = useTr()
  const dec = (v: number): string => (idioma === 'en' ? v.toFixed(1) : v.toFixed(1).replace('.', ','))
  const [lr, setLr] = useState<[number, number]>([-60, -60])

  useEffect(() => {
    let raf = 0
    let last = 0
    let sL = -60
    let sR = -60
    let activo = true
    const tick = (now: number): void => {
      if (!activo) return
      raf = 0
      if (now - last >= 38) {
        last = now
        const vu = useStore.getState().preview.vu
        if (audio.sonando && audio.modo === 'resultado' && vu && vu.n > 0) {
          const idx = Math.min(vu.n - 1, Math.max(0, Math.floor(audio.tiempo * vu.fps)))
          const rL = vu.datos[2 * idx] ?? -60
          const rR = vu.datos[2 * idx + 1] ?? -60
          sL = Math.max(rL, sL - 2.2)
          sR = Math.max(rR, sR - 2.2)
        } else {
          sL = Math.max(-60, sL - 3.5)
          sR = Math.max(-60, sR - 3.5)
        }
        setLr([sL, sR])
      }
      if ((audio.sonando && audio.modo === 'resultado') || sL > -60 || sR > -60) {
        raf = requestAnimationFrame(tick)
      }
    }
    const arrancar = (): void => {
      if (!raf && activo) raf = requestAnimationFrame(tick)
    }
    arrancar()
    audio.resultado.addEventListener('play', arrancar)
    audio.resultado.addEventListener('seeked', arrancar)
    return () => {
      activo = false
      cancelAnimationFrame(raf)
      audio.resultado.removeEventListener('play', arrancar)
      audio.resultado.removeEventListener('seeked', arrancar)
    }
  }, [preview.vu])

  const niv = preview.info?.niveles
  if (!preview.info) return null
  const pct = (db: number): number => Math.max(0, Math.min(100, ((db + 48) / 48) * 100))
  const colBarra = (db: number): string => (db >= -2 ? 'bg-danger' : db >= -9 ? 'bg-amber-400' : 'bg-ok')
  const dif = niv?.dif_intro_db
  const okDif = dif === null || dif === undefined || Math.abs(dif) <= 2.5

  return (
    <div className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px]">
      <div className="flex items-center gap-2.5" title={tr('Medidor estéreo L / R en tiempo real', 'Real-time stereo L / R meter')}>
        <span className="text-faint">L / R</span>
        <div className="flex w-[140px] flex-col gap-1">
          {lr.map((db, ch) => (
            <div key={ch} className="flex items-center gap-1.5">
              <span className="num w-3 text-[10px] text-faint">{ch === 0 ? 'L' : 'R'}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken">
                <div className={`h-full rounded-full transition-[width] duration-75 ${colBarra(db)}`} style={{ width: `${pct(db)}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
      {niv && (
        <div className="num flex flex-wrap items-center gap-x-4 gap-y-1 text-soft">
          {niv.lufs_cancion !== null && (
            <span>
              {tr('Canción', 'Track')}: <b>{dec(niv.lufs_cancion)} LUFS</b>
            </span>
          )}
          {dif !== null && dif !== undefined && (
            <span className={okDif ? 'text-ok' : 'font-medium text-danger'}>
              {tr('Intro vs. canción', 'Intro vs. track')}: {dif > 0 ? '+' : ''}{dec(dif)} dB
              {!okDif && (dif > 0 ? tr(' (intro alta)', ' (loud intro)') : tr(' (intro floja)', ' (quiet intro)'))}
            </span>
          )}
          <span className={niv.pico_db >= -0.2 ? 'text-danger' : 'text-faint'}>
            {tr('Pico', 'Peak')}: {dec(niv.pico_db)} dBFS
          </span>
        </div>
      )}
    </div>
  )
}

function GrupoT({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }): JSX.Element {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[12px] text-faint">{etiqueta}</span>
      {children}
    </div>
  )
}

function Transporte(): JSX.Element {
  const preview = useStore((s) => s.preview)
  const auto = useStore((s) => s.autoEscuchar)
  const setAuto = useStore((s) => s.setAutoEscuchar)
  const tr = useTr()
  const [mostrarAtajos, setMostrarAtajos] = useState(false)
  useReproductor()
  const modo = audio.modo
  const sonando = audio.sonando

  useEffect(() => {
    const h = (): void => setMostrarAtajos(true)
    window.addEventListener('alargo:atajos', h)
    return () => window.removeEventListener('alargo:atajos', h)
  }, [])

  return (
    <div className="rounded-2xl bg-surface px-4 py-3 shadow-[0_-12px_32px_-20px_rgb(0_0_0/0.35),0_1px_0_var(--line)]">
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
        <BotonT n="inicio" titulo={tr('Ir al principio (Inicio)', 'Go to start (Home)')} onClick={() => audio.alInicio()} />
        <BotonT n="atras5" titulo={tr('Retroceder 5 segundos (←)', 'Back 5 seconds (←)')} onClick={() => audio.saltar(-5)} />
        <BotonT grande n={sonando ? 'pause' : 'play'} titulo={sonando ? tr('Pausar (Espacio)', 'Pause (Space)') : tr('Reproducir (Espacio)', 'Play (Space)')} onClick={() => audio.alternar()} />
        <BotonT n="adelante5" titulo={tr('Adelantar 5 segundos (→)', 'Forward 5 seconds (→)')} onClick={() => audio.saltar(5)} />
        <BotonT n="final" titulo={tr('Ir al final (Fin)', 'Go to end (End)')} onClick={() => audio.alFinal()} />
        <div className="ml-3 flex min-w-[260px] flex-1 items-center gap-3">
          <Posicion />
        </div>
        <BotonT n={audio.silencio || audio.volumen === 0 ? 'silencio' : 'volumen'} titulo={tr('Silenciar (M)', 'Mute (M)')} activo={audio.silencio} onClick={() => { audio.alternarSilencio(); useStore.setState({}) }} />
        <input type="range" aria-label={tr('Volumen', 'Volume')} style={{ width: 74, ['--p' as string]: `${(audio.silencio ? 0 : audio.volumen) * 100}%` }} min={0} max={1} step={0.01} value={audio.silencio ? 0 : audio.volumen} onChange={(e) => { audio.poner(parseFloat(e.target.value)); useStore.setState({}) }} />
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-2.5">
        <GrupoT etiqueta={tr('Escuchas', 'Monitoring')}>
          <Segmentado valor={modo} opciones={[{ v: 'resultado', t: tr('Tu extended', 'Your extended'), titulo: tr('Atajo: 1', 'Shortcut: 1') }, { v: 'original', t: tr('Original', 'Original'), titulo: tr('Atajo: 2', 'Shortcut: 2') }]} onChange={(v) => { audio.usar(v); useStore.setState({}) }} />
        </GrupoT>
        <GrupoT etiqueta={tr('Repetir', 'Loop')}>
          <div className="flex gap-1.5">
            <button type="button" aria-pressed={audio.bucleTodo} title={tr('Cuando llega al final vuelve a empezar (L)', 'Repeat full track (L)')} onClick={() => { audio.alternarBucleTodo(); useStore.setState({}) }} className={`no-drag h-8 rounded-xl px-3 text-[13px] transition-colors ${audio.bucleTodo ? 'bg-accent-soft font-medium text-accent' : 'bg-sunken text-soft hover:text-ink'}`}>
              {tr('Toda la pista', 'Full track')}
            </button>
            <button type="button" aria-pressed={audio.bucleTramo} title={tr('Al oír una unión (los botones ⟷ de la estructura), la repite una y otra vez (R)', 'Repeat cue transition (R)')} onClick={() => { audio.alternarBucleTramo(); useStore.setState({}) }} className={`no-drag h-8 rounded-xl px-3 text-[13px] transition-colors ${audio.bucleTramo ? 'bg-accent-soft font-medium text-accent' : 'bg-sunken text-soft hover:text-ink'}`}>
              {tr('Las uniones', 'Transitions')}
            </button>
          </div>
        </GrupoT>
        <GrupoT etiqueta={tr('Oír el efecto al cambiar algo', 'Auto-audition edits')}>
          <Interruptor etiqueta={tr('Oír el efecto al cambiar algo', 'Auto-audition edits')} valor={auto} onChange={setAuto} />
        </GrupoT>
        <BtnIcono n="teclado" titulo={tr('Atajos de teclado (?)', 'Keyboard shortcuts (?)')} onClick={() => setMostrarAtajos(true)} />
        {preview.renderizando && <span className="pulso text-[12px] text-faint">{tr('Actualizando…', 'Rendering…')}</span>}
        <MedidorNiveles />
      </div>
      {mostrarAtajos && <Atajos onCerrar={() => setMostrarAtajos(false)} />}
    </div>
  )
}

const ATAJOS: [string, string, string][] = [
  ['Espacio', 'Reproducir / pausar', 'Play / pause'],
  ['Inicio  ·  Intro', 'Ir al principio', 'Go to start'],
  ['Fin', 'Ir al final', 'Go to end'],
  ['←  →', 'Retroceder / adelantar 5 s', 'Seek −5s / +5s'],
  ['Mayús + ←  →', 'Retroceder / adelantar 1 s', 'Seek −1s / +1s'],
  ['Alt + ←  →', 'Retroceder / adelantar un compás', 'Jump 1 bar'],
  ['[  ]', 'Ir al empalme anterior / siguiente', 'Previous / next transition'],
  ['I', 'Probar el empalme de la intro', 'Audition intro → drop'],
  ['A', 'Probar el empalme de la acapela', 'Audition acapella join'],
  ['O', 'Probar el empalme del outro', 'Audition outro join'],
  ['F', 'Probar el final (eco, reverb…)', 'Audition tail FX'],
  ['R', 'Repetir las uniones en bucle', 'Loop transitions'],
  ['L', 'Repetir toda la pista en bucle', 'Loop full track'],
  ['1  ·  2', 'Escuchar tu extended / la canción original', 'Monitor extended / original'],
  ['M', 'Silenciar', 'Mute'],
  ['+  −  0', 'Acercar / alejar / ver toda la canción', 'Zoom in / out / fit'],
  ['Ctrl/Cmd + rueda', 'Zoom donde está el ratón', 'Zoom at cursor'],
  ['Alt + arrastrar', 'Mover sin imán (libre)', 'Drag without snap'],
  ['P', 'Ocultar o mostrar el panel de ajustes', 'Toggle inspector panel'],
  ['S', 'Seguir o no el cursor de reproducción', 'Toggle follow cursor'],
  ['Cmd/Ctrl + Z', 'Deshacer', 'Undo'],
  ['Cmd/Ctrl + Mayús + Z', 'Rehacer', 'Redo'],
  ['Cmd/Ctrl + E', 'Exportar', 'Export'],
  ['?', 'Ver esta ayuda', 'Show this help']
]

function Atajos({ onCerrar }: { onCerrar: () => void }): JSX.Element {
  const tr = useTr()
  const idioma = useIdioma()
  useEffect(() => {
    const h = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onCerrar()
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onCerrar])
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-6" onClick={onCerrar} role="dialog" aria-label={tr('Atajos de teclado', 'Keyboard shortcuts')}>
      <div className="w-full max-w-[460px] rounded-3xl bg-surface p-7 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="display text-[20px] font-bold">{tr('Atajos de teclado', 'Keyboard shortcuts')}</h2>
          <BtnIcono n="cerrar" titulo={tr('Cerrar', 'Close')} onClick={onCerrar} />
        </div>
        <ul className="mt-4">
          {ATAJOS.map(([k, es, en]) => (
            <li key={k} className="flex items-center justify-between gap-4 border-t border-line py-2 text-[13px] first:border-0">
              <span className="text-soft">{idioma === 'en' ? en : es}</span>
              <kbd className="num rounded-lg bg-sunken px-2 py-1 text-[12px]">{k}</kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function Guia({ forzar, onCerrar }: { forzar?: boolean; onCerrar?: () => void }): JSX.Element | null {
  const guiaVista = useStore((s) => s.guiaVista)
  const cerrarGuia = useStore((s) => s.cerrarGuia)
  const tr = useTr()
  const visible = forzar !== undefined ? forzar : guiaVista
  if (!visible) return null
  return (
    <div className="relative grid gap-x-8 gap-y-2 rounded-2xl bg-accent-soft px-5 py-3.5 pr-12 text-[12.5px] leading-snug text-ink md:grid-cols-3">
      <div className="display text-[15px] font-semibold text-accent md:col-span-3">{tr('Cómo se usa', 'Quick guide')}</div>
      <p>
        <b className="font-semibold">{tr('Arriba', 'Top')}</b> {tr('está tu canción original: ahí eliges qué trozos usar.', 'is your original track: pick which bars to sample.')}{' '}
        <b className="font-semibold">{tr('Abajo', 'Bottom')}</b> {tr('está tu extended, lo que se exporta.', 'is your extended mix, ready to export.')}
      </p>
      <p>{tr('La rejilla marca cada tiempo y el primero de cada compás en rojo. Arrastra la regla para moverte, zoom con Ctrl/Cmd + rueda y Alt para mover sin imán.', 'The grid marks every beat, downbeats in red. Drag the ruler to pan, zoom with Ctrl/Cmd + scroll, hold Alt to disable snapping.')}</p>
      <p>{tr('En el panel derecho ajustas Intro, Entrada, Acapela, Outro y efectos. También tienes el Modo Rápido arriba, para editar en 3 pasos.', 'Use the right panel for Intro, Drop, Acapella, Outro and FX, or switch to Quick Mode at the top for 3-card editing.')}</p>
      <div className="absolute right-2 top-2">
        <BtnIcono n="cerrar" titulo={tr('Entendido, ocultar', 'Got it, hide')} onClick={onCerrar ?? cerrarGuia} />
      </div>
    </div>
  )
}

const TONO_PARTE = { intro: 'var(--graphite)', cancion: 'var(--faint)', acapela: 'var(--accent)', outro: 'var(--ok)' } as const

/** Estructura del extended como una barra proporcional: pulsa una parte para oírla; el botón entre partes prueba la unión. */
function Resumen(): JSX.Element | null {
  const info = useStore((s) => s.preview.info)
  const ab = useStore((s) => s.abierto)
  const escuchar = useStore((s) => s.escucharZona)
  const idioma = useIdioma()
  const tr = useTr()
  if (!info || !ab) return null
  const t4 = T4(ab.analisis)
  // une los trozos de canción (puede haber varios si has cortado partes)
  const partes: { tipo: 'intro' | 'cancion' | 'acapela' | 'outro'; ini: number; fin: number; largo: number }[] = []
  for (const s of info.segmentos) {
    const u = partes[partes.length - 1]
    if (u && u.tipo === 'cancion' && s.tipo === 'cancion') {
      u.fin = s.fin
      u.largo += s.fin - s.ini
    } else partes.push({ tipo: s.tipo, ini: s.ini, fin: s.fin, largo: s.fin - s.ini })
  }
  const total = partes.reduce((a, p) => a + p.largo, 0) || 1
  const nombres = { intro: 'Intro', cancion: tr('Canción', 'Track'), acapela: tr('Acapela', 'Acapella'), outro: 'Outro' } as const
  const nCortes = info.cortes_s?.length ?? 0
  return (
    <div className="rounded-2xl bg-surface p-3.5" title={tr('Pulsa una parte para oírla y abrir su panel. El botón entre partes prueba la unión.', 'Click a section to play and open its panel; the join icon auditions that transition.')}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <span className="display text-[14px] font-semibold">{tr('Estructura de tu extended', 'Extended structure')}</span>
        <span className="num text-[12px] text-faint">{fmt(total)}</span>
      </div>
      <div className="flex items-stretch gap-1">
        {partes.map((p, i) => {
          const n = Math.round((p.largo / t4) * 10) / 10
          const previa = partes[i - 1]
          const zona = previa ? (p.tipo === 'cancion' ? 'intro' : p.tipo === 'outro' ? 'outro' : 'acapela') : null
          const titUnion = zona === 'intro' ? tr('Escuchar solo el paso de la intro a la canción (I)', 'Audition intro → drop transition (I)') : zona === 'outro' ? tr('Escuchar solo el empalme del outro (O)', 'Audition outro transition (O)') : tr('Escuchar solo el paso de la canción a la acapela (A)', 'Audition track → acapella transition (A)')
          return (
            <Fragment key={p.tipo + i}>
              {zona && (
                <button
                  type="button"
                  title={titUnion}
                  aria-label={titUnion}
                  onClick={() => {
                    abrirSeccion(zona === 'intro' ? 'fx-entrada' : zona === 'outro' ? 'outro' : 'transicion')
                    escuchar(zona)
                  }}
                  className="no-drag grid h-8 w-8 shrink-0 place-items-center self-center rounded-full bg-sunken text-soft transition-colors hover:bg-accent-soft hover:text-accent"
                >
                  <Icono n="union" size={15} />
                </button>
              )}
              <button
                type="button"
                title={tr('Escuchar esta parte desde su principio', 'Play this section from start')}
                onClick={() => {
                  abrirSeccion(p.tipo === 'cancion' ? 'entrada' : p.tipo)
                  audio.usar('resultado')
                  audio.ir(p.ini)
                  void audio.resultado.play().catch(() => {})
                }}
                style={{ flexGrow: Math.max(p.largo, total * 0.14), flexBasis: 0, borderTopColor: TONO_PARTE[p.tipo] }}
                className="no-drag min-w-[84px] rounded-xl border-t-[3px] bg-sunken px-3 py-2 text-left transition-colors hover:bg-line"
              >
                <span className="block truncate text-[13px] font-semibold">{nombres[p.tipo]}</span>
                <span className="num block truncate text-[11px] text-soft">
                  {fmt(p.ini)}–{fmt(p.fin)}
                  {p.tipo !== 'cancion' ? ` · ${idioma === 'en' ? n : String(n).replace('.', ',')} ${tr('compases', 'bars')}` : nCortes ? ` · ${nCortes} ${nCortes === 1 ? tr('corte', 'cut') : tr('cortes', 'cuts')}` : ''}
                </span>
              </button>
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}

const InspectorMemo = memo(Inspector)
const TimelineMemo = memo(Timeline)
const ModoRapidoMemo = memo(ModoRapido)

/** Esqueleto de carga: la forma del editor mientras se abre la canción (conservando portada y título para la transición). */
function Esqueleto({ proyecto, mac, portadaVT, onVolver }: { proyecto?: Proyecto; mac: boolean; portadaVT: string | null; onVolver: () => void }): JSX.Element {
  const idioma = useIdioma()
  const tr = useTr()
  return (
    <div className="flex h-full flex-col">
      <header className={`drag flex h-16 shrink-0 items-center gap-2 pr-4 ${mac ? 'pl-24' : 'pl-4'}`}>
        <BtnIcono n="atras" titulo={tr('Volver a la biblioteca', 'Back to library')} onClick={onVolver} />
        {proyecto ? (
          <>
            <Portada p={proyecto} tam={44} vt={portadaVT === proyecto.id} />
            <div className="ml-1 min-w-0">
              <div className="display truncate text-[17px] font-semibold leading-tight">{proyecto.titulo || tr('Sin título', 'Untitled')}</div>
              <div className="mt-0.5 flex items-center gap-1.5 truncate text-[12px] leading-tight text-soft">
                <span className="truncate">{proyecto.artista || tr('Artista desconocido', 'Unknown artist')}</span>
                {proyecto.bpm ? (
                  <span className="num shrink-0 rounded-md bg-sunken px-1.5 py-px text-[11px] font-medium">
                    {idioma === 'en' ? Math.round(proyecto.bpm * 10) / 10 : String(Math.round(proyecto.bpm * 10) / 10).replace('.', ',')} BPM
                  </span>
                ) : null}
                {proyecto.camelot && <span className="num shrink-0 rounded-md bg-sunken px-1.5 py-px text-[11px] font-medium">{proyecto.camelot}</span>}
                {proyecto.genero && <span className="shrink-0 rounded-md bg-sunken px-1.5 py-px text-[11px] font-medium text-soft">{proyecto.genero}</span>}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="esqueleto h-11 w-11 shrink-0 rounded-xl" />
            <div className="ml-1 min-w-0">
              <div className="esqueleto h-4 w-40 rounded-md" />
              <div className="esqueleto mt-2 h-3 w-24 rounded-md" />
            </div>
          </>
        )}
        <div className="flex-1" />
        <div className="esqueleto h-9 w-28 rounded-xl" />
        <div className="esqueleto h-9 w-28 rounded-xl" />
      </header>
      <div className="flex min-h-0 flex-1 gap-5 px-6 pb-4">
        <section className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="min-h-0 flex-1 space-y-3 overflow-hidden pr-1">
            <div className="esqueleto h-14 rounded-2xl" />
            <div className="esqueleto h-11 rounded-2xl" />
            <div className="esqueleto h-[320px] rounded-3xl" />
            <div className="esqueleto h-24 rounded-2xl" />
          </div>
          <div className="esqueleto h-[100px] shrink-0 rounded-2xl" />
        </section>
        <aside className="hidden w-[clamp(340px,27vw,440px)] shrink-0 overflow-hidden rounded-3xl bg-surface px-5 py-5 lg:block">
          <div className="esqueleto h-5 w-24 rounded-md" />
          {[0, 1, 2, 3, 4, 5].map((k) => (
            <div key={k} className="mt-4">
              <div className="esqueleto h-3.5 w-2/3 rounded-md" />
              <div className="esqueleto mt-2 h-3 w-full rounded-md" />
            </div>
          ))}
        </aside>
      </div>
    </div>
  )
}

export function Editor(): JSX.Element {
  const abierto = useStore((s) => s.abierto)
  const abriendo = useStore((s) => s.abriendo)
  const proyectos = useStore((s) => s.proyectos)
  const preview = useStore((s) => s.preview)
  const exportando = useStore((s) => s.exportando)
  const ajustes = useStore((s) => s.ajustes)
  const info = useStore((s) => s.info)
  const portadaVT = useStore((s) => s.portadaVT)
  const { cerrar, deshacer, rehacer, restablecer, exportar, guardarAjustes } = useStore(
    useShallow((s) => ({ cerrar: s.cerrar, deshacer: s.deshacer, rehacer: s.rehacer, restablecer: s.restablecer, exportar: s.exportar, guardarAjustes: s.guardarAjustes }))
  )
  const idioma = useIdioma()
  const tr = useTr()
  const mac = info?.plataforma === 'darwin'
  const [panel, setPanel] = useState(true)
  const [panelEstado, setPanelEstado] = useState<'visible' | 'saliendo' | 'oculto'>('visible')
  const [verGuia, setVerGuia] = useState(false)
  const refAbierto = useRef(abierto)
  refAbierto.current = abierto

  useEffect(() => {
    if (panel) {
      setPanelEstado('visible')
      return
    }
    setPanelEstado('saliendo')
    const t = window.setTimeout(() => setPanelEstado('oculto'), 240)
    return () => window.clearTimeout(t)
  }, [panel])

  useEffect(() => {
    const h = (e: KeyboardEvent): void => {
      if (document.querySelector('[role="dialog"]')) return
      const t = e.target as HTMLElement
      const tipoInput = t?.tagName === 'INPUT' ? (t as HTMLInputElement).type : ''
      if (t?.tagName === 'TEXTAREA' || t?.isContentEditable || (t?.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes(tipoInput))) return
      const mod = e.metaKey || e.ctrlKey
      const st = useStore.getState()
      const sonar = (): void => void audio.activo.play().catch(() => {})
      const uniones = st.preview.info?.uniones ?? []
      const hecho = (): void => {
        e.preventDefault()
        useStore.setState({})
      }
      if (e.code === 'Space') {
        if (t?.tagName === 'BUTTON' && !(t as HTMLButtonElement).closest('[role=dialog]')) (t as HTMLButtonElement).blur()
        audio.alternar()
        hecho()
      } else if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) rehacer()
        else deshacer()
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        rehacer()
      } else if (mod && e.key.toLowerCase() === 'e') {
        e.preventDefault()
        if (!st.exportando.activo) void exportar()
      } else if (mod) {
        return
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const s = e.key === 'ArrowLeft' ? -1 : 1
        const ab = refAbierto.current
        const paso = e.altKey && ab ? T4(ab.analisis) : e.shiftKey ? 1 : 5
        audio.saltar(s * paso)
        hecho()
      } else if (e.key === 'Home' || (e.key === 'Enter' && !['BUTTON', 'SUMMARY', 'A', 'SELECT'].includes(t?.tagName))) {
        audio.alInicio()
        hecho()
      } else if (e.key === 'End') {
        audio.alFinal()
        hecho()
      } else if (e.key === '[' || e.key === ']') {
        const ahora = audio.tiempo
        const objetivo = e.key === ']' ? uniones.find((u) => u > ahora + 0.3) : [...uniones].reverse().find((u) => u < ahora - 0.3)
        if (objetivo !== undefined) {
          audio.usar('resultado')
          audio.ir(objetivo)
          if (!audio.sonando) sonar()
        }
        hecho()
      } else if (e.key.toLowerCase() === 'i') {
        st.escucharZona('intro')
        hecho()
      } else if (e.key.toLowerCase() === 'a') {
        st.escucharZona('acapela')
        hecho()
      } else if (e.key.toLowerCase() === 'o') {
        st.escucharZona('outro')
        hecho()
      } else if (e.key.toLowerCase() === 'f') {
        st.escucharZona('fin')
        hecho()
      } else if (e.key.toLowerCase() === 'r') {
        audio.alternarBucleTramo()
        hecho()
      } else if (e.key.toLowerCase() === 'l') {
        audio.alternarBucleTodo()
        hecho()
      } else if (e.key.toLowerCase() === 'm') {
        audio.alternarSilencio()
        hecho()
      } else if (e.key === '1') {
        audio.usar('resultado')
        hecho()
      } else if (e.key === '2') {
        audio.usar('original')
        hecho()
      } else if (e.key === '+' || e.key === '=') {
        zoomEvt({ factor: 1.6 })
        hecho()
      } else if (e.key === '-' || e.key === '_') {
        zoomEvt({ factor: 1 / 1.6 })
        hecho()
      } else if (e.key === '0') {
        zoomEvt({ todo: true })
        hecho()
      } else if (e.key.toLowerCase() === 'p') {
        setPanel((v) => !v)
        hecho()
      } else if (e.key.toLowerCase() === 's') {
        st.setVista({ seguir: !st.seguir })
        hecho()
      } else if (e.key === '?') {
        window.dispatchEvent(new Event('alargo:atajos'))
        hecho()
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [deshacer, rehacer, exportar])

  if (!abierto) {
    const proyecto = proyectos.find((p) => p.id === abriendo)
    return <Esqueleto proyecto={proyecto} mac={mac} portadaVT={portadaVT} onVolver={() => void cerrar()} />
  }
  const { analisis: an, proyecto, deshacer: d, rehacer: r } = abierto
  const avisos = preview.info?.avisos ?? []
  const modoVista = ajustes?.vistaEditor ?? 'pro'
  const establePct = Math.round((an.grid.fiables ?? 1) * 100)
  const rejillaVariable = (an.grid.fiables ?? 1) < 0.7
  const bannerRejilla = rejillaVariable && (
    <div className="entra mt-3 flex items-start gap-3 rounded-2xl bg-accent-soft px-4 py-2.5 text-[13px] text-ink" style={{ ['--i' as string]: 5 }}>
      <Icono n="aviso" size={18} className="mt-0.5 shrink-0 text-accent" />
      <span>
        {tr(
          `Tempo variable (${establePct} % estable): esta canción oscila ligeramente de ritmo. Mantén Alt al arrastrar o ajusta la rejilla en Exportación → Avanzado.`,
          `Variable tempo (${establePct}% beatgrid lock): this track drifts slightly in tempo. Hold Alt while dragging or nudge the grid under Export → Advanced.`
        )}
      </span>
    </div>
  )

  return (
    <div className="flex h-full flex-col">
      <header className={`drag flex h-16 shrink-0 items-center gap-2 pr-4 ${mac ? 'pl-24' : 'pl-4'}`}>
        <BtnIcono n="atras" titulo={tr('Volver a la biblioteca', 'Back to library')} onClick={() => void cerrar()} />
        <Portada p={proyecto} tam={44} vt={portadaVT === abierto.id} />
        <div className="ml-1 min-w-0">
          <div className="display truncate text-[17px] font-semibold leading-tight">{an.titulo || proyecto.titulo}</div>
          <div className="mt-0.5 flex items-center gap-1.5 truncate text-[12px] leading-tight text-soft">
            <span className="truncate">{an.artista || tr('Artista desconocido', 'Unknown artist')}</span>
            <span className="num shrink-0 rounded-md bg-sunken px-1.5 py-px text-[11px] font-medium">{idioma === 'en' ? an.bpm : an.bpm.toString().replace('.', ',')} BPM</span>
            {an.camelot && (
              <span className="num shrink-0 rounded-md bg-sunken px-1.5 py-px text-[11px] font-medium" title={an.key ? `${tr('Tonalidad', 'Key')} ${an.key}` : undefined}>
                {an.camelot}
              </span>
            )}
            {an.genero?.etiqueta && (
              <span className="shrink-0 rounded-md bg-accent-soft px-1.5 py-px text-[11px] font-medium text-accent">
                {idioma === 'en' ? (an.genero.etiqueta_en ?? an.genero.etiqueta) : an.genero.etiqueta}
              </span>
            )}
          </div>
        </div>
        <div className="flex-1" />
        <div className="no-drag mr-1">
          <Segmentado
            valor={modoVista}
            opciones={[
              { v: 'rapido', t: tr('Rápido', 'Quick'), titulo: tr('Vista en 3 pasos claros', 'Clean 3-card quick editor') },
              { v: 'pro', t: tr('Estudio', 'Studio'), titulo: tr('Línea de tiempo completa y controles finos', 'Full timeline and pro controls') }
            ]}
            onChange={(v) => void guardarAjustes({ vistaEditor: v })}
          />
        </div>
        <div className="no-drag flex items-center rounded-xl bg-sunken p-0.5">
          <BtnIcono n="deshacer" titulo={tr('Deshacer (Cmd/Ctrl+Z)', 'Undo (Cmd/Ctrl+Z)')} onClick={deshacer} disabled={!d.length} />
          <BtnIcono n="rehacer" titulo={tr('Rehacer (Cmd/Ctrl+Mayús+Z)', 'Redo (Cmd/Ctrl+Shift+Z)')} onClick={rehacer} disabled={!r.length} />
        </div>
        <Btn
          tam="sm"
          variante="fantasma"
          icono="repetir"
          onClick={restablecer}
          titulo={tr('Volver a la propuesta original de la IA para toda la canción', 'Reset the whole track back to the AI suggestion')}
        >
          {tr('Propuesta IA', 'AI reset')}
        </Btn>
        <Btn variante="primario" icono="bajar" className="ml-1" disabled={exportando.activo || !preview.info} onClick={() => void exportar()} titulo={tr('Exportar (Cmd/Ctrl+E)', 'Export (Cmd/Ctrl+E)')}>
          {exportando.activo ? tr('Exportando…', 'Exporting…') : `${tr('Exportar', 'Export')} ${ajustes?.formato.toUpperCase() ?? ''}`}
        </Btn>
      </header>
      {exportando.activo && <Barra valor={exportando.fraction} className="absolute inset-x-0 top-0 rounded-none" />}
      <div className="flex min-h-0 flex-1 gap-5 px-6 pb-4">
        <section className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            {modoVista === 'pro' ? (
              <>
                <div className="entra mb-2.5" style={{ ['--i' as string]: 1 }}>
                  <BarraVista panel={panel} setPanel={setPanel} verGuia={verGuia} setVerGuia={setVerGuia} />
                </div>
                {verGuia && (
                  <div className="entra mb-2.5" style={{ ['--i' as string]: 1 }}>
                    <Guia forzar onCerrar={() => setVerGuia(false)} />
                  </div>
                )}
                <div className="entra" style={{ ['--i' as string]: 2 }}>
                  <TimelineMemo />
                </div>
              </>
            ) : (
              <div className="entra" style={{ ['--i' as string]: 1 }}>
                <ModoRapidoMemo />
              </div>
            )}
            <div className="entra mt-2.5" style={{ ['--i' as string]: 4 }}>
              <Resumen />
            </div>
            {bannerRejilla}
            {preview.error && (
              <div role="alert" className="entra mt-3 flex items-start gap-3 rounded-2xl bg-surface p-4 text-[13px] text-danger" style={{ ['--i' as string]: 5 }}>
                <Icono n="aviso" size={18} className="mt-0.5 shrink-0" />
                <span>{preview.error}</span>
              </div>
            )}
            {avisos.map((a, k) => (
              <div key={a} className="entra mt-3 flex items-start gap-3 rounded-2xl bg-surface p-4 text-[13px] text-soft" style={{ ['--i' as string]: 6 + k }}>
                <Icono n="aviso" size={18} className="mt-0.5 shrink-0 text-accent" />
                <span>{(idioma === 'en' ? AVISOS_EN[a] : NOMBRE_AVISO[a]) ?? a}</span>
              </div>
            ))}
          </div>
          <div className="entra shrink-0" style={{ ['--i' as string]: 5 }}>
            <Transporte />
          </div>
        </section>
        {modoVista === 'pro' && panelEstado !== 'oculto' && (
          <aside
            className={`w-[clamp(330px,26vw,420px)] shrink-0 overflow-y-auto rounded-3xl bg-surface px-5 py-1 ${panelEstado === 'saliendo' ? 'panel-sale' : 'panel-entra'}`}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-surface py-2">
              <span className="display text-[15px] font-semibold">{tr('Ajustes', 'Settings')}</span>
              <div className="flex items-center gap-1">
                <BtnIcono n="cerrar" titulo={tr('Ocultar el panel (P)', 'Hide panel (P)')} onClick={() => setPanel(false)} />
              </div>
            </div>
            <InspectorMemo />
          </aside>
        )}
      </div>
    </div>
  )
}

const ZOOM_MAX = 3000
const zoomEvt = (d: { factor?: number; abs?: number; todo?: boolean }): void => void window.dispatchEvent(new CustomEvent('alargo:zoom', { detail: d }))

/** Barra de vista: una sola tarjeta con grupos separados por divisores. */
function BarraVista({ panel, setPanel, verGuia, setVerGuia }: { panel: boolean; setPanel: (v: boolean) => void; verGuia?: boolean; setVerGuia?: (v: boolean) => void }): JSX.Element {
  const { iman, seguir, ondaModo, alto, zoom, zoomFit, setVista } = useStore(
    useShallow((s) => ({ iman: s.iman, seguir: s.seguir, ondaModo: s.ondaModo, alto: s.alto, zoom: s.zoom, zoomFit: s.zoomFit, setVista: s.setVista }))
  )
  const tr = useTr()
  const fit = Math.max(zoomFit, 0.5)
  const z = zoom > 0 ? zoom : fit
  const u = Math.max(0, Math.min(1, Math.log(z / fit) / Math.log(ZOOM_MAX / fit)))
  const grupo = `flex shrink-0 items-center gap-1`
  const sep = 'h-6 w-px shrink-0 bg-line'
  return (
    <div className={`flex items-center rounded-2xl bg-surface text-[12px] text-soft shadow-[0_1px_0_var(--line)] gap-1.5 overflow-x-auto px-2 py-1.5`}>
      <div className={grupo} title={tr('Cómo se pegan al arrastrar. Mantén Alt para moverlo libre.', 'Snap behavior while dragging. Hold Alt for free placement.')}>
        <Segmentado valor={iman} opciones={[{ v: 'auto', t: 'Auto', titulo: tr('Cada cosa se pega a lo que le toca (compases, tiempos…)', 'Smart snap per marker') }, { v: 'compas', t: tr('Compás', 'Bar') }, { v: 'tiempo', t: tr('Tiempo', 'Beat') }, { v: 'libre', t: tr('Libre', 'Free'), titulo: tr('Sin imán: precisión total', 'No snap: ms precision') }]} onChange={(v) => setVista({ iman: v })} />
      </div>
      <div className={sep} />
      <div className={grupo}>
        <Segmentado valor={ondaModo} opciones={[{ v: 'voz', t: tr('Voz', 'Vocal'), titulo: tr('Voz en color e instrumental en gris', 'Vocals colored, instrumental gray') }, { v: 'frecuencias', t: tr('Colores', 'RGB'), titulo: tr('Graves rojos, medios verdes y agudos azules, como en tu programa de DJ', 'Red bass, green mids, blue highs like Rekordbox') }]} onChange={(v) => setVista({ ondaModo: v })} />
      </div>
      <div className={sep} />
      <button type="button" aria-pressed={seguir} title={tr('El cursor se queda a la vista mientras suena. Si te mueves a mano, deja de seguirlo hasta que vuelvas a dar al play (S)', 'Follow playhead (S)')} onClick={() => setVista({ seguir: !seguir })} className={`no-drag h-8 shrink-0 rounded-xl transition px-2 ${seguir ? 'bg-accent-soft font-medium text-accent' : 'bg-sunken hover:text-ink'}`}>
        {tr('Seguir', 'Follow')}
      </button>
      <div className={`ml-auto flex shrink-0 items-center gap-1`}>
        <button type="button" title={tr('Alejar (−)', 'Zoom out (−)')} aria-label={tr('Alejar', 'Zoom out')} onClick={() => zoomEvt({ factor: 1 / 1.6 })} className="no-drag grid h-8 w-8 place-items-center rounded-lg bg-sunken hover:text-ink">
          <Icono n="menos" size={14} />
        </button>
        <input type="range" aria-label="Zoom" style={{ width: 52, ['--p' as string]: `${u * 100}%` }} min={0} max={1} step={0.001} value={u} onChange={(e) => zoomEvt({ abs: fit * Math.pow(ZOOM_MAX / fit, parseFloat(e.target.value)) })} />
        <button type="button" title={tr('Acercar (+)', 'Zoom in (+)')} aria-label={tr('Acercar', 'Zoom in')} onClick={() => zoomEvt({ factor: 1.6 })} className="no-drag grid h-8 w-8 place-items-center rounded-lg bg-sunken hover:text-ink">
          <Icono n="mas" size={14} />
        </button>
        <button type="button" title={tr('Ver toda la canción (0)', 'Fit full track (0)')} onClick={() => zoomEvt({ todo: true })} className={`no-drag h-8 rounded-lg bg-sunken hover:text-ink px-2`}>
          {tr('Todo', 'Fit')}
        </button>
        <div className={sep} />
        <button type="button" aria-pressed={alto > 1} title={alto > 1 ? tr('Volver al tamaño normal de las pistas', 'Back to normal track height') : tr('Pistas más altas para ver mejor la onda', 'Taller waveforms')} onClick={() => setVista({ alto: alto > 1 ? 1 : 1.7 })} className={`no-drag h-8 min-w-[76px] rounded-lg px-2 transition ${alto > 1 ? 'bg-accent-soft text-accent' : 'bg-sunken hover:text-ink'}`}>
          {alto > 1 ? tr('Pequeñas', 'Short') : tr('Grandes', 'Tall')}
        </button>
        <button type="button" aria-pressed={panel} title={panel ? tr('Ocultar el panel de ajustes para ver la línea de tiempo a todo el ancho (P)', 'Hide the settings panel (P)') : tr('Mostrar el panel de ajustes (P)', 'Show the settings panel (P)')} onClick={() => setPanel(!panel)} className={`no-drag h-8 rounded-lg px-2 transition ${panel ? 'bg-accent-soft text-accent' : 'bg-sunken hover:text-ink'}`}>
          {tr('Panel', 'Panel')}
        </button>
        {setVerGuia && (
          <button type="button" aria-pressed={!!verGuia} title={tr('Cómo se usa el editor', 'Quick editor guide')} onClick={() => setVerGuia(!verGuia)} className={`no-drag grid h-8 w-8 place-items-center rounded-lg font-semibold transition ${verGuia ? 'bg-accent-soft text-accent' : 'bg-sunken hover:text-ink'}`}>
            ?
          </button>
        )}
      </div>
    </div>
  )
}
