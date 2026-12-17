import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Written by globalSetup, read by the test files (they run in a different context). */
export const CONTEXT_FILE = join(tmpdir(), 'kotiohjaus-integration-context.json');

/** Demo users from supabase/seed.sql. Every number uses the fixed test code. */
export const TEST_OTP = '123456';
export const USER_PHONES = {
  aino: '+447700900001', // supervisor, org A, all teams
  mikael: '+447700900002', // supervisor, org A, Itäinen tiimi
  elina: '+447700900003', // employee, org A, Itäinen tiimi
  juho: '+447700900004', // employee, org A, Itäinen tiimi
  sanna: '+447700900005', // employee, org A, Itäinen tiimi
  timo: '+447700900006', // employee, org A, Läntinen tiimi
  laura: '+447700900007', // employee, org A, Läntinen tiimi
  bSupervisor: '+447700900101', // supervisor, org B
  bEmployee: '+447700900102', // employee, org B
} as const;

export type UserName = keyof typeof USER_PHONES;

export interface TestContext {
  apiUrl: string;
  functionsUrl: string;
  dbUrl: string;
  publishableKey: string;
  secretKey: string;
  mockUrl: string;
  /** The DemoShift mock (scripts/lib/mock-roster-server.cjs). */
  rosterUrl: string;
  sessions: Record<UserName, { accessToken: string; userId: string }>;
}

let cached: TestContext | null = null;

export function ctx(): TestContext {
  if (!cached) cached = JSON.parse(readFileSync(CONTEXT_FILE, 'utf8')) as TestContext;
  return cached;
}
