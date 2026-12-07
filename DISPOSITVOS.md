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
Los permisos **no** se solicitan al abrir la aplicación ni al montar `NewExpenseModal`. Se piden de forma *just-in-time* (**cuando la persona usuaria presiona "Fotografiar comprobante"**), explicando antes el motivo.

### Qué ve la persona usuaria
1. **Pre-Permission Dialog propio (modal en `NewExpenseModal`):** antes de invocar al sistema operativo, se muestra un diálogo claro indicando que se necesita usar la cámara para fotografiar tickets o facturas y adjuntarlos al gasto, con las opciones **Cancelar** y **Continuar**.
2. **Diálogo de permiso del sistema operativo:** si la persona usuaria toca **Continuar** y aún no otorgó el permiso, el SO presenta su diálogo nativo de permiso de cámara.
3. **Flujo de captura / vista previa:** si acepta, se abre la cámara y, al tomar la foto, la imagen pasa por la optimización local y se muestra en la vista previa con opciones para **Volver a tomar** o **Quitar foto**.

### Qué pasa si rechaza el permiso
Si la persona usuaria rechaza el permiso (o cancela el pre-permiso):
- La aplicación **no se bloquea ni falla**.
- Regresa a la pantalla del gasto sin mostrar mensajes extra y mantiene disponible la alternativa de **Elegir de la galería**, además de poder guardar el gasto sin comprobante.

### Capturas de pantalla
- **Aviso al solicitar permiso:** [Docs/aviso-permiso.jpeg](Docs/aviso-permiso.jpeg) — Se muestra al presionar "Fotografiar comprobante" en la pantalla de alta/edición del gasto.
- **Cámara abierta tras aceptar el permiso:** [Docs/camara-abierta.jpeg](Docs/camara-abierta.jpeg) — Al aceptar el permiso, se abre automáticamente la cámara para tomar la foto.
- **Rechazo de permiso y continuidad en el gasto:** [Docs/permiso-rechazado.jpeg](Docs/permiso-rechazado.jpeg) — Si se rechaza el permiso, vuelve a la pantalla del gasto sin mostrar alertas extra ni bloquear el flujo, permitiendo usar "Elegir de la galería" o guardar el gasto sin comprobante.

---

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