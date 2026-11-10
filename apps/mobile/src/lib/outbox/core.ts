// Offline outbox for visit documentation. Pure logic: storage and sending are injected,
// so this file has no native dependency and is fully unit-tested.
//
// Why it is safe to retry: every entry gets a UUID on the phone, and the add_documentation
// RPC is idempotent on that id. Sending the same entry twice never creates two rows.

export interface DocumentationPayload {
  /** Client-generated UUID = the idempotency key and the documentation row's id. */
  id: string;
  visitId: string;
  body: string;
  completedTasks: string[];
  /** When the employee wrote it, which may be long before it reaches the server. */
  clientCreatedAt: string;
}

export interface OutboxItem {
  id: string;
  payload: DocumentationPayload;
  createdAt: string;
  attempts: number;
  lastError: string | null;
  /** True after a PERMANENT rejection. Kept so the user can see it; never retried. */
  failed: boolean;
}

export interface OutboxStore {
  /** Oldest first. */
  all(): Promise<OutboxItem[]>;
  put(item: OutboxItem): Promise<void>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
}

export type SendResult =
  | { ok: true }
  /** permanent: the server refused it and retrying cannot help (not your visit, too late…). */
  | { ok: false; permanent: boolean; message: string };

export type SendFn = (payload: DocumentationPayload) => Promise<SendResult>;

export interface FlushSummary {
  sent: number;
  failed: number;
  /** Entries still waiting for a connection. */
  waiting: number;
}

export interface Outbox {
  enqueue(payload: DocumentationPayload): Promise<void>;
  items(): Promise<OutboxItem[]>;
  flush(): Promise<FlushSummary>;
  /** Removes one entry (the user dismisses a permanently failed one). */
  discard(id: string): Promise<void>;
  /** Removes everything. Called on sign-out so nothing leaks to the next user. */
  clear(): Promise<void>;
  /** Called after every change; returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

export function createOutbox(store: OutboxStore, send: SendFn): Outbox {
  const listeners = new Set<() => void>();
  let running: Promise<FlushSummary> | null = null;

  const notify = () => {
    for (const listener of listeners) listener();
  };

  async function run(): Promise<FlushSummary> {
    const summary: FlushSummary = { sent: 0, failed: 0, waiting: 0 };
    const items = await store.all();

    for (let i = 0; i < items.length; i++) {
      const item = items[i]!;
      if (item.failed) {
        summary.failed += 1;
        continue;
      }

      let result: SendResult;
      try {
        result = await send(item.payload);
      } catch (err) {
        result = {
          ok: false,
          permanent: false,
          message: err instanceof Error ? err.message : String(err),
        };
      }

      if (result.ok) {
        await store.remove(item.id);
        summary.sent += 1;
        continue;
      }

      await store.put({
        ...item,
        attempts: item.attempts + 1,
        lastError: result.message,
        failed: result.permanent,
      });

      if (result.permanent) {
        summary.failed += 1;
        continue;
      }

      // No connection (or a temporary server problem): stop here and keep the order.
      summary.waiting = items.slice(i).filter((rest) => !rest.failed).length;
      break;
    }

    notify();
    return summary;
  }

  return {
    async enqueue(payload) {
      await store.put({
        id: payload.id,
        payload,
        createdAt: new Date().toISOString(),
        attempts: 0,
        lastError: null,
        failed: false,
      });
      notify();
    },

    items: () => store.all(),

    flush() {
      // One flush at a time; callers that arrive meanwhile share the same result.
      running ??= run().finally(() => {
        running = null;
      });
      return running;
    },

    async discard(id) {
      await store.remove(id);
      notify();
    },

    async clear() {
      await store.clear();
      notify();
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** An in-memory store, used by the unit tests. */
export function createMemoryStore(): OutboxStore {
  const rows = new Map<string, OutboxItem>();
  return {
    async all() {
      return [...rows.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },
    async put(item) {
      rows.set(item.id, item);
    },
    async remove(id) {
      rows.delete(id);
    },
    async clear() {
      rows.clear();
    },
  };
}

/**
 * Decides whether a failed add_documentation call can succeed later.
 * KOxxx codes are deliberate refusals by the RPC and Postgres class 22/23 means bad data:
 * both are permanent. Everything else (no network, expired token, 5xx) is worth retrying.
 */
export function isPermanentError(code: string | null | undefined): boolean {
  if (!code) return false;
  return /^KO\d{3}$/.test(code) || /^2[23]/.test(code);
}
