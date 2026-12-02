/**
 * A notification tapped while signed out (or before the app has finished starting) is remembered, then opened right after
 * the person signs in. Only routes that pass safeRoute are ever stored.
 */
let pending: string | null = null;

export function setPendingRoute(route: string | null) {
  pending = route;
}

export function takePendingRoute(): string | null {
  const r = pending;
  pending = null;
  return r;
}
