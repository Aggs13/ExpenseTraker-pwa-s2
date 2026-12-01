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
