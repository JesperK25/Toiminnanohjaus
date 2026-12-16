import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Text } from 'react-native';
import { formatDateTimeFi, formatFileSize } from '@kotiohjaus/shared';
import { ClientScreen } from '@/components/ClientScreen';
import { Button, Card, Notice, SectionTitle, styles } from '@/components/ui';
import { loadClientAttachments, openAttachmentUrl } from '@/lib/client';
import { fi } from '@/lib/fi';
import { useClientData } from '@/lib/useClientData';

/**
 * Liitetiedostot. The list is one logged read; opening a file is another: the
 * attachment-url function checks access, logs it and returns a link valid for 60 seconds,
 * which the phone opens in the browser or PDF viewer.
 */
export default function ClientAttachmentsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, refresh } = useClientData(useCallback(() => loadClientAttachments(id), [id]));
  const [opening, setOpening] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  async function open(attachmentId: string) {
    setOpening(attachmentId);
    setFailed(false);
    try {
      await Linking.openURL(await openAttachmentUrl(attachmentId));
    } catch {
      setFailed(true);
    } finally {
      setOpening(null);
    }
  }

  return (
    <ClientScreen state={state} refresh={refresh} intro={fi.client.attachmentHint}>
      {(list) =>
        list.length === 0 ? (
          <Text style={styles.body}>{fi.client.attachmentsEmpty}</Text>
        ) : (
          <>
            {failed && <Notice tone="error">{fi.client.attachmentError}</Notice>}
            {list.map((a) => (
              <Card key={a.id}>
                <SectionTitle>{a.title}</SectionTitle>
                <Text style={styles.muted}>
                  {a.file_name} · {formatFileSize(a.size_bytes)}
                </Text>
                <Text style={styles.muted}>
                  {a.uploaded_by_name} · {formatDateTimeFi(a.created_at)}
                </Text>
                <Button
                  label={opening === a.id ? fi.client.attachmentOpening : fi.client.attachmentOpen}
                  variant="secondary"
                  busy={opening === a.id}
                  disabled={opening !== null}
                  onPress={() => void open(a.id)}
                  style={{ marginTop: 6 }}
                />
              </Card>
            ))}
          </>
        )
      }
    </ClientScreen>
  );
}
