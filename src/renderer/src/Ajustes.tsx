import { useEffect, useState } from 'react'
import { useTr } from './i18n'
import { useStore } from './store'
import { Barra, Btn, BtnIcono, Fila, Interruptor, Segmentado } from './ui'
import { fmtMB } from './util'

function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }): JSX.Element {
  return (
    <section className="mb-9">
      <h2 className="display mb-2 text-[18px] font-semibold">{titulo}</h2>
      <div className="rounded-2xl bg-surface px-5 py-2">{children}</div>
    </section>
  )
}

export function Ajustes(): JSX.Element {
  const { ajustes, guardarAjustes, irA, motor, instalacion, descargarModelos, info, avisar, actualizacion, actualizando, comprobarActualizacion, instalarActualizacion } = useStore()
  const tr = useTr()
  const [alm, setAlm] = useState<{ motor: number; modelos: number; proyectos: number; carpeta: string; n: number } | null>(null)
  const [confirmar, setConfirmar] = useState(false)
  const [patronLocal, setPatronLocal] = useState(ajustes?.patron ?? '')
  const mac = info?.plataforma === 'darwin'
  const cargar = (): void => void window.api.sistema.almacenamiento().then(setAlm)
  useEffect(cargar, [])
  useEffect(() => {
    if (ajustes?.patron !== undefined) setPatronLocal(ajustes.patron)
  }, [ajustes?.patron])
  useEffect(() => {
    if (!ajustes || patronLocal === ajustes.patron) return
    const t = window.setTimeout(() => void guardarAjustes({ patron: patronLocal }), 400)
    return () => window.clearTimeout(t)
  }, [patronLocal, ajustes?.patron])
  if (!ajustes) return <div />
  const faltaAlta = ajustes.calidad === 'alta' && motor?.modelos && !motor.modelos.roformer?.listo
  const esDescargaDirecta = Boolean(actualizacion?.url?.startsWith('https://github.com/gabirz74/alargo/releases/download/'))
  return (
    <div className="flex h-full flex-col">
      <header className={`drag flex h-14 shrink-0 items-center gap-2 pr-4 ${mac ? 'pl-24' : 'pl-4'}`}>
        <BtnIcono n="atras" titulo={tr('Volver', 'Back')} onClick={() => irA('biblioteca')} />
        <h1 className="display text-[20px] font-bold">{tr('Ajustes', 'Settings')}</h1>
      </header>
      <main className="flex-1 overflow-y-auto px-8 pb-12">
        <div className="mx-auto max-w-[680px] pt-3">
          {actualizacion?.hay && (
            <div className="mb-7 rounded-2xl bg-accent-soft px-5 py-3.5 text-[13px]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <b className="font-semibold text-accent">{tr(`Nueva versión ${actualizacion.nueva} disponible`, `New version ${actualizacion.nueva} available`)}</b>
                  <span className="ml-2 text-soft">{tr(`Tienes la ${actualizacion.actual}`, `Current: ${actualizacion.actual}`)}</span>
                </div>
                {(actualizacion.url || actualizacion.webUrl) && !actualizando?.activa && (
                  <div className="flex items-center gap-2">
                    {esDescargaDirecta && (
                      <Btn tam="sm" variante="primario" icono="bajar" onClick={() => void instalarActualizacion()}>
                        {tr('Actualizar e instalar', 'Update & install')}
                      </Btn>
                    )}
                    <Btn tam="sm" variante={esDescargaDirecta ? 'fantasma' : 'primario'} onClick={() => void window.api.sistema.abrirEnlace((actualizacion.webUrl ?? actualizacion.url)!)}>
                      {tr('Descargar manualmente', 'Download manually')}
                    </Btn>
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

          <Grupo titulo={tr('Calidad del análisis', 'Analysis quality')}>
            <Fila etiqueta={tr('Modelo de voz', 'Vocal separation model')} ayuda={tr('Alta usa BS-Roformer (la mejor separación). Rápida usa solo Demucs.', 'High uses BS-Roformer (best separation). Fast uses Demucs only.')}>
              <Segmentado valor={ajustes.calidad} opciones={[{ v: 'alta', t: tr('Alta', 'High') }, { v: 'rapida', t: tr('Rápida', 'Fast') }]} onChange={(v) => void guardarAjustes({ calidad: v })} />
            </Fila>
            {info?.hardware && (
              <Fila
                etiqueta={tr('Tu equipo y aceleración', 'Hardware & acceleration')}
                ayuda={`${info.hardware.gpu ?? info.hardware.cpu} · ${info.hardware.ramGb} GB RAM · ${tr('Alta', 'High')}: ${info.hardware.tiempoEstimadoAlta} · ${tr('Rápida', 'Fast')}: ${info.hardware.tiempoEstimadoRapida}`}
              >
                <span className="text-[13px] font-medium text-soft">
                  {motor?.aceleracionActual === 'cuda'
                    ? `GPU NVIDIA (CUDA)${motor.gpuNombre ? ` · ${motor.gpuNombre}` : ''}`
                    : motor?.aceleracionActual === 'mps'
                      ? 'Apple Silicon (MPS)'
                      : motor?.aceleracionActual === 'cpu'
                        ? tr('Solo procesador (CPU · sin CUDA activo)', 'CPU only (CUDA inactive)')
                        : info.hardware.aceleracion}
                </span>
              </Fila>
            )}
            {faltaAlta && (
              <div className="flex items-center justify-between gap-4 border-t border-line py-3">
                <span className="text-[13px] text-soft">{tr('El modelo de alta calidad no está descargado (610 MB).', 'High quality model not downloaded yet (610 MB).')}</span>
                {instalacion?.activa ? (
                  <div className="w-40"><Barra valor={instalacion.fraction} /></div>
                ) : (
                  <Btn variante="primario" tam="sm" icono="bajar" onClick={() => void descargarModelos()}>{tr('Descargar', 'Download')}</Btn>
                )}
              </div>
            )}
          </Grupo>

          <Grupo titulo={tr('Apariencia e idioma', 'Appearance & language')}>
            <Fila etiqueta={tr('Tema', 'Theme')}>
              <Segmentado valor={ajustes.tema} opciones={[{ v: 'sistema', t: tr('Sistema', 'System') }, { v: 'claro', t: tr('Claro', 'Light') }, { v: 'oscuro', t: tr('Oscuro', 'Dark') }]} onChange={(v) => void guardarAjustes({ tema: v })} />
            </Fila>
            <Fila etiqueta={tr('Idioma', 'Language')}>
              <Segmentado valor={ajustes.idioma ?? 'sistema'} opciones={[{ v: 'sistema', t: tr('Sistema', 'System') }, { v: 'es', t: 'Español' }, { v: 'en', t: 'English' }]} onChange={(v) => void guardarAjustes({ idioma: v })} />
            </Fila>
            <Fila etiqueta={tr('Vista por defecto del editor', 'Default editor view')} ayuda={tr('Puedes cambiar entre Modo Rápido y Estudio Pro en cualquier momento.', 'Switch anytime between Quick Mode and Studio Pro inside the editor.')}>
              <Segmentado valor={ajustes.vistaEditor ?? 'pro'} opciones={[{ v: 'rapido', t: tr('Rápido', 'Quick') }, { v: 'pro', t: tr('Estudio Pro', 'Studio Pro') }]} onChange={(v) => void guardarAjustes({ vistaEditor: v })} />
            </Fila>
          </Grupo>

          <Grupo titulo={tr('Exportación', 'Export')}>
            <Fila etiqueta={tr('Formato', 'Format')}>
              <Segmentado valor={ajustes.formato} opciones={[{ v: 'mp3', t: 'MP3' }, { v: 'wav', t: 'WAV' }, { v: 'flac', t: 'FLAC' }]} onChange={(v) => void guardarAjustes({ formato: v })} />
            </Fila>
            {ajustes.formato === 'mp3' && (
              <Fila etiqueta={tr('Calidad MP3', 'MP3 bitrate')}>
                <Segmentado valor={ajustes.kbps} opciones={[{ v: 192, t: '192' }, { v: 256, t: '256' }, { v: 320, t: '320 kbps' }]} onChange={(v) => void guardarAjustes({ kbps: v })} />
              </Fila>
            )}
            {ajustes.formato !== 'mp3' && (
              <Fila etiqueta={tr('Profundidad', 'Bit depth')}>
                <Segmentado valor={ajustes.bits} opciones={[{ v: 16, t: tr('16 bits', '16-bit') }, { v: 24, t: tr('24 bits', '24-bit') }]} onChange={(v) => void guardarAjustes({ bits: v })} />
              </Fila>
            )}
            <Fila etiqueta={tr('Portada', 'Artwork')} ayuda={tr('Se copia de la canción original. «Con marca» añade una franja con EXTENDED.', 'Copied from source track. "Badged" adds an EXTENDED banner.')}>
              <Segmentado valor={ajustes.portada} opciones={[{ v: 'marca', t: tr('Con marca', 'Badged') }, { v: 'igual', t: tr('Igual', 'Original') }, { v: 'ninguna', t: tr('Sin portada', 'None') }]} onChange={(v) => void guardarAjustes({ portada: v })} />
            </Fila>
            <Fila etiqueta={tr('Nombre del archivo', 'Filename pattern')} ayuda={tr('Puedes usar {titulo}, {artista} y {bpm}.', 'Available placeholders: {titulo}, {artista}, {bpm}.')}>
              <input value={patronLocal} onChange={(e) => setPatronLocal(e.target.value)} onBlur={() => { if (patronLocal !== ajustes.patron) void guardarAjustes({ patron: patronLocal }) }} className="no-drag h-9 w-56 rounded-xl bg-sunken px-3 text-[13px] outline-none focus:ring-2 focus:ring-accent" />
            </Fila>
            <Fila etiqueta={tr('Carpeta de salida', 'Output folder')} ayuda={ajustes.carpetaSalida}>
              <Btn tam="sm" onClick={() => void window.api.sistema.carpeta().then((c: string | null) => { if (c) void guardarAjustes({ carpetaSalida: c }) })}>{tr('Cambiar', 'Change')}</Btn>
            </Fila>
            <Fila etiqueta={tr('Preguntar dónde guardar', 'Ask where to save')} ayuda={tr('Si lo apagas, se guarda directamente en la carpeta de salida.', 'When off, exports directly to the output folder.')}>
              <Interruptor etiqueta={tr('Preguntar dónde guardar', 'Ask where to save')} valor={ajustes.preguntarDonde} onChange={(v) => void guardarAjustes({ preguntarDonde: v })} />
            </Fila>
          </Grupo>

          <Grupo titulo={tr('Espacio en disco', 'Storage')}>
            <Fila etiqueta={tr('Motor de IA y Python', 'AI Engine & Python')} ayuda={tr('Se instala una vez y se puede borrar cuando quieras.', 'Installed once and removable anytime.')}><span className="num text-soft">{alm ? fmtMB(alm.motor) : '…'}</span></Fila>
            <Fila etiqueta={tr('Modelos', 'Models')}><span className="num text-soft">{alm ? fmtMB(alm.modelos) : '…'}</span></Fila>
            <Fila etiqueta={tr('Canciones analizadas', 'Analyzed tracks')} ayuda={alm ? tr(`${alm.n} en la biblioteca. Quitar una canción libera su espacio.`, `${alm.n} in library. Removing a track frees disk space.`) : undefined}><span className="num text-soft">{alm ? fmtMB(alm.proyectos) : '…'}</span></Fila>
            <div className="flex flex-wrap gap-2 border-t border-line py-3">
              <Btn tam="sm" onClick={() => void window.api.sistema.abrirDatos()}>{tr('Abrir carpeta de datos', 'Open data folder')}</Btn>
              {confirmar ? (
                <Btn tam="sm" variante="peligro" disabled={Boolean(instalacion?.activa)} onClick={() => void window.api.motor.desinstalar().then(() => { setConfirmar(false); cargar(); void useStore.getState().refrescarMotor(); avisar(tr('Motor desinstalado. Podrás volver a instalarlo cuando quieras.', 'Engine removed. You can reinstall anytime.'), 'info') })}>{tr('Confirmar: borrar motor y modelos', 'Confirm: remove engine & models')}</Btn>
              ) : (
                <Btn tam="sm" variante="fantasma" disabled={Boolean(instalacion?.activa)} onClick={() => setConfirmar(true)}>{tr('Desinstalar motor y modelos', 'Uninstall engine & models')}</Btn>
              )}
            </div>
          </Grupo>

          <div className="flex flex-wrap items-center justify-between gap-3 text-[12px] text-faint">
            <span>Alargo {info?.version} · {tr('Licencia MIT · Los modelos tienen sus propias licencias de código abierto.', 'MIT License · AI models retain their own open-source licenses.')}</span>
            <Btn tam="sm" variante="fantasma" onClick={() => void comprobarActualizacion(true)}>
              {tr('Buscar actualizaciones', 'Check for updates')}
            </Btn>
          </div>
        </div>
      </main>
    </div>
  )
}
