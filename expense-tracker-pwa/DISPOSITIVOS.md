# DISPOSITIVOS.md - User Story #3 (Fotografiar un comprobante)

## Implementación (PWA)

- Cámara: `<input type="file" accept="image/*" capture="environment">` (oculto, abierto desde botón).
- Galería: `<input type="file" accept="image/*">`.
- Validación: solo se aceptan archivos con `type` que comienza con `image/`.
- Optimización: `<canvas>` + `toBlob('image/jpeg', 0.6)`.
  - Ancho máximo: 1200 px.
  - No se agrandan imágenes más chicas.
- Vista previa: `URL.createObjectURL(blobOptimizado)`.
- Liberación: `URL.revokeObjectURL()` al reemplazar, quitar o desmontar el modal.
- La foto es opcional: el gasto se puede guardar sin comprobante.

## Pruebas en dispositivos

Completar con pruebas reales en la PWA publicada (HTTPS). El peso original y optimizado también se muestra en la vista previa del formulario al seleccionar una imagen.

| Dispositivo / Navegador | Cámara trasera (`capture`) | Galería | Cancelar/Rechazar no rompe app | Guardar sin comprobante | Peso original | Peso optimizado | Observaciones |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Android Chrome (pendiente) | Pendiente | Pendiente | Pendiente | Pendiente | Pendiente | Pendiente | Probar en PWA publicada HTTPS |
| iPhone Safari (pendiente) | Pendiente | Pendiente | Pendiente | Pendiente | Pendiente | Pendiente | Probar en PWA publicada HTTPS |
| Desktop Chrome/Edge (pendiente) | Puede abrir selector de archivos (`capture` es sugerencia) | Pendiente | Pendiente | Pendiente | Pendiente | Pendiente | Comportamiento esperado en desktop |

## Cómo obtener pesos para la tabla

1. Abrir "Registrar Nuevo Gasto".
2. Seleccionar o fotografiar un comprobante.
3. En la vista previa, anotar los valores "Original" y "Optimizada".
4. Registrar los valores en la tabla junto al dispositivo/navegador usado.

---

# User Story #4 - Guardar y mostrar el comprobante

## Arquitectura y separación de responsabilidades

El flujo mantiene separadas las responsabilidades en tres capas:

1. **Pantalla / Formulario (`src/components/NewExpenseModal.jsx`):** captura la foto desde cámara o galería, la optimiza localmente con `<canvas>` + `toBlob()`, coordina el estado de subida (`"Subiendo comprobante…"`) y gestiona la recuperación ante errores.
2. **Servicio de Cloudinary (`src/services/cloudinary.js`):**
   - `uploadReceipt(file)` realiza la petición `POST` con `FormData` usando el upload preset *unsigned* y devuelve únicamente la `secure_url`.
   - `getReceiptThumbnail(url, width)` inserta la transformación `w_<width>,q_auto` justo después de `/upload/` para evitar duplicar lógica de URLs en las pantallas.
3. **Contexto / Persistencia (`src/context/ExpensesContext.jsx`):** `addExpense()` y `updateExpense()` guardan en Firestore únicamente el campo `receiptUrl` con una URL `http(s)://` válida o `null` (nunca imágenes en base64 ni `blob:` locales). En lectura (`onSnapshot`), los gastos previos del Sprint 3 que no poseen el campo `receiptUrl` se normalizan a `null` y se renderizan sin errores.

## Visualización optimizada con Cloudinary

- **Listado (`src/components/ExpenseCard.jsx`):** si el gasto tiene `receiptUrl`, solicita una miniatura liviana mediante `getReceiptThumbnail(expense.receiptUrl, 200)` (`w_200,q_auto`). Si la miniatura no puede cargarse (por ejemplo, offline sin caché), muestra un ícono de adjunto como fallback.
- **Detalle (`pages/ExpenseDetailScreen.jsx`):** muestra el comprobante en mayor resolución con `getReceiptThumbnail(expense.receiptUrl, 800)` (`w_800,q_auto`). Al tocar la imagen, se abre un visor modal (`<dialog>`) en pantalla completa con la URL original (`expense.receiptUrl`).

## Manejo de conexión: Cloudinary vs. Firestore (caso offline)

A diferencia de `addDoc()` de Firestore —que cuenta con caché persistente local en IndexedDB y permite cerrar el formulario inmediatamente mediante *Optimistic UI*—, **la subida a Cloudinary requiere conexión a internet activa**, ya que no existe una caché local que resuelva la subida binaria y genere la `secure_url`.

Para resolver esta diferencia sin dejar la aplicación colgada ni permitir envíos duplicados:

1. **Espera controlada cuando hay comprobante adjunto:**
   - Si el gasto **no** tiene un comprobante nuevo para subir, se guarda directamente en Firestore con `receiptUrl: null` (o la URL existente en edición) sin esperar a la red, preservando el comportamiento offline del Sprint 3.
   - Si el gasto **sí** tiene un comprobante adjunto, al presionar **Guardar** se espera a `uploadReceipt()` antes de llamar a `addExpense()`/`updateExpense()`. Mientras dura la subida se muestra el indicador **"Subiendo comprobante…"** y se deshabilitan los botones de envío, cancelación y cierre por `Esc`/backdrop para evitar envíos duplicados.
2. **Prevención de bloqueos sin conexión o con red lenta:**
   - Antes de iniciar el `fetch`, `uploadReceipt()` verifica `navigator.onLine === false` para fallar inmediatamente con un mensaje claro.
   - Se utiliza `AbortController` con un timeout de 20 segundos para garantizar que una red inestable nunca deje el formulario colgado indefinidamente.
3. **Recuperación explícita para la persona usuaria:**
   - Si la subida falla (sin conexión, timeout o error de Cloudinary), se libera el botón, se informa exactamente qué ocurrió y se ofrecen dos acciones claras:
     - **Reintentar:** vuelve a intentar `uploadReceipt()` manteniendo los datos y la foto ya optimizada.
     - **Guardar sin comprobante:** descarta el archivo pendiente y llama de inmediato a `addExpense()`/`updateExpense()` con `receiptUrl: null`, aprovechando la persistencia offline de Firestore para no perder el registro del gasto.

## Evidencia en video / GIF

- **Flujo completo (foto → gasto guardado → comprobante visible en listado y detalle):** `[Ver demo](./docs/demo-comprobante.mp4)` *(agregar archivo grabado en `docs/`)*


---

# Sprint 4 (Sensores) — Biometría con WebAuthn (Persona 1: Lógica, estado y persistencia)

## Arquitectura elegida

La lógica de autenticación biométrica se estructuró en tres capas desacopladas de la interfaz:

1. **Servicio WebAuthn (`src/services/biometricAuth.js`):**
   - `checkBiometricSupport()`: verifica `window.isSecureContext`, la presencia de `window.PublicKeyCredential` y `navigator.credentials`, y consulta `PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()`.
   - `registerBiometricCredential()`: registra una credencial local mediante `navigator.credentials.create()` con `authenticatorAttachment: 'platform'` y `userVerification: 'required'` (algoritmos `ES256` y `RS256`).
   - `verifyBiometricCredential(credentialId)`: solicita verificación de identidad con `navigator.credentials.get()` usando el `credentialId` almacenado y `transports: ['internal']`.
   - Helpers criptográficos y de codificación: `generateChallenge()` con `crypto.getRandomValues()`, y `bufferToBase64Url()` / `base64UrlToBuffer()` para serializar `ArrayBuffer` en `localStorage`.
2. **Persistencia local (`src/utils/storage.js`):**
   - Clave dedicada `@expensetracker/biometric` con `loadBiometricConfig()`, `saveBiometricConfig()` y `clearBiometricConfig()` protegidos con `try/catch` y validación de tipos para almacenar `{ enabled, credentialId, fallbackPin }`.
3. **Contexto de estado (`src/context/BiometricAuthContext.jsx`):**
   - Expone `BiometricAuthProvider` y `useBiometricAuth()` con el estado (`isSupported`, `supportReason`, `isEnabled`, `isLocked`, `isAuthenticating`, `error`, `hasFallbackPin`) y las acciones (`enableBiometric`, `disableBiometric`, `authenticate`, `unlockWithFallback`, `clearError`).
   - **Bloqueo inicial y segundo plano:** si la biometría está activa con un `credentialId` válido, `isLocked` inicia en `true` al abrir la PWA y se re-bloquea al detectar cambios en `visibilitychange` (ignorando transiciones mientras `isAuthenticating` es `true` para no interferir con el diálogo nativo del sistema).

## Requisitos de entorno (HTTPS)

- WebAuthn exige un **contexto seguro** (`window.isSecureContext === true`): funciona únicamente bajo **HTTPS** en producción/preview o en `http://localhost` durante desarrollo local.
- Requiere un **autenticador de plataforma** con verificación de usuario configurada en el sistema operativo (huella, Face ID, PIN del dispositivo o Windows Hello).

## Comportamiento ante fallos o falta de sensor

- **Sin sensor o contexto inseguro:** `checkBiometricSupport()` retorna `{ supported: false, reason }` con un mensaje descriptivo sin lanzar excepciones, permitiendo a la UI deshabilitar la opción o ofrecer el fallback.
- **Cancelación o timeout del usuario (`NotAllowedError`, `AbortError`):** `mapWebAuthnError()` traduce los códigos estándar de WebAuthn a mensajes claros en español y retorna `{ ok: false, error, code }` manteniendo el estado consistente (`isLocked` sigue en `true` si estaba bloqueada, o no activa la biometría si falló durante el alta).
- **JSON corrupto en `localStorage`:** `loadBiometricConfig()` descarta datos inválidos y arranca desactivada (`enabled: false`) para no dejar bloqueada la aplicación.

---

# User Story #6 (`#per-s4-us6`) — Bonus 4

## 1. Notificaciones Push y Recordatorio Diario (Push API + Service Worker)

### Arquitectura implementada
- **Service Worker (`public/push-sw.js`, importado en `vite.config.js` vía `workbox.importScripts`):**
  - Escucha el evento estándar **`push`** de la **Push API**, parsea el payload JSON/texto enviado desde un servidor VAPID o desde Chrome/Firefox DevTools (`Application → Service Workers → Push`) y muestra la notificación nativa con `self.registration.showNotification()`.
  - Escucha **`notificationclick`** para cerrar la notificación y enfocar o abrir la PWA directamente en `/new` (acción *Registrar gasto*) o `/expenses` (acción *Ver listado*).
  - Escucha **`message`** (`SHOW_DAILY_REMINDER`) para emitir recordatorios locales desde el Service Worker.
- **Servicio y planificador (`src/services/pushNotifications.js` y `src/hooks/useDailyExpenseReminder.js`):**
  - Solicita permiso mediante `Notification.requestPermission()` tras acción explícita en **Ajustes**.
  - Si está configurada `VITE_VAPID_PUBLIC_KEY`, registra la suscripción real con `registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`.
  - Verifica diariamente a la hora elegida por la persona usuaria (por defecto `20:00`) si ya se registró al menos un gasto en la fecha local actual; si no hay movimientos en el día, dispara el recordatorio a través del Service Worker.

### Limitaciones de la plataforma en PWA (Web Push)
1. **iPhone / iPad (iOS / iPadOS):**
   - WebKit recién habilitó Web Push a partir de **iOS 16.4**, y **únicamente cuando la PWA está instalada en la pantalla de inicio** (`Compartir → Agregar a inicio`, ejecutándose en `display-mode: standalone`).
   - En una pestaña normal de Safari (o Chrome/Firefox sobre iOS, que también usan WebKit), `window.PushManager` y `Notification` no están disponibles; `checkPushSupport()` detecta esta condición y muestra instrucciones claras en `SettingsScreen`.
2. **Notificaciones con la app completamente cerrada:**
   - A diferencia de `expo-notifications` en React Native —que puede programar alarmas locales en el sistema operativo (`scheduleNotificationAsync`) aunque el proceso de la app esté cerrado—, los navegadores suspenden los `setTimeout` cuando se cierra la pestaña o el proceso del navegador.
   - Para despertar el dispositivo con la PWA cerrada al 100%, el estándar Web exige que un **servidor backend con claves VAPID** envíe un mensaje al endpoint de `PushSubscription` para activar el evento `push` del Service Worker (`public/push-sw.js` ya está preparado para recibirlo).
3. **Contexto seguro y gesto de usuario:**
   - Tanto `serviceWorker` como `PushManager` requieren obligatoriamente **HTTPS** (o `http://localhost` en desarrollo), y los navegadores bloquean `Notification.requestPermission()` si no proviene de una interacción directa (como cambiar el switch en Ajustes).

---

## 2. Captura personalizada con `getUserMedia()` y recuadro guía vs. Captura del sistema

Se construyó el componente `src/components/CameraCaptureModal.jsx` utilizando `navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } })`:
- Muestra la vista en vivo dentro de un `<dialog>` a pantalla completa con un **recuadro guía vertical (proporción 3:4)** pensado para encuadrar tickets y facturas.
- Permite alternar entre cámara trasera y frontal, y al capturar **recorta automáticamente en `<canvas>` únicamente la región delimitada por el recuadro guía**, pasándola luego por `optimizeReceiptImage()` (`máx. 1200 px`, JPEG `0.6`).
- Detiene todas las pistas (`track.stop()`) inmediatamente al capturar, cancelar, desmontar o pasar la pestaña a segundo plano (`visibilitychange`), e incluye un botón de fallback directo a `<input type="file" capture="environment">`.

### Comparación de experiencia: `getUserMedia()` con guía vs. `<input capture="environment">`

| Aspecto | Captura delegada al sistema (`<input capture="environment">`) | Captura personalizada (`getUserMedia()` + recuadro guía) |
| --- | --- | --- |
| **Encuadre del ticket** | Sin guía visual; suele capturar mucho fondo innecesario (mesa, mano) alrededor del ticket. | El recuadro guía 3:4 orienta a la persona usuaria y recorta automáticamente el comprobante, mejorando su legibilidad. |
| **Continuidad en la UI** | Sale temporalmente del flujo visual de la PWA para abrir la app de Cámara del sistema operativo. | Permanece 100% dentro de la PWA, sin cambios de contexto ni riesgo de que el navegador recargue la pestaña por falta de memoria en móviles de gama baja. |
| **Soporte en Desktop** | En computadoras de escritorio ignora `capture` y abre el explorador de archivos. | Permite usar la webcam directamente desde el navegador de escritorio con vista previa en vivo. |
| **Calidad óptica / Controles nativos** | Aprovecha todo el procesado nativo del teléfono (HDR, autoenfoque táctil avanzado, flash automático, lentes macro). | Depende de la exposición/enfoque continuo que expone el navegador sobre el stream de video. |
| **Gestión de permisos y recursos** | No requiere pedir permiso de cámara al sitio web (el sistema entrega solo la foto final elegida). | Requiere permiso explícito de cámara para el dominio HTTPS y gestionar cuidadosamente `stream.getTracks()[i].stop()`. |
| **Requisito de contexto seguro (HTTPS)** | Funciona incluso en orígenes `http://` de red local durante el desarrollo. | Exige obligatoriamente **HTTPS** (o `localhost`): al abrir por IP local `http://192.168.x.x` el navegador bloquea `navigator.mediaDevices`, por lo que en desarrollo móvil requiere túnel/certificado HTTPS (y en producción funciona directo bajo HTTPS). |

---

## 3. Cola de subida offline en IndexedDB (`Blob` + `updateDoc()`)

1. **ID determinístico sin conexión:** en `ExpensesContext.jsx`, `addExpense()` genera la referencia del documento en el cliente con `doc(collection(db, 'expenses'))` y persiste con `setDoc()`. Así conocemos el `expenseId` definitivo en forma síncrona incluso sin red.
2. **Persistencia binaria local (`src/services/receiptUploadQueue.js`):** cuando no hay conexión (o si cae la red durante la subida), el `Blob` JPEG ya optimizado se guarda en **IndexedDB** (`expensetracker-receipt-queue` → store `pendingReceipts`), sin contaminar Firestore con cadenas base64 ni `blob:` locales.
3. **Vista previa inmediata y sincronización automática:** tanto `ExpenseCard.jsx` como `ExpenseDetailScreen.jsx` muestran la miniatura local desde IndexedDB con el aviso *"Foto en cola"*. Cuando el navegador dispara el evento `online` (o al reabrir la PWA con red), `ExpensesContext` recorre la cola, sube cada `Blob` con `uploadReceipt()` a Cloudinary, actualiza el documento en Firestore mediante `updateDoc(doc(db, 'expenses', expenseId), { receiptUrl })` y elimina el registro de IndexedDB.

---

## 4. Cambiar o quitar el comprobante desde Detalle

En `pages/ExpenseDetailScreen.jsx` se agregaron acciones directas dentro de la sección **Comprobante** para cualquier gasto ya guardado:
- **Cambiar / Tomar con cámara guía:** abre `CameraCaptureModal`, optimiza el nuevo ticket y actualiza `receiptUrl` con `updateDoc()` (o lo encola en IndexedDB si está offline).
- **Cambiar / Adjuntar de galería:** permite elegir otra imagen desde el dispositivo y reemplazar la actual.
- **Quitar comprobante:** solicita confirmación, limpia cualquier subida pendiente en IndexedDB para ese gasto y ejecuta `updateDoc(doc(db, 'expenses', id), { receiptUrl: null })`.

---

## 5. Mostrar los comprobantes en el otro proyecto (React Native + Expo)

En el repositorio móvil (`ExpenseTracker`, rama `feature/per-s4-us6-bonus4`) se unificó el consumo de la colección compartida **`expenses`** en Cloud Firestore:
- **Contexto (`src/context/ExpensesContext.js`):** lee y escucha en tiempo real `collection(db, 'expenses')` con `onSnapshot()`, normalizando `receiptUrl` (`http(s)://` o `null` para gastos previos sin comprobante) y preservándolo al editar otros campos desde React Native.
- **Transformaciones de Cloudinary (`src/services/cloudinary.js`):** reutiliza `getReceiptThumbnail(url, width)` para insertar `w_200,q_auto` en el listado y `w_800,q_auto` en el detalle.
- **Listado (`src/screens/ExpensesScreen.js`):** muestra la miniatura del comprobante (`<Image source={{ uri }} />`) en cada ítem de `FlatList`, con ícono `📎` de fallback cuando no hay red ni caché.
- **Detalle (`src/screens/ExpenseDetailScreen.js`):** renderiza el comprobante del gasto creado o actualizado en la PWA y permite abrirlo a pantalla completa dentro de un `<Modal>` nativo.
