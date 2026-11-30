// Valida URLs/URIs de Spotify (solo tracks), obtiene metadatos desde la página embed
// y elige la mejor coincidencia en YouTube. Sin credenciales de Spotify.

export type PistaSpotify = {
  id: string
  titulo: string
  artistas: string[]
  duracionMs: number
  portadaUrl?: string
}

/** Lanza si la entrada no es una URL/URI de Spotify de tipo track. Devuelve el ID. */
export function parsearEnlaceSpotify(entrada: string): string {
  const s = entrada.trim()

  // URI: spotify:track:xxx
  const uriM = s.match(/^spotify:(\w+):([A-Za-z0-9]+)(?:[?#].*)?$/)
  if (uriM) {
    if (uriM[1] !== 'track') {
      const etiqueta: Record<string, string> = {
        playlist: 'una lista de reproducción', album: 'un álbum',
        artist: 'un artista', show: 'un podcast', episode: 'un episodio'
      }
      throw new Error(`Este enlace es de ${etiqueta[uriM[1]] ?? 'un tipo no admitido'}. Pega el enlace de una canción individual.`)
    }
    return uriM[2]
  }

  // URL: https://open.spotify.com/[intl-xx/]{type}/{id}
  const urlM = s.match(/open\.spotify\.com\/(?:intl-[^/]+\/)?([^/?#]+)\/([A-Za-z0-9]+)/)
  if (urlM) {
    if (urlM[1] !== 'track') {
      const etiqueta: Record<string, string> = {
        playlist: 'una lista de reproducción', album: 'un álbum',
        artist: 'un artista', show: 'un podcast', episode: 'un episodio'
      }
      throw new Error(`Este enlace es de ${etiqueta[urlM[1]] ?? 'un tipo no admitido'}. Pega el enlace de una canción individual.`)
    }
    return urlM[2]
  }

  throw new Error('Enlace no reconocido. Pega una URL de Spotify (open.spotify.com/track/…) o una URI (spotify:track:…).')
}

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

/** Obtiene metadatos de un track desde la página embed de Spotify (sin credenciales). */
export async function metadatosSpotify(id: string, signal?: AbortSignal): Promise<PistaSpotify> {
  const url = `https://open.spotify.com/embed/track/${id}`
  const r = await fetch(url, {
    headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml' },
    signal: signal ?? AbortSignal.timeout(15000)
  })
  if (!r.ok) throw new Error(`No se pudo leer la información de la canción (Spotify ${r.status})`)
  const html = await r.text()

  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/)
  if (!m) throw new Error('No se encontraron metadatos en la página de Spotify. Puede que el enlace no sea válido.')

  let entity: Record<string, unknown>
  try {
    const datos = JSON.parse(m[1]) as Record<string, unknown>
    entity = (((datos as any)?.props?.pageProps?.state?.data?.entity) ?? {}) as Record<string, unknown>
  } catch {
    throw new Error('Error al leer los metadatos de Spotify')
  }

  if (!entity?.name) throw new Error('No se encontró el título de la canción en Spotify')

  const artistas: string[] = Array.isArray(entity.artists)
    ? (entity.artists as Array<{ name?: unknown }>).map((a) => String(a?.name ?? '')).filter(Boolean)
    : []
  const duracion = Number((entity.duration ?? entity.maxDuration ?? 0))

  // Portada: intentar coverArt.sources (array ordenado por tamaño) o visualIdentity.image
  let portadaUrl: string | undefined
  const sources = (entity as any)?.coverArt?.sources
  if (Array.isArray(sources) && sources.length > 0) {
    // coger la de mayor resolución (último elemento o el de mayor width)
    const mejor = sources.reduce((a: any, b: any) => ((b?.width ?? 0) >= (a?.width ?? 0) ? b : a))
    if (mejor?.url) portadaUrl = String(mejor.url)
  }
  if (!portadaUrl) {
    const img = (entity as any)?.visualIdentity?.image
    if (Array.isArray(img)) {
      // visualIdentity.image es un array de imágenes: cogemos la de mayor resolución
      const mejor = img.reduce((a: any, b: any) =>
        Number(b?.maxWidth ?? b?.width ?? 0) >= Number(a?.maxWidth ?? a?.width ?? 0) ? b : a
      )
      if (mejor?.url) portadaUrl = String(mejor.url)
    } else if (img?.url) {
      portadaUrl = String(img.url)
    }
  }

  return { id, titulo: String(entity.name), artistas, duracionMs: duracion, portadaUrl }
}

const PALABRAS_MALAS = ['live', 'cover', 'karaoke', 'remix', 'sped up', 'slowed', 'reverb', '8d audio', 'instrumental', 'nightcore', 'tutorial', 'reaction', ' mix']

function sinDiacriticos(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '')
}

function puntuarCandidato(c: Record<string, unknown>, pista: PistaSpotify): number {
  let pts = 0
  const titulo = sinDiacriticos(String(c.title ?? c.fulltitle ?? '').toLowerCase())
  const dur = Number(c.duration ?? 0)
  const durS = pista.duracionMs / 1000

  if (durS > 10) {
    const diff = Math.abs(dur - durS)
    if (diff < 8) pts += 40
    else if (diff < 25) pts += 20
    else if (diff < 60) pts += 5
    else pts -= 20
  }

  for (const mala of PALABRAS_MALAS) {
    if (titulo.includes(mala)) { pts -= 30; break }
  }

  const tituloLimpio = sinDiacriticos(pista.titulo.toLowerCase()).replace(/[^a-z0-9 ]/g, '').trim()
  if (tituloLimpio.length >= 4 && titulo.includes(tituloLimpio.slice(0, Math.min(tituloLimpio.length, 12)))) pts += 15
  for (const a of pista.artistas) {
    const aL = sinDiacriticos(a.toLowerCase()).replace(/[^a-z0-9 ]/g, '').trim()
    if (aL.length >= 2 && titulo.includes(aL)) { pts += 10; break }
  }

  return pts
}

/** Elige la mejor URL de YouTube entre los resultados de búsqueda. */
export function elegirMejorResultado(resultados: Record<string, unknown>[], pista: PistaSpotify): string | null {
  let mejorPts = -Infinity
  let mejorUrl: string | null = null

  for (const r of resultados) {
    const url = String(r.url ?? (r.id ? `https://www.youtube.com/watch?v=${String(r.id)}` : ''))
    if (!url.includes('youtube.com/watch')) continue
    const pts = puntuarCandidato(r, pista)
    if (pts > mejorPts) { mejorPts = pts; mejorUrl = url }
  }

  return mejorPts >= 10 ? mejorUrl : null
}

/** Genera consultas de búsqueda para YouTube a partir de metadatos de Spotify. */
export function consultas(pista: PistaSpotify): string[] {
  const artista = pista.artistas[0] ?? ''
  const titulo = pista.titulo
  if (!artista) return [titulo]
  return [`"${artista}" "${titulo}"`, `${artista} ${titulo}`]
}
