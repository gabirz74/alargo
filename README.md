# Alargo

Crea versiones **extended** de tus canciones para mezclar: una intro instrumental con ritmo (o progresiva en 2 mitades), la canción entera (o versión corta *Quick Hitter*) y un final con **acapela** del último estribillo y/o **outro instrumental con ritmo**. Todo se hace en tu ordenador, con modelos de IA de código abierto, sin cuentas, sin límites y sin pagar nada.

Funciona en **macOS** (Apple Silicon e Intel) y **Windows 10/11**.

## Cómo funciona

1. **Suelta una canción** (MP3, WAV, FLAC, M4A, OGG…) o **pega el enlace de una canción de Spotify**: la descarga de forma temporal con su portada, la analiza automáticamente y elimina el audio temporal al terminar. Puedes analizar archivos locales en cola.
2. Alargo la **analiza**:
   - separa la voz, la batería, el bajo y el resto con modelos locales (BS-Roformer y Demucs);
   - detecta el tempo y coloca una rejilla de compases con precisión de milisegundos;
   - encuentra dónde entra cada frase cantada y qué estribillo se repite (el último será la acapela).
3. Te propone un extended (la **sugerencia IA**, sin efectos aplicados por defecto) y lo **escuchas al momento**.
4. Lo ajustas todo a tu gusto: arrastra marcadores en la línea de tiempo o usa los controles. Escucha cada empalme por separado.
5. **Exportas** a MP3, WAV o FLAC (o un **Paquete DJ** de golpe: *Extended + Quick Hitter + Instrumental + Acapela*), recordando tu carpeta, con etiquetas (título, artista, BPM, **Key Camelot**, álbum, género) y la **portada** de la canción original (igual, con una franja «EXTENDED» o sin ella).

¿Solo quieres una parte? Pulsa **Pistas** en la canción: escucha y descarga la voz, la instrumental, la batería, el bajo o la mezcla que elijas, sin montar ningún extended.

## Qué puedes personalizar

| Zona | Controles |
| --- | --- |
| Intro | activar/desactivar · sonido (instrumental completo, solo batería, batería y bajo) · **intro progresiva en 2 mitades** · duración (4–16 compases) · bucle de 1/2/4 compases · trozo que suena (arrastrable, elegido con el ratón o entre las melodías que más se repiten) · enlace corte o desvanecimiento · mezcla por capas (batería, bajo, melodía y voz de adelanto de partes distintas) · volumen automático o manual · entrada suave · compás extra automático |
| Entrada de la canción | dónde retoma la canción (arrastrable) · ajuste fino de ±1 tiempo · entradas de voz detectadas · aviso automático de tempo variable |
| Quick Hitter y cortar partes | **Versión corta (Quick Hitter)** en 1 clic (1.ª estrofa + 1.º estribillo directo al final) · quita cualquier trozo de tu extended marcándolo con el ratón o los huecos sin sonido con un clic; horas exactas editables |
| Acapela final y transición | activar/desactivar · posición (arrastrable, de compás en compás) · estribillos detectados · duración (4/8/16/32 compases) · volumen · apagado del instrumental · fundido final · efectos de transición antes de la acapela |
| Outro instrumental | compases limpios de ritmo al final (solo o tras la acapela) para cuadrar la mezcla siguiente · elección de pistas, bucle, trozo con el ratón y fundido |
| Efectos de DJ | samples WAV reales (CC0) en impacto, redoble, platillo invertido, riser y bombo · eco estéreo **ping-pong** estilo Pioneer DJM · estilos Sin efecto / Suave / Intenso / Épico y **presets propios guardados** |
| Línea de tiempo y niveles | rejilla de tiempos estilo DJ (primer tiempo en rojo) · onda por voz o por frecuencias · minimapa · zoom hasta el milisegundo · imán configurable · **medidor L/R en tiempo real y balance LUFS Intro vs. Canción** |
| Biblioteca y Spotify | buscador por título, artista, BPM o Key Camelot · selector manual de versión YouTube en enlaces Spotify · **re-analizar en calidad Alta ↔ Rápida** sin borrar la canción |
| Exportación y avanzado | **Paquete DJ** (Extended + Quick Hitter + Solo Instrumental + Solo Acapela de golpe) · MP3/WAV/FLAC con **Key Camelot**, BPM y portada · afinado de rejilla y limitador suave |
| Pistas sueltas | encender o apagar voz, batería, bajo y melodía · volumen por pista · «Solo» · atajos Instrumental / Acapela / Batería / Bajo · escucha al instante · descarga en MP3, WAV o FLAC con etiquetas y portada |
| General | **Modo Rápido** (3 pasos) o **Estudio Pro** · multi-idioma **Español / English** · deshacer/rehacer · volver a sugerencia IA · aviso de nuevas versiones |

## Primer arranque y espacio en disco

La instalación de la app pesa unos 170 MB. Al abrirla por primera vez detecta tu equipo (Mac Apple Silicon, GPU NVIDIA CUDA o solo procesador) para recomendar la mejor calidad y descarga su motor de IA una sola vez:

| | Calidad alta | Rápida |
| --- | --- | --- |
| Python + librerías (CPU/Mac; +CUDA en NVIDIA) | ≈ 1,1–2,8 GB | ≈ 1,1–2,8 GB |
| Modelos | ≈ 0,8 GB | ≈ 0,2 GB |

Tiempos orientativos por canción (3–4 min): **~45–90 s** en Windows con GPU NVIDIA (CUDA), **~3–4 min** en Mac Apple Silicon (M1–M5) en calidad alta (**~30–60 s** en rápida), y **~3–8 min** en modo rápido en equipos solo CPU (AMD/Intel sin CUDA).

En Windows con NVIDIA se instala PyTorch con CUDA 12.6 y, si el driver es antiguo, se prueba automáticamente CUDA 11.8 antes de recurrir al procesador. Las gráficas AMD aún usan el procesador.

Cada canción analizada guarda sus pistas separadas (unos 80–150 MB) para poder editarla; se liberan al quitar la canción de la biblioteca. En *Ajustes → Espacio en disco* puedes ver cuánto ocupa todo y desinstalar el motor.

## Instalación

- **macOS**: abre el `.dmg` y arrastra Alargo a Aplicaciones. La app no está notarizada; la primera vez haz clic derecho → *Abrir*, o ejecuta `xattr -dr com.apple.quarantine /Applications/Alargo.app`.
- **Windows**: ejecuta `Alargo-Setup-x.y.z.exe`. SmartScreen puede avisar porque el instalador no está firmado: *Más información → Ejecutar de todas formas*.

## Para desarrolladores

```bash
npm install
npm run dev          # interfaz con recarga en caliente
npm run typecheck
npm run test:engine  # pruebas del motor (necesita las dependencias de engine/requirements.txt)
```

- `src/main`, `src/preload`, `src/renderer`: app de Electron + React + Tailwind.
- `engine/alargo_engine`: motor en Python (análisis, montaje, exportación). Habla con la app por JSON-lines (`python -m alargo_engine`).
- El motor se instala con [`uv`](https://github.com/astral-sh/uv) (empaquetado en la app) en la carpeta de datos de la aplicación.
- Variables útiles en desarrollo: `ALARGO_HOME` (carpeta de datos), `ALARGO_PYTHON` (usar un Python ya preparado), `ALARGO_MODELS`, `ALARGO_UV`.
- Los instaladores se construyen en GitHub Actions al crear una etiqueta `vX.Y.Z`.

## Licencias

El código de Alargo es MIT. Los modelos (BS-Roformer, Demucs, Beat This!) y sus librerías tienen sus propias licencias de código abierto y se descargan de sus fuentes oficiales.
