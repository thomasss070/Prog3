# DISPOSITIVOS.md — Captura, optimización y almacenamiento de comprobantes

Este documento registra las decisiones técnicas, el manejo de permisos y red, la optimización local de imágenes y la integración con Cloudinary y Firestore para adjuntar comprobantes a los gastos.

---

## 1. Librería o API utilizada para la cámara y selección de imágenes

Para capturar comprobantes se utiliza **`expo-image-picker`** (`launchCameraAsync` para cámara y `launchImageLibraryAsync` para galería), junto con **`expo-image-manipulator`** para la optimización previa a la subida.

### ¿Por qué `expo-image-picker` y no una vista de cámara personalizada (`expo-camera`)?
La decisión se responde directamente desde la necesidad funcional de la historia de usuario:

- **¿Necesito simplemente una foto o necesito controlar el proceso de captura?**  
  En este flujo necesitamos **simplemente obtener una fotografía de un ticket o factura** (o elegir una imagen existente de la galería) y luego procesarla antes de subirla; **no** necesitamos controlar cuadro a cuadro el visor, filtros en tiempo real, enfoque manual ni grabación continua desde una cámara embebida.
- `expo-image-picker` delega la captura en la interfaz nativa del sistema operativo, reduce el código de interfaz y mantenimiento, y se integra de forma directa con Expo Go sin armar una pantalla de cámara a medida.

---

## 2. Gestión de permisos (cuándo se piden, qué ve la persona usuaria y rechazo)

### Cuándo se piden
Los permisos **no** se solicitan al abrir la aplicación ni al montar `NewExpenseModal`. Se piden de forma *just-in-time* cuando la persona usuaria elige **Fotografiar comprobante** o **Elegir de la galería**.

### Qué ve la persona usuaria
1. **Pre-Permission Dialog propio (modal en `NewExpenseModal`):** antes de invocar al sistema operativo, se muestra un diálogo claro indicando que se necesita usar la cámara para fotografiar tickets o facturas y adjuntarlos al gasto, con las opciones **Cancelar** y **Continuar**.
2. **Diálogo de permiso del sistema operativo:** si la persona usuaria toca **Continuar** y aún no otorgó el permiso, el SO presenta su diálogo nativo de permiso de cámara.
3. **Flujo de captura / vista previa:** si acepta, se abre la cámara y, al tomar la foto, la imagen pasa por la optimización local y se muestra en la vista previa con opciones para **Volver a tomar** o **Quitar foto**.
4. **Selección desde la galería:** al tocar **Elegir de la galería**, se solicita el permiso de fotos antes de abrir el selector cuando la plataforma lo requiere. En Android 13 o posterior el selector del sistema permite elegir fotos sin conceder acceso general a la biblioteca, por lo que puede no aparecer un diálogo de permiso.

### Qué pasa si rechaza el permiso
Si la persona usuaria rechaza el permiso de cámara (o cancela el pre-permiso):
- La aplicación **no se bloquea ni falla**.
- Puede intentar elegir una imagen de la galería, que solicita su permiso por separado, o guardar el gasto sin comprobante.

Si también rechaza el permiso de fotos en una plataforma que lo requiere, puede continuar con el formulario y guardar el gasto sin comprobante.

### Capturas de pantalla
- **Aviso al solicitar permiso:** [Docs/aviso-permiso.jpeg](Docs/aviso-permiso.jpeg) — Se muestra al presionar "Fotografiar comprobante" en la pantalla de alta/edición del gasto.
- **Cámara abierta tras aceptar el permiso:** [Docs/camara-abierta.jpeg](Docs/camara-abierta.jpeg) — Al aceptar el permiso, se abre automáticamente la cámara para tomar la foto.
- **Rechazo del permiso de cámara y continuidad en el gasto:** [Docs/permiso-rechazado.jpeg](Docs/permiso-rechazado.jpeg) — Si se rechaza el permiso de cámara, la aplicación informa las alternativas disponibles; la galería solicita su propio permiso y el gasto puede guardarse sin comprobante.


## 3. Optimización local de la imagen antes de subirla

Antes de enviar cualquier imagen a la nube, `src/services/imageOptimizer.js` procesa el archivo en el dispositivo usando `expo-image-manipulator`:

- **Redimensionado:** ajusta el ancho máximo a **`1200 px`** (`resize: { width: MAX_WIDTH }`) manteniendo la proporción original.
- **Compresión:** exporta en formato **`SaveFormat.JPEG`** con compresión **`0.6`**.

La imagen resultante de esta optimización es la **única** que se utiliza para la subida a Cloudinary (`receiptLocalUri`).

### Peso antes y después de optimizar
- **Imagen original (cámara / galería):** 148 KB — 1179 × 2556 px
- **Imagen optimizada (`1200 px` ancho máx., JPEG `0.6`):** 118.64 KB — 1200 × 1600 px

---

## 4. Subida a Cloudinary y relación con el gasto en Firestore

### Responsabilidad por capas
- **Pantalla (`NewExpenseModal`):** obtiene/optimiza la imagen mediante `useReceiptPicker`, muestra la vista previa, indica el progreso (`Subiendo comprobante…`), deshabilita acciones para evitar envíos duplicados y maneja la interacción con el usuario.
- **Servicio (`src/services/cloudinary.js`):** realiza la subida de la imagen optimizada a Cloudinary (`uploadReceipt`) y construye las URLs con transformaciones (`getReceiptImageUrl`), como `w_200,q_auto` para miniaturas en el listado y `w_800,q_auto` para la vista de detalle.
- **Contexto (`ExpensesContext` / `ExpensesProvider`):** coordina la subida cuando corresponde y persiste el gasto en Firestore bajo `users/{uid}/expenses`.

### Modelo en Firestore
Los documentos en Firestore **no** almacenan imágenes ni cadenas base64. Solo guardan:
- `receiptUrl`: `string` con la `secure_url` devuelta por Cloudinary cuando hay comprobante, o `null` cuando no hay comprobante (o si fue quitado al editar).

Los gastos anteriores sin `receiptUrl` (por ejemplo, del Sprint 3) se muestran sin errores.

---

## 5. Diferencia con `addDoc()` y resolución al guardar con comprobante sin conexión

### Por qué ahora esperamos a Cloudinary antes de guardar
A diferencia de `addDoc()` de Firestore —que puede apoyarse en la persistencia/caché local del SDK y sincronizar cuando vuelve la red—, **la subida a Cloudinary requiere conexión a internet y no cuenta con una caché local automática que la resuelva por nosotros** en este flujo. Por eso, mientras en el Sprint 3 cerrábamos el formulario sin esperar a Firestore, en este Sprint sí esperamos (`await`) a `uploadReceipt()` antes de escribir el documento definitivo en Firestore.

### Qué pasa si se intenta guardar un gasto con comprobante sin conexión
1. Al presionar **Guardar Gasto** o **Actualizar** con un comprobante local adjunto, se activa el estado de envío (`isSubmitting`), se deshabilitan los botones para evitar envíos duplicados y se muestra el indicador **`Subiendo comprobante…`**.
2. Si la subida falla (por ejemplo, sin conexión), la aplicación **no queda colgada** ni guarda un comprobante inexistente.
3. Se muestra una alerta informando que no se pudo subir el comprobante y ofreciendo opciones claras a la persona usuaria:
   - **Reintentar:** vuelve a intentar subir el comprobante y guardar el gasto.
   - **Guardar sin comprobante:** omite la subida del comprobante en ese intento y guarda el gasto con `receiptUrl: null` (o sin el comprobante nuevo).
   - **Cancelar:** permanece en el formulario para que el usuario decida qué hacer.

---

## 6. Video corto o GIF del flujo completo

El flujo completo (**foto → gasto guardado → comprobante visible en el detalle**) se documenta en:

- **Archivo / enlace:** [Docs/FlujoComprobante.mp4](Docs/FlujoComprobante.mp4)

---

## 7. Sensor: Grabación de audio (Micrófono)

### Sensor elegido y uso en ExpenseTracker
Se eligió el **micrófono del dispositivo (grabación de audio)** para permitir grabar **notas de voz rápidas** asociadas a un gasto (por ejemplo, aclarar el motivo de un consumo, recordar cuotas o dejar contexto de un ticket cuando se carga un gasto de forma rápida).

### Librería o API utilizada y por qué
En React Native con Expo se utiliza **`expo-audio`** (`useAudioRecorder`, `useAudioRecorderState`, `RecordingPresets`, `setAudioModeAsync` y `AudioModule`).
- Se eligió `expo-audio` porque es la API oficial y vigente del ecosistema Expo para grabación y reproducción de audio mediante hooks con gestión de ciclo de vida, en reemplazo de `expo-av`.
- El acceso está encapsulado en el custom hook `src/hooks/useVoiceNoteRecorder.js`, evitando que las pantallas invoquen directamente las APIs de audio.

### Permisos requeridos y cómo se solicitan
- **Permiso requerido:** acceso al micrófono (`RECORD_AUDIO` en Android y descripción de uso `NSMicrophoneUsageDescription` en iOS).
- **Solicitud just-in-time:** no se solicita al abrir la app ni al entrar al formulario; se pide únicamente cuando la persona usuaria presiona **Grabar nota de voz**.
- **Explicación previa:** primero se muestra un modal propio explicando para qué se usa el micrófono (**Cancelar** / **Continuar**) y recién al confirmar se consulta/solicita el permiso al sistema operativo.

### Compatibilidad en dispositivos y navegadores probados
| Entorno / Dispositivo / Navegador | Estado | Observaciones |
|---|---|---|
| Dispositivo físico Android (Expo Go) | Funciona | Solicita permiso de micrófono y graba audio correctamente. |
| Emulador / Simulador sin micrófono o sin audio host | No funciona / Parcial | Si el host no expone micrófono, se degrada mostrando mensaje de no disponible sin romper la app. |
| iOS / Web (PWA) | `[COMPLETAR: Funciona / No funciona / Parcial]` | Registrar resultado según prueba real en el equipo. |

### Qué pasa cuando el sensor no está disponible o se rechaza el permiso
- **Sin disponibilidad:** se detecta al inicializar el hook, se deshabilita o avisa de forma clara que el micrófono no está disponible y la persona usuaria puede seguir cargando y guardando gastos sin inconvenientes.
- **Permiso rechazado o pre-permiso cancelado:** la app no se bloquea ni lanza errores no controlados; muestra un mensaje informativo y permite continuar registrando el gasto por texto o comprobante.

### Posibilidad en la otra plataforma (Web / PWA) y diferencias
Sí podría implementarse en una **PWA / Web** utilizando las APIs estándar del navegador: `navigator.mediaDevices.getUserMedia({ audio: true })` para pedir acceso al micrófono y `MediaRecorder` para capturar el flujo de audio.
- **Diferencias principales frente a `expo-audio`:**
  - En Web se requieren contextos seguros (`HTTPS` o `localhost`) y los formatos/codecs soportados varían entre navegadores (por ejemplo, `audio/webm` u `audio/mp4` en Safari/iOS).
  - En React Native (`expo-audio`) se trabaja con URIs de archivos locales del sistema y `setAudioModeAsync` para el modo de audio del dispositivo (como reproducción en modo silencioso o habilitación de grabación).

### Capturas o video en dispositivo real
- **Evidencia (capturas o video corto):** `[COMPLETAR: ej. Docs/grabacion-audio.mp4 o Docs/sensor-audio-permiso.jpeg]`


## Bonus 4 — Recordatorios diarios y limitaciones de plataforma

- **React Native (`expo-notifications`):** se programan recordatorios diarios locales (`SchedulableTriggerInputTypes.DAILY`) solicitando permisos en tiempo de ejecución y creando el canal `daily-expenses` en Android.
- **Limitaciones de plataforma:**
  - En **Expo Go**, las notificaciones push remotas vía servicio de Expo tienen restricciones según versión de SDK, mientras que las notificaciones locales programadas permiten probar el flujo de recordatorio en la app.
  - En **Android 12+**, la entrega exacta en horario puede verse afectada por optimización de batería o permisos de alarmas exactas si no se configura un build nativo.
  - En **PWA (iOS / iPhone)**, la especificación de notificaciones web requiere que la PWA esté instalada en la pantalla de inicio (*Agregar a inicio*) y en una versión compatible de iOS/iPadOS.

  ## Bonus 4 — Captura personalizada con recuadro guía vs. captura del sistema

- **Captura personalizada (`expo-camera` + recuadro guía):**
  - **Ventajas:** permite mostrar un recuadro guía en pantalla para encuadrar tickets/facturas, controlar el flash desde la interfaz y mantener el flujo dentro de la app.
  - **Desventajas:** exige manejar estados de cámara (`onCameraReady`, `takePictureAsync`, bloqueo por doble toque), permisos y casos sin hardware de cámara (por ejemplo, simuladores o ciertos dispositivos).
- **Captura delegada al sistema (`expo-image-picker`):**
  - **Ventajas:** reutiliza la interfaz nativa de cámara del sistema operativo con menos código propio y una experiencia familiar para el usuario.
  - **Desventajas:** no permite superponer un recuadro guía personalizado ni controlar elementos propios de la interfaz de captura antes del disparo.

 ### Captura personalizada con recuadro guía (`expo-camera`)

- **Implementación:** se incorporó `ReceiptCameraModal` integrado en `NewExpenseModal` utilizando `CameraView` (`expo-camera`), con un recuadro guía superpuesto para encuadrar tickets o facturas y captura mediante `takePictureAsync()`.
- **Comportamiento y limitación observada en Expo Go:** en el dispositivo/entorno probado con Expo Go, la superposición del recuadro guía, los controles de interfaz y la captura fotográfica con `takePictureAsync()` funcionan, pero la vista previa de video en vivo (`CameraView`) presenta limitaciones de renderizado dentro del entorno/contenedor modal, mostrándose en negro o recortada antes del disparo.
- **Comparación con la captura delegada al sistema (`expo-image-picker`):** el flujo delegado al sistema ofrece una vista previa nativa estable y conocida por el usuario con menor mantenimiento, mientras que la captura personalizada con `expo-camera` permite definir un recuadro guía propio y controlar la interfaz de captura desde la app, aunque exige mayor manejo de estados, permisos y compatibilidad según el entorno de ejecución.