/** Fixed ids from supabase/seed.sql. */
export const ORG_A = '10000000-0000-4000-a000-000000000001';
export const ORG_B = '10000000-0000-4000-a000-000000000002';

export const TEAM_EAST = '20000000-0000-4000-a000-000000000001';
export const TEAM_WEST = '20000000-0000-4000-a000-000000000002';
export const TEAM_B = '20000000-0000-4000-a000-000000000003';

export const CLIENT = {
  helmi: '50000000-0000-4000-a000-000000000001', // East
  veikko: '50000000-0000-4000-a000-000000000002', // East
  aune: '50000000-0000-4000-a000-000000000003', // East
  sirkka: '50000000-0000-4000-a000-000000000009', // West
  reino: '50000000-0000-4000-a000-000000000010', // West
  elsa: '50000000-0000-4000-a000-000000000011', // West
  paavo: '50000000-0000-4000-a000-000000000012', // West
  bertta: '50000000-0000-4000-a000-000000000101', // org B
} as const;

export const PLAN = {
  helmiMorning: '60000000-0000-4000-a000-000000000001', // 07:30-08:15 every day
} as const;

/** Every fictional client name in the seed. No push payload may ever contain one of these. */
export const CLIENT_NAMES = [
  'Helmi Saarinen',
  'Veikko Rantanen',
  'Aune Lehtonen',
  'Eino Salminen',
  'Martta Heinonen',
  'Tauno Laine',
  'Kerttu Jokinen',
  'Olavi Turunen',
  'Sirkka Karjalainen',
  'Reino Ahonen',
  'Elsa Väisänen',
  'Paavo Hiltunen',
  'Bertta Esimerkki',
] as const;
