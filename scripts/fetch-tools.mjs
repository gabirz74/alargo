// Descarga yt-dlp para la plataforma de destino y lo deja en resources/bin/<plat-arch>/.
// Uso: node scripts/fetch-tools.mjs [darwin|win32] [arm64|x64]
import { chmodSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const plataforma = process.argv[2] ?? process.platform
const arch = process.argv[3] ?? process.arch

const OBJETIVOS = {
  'darwin-arm64': { archivo: 'yt-dlp_macos', exe: 'yt-dlp' },
  'darwin-x64':  { archivo: 'yt-dlp_macos', exe: 'yt-dlp' },
  'win32-x64':   { archivo: 'yt-dlp.exe',   exe: 'yt-dlp.exe' }
}

const clave = `${plataforma}-${arch}`
const objetivo = OBJETIVOS[clave]
if (!objetivo) throw new Error(`Plataforma no soportada: ${clave}`)

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const destino = join(raiz, 'resources', 'bin', clave)

async function bajar(url) {
  console.log(`  Descargando ${url}`)
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const r = await fetch(url, { redirect: 'follow' })
      if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`)
      return Buffer.from(await r.arrayBuffer())
    } catch (e) {
      if (intento === 3) throw e
      await new Promise((res) => setTimeout(res, intento * 1500))
    }
  }
}

// Obtener URL del último release
const metaUrl = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${objetivo.archivo}`
const datos = await bajar(metaUrl)

if (datos.length < 1_000_000) throw new Error(`Binario descargado sospechosamente pequeño (${datos.length} B)`)
rmSync(destino, { recursive: true, force: true })
mkdirSync(destino, { recursive: true })
const salida = join(destino, objetivo.exe)
const tmp = `${salida}.tmp`
writeFileSync(tmp, datos)
if (plataforma !== 'win32') chmodSync(tmp, 0o755)
renameSync(tmp, salida)

const kb = Math.round(datos.length / 1024)
console.log(`yt-dlp listo en resources/bin/${clave}/${objetivo.exe}  (${kb} KB)`)
