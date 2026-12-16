import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

export type LoadState<T> =
  | { kind: 'loading' }
  /** The database refused: no published visit to this client today. */
  | { kind: 'closed' }
  | { kind: 'error' }
  | { kind: 'ready'; data: T };

/**
 * Loads one section of the client menu when the screen comes into view. A loader returns
 * null when access is refused. Every load is a logged read, so this loads on focus and on
 * pull-to-refresh only, never in the background.
 */
export function useClientData<T>(load: () => Promise<T | null>) {
  const [state, setState] = useState<LoadState<T>>({ kind: 'loading' });

  const refresh = useCallback(async () => {
    try {
      const data = await load();
      setState(data === null ? { kind: 'closed' } : { kind: 'ready', data });
    } catch {
      setState((current) => (current.kind === 'ready' ? current : { kind: 'error' }));
    }
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  return { state, refresh };
}
