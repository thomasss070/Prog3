# Persistencia y sincronización — ExpenseTracker

## 1. Almacenamiento local vs. Cloud Firestore y arquitectura por capas

En **ExpenseTracker**, la persistencia se divide según el tipo de dato y su alcance para respetar la separación por capas de la aplicación:

- **Capa de interfaz y estado global (`ExpensesContext` y componentes de UI):** Consume el estado ya normalizado de los gastos y la bandera de carga inicial (`isLoaded`), sin consultar directamente el SDK de base de datos ni el almacenamiento local desde los componentes visuales.
- **Capa de datos / sincronización en la nube (Cloud Firestore — base `(default)`, colección `expenses`):** Almacena la fuente de verdad compartida de los gastos (título, monto, categoría, fecha normalizada con `normalizeCreatedAt`, etc.), permitiendo sincronización multi-dispositivo y en tiempo real entre la PWA y la app de React Native (Expo Go).
- **Capa de almacenamiento local (`localStorage` en la PWA / `AsyncStorage` en Expo):** Se reserva para ajustes o preferencias locales y no como fuente principal de los gastos, que se centralizan en Cloud Firestore para mantener consistencia entre ambas aplicaciones.

## 2. Hidratación y bandera `isLoaded`

- **Hidratación del estado:** Al iniciar la aplicación, `ExpensesContext` suscribe el listener en tiempo real sobre la colección `expenses` en Firestore (`(default)`), transforma cada documento aplicando `normalizeCreatedAt` (con `{ serverTimestamps: 'estimate' }` para estimar fechas mientras hay escrituras pendientes) y adjunta `hasPendingWrites: document.metadata.hasPendingWrites` antes de volcar el arreglo al estado global (`setExpenses(items)`).
- **Para qué sirve `isLoaded`:** Indica si ya se recibió la respuesta inicial de hidratación desde el listener de Firestore (o si ocurrió un error al inicializarlo). Permite diferenciar el estado inicial de carga frente a una lista vacía real una vez hidratada, evitando parpadeos o estados ambiguos al arrancar la app.

## 3. Conexión a Firestore y cambios en tiempo real

- **Conexión:** La aplicación se conecta a la instancia de Cloud Firestore configurada para el proyecto (base de datos `(default)`), apuntando a la colección `expenses`.
- **Recepción en tiempo real (`onSnapshot`):** En lugar de hacer lecturas puntuales (`getDocs`), `ExpensesContext` registra un listener con `onSnapshot(q, ...)`. Cada vez que se crea, modifica o elimina un documento en Firestore —o cuando cambia su metadata local como `hasPendingWrites`—, Firestore emite un nuevo `snapshot` y actualiza automáticamente el estado de gastos en la interfaz sin necesidad de recargar la pantalla.

## 4. Resultados de las pruebas sin conexión (US #6)

| Prueba | Escenario | PWA (Web / DevTools Offline) | React Native (Expo Go / Modo avión) |
| :--- | :--- | :--- | :--- |
| **Prueba 1** | Crear un gasto sin conexión y observar la reacción inmediata. | El gasto se muestra localmente en la interfaz sin enviar aún a la nube; la sincronización efectiva con el servidor ocurre al recuperar internet. | El gasto aparece en la vista local sin red y queda pendiente de envío hasta que vuelve la conexión. |
| **Prueba 2** | Reconectar a internet y verificar la subida a Firestore y a la otra app. | Al restablecer la red, el gasto se sincroniza y se sube a Cloud Firestore, reflejándose también en Expo Go. | Al volver la conexión, se sincroniza con Cloud Firestore y pasa a verse en la PWA y en la base de datos. |
| **Prueba 3** | Crear un gasto sin conexión, cerrar la app por completo y volver a abrir con internet. | Al cerrar la aplicación y volver a iniciarla, el gasto creado sin conexión se borra / no se conserva. | Al cerrar la aplicación por completo y reabrirla, el gasto creado sin conexión se borra / no se conserva. |
| **Prueba 4** | Iniciar o recargar la app sin conexión desde el principio. | Al entrar sin conexión, la aplicación muestra un aviso/bloqueo por falta de internet y no carga los datos. | Al abrir sin conexión, la aplicación muestra un aviso/bloqueo por falta de internet y no permite continuar sin red. |

## 5. Análisis de resultados

- **Pruebas 1 y 2 (escritura local y sincronización al reconectar):** En ambas plataformas el alta offline queda en espera local y recién al reconectar a internet se completa la subida a Cloud Firestore y la sincronización entre clientes.
- **Prueba 3 (cierre completo de la app tras crear un gasto offline):** Tanto en la PWA como en Expo Go, cerrar la aplicación antes de que se complete la sincronización hace que el gasto creado sin conexión se pierda al volver a abrirla. Al no contar con una persistencia local duradera que sobreviva al cierre del proceso/sesión para esa escritura pendiente, el estado no se recupera al reiniciar la app.
- **Prueba 4 (arranque sin conexión):** En ambos entornos, intentar ingresar sin red arroja que no es posible por falta de internet en lugar de mostrar gastos guardados previamente.

## 6. Evidencia de sincronización en tiempo real

- **Video / GIF comparativo (PWA + Expo Go):** [Ver video de sincronización en vivo](./Docs/SincronizacionPruebas.mp4)

## 7. Tabla comparativa: React Native (Expo Go) vs. PWA

| Aspecto | React Native (Expo Go) | PWA (Web) |
| :--- | :--- | :--- |
| **Simulación sin conexión** | Modo avión en el dispositivo / emulador. | Chrome/Edge DevTools → Network → Offline. |
| **Almacenamiento local auxiliar** | `AsyncStorage` (para preferencias locales). | `localStorage` (para preferencias locales). |
| **Sincronización con Firestore** | Listener `onSnapshot` sobre `(default)` → `expenses` con `hasPendingWrites` y `normalizeCreatedAt`. | Listener `onSnapshot` sobre `(default)` → `expenses` con `hasPendingWrites` y `normalizeCreatedAt`. |
| **Prueba 1 y 2 (Offline → Online)** | Alta local inmediata; sincroniza a Firestore y PWA al reconectar. | Alta local inmediata; sincroniza a Firestore y Expo Go al reconectar. |
| **Prueba 3 (Cerrar app offline y reabrir online)** | Se pierde el gasto creado sin conexión al cerrar y reabrir la app. | Se pierde el gasto creado sin conexión al cerrar y reabrir la app. |
| **Prueba 4 (Arranque sin conexión)** | No permite ingresar / avisa por falta de internet sin cargar datos. | No permite ingresar / avisa por falta de internet sin cargar datos. |

## Aislamiento por usuario anónimo y cómo compartir gastos

Con Firebase Authentication anónima (`signInAnonymously()`), la PWA y la app en Expo Go obtienen cada una su propio `uid` persistido (en el navegador y en `AsyncStorage`, respectivamente). Los gastos pasan a almacenarse en `users/{uid}/expenses`, por lo que cada instancia ve y edita solo sus propios registros.

### Cómo resolverlo si se necesita compartir gastos entre dispositivos o usuarios

1. **Vincular o migrar cuentas (`linkWithCredential` / inicio de sesión)**:
   - Permitir que el usuario vincule su cuenta anónima con un proveedor real (por ejemplo, email/contraseña o Google) usando `linkWithCredential` / `linkWithPopup` / `signInWithCredential` para conservar el mismo `uid` y migrar o mantener su historial en `users/{uid}/expenses`.

2. **Modelo de espacios o grupos compartidos (`spaces/{spaceId}/expenses` o `sharedExpenses`)**:
   - Mover o duplicar los gastos compartidos a una colección de espacio/hogar (por ejemplo `spaces/{spaceId}/expenses`), donde cada documento de espacio guarde un array de miembros (`members: [uid1, uid2, ...]`) o roles (`owner`, `editor`, `viewer`).
   - En las reglas de Firestore, autorizar lectura/escritura verificando que `request.auth.uid` figure en `get(/databases/$(database)/documents/spaces/$(spaceId)).data.members`.

3. **Invitación / vinculación por código o enlace**:
   - Generar un código o invitación asociado al `spaceId` (o un proceso de fusión de gastos si dos usuarios anónimos previos quieren unificar datos) para que el segundo dispositivo/usuario se sume al mismo espacio y ambos clientes escuchen `spaces/{spaceId}/expenses` vía `onSnapshot`.