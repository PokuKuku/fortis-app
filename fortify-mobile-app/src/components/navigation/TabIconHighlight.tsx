import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { create } from 'zustand';
import { useTheme } from '@/src/contexts/ThemeContext';
import { scale } from '@/src/utils/responsive';

export type PrimaryTabRoute = 'history' | 'insights' | 'index' | 'profile';

const PRESS_FEEDBACK_MS = 240;

// Kept outside the tab layout on purpose: re-rendering the layout during a tab change makes
// React Navigation restart the transition, which cuts the animation short.
const usePressedTab = create<{ tab: PrimaryTabRoute | null }>(() => ({ tab: null }));
let clearTimer: ReturnType<typeof setTimeout> | null = null;

/** Highlights a tab as soon as it is pressed, before its screen is focused. */
export function showTabPressFeedback(tab: PrimaryTabRoute) {
  if (clearTimer) clearTimeout(clearTimer);
  usePressedTab.setState({ tab });
  clearTimer = setTimeout(() => {
    clearTimer = null;
    usePressedTab.setState({ tab: null });
  }, PRESS_FEEDBACK_MS);
}

type TabIconHighlightProps = {
  tab: PrimaryTabRoute;
  focused: boolean;
  children: ReactNode;
};

export function TabIconHighlight({ tab, focused, children }: TabIconHighlightProps) {
  const { colors } = useTheme();
  const isPressed = usePressedTab((state) => state.tab === tab);

  return (
    <View style={[styles.container, (focused || isPressed) && { backgroundColor: colors.accentOverlay }]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: scale(6),
    borderRadius: scale(10),
    alignItems: 'center',
    justifyContent: 'center',
  },
});
