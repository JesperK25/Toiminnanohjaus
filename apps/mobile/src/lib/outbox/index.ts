// The app's outbox: SQLite storage + sending through the add_documentation RPC.
// It also keeps the documentation DRAFTS, which are saved on every change so nothing typed
// is lost if the app is closed or the phone runs out of battery.
import NetInfo from '@react-native-community/netinfo';
import * as SQLite from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { supabase } from '../supabase';
import { createOutbox, isPermanentError } from './core';
import type { DocumentationPayload, OutboxItem, OutboxStore, SendResult } from './core';

export type { DocumentationPayload, OutboxItem } from './core';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

function database(): Promise<SQLite.SQLiteDatabase> {
  dbPromise ??= (async () => {
    const db = await SQLite.openDatabaseAsync('kotiohjaus.db');
    await db.execAsync(`
      create table if not exists outbox (
        id text primary key not null,
        payload text not null,
        created_at text not null,
        attempts integer not null default 0,
        last_error text,
        failed integer not null default 0
      );
      create table if not exists drafts (
        visit_id text primary key not null,
        body text not null,
        completed_tasks text not null,
        updated_at text not null
      );
    `);
    return db;
  })();
  return dbPromise;
}

interface OutboxRow {
  id: string;
  payload: string;
  created_at: string;
  attempts: number;
  last_error: string | null;
  failed: number;
}

const sqliteStore: OutboxStore = {
  async all() {
    const db = await database();
    const rows = await db.getAllAsync<OutboxRow>('select * from outbox order by created_at, id');
    return rows.map((r): OutboxItem => ({
      id: r.id,
      payload: JSON.parse(r.payload) as DocumentationPayload,
      createdAt: r.created_at,
      attempts: r.attempts,
      lastError: r.last_error,
      failed: r.failed === 1,
    }));
  },
  async put(item) {
    const db = await database();
    await db.runAsync(
      `insert into outbox (id, payload, created_at, attempts, last_error, failed)
       values (?, ?, ?, ?, ?, ?)
       on conflict (id) do update set
         attempts = excluded.attempts, last_error = excluded.last_error, failed = excluded.failed`,
      item.id,
      JSON.stringify(item.payload),
      item.createdAt,
      item.attempts,
      item.lastError,
      item.failed ? 1 : 0,
    );
  },
  async remove(id) {
    const db = await database();
    await db.runAsync('delete from outbox where id = ?', id);
  },
  async clear() {
    const db = await database();
    await db.execAsync('delete from outbox; delete from drafts;');
  },
};

async function sendDocumentation(payload: DocumentationPayload): Promise<SendResult> {
  const { error } = await supabase.rpc('add_documentation', {
    p_id: payload.id,
    p_visit_id: payload.visitId,
    p_body: payload.body,
    p_completed_tasks: payload.completedTasks,
    p_client_created_at: payload.clientCreatedAt,
  });
  if (!error) return { ok: true };
  return { ok: false, permanent: isPermanentError(error.code), message: error.message };
}

export const outbox = createOutbox(sqliteStore, sendDocumentation);

// --- Drafts ----------------------------------------------------------------

export interface Draft {
  body: string;
  completedTasks: string[];
}

export async function loadDraft(visitId: string): Promise<Draft | null> {
  const db = await database();
  const row = await db.getFirstAsync<{ body: string; completed_tasks: string }>(
    'select body, completed_tasks from drafts where visit_id = ?',
    visitId,
  );
  return row
    ? { body: row.body, completedTasks: JSON.parse(row.completed_tasks) as string[] }
    : null;
}

export async function saveDraft(visitId: string, draft: Draft): Promise<void> {
  const db = await database();
  await db.runAsync(
    `insert into drafts (visit_id, body, completed_tasks, updated_at) values (?, ?, ?, ?)
     on conflict (visit_id) do update set
       body = excluded.body, completed_tasks = excluded.completed_tasks, updated_at = excluded.updated_at`,
    visitId,
    draft.body,
    JSON.stringify(draft.completedTasks),
    new Date().toISOString(),
  );
}

export async function deleteDraft(visitId: string): Promise<void> {
  const db = await database();
  await db.runAsync('delete from drafts where visit_id = ?', visitId);
}

// --- Flush triggers and a hook for the UI ----------------------------------

/**
 * Sends queued entries when the phone gets a connection back and when the app returns to
 * the foreground. Returns a cleanup function.
 */
export function startOutboxSync(): () => void {
  void outbox.flush();
  const unsubscribeNet = NetInfo.addEventListener((state) => {
    if (state.isConnected && state.isInternetReachable !== false) void outbox.flush();
  });
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active') void outbox.flush();
  });
  return () => {
    unsubscribeNet();
    appState.remove();
  };
}

/** Queued entries, kept up to date. `waiting` are retried; `failed` were refused for good. */
export function useOutboxItems(): { waiting: OutboxItem[]; failed: OutboxItem[] } {
  const [items, setItems] = useState<OutboxItem[]>([]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void outbox.items().then((next) => {
        if (active) setItems(next);
      });
    };
    refresh();
    const unsubscribe = outbox.subscribe(refresh);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return {
    waiting: items.filter((i) => !i.failed),
    failed: items.filter((i) => i.failed),
  };
}
