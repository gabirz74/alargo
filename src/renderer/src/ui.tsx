import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useTr } from './i18n'
import type { Efectos } from './types'
import { fmtMs, leerTiempo, NOMBRES_PRESET_FX, PRESETS_FX_ORDEN } from './util'

const RUTAS: Record<string, string> = {
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M7 4.5h3.5v15H7zM13.5 4.5H17v15h-3.5z',
  atras: 'M15 5l-7 7 7 7',
  deshacer: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  rehacer: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3',
  mas: 'M12 5v14M5 12h14',
  menos: 'M5 12h14',
  cerrar: 'M6 6l12 12M18 6L6 18',
  carpeta: 'M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z',
  ajustes: 'M4 8h10M18 8h2M4 16h2M10 16h10M16 6v4M8 14v4',
  bajar: 'M12 4v11m0 0l-4-4m4 4l4-4M5 20h14',
  papelera: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  repetir: 'M4 12a8 8 0 0114-5.3L20 9M20 4v5h-5M20 12a8 8 0 01-14 5.3L4 15M4 20v-5h5',
  nota: 'M9 18V6l10-2v12M9 18a3 3 0 11-6 0 3 3 0 016 0zM19 16a3 3 0 11-6 0 3 3 0 016 0z',
  derecha: 'M9 5l7 7-7 7',
  ok: 'M5 12.5l4.5 4.5L19 7.5',
  aviso: 'M12 8v5m0 3.5v.01M10.3 4.2L3 17a2 2 0 001.7 3h14.6a2 2 0 001.7-3L13.7 4.2a2 2 0 00-3.4 0z',
  ojo: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  union: 'M5 12h4m6 0h4M12 7v10',
  inicio: 'M6 5v14M19 5l-10 7 10 7',
  final: 'M18 5v14M5 5l10 7-10 7',
  atras5: 'M11 6l-6 6 6 6M19 6l-6 6 6 6',
  adelante5: 'M13 6l6 6-6 6M5 6l6 6-6 6',
  volumen: 'M4 10v4h4l5 4V6l-5 4zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11',
  silencio: 'M4 10v4h4l5 4V6l-5 4zM17 9l4 6M21 9l-4 6',
  teclado: 'M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14h8',
  ayuda: 'M9.5 9a2.5 2.5 0 115 0c0 1.7-2.5 2-2.5 4M12 17v.01',
  puntos: 'M5 12h.01M12 12h.01M19 12h.01',
  enlace: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  subir: 'M12 16V5m0 0l-4 4m4-4l4 4M5 20h14',
  mezcla: 'M6 4v5m0 4v7M12 4v10m0 4v2M18 4v2m0 4v10M4 11h4M10 16h4M16 8h4',
  alargar: 'M8 7l-5 5 5 5M16 7l5 5-5 5M3 12h18'
}

export function Icono({ n, size = 18, className = '', trazo = 1.7 }: { n: keyof typeof RUTAS | string; size?: number; className?: string; trazo?: number }): JSX.Element {
  const relleno = n === 'play' || n === 'pause'
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={relleno ? 'currentColor' : 'none'} stroke={relleno ? 'none' : 'currentColor'} strokeWidth={trazo} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={RUTAS[n]} />
    </svg>
  )
}

type BtnProps = {
  children?: ReactNode
  onClick?: () => void
  variante?: 'primario' | 'suave' | 'fantasma' | 'peligro'
  disabled?: boolean
  icono?: string
  titulo?: string
  className?: string
  tam?: 'sm' | 'md' | 'lg'
}
export function Btn({ children, onClick, variante = 'suave', disabled, icono, titulo, className = '', tam = 'md' }: BtnProps): JSX.Element {
  const base = 'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors duration-150 disabled:opacity-40 disabled:pointer-events-none no-drag select-none whitespace-nowrap'
  const tams = { sm: 'h-8 px-3 text-[13px]', md: 'h-9 px-4', lg: 'h-11 px-6 text-[15px]' }[tam]
  const vars = {
    primario: 'bg-accent text-accent-ink hover:brightness-110',
    suave: 'bg-sunken text-ink hover:bg-line',
    fantasma: 'text-soft hover:text-ink hover:bg-sunken',
    peligro: 'bg-sunken text-danger hover:bg-line'
  }[variante]
  return (
    <button type="button" title={titulo} aria-label={titulo} disabled={disabled} onClick={onClick} className={`${base} ${tams} ${vars} ${className}`}>
      {icono && <Icono n={icono} size={tam === 'sm' ? 15 : 17} />}
      {children}
    </button>
  )
}

export function BotonT({ n, titulo, onClick, activo, grande }: { n: string; titulo: string; onClick: () => void; activo?: boolean; grande?: boolean }): JSX.Element {
  return (
    <button type="button" title={titulo} aria-label={titulo} onClick={onClick} className={`no-drag grid shrink-0 place-items-center rounded-full transition ${grande ? 'h-11 w-11 bg-accent text-accent-ink hover:brightness-110' : `h-9 w-9 ${activo ? 'bg-accent-soft text-accent' : 'text-soft hover:bg-sunken hover:text-ink'}`}`}>
      <Icono n={n} size={grande ? 20 : 17} />
    </button>
  )
}

export function BtnIcono({ n, onClick, titulo, disabled, activo }: { n: string; onClick?: () => void; titulo: string; disabled?: boolean; activo?: boolean }): JSX.Element {
  return (
    <button type="button" title={titulo} aria-label={titulo} disabled={disabled} onClick={onClick} className={`no-drag grid h-9 w-9 place-items-center rounded-xl transition-colors disabled:opacity-30 disabled:pointer-events-none ${activo ? 'bg-accent-soft text-accent' : 'text-soft hover:bg-sunken hover:text-ink'}`}>
      <Icono n={n} />
    </button>
  )
}

export function Segmentado<T extends string | number>({ valor, opciones, onChange, ancho, desactivado }: { valor: T; opciones: { v: T; t: string; titulo?: string; no?: string | false | null }[]; onChange: (v: T) => void; ancho?: boolean; desactivado?: string | false | null }): JSX.Element {
  return (
    <div role="radiogroup" title={desactivado || undefined} className={`inline-flex rounded-xl bg-sunken p-0.5 ${ancho ? 'w-full' : ''} ${desactivado ? 'opacity-45' : ''}`}>
      {opciones.map((o) => {
        const bloq = desactivado || o.no
        return (
          <button
            key={String(o.v)}
            type="button"
            role="radio"
            aria-checked={o.v === valor}
            aria-disabled={!!bloq}
            title={o.no || o.titulo}
            onClick={() => !bloq && onChange(o.v)}
            className={`h-8 rounded-[10px] px-3 text-[13px] transition-colors ${ancho ? 'flex-1' : ''} ${o.v === valor ? 'bg-surface text-ink shadow-sm font-medium' : bloq ? 'cursor-not-allowed text-faint line-through decoration-faint/60' : 'text-soft hover:text-ink'}`}
          >
            {o.t}
          </button>
        )
      })}
    </div>
  )
}

export function Interruptor({ valor, onChange, etiqueta, bloqueado }: { valor: boolean; onChange: (v: boolean) => void; etiqueta: string; bloqueado?: string | false | null }): JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={valor}
      aria-label={etiqueta}
      aria-disabled={!!bloqueado}
      title={bloqueado || undefined}
      onClick={() => (valor || !bloqueado) && onChange(!valor)}
      className={`relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors ${valor ? 'bg-accent' : 'bg-line'} ${bloqueado && !valor ? 'cursor-not-allowed opacity-40' : ''}`}
    >
      <span className={`absolute top-[3px] h-4 w-4 rounded-full bg-white shadow transition-all ${valor ? 'left-[19px]' : 'left-[3px]'}`} />
    </button>
  )
}

export function Fila({ etiqueta, ayuda, children, apilada }: { etiqueta: string; ayuda?: string; children: ReactNode; apilada?: boolean }): JSX.Element {
  if (apilada)
    return (
      <div className="py-1.5">
        <div className="text-[13px]">{etiqueta}</div>
        {ayuda && <div className="mb-1.5 text-[12px] leading-snug text-faint">{ayuda}</div>}
        {children}
      </div>
    )
  return (
    <div className="flex items-center justify-between gap-4 py-1.5">
      <div className="min-w-0">
        <div className="text-[13px]">{etiqueta}</div>
        {ayuda && <div className="text-[12px] leading-snug text-faint">{ayuda}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

export function Deslizador({ etiqueta, valor, min, max, paso = 1, unidad, onChange, formato, ayuda }: { etiqueta: string; valor: number; min: number; max: number; paso?: number; unidad?: string; onChange: (v: number) => void; formato?: (v: number) => string; ayuda?: string }): JSX.Element {
  const p = ((valor - min) / (max - min)) * 100
  return (
    <div className="py-1.5">
      <div className="flex items-baseline justify-between">
        <span className="text-[13px]">{etiqueta}</span>
        <span className="num text-[13px] text-soft">{formato ? formato(valor) : `${valor}${unidad ?? ''}`}</span>
      </div>
      <input type="range" aria-label={etiqueta} min={min} max={max} step={paso} value={valor} style={{ ['--p' as string]: `${p}%` }} onChange={(e) => onChange(parseFloat(e.target.value))} onDoubleClick={() => onChange(min <= 0 && max >= 0 ? 0 : valor)} />
      {ayuda && <div className="-mt-1 text-[12px] leading-snug text-faint">{ayuda}</div>}
    </div>
  )
}

// Solo una sección del panel abierta a la vez (como un acordeón): evita un panel interminable.
let seccionAbierta: string | null = null
const oyentesSeccion = new Set<() => void>()
export function abrirSeccion(id: string | null): void {
  if (seccionAbierta === id) return
  seccionAbierta = id
  oyentesSeccion.forEach((f) => f())
}
export const suscribirSeccion = (f: () => void): (() => void) => {
  oyentesSeccion.add(f)
  return () => oyentesSeccion.delete(f)
}
export const seccionActual = (): string | null => seccionAbierta
export function useSeccionAbierta(): string | null {
  return useSyncExternalStore(suscribirSeccion, () => seccionAbierta)
}

const TONOS = { intro: 'var(--graphite)', cancion: 'var(--faint)', acapela: 'var(--accent)', outro: 'var(--ok)', fx: 'var(--kick)', corte: 'var(--danger)', exportar: 'var(--ink)' } as const
export type Tono = keyof typeof TONOS

export function Seccion({ id, tono = 'cancion', titulo, resumen, children, derecha, descripcion, compacto }: { id: string; tono?: Tono; titulo: string; resumen?: string; children: ReactNode; derecha?: ReactNode; descripcion?: string; compacto?: boolean }): JSX.Element {
  const open = useSyncExternalStore(suscribirSeccion, () => seccionAbierta === id)
  const [montada, setMontada] = useState(open) // el cuerpo se queda montado mientras se pliega
  const [libre, setLibre] = useState(false) // al terminar de abrirse deja de recortar (menús desplegables)
  useEffect(() => {
    if (open) {
      setMontada(true)
      const t = window.setTimeout(() => setLibre(true), 560)
      return () => window.clearTimeout(t)
    }
    setLibre(false)
    const t = window.setTimeout(() => setMontada(false), 580)
    return () => window.clearTimeout(t)
  }, [open])
  return (
    <section className={`rounded-2xl px-3 transition-colors duration-300 ${open ? 'bg-sunken/45' : 'hover:bg-sunken/30'}`}>
      <div className={`flex items-center gap-2 ${compacto ? 'py-2.5' : 'py-3'}`}>
        <button type="button" title={compacto ? descripcion : undefined} onClick={() => abrirSeccion(open ? null : id)} aria-expanded={open} className="no-drag flex min-w-0 flex-1 items-center gap-2.5 text-left">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full transition-transform duration-300" style={{ background: TONOS[tono], transform: open ? 'scale(1.25)' : 'none' }} />
          <span className="display text-[15px] font-semibold">{titulo}</span>
          {resumen && <span className={`truncate text-[12px] text-faint transition-opacity duration-300 ${open ? 'opacity-0' : 'opacity-100'}`}>{resumen}</span>}
        </button>
        {derecha}
        <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => abrirSeccion(open ? null : id)} className="no-drag grid h-6 w-6 shrink-0 place-items-center rounded-md text-faint">
          <Icono n="derecha" size={14} className={`transition-transform duration-300 ${open ? 'rotate-90' : ''}`} />
        </button>
      </div>
      <div className={`plegable ${libre ? 'libre' : ''}`} data-cerrado={!open}>
        <div>
          {montada && (
            <div className={`seccion-cuerpo ${compacto ? 'pb-3 pl-[19px]' : 'pb-4 pl-[21px]'}`}>
              {!compacto && descripcion && <p className="mb-3 text-[12px] leading-snug text-soft">{descripcion}</p>}
              {children}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

/** Portada del proyecto: usa la miniatura (ligera) y cae a la original si aún no existe. `vt` la marca para la transición compartida. */
export function Portada({ p, tam, animar, vt }: { p: { id: string; portada?: boolean }; tam: number; animar?: boolean; vt?: boolean }): JSX.Element {
  const [fase, setFase] = useState<'mini' | 'original' | 'error'>('mini')
  const radio = tam >= 64 ? 'rounded-2xl' : 'rounded-xl'
  const estilo = { width: tam, height: tam, viewTransitionName: vt ? 'portada-activa' : undefined } as React.CSSProperties
  if (p.portada && fase !== 'error') {
    return (
      <img
        src={`media://p/${p.id}/pistas/${fase === 'mini' ? 'portada-min' : 'portada'}.jpg`}
        alt=""
        decoding="async"
        onError={() => setFase(fase === 'mini' ? 'original' : 'error')}
        className={`${radio} shrink-0 object-cover shadow-md ${animar ? 'portada-in' : ''}`}
        style={estilo}
        draggable={false}
      />
    )
  }
  return (
    <div className={`${radio} grid shrink-0 place-items-center bg-sunken text-faint`} style={estilo}>
      <Icono n="nota" size={Math.round(tam * 0.4)} />
    </div>
  )
}

export function Barra({ valor, className = '' }: { valor: number; className?: string }): JSX.Element {
  return (
    <div className={`h-[3px] w-full overflow-hidden rounded-full bg-line ${className}`}>
      <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${Math.round(Math.min(1, Math.max(0, valor)) * 100)}%` }} />
    </div>
  )
}

export function Chip({ children, activo, onClick, titulo }: { children: ReactNode; activo?: boolean; onClick?: () => void; titulo?: string }): JSX.Element {
  return (
    <button type="button" title={titulo} onClick={onClick} className={`num h-7 rounded-lg px-2.5 text-[12px] transition-colors ${activo ? 'bg-accent-soft text-accent font-medium' : 'bg-sunken text-soft hover:text-ink'}`}>
      {children}
    </button>
  )
}

/** Selector en filas envolventes para presets de efectos DJ (incluyendo recomendación por IA). */
export function SelectorPresetFx({
  fxPresets,
  activoFn,
  onElegir,
}: {
  fxPresets: Record<string, Efectos>
  activoFn: (clave: string, pr: Efectos) => boolean
  onElegir: (pr: Efectos) => void
}): JSX.Element {
  const tr = useTr()
  return (
    <div className="flex flex-wrap gap-1.5">
      {PRESETS_FX_ORDEN.map((k) => {
        const pr = fxPresets[k]
        if (!pr) return null
        const [es, en] = NOMBRES_PRESET_FX[k]
        return (
          <Chip
            key={k}
            activo={activoFn(k, pr)}
            titulo={k === 'auto' ? tr('Adaptado al género y energía de esta canción', 'Adapted to this track genre & energy') : undefined}
            onClick={() => onElegir(pr)}
          >
            {k === 'auto' ? `✦ ${tr(es, en)}` : tr(es, en)}
          </Chip>
        )
      })}
    </div>
  )
}

/** Botones − / + con valor central, para ajustes finos. */
export function Ajuste({ pasos, onPaso, texto }: { pasos: { t: string; d: number }[]; onPaso: (d: number) => void; texto?: string }): JSX.Element {
  return (
    <div className="flex items-center gap-1">
      {pasos.filter((p) => p.d < 0).map((p) => (
        <button key={p.t} type="button" onClick={() => onPaso(p.d)} className="num h-7 min-w-8 rounded-lg bg-sunken px-2 text-[12px] text-soft hover:text-ink">
          {p.t}
        </button>
      ))}
      {texto && <span className="num mx-1 min-w-[58px] text-center text-[13px]">{texto}</span>}
      {pasos.filter((p) => p.d > 0).map((p) => (
        <button key={p.t} type="button" onClick={() => onPaso(p.d)} className="num h-7 min-w-8 rounded-lg bg-sunken px-2 text-[12px] text-soft hover:text-ink">
          {p.t}
        </button>
      ))}
    </div>
  )
}

/** Hora exacta editable: escribe «1:23.456» o usa ↑ ↓ (1 ms; con Mayús 10 ms; con Alt 100 ms). */
export function CampoTiempo({ valor, onChange, etiqueta }: { valor: number; onChange: (t: number) => void; etiqueta: string }): JSX.Element {
  const tr = useTr()
  const [txt, setTxt] = useState(fmtMs(valor))
  const [editando, setEditando] = useState(false)
  const canceladoRef = useRef(false)
  useEffect(() => {
    if (!editando) setTxt(fmtMs(valor))
  }, [valor, editando])
  const aplicar = (): void => {
    if (canceladoRef.current) {
      canceladoRef.current = false
      setEditando(false)
      setTxt(fmtMs(valor))
      return
    }
    const t = leerTiempo(txt)
    if (t !== null && Math.abs(t - valor) > 1e-6) onChange(Math.max(0, t))
    setEditando(false)
    setTxt(fmtMs(t ?? valor))
  }
  return (
    <input
      aria-label={etiqueta}
      title={tr('Escribe la hora exacta (por ejemplo 1:23.456) o usa ↑ ↓: 1 ms (Mayús 10 ms, Alt 100 ms)', 'Enter exact time (e.g. 1:23.456) or use ↑ ↓: 1 ms (Shift 10 ms, Alt 100 ms)')}
      value={txt}
      onFocus={(e) => {
        canceladoRef.current = false
        setEditando(true)
        e.currentTarget.select()
      }}
      onChange={(e) => setTxt(e.target.value)}
      onBlur={aplicar}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        else if (e.key === 'Escape') {
          canceladoRef.current = true
          setTxt(fmtMs(valor))
          setEditando(false)
          ;(e.target as HTMLInputElement).blur()
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          const paso = (e.altKey ? 0.1 : e.shiftKey ? 0.01 : 0.001) * (e.key === 'ArrowUp' ? 1 : -1)
          const base = leerTiempo(txt) ?? valor
          const n = Math.max(0, base + paso)
          setTxt(fmtMs(n))
          onChange(n)
        }
      }}
      className="num no-drag h-8 w-[108px] rounded-lg bg-sunken px-2 text-[13px] outline-none focus:ring-2 focus:ring-accent"
    />
  )
}
