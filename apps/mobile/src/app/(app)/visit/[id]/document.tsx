import * as Crypto from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { DOCUMENTATION_MAX_LENGTH, validateDocumentationBody } from '@kotiohjaus/shared';
import type { VisitTask } from '@kotiohjaus/shared';
import { Button, Card, LoadingScreen, Notice, SectionTitle, colors, styles } from '@/components/ui';
import { fi } from '@/lib/fi';
import { deleteDraft, loadDraft, outbox, saveDraft } from '@/lib/outbox';
import { loadVisit } from '@/lib/visits';

const DRAFT_DELAY_MS = 400;

/**
 * Writing the documentation of a visit.
 *  - The draft is saved to the phone on every change, so nothing typed is lost.
 *  - Saving puts the entry in the outbox with a UUID made on the phone and tries to send it.
 *    Without a connection it stays queued and is sent automatically later; the UUID makes
 *    retries safe.
 *  - A saved entry can never be edited. A mistake is corrected with a new entry.
 */
export default function DocumentScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tasks, setTasks] = useState<VisitTask[]>([]);
  const [body, setBody] = useState('');
  const [completed, setCompleted] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [draftSaved, setDraftSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [draft, visit] = await Promise.all([
        loadDraft(id).catch(() => null),
        loadVisit(id).catch(() => null),
      ]);
      if (!active) return;
      if (draft) {
        setBody(draft.body);
        setCompleted(draft.completedTasks);
      }
      setTasks(visit?.tasks ?? []);
      setReady(true);
    })();
    return () => {
      active = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [id]);

  function scheduleDraft(nextBody: string, nextCompleted: string[]) {
    setDraftSaved(false);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void saveDraft(id, { body: nextBody, completedTasks: nextCompleted }).then(() =>
        setDraftSaved(true),
      );
    }, DRAFT_DELAY_MS);
  }

  function changeBody(text: string) {
    setBody(text);
    scheduleDraft(text, completed);
  }

  function toggleTask(taskId: string) {
    const next = completed.includes(taskId)
      ? completed.filter((t) => t !== taskId)
      : [...completed, taskId];
    setCompleted(next);
    scheduleDraft(body, next);
  }

  async function save() {
    const problem = validateDocumentationBody(body);
    if (problem) {
      setError(problem === 'empty' ? fi.document.empty : fi.document.tooLong);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      if (timer.current) clearTimeout(timer.current);
      await outbox.enqueue({
        id: Crypto.randomUUID(),
        visitId: id,
        body: body.trim(),
        completedTasks: completed,
        clientCreatedAt: new Date().toISOString(),
      });
      // The entry is now safely queued, so the draft is no longer needed.
      await deleteDraft(id);
      const result = await outbox.flush();

      const text =
        result.failed > 0
          ? fi.document.refused
          : result.waiting > 0
            ? fi.document.queued
            : fi.document.saved;
      Alert.alert(fi.document.title, text, [{ text: 'OK', onPress: () => router.back() }]);
    } catch {
      setError(fi.genericError);
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return <LoadingScreen />;

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>{fi.document.bodyLabel}</Text>
        <TextInput
          accessibilityLabel={fi.document.bodyLabel}
          value={body}
          onChangeText={changeBody}
          placeholder={fi.document.bodyPlaceholder}
          multiline
          maxLength={DOCUMENTATION_MAX_LENGTH}
          textAlignVertical="top"
          style={[styles.input, { minHeight: 180 }]}
        />
        <Text style={styles.muted}>{draftSaved ? fi.document.draftSaved : ' '}</Text>

        {tasks.length > 0 && (
          <Card>
            <SectionTitle>{fi.document.tasks}</SectionTitle>
            {tasks.map((task) => {
              const checked = completed.includes(task.id);
              return (
                <Pressable
                  key={task.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  onPress={() => toggleTask(task.id)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}
                >
                  <View
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 6,
                      borderWidth: 2,
                      borderColor: checked ? colors.primary : colors.border,
                      backgroundColor: checked ? colors.primary : colors.surface,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {checked && (
                      <Text style={{ color: colors.onPrimary, fontWeight: '700' }}>✓</Text>
                    )}
                  </View>
                  <Text style={[styles.body, { flex: 1 }]}>{task.label}</Text>
                </Pressable>
              );
            })}
          </Card>
        )}

        {error && <Notice tone="error">{error}</Notice>}
        <Button label={fi.document.save} onPress={() => void save()} busy={busy} large />
        <Text style={styles.muted}>{fi.document.immutableNote}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
