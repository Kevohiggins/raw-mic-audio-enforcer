# Raw Mic Audio Enforcer

Extensión Manifest V3 para navegadores basados en Chromium (Chrome, Brave, Edge, Vivaldi, Opera) diseñada para deshabilitar de forma irreversible los filtros de cancelación de eco, supresión de ruido, aislamiento de voz y control automático de ganancia (AGC) impuestos por el navegador y las páginas web, **protegiendo exclusivamente tu micrófono sin interferir con el audio entrante**.

## Características (v3.0.0)
- **Bloqueo endurecido e irreversible de filtros nativos (W3C + Chromium):** Intercepta `MediaDevices.prototype.getUserMedia`, `getDisplayMedia`, `Navigator.prototype.*GetUserMedia` y `MediaStreamTrack.prototype.applyConstraints` (incluyendo intentos de reset vacío `applyConstraints()`, `advanced`, `mandatory`, `optional` y `echoCancellationType`), con **fallback automático en 3 niveles ante `OverconstrainedError`/`TypeError`** y verificación post-adquisición vía `getSettings()`.
- **Anti-bypass y seguridad del canal interno:**
  - Métodos endurecidos en prototipos (`configurable: false`) que bloquean `delete navigator.mediaDevices.getUserMedia` manteniendo compatibilidad con librerías como `webrtc-adapter`.
  - Protección contra bypass por iframes dinámicos (`match_about_blank`, `match_origin_as_fallback` y parcheo síncrono en `HTMLIFrameElement.prototype.contentWindow`/`contentDocument`).
  - Canal `content.js` ↔ `inject.js` autenticado con **HMAC-SHA256 + secuencia anti-replay** (imposible de falsificar o desactivar desde scripts de la página) y sin propiedades visibles en `window` ni en `MediaStreamTrack`.
  - Herencia automática de lista negra y perfiles por sitio para iframes cross-origin embebidos.
- **Compresores Web Audio irreversibles y aislados al micrófono:** Cubre `createMediaStreamSource`, `createMediaStreamTrackSource`, `new MediaStreamAudioSourceNode`, `new MediaStreamTrackAudioSourceNode`, `BaseAudioContext.prototype.createDynamicsCompressor` y `new DynamicsCompressorNode`. Bloquea tanto `AudioParam.value` como los métodos de automatización (`setValueAtTime`, ramps, curvas) en `1:1` passthrough mientras está activo, y restaura los valores originales al desactivar.
- **SDP Munging seguro con rollback real (64–320 kbps):** Preserva parámetros `fmtp` y `minptime` existentes, nunca toca secciones `recvonly`/`inactive`, soporta múltiples payload types de Opus, clona `sendEncodings` congelados en `addTransceiver` y guarda el SDP original previo a `createOffer`/`createAnswer` para hacer **rollback automático real en `setLocalDescription`** si un sitio o SFU rechaza la modificación.
- **Separación estricta Micrófono vs. Compartir Pantalla:** Aplica bloqueo de filtros al audio compartido en `getDisplayMedia` sin forzar modo Mono sobre audio estéreo del sistema ni contaminar la telemetría del micrófono.
- **Telemetría en vivo persistente (MV3) + detección pasiva de DSP web:** El Service Worker persiste el estado en `chrome.storage.session` (resiste suspensiones de MV3), limpia inmediatamente al cortar llamadas (`track.stop()` y `ended`), muestra `MIC` / `WARN` / `PRO` / `ON` / `EX` / `OFF`, y avisa con la píldora `DSP web` si la página cargó un `AudioWorklet` propio.
- **100% local, privado y compatible con Chrome Web Store:** Sin código remoto, sin analíticas, sin peticiones externas, con localización automática en **Inglés y Español (`_locales`)** y controles accesibles por teclado/lector de pantalla.

## Instalación (desarrollo local)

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
