import { useStore } from './store'

export type Idioma = 'es' | 'en'

export function resolverIdioma(pref?: 'sistema' | 'es' | 'en', localeSistema?: string): Idioma {
  if (pref === 'es' || pref === 'en') return pref
  const loc = (localeSistema || (typeof navigator !== 'undefined' ? navigator.language : 'es')).toLowerCase()
  return loc.startsWith('en') ? 'en' : 'es'
}

export function tx(idioma: Idioma, es: string, en: string): string {
  return idioma === 'en' ? en : es
}

export function useIdioma(): Idioma {
  return useStore((s) => s.idioma)
}

export function useTr(): (es: string, en: string) => string {
  const idioma = useIdioma()
  return (es, en) => (idioma === 'en' ? en : es)
}

export const AVISOS_EN: Record<string, string> = {
  intro_corta: 'The intro has fewer than 28 rhythm beats before vocals enter.',
  fx_salida_sin_acapela: 'Outro FX require Final Acapella to be enabled.',
  trozo_se_sale: 'The chosen intro section extends past the end of the track: the tail will play silence.',
  acapela_recortada: 'The acapella is shorter than requested: reached end of song.'
}
