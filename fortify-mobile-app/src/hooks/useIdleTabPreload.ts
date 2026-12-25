import { useEffect } from 'react';
import { InteractionManager } from 'react-native';
import { useRouter } from 'expo-router';

const TABS_TO_PRELOAD = ['/(tabs)/history', '/(tabs)/insights', '/(tabs)/profile'] as const;
const FIRST_PRELOAD_DELAY_MS = 1_500;
const PRELOAD_GAP_MS = 600;

/**
 * Mounts the other tabs one at a time while the app is idle, so the first visit to a tab
 * doesn't have to build the whole screen during the transition.
 */
export function useIdleTabPreload(enabled: boolean) {
  const router = useRouter();

  useEffect(() => {
    if (!enabled) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    let task: { cancel: () => void } | null = null;

    const preloadFrom = (index: number, delayMs: number) => {
      if (index >= TABS_TO_PRELOAD.length) return;
      timer = setTimeout(() => {
        task = InteractionManager.runAfterInteractions(() => {
          router.prefetch(TABS_TO_PRELOAD[index]);
          preloadFrom(index + 1, PRELOAD_GAP_MS);
        });
      }, delayMs);
    };

    preloadFrom(0, FIRST_PRELOAD_DELAY_MS);

    return () => {
      if (timer) clearTimeout(timer);
      task?.cancel();
    };
  }, [enabled, router]);
}
