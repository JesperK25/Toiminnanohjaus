import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, RefreshControl, Text } from 'react-native';
import { formatDateTimeFi } from '@kotiohjaus/shared';
import { Card, Notice, styles } from '@/components/ui';
import { fi } from '@/lib/fi';
import { supabase } from '@/lib/supabase';

interface Announcement {
  id: string;
  body: string;
  created_at: string;
}

/** Announcements for the employee's team and for the whole organisation (RLS decides). */
export default function AnnouncementsScreen() {
  const [items, setItems] = useState<Announcement[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    const { data, error: queryError } = await supabase
      .from('announcements')
      .select('id, body, created_at')
      .order('created_at', { ascending: false })
      .limit(50);
    if (queryError) {
      setError(fi.networkError);
      return;
    }
    setError(null);
    setItems(data ?? []);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      data={items ?? []}
      keyExtractor={(a) => a.id}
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
      ListHeaderComponent={error ? <Notice tone="error">{error}</Notice> : undefined}
      ListEmptyComponent={
        <Text style={styles.muted}>{items ? fi.announcements.none : fi.loading}</Text>
      }
      renderItem={({ item }) => (
        <Card>
          <Text style={styles.muted}>{formatDateTimeFi(item.created_at)}</Text>
          <Text style={styles.body}>{item.body}</Text>
        </Card>
      )}
    />
  );
}
