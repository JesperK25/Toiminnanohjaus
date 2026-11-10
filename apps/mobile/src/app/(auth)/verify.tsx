import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { isValidOtp } from '@kotiohjaus/shared';
import { Button, Notice, styles } from '@/components/ui';
import { fi } from '@/lib/fi';
import { supabase } from '@/lib/supabase';

/** Step 2 of phone OTP sign-in: verify the code. The session listener takes over from there. */
export default function VerifyScreen() {
  const router = useRouter();
  const { phone } = useLocalSearchParams<{ phone: string }>();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function verify() {
    if (!isValidOtp(code)) {
      setError(fi.login.invalidCode);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        phone: phone ?? '',
        token: code,
        type: 'sms',
      });
      if (verifyError) setError(fi.login.wrongCode);
      // On success onAuthStateChange fires and the (auth) layout redirects to the app.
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
          <Text accessibilityRole="header" style={styles.title}>
            {fi.login.title}
          </Text>
          <Text style={styles.body}>{fi.login.codeSentTo(phone ?? '')}</Text>

          <Text style={[styles.label, { marginTop: 12 }]}>{fi.login.codeLabel}</Text>
          <TextInput
            accessibilityLabel={fi.login.codeLabel}
            value={code}
            onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            autoComplete="sms-otp"
            textContentType="oneTimeCode"
            maxLength={6}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={verify}
            style={[styles.input, { fontSize: 24, letterSpacing: 6 }]}
          />

          {error && <Notice tone="error">{error}</Notice>}
          <Button label={fi.login.verify} onPress={verify} busy={busy} large />
          <Button label={fi.login.changeNumber} onPress={() => router.back()} variant="secondary" />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
