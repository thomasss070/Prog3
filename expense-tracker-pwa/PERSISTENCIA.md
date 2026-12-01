# Persistencia y sincronización offline — ExpenseTracker

## 1. Modelo de persistencia

* **Cloud Firestore (`(default)`, colección `expenses`):** Fuente principal de datos compartida entre la PWA y la aplicación móvil en Expo Go. Los cambios se escuchan en tiempo real mediante `onSnapshot`, normalizando la fecha con `normalizeCreatedAt` (`serverTimestamps: 'estimate'`) y registrando el estado local de escritura con `document.metadata.hasPendingWrites`.
* **Almacenamiento local del dispositivo (`localStorage` / `AsyncStorage`):** Reservado para preferencias o configuración local de la interfaz, no para sostener de forma duradera los documentos de gastos pendientes de sincronizar.

## 2. Pruebas de comportamiento sin conexión (US #6)

| Prueba | Escenario | PWA (Web / DevTools Offline) | React Native (Expo Go / Modo avión) |
| :--- | :--- | :--- | :--- |
| **Prueba 1** | Crear un gasto sin conexión y observar la reacción inmediata. | El gasto se muestra localmente en la interfaz sin enviar aún a la nube; la sincronización efectiva con el servidor ocurre al recuperar internet. | El gasto aparece en la vista local sin red y queda pendiente de envío hasta que vuelve la conexión. |
| **Prueba 2** | Reconectar a internet y verificar la subida a Firestore y a la otra app. | Al restablecer la red, el gasto se sincroniza y se sube a Cloud Firestore, reflejándose también en Expo Go. | Al volver la conexión, se sincroniza con Cloud Firestore y pasa a verse en la PWA y en la base de datos. |
| **Prueba 3** | Crear un gasto sin conexión, cerrar la app por completo y volver a abrir con internet. | Al cerrar la aplicación y volver a iniciarla, el gasto creado sin conexión se borra / no se conserva. | Al cerrar la aplicación por completo y reabrirla, el gasto creado sin conexión se borra / no se conserva. |
| **Prueba 4** | Iniciar o recargar la app sin conexión desde el principio. | Al entrar sin conexión, la aplicación muestra un aviso/bloqueo por falta de internet y no carga los datos. | Al abrir sin conexión, la aplicación muestra un aviso/bloqueo por falta de internet y no permite continuar sin red. |

## 3. Análisis de resultados

* **Pruebas 1 y 2 (escritura local y sincronización al reconectar):** En ambas plataformas el alta offline queda en espera local y recién al reconectar a internet se completa la subida a Cloud Firestore y la sincronización entre clientes.
* **Prueba 3 (cierre completo de la app tras crear un gasto offline):** Tanto en la PWA como en Expo Go, cerrar la aplicación antes de que se complete la sincronización hace que el gasto creado sin conexión se pierda al volver a abrirla. Al no contar con una persistencia local duradera que sobreviva al cierre del proceso/sesión para esa escritura pendiente, el estado no se recupera al reiniciar la app.
* **Prueba 4 (arranque sin conexión):** En ambos entornos, intentar ingresar sin red arroja que no es posible por falta de internet en lugar de mostrar gastos guardados previamente.

## 4. Evidencia de sincronización en tiempo real

* **Video / GIF comparativo (PWA + Expo Go):** *(./Docs/SincronizacionPruebas.mp4).*