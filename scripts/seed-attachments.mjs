// Demo attachments for the LOCAL stack: a few fictional one-page PDFs in the private
// `client-attachments` bucket, and their rows in public.client_attachments.
//
// seed.sql cannot upload files, so `npm run db:reset` and `npm run db:start` run this after
// the database is ready. It is safe to run again: files are overwritten and rows that
// already exist are left alone. The secret key comes from `supabase status`, never from a
// committed file.
//
// EVERYTHING HERE IS FICTIONAL.
import { createClient } from '@supabase/supabase-js';
import { localStatus } from './lib/local-stack.mjs';

const BUCKET = 'client-attachments';
const ORG_A = '10000000-0000-4000-a000-000000000001';
const MIKAEL = '30000000-0000-4000-a000-000000000002';
const AINO = '30000000-0000-4000-a000-000000000001';

const ATTACHMENTS = [
  {
    id: '90000000-0000-4000-a000-000000000001',
    clientId: '50000000-0000-4000-a000-000000000001',
    uploadedBy: MIKAEL,
    daysAgo: 12,
    title: 'Hoitoneuvottelun muistio',
    fileName: 'hoitoneuvottelu.pdf',
    lines: [
      'Hoitoneuvottelun muistio (demo)',
      '',
      'Asiakas: Helmi Saarinen (keksitty henkilö)',
      'Läsnä: Helmi, tytär, tiiminvetäjä Mikael Lahtinen',
      '',
      'Sovittiin:',
      '- Suihkuapu keskiviikkoisin iltakäynnillä.',
      '- Punnitus maanantaisin, tulos kirjaukseen.',
      '- Huimauksesta ilmoitetaan esihenkilölle.',
      '- Seuraava hoitoneuvottelu kuuden viikon kuluttua.',
      '',
      'Kaikki tiedot ovat keksittyjä. Älä tallenna oikeita asiakastietoja.',
    ],
  },
  {
    id: '90000000-0000-4000-a000-000000000002',
    clientId: '50000000-0000-4000-a000-000000000001',
    uploadedBy: MIKAEL,
    daysAgo: 40,
    title: 'Matalan verensokerin ensiapuohje',
    fileName: 'matala-verensokeri.pdf',
    lines: [
      'Matalan verensokerin ensiapu (demo-ohje)',
      '',
      '1. Jos asiakas on sekava, hikinen tai vapisee, mittaa verensokeri.',
      '2. Anna lasillinen mehua, jos asiakas pystyy nielemään.',
      '3. Mittaa uudelleen 15 minuutin kuluttua.',
      '4. Jos asiakas ei herää tai pysty nielemään, soita 112.',
      '5. Kirjaa tapahtuma ja ilmoita esihenkilölle.',
      '',
      'Demo-ohje keksitylle asiakkaalle, ei hoito-ohje.',
    ],
  },
  {
    id: '90000000-0000-4000-a000-000000000003',
    clientId: '50000000-0000-4000-a000-000000000002',
    uploadedBy: AINO,
    daysAgo: 30,
    title: 'Kulkuohje ja avainsäilö',
    fileName: 'kulkuohje.pdf',
    lines: [
      'Kulkuohje (demo)',
      '',
      'Asiakas: Veikko Rantanen (keksitty henkilö)',
      '',
      '- Pysäköi pihatien päähän, ei talon eteen.',
      '- Avainsäilö on oven oikealla puolella.',
      '- Koputa ja odota hetki ennen sisään menoa.',
      '- Kuulolaite on yleensä keittiön pöydällä.',
    ],
  },
];

/** A minimal one-page PDF (Helvetica, WinAnsiEncoding, so ä and ö work). */
function onePagePdf(lines) {
  const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const text = ['BT', '/F1 18 Tf', '56 780 Td', `(${esc(lines[0])}) Tj`, '/F1 12 Tf'];
  for (const line of lines.slice(1)) text.push('0 -20 Td', `(${esc(line)}) Tj`);
  text.push('ET');
  const stream = text.join('\n');

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] ' +
      '/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`,
  ];

  let body = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((object, i) => {
    offsets.push(Buffer.byteLength(body, 'latin1'));
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(body, 'latin1');
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

try {
  const status = localStatus();
  const db = createClient(status.API_URL, status.SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  for (const a of ATTACHMENTS) {
    const file = onePagePdf(a.lines);
    const upload = await db.storage
      .from(BUCKET)
      .upload(`${a.clientId}/${a.id}`, file, { contentType: 'application/pdf', upsert: true });
    if (upload.error) throw new Error(`Uploading ${a.fileName} failed: ${upload.error.message}`);

    const row = await db.from('client_attachments').upsert(
      {
        id: a.id,
        org_id: ORG_A,
        client_id: a.clientId,
        title: a.title,
        file_name: a.fileName,
        mime_type: 'application/pdf',
        size_bytes: file.length,
        uploaded_by: a.uploadedBy,
        created_at: new Date(Date.now() - a.daysAgo * 24 * 3600_000).toISOString(),
      },
      { onConflict: 'id', ignoreDuplicates: true },
    );
    if (row.error) throw new Error(`Saving ${a.fileName} failed: ${row.error.message}`);
  }
  console.log(`Demo attachments ready: ${ATTACHMENTS.length} fictional PDFs.`);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
