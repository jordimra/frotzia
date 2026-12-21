/**
 * Normalización del reloj de las deps de juego (`LifecycleDeps`, `RollbackDeps`, `TurnDeps`):
 * los tests inyectan un `now` fijo; en producción es la hora del sistema. Los sitios de llamada
 * resuelven una vez por operación: `const now = resolveNow(deps)` (las fechas se generan por
 * llamada a `now()`, igual que el inline anterior).
 */
export function resolveNow(deps: { readonly now?: () => Date }): () => Date {
  return deps.now ?? (() => new Date());
}
