// attachment-url: opens one client attachment (Liitetiedostot in the client menu).
//
// Auth: user JWT (verify_jwt = true). Nobody can read the `client-attachments` bucket
// directly, so this is the only way to a file:
//   1. open_client_attachment runs AS THE USER: it checks that the user may look at the
//      client today and writes 'open_attachment' to the access log. A refusal stops here.
//   2. Only then the admin client signs a URL for that one file, valid for 60 seconds.
//
// The response carries the signed path without the host. Inside the local stack the
// function sees the API gateway under an internal name the phone cannot reach, so the
// app puts its own Supabase URL in front.
import { withSupabase } from 'npm:@supabase/server@1.9.2';
import { isUuid, json, readJsonObject, statusForDbError } from '../_shared/http.ts';

const BUCKET = 'client-attachments';
const EXPIRES_IN = 60;

interface OpenResult {
  object_path: string;
  file_name: string;
  mime_type: string;
}

Deno.serve(
  withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

    const body = await readJsonObject(req);
    const attachmentId = body?.attachment_id;
    if (!isUuid(attachmentId)) {
      return json({ error: 'attachment_id (uuid) is required' }, 422);
    }

    const { data, error } = await ctx.supabase.rpc('open_client_attachment', {
      p_attachment_id: attachmentId,
    });
    if (error) {
      return json({ error: error.message, code: error.code }, statusForDbError(error.code));
    }
    const file = data as OpenResult;

    const signed = await ctx.supabaseAdmin.storage
      .from(BUCKET)
      .createSignedUrl(file.object_path, EXPIRES_IN);
    if (signed.error || !signed.data) {
      console.error('attachment-url: signing failed', signed.error?.message);
      return json({ error: 'file_not_available' }, 404);
    }

    const url = new URL(signed.data.signedUrl);
    return json({
      path: `${url.pathname}${url.search}`,
      expires_in: EXPIRES_IN,
      file_name: file.file_name,
      mime_type: file.mime_type,
    });
  }),
);
