import { createMemoryStore, createOutbox, isPermanentError } from './core';
import type { DocumentationPayload, SendResult } from './core';

function entry(id: string): DocumentationPayload {
  return {
    id,
    visitId: `visit-${id}`,
    body: `Kirjaus ${id}`,
    completedTasks: ['t1'],
    clientCreatedAt: '2026-11-10T08:00:00.000Z',
  };
}

const OK: SendResult = { ok: true };
const OFFLINE: SendResult = { ok: false, permanent: false, message: 'Network request failed' };
const REFUSED: SendResult = { ok: false, permanent: true, message: 'this is not your visit' };

describe('outbox', () => {
  it('sends queued entries oldest first and removes them', async () => {
    const send = jest.fn().mockResolvedValue(OK);
    const outbox = createOutbox(createMemoryStore(), send);
    await outbox.enqueue(entry('a'));
    await outbox.enqueue(entry('b'));

    expect(await outbox.flush()).toEqual({ sent: 2, failed: 0, waiting: 0 });
    expect(send.mock.calls.map(([payload]) => payload.id)).toEqual(['a', 'b']);
    expect(await outbox.items()).toEqual([]);
  });

  it('keeps everything, in order, while there is no connection', async () => {
    const send = jest.fn().mockResolvedValue(OFFLINE);
    const outbox = createOutbox(createMemoryStore(), send);
    await outbox.enqueue(entry('a'));
    await outbox.enqueue(entry('b'));

    expect(await outbox.flush()).toEqual({ sent: 0, failed: 0, waiting: 2 });
    // It stops at the first failure instead of hammering the server.
    expect(send).toHaveBeenCalledTimes(1);

    const items = await outbox.items();
    expect(items.map((i) => i.id)).toEqual(['a', 'b']);
    expect(items[0]).toMatchObject({
      attempts: 1,
      lastError: 'Network request failed',
      failed: false,
    });
  });

  it('retries with the SAME id when the connection comes back', async () => {
    const send = jest.fn().mockResolvedValueOnce(OFFLINE).mockResolvedValue(OK);
    const outbox = createOutbox(createMemoryStore(), send);
    await outbox.enqueue(entry('a'));

    await outbox.flush();
    expect(await outbox.flush()).toEqual({ sent: 1, failed: 0, waiting: 0 });

    // The id is the idempotency key of add_documentation, so the retry cannot duplicate.
    expect(send.mock.calls.map(([payload]) => payload.id)).toEqual(['a', 'a']);
    expect(send.mock.calls[0][0]).toEqual(send.mock.calls[1][0]);
  });

  it('treats a thrown error like a missing connection', async () => {
    const send = jest.fn().mockRejectedValue(new Error('fetch failed'));
    const outbox = createOutbox(createMemoryStore(), send);
    await outbox.enqueue(entry('a'));

    expect(await outbox.flush()).toEqual({ sent: 0, failed: 0, waiting: 1 });
    expect((await outbox.items())[0]?.lastError).toBe('fetch failed');
  });

  it('parks an entry the server refuses for good and carries on with the rest', async () => {
    const send = jest.fn().mockResolvedValueOnce(REFUSED).mockResolvedValue(OK);
    const outbox = createOutbox(createMemoryStore(), send);
    await outbox.enqueue(entry('a'));
    await outbox.enqueue(entry('b'));

    expect(await outbox.flush()).toEqual({ sent: 1, failed: 1, waiting: 0 });
    const items = await outbox.items();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: 'a', failed: true, lastError: 'this is not your visit' });

    // A refused entry is never sent again, but the user can still see and dismiss it.
    send.mockClear();
    expect(await outbox.flush()).toEqual({ sent: 0, failed: 1, waiting: 0 });
    expect(send).not.toHaveBeenCalled();
    await outbox.discard('a');
    expect(await outbox.items()).toEqual([]);
  });

  it('runs one flush at a time', async () => {
    let release: (value: SendResult) => void = () => {};
    const send = jest.fn(() => new Promise<SendResult>((resolve) => (release = resolve)));
    const outbox = createOutbox(createMemoryStore(), send);
    await outbox.enqueue(entry('a'));

    const first = outbox.flush();
    const second = outbox.flush();
    expect(second).toBe(first);

    await Promise.resolve();
    await Promise.resolve();
    release(OK);
    expect(await first).toEqual({ sent: 1, failed: 0, waiting: 0 });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('is emptied on sign-out', async () => {
    const outbox = createOutbox(createMemoryStore(), jest.fn().mockResolvedValue(OFFLINE));
    await outbox.enqueue(entry('a'));
    await outbox.clear();
    expect(await outbox.items()).toEqual([]);
  });

  it('notifies subscribers about every change', async () => {
    const outbox = createOutbox(createMemoryStore(), jest.fn().mockResolvedValue(OK));
    const listener = jest.fn();
    const unsubscribe = outbox.subscribe(listener);

    await outbox.enqueue(entry('a'));
    await outbox.flush();
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    await outbox.enqueue(entry('b'));
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe('isPermanentError', () => {
  it('treats deliberate refusals and bad data as permanent', () => {
    expect(isPermanentError('KO403')).toBe(true);
    expect(isPermanentError('KO422')).toBe(true);
    expect(isPermanentError('KO409')).toBe(true);
    expect(isPermanentError('22P02')).toBe(true);
    expect(isPermanentError('23503')).toBe(true);
  });

  it('retries on anything that can pass with time', () => {
    expect(isPermanentError(undefined)).toBe(false);
    expect(isPermanentError('')).toBe(false);
    expect(isPermanentError('PGRST301')).toBe(false); // expired token
    expect(isPermanentError('57014')).toBe(false); // statement timeout
  });
});
