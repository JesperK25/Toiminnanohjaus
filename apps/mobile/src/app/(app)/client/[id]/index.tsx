import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, heroColors as hero, styles } from '@/components/ui';
import { initials } from '@/lib/daySummary';
import { fi } from '@/lib/fi';

type Section = 'basics' | 'calendar' | 'journal' | 'notes' | 'incidents';

const SECTIONS: Section[] = ['basics', 'calendar', 'journal', 'notes', 'incidents'];

// Phase 2: these need their own data and an editing view for supervisors.
const COMING: (keyof typeof fi.client.menu)[] = ['carePlan', 'medications', 'risks', 'attachments'];

/**
 * The client menu, opened from the client's name on the visit screen. The menu itself
 * loads nothing; each page is a separate, logged read, so opening the menu does not count
 * as looking at the client's journal or notes.
 */
export default function ClientMenuScreen() {
  const router = useRouter();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const clientName = name && name !== '' ? name : fi.client.title;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={local.header}>
        <View style={local.avatar}>
          <Text style={local.avatarText}>{name ? initials(name) : '–'}</Text>
        </View>
        <Text accessibilityRole="header" style={local.name}>
          {clientName}
        </Text>
      </View>

      <View style={local.list}>
        {SECTIONS.map((section, index) => (
          <Pressable
            key={section}
            accessibilityRole="button"
            accessibilityLabel={`${fi.client.menu[section]}. ${fi.client.menuHint[section]}`}
            onPress={() => router.push({ pathname: `/client/[id]/${section}`, params: { id } })}
            style={({ pressed }) => [
              local.row,
              index > 0 && local.rowBorder,
              pressed && { backgroundColor: '#eef2ff' },
            ]}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={local.rowTitle}>{fi.client.menu[section]}</Text>
              <Text style={local.rowHint}>{fi.client.menuHint[section]}</Text>
            </View>
            <Text style={local.chevron}>›</Text>
          </Pressable>
        ))}
      </View>

      <Text style={local.groupTitle}>{fi.client.comingSoon}</Text>
      <View style={local.list}>
        {COMING.map((section, index) => (
          <View
            key={section}
            accessible
            accessibilityLabel={`${fi.client.menu[section]}, ${fi.client.comingSoon}`}
            style={[local.row, index > 0 && local.rowBorder, { opacity: 0.55 }]}
          >
            <Text style={[local.rowTitle, { flex: 1 }]}>{fi.client.menu[section]}</Text>
            <Text style={local.soon}>{fi.client.comingSoon}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const local = StyleSheet.create({
  header: { alignItems: 'center', gap: 10, paddingVertical: 8 },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: hero.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 26, fontWeight: '800', color: hero.text },
  name: { fontSize: 24, fontWeight: '800', color: colors.text, textAlign: 'center' },
  list: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 64,
  },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  rowHint: { fontSize: 14, color: colors.muted },
  chevron: { fontSize: 30, color: colors.primary, fontWeight: '600' },
  groupTitle: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.muted,
    marginTop: 8,
  },
  soon: { fontSize: 14, color: colors.muted, fontWeight: '600' },
});
