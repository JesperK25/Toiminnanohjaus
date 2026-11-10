/**
 * Where a tapped notification leads. Pushes never contain client data: they carry only a
 * type and ids, and the screen behind the link loads everything through RLS.
 * Kept free of native imports so it can be unit-tested.
 */
export function routeForNotification(data: Record<string, unknown> | undefined): string {
  if (data?.type === 'announcement') return '/announcements';
  if (data?.type === 'visit_changed' && typeof data.visit_id === 'string') {
    return `/visit/${data.visit_id}`;
  }
  return '/';
}
