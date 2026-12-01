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
