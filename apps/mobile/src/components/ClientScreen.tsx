// The frame of every client-menu page: pull-to-refresh, and the loading, closed and error
// states, so each page only renders its own data.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, Text } from 'react-native';
import { Button, LoadingScreen, Notice, styles } from '@/components/ui';
import { fi } from '@/lib/fi';
import type { LoadState } from '@/lib/useClientData';

interface ClientScreenProps<T> {
  state: LoadState<T>;
  refresh: () => Promise<void>;
  intro?: string;
  children: (data: T) => ReactNode;
}

export function ClientScreen<T>({ state, refresh, intro, children }: ClientScreenProps<T>) {
  const [refreshing, setRefreshing] = useState(false);

  if (state.kind === 'loading') return <LoadingScreen />;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await refresh();
            setRefreshing(false);
          }}
        />
      }
    >
      {state.kind === 'closed' && <Notice tone="warning">{fi.client.closed}</Notice>}
      {state.kind === 'error' && (
        <>
          <Notice tone="error">{fi.networkError}</Notice>
          <Button label={fi.retry} variant="secondary" onPress={() => void refresh()} />
        </>
      )}
      {state.kind === 'ready' && (
        <>
          {intro && <Text style={styles.muted}>{intro}</Text>}
          {children(state.data)}
          <Text style={[styles.muted, { marginTop: 8 }]}>{fi.client.loggedNote}</Text>
        </>
      )}
    </ScrollView>
  );
}
