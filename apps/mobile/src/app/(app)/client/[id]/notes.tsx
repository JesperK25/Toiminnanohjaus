import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { errorCodeOf } from '@kotiohjaus/shared';
import { ClientScreen } from '@/components/ClientScreen';
import { NoteList } from '@/components/NoteList';
import { Button, Card, Notice, SectionTitle, styles } from '@/components/ui';
import { addClientNote, loadClientNotes } from '@/lib/client';
import { fi } from '@/lib/fi';
import { useClientData } from '@/lib/useClientData';

const MAX_LENGTH = 500;

/**
 * Muistilaput: short notes about the client. Anyone who may open the client can add one.
 * Notes are never edited; a supervisor archives the ones that are out of date. Adding a
 * note needs a connection (it is not queued like documentation).
 */
export default function ClientNotesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, refresh } = useClientData(useCallback(() => loadClientNotes(id), [id]));
  const [body, setBody] = useState('');
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const text = body.trim();
    if (text === '') {
      setMessage({ tone: 'error', text: fi.client.noteEmpty });
      return;
    }
    if (text.length > MAX_LENGTH) {
      setMessage({ tone: 'error', text: fi.client.noteTooLong });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await addClientNote(id, text);
      setBody('');
      setMessage({ tone: 'success', text: fi.client.noteSaved });
      await refresh();
    } catch (error) {
      setMessage({
        tone: 'error',
        text: errorCodeOf(error) === 'KO422' ? fi.client.noteTooLong : fi.networkError,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <ClientScreen state={state} refresh={refresh}>
      {(notes) => (
        <>
          <Card>
            <SectionTitle>{fi.visit.addNote}</SectionTitle>
            <TextInput
              accessibilityLabel={fi.visit.addNote}
              value={body}
              onChangeText={setBody}
              placeholder={fi.client.notePlaceholder}
              multiline
              maxLength={MAX_LENGTH}
              textAlignVertical="top"
              style={[styles.input, { minHeight: 96 }]}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
              <Text style={styles.muted}>
                {body.trim().length}/{MAX_LENGTH}
              </Text>
            </View>
            {message && <Notice tone={message.tone}>{message.text}</Notice>}
            <Button label={fi.client.noteSave} onPress={() => void save()} busy={busy} />
            <Text style={styles.muted}>{fi.client.noteHint}</Text>
          </Card>

          <NoteList notes={notes} empty={fi.client.notesEmpty} />
        </>
      )}
    </ClientScreen>
  );
}
