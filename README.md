# Raw Mic Audio Enforcer

Extensión para navegadores basados en Chromium (Brave, Chrome, Edge, Vivaldi, Opera) diseñada para deshabilitar la cancelación de eco, supresión de ruido y control automático de ganancia impuestos por el navegador y las aplicaciones web, **enfocándose exclusivamente en tu micrófono sin interferir con el audio entrante**.

## Características (v2.7.1)
- **Filtros nativos independientes:** Bloqueo granular de Cancelación de Eco, Supresión de Ruido y Control Automático de Ganancia (`getUserMedia`, `getDisplayMedia` y `applyConstraints`) con actualización en tiempo real sin recargar la pestaña.
- **Selector de canales del micrófono (`Auto / Mono / Estéreo`):** `Auto` respeta tu hardware; `Mono` evita que micrófonos mono suenen solo por un canal; `Estéreo` fuerza 2 canales.
- **SDP Munging seguro para Opus (64–320 kbps):** Preserva parámetros existentes de `a=fmtp`, nunca toca secciones `recvonly`/`inactive` ni inyecta `stereo=1` de recepción en `sendrecv` (evitando audio doble o pérdida del canal central en Discord y bloqueos en Google Meet).
- **Web Audio aislado al micrófono:** Los compresores dinámicos y nodos experimentales solo se intervienen en `AudioContext` vinculados a tu micrófono local, sin afectar reproducción ni voces entrantes.
- **Perfiles por sitio:** Sobrescribí bitrate, canales y protocolos por dominio, con presets rápidos para **Google Meet** y **Discord**.
- **Indicador en vivo y badge de estado:** El popup muestra dispositivo, `kHz`, canales y estado real (`ON`/`OFF`) de Eco/Ruido/AGC vía `track.getSettings()`. El ícono indica `ON`, `PRO` (perfil activo), `EX` (excluido) u `OFF`.
- **Respaldo y restauración:** Exportar/importar configuración completa en JSON y botón de restaurar valores por defecto.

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
