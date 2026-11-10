// Small HTTP helpers shared by all Edge Functions.

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Parses a JSON object body. Returns null when the body is missing or not an object. */
export async function readJsonObject(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const value = await req.json();
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function isDateString(value: unknown): value is string {
  return typeof value === 'string' && DATE_RE.test(value);
}

/** Maps the database's KOxxx error codes to an HTTP status. */
export function statusForDbError(code: string | undefined): number {
  switch (code) {
    case 'KO401':
      return 401;
    case 'KO403':
      return 403;
    case 'KO404':
      return 404;
    case 'KO409':
      return 409;
    case 'KO422':
      return 422;
    default:
      return 400;
  }
}
