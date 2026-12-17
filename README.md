# Raw Mic Audio Enforcer

Extensión para navegadores basados en Chromium (Brave, Chrome, Edge, Vivaldi, Opera) diseñada para deshabilitar la cancelación de eco, supresión de ruido y control automático de ganancia impuestos por el navegador y las aplicaciones web, **enfocándose exclusivamente en tu micrófono sin interferir con el audio entrante**.

## Características (v2.8.0)
- **Bloqueo total de filtros nativos (W3C + Chromium):** Bloquea Eco, Ruido, Ganancia, `voiceIsolation`, `googDucking` y flags experimentales en `getUserMedia`, `getDisplayMedia`, `applyConstraints` (incluyendo bloques `advanced`, `mandatory` y `optional`), con **fallback automático ante `OverconstrainedError`** para no romper ningún sitio ni driver.
- **Selector de canales del micrófono (`Auto / Mono / Estéreo`):** Usa `{ ideal: N }` para respetar hardware mono sin errores; `Auto` deja los canales nativos.
- **SDP Munging seguro para Opus (64–320 kbps) y `setParameters`:** Preserva `a=fmtp`, nunca toca secciones `recvonly`/`inactive` ni inyecta `stereo=1` de recepción en `sendrecv` (evitando audio doble en Discord y bloqueos en Meet), desactiva `dtx` en `RTCRtpSender.setParameters` y `addTransceiver`.
- **Web Audio aislado al micrófono:** Neutraliza `DynamicsCompressor` solo en `AudioContext` conectados a tu micrófono local (incluso si se crearon antes de conectar el stream), sin tocar nunca audio entrante ni reproducción.
- **Perfiles por sitio:** Sobrescribí bitrate, canales y protocolos por dominio, con presets rápidos para **Google Meet** y **Discord**.
- **Telemetría en vivo + badge y tooltip en la barra:** El ícono muestra `MIC` (verde, mic puro activo), `WARN` (naranja, algún filtro detectado en `ON`), `PRO` (perfil), `ON`, `EX` u `OFF`, y al pasar el mouse muestra dispositivo, `kHz`, canales y estado de Eco/Ruido/AGC.
- **Respaldo y restauración:** Exportar/importar configuración completa en JSON y restaurar valores por defecto.

## Instalación

1. Descargá o cloná este repositorio.
2. Ingresá a `chrome://extensions`.
3. Activá el **Modo de desarrollador**.
4. Hacé clic en **Cargar descomprimida** (*Load unpacked*).
5. Seleccioná la carpeta `RawMicExtension`.

## Tests

```bash
node --test test.mjs
```

## Créditos
- **Dirección y Diseño:** Kevin O'Higgins
- **Desarrollo de Código:** Gemini
