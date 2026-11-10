import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
} from 'react-native';
import { INCIDENT_MESSAGE_MAX_LENGTH, validateIncidentMessage } from '@kotiohjaus/shared';
import type { IncidentType } from '@kotiohjaus/shared';
import { Button, Notice, colors, styles } from '@/components/ui';
import { fi } from '@/lib/fi';
import { supabase } from '@/lib/supabase';

const TYPES: IncidentType[] = ['no_answer', 'need_help', 'other'];

/**
 * Reporting an incident for the current visit. The database trigger alerts the team's
 * supervisors by web push straight away. Unlike documentation, an incident is not queued
 * offline: the employee must know at once whether the supervisor was reached.
 */
export default function IncidentScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [type, setType] = useState<IncidentType | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    if (!type) {
      setError(fi.incident.chooseType);
      return;
    }
    if (validateIncidentMessage(message)) {
      setError(fi.incident.tooLong);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error: rpcError } = await supabase.rpc('report_incident', {
        p_visit_id: id,
        p_type: type,
        p_message: message.trim() || undefined,
      });
      if (rpcError) {
        setError(rpcError.code ? fi.genericError : fi.networkError);
        return;
      }
      Alert.alert(fi.incident.title, fi.incident.sent, [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch {
      setError(fi.networkError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.body}>{fi.incident.intro}</Text>

        {TYPES.map((option) => {
          const selected = type === option;
          return (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => setType(option)}
              style={{
                minHeight: 64,
                borderRadius: 12,
                borderWidth: 2,
                borderColor: selected ? colors.primary : colors.border,
                backgroundColor: selected ? '#eef2ff' : colors.surface,
                paddingHorizontal: 16,
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontSize: 18, fontWeight: '600', color: colors.text }}>
                {selected ? '● ' : '○ '}
                {fi.incident.type[option]}
              </Text>
            </Pressable>
          );
        })}

        <Text style={[styles.label, { marginTop: 8 }]}>{fi.incident.messageLabel}</Text>
        <TextInput
          accessibilityLabel={fi.incident.messageLabel}
          value={message}
          onChangeText={setMessage}
          multiline
          maxLength={INCIDENT_MESSAGE_MAX_LENGTH}
          textAlignVertical="top"
          style={[styles.input, { minHeight: 100 }]}
        />

        {error && <Notice tone="error">{error}</Notice>}
        <Button label={fi.incident.send} onPress={() => void send()} busy={busy} large />
        <Notice tone="warning">{fi.incident.emergency}</Notice>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
