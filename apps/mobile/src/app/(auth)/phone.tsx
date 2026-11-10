import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { normalizePhone } from '@kotiohjaus/shared';
import { Button, Notice, styles } from '@/components/ui';
import { fi } from '@/lib/fi';
import { supabase } from '@/lib/supabase';

/** Step 1 of phone OTP sign-in: ask for the number and request a code. */
export default function PhoneScreen() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function sendCode() {
    const normalised = normalizePhone(phone);
    if (!normalised) {
      setError(fi.login.invalidPhone);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // shouldCreateUser: false - accounts are created by an administrator, never by sign-in.
      const { error: otpError } = await supabase.auth.signInWithOtp({
        phone: normalised,
        options: { shouldCreateUser: false },
      });
      if (otpError) {
        setError(otpError.status && otpError.status < 500 ? fi.login.notAllowed : fi.networkError);
        return;
      }
      router.push({ pathname: '/verify', params: { phone: normalised } });
    } catch {
      setError(fi.networkError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[styles.content, { paddingTop: 48 }]}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.muted}>{fi.appName}</Text>
          <Text accessibilityRole="header" style={styles.title}>
            {fi.login.title}
          </Text>
          <Text style={styles.body}>{fi.login.intro}</Text>

          <Text style={[styles.label, { marginTop: 12 }]}>{fi.login.phoneLabel}</Text>
          <TextInput
            accessibilityLabel={fi.login.phoneLabel}
            value={phone}
            onChangeText={setPhone}
            placeholder={fi.login.phonePlaceholder}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            returnKeyType="send"
            onSubmitEditing={sendCode}
            style={styles.input}
          />

          {error && <Notice tone="error">{error}</Notice>}
          <Button label={fi.login.sendCode} onPress={sendCode} busy={busy} large />
          <Notice tone="warning">{fi.login.demoHint}</Notice>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
