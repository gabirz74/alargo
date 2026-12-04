import { useEffect, useRef, useState } from 'react'
import { useIdioma, useTr } from './i18n'
import { useStore } from './store'
import type { Fuente } from './types'
import { abrirSeccion, Ajuste, Btn, CampoTiempo, Chip, Deslizador, Fila, Interruptor, Segmentado, Seccion, SelectorPresetFx } from './ui'
import type { Capa, Efectos } from './types'
import { aBruto, barK, barNumber, barTime, clonarFx, esQuickHitter, fmt, NOMBRES_PRESET_FX, rangoQuickHitter, T4 } from './util'

const sgn = (v: number, d = 1): string => (v > 0 ? '+' : '') + v.toFixed(d).replace('.', ',')

function Efecto({ titulo, ayuda, on, onChange, children, bloqueo }: { titulo: string; ayuda: string; on: boolean; onChange: (v: boolean) => void; children?: React.ReactNode; bloqueo?: string | null }): JSX.Element {
  return (
    <div className="border-t border-line py-2.5 first:border-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[13px] font-medium">{titulo}</div>
          <div className="text-[12px] leading-snug text-faint">{ayuda}</div>
          {on && bloqueo && (
            <div className="mt-1 rounded-lg bg-sunken px-2 py-1 text-[11px] leading-snug text-danger">⚠ {bloqueo}</div>
          )}
        </div>
        <Interruptor etiqueta={titulo} valor={on} onChange={onChange} />
      </div>
      {on && children && <div className="mt-2 pl-1">{children}</div>}
    </div>
  )
}

function PortadaVista({ id, marca }: { id: string; marca: boolean }): JSX.Element {
  return (
    <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-sunken">
      <img src={`media://p/${id}/pistas/portada.jpg`} alt="Portada" className="h-full w-full object-cover" draggable={false} />
      {marca && (
        <div className="absolute inset-x-0 bottom-0 flex h-[13%] items-center justify-center border-t border-[#6e76ff] bg-[rgba(8,10,20,0.75)] text-[7px] font-bold tracking-[0.25em] text-white">EXTENDED</div>
      )}
    </div>
  )
}

function CapaFila({ nombre, ayuda, capa, fuente, onChange, ultima }: { nombre: string; ayuda: string; capa: Capa; fuente: number; onChange: (f: (c: Capa) => void, clave?: string) => void; ultima?: boolean }): JSX.Element {
  const ab = useStore((s) => s.abierto)
  if (!ab) return <></>
  const an = ab.analisis
  const k0 = barK(an, capa.desde_s ?? fuente)
  return (
    <div className="border-t border-line py-2.5 first:border-0">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[13px] font-medium">{nombre}</div>
          <div className="text-[12px] leading-snug text-faint">{ayuda}</div>
        </div>
        <Interruptor etiqueta={nombre} valor={capa.on} onChange={(v) => (v || !ultima) && onChange((c) => void (c.on = v))} />
      </div>
      {capa.on && (
        <div className="mt-2 pl-1">
          <Deslizador etiqueta="Volumen" valor={capa.nivel_db} min={-24} max={6} paso={0.5} formato={(v) => `${v > 0 ? '+' : ''}${v} dB`} onChange={(v) => onChange((c) => void (c.nivel_db = v), 'capa-' + nombre)} />
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] text-soft">{capa.desde_s === null ? 'Del mismo trozo' : `Del compás ${barNumber(an, k0)} (${fmt(capa.desde_s)})`}</span>
            <div className="flex items-center gap-1">
              <Ajuste pasos={[{ t: '−8', d: -8 }, { t: '−1', d: -1 }, { t: '+1', d: 1 }, { t: '+8', d: 8 }]} onPaso={(d) => onChange((c) => void (c.desde_s = barTime(an, barK(an, c.desde_s ?? fuente) + d)))} />
              {capa.desde_s !== null && <Chip onClick={() => onChange((c) => void (c.desde_s = null))}>Igual</Chip>}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Acciones({ onEscuchar, onRestablecer }: { onEscuchar?: () => void; onRestablecer: () => void }): JSX.Element {
  const tr = useTr()
  const idioma = useIdioma()
  return (
    <div className="mb-3 flex flex-wrap gap-2">
      {onEscuchar && (
        <Btn tam="sm" icono="play" onClick={onEscuchar} titulo={tr('Escucha el empalme afectado por esta sección', 'Audition this transition')}>
          {tr('Escuchar el empalme', 'Audition join')}
        </Btn>
      )}
      <Btn tam="sm" variante="fantasma" icono="repetir" onClick={onRestablecer} titulo={tr('Devuelve esta sección a lo que propuso la IA', 'Reset this section to AI defaults')}>
        {tr('Restablecer', 'Reset')}
      </Btn>
    </div>
  )
}

type DefEfecto = { clave: string; titulo: string; ayuda: string; on: boolean; onToggle: (v: boolean) => void; controles?: JSX.Element; bloqueo?: string | null }

function ZonaFx({ efectos }: { efectos: DefEfecto[] }): JSX.Element {
  const tr = useTr()
  const idioma = useIdioma()
  const [abierto, setAbierto] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!abierto) return
    const onDown = (e: PointerEvent): void => {
      if (!menuRef.current?.contains(e.target as Node)) setAbierto(false)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setAbierto(false)
    }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [abierto])
  const activos = efectos.filter((e) => e.on)
  const apagados = efectos.filter((e) => !e.on)
  return (
    <div>
      {activos.map((ef) => (
        <Efecto key={ef.clave} titulo={ef.titulo} ayuda={ef.ayuda} on={ef.on} onChange={ef.onToggle} bloqueo={ef.bloqueo}>
          {ef.controles}
        </Efecto>
      ))}
      {apagados.length > 0 && (
        <div ref={menuRef} className="relative mt-2">
          <button type="button" onClick={() => setAbierto((v) => !v)} className="no-drag flex items-center gap-1.5 text-[12px] text-soft hover:text-ink">
            <span className="grid h-5 w-5 place-items-center rounded-full bg-sunken text-[14px] leading-none">+</span>
            {tr('Añadir efecto', 'Add effect')}
          </button>
          {abierto && (
            <div className="absolute left-0 top-full z-40 mt-1 max-h-[60vh] min-w-[240px] overflow-y-auto rounded-2xl border border-line bg-surface py-1.5 shadow-xl">
              {apagados.map((ef) => (
                <button
                  key={ef.clave}
                  type="button"
                  disabled={!!ef.bloqueo}
                  className="no-drag w-full px-4 py-2 text-left text-[13px] hover:bg-sunken disabled:cursor-not-allowed disabled:hover:bg-transparent"
                  title={ef.bloqueo ?? ef.ayuda}
                  onClick={() => { ef.onToggle(true); setAbierto(false) }}
                >
                  <span className={ef.bloqueo ? 'text-faint' : ''}>{ef.titulo}</span>
                  {ef.bloqueo && <span className="block max-w-[260px] text-[11px] leading-snug text-faint">{ef.bloqueo}</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function Inspector(): JSX.Element | null {
  const ab = useStore((s) => s.abierto)
  const info = useStore((s) => s.preview.info)
  const cambiar = useStore((s) => s.cambiar)
  const moverRejilla = useStore((s) => s.moverRejilla)
  const reiniciarRejilla = useStore((s) => s.reiniciarRejilla)
  const escuchar = useStore((s) => s.escucharZona)
  const restablecerSeccion = useStore((s) => s.restablecerSeccion)
  const fxPresets = useStore((s) => s.fxPresets)
  const ajustes = useStore((s) => s.ajustes)
  const seleccionando = useStore((s) => s.seleccionando)
  const setSeleccionando = useStore((s) => s.setSeleccionando)
  const elegirTrozo = useStore((s) => s.elegirTrozo)
  const elegirTrozoOutro = useStore((s) => s.elegirTrozoOutro)
  const alternarQuickHitter = useStore((s) => s.alternarQuickHitter)
  const moverEntrada = useStore((s) => s.moverEntrada)
  const anadirCorte = useStore((s) => s.anadirCorte)
  const quitarCorte = useStore((s) => s.quitarCorte)
  const escucharCorte = useStore((s) => s.escucharCorte)
  const guardarAjustes = useStore((s) => s.guardarAjustes)
  const guardarPresetFx = useStore((s) => s.guardarPresetFx)
  const borrarPresetFx = useStore((s) => s.borrarPresetFx)
  const exportarPack = useStore((s) => s.exportarPack)
  const exportando = useStore((s) => s.exportando)
  const tr = useTr()
  const idioma = useIdioma()
  const [guardandoFx, setGuardandoFx] = useState(false)
  const [nombreFx, setNombreFx] = useState('')
  const [packVar, setPackVar] = useState<('extended' | 'quick_hitter' | 'instrumental' | 'acapela')[]>(['extended', 'quick_hitter', 'acapela'])
  const idAbierto = ab?.id
  useEffect(() => {
    abrirSeccion(null) // al abrir una canción todas las secciones empiezan cerradas
  }, [idAbierto])
  if (!ab) return null
  const { edicion: e, analisis: an } = ab
  const T = an.grid.T
  const t4 = T4(an)
  const it = e.intro
  const ac = e.acapela
  const ou = e.outro

  const setFx = (f: (x: Efectos) => void, clave?: string): void =>
    cambiar((x) => { f(x.fx); x.fx.preset = 'personalizado' }, clave)
  const fuenteIntro = e.intro.fuente_s ?? e.intro.start_s
  const kFuente = barK(an, fuenteIntro)
  const fuenteOutro = ou.fuente_s ?? e.intro.fuente_s ?? e.intro.start_s
  const kOutro = barK(an, fuenteOutro)
  const qhActivo = esQuickHitter(e, an)
  const qhRango = rangoQuickHitter(e, an)
  const resumenCortes = [qhActivo ? 'Versión corta' : null, (e.cortes_salida ?? []).length ? `${(e.cortes_salida ?? []).length} cortes` : null].filter(Boolean).join(' · ') || 'Sin cortes'
  const setTr = (f: (x: Efectos['transicion']) => void, clave?: string): void =>
    cambiar((x) => { f(x.fx.transicion); x.fx.preset = 'personalizado' }, clave)
  const cercanas = an.entradas_voz.filter(([t, gap]) => t > e.song.start_s - 3 * t4 && t < e.song.start_s + 3 * t4 && gap >= 0.1).slice(0, 6)
  const kAc = ac.start_s !== null ? barK(an, ac.start_s) : 0

  // ——— Reglas de compatibilidad: qué opciones se pisan o no harían nada con la configuración actual ———
  const fi = e.fx.intro
  const ft = e.fx.transicion
  const fsal = e.fx.salida
  const capasOn = it.capas.on
  const solapa = it.enlace.tipo === 'solapar'
  const prim = it.progresiva?.on ? it.progresiva.primera : null
  const hayAcapela = ac.enabled && ac.start_s !== null
  const pisa = (nombre: string): string => tr(`Se pisa con «${nombre}»: los dos actúan sobre los mismos últimos tiempos.`, `Clashes with "${nombre}": both act on the same last beats.`)
  const finTexto = (clave: 'corte' | 'freno' | 'spinback' | 'tartamudeo' | 'silencio' | 'corte_ritmico'): string => ({
    corte: tr('Silencio antes de la voz', 'Silence before vocal'),
    silencio: tr('Silencio antes de entrar', 'Silence before entry'),
    freno: tr('Freno de vinilo', 'Vinyl brake'),
    spinback: 'Spinback',
    tartamudeo: tr('Tartamudeo', 'Stutter'),
    corte_ritmico: tr('Voz cortada al ritmo', 'Rhythmic gate'),
  })[clave]
  const finIntro = (yo: 'corte' | 'freno' | 'spinback' | 'tartamudeo'): string | null => {
    if (yo !== 'tartamudeo' && solapa) return tr('No encaja con «Se desvanece debajo»: la intro sigue sonando bajo la canción.', 'Not compatible with "Fade underneath": the intro keeps playing under the song.')
    for (const [k, on] of [['corte', fi.corte.on], ['freno', fi.freno.on], ['spinback', fi.spinback?.on], ['tartamudeo', fi.tartamudeo.on]] as const) {
      if (yo !== k && on) return pisa(finTexto(k))
    }
    return null
  }
  const finTrans = (yo: 'silencio' | 'freno' | 'spinback' | 'tartamudeo'): string | null => {
    for (const [k, on] of [['silencio', ft.silencio.on], ['freno', ft.freno.on], ['spinback', ft.spinback?.on], ['tartamudeo', ft.tartamudeo.on]] as const) {
      if (yo !== k && on) return pisa(finTexto(k))
    }
    return null
  }
  const spinbackControles = (tiempos: number | undefined, onPaso: (v: number) => void): JSX.Element => (
    <Fila etiqueta={tr('Dura', 'Length')}>
      <Segmentado
        valor={tiempos ?? 1}
        opciones={[{ v: 0.5, t: tr('½ tiempo', '½ beat') }, { v: 1, t: tr('1 tiempo', '1 beat') }, { v: 2, t: tr('2 tiempos', '2 beats') }]}
        onChange={onPaso}
      />
    </Fila>
  )
  const downlifterControles = (compases: number | undefined, nivel: number | undefined, onCompases: (v: number) => void, onNivel: (v: number) => void): JSX.Element => (
    <>
      <Deslizador etiqueta={tr('Dura', 'Length')} valor={compases ?? 2} min={1} max={4} formato={(v) => `${v} ${tr('compases', 'bars')}`} onChange={onCompases} />
      <Deslizador etiqueta={tr('Volumen', 'Level')} valor={nivel ?? -12} min={-24} max={-3} formato={(v) => `${v} dB`} onChange={onNivel} />
    </>
  )
  const bloqBateriaIntro = it.loop_bars
    ? tr('No se aplica con «Repetir en bucle» activado.', 'Ignored while "Loop bars" is on.')
    : capasOn
      ? tr('Con «Mezclar por capas» sube el volumen de la capa Batería.', 'With stem layers, raise the Drums layer instead.')
      : it.source === 'drums'
        ? tr('La intro ya es solo batería.', 'The intro is already drums only.')
        : null
  const bloqFiltroIntro = prim === 'filtro' ? tr('La intro progresiva ya filtra la 1.ª mitad.', 'The progressive intro already filters the 1st half.') : null
  const sinAcapela = hayAcapela ? null : tr('Necesita la acapela final activada.', 'Requires the final acapella.')
  const finSalida = (yo: 'freno' | 'spinback' | 'corte_ritmico'): string | null => {
    if (sinAcapela) return sinAcapela
    if (yo !== 'corte_ritmico' && fsal.corte_ritmico.on) return pisa(tr('Voz cortada al ritmo', 'Rhythmic gate'))
    if (yo !== 'freno' && fsal.freno.on) return pisa(tr('Freno de vinilo', 'Vinyl brake'))
    if (yo !== 'spinback' && fsal.spinback?.on) return pisa('Spinback')
    return null
  }
  const conIntro = (lista: DefEfecto[]): DefEfecto[] =>
    it.enabled ? lista : lista.map((ef) => ({ ...ef, bloqueo: tr('Necesita la intro activada.', 'Requires the intro.') }))
  const capasActivas = (['bateria', 'bajo', 'melodia', 'voz'] as const).filter((k) => it.capas[k].on).length
  const sec = { compacto: true }
  const bloqueTransicion = (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        <Btn tam="sm" icono="play" onClick={() => escuchar('acapela')} titulo="Escucha el paso de la canción a la acapela (A)">Escuchar el paso</Btn>
        <Btn tam="sm" variante="fantasma" icono="repetir" onClick={() => restablecerSeccion('transicion')} titulo="Vuelve a lo que propuso la IA">Restablecer</Btn>
      </div>
      <Fila apilada etiqueta={tr('Estilo', 'Style')}>
        <SelectorPresetFx
          fxPresets={fxPresets}
          activoFn={(_, pr) => !!pr.transicion && JSON.stringify(pr.transicion) === JSON.stringify(e.fx.transicion)}
          onElegir={(pr) => cambiar((x) => { x.fx.transicion = clonarFx(pr).transicion; x.fx.preset = 'personalizado' })}
        />
      </Fila>
      <ZonaFx efectos={[
        { clave: 'tr-filtro', titulo: 'La canción se apaga', ayuda: 'La canción va perdiendo agudos justo antes de entrar la acapela.', on: e.fx.transicion.filtro.on, onToggle: (v) => setTr((f) => void (f.filtro.on = v)), controles: <><Deslizador etiqueta="Tarda" valor={e.fx.transicion.filtro.compases} min={1} max={4} formato={(v) => `${v} compases`} onChange={(v) => setTr((f) => void (f.filtro.compases = v), 'tr1')} /><Deslizador etiqueta="Acaba apagada en" valor={e.fx.transicion.filtro.hasta_hz} min={150} max={3000} paso={50} formato={(v) => `${v} Hz`} onChange={(v) => setTr((f) => void (f.filtro.hasta_hz = v), 'tr2')} /></> },
        { clave: 'tr-washout', titulo: tr('Washout (echo freeze)', 'Echo freeze / washout'), ayuda: tr('Sube filtro high-pass, baña en reverb y suelta un eco flotante mientras entra la acapela.', 'High-pass sweep into reverb and floating echo tail over the acapella entry.'), on: e.fx.transicion.washout?.on ?? false, onToggle: (v) => setTr((f) => void ((f.washout ??= { on: false, compases: 2, nivel_db: -5 }).on = v)), controles: <><Deslizador etiqueta={tr('Dura', 'Length')} valor={e.fx.transicion.washout?.compases ?? 2} min={1} max={4} formato={(v) => `${v} ${tr('compases', 'bars')}`} onChange={(v) => setTr((f) => void ((f.washout ??= { on: false, compases: 2, nivel_db: -5 }).compases = v), 'trw1')} /><Deslizador etiqueta={tr('Cola de eco', 'Echo tail')} valor={e.fx.transicion.washout?.nivel_db ?? -5} min={-18} max={0} formato={(v) => `${v} dB`} onChange={(v) => setTr((f) => void ((f.washout ??= { on: false, compases: 2, nivel_db: -5 }).nivel_db = v), 'trw2')} /></> },
        { clave: 'tr-riser', titulo: 'Subida de ruido', ayuda: 'Un barrido que crece y se corta justo cuando entra la acapela.', on: e.fx.transicion.riser.on, onToggle: (v) => setTr((f) => void (f.riser.on = v)), controles: <><Deslizador etiqueta="Dura" valor={e.fx.transicion.riser.compases} min={1} max={4} formato={(v) => `${v} compases`} onChange={(v) => setTr((f) => void (f.riser.compases = v), 'tr3')} /><Deslizador etiqueta="Volumen" valor={e.fx.transicion.riser.nivel_db} min={-24} max={-4} formato={(v) => `${v} dB`} onChange={(v) => setTr((f) => void (f.riser.nivel_db = v), 'tr4')} /></> },
        { clave: 'tr-platillo', titulo: 'Platillo invertido', ayuda: 'Un platillo al revés que crece hasta la entrada.', on: e.fx.transicion.platillo_inv.on, onToggle: (v) => setTr((f) => void (f.platillo_inv.on = v)), controles: <><Fila etiqueta="Dura"><Segmentado valor={e.fx.transicion.platillo_inv.tiempos} opciones={[{ v: 4, t: '4' }, { v: 8, t: '8' }, { v: 16, t: '16 tiempos' }]} onChange={(v) => setTr((f) => void (f.platillo_inv.tiempos = v))} /></Fila><Deslizador etiqueta="Volumen" valor={e.fx.transicion.platillo_inv.nivel_db} min={-24} max={-3} formato={(v) => `${v} dB`} onChange={(v) => setTr((f) => void (f.platillo_inv.nivel_db = v), 'tr5')} /></> },
        { clave: 'tr-voz-rev', titulo: tr('Voz invertida (aspiración)', 'Reverse vocal swell'), ayuda: tr('Usa la primera frase de la acapela invertida con reverb para anunciar que entra la voz.', 'Swells into the acapella using its reversed vocal attack with reverb.'), on: e.fx.transicion.voz_reversa?.on ?? false, onToggle: (v) => setTr((f) => void ((f.voz_reversa ??= { on: false, nivel_db: -6 }).on = v)), controles: <Deslizador etiqueta={tr('Volumen', 'Level')} valor={e.fx.transicion.voz_reversa?.nivel_db ?? -6} min={-20} max={0} formato={(v) => `${v} dB`} onChange={(v) => setTr((f) => void ((f.voz_reversa ??= { on: false, nivel_db: -6 }).nivel_db = v), 'trvr')} /> },
        { clave: 'tr-sirena', titulo: 'Sirena que sube', ayuda: 'Un tono que sube de altura hasta la entrada.', on: e.fx.transicion.sirena.on, onToggle: (v) => setTr((f) => void (f.sirena.on = v)), controles: <><Deslizador etiqueta="Dura" valor={e.fx.transicion.sirena.compases} min={1} max={4} formato={(v) => `${v} compases`} onChange={(v) => setTr((f) => void (f.sirena.compases = v), 'tr6')} /><Deslizador etiqueta="Volumen" valor={e.fx.transicion.sirena.nivel_db} min={-36} max={-8} formato={(v) => `${v} dB`} onChange={(v) => setTr((f) => void (f.sirena.nivel_db = v), 'tr7')} /></> },
        { clave: 'tr-redoble', titulo: 'Redoble de caja', ayuda: 'Una caja que va acelerando hasta que entra la acapela.', on: e.fx.transicion.redoble.on, onToggle: (v) => setTr((f) => void (f.redoble.on = v)), controles: <><Fila etiqueta="Dura"><Segmentado valor={e.fx.transicion.redoble.tiempos} opciones={[{ v: 2, t: '2' }, { v: 4, t: '4' }, { v: 8, t: '8 tiempos' }]} onChange={(v) => setTr((f) => void (f.redoble.tiempos = v))} /></Fila><Deslizador etiqueta="Volumen" valor={e.fx.transicion.redoble.nivel_db} min={-24} max={-3} formato={(v) => `${v} dB`} onChange={(v) => setTr((f) => void (f.redoble.nivel_db = v), 'tr8')} /></> },
        { clave: 'tr-silencio', bloqueo: finTrans('silencio'), titulo: 'Silencio antes de entrar', ayuda: 'La canción se calla un instante para que la acapela entre con más fuerza.', on: e.fx.transicion.silencio.on, onToggle: (v) => setTr((f) => void (f.silencio.on = v)), controles: <Fila etiqueta="Dura"><Segmentado valor={e.fx.transicion.silencio.tiempos} opciones={[{ v: 1, t: '1 tiempo' }, { v: 2, t: '2 tiempos' }]} onChange={(v) => setTr((f) => void (f.silencio.tiempos = v))} /></Fila> },
        { clave: 'tr-freno', bloqueo: finTrans('freno'), titulo: 'Freno de vinilo', ayuda: 'La canción se frena y el tono cae justo antes de entrar.', on: e.fx.transicion.freno.on, onToggle: (v) => setTr((f) => void (f.freno.on = v)), controles: <Fila etiqueta="Dura"><Segmentado valor={e.fx.transicion.freno.tiempos} opciones={[{ v: 1, t: '1 tiempo' }, { v: 2, t: '2' }, { v: 4, t: '4' }]} onChange={(v) => setTr((f) => void (f.freno.tiempos = v))} /></Fila> },
        { clave: 'tr-spinback', bloqueo: finTrans('spinback'), titulo: tr('Spinback (retroceso DJ)', 'DJ spinback'), ayuda: tr('Gira el plato hacia atrás justo antes de soltar la acapela.', 'Turntable rewind right before the acapella drops.'), on: e.fx.transicion.spinback?.on ?? false, onToggle: (v) => setTr((f) => void ((f.spinback ??= { on: false, tiempos: 1 }).on = v)), controles: spinbackControles(e.fx.transicion.spinback?.tiempos, (v) => setTr((f) => void ((f.spinback ??= { on: false, tiempos: 1 }).tiempos = v))) },
        { clave: 'tr-tartamudeo', bloqueo: finTrans('tartamudeo'), titulo: 'Tartamudeo', ayuda: 'Un trocito de la canción se repite justo antes de entrar la acapela.', on: e.fx.transicion.tartamudeo.on, onToggle: (v) => setTr((f) => void (f.tartamudeo.on = v)), controles: <><Fila etiqueta="Dura"><Segmentado valor={e.fx.transicion.tartamudeo.tiempos} opciones={[{ v: 1, t: '1 tiempo' }, { v: 2, t: '2' }, { v: 4, t: '4' }]} onChange={(v) => setTr((f) => void (f.tartamudeo.tiempos = v))} /></Fila><Fila etiqueta="Trocito"><Segmentado valor={e.fx.transicion.tartamudeo.division} opciones={[{ v: 0.5, t: '½' }, { v: 0.25, t: '¼' }, { v: 0.125, t: '⅛' }]} onChange={(v) => setTr((f) => void (f.tartamudeo.division = v))} /></Fila></> },
        { clave: 'tr-eco', titulo: 'Eco de la canción', ayuda: 'Lo último que suena se repite como un eco y cae sobre la entrada de la acapela.', on: e.fx.transicion.eco.on, onToggle: (v) => setTr((f) => void (f.eco.on = v)), controles: <><Fila etiqueta="Velocidad"><Segmentado valor={e.fx.transicion.eco.division} opciones={[{ v: 0.5, t: 'Rápido' }, { v: 0.75, t: 'Medio' }, { v: 1, t: 'Lento' }]} onChange={(v) => setTr((f) => void (f.eco.division = v))} /></Fila><Fila etiqueta="Estéreo ping-pong" ayuda="Alterna izquierda/derecha estilo mesa Pioneer."><Interruptor etiqueta="Estéreo ping-pong en eco de transición" valor={e.fx.transicion.eco.ping_pong ?? true} onChange={(v) => setTr((f) => void (f.eco.ping_pong = v))} /></Fila><Deslizador etiqueta="Volumen del eco" valor={e.fx.transicion.eco.mezcla_db} min={-18} max={0} formato={(v) => `${v} dB`} onChange={(v) => setTr((f) => void (f.eco.mezcla_db = v), 'tr9')} /></> },
        { clave: 'tr-impacto', titulo: 'Golpe al entrar', ayuda: 'Un golpe grave con platillo justo cuando empieza la acapela.', on: e.fx.transicion.impacto.on, onToggle: (v) => setTr((f) => void (f.impacto.on = v)), controles: <Deslizador etiqueta="Volumen" valor={e.fx.transicion.impacto.nivel_db} min={-24} max={-3} formato={(v) => `${v} dB`} onChange={(v) => setTr((f) => void (f.impacto.nivel_db = v), 'tr10')} /> },
        { clave: 'tr-downlifter', titulo: tr('Downlifter al entrar', 'Entry downlifter'), ayuda: tr('Barrido descendente suave que acompaña la entrada de la acapela.', 'Smooth descending sweep easing into the acapella.'), on: e.fx.transicion.downlifter?.on ?? false, onToggle: (v) => setTr((f) => void ((f.downlifter ??= { on: false, compases: 1, nivel_db: -13 }).on = v)), controles: downlifterControles(e.fx.transicion.downlifter?.compases ?? 1, e.fx.transicion.downlifter?.nivel_db ?? -13, (v) => setTr((f) => void ((f.downlifter ??= { on: false, compases: 1, nivel_db: -13 }).compases = v), 'trdl1'), (v) => setTr((f) => void ((f.downlifter ??= { on: false, compases: 1, nivel_db: -13 }).nivel_db = v), 'trdl2')) },
        { clave: 'tr-graves', titulo: 'Caída de graves', ayuda: 'Un sub grave largo que retumba al entrar la acapela.', on: e.fx.transicion.caida_graves.on, onToggle: (v) => setTr((f) => void (f.caida_graves.on = v)), controles: <Deslizador etiqueta="Volumen" valor={e.fx.transicion.caida_graves.nivel_db} min={-24} max={-3} formato={(v) => `${v} dB`} onChange={(v) => setTr((f) => void (f.caida_graves.nivel_db = v), 'tr11')} /> },
      ]} />
    </>
  )

  return (
    <div className="panel-lista">
      {/* ——— INTRO ——— */}
      <Seccion id="intro" tono="intro" titulo="Intro" descripcion={tr('Un tramo instrumental con ritmo antes de que entre la canción, para poder mezclarla. El bloque gris de la pista de arriba es el trozo que se usa.', 'Beat-matched instrumental intro before vocals drop. The gray block above is the sampled bar range.')} resumen={it.enabled ? `${it.bars} ${tr('compases', 'bars')}` : tr('Apagada', 'Off')} {...sec} derecha={<Interruptor etiqueta="Intro" valor={it.enabled} onChange={(v) => cambiar((x) => void (x.intro.enabled = v))} />}>
        {it.enabled && (
          <>
            <Acciones onEscuchar={() => escuchar('intro')} onRestablecer={() => restablecerSeccion('intro')} />
            <Fila apilada etiqueta={tr('Sonido', 'Sound')} ayuda={e.intro.capas.on ? tr('Ahora mandan las capas de «Qué suena en la intro».', 'Overridden by stem layers below.') : tr('Qué se oye en la intro.', 'What stems play in the intro.')}>
              <Segmentado<Fuente>
                valor={it.source}
                desactivado={capasOn && tr('Desactiva «Mezclar por capas» para elegir el sonido aquí.', 'Turn off stem layers to choose here.')}
                opciones={[
                  { v: 'inst', t: tr('Completo', 'Full'), titulo: tr('Todo el instrumental', 'All instrumental') },
                  { v: 'drums', t: tr('Batería', 'Drums'), no: prim && prim !== 'filtro' && tr('Con la intro progresiva, la 2.ª mitad tiene que sonar más llena que la 1.ª.', 'With a progressive intro, the 2nd half must be fuller than the 1st.') },
                  { v: 'drums_bass', t: tr('Bat. + bajo', 'Drums + bass'), no: prim === 'drums_bass' && tr('Sonaría igual que la 1.ª mitad de la intro progresiva.', 'Would sound the same as the progressive 1st half.') }
                ]}
                onChange={(v) => cambiar((x) => void (x.intro.source = v))}
              />
            </Fila>
            <Fila etiqueta={tr('Intro progresiva (en 2 mitades)', 'Progressive 2-half intro')} ayuda={tr('1.ª mitad más limpia y 2.ª mitad con el sonido elegido arriba.', 'Cleaner 1st half building into full intro sound on 2nd half.')}>
              <Interruptor etiqueta={tr('Intro progresiva en 2 mitades', 'Progressive 2-half intro')} valor={!!it.progresiva?.on} onChange={(v) => cambiar((x) => {
                let primera = x.intro.progresiva?.primera ?? 'drums'
                if (v && x.intro.capas.on) {
                  if (primera === 'drums' && !x.intro.capas.bateria.on) primera = x.intro.capas.bajo.on ? 'drums_bass' : 'filtro'
                  if (primera === 'drums_bass' && !x.intro.capas.bateria.on && !x.intro.capas.bajo.on) primera = 'filtro'
                } else if (v && x.intro.source === 'drums_bass' && primera === 'drums_bass') primera = 'drums'
                if (v && primera === 'filtro' && x.fx.intro.filtro.on) primera = 'drums'
                x.intro.progresiva = { on: v, primera }
                if (v && !x.intro.capas.on && x.intro.source === 'drums') x.intro.source = 'inst'
              })} />
            </Fila>
            {it.progresiva?.on && (
              <Fila apilada etiqueta={tr('En la 1.ª mitad suena', '1st half plays')} ayuda={tr(`Compases 1–${Math.max(1, Math.floor(it.bars / 2))}: entra progresivo; en la 2.ª mitad (${it.bars - Math.floor(it.bars / 2)} restantes) rompe completo.`, `Bars 1–${Math.max(1, Math.floor(it.bars / 2))}: buildup; full mix on remaining ${it.bars - Math.floor(it.bars / 2)} bars.`)}>
                <Segmentado<'drums' | 'drums_bass' | 'filtro'>
                  valor={it.progresiva.primera}
                  opciones={[
                    { v: 'drums', t: tr('Batería', 'Drums'), no: capasOn ? !it.capas.bateria.on && tr('Activa la capa Batería.', 'Enable the Drums layer.') : it.source === 'drums' && tr('La intro ya es solo batería.', 'The intro is already drums only.') },
                    { v: 'drums_bass', t: tr('Bat. + bajo', 'Drums + bass'), no: capasOn ? !it.capas.bateria.on && !it.capas.bajo.on && tr('Activa la capa Batería o Bajo.', 'Enable the Drums or Bass layer.') : it.source !== 'inst' && tr('Elige sonido «Completo» arriba para notar la diferencia.', 'Pick "Full" sound above to hear a difference.') },
                    { v: 'filtro', t: tr('Con filtro', 'Filtered'), no: fi.filtro.on && tr('Ya tienes el efecto «Filtro que se abre».', '"Opening filter" FX is already on.') }
                  ]}
                  onChange={(v) => cambiar((x) => void (x.intro.progresiva = { on: true, primera: v }))}
                />
              </Fila>
            )}
            <Fila etiqueta={tr('Duración', 'Length')} ayuda={tr('En compases (4 tiempos cada uno).', 'In 4-beat bars.')}>
              <Segmentado valor={it.bars} opciones={[4, 8, 12, 16].map((n) => ({ v: n, t: String(n) }))} onChange={(v) => cambiar((x) => void (x.intro.bars = v))} />
            </Fila>
            <Fila apilada etiqueta={tr('Repetir en bucle', 'Loop bars')} ayuda={tr('Repite los primeros compases hasta llenar la intro.', 'Repeat the first N bars across the intro.')}>
              <Segmentado valor={it.loop_bars} opciones={[{ v: 0, t: tr('No', 'Off') }, { v: 1, t: '1' }, { v: 2, t: '2' }, { v: 4, t: '4' }]} onChange={(v) => cambiar((x) => void (x.intro.loop_bars = v))} />
            </Fila>
            <div className="mt-3 border-t border-line pt-3">
              <Fila etiqueta="Igualar volumen" ayuda="Sube o baja la intro hasta sonar como la canción.">
                <Interruptor etiqueta="Igualar volumen" valor={it.level_match} onChange={(v) => cambiar((x) => void (x.intro.level_match = v))} />
              </Fila>
              <Deslizador etiqueta="Volumen extra" valor={it.gain_db} min={-12} max={12} paso={0.5} formato={(v) => `${sgn(v)} dB`} onChange={(v) => cambiar((x) => void (x.intro.gain_db = v), 'g-intro')} ayuda="Doble clic para volver a 0." />
              <Deslizador etiqueta="Entrada suave" valor={it.fade_in_ms} min={0} max={2000} paso={50} formato={(v) => (v === 0 ? 'Sin fundido' : `${v} ms`)} onChange={(v) => cambiar((x) => void (x.intro.fade_in_ms = v), 'f-intro')} />
              <Fila etiqueta="Añadir compás si es corta" ayuda={info?.intro ? `Ahora hay ${info.intro.tiempos.toString().replace('.', ',')} tiempos de ritmo antes de la voz.` : undefined}>
                <Interruptor etiqueta="Añadir compás automáticamente" valor={it.auto_extra && !it.loop_bars} bloqueado={!!it.loop_bars && tr('Con «Repetir en bucle» la intro ya se rellena sola.', 'Looping already fills the intro.')} onChange={(v) => cambiar((x) => void (x.intro.auto_extra = v))} />
              </Fila>
            </div>
            {/* ——— QUÉ SUENA EN LA INTRO (subsección) ——— */}
            <details className="mt-3 border-t border-line pt-3">
              <summary className="cursor-pointer text-[13px] font-medium text-soft hover:text-ink">Qué suena en la intro</summary>
              <p className="mb-3 mt-1 text-[12px] leading-snug text-faint">La IA elige el trozo de intro, pero puedes cambiar qué compases suenan o mezclar capas de distintas partes.</p>
              <div className="flex flex-wrap gap-2">
                <Btn tam="sm" icono="play" onClick={() => escuchar('introTodo')} titulo="Escucha la intro desde el principio">Escuchar la intro entera</Btn>
                <Btn tam="sm" variante={seleccionando === 'intro' ? 'primario' : 'suave'} onClick={() => setSeleccionando(seleccionando === 'intro' ? false : 'intro')} titulo="Arrastra sobre la canción de arriba para marcar el trozo">
                  {seleccionando === 'intro' ? 'Arrastra sobre la canción…' : 'Elegir con el ratón'}
                </Btn>
                {e.intro.fuente_s !== null && <Btn tam="sm" variante="fantasma" icono="repetir" onClick={() => elegirTrozo(null)}>Volver al de la IA</Btn>}
              </div>
              <Fila apilada etiqueta="Trozo que suena" ayuda={`Empieza en el compás ${barNumber(an, kFuente)}. Cuenta ${it.bars} compases.`}>
                <Ajuste pasos={[{ t: '−8', d: -8 }, { t: '−1', d: -1 }, { t: '+1', d: 1 }, { t: '+8', d: 8 }]} onPaso={(d) => elegirTrozo(barTime(an, kFuente + d))} />
              </Fila>
              {(an.melodias?.length ?? 0) > 0 && (
                <div className="mt-2">
                  <div className="mb-1 text-[12px] text-faint">Melodías que más se repiten en la canción</div>
                  <div className="flex flex-wrap gap-1.5">
                    {an.melodias!.map((m) => (
                      <Chip key={m.start_s} titulo={`Se repite ${m.repeticiones} veces`} activo={Math.abs(m.start_s - fuenteIntro) < 0.5} onClick={() => elegirTrozo(m.start_s)}>
                        {fmt(m.start_s)} · ×{m.repeticiones}
                      </Chip>
                    ))}
                  </div>
                </div>
              )}
              <div className="mt-4 border-t border-line pt-3">
                <div className="text-[13px] font-medium">Enlace con la canción</div>
                <p className="mb-2 text-[12px] leading-snug text-faint">Cómo pasa la intro a la canción. Si la melodía no encaja, haz que se desvanezca por debajo.</p>
                <Fila apilada etiqueta="Forma de unirse">
                  <Segmentado valor={it.enlace.tipo} opciones={[{ v: 'corte', t: 'Corte limpio', titulo: 'La intro acaba y entra la canción' }, { v: 'solapar', t: 'Se desvanece debajo', titulo: 'La melodía de la intro sigue sonando un poco bajo la canción', no: (fi.corte.on || fi.freno.on || fi.spinback?.on) && tr('Quita antes «Silencio antes de la voz», «Freno de vinilo» o «Spinback» en los efectos de entrada.', 'Remove "Silence before vocal", "Vinyl brake" or "Spinback" intro FX first.') }]} onChange={(v) => cambiar((x) => void (x.intro.enlace.tipo = v))} />
                </Fila>
                {it.enlace.tipo === 'solapar' && (
                  <Deslizador etiqueta="Tarda en desvanecerse" valor={it.enlace.ms} min={200} max={4000} paso={100} formato={(v) => `${(v / 1000).toFixed(1).replace('.', ',')} s`} onChange={(v) => cambiar((x) => void (x.intro.enlace.ms = v), 'enl1')} />
                )}
              </div>
              <div className="mt-4 border-t border-line pt-3">
                <Fila etiqueta="Mezclar por capas" ayuda="Elige la batería, el bajo, la melodía y hasta un trocito de voz de partes distintas.">
                  <Interruptor etiqueta="Mezclar por capas" valor={e.intro.capas.on} onChange={(v) => cambiar((x) => void (x.intro.capas.on = v))} />
                </Fila>
                {e.intro.capas.on && (
                  <div className="mt-1">
                    <CapaFila nombre="Batería" ayuda="El ritmo. Coge la de un estribillo para más energía." capa={e.intro.capas.bateria} ultima={capasActivas <= 1 && e.intro.capas.bateria.on} fuente={fuenteIntro} onChange={(f, c) => cambiar((x) => f(x.intro.capas.bateria), c)} />
                    <CapaFila nombre="Bajo" ayuda="Las notas graves." capa={e.intro.capas.bajo} ultima={capasActivas <= 1 && e.intro.capas.bajo.on} fuente={fuenteIntro} onChange={(f, c) => cambiar((x) => f(x.intro.capas.bajo), c)} />
                    <CapaFila nombre="Melodía" ayuda="Piano, sintes, guitarra… lo que se tararea." capa={e.intro.capas.melodia} ultima={capasActivas <= 1 && e.intro.capas.melodia.on} fuente={fuenteIntro} onChange={(f, c) => cambiar((x) => f(x.intro.capas.melodia), c)} />
                    <CapaFila nombre="Voz de adelanto" ayuda="Una frase cantada que adelanta el estribillo." capa={e.intro.capas.voz} ultima={capasActivas <= 1 && e.intro.capas.voz.on} fuente={fuenteIntro} onChange={(f, c) => cambiar((x) => f(x.intro.capas.voz), c)} />
                    {e.intro.capas.voz.on && (
                      <Fila etiqueta="Voz lejana" ayuda="Con reverb y sin agudos, como un recuerdo.">
                        <Interruptor etiqueta="Voz lejana" valor={e.intro.capas.voz.efecto} onChange={(v) => cambiar((x) => void (x.intro.capas.voz.efecto = v))} />
                      </Fila>
                    )}
                  </div>
                )}
              </div>
            </details>
          </>
        )}
        {!it.enabled && <p className="text-[12px] text-faint">Sin intro, el extended empieza donde retoma la canción.</p>}
      </Seccion>

      {/* ——— EFECTOS DE ENTRADA ——— */}
      <Seccion id="fx-entrada" tono="fx" titulo={tr('Efectos de entrada', 'Intro DJ FX')} descripcion={tr('Efectos de DJ para que la intro sea más épica. Elige un estilo y ajusta lo que quieras.', 'Club transitions & risers for the intro. Pick a preset or customize below.')} resumen={NOMBRES_PRESET_FX[e.fx.preset] ? tr(...NOMBRES_PRESET_FX[e.fx.preset]) : e.fx.preset} {...sec}>
        <div className="mb-3 flex flex-wrap gap-2">
          <Btn tam="sm" icono="play" onClick={() => escuchar('intro')} titulo="Escucha la entrada (I)">Escuchar la entrada</Btn>
          <Btn tam="sm" variante="fantasma" icono="repetir" onClick={() => restablecerSeccion('efectos')} titulo="Vuelve al estilo que propuso la IA">Restablecer</Btn>
        </div>
        {an.genero && (
          <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl bg-sunken/80 px-2.5 py-1.5 text-[12px]">
            <span className="min-w-0 truncate text-soft">
              {tr('Género IA:', 'AI genre:')}{' '}
              <strong className="font-medium text-ink">{idioma === 'en' ? an.genero.etiqueta_en : an.genero.etiqueta}</strong>
            </span>
            {fxPresets.auto && (
              <button
                type="button"
                onClick={() => cambiar((x) => void (x.fx = clonarFx(fxPresets.auto)))}
                className="no-drag shrink-0 rounded-md bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent hover:brightness-110"
                title={tr('Aplica la cadena de efectos adaptada por la IA al género y energía de este tema', 'Apply AI FX chain tailored to this track genre & energy')}
              >
                ✦ {tr('Recomendado', 'Recommended')}
              </button>
            )}
          </div>
        )}
        <Fila apilada etiqueta={tr('Estilo', 'Style')} ayuda={tr('Un punto de partida; luego puedes tocar cada efecto.', 'Starting preset; tweak individual FX below.')}>
          <SelectorPresetFx
            fxPresets={fxPresets}
            activoFn={(k, pr) => (k === 'auto' ? JSON.stringify(e.fx) === JSON.stringify(pr) : e.fx.preset === k)}
            onElegir={(pr) => cambiar((x) => void (x.fx = clonarFx(pr)))}
          />
        </Fila>
        <div className="mt-2.5 border-t border-line pt-2.5">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-soft">{tr('Tus presets guardados', 'My saved presets')}</span>
            {!guardandoFx && (
              <button type="button" onClick={() => setGuardandoFx(true)} className="no-drag text-[12px] text-accent underline-offset-2 hover:underline">
                + {tr('Guardar actual', 'Save current')}
              </button>
            )}
          </div>
          {guardandoFx && (
            <div className="mb-2 flex gap-1.5">
              <input
                type="text"
                value={nombreFx}
                onChange={(ev) => setNombreFx(ev.target.value)}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter' && nombreFx.trim()) {
                    void guardarPresetFx(nombreFx)
                    setNombreFx('')
                    setGuardandoFx(false)
                  } else if (ev.key === 'Escape') setGuardandoFx(false)
                }}
                placeholder={tr('Ej. Mi intro Reggaetón', 'e.g. Club Tech House')}
                className="no-drag h-8 min-w-0 flex-1 rounded-lg bg-sunken px-2.5 text-[12px] outline-none focus:ring-2 focus:ring-accent"
              />
              <Btn tam="sm" variante="primario" disabled={!nombreFx.trim()} onClick={() => { void guardarPresetFx(nombreFx); setNombreFx(''); setGuardandoFx(false) }}>
                {tr('Guardar', 'Save')}
              </Btn>
              <Btn tam="sm" variante="fantasma" onClick={() => setGuardandoFx(false)}>{tr('Cancelar', 'Cancel')}</Btn>
            </div>
          )}
          {(ajustes?.presetsFx?.length ?? 0) > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {ajustes!.presetsFx!.map((pr) => (
                <span key={pr.id} className="inline-flex items-center rounded-lg bg-sunken text-[12px]">
                  <button
                    type="button"
                    onClick={() => cambiar((x) => { x.fx = clonarFx(pr.fx) })}
                    className="no-drag px-2.5 py-1 text-soft hover:text-ink"
                  >
                    ★ {pr.nombre}
                  </button>
                  <button
                    type="button"
                    aria-label={tr('Borrar preset', 'Delete preset')}
                    onClick={() => void borrarPresetFx(pr.id)}
                    className="no-drag pr-2 text-[11px] text-faint hover:text-danger"
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
          ) : (
            !guardandoFx && <p className="text-[11px] text-faint">{tr('Guarda tu combinación favorita para usarla en cualquier tema.', 'Save your favorite FX chain to reuse on any track.')}</p>
          )}
        </div>
        <div className="mt-3 text-[12px] font-semibold text-soft">Al entrar la canción</div>
        <ZonaFx efectos={conIntro([
          { clave: 'fx-filtro', bloqueo: bloqFiltroIntro, titulo: 'Filtro que se abre', ayuda: 'La intro suena apagada, sin agudos, y se va abriendo hasta que entra la canción.', on: e.fx.intro.filtro.on, onToggle: (v) => setFx((f) => void (f.intro.filtro.on = v)), controles: <><Fila etiqueta="Tipo"><Segmentado valor={e.fx.intro.filtro.tipo} opciones={[{ v: 'lp', t: 'Tapado→claro' }, { v: 'hp', t: 'Fino→lleno' }]} onChange={(v) => setFx((f) => void (f.intro.filtro.tipo = v))} /></Fila><Deslizador etiqueta="Tarda en abrirse" valor={e.fx.intro.filtro.compases} min={1} max={8} formato={(v) => `${v} compases`} onChange={(v) => setFx((f) => void (f.intro.filtro.compases = v), 'fx1')} /><Deslizador etiqueta="Empieza apagado en" valor={e.fx.intro.filtro.desde_hz} min={150} max={3000} paso={50} formato={(v) => `${v} Hz`} onChange={(v) => setFx((f) => void (f.intro.filtro.desde_hz = v), 'fx2')} /></> },
          { clave: 'fx-riser', titulo: 'Subida de ruido', ayuda: 'Un barrido de ruido que crece justo antes de que empiece la frase cantada.', on: e.fx.intro.riser.on, onToggle: (v) => setFx((f) => void (f.intro.riser.on = v)), controles: <><Deslizador etiqueta="Dura" valor={e.fx.intro.riser.compases} min={1} max={4} formato={(v) => `${v} compases`} onChange={(v) => setFx((f) => void (f.intro.riser.compases = v), 'fx3')} /><Deslizador etiqueta="Volumen" valor={e.fx.intro.riser.nivel_db} min={-24} max={-4} formato={(v) => `${v} dB`} onChange={(v) => setFx((f) => void (f.intro.riser.nivel_db = v), 'fx4')} /></> },
          { clave: 'fx-impacto', titulo: 'Golpe de entrada', ayuda: 'Un golpe grave con platillo justo cuando empieza la frase cantada.', on: e.fx.intro.impacto.on, onToggle: (v) => setFx((f) => void (f.intro.impacto.on = v)), controles: <Deslizador etiqueta="Volumen" valor={e.fx.intro.impacto.nivel_db} min={-24} max={-3} formato={(v) => `${v} dB`} onChange={(v) => setFx((f) => void (f.intro.impacto.nivel_db = v), 'fx5')} /> },
          { clave: 'fx-corte', bloqueo: finIntro('corte'), titulo: 'Silencio antes de la voz', ayuda: 'Un instante de silencio justo antes de entrar, para que el golpe pegue más.', on: e.fx.intro.corte.on, onToggle: (v) => setFx((f) => void (f.intro.corte.on = v)), controles: <Fila etiqueta="Dura"><Segmentado valor={e.fx.intro.corte.tiempos} opciones={[{ v: 1, t: '1 tiempo' }, { v: 2, t: '2 tiempos' }]} onChange={(v) => setFx((f) => void (f.intro.corte.tiempos = v))} /></Fila> },
          { clave: 'fx-redoble', titulo: 'Redoble de caja', ayuda: 'Una caja que va acelerando en el último compás de la intro.', on: e.fx.intro.redoble.on, onToggle: (v) => setFx((f) => void (f.intro.redoble.on = v)), controles: <><Fila etiqueta="Dura"><Segmentado valor={e.fx.intro.redoble.tiempos} opciones={[{ v: 2, t: '2' }, { v: 4, t: '4' }, { v: 8, t: '8 tiempos' }]} onChange={(v) => setFx((f) => void (f.intro.redoble.tiempos = v))} /></Fila><Deslizador etiqueta="Volumen" valor={e.fx.intro.redoble.nivel_db} min={-24} max={-3} formato={(v) => `${v} dB`} onChange={(v) => setFx((f) => void (f.intro.redoble.nivel_db = v), 'fx6')} /></> },
          { clave: 'fx-bateria', bloqueo: bloqBateriaIntro, titulo: 'Más batería en la intro', ayuda: 'Sube la batería de la intro para darle más energía.', on: e.fx.intro.bateria.on, onToggle: (v) => setFx((f) => void (f.intro.bateria.on = v)), controles: <Deslizador etiqueta="Cantidad" valor={e.fx.intro.bateria.nivel_db} min={-9} max={6} paso={0.5} formato={(v) => `${v > 0 ? '+' : ''}${v} dB`} onChange={(v) => setFx((f) => void (f.intro.bateria.nivel_db = v), 'fx7')} /> },
          { clave: 'fx-crescendo', titulo: 'Crescendo', ayuda: 'La intro va subiendo de volumen poco a poco hasta la entrada.', on: e.fx.intro.crescendo.on, onToggle: (v) => setFx((f) => void (f.intro.crescendo.on = v)), controles: <Deslizador etiqueta="Empieza en" valor={e.fx.intro.crescendo.desde_db} min={-30} max={-3} formato={(v) => `${v} dB`} onChange={(v) => setFx((f) => void (f.intro.crescendo.desde_db = v), 'fxc1')} /> },
          { clave: 'fx-bombo', titulo: 'Bombo extra', ayuda: 'Un bombo en cada tiempo para dar pegada, estilo club y reggaetón.', on: e.fx.intro.bombo.on, onToggle: (v) => setFx((f) => void (f.intro.bombo.on = v)), controles: <Deslizador etiqueta="Volumen" valor={e.fx.intro.bombo.nivel_db} min={-24} max={-3} formato={(v) => `${v} dB`} onChange={(v) => setFx((f) => void (f.intro.bombo.nivel_db = v), 'fxc2')} /> },
          { clave: 'fx-bombeo', titulo: 'Bombeo', ayuda: 'El sonido «respira»: baja con cada bombo y vuelve a subir (sidechain).', on: e.fx.intro.bombeo.on, onToggle: (v) => setFx((f) => void (f.intro.bombeo.on = v)), controles: <Deslizador etiqueta="Profundidad" valor={Math.round(e.fx.intro.bombeo.profundidad * 100)} min={10} max={90} formato={(v) => `${v} %`} onChange={(v) => setFx((f) => void (f.intro.bombeo.profundidad = v / 100), 'fxc3')} /> },
          { clave: 'fx-platillo', titulo: 'Platillo invertido', ayuda: 'Un platillo al revés que crece hasta el golpe de entrada.', on: e.fx.intro.platillo_inv.on, onToggle: (v) => setFx((f) => void (f.intro.platillo_inv.on = v)), controles: <><Fila etiqueta="Dura"><Segmentado valor={e.fx.intro.platillo_inv.tiempos} opciones={[{ v: 4, t: '4' }, { v: 8, t: '8' }, { v: 16, t: '16 tiempos' }]} onChange={(v) => setFx((f) => void (f.intro.platillo_inv.tiempos = v))} /></Fila><Deslizador etiqueta="Volumen" valor={e.fx.intro.platillo_inv.nivel_db} min={-24} max={-3} formato={(v) => `${v} dB`} onChange={(v) => setFx((f) => void (f.intro.platillo_inv.nivel_db = v), 'fxc4')} /></> },
          { clave: 'fx-voz-rev', titulo: tr('Voz invertida (aspiración)', 'Reverse vocal swell'), ayuda: tr('Toma la primera sílaba cantada, la invierte con reverb y te mete directo en el drop.', 'Reverses the first sung syllable with reverb straight into the drop.'), on: e.fx.intro.voz_reversa?.on ?? false, onToggle: (v) => setFx((f) => void ((f.intro.voz_reversa ??= { on: false, nivel_db: -6 }).on = v)), controles: <Deslizador etiqueta={tr('Volumen', 'Level')} valor={e.fx.intro.voz_reversa?.nivel_db ?? -6} min={-20} max={0} formato={(v) => `${v} dB`} onChange={(v) => setFx((f) => void ((f.intro.voz_reversa ??= { on: false, nivel_db: -6 }).nivel_db = v), 'fxvr')} /> },
          { clave: 'fx-sirena', titulo: 'Sirena que sube', ayuda: 'Un tono que sube y sube antes de entrar, como en los builds de club.', on: e.fx.intro.sirena.on, onToggle: (v) => setFx((f) => void (f.intro.sirena.on = v)), controles: <><Deslizador etiqueta="Dura" valor={e.fx.intro.sirena.compases} min={1} max={4} formato={(v) => `${v} compases`} onChange={(v) => setFx((f) => void (f.intro.sirena.compases = v), 'fxc5')} /><Deslizador etiqueta="Volumen" valor={e.fx.intro.sirena.nivel_db} min={-36} max={-8} formato={(v) => `${v} dB`} onChange={(v) => setFx((f) => void (f.intro.sirena.nivel_db = v), 'fxc6')} /></> },
          { clave: 'fx-tartamudeo', bloqueo: finIntro('tartamudeo'), titulo: 'Tartamudeo', ayuda: 'Un trocito se repite una y otra vez justo antes de entrar (beat repeat).', on: e.fx.intro.tartamudeo.on, onToggle: (v) => setFx((f) => void (f.intro.tartamudeo.on = v)), controles: <><Fila etiqueta="Dura"><Segmentado valor={e.fx.intro.tartamudeo.tiempos} opciones={[{ v: 1, t: '1 tiempo' }, { v: 2, t: '2' }, { v: 4, t: '4' }]} onChange={(v) => setFx((f) => void (f.intro.tartamudeo.tiempos = v))} /></Fila><Fila etiqueta="Trocito"><Segmentado valor={e.fx.intro.tartamudeo.division} opciones={[{ v: 0.5, t: '½' }, { v: 0.25, t: '¼' }, { v: 0.125, t: '⅛' }]} onChange={(v) => setFx((f) => void (f.intro.tartamudeo.division = v))} /></Fila></> },
          { clave: 'fx-freno', bloqueo: finIntro('freno'), titulo: 'Freno de vinilo', ayuda: 'La intro se frena y el tono cae justo antes de entrar.', on: e.fx.intro.freno.on, onToggle: (v) => setFx((f) => void (f.intro.freno.on = v)), controles: <Fila etiqueta="Dura"><Segmentado valor={e.fx.intro.freno.tiempos} opciones={[{ v: 1, t: '1 tiempo' }, { v: 2, t: '2' }, { v: 4, t: '4' }]} onChange={(v) => setFx((f) => void (f.intro.freno.tiempos = v))} /></Fila> },
          { clave: 'fx-spinback', bloqueo: finIntro('spinback'), titulo: tr('Spinback (retroceso DJ)', 'DJ spinback'), ayuda: tr('Rebobina rápido el plato justo antes de entrar la voz.', 'Fast turntable rewind right before the vocal drops.'), on: e.fx.intro.spinback?.on ?? false, onToggle: (v) => setFx((f) => void ((f.intro.spinback ??= { on: false, tiempos: 1 }).on = v)), controles: spinbackControles(e.fx.intro.spinback?.tiempos, (v) => setFx((f) => void ((f.intro.spinback ??= { on: false, tiempos: 1 }).tiempos = v))) },
          { clave: 'fx-downlifter', titulo: tr('Downlifter tras el golpe', 'Drop downlifter'), ayuda: tr('Caída aérea suave al entrar la canción que suaviza y da cola al drop.', 'Airy sweep fall on the drop that glues the transition.'), on: e.fx.intro.downlifter?.on ?? false, onToggle: (v) => setFx((f) => void ((f.intro.downlifter ??= { on: false, compases: 2, nivel_db: -12 }).on = v)), controles: downlifterControles(e.fx.intro.downlifter?.compases ?? 2, e.fx.intro.downlifter?.nivel_db ?? -12, (v) => setFx((f) => void ((f.intro.downlifter ??= { on: false, compases: 2, nivel_db: -12 }).compases = v), 'fxdl1'), (v) => setFx((f) => void ((f.intro.downlifter ??= { on: false, compases: 2, nivel_db: -12 }).nivel_db = v), 'fxdl2')) },
          { clave: 'fx-caida', titulo: 'Caída de graves', ayuda: 'Un sub grave largo que retumba justo después del golpe.', on: e.fx.intro.caida_graves.on, onToggle: (v) => setFx((f) => void (f.intro.caida_graves.on = v)), controles: <Deslizador etiqueta="Volumen" valor={e.fx.intro.caida_graves.nivel_db} min={-24} max={-3} formato={(v) => `${v} dB`} onChange={(v) => setFx((f) => void (f.intro.caida_graves.nivel_db = v), 'fxc7')} /> },
        ])} />
      </Seccion>

      {/* ——— ENTRADA DE LA CANCIÓN ——— */}
      <Seccion id="entrada" tono="cancion" titulo={tr('Entrada de la canción', 'Track drop point')} descripcion={tr('Dónde empieza a sonar la canción real después de la intro.', 'Where the full original track kicks in after the intro.')} resumen={fmt(e.song.start_s, true)} {...sec}>
        <Acciones onEscuchar={() => escuchar('intro')} onRestablecer={() => restablecerSeccion('voz')} />
        <div>
          <div className="text-[13px] font-medium" title={tr('También puedes arrastrar la línea «Entra la voz» en la pista de arriba.', 'You can also drag the vocal drop marker in the top track.')}>Dónde entra</div>
          <Ajuste
            pasos={[{ t: '−1 t', d: -T }, { t: '+1 t', d: T }]}
            onPaso={(d) => moverEntrada(e.song.start_s + d, 'voz')}
          />
          {cercanas.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[12px] text-faint">Entradas detectadas</span>
              {cercanas.map(([t]) => (
                <Chip key={t} activo={Math.abs(e.song.start_s - (t - 0.015)) < 0.02} onClick={() => moverEntrada(t - 0.015)}>
                  {fmt(t, true)}
                </Chip>
              ))}
            </div>
          )}
        </div>
      </Seccion>

      {/* ——— ACAPELA FINAL ——— */}
      <Seccion id="acapela" tono="acapela" titulo={tr('Acapela final', 'Final acapella')} descripcion={tr('El final de tu extended: solo la voz de un estribillo, sin instrumental. El bloque azul de la pista de arriba es el trozo que se usa.', 'Isolated chorus vocal ending for live mixing. The blue block above selects the bar range.')} resumen={ac.enabled ? `${ac.bars} ${tr('compases', 'bars')}` : tr('Apagada', 'Off')} {...sec} derecha={<Interruptor etiqueta={tr('Acapela final', 'Final acapella')} valor={ac.enabled} onChange={(v) => cambiar((x) => {
        x.acapela.enabled = v
        if (v && x.acapela.start_s === null) x.acapela.start_s = ab.sugerencia.acapela.start_s ?? an.alternativas.acapela[0]?.start_s ?? null
      })} />}>
        {ac.enabled && ac.start_s !== null ? (
          <>
            <Acciones onEscuchar={() => escuchar('acapela')} onRestablecer={() => restablecerSeccion('acapela')} />
            <Fila etiqueta="Hora exacta de inicio" ayuda="Escríbela o usa ↑ ↓ para afinar al milisegundo.">
              <CampoTiempo etiqueta="Hora exacta de la acapela" valor={ac.start_s} onChange={(t) => cambiar((x) => void (x.acapela.start_s = t), 'ac-t')} />
            </Fila>
            <Fila etiqueta="Empieza en el compás" ayuda={fmt(ac.start_s, true)}>
              <Ajuste pasos={[{ t: '−8', d: -8 }, { t: '−1', d: -1 }, { t: '+1', d: 1 }, { t: '+8', d: 8 }]} onPaso={(d) => cambiar((x) => void (x.acapela.start_s = barTime(an, barK(an, x.acapela.start_s ?? 0) + d)), 'ac-pos')} texto={String(barNumber(an, kAc))} />
            </Fila>
            {an.alternativas.acapela.length > 0 && (
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[12px] text-faint">Estribillos detectados</span>
                {[...an.alternativas.acapela].sort((a, b) => a.start_s - b.start_s).map((c) => (
                  <Chip key={c.start_s} titulo={`Se parece un ${Math.round(c.parecido * 100)} % a otro tramo`} activo={Math.abs(c.start_s - barTime(an, kAc)) < 1} onClick={() => cambiar((x) => void (x.acapela.start_s = barTime(an, barK(an, c.start_s))))}>
                    {fmt(c.start_s)}
                  </Chip>
                ))}
              </div>
            )}
            <Fila etiqueta="Duración" ayuda="En compases.">
              <Segmentado valor={ac.bars} opciones={[4, 8, 16, 32].map((n) => ({ v: n, t: String(n) }))} onChange={(v) => cambiar((x) => void (x.acapela.bars = v))} />
            </Fila>
            <Deslizador etiqueta="Volumen de la voz" valor={ac.gain_db} min={-12} max={12} paso={0.5} formato={(v) => `${sgn(v)} dB`} onChange={(v) => cambiar((x) => void (x.acapela.gain_db = v), 'g-ac')} />
            <Deslizador etiqueta="El instrumental se apaga en" valor={ac.inst_fade_ms} min={0} max={1000} paso={10} formato={(v) => (v === 0 ? 'Corte seco' : `${v} ms`)} onChange={(v) => cambiar((x) => void (x.acapela.inst_fade_ms = v), 'if-ac')} />
            <Deslizador etiqueta="Fundido final" valor={ac.tail_fade_ms} min={10} max={3000} paso={10} formato={(v) => `${v} ms`} onChange={(v) => cambiar((x) => void (x.acapela.tail_fade_ms = v), 'tf-ac')} />
          </>
        ) : (
          <>
            <p className="mb-2 text-[12px] text-faint">La canción suena hasta el final del archivo.</p>
{ou.enabled ? (
              <p className="text-[12px] text-faint">{tr('El final lo marca el outro instrumental (su propio fundido).', 'The instrumental outro sets the ending (with its own fade).')}</p>
            ) : (
              <Deslizador etiqueta="Fundido final" valor={e.end_fade_ms} min={0} max={6000} paso={100} formato={(v) => (v === 0 ? 'Sin fundido' : `${(v / 1000).toFixed(1).replace('.', ',')} s`)} onChange={(v) => cambiar((x) => void (x.end_fade_ms = v), 'ef')} />
            )}
          </>
        )}
      </Seccion>

      {/* ——— TRANSICIÓN A ACAPELA ——— */}
      {(
        <Seccion
          id="transicion"
          tono="fx"
          titulo={tr('Transición a acapela', 'Transition FX')}
          descripcion={tr('Efecto justo antes de entrar la acapela final.', 'FX leading into the final acapella drop.')}
          resumen={hayAcapela ? ([ft.filtro.on, ft.washout?.on, ft.riser.on, ft.platillo_inv.on, ft.voz_reversa?.on, ft.sirena.on, ft.redoble.on, ft.silencio.on, ft.freno.on, ft.spinback?.on, ft.tartamudeo.on, ft.eco.on, ft.impacto.on, ft.downlifter?.on, ft.caida_graves.on].filter(Boolean).length + tr(' activos', ' active')) : tr('Sin acapela', 'No acapella')}
          {...sec}
        >
          {!hayAcapela && (
            <p className="mb-2 rounded-lg bg-sunken px-2.5 py-1.5 text-[12px] leading-snug text-soft">
              {tr('Activa la «Acapela final» para usar esta transición.', 'Turn on "Final acapella" to use this transition.')}
            </p>
          )}
          {bloqueTransicion}
        </Seccion>
      )}

      {/* ——— EFECTOS DE SALIDA ——— */}
      <Seccion id="fx-salida" tono="fx" titulo={tr('Efectos de salida', 'Outro / Tail FX')} descripcion={tr('Para el final de tu extended. Necesitan la acapela final activada.', 'Effects on the ending acapella tail (require Final Acapella active).')} resumen={[e.fx.salida.eco.on, e.fx.salida.reverb.on, e.fx.salida.filtro.on, e.fx.salida.bateria.on, e.fx.salida.corte_ritmico.on, e.fx.salida.freno.on, e.fx.salida.spinback?.on, e.fx.salida.impacto_final.on].filter(Boolean).length + tr(' activos', ' active')} {...sec}>
        <div className="mb-2 flex gap-2">
          <Btn tam="sm" icono="play" onClick={() => escuchar('fin')} titulo="Escucha el final (F)">Escuchar el final</Btn>
        </div>
        {!hayAcapela && (
          <p className="mb-2 rounded-lg bg-sunken px-2.5 py-1.5 text-[12px] leading-snug text-soft">
            {tr('Activa la «Acapela final» para usar estos efectos: se aplican sobre ella.', 'Turn on the "Final acapella" to use these effects: they apply to it.')}
          </p>
        )}
        <ZonaFx efectos={[
          { clave: 'sa-eco', bloqueo: sinAcapela, titulo: 'Eco en la voz', ayuda: 'La última frase se repite y se va apagando como un eco.', on: e.fx.salida.eco.on, onToggle: (v) => setFx((f) => void (f.salida.eco.on = v)), controles: <><Fila etiqueta="Velocidad"><Segmentado valor={e.fx.salida.eco.division} opciones={[{ v: 0.5, t: 'Rápido' }, { v: 0.75, t: 'Medio' }, { v: 1, t: 'Lento' }]} onChange={(v) => setFx((f) => void (f.salida.eco.division = v))} /></Fila><Fila etiqueta="Estéreo ping-pong" ayuda="Alterna izquierda/derecha estilo mesa Pioneer."><Interruptor etiqueta="Estéreo ping-pong en eco final" valor={e.fx.salida.eco.ping_pong ?? true} onChange={(v) => setFx((f) => void (f.salida.eco.ping_pong = v))} /></Fila><Deslizador etiqueta="Volumen del eco" valor={e.fx.salida.eco.mezcla_db} min={-18} max={0} formato={(v) => `${v} dB`} onChange={(v) => setFx((f) => void (f.salida.eco.mezcla_db = v), 'fx8')} /></> },
          { clave: 'sa-reverb', bloqueo: sinAcapela, titulo: 'Reverb final', ayuda: 'La voz acaba en una cola de reverb que alarga el final.', on: e.fx.salida.reverb.on, onToggle: (v) => setFx((f) => void (f.salida.reverb.on = v)), controles: <><Deslizador etiqueta="Duración" valor={e.fx.salida.reverb.seg} min={1} max={6} paso={0.5} formato={(v) => `${String(v).replace('.', ',')} s`} onChange={(v) => setFx((f) => void (f.salida.reverb.seg = v), 'fx9')} /><Deslizador etiqueta="Cantidad" valor={Math.round(e.fx.salida.reverb.mezcla * 100)} min={5} max={70} formato={(v) => `${v} %`} onChange={(v) => setFx((f) => void (f.salida.reverb.mezcla = v / 100), 'fx10')} /></> },
          { clave: 'sa-filtro', bloqueo: sinAcapela, titulo: 'Filtro que se cierra', ayuda: 'El final se va apagando, perdiendo agudos.', on: e.fx.salida.filtro.on, onToggle: (v) => setFx((f) => void (f.salida.filtro.on = v)), controles: <><Deslizador etiqueta="Tarda en cerrarse" valor={e.fx.salida.filtro.compases} min={1} max={4} formato={(v) => `${v} compases`} onChange={(v) => setFx((f) => void (f.salida.filtro.compases = v), 'fx11')} /><Deslizador etiqueta="Acaba apagado en" valor={e.fx.salida.filtro.hasta_hz} min={150} max={3000} paso={50} formato={(v) => `${v} Hz`} onChange={(v) => setFx((f) => void (f.salida.filtro.hasta_hz = v), 'fx12')} /></> },
          { clave: 'sa-bateria', bloqueo: sinAcapela, titulo: 'Batería de fondo', ayuda: 'Mantiene la batería de la canción bajo la acapela para no perder energía.', on: e.fx.salida.bateria.on, onToggle: (v) => setFx((f) => void (f.salida.bateria.on = v)), controles: <Deslizador etiqueta="Volumen" valor={e.fx.salida.bateria.nivel_db} min={-24} max={0} formato={(v) => `${v} dB`} onChange={(v) => setFx((f) => void (f.salida.bateria.nivel_db = v), 'fx13')} /> },
          { clave: 'sa-corte-ritmico', bloqueo: finSalida('corte_ritmico'), titulo: 'Voz cortada al ritmo', ayuda: 'La voz se corta como una puerta rítmica en el último compás.', on: e.fx.salida.corte_ritmico.on, onToggle: (v) => setFx((f) => void (f.salida.corte_ritmico.on = v)), controles: <Fila etiqueta="Dura"><Segmentado valor={e.fx.salida.corte_ritmico.compases} opciones={[{ v: 1, t: '1' }, { v: 2, t: '2' }, { v: 4, t: '4 compases' }]} onChange={(v) => setFx((f) => void (f.salida.corte_ritmico.compases = v))} /></Fila> },
          { clave: 'sa-freno', bloqueo: finSalida('freno'), titulo: 'Freno de vinilo', ayuda: 'El final se frena y el tono cae, como parar un disco.', on: e.fx.salida.freno.on, onToggle: (v) => setFx((f) => void (f.salida.freno.on = v)), controles: <Fila etiqueta="Dura"><Segmentado valor={e.fx.salida.freno.tiempos} opciones={[{ v: 1, t: '1 tiempo' }, { v: 2, t: '2' }, { v: 4, t: '4' }]} onChange={(v) => setFx((f) => void (f.salida.freno.tiempos = v))} /></Fila> },
          { clave: 'sa-spinback', bloqueo: finSalida('spinback'), titulo: tr('Spinback final', 'Final spinback'), ayuda: tr('Rebobina la voz al final estilo plato DJ para cerrar en seco.', 'Quick turntable rewind to cut off the final vocal tail.'), on: e.fx.salida.spinback?.on ?? false, onToggle: (v) => setFx((f) => void ((f.salida.spinback ??= { on: false, tiempos: 1 }).on = v)), controles: spinbackControles(e.fx.salida.spinback?.tiempos, (v) => setFx((f) => void ((f.salida.spinback ??= { on: false, tiempos: 1 }).tiempos = v))) },
          { clave: 'sa-impacto', bloqueo: sinAcapela, titulo: 'Golpe final', ayuda: 'Un golpe grave con platillo cuando acaba la voz.', on: e.fx.salida.impacto_final.on, onToggle: (v) => setFx((f) => void (f.salida.impacto_final.on = v)), controles: <Deslizador etiqueta="Volumen" valor={e.fx.salida.impacto_final.nivel_db} min={-24} max={-3} formato={(v) => `${v} dB`} onChange={(v) => setFx((f) => void (f.salida.impacto_final.nivel_db = v), 'fxs1')} /> },
        ]} />
      </Seccion>

      {/* ——— OUTRO INSTRUMENTAL ——— */}
      <Seccion id="outro" tono="outro" titulo={tr('Outro instrumental', 'Instrumental outro')} descripcion={tr('Compases limpios de ritmo al final (solo o después de la acapela) para cuadrar la mezcla siguiente en directo.', 'Clean beat bars at the very end (standalone or after acapella) for smooth live mixing.')} resumen={ou.enabled ? `${ou.bars} ${tr('compases', 'bars')}` : tr('Apagado', 'Off')} {...sec} derecha={<Interruptor etiqueta={tr('Outro instrumental', 'Instrumental outro')} valor={ou.enabled} onChange={(v) => cambiar((x) => void (x.outro.enabled = v))} />}>
        {ou.enabled ? (
          <>
            <Acciones onEscuchar={() => escuchar('outro')} onRestablecer={() => restablecerSeccion('outro')} />
            <Fila apilada etiqueta="Sonido" ayuda="Base rítmica para mezclar cómodo.">
              <Segmentado<Fuente> valor={ou.source} opciones={[{ v: 'inst', t: 'Completo', titulo: 'Todo el instrumental' }, { v: 'drums', t: 'Batería' }, { v: 'drums_bass', t: 'Bat. + bajo' }]} onChange={(v) => cambiar((x) => void (x.outro.source = v))} />
            </Fila>
            <Fila etiqueta="Duración" ayuda="En compases.">
              <Segmentado valor={ou.bars} opciones={[4, 8, 12, 16].map((n) => ({ v: n, t: String(n) }))} onChange={(v) => cambiar((x) => void (x.outro.bars = v))} />
            </Fila>
            <Fila apilada etiqueta="Repetir en bucle" ayuda="Repite los primeros compases hasta llenar el outro.">
              <Segmentado valor={ou.loop_bars} opciones={[{ v: 0, t: 'No' }, { v: 1, t: '1' }, { v: 2, t: '2' }, { v: 4, t: '4' }]} onChange={(v) => cambiar((x) => void (x.outro.loop_bars = v))} />
            </Fila>
            <Fila etiqueta="Igualar volumen" ayuda="Ajusta el volumen del outro respecto a la canción.">
              <Interruptor etiqueta="Igualar volumen del outro" valor={ou.level_match} onChange={(v) => cambiar((x) => void (x.outro.level_match = v))} />
            </Fila>
            <Deslizador etiqueta="Volumen extra" valor={ou.gain_db} min={-12} max={12} paso={0.5} formato={(v) => `${sgn(v)} dB`} onChange={(v) => cambiar((x) => void (x.outro.gain_db = v), 'g-outro')} />
            <Deslizador etiqueta="Fundido final" valor={ou.fade_out_ms} min={0} max={4000} paso={100} formato={(v) => (v === 0 ? 'Corte seco' : `${v} ms`)} onChange={(v) => cambiar((x) => void (x.outro.fade_out_ms = v), 'f-outro')} />
            <div className="mt-3 border-t border-line pt-3">
              <div className="mb-2 flex flex-wrap gap-2">
                <Btn tam="sm" variante={seleccionando === 'outro' ? 'primario' : 'suave'} onClick={() => setSeleccionando(seleccionando === 'outro' ? false : 'outro')} titulo="Arrastra sobre la canción de arriba para elegir el tramo del outro">
                  {seleccionando === 'outro' ? 'Arrastra sobre la canción…' : 'Elegir con el ratón'}
                </Btn>
                {ou.fuente_s !== null && <Btn tam="sm" variante="fantasma" icono="repetir" onClick={() => elegirTrozoOutro(null)}>Igual que la intro</Btn>}
              </div>
              <Fila apilada etiqueta="Trozo que suena" ayuda={ou.fuente_s === null ? 'Usa el mismo bloque que la intro.' : `Empieza en el compás ${barNumber(an, kOutro)}. Cuenta ${ou.bars} compases.`}>
                <Ajuste pasos={[{ t: '−8', d: -8 }, { t: '−1', d: -1 }, { t: '+1', d: 1 }, { t: '+8', d: 8 }]} onPaso={(d) => elegirTrozoOutro(barTime(an, kOutro + d))} />
              </Fila>
              {(an.melodias?.length ?? 0) > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {an.melodias!.map((m) => (
                    <Chip key={m.start_s} titulo={`Melodía repetida ${m.repeticiones} veces`} activo={ou.fuente_s !== null && Math.abs(m.start_s - fuenteOutro) < 0.5} onClick={() => elegirTrozoOutro(m.start_s)}>
                      {fmt(m.start_s)} · ×{m.repeticiones}
                    </Chip>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <p className="text-[12px] text-faint">Actívalo si quieres cerrar el extended con base instrumental (ideal para mezclar en cabina).</p>
        )}
      </Seccion>

      {/* ——— CORTAR PARTES ——— */}
      <Seccion id="cortes" tono="corte" titulo={tr('Cortar partes', 'Quick Hitter & Cuts')} resumen={resumenCortes} descripcion={tr('Acorta el tema en un clic o quita trozos de tu extended ya montado.', '1-click Quick Hitter or remove unwanted sections on the final timeline.')} {...sec}>
        <div className="mb-3 rounded-2xl bg-sunken p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[13px] font-semibold">{tr('Versión corta (Quick Hitter)', 'Quick Hitter (Short Edit)')}</div>
              <p className="mt-0.5 text-[12px] leading-snug text-faint">
                {qhActivo
                  ? tr('Activa: deja solo la 1.ª vuelta + el 1.º estribillo y salta directo al final.', 'Active: keeps Verse 1 + Chorus 1 and jumps straight to the ending.')
                  : an.quick_hitter
                    ? tr(`Intro + 1.ª estrofa + 1.º estribillo y salta al final (ahorra ~${Math.round(an.quick_hitter.ahorro_s)} s).`, `Intro + Verse 1 + Chorus 1 straight to end (saves ~${Math.round(an.quick_hitter.ahorro_s)}s).`)
                    : tr('Deja la 1.ª vuelta de la canción y salta directo al final para sets rápidos.', 'Shorten to first verse/chorus + ending for tight club sets.')}
              </p>
            </div>
            {(qhRango || qhActivo) && (
              <Btn tam="sm" variante={qhActivo ? 'primario' : 'suave'} onClick={alternarQuickHitter}>
                {qhActivo ? tr('Quitar', 'Remove') : tr('Activar', 'Enable')}
              </Btn>
            )}
          </div>
        </div>
        <div className="mb-3 flex flex-wrap gap-2">
          <Btn tam="sm" variante={seleccionando === 'corte' ? 'primario' : 'suave'} onClick={() => setSeleccionando(seleccionando === 'corte' ? false : 'corte')} titulo="Arrastra sobre la pista «Tu extended» para marcar lo que quieres quitar">
            {seleccionando === 'corte' ? 'Arrastra sobre «Tu extended»…' : 'Cortar con el ratón'}
          </Btn>
          {(e.cortes_salida ?? []).length > 0 && <Btn tam="sm" variante="fantasma" onClick={() => cambiar((x) => void (x.cortes_salida = []))}>Quitar todos los cortes</Btn>}
        </div>
        {(e.cortes_salida ?? []).length === 0 ? (
          null
        ) : (
          <ul className="mb-3">
            {(e.cortes_salida ?? []).map((c, i) => (
              <li key={i} className="border-t border-line py-2 text-[13px] first:border-0">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-soft">Corte {i + 1} · <span className="num">{(c.fin_s - c.ini_s).toFixed(3).replace('.', ',')} s</span></span>
                  <span className="flex gap-1">
                    <Btn tam="sm" icono="play" titulo="Escuchar cómo queda el empalme" onClick={() => escucharCorte(i)}>Oír</Btn>
                    <Btn tam="sm" variante="fantasma" onClick={() => quitarCorte(i)}>Quitar corte</Btn>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <CampoTiempo etiqueta="Inicio del corte" valor={c.ini_s} onChange={(t) => cambiar((x) => void (x.cortes_salida[i].ini_s = t), 'corte-i' + i)} />
                  <span className="text-faint">→</span>
                  <CampoTiempo etiqueta="Fin del corte" valor={c.fin_s} onChange={(t) => cambiar((x) => void (x.cortes_salida[i].fin_s = t), 'corte-f' + i)} />
                </div>
              </li>
            ))}
          </ul>
        )}
        {(info?.silencios?.length ?? 0) > 0 && (
          <div className="border-t border-line pt-3">
            <div className="text-[13px] font-medium">Huecos sin sonido en tu extended</div>
            <p className="mb-2 text-[12px] leading-snug text-faint">Pausas de más de un cuarto de segundo. Pulsa una para quitarla.</p>
            <div className="flex flex-wrap gap-1.5">
              {info!.silencios!.map((h) => (
                <Chip key={h.ini_s} titulo="Quitar este hueco" onClick={() => anadirCorte(aBruto(h.ini_s, e.cortes_salida ?? []), aBruto(h.fin_s, e.cortes_salida ?? []))}>
                  {fmt(h.ini_s, true)} · {(h.fin_s - h.ini_s).toFixed(1).replace('.', ',')} s ✂
                </Chip>
              ))}
            </div>
          </div>
        )}
        {(e.cortes ?? []).length > (qhActivo ? 1 : 0) && (
          <div className="mt-3 border-t border-line pt-3 text-[12px] text-faint">
            Tienes {(e.cortes ?? []).length} corte(s) en la canción original.{' '}
            <button type="button" className="underline underline-offset-2" onClick={() => cambiar((x) => void (x.cortes = []))}>Quitarlos</button>
          </div>
        )}
      </Seccion>

      {/* ——— EXPORTACIÓN ——— */}
      <Seccion id="exportar" tono="exportar" titulo={tr('Exportación', 'Export')} descripcion={tr('Cómo se guarda el archivo final.', 'Output format, artwork & DJ pack export.')} resumen={`${(ajustes?.formato ?? 'mp3').toUpperCase()}`} {...sec}>
        <Fila etiqueta="Formato">
          <Segmentado valor={ajustes?.formato ?? 'mp3'} opciones={[{ v: 'mp3', t: 'MP3' }, { v: 'wav', t: 'WAV' }, { v: 'flac', t: 'FLAC' }]} onChange={(v) => void guardarAjustes({ formato: v })} />
        </Fila>
        <div className="mt-2 border-t border-line pt-3">
          <div className="text-[13px] font-medium">Portada</div>
          {ab.proyecto.portada ? (
            <div className="mt-2 flex items-start gap-3">
              <PortadaVista id={ab.id} marca={(ajustes?.portada ?? 'marca') === 'marca'} />
              <div className="min-w-0">
                <Segmentado valor={ajustes?.portada ?? 'marca'} opciones={[{ v: 'marca', t: 'Con marca' }, { v: 'igual', t: 'Igual' }, { v: 'ninguna', t: 'Sin portada' }]} onChange={(v) => void guardarAjustes({ portada: v })} />
                <p className="mt-2 text-[12px] leading-snug text-faint">
                  «Con marca» añade una franja con la palabra EXTENDED abajo para distinguirlo del original. «Igual» deja la portada tal cual. WAV no admite portada.
                </p>
              </div>
            </div>
          ) : (
            <p className="mt-1 text-[12px] leading-snug text-faint">Esta canción no tiene portada incrustada, así que el extended saldrá sin ella.</p>
          )}
        </div>
        <div className="mt-3 border-t border-line pt-3">
          <div className="text-[13px] font-medium">{tr('Paquete DJ (exportar por partes)', 'DJ Pool Pack (batch export)')}</div>
          <p className="mb-2 text-[12px] leading-snug text-faint">
            {tr('Genera de golpe cada versión en un archivo distinto con BPM, Key Camelot y portada.', 'Export multiple DJ versions at once with BPM, Camelot Key & artwork.')}
          </p>
          <div className="mb-2.5 grid grid-cols-2 gap-1.5 text-[12px]">
            {([
              ['extended', 'Extended'],
              ['quick_hitter', 'Quick Hitter'],
              ['instrumental', tr('Solo Instrumental', 'Instrumental')],
              ['acapela', tr('Solo Acapela', 'Acapella')]
            ] as const).map(([v, label]) => {
              const on = packVar.includes(v)
              return (
                <label key={v} className={`no-drag flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 transition-colors ${on ? 'border-accent bg-accent-soft text-ink' : 'border-line text-soft'}`}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => setPackVar((cur) => (cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]))}
                    className="accent-[var(--accent)]"
                  />
                  <span>{label}</span>
                </label>
              )
            })}
          </div>
          <Btn
            tam="sm"
            variante="suave"
            icono="bajar"
            disabled={exportando.activo || packVar.length === 0}
            onClick={() => void exportarPack(packVar)}
          >
            {exportando.activo ? tr('Exportando…', 'Exporting…') : tr(`Exportar selección (${packVar.length})`, `Export selected (${packVar.length})`)}
          </Btn>
        </div>
        {/* ——— AVANZADO (rejilla y sonido) ——— */}
        <details className="mt-3 border-t border-line pt-3">
          <summary className="cursor-pointer text-[13px] font-medium text-soft hover:text-ink">{tr('Avanzado (rejilla y sonido)', 'Advanced (beatgrid & audio)')}</summary>
          <div className="mt-3">
            <div className="text-[13px] font-medium">{tr('Rejilla', 'Beatgrid')}</div>
            <p className="mb-2 text-[12px] leading-snug text-faint">{tr('Las líneas verticales de la canción son los compases. Si no coinciden con los golpes, muévelas; las marcas se pegan a la nueva rejilla.', 'Vertical lines mark bars. Nudge them if beats drift; cues snap to the adjusted grid.')}</p>
            <Fila etiqueta="Tempo">
              <span className="num text-[15px] font-medium">{an.bpm.toString().replace('.', ',')} BPM</span>
            </Fila>
            <Fila etiqueta={tr('Estabilidad del ritmo', 'Beatgrid stability')}>
              <span className={`num text-[13px] font-medium ${(an.grid.fiables ?? 1) < 0.7 ? 'text-danger' : 'text-soft'}`}>
                {Math.round((an.grid.fiables ?? 1) * 100)} %
              </span>
            </Fila>
            <Fila etiqueta="Afinar la rejilla">
              <Ajuste pasos={[{ t: '−5 ms', d: -0.005 }, { t: '−1', d: -0.001 }, { t: '+1', d: 0.001 }, { t: '+5 ms', d: 0.005 }]} onPaso={(d) => moverRejilla(d)} />
            </Fila>
            <Fila etiqueta="Mover un tiempo">
              <Ajuste pasos={[{ t: '←', d: -T }, { t: '→', d: T }]} onPaso={(d) => moverRejilla(d)} />
            </Fila>
            <div className="flex items-center justify-between">
              <span className="num text-[12px] text-faint">Desplazamiento: {sgn((e.grid?.shift_s ?? 0) * 1000, 0)} ms</span>
              <Btn tam="sm" variante="fantasma" onClick={reiniciarRejilla} disabled={!e.grid?.shift_s}>Restablecer</Btn>
            </div>
          </div>
          <div className="mt-3 border-t border-line pt-3">
            <div className="text-[13px] font-medium">Sonido</div>
            <Acciones onRestablecer={() => restablecerSeccion('sonido')} />
            <Deslizador etiqueta="Fundido en las uniones" valor={e.crossfade_ms} min={0} max={100} paso={1} formato={(v) => `${v} ms`} onChange={(v) => cambiar((x) => void (x.crossfade_ms = v), 'xf')} ayuda="Más fundido suaviza el empalme; menos lo deja más seco." />
            <Fila etiqueta="Limitador suave" ayuda="Evita que la intro o la acapela saturen al exportar.">
              <Interruptor etiqueta="Limitador suave" valor={e.master.limiter} onChange={(v) => cambiar((x) => void (x.master.limiter = v))} />
            </Fila>
          </div>
        </details>
      </Seccion>
    </div>
  )
}