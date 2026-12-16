// "Muistilaput": short notes about a client, shown as paper notes with author and time.
import { StyleSheet, Text, View } from 'react-native';
import { formatDateTimeFi } from '@kotiohjaus/shared';
import type { ClientNote } from '@/lib/client';

const paper = {
  background: '#fde4c4',
  fold: '#f5c38f',
  text: '#3b2410',
  meta: '#6b4a2b',
} as const;

export function NoteCard({ note }: { note: ClientNote }) {
  return (
    <View style={local.note}>
      <View style={local.fold} />
      <Text style={local.body}>{note.body}</Text>
      <Text style={local.meta}>
        {note.authorName} · {formatDateTimeFi(note.createdAt)}
      </Text>
    </View>
  );
}

export function NoteList({ notes, empty }: { notes: readonly ClientNote[]; empty: string }) {
  if (notes.length === 0) return <Text style={local.empty}>{empty}</Text>;
  return (
    <View style={{ gap: 10 }}>
      {notes.map((note) => (
        <NoteCard key={note.id} note={note} />
      ))}
    </View>
  );
}

const local = StyleSheet.create({
  note: {
    backgroundColor: paper.background,
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 10,
    gap: 8,
    overflow: 'hidden',
  },
  fold: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 18,
    height: 18,
    backgroundColor: paper.fold,
    borderBottomLeftRadius: 6,
  },
  body: { fontSize: 16, lineHeight: 22, color: paper.text, paddingRight: 12 },
  meta: { fontSize: 13, color: paper.meta, alignSelf: 'flex-end' },
  empty: { fontSize: 15, color: '#475569' },
});
