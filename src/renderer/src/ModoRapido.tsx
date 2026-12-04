import { useIdioma, useTr } from './i18n'
import { useStore } from './store'
import type { Fuente } from './types'
import { Ajuste, Btn, Interruptor, Segmentado, SelectorPresetFx } from './ui'
import { clonarFx, esQuickHitter, fmt, rangoQuickHitter } from './util'

export function ModoRapido(): JSX.Element | null {
  const { abierto, ajustes, fxPresets, cambiar, moverEntrada, escucharZona, alternarQuickHitter, exportar, exportando, guardarAjustes } = useStore()
  const previewInfo = useStore((s) => s.preview.info)
  const idioma = useIdioma()
  const tr = useTr()
  if (!abierto) return null

  const { edicion: e, analisis: an } = abierto
  const T = an.grid.T
  const it = e.intro
  const ac = e.acapela
  const ou = e.outro
  const qhActivo = esQuickHitter(e, an)
  const qhRango = rangoQuickHitter(e, an)
  const presupuestosUsuario = ajustes?.presetsFx ?? []

  return (
    <div className="grid gap-4">
      <div className="grid gap-4 lg:grid-cols-3">
        {/* 1. INTRO */}
        <section className="flex flex-col gap-3 rounded-3xl bg-surface p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="grid h-6 w-6 place-items-center rounded-full bg-accent text-[12px] font-bold text-accent-ink">1</span>
              <h2 className="display text-[16px] font-semibold">{tr('Intro con ritmo', 'Beat Intro')}</h2>
            </div>
            <Interruptor etiqueta={tr('Activar intro', 'Enable intro')} valor={it.enabled} onChange={(v) => cambiar((x) => void (x.intro.enabled = v))} />
          </div>
          {it.enabled ? (
            <>
              <div>
                <div className="mb-1 text-[12px] text-soft">{tr('Duración (compases)', 'Length (bars)')}</div>
                <Segmentado ancho valor={it.bars} opciones={[4, 8, 12, 16].map((n) => ({ v: n, t: String(n) }))} onChange={(v) => cambiar((x) => void (x.intro.bars = v))} />
              </div>
              <div>
                <div className="mb-1 text-[12px] text-soft">{tr('Sonido', 'Sound')}</div>
                <Segmentado<Fuente> ancho valor={it.source} opciones={[{ v: 'inst', t: tr('Completo', 'Full') }, { v: 'drums', t: tr('Batería', 'Drums') }, { v: 'drums_bass', t: tr('Bat.+bajo', 'Drums+bass') }]} onChange={(v) => cambiar((x) => void (x.intro.source = v))} />
              </div>
              <div className="flex items-center justify-between border-t border-line pt-2.5 text-[13px]">
                <span className="text-soft">{tr('En 2 mitades (progresiva)', 'Progressive 2-half build')}</span>
                <Interruptor
                  etiqueta={tr('Intro en 2 mitades', 'Progressive 2-half intro')}
                  valor={!!it.progresiva?.on}
                  onChange={(v) =>
                    cambiar((x) => {
                      x.intro.progresiva = { on: v, primera: x.intro.progresiva?.primera ?? 'drums' }
                      if (v && x.intro.source === 'drums') x.intro.source = 'inst'
                    })
                  }
                />
              </div>
              <div className="mt-auto flex flex-wrap gap-2 pt-1">
                <Btn tam="sm" icono="play" onClick={() => escucharZona('introTodo')}>{tr('Oír intro', 'Hear intro')}</Btn>
                <Btn tam="sm" variante="fantasma" icono="play" onClick={() => escucharZona('intro')}>{tr('Oír empalme', 'Hear drop')}</Btn>
              </div>
            </>
          ) : (
            <p className="text-[13px] text-faint">{tr('Intro desactivada: empieza directo en la canción.', 'Intro disabled: track starts directly.')}</p>
          )}
        </section>

        {/* 2. ENTRADA Y DURACIÓN */}
        <section className="flex flex-col gap-3 rounded-3xl bg-surface p-5">
          <div className="flex items-center gap-2">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-accent text-[12px] font-bold text-accent-ink">2</span>
            <h2 className="display text-[16px] font-semibold">{tr('Entrada y duración', 'Drop & Edit Length')}</h2>
          </div>
          <div className="rounded-2xl bg-sunken px-3.5 py-2.5">
            <div className="text-[12px] text-faint">{tr('La canción entra en', 'Vocals drop at')}</div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="num text-[15px] font-semibold">{fmt(e.song.start_s, true)}</span>
              <Ajuste pasos={[{ t: '−1 t', d: -T }, { t: '+1 t', d: T }]} onPaso={(d) => moverEntrada(e.song.start_s + d, 'voz')} />
            </div>
          </div>
          <div className="rounded-2xl bg-sunken p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[13px] font-semibold">{tr('Versión corta (Quick Hitter)', 'Quick Hitter (Short Edit)')}</div>
                <p className="mt-0.5 text-[12px] leading-snug text-faint">
                  {qhActivo
                    ? tr('Activa: 1.ª estrofa + 1.º estribillo y salto al final.', 'Active: Verse 1 + Chorus 1 straight to ending.')
                    : an.quick_hitter
                      ? tr(`Ahorra ~${Math.round(an.quick_hitter.ahorro_s)} s saltando la parte central.`, `Saves ~${Math.round(an.quick_hitter.ahorro_s)}s skipping middle verses.`)
                      : tr('Acorta la canción dejando solo la primera vuelta.', 'Shorten to first verse & chorus + ending.')}
                </p>
              </div>
              {(qhRango || qhActivo) && (
                <Btn tam="sm" variante={qhActivo ? 'primario' : 'suave'} onClick={alternarQuickHitter}>
                  {qhActivo ? tr('Quitar', 'Off') : tr('Activar', 'On')}
                </Btn>
              )}
            </div>
          </div>
          <div className="mt-auto flex flex-wrap gap-2 pt-1">
            <Btn tam="sm" icono="play" onClick={() => escucharZona('intro')}>{tr('Oír entrada (I)', 'Hear drop (I)')}</Btn>
          </div>
        </section>

        {/* 3. FINAL Y ESTILO DE EFECTOS */}
        <section className="flex flex-col gap-3 rounded-3xl bg-surface p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="grid h-6 w-6 place-items-center rounded-full bg-accent text-[12px] font-bold text-accent-ink">3</span>
              <h2 className="display text-[16px] font-semibold">{tr('Final y efectos DJ', 'Ending & DJ FX')}</h2>
            </div>
            {an.genero && (
              <span className="truncate rounded-lg bg-sunken px-2 py-0.5 text-[11px] font-medium text-soft">
                {idioma === 'en' ? an.genero.etiqueta_en : an.genero.etiqueta}
              </span>
            )}
          </div>
          <div>
            <div className="mb-1.5 text-[12px] text-soft">{tr('Estilo de efectos', 'FX preset')}</div>
            <SelectorPresetFx
              fxPresets={fxPresets}
              activoFn={(k, pr) => (k === 'auto' ? JSON.stringify(e.fx) === JSON.stringify(pr) : e.fx.preset === k)}
              onElegir={(pr) => cambiar((x) => void (x.fx = clonarFx(pr)))}
            />
            {presupuestosUsuario.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {presupuestosUsuario.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => cambiar((x) => void (x.fx = clonarFx(pr.fx)))}
                    className="no-drag rounded-lg bg-sunken px-2.5 py-1 text-[11px] font-medium text-soft hover:text-ink"
                  >
                    ★ {pr.nombre}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-center justify-between border-t border-line pt-2.5 text-[13px]">
            <span>{tr('Acapela final', 'Final acapella')}</span>
            <div className="flex items-center gap-2">
              {ac.enabled && ac.start_s !== null && (
                <button type="button" onClick={() => escucharZona('acapela')} className="no-drag text-[12px] text-accent underline-offset-2 hover:underline">
                  {tr('Oír', 'Hear')}
                </button>
              )}
              <Interruptor
                etiqueta={tr('Acapela final', 'Final acapella')}
                valor={ac.enabled}
                onChange={(v) =>
                  cambiar((x) => {
                    x.acapela.enabled = v
                    if (v && x.acapela.start_s === null) x.acapela.start_s = abierto.sugerencia.acapela.start_s ?? an.alternativas.acapela[0]?.start_s ?? null
                  })
                }
              />
            </div>
          </div>
          <div className="flex items-center justify-between text-[13px]">
            <span>{tr('Outro instrumental', 'Instrumental outro')}</span>
            <div className="flex items-center gap-2">
              {ou.enabled && (
                <button type="button" onClick={() => escucharZona('outro')} className="no-drag text-[12px] text-ok underline-offset-2 hover:underline">
                  {tr('Oír', 'Hear')}
                </button>
              )}
              <Interruptor etiqueta={tr('Outro instrumental', 'Instrumental outro')} valor={ou.enabled} onChange={(v) => cambiar((x) => void (x.outro.enabled = v))} />
            </div>
          </div>
          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
            <Btn tam="sm" variante="fantasma" onClick={() => void guardarAjustes({ vistaEditor: 'pro' })}>
              {tr('Abrir Estudio Pro', 'Open Studio Pro')}
            </Btn>
            <Btn tam="sm" variante="primario" icono="bajar" disabled={exportando.activo || !previewInfo} onClick={() => void exportar()}>
              {exportando.activo ? '…' : tr('Exportar', 'Export')}
            </Btn>
          </div>
        </section>
      </div>
    </div>
  )
}
