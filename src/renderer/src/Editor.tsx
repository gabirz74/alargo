import { useEffect, useRef, useState } from 'react'
import { audio } from './audio'
import { AVISOS_EN, useIdioma, useTr } from './i18n'
import { Inspector } from './Inspector'
import { ModoRapido } from './ModoRapido'
import { Timeline } from './Timeline'
import { useStore } from './store'
import { Barra, Btn, BtnIcono, Icono, Interruptor, Segmentado } from './ui'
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
  const tr = useTr()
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
    <div className="mt-3 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-3 text-[12px]">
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
              {tr('Canción', 'Track')}: <b>{niv.lufs_cancion.toFixed(1).replace('.', ',')} LUFS</b>
            </span>
          )}
          {dif !== null && dif !== undefined && (
            <span className={okDif ? 'text-ok' : 'font-medium text-danger'}>
              {tr('Intro vs. canción', 'Intro vs. track')}: {dif > 0 ? '+' : ''}{dif.toFixed(1).replace('.', ',')} dB
              {!okDif && (dif > 0 ? tr(' (intro alta)', ' (loud intro)') : tr(' (intro floja)', ' (quiet intro)'))}
            </span>
          )}
          <span className={niv.pico_db >= -0.2 ? 'text-danger' : 'text-faint'}>
            {tr('Pico', 'Peak')}: {niv.pico_db.toFixed(1).replace('.', ',')} dBFS
          </span>
        </div>
      )}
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
    <div className="rounded-2xl bg-surface px-4 py-3">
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

      <div className="mt-3 flex flex-wrap items-start gap-x-6 gap-y-3 border-t border-line pt-3">
        <div>
          <div className="mb-1 text-[12px] text-faint">{tr('Qué escuchas', 'Monitoring')}</div>
          <Segmentado valor={modo} opciones={[{ v: 'resultado', t: tr('Tu extended', 'Your extended'), titulo: tr('Atajo: 1', 'Shortcut: 1') }, { v: 'original', t: tr('Canción original', 'Original track'), titulo: tr('Atajo: 2', 'Shortcut: 2') }]} onChange={(v) => { audio.usar(v); useStore.setState({}) }} />
        </div>
        <div>
          <div className="mb-1 text-[12px] text-faint">{tr('Repetir', 'Loop')}</div>
          <div className="flex gap-2">
            <button type="button" aria-pressed={audio.bucleTodo} title={tr('Cuando llega al final vuelve a empezar (L)', 'Repeat full track (L)')} onClick={() => { audio.alternarBucleTodo(); useStore.setState({}) }} className={`no-drag h-8 rounded-xl px-3 text-[13px] transition ${audio.bucleTodo ? 'bg-accent-soft font-medium text-accent' : 'bg-sunken text-soft hover:text-ink'}`}>
              {tr('Toda la pista', 'Full track')}
            </button>
            <button type="button" aria-pressed={audio.bucleTramo} title={tr('Al oír una unión (los botones ⟷ de arriba), la repite una y otra vez (R)', 'Repeat cue transition (R)')} onClick={() => { audio.alternarBucleTramo(); useStore.setState({}) }} className={`no-drag h-8 rounded-xl px-3 text-[13px] transition ${audio.bucleTramo ? 'bg-accent-soft font-medium text-accent' : 'bg-sunken text-soft hover:text-ink'}`}>
              {tr('Las uniones', 'Transitions')}
            </button>
          </div>
        </div>
        <div className="min-w-[220px] flex-1">
          <div className="mb-1 flex items-center justify-end gap-3 text-[13px] text-soft">
            <span>{tr('Oír el efecto al cambiar algo', 'Auto-audition edits')}</span>
            <Interruptor etiqueta={tr('Oír el efecto al cambiar algo', 'Auto-audition edits')} valor={auto} onChange={setAuto} />
            <BtnIcono n="teclado" titulo={tr('Atajos de teclado (?)', 'Keyboard shortcuts (?)')} onClick={() => setMostrarAtajos(true)} />
          </div>
        </div>
        {preview.renderizando && <span className="pulso text-[12px] text-faint">{tr('Actualizando…', 'Rendering…')}</span>}
      </div>
      <MedidorNiveles />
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

function Guia(): JSX.Element | null {
  const { guiaVista, cerrarGuia } = useStore()
  const tr = useTr()
  if (!guiaVista) return null
  return (
    <div className="relative rounded-2xl bg-accent-soft p-5 pr-12 text-[13px] leading-relaxed">
      <div className="display mb-1 text-[16px] font-semibold text-accent">{tr('Cómo se usa', 'Quick guide')}</div>
      <ul className="grid gap-1 text-ink">
        <li>
          <b className="font-semibold">{tr('Arriba', 'Top')}</b> {tr('está tu', 'shows the')} <b className="font-semibold">{tr('canción original', 'original track')}</b>{tr(': ahí eliges qué trozos usar.', ': pick which bars to sample.')}{' '}
          <b className="font-semibold">{tr('Abajo', 'Bottom')}</b> {tr('está', 'shows')} <b className="font-semibold">{tr('tu extended', 'your extended mix')}</b>{tr(': el resultado, lo que se exporta.', ': the final mix ready to export.')}
        </li>
        <li>{tr('La rejilla muestra los tiempos (kicks): el primer tiempo de cada compás en rojo. Arrastra por la barra de arriba para moverte, acerca con Ctrl/Cmd + rueda o con + y −, y mantén Alt al arrastrar para mover sin imán.', 'The grid marks every beat, with downbeats in red. Drag the ruler to pan, zoom with Ctrl/Cmd + scroll, and hold Alt while dragging to disable snapping.')}</li>
        <li>{tr('En el panel derecho ajusta sección por sección (Intro, Entrada, Acapela, Outro, FX…). También puedes activar el Modo Rápido arriba para editar en 3 pasos.', 'Use the right sidebar section by section (Intro, Drop, Acapella, Outro, FX…), or switch to Quick Mode at the top for 3-card editing.')}</li>
      </ul>
      <div className="absolute right-2 top-2">
        <BtnIcono n="cerrar" titulo={tr('Entendido, ocultar', 'Got it, hide')} onClick={cerrarGuia} />
      </div>
    </div>
  )
}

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
  const nombres = { intro: 'Intro', cancion: tr('Canción', 'Track'), acapela: tr('Acapela', 'Acapella'), outro: 'Outro' } as const
  const color = { intro: 'bg-graphite', cancion: 'bg-faint', acapela: 'bg-accent', outro: 'bg-ok' } as const
  const nCortes = info.cortes_s?.length ?? 0
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5" aria-label={tr('Estructura de tu extended', 'Extended structure')}>
        {partes.map((p, i) => {
          const n = Math.round((p.largo / t4) * 10) / 10
          const previa = partes[i - 1]
          const zona = previa ? (p.tipo === 'cancion' ? 'intro' : p.tipo === 'outro' ? 'outro' : 'acapela') : null
          const titUnion = zona === 'intro' ? tr('Escuchar solo el paso de la intro a la canción (I)', 'Audition intro → drop transition (I)') : zona === 'outro' ? tr('Escuchar solo el empalme del outro (O)', 'Audition outro transition (O)') : tr('Escuchar solo el paso de la canción a la acapela (A)', 'Audition track → acapella transition (A)')
          const ariaUnion = titUnion
          return (
            <div key={p.tipo + i} className="flex items-center gap-1.5">
              {zona && (
                <button type="button" title={titUnion} aria-label={ariaUnion} onClick={() => escuchar(zona)} className="no-drag grid h-9 w-9 place-items-center rounded-full bg-sunken text-soft transition hover:bg-accent-soft hover:text-accent">
                  <Icono n="union" size={16} />
                </button>
              )}
              <button type="button" title={tr('Escuchar esta parte desde su principio', 'Play this section from start')} onClick={() => { audio.usar('resultado'); audio.ir(p.ini); void audio.resultado.play().catch(() => {}) }} className="no-drag flex items-center gap-2 rounded-xl bg-surface px-3 py-2 text-left text-[13px] hover:bg-sunken">
                <span className={`h-2.5 w-2.5 rounded-full ${color[p.tipo]}`} />
                <span>
                  <b className="font-semibold">{nombres[p.tipo]}</b>
                  <span className="num ml-2 text-soft">
                    {fmt(p.ini)}–{fmt(p.fin)}
                    {p.tipo !== 'cancion' ? ` · ${idioma === 'en' ? n : String(n).replace('.', ',')} ${tr('compases', 'bars')}` : nCortes ? ` · ${nCortes} ${nCortes === 1 ? tr('corte', 'cut') : tr('cortes', 'cuts')}` : ''}
                  </span>
                </span>
              </button>
            </div>
          )
        })}
      </div>
      <p className="mt-2 px-1 text-[12px] leading-snug text-faint">{tr('Pulsa una parte para oírla desde su principio. Pulsa el botón entre dos partes para oír solo el paso de una a otra.', 'Click a section to play from its start, or the join icon between sections to audition that transition.')}</p>
    </div>
  )
}

export function Editor(): JSX.Element {
  const { abierto, cerrar, deshacer, rehacer, restablecer, preview, exportar, exportando, ajustes, info, guardarAjustes } = useStore()
  const idioma = useIdioma()
  const tr = useTr()
  const mac = info?.plataforma === 'darwin'
  const [panel, setPanel] = useState(true)
  const [menuAbierto, setMenuAbierto] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const refAbierto = useRef(abierto)
  refAbierto.current = abierto

  useEffect(() => {
    if (!menuAbierto) return
    const onDown = (e: PointerEvent): void => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuAbierto(false)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setMenuAbierto(false)
    }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [menuAbierto])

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
    return (
      <div className="grid h-full place-items-center text-soft">
        <span className="pulso">{tr('Abriendo la canción…', 'Opening track…')}</span>
      </div>
    )
  }
  const { analisis: an, proyecto, deshacer: d, rehacer: r } = abierto
  const avisos = preview.info?.avisos ?? []
  const modoVista = ajustes?.vistaEditor ?? 'pro'
  const establePct = Math.round((an.grid.fiables ?? 1) * 100)
  const rejillaVariable = (an.grid.fiables ?? 1) < 0.7

  return (
    <div className="flex h-full flex-col">
      <header className={`drag flex h-14 shrink-0 items-center gap-1 pr-4 ${mac ? 'pl-24' : 'pl-4'}`}>
        <BtnIcono n="atras" titulo={tr('Volver a la biblioteca', 'Back to library')} onClick={() => void cerrar()} />
        {proyecto.portada && <img src={`media://p/${abierto.id}/pistas/portada.jpg`} alt="" className="ml-1 h-9 w-9 rounded-lg object-cover" draggable={false} />}
        <div className="ml-1 min-w-0">
          <div className="display truncate text-[17px] font-semibold leading-tight">{an.titulo || proyecto.titulo}</div>
          <div className="truncate text-[12px] leading-tight text-soft">
            {an.artista || tr('Artista desconocido', 'Unknown artist')} · <span className="num">{idioma === 'en' ? an.bpm : an.bpm.toString().replace('.', ',')} BPM</span>
            {an.camelot && <span className="num" title={an.key ? `${tr('Tonalidad', 'Key')} ${an.key}` : undefined}> · {an.camelot}</span>}
          </div>
        </div>
        <div className="flex-1" />
        <div className="no-drag mr-2">
          <Segmentado
            valor={modoVista}
            opciones={[
              { v: 'rapido', t: tr('Rápido', 'Quick'), titulo: tr('Vista en 3 pasos claros', 'Clean 3-card quick editor') },
              { v: 'pro', t: tr('Estudio', 'Studio'), titulo: tr('Línea de tiempo completa y controles finos', 'Full timeline and pro controls') }
            ]}
            onChange={(v) => void guardarAjustes({ vistaEditor: v })}
          />
        </div>
        <BtnIcono n="deshacer" titulo={tr('Deshacer (Cmd/Ctrl+Z)', 'Undo (Cmd/Ctrl+Z)')} onClick={deshacer} disabled={!d.length} />
        <BtnIcono n="rehacer" titulo={tr('Rehacer (Cmd/Ctrl+Mayús+Z)', 'Redo (Cmd/Ctrl+Shift+Z)')} onClick={rehacer} disabled={!r.length} />
        <div ref={menuRef} className="relative">
          <BtnIcono n="puntos" titulo={tr('Más opciones', 'More options')} onClick={() => setMenuAbierto((v) => !v)} />
          {menuAbierto && (
            <div className="absolute right-0 top-full z-50 mt-1 min-w-[220px] rounded-2xl bg-surface py-1.5 shadow-xl">
              <button type="button" className="no-drag flex w-full items-center gap-2 px-4 py-2 text-[13px] hover:bg-sunken" onClick={() => { restablecer(); setMenuAbierto(false) }}>
                <Icono n="repetir" size={15} />
                {tr('Volver a la propuesta de la IA', 'Reset to AI suggestion')}
              </button>
            </div>
          )}
        </div>
        <Btn variante="primario" icono="bajar" className="ml-2" disabled={exportando.activo || !preview.info} onClick={() => void exportar()} titulo={tr('Exportar (Cmd/Ctrl+E)', 'Export (Cmd/Ctrl+E)')}>
          {exportando.activo ? tr('Exportando…', 'Exporting…') : `${tr('Exportar', 'Export')} ${ajustes?.formato.toUpperCase() ?? ''}`}
        </Btn>
      </header>
      {exportando.activo && <Barra valor={exportando.fraction} className="absolute inset-x-0 top-0 rounded-none" />}
      <div className="flex min-h-0 flex-1 gap-5 px-6 pb-6">
        <section className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
          {rejillaVariable && (
            <div className="flex items-start gap-3 rounded-2xl bg-accent-soft px-4 py-3 text-[13px] text-ink">
              <Icono n="aviso" size={18} className="mt-0.5 shrink-0 text-accent" />
              <span>
                {tr(
                  `Tempo variable (${establePct} % estable): esta canción oscila ligeramente de ritmo. Mantén Alt al arrastrar o ajusta la rejilla en Exportación → Avanzado.`,
                  `Variable tempo (${establePct}% beatgrid lock): this track drifts slightly in tempo. Hold Alt while dragging or nudge the grid under Export → Advanced.`
                )}
              </span>
            </div>
          )}
          {modoVista === 'pro' ? (
            <>
              <Guia />
              <BarraVista panel={panel} setPanel={setPanel} />
              <Timeline />
            </>
          ) : (
            <ModoRapido />
          )}
          <Resumen />
          <Transporte />
          {preview.error && (
            <div role="alert" className="flex items-start gap-3 rounded-2xl bg-surface p-4 text-[13px] text-danger">
              <Icono n="aviso" size={18} className="mt-0.5 shrink-0" />
              <span>{preview.error}</span>
            </div>
          )}
          {avisos.map((a) => (
            <div key={a} className="flex items-start gap-3 rounded-2xl bg-surface p-4 text-[13px] text-soft">
              <Icono n="aviso" size={18} className="mt-0.5 shrink-0 text-accent" />
              <span>{(idioma === 'en' ? AVISOS_EN[a] : NOMBRE_AVISO[a]) ?? a}</span>
            </div>
          ))}
        </section>
        {modoVista === 'pro' && panel && (
          <aside className="w-[372px] shrink-0 overflow-y-auto rounded-3xl bg-surface px-5 py-1">
            <Inspector />
          </aside>
        )}
      </div>
    </div>
  )
}

const ZOOM_MAX = 3000
const zoomEvt = (d: { factor?: number; abs?: number; todo?: boolean }): void => void window.dispatchEvent(new CustomEvent('alargo:zoom', { detail: d }))

function BarraVista({ panel, setPanel }: { panel: boolean; setPanel: (v: boolean) => void }): JSX.Element {
  const { iman, seguir, ondaModo, alto, zoom, zoomFit, setVista, abierto } = useStore()
  const tr = useTr()
  const fit = Math.max(zoomFit, 0.5)
  const z = zoom > 0 ? zoom : fit
  const u = Math.max(0, Math.min(1, Math.log(z / fit) / Math.log(ZOOM_MAX / fit)))
  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-soft">
      <div className="flex items-center gap-1.5" title={tr('Cómo se pegan al arrastrar. Mantén Alt para moverlo libre.', 'Snap behavior while dragging. Hold Alt for free placement.')}>
        <span>{tr('Imán', 'Snap')}</span>
        <Segmentado valor={iman} opciones={[{ v: 'auto', t: 'Auto', titulo: tr('Cada cosa se pega a lo que le toca (compases, tiempos…)', 'Smart snap per marker') }, { v: 'compas', t: tr('Compás', 'Bar') }, { v: 'tiempo', t: tr('Tiempo', 'Beat') }, { v: 'libre', t: tr('Libre', 'Free'), titulo: tr('Sin imán: precisión total', 'No snap: ms precision') }]} onChange={(v) => setVista({ iman: v })} />
      </div>
      <div className="flex items-center gap-1.5">
        <span>{tr('Onda', 'Wave')}</span>
        <Segmentado valor={ondaModo} opciones={[{ v: 'voz', t: tr('Voz', 'Vocal'), titulo: tr('Voz en color e instrumental en gris', 'Vocals colored, instrumental gray') }, { v: 'frecuencias', t: tr('Colores', 'RGB'), titulo: tr('Graves rojos, medios verdes y agudos azules, como en tu programa de DJ', 'Red bass, green mids, blue highs like Rekordbox') }]} onChange={(v) => setVista({ ondaModo: v })} />
      </div>
      <button type="button" aria-pressed={seguir} title={tr('El cursor se queda a la vista mientras suena. Si te mueves a mano, deja de seguirlo hasta que vuelvas a dar al play (S)', 'Follow playhead (S)')} onClick={() => setVista({ seguir: !seguir })} className={`no-drag h-8 rounded-xl px-3 transition ${seguir ? 'bg-accent-soft font-medium text-accent' : 'bg-sunken hover:text-ink'}`}>
        {tr('Seguir el cursor', 'Follow cursor')}
      </button>
      <div className="ml-auto flex items-center gap-1.5">
        <button type="button" title={tr('Alejar (−)', 'Zoom out (−)')} aria-label={tr('Alejar', 'Zoom out')} onClick={() => zoomEvt({ factor: 1 / 1.6 })} className="no-drag grid h-7 w-7 place-items-center rounded-lg bg-sunken hover:text-ink">
          <Icono n="menos" size={14} />
        </button>
        <input type="range" aria-label="Zoom" style={{ width: 110, ['--p' as string]: `${u * 100}%` }} min={0} max={1} step={0.001} value={u} onChange={(e) => zoomEvt({ abs: fit * Math.pow(ZOOM_MAX / fit, parseFloat(e.target.value)) })} />
        <button type="button" title={tr('Acercar (+)', 'Zoom in (+)')} aria-label={tr('Acercar', 'Zoom in')} onClick={() => zoomEvt({ factor: 1.6 })} className="no-drag grid h-7 w-7 place-items-center rounded-lg bg-sunken hover:text-ink">
          <Icono n="mas" size={14} />
        </button>
        <button type="button" title={tr('Ver toda la canción (0)', 'Fit full track (0)')} onClick={() => zoomEvt({ todo: true })} className="no-drag h-7 rounded-lg bg-sunken px-2.5 hover:text-ink">
          {tr('Todo', 'Fit')}
        </button>
        <button type="button" aria-pressed={alto > 1} title={tr('Pistas más altas para ver mejor la onda', 'Taller waveforms')} onClick={() => setVista({ alto: alto > 1 ? 1 : 1.7 })} className={`no-drag h-7 rounded-lg px-2.5 transition ${alto > 1 ? 'bg-accent-soft text-accent' : 'bg-sunken hover:text-ink'}`}>
          {tr('Pistas grandes', 'Tall tracks')}
        </button>
        <button type="button" aria-pressed={!panel} title={tr('Oculta el panel de ajustes para tener la línea de tiempo a todo el ancho (P)', 'Toggle sidebar (P)')} onClick={() => setPanel(!panel)} className={`no-drag h-7 rounded-lg px-2.5 transition ${!panel ? 'bg-accent-soft text-accent' : 'bg-sunken hover:text-ink'}`}>
          {panel ? tr('Ocultar panel', 'Hide panel') : tr('Mostrar panel', 'Show panel')}
        </button>
      </div>
      {!abierto && null}
    </div>
  )
}
