/**
 * Preparación común de las pruebas (se carga antes de cada spec, ver angular.json).
 *
 * jsdom no implementa todo lo que ofrece un navegador real. Aquí se completa lo
 * mínimo que usa la app, sin cambiar su comportamiento.
 */

// Los componentes usan CSS.escape para devolver el foco a un botón por su nombre.
if (typeof globalThis.CSS === 'undefined') {
  (globalThis as { CSS?: unknown }).CSS = {};
}
if (typeof CSS.escape !== 'function') {
  CSS.escape = (value: string) => String(value).replace(/([^\w-])/g, '\\$1');
}
