# Firma de código y distribución pública (Windows y macOS)

Actualmente los instaladores (`Alargo-Setup-X.Y.Z.exe` y `Alargo-X.Y.Z-mac-*.dmg`) se compilan en GitHub Actions sin certificado comercial, por lo que Windows muestra SmartScreen y macOS avisa de desarrollador no verificado.

## Windows — SignPath.io (gratuito para proyectos Open Source)

1. Regístrate con tu cuenta de GitHub en <https://about.signpath.io/product/open-source> solicitando el programa **Open Source** para el repositorio `gabirz74/alargo` (licencia MIT, sin código propietario).
2. En **SignPath**, conecta tu organización/repositorio de GitHub y crea:
   - Un **Project** (`alargo`) vinculado a GitHub Actions como fuente de artefactos confiables.
   - Una **Signing Policy** de aprobación para tags `v*`.
3. Opciones en GitHub Actions ([.github/workflows/build.yml](file:///Users/gruiz/Downloads/extended/alargo/.github/workflows/build.yml)):
   - **Vía SignPath Action:** tras subir el artefacto sin firmar (`dist/*.exe`), añade un job con `signpath/github-action-submit-signing-request@v1` para obtener el `.exe` firmado antes de crear la release.
   - **Vía certificado propio (`CSC_LINK`):** el workflow ya pasa automáticamente `secrets.WIN_CSC_LINK` y `secrets.WIN_CSC_KEY_PASSWORD` a `electron-builder` si algún día los añades en **Settings → Secrets and variables → Actions** del repositorio.

## macOS — Apple Developer ID y Notarización (si crece el proyecto)

Requiere suscripción anual al Apple Developer Program (~99 $/año):
1. Exportar certificado *Developer ID Application* en `.p12` como secreto `MAC_CERTS` y clave en `MAC_CERTS_PASSWORD`.
2. Añadir `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` y `APPLE_TEAM_ID` en GitHub Secrets y activar `hardenedRuntime: true` en [electron-builder.yml](file:///Users/gruiz/Downloads/extended/alargo/electron-builder.yml).
