import { Tabs, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  Animated,
  DeviceEventEmitter,
  Easing,
  useWindowDimensions,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { CalendarDaysIcon, Squares2X2Icon, UserIcon, SparklesIcon, ChartBarIcon } from 'react-native-heroicons/outline';
import { DumbbellIcon } from '../../src/components/icons/DumbbellIcon';
import { GlassButton } from '../../components/GlassButton';
import { useAIStore } from '../../src/store/aiStore';
import { useTheme } from '@/src/contexts/ThemeContext';
import { TabIconHighlight, showTabPressFeedback, type PrimaryTabRoute } from '@/src/components/navigation/TabIconHighlight';
import { CustomExerciseFormModal } from '@/src/components/exercise/CustomExerciseFormModal';
import { useIdleTabPreload } from '@/src/hooks/useIdleTabPreload';
import { TourAnchor } from '@/src/components/tour/TourAnchor';
import {
  TOUR_ANCHOR_IDS,
  TOUR_BACK_WORKOUT_EXERCISES,
  TOUR_BACK_WORKOUT_ID,
  TOUR_BACK_WORKOUT_TEMPLATE_ID,
} from '@/src/constants/inAppTour';
import { scale, moderateScale } from '@/src/utils/responsive';
import { useAuth } from '@/src/contexts/AuthContext';
import { useInAppTour } from '@/src/contexts/InAppTourContext';
import { useWorkoutStore } from '@/src/store/workoutStore';
import { useProgramsStore } from '@/src/store/programsStore';
import { useProgramProgressStore } from '@/src/store/programProgressStore';
import { useStartPresetStore, type StartPreset } from '@/src/store/startPresetStore';
import { StartButtonConfigModal } from '@/src/components/workout/modals/StartButtonConfigModal';
import { FirstWorkoutStreakModal } from '@/src/components/workout/modals/FirstWorkoutStreakModal';
import { startWorkoutFromStartPreset } from '@/src/services/startWorkoutFromPreset';
import { triggerImmediateNavigationHaptic } from '@/src/components/haptics/navigationHaptics';
import { useFinishOnboarding } from '@/src/hooks/useFinishOnboarding';
import { usePendingOnboardingAuthCompletion } from '@/src/utils/onboardingAuthCompletion';
import { getLastAICoachMode } from '@/src/services/aiCoachModePreferenceService';
import { StainlessSteelPattern } from '@/components/StainlessSteelPattern';
import { AnimatedFortifyLogo } from '@/components/AnimatedFortifyLogo';
import {
  completeStartupReveal,
  isStartupRevealComplete,
} from '@/src/utils/startupReveal';
import type { Program } from '@/src/types/workout';

const STARTUP_REVEAL_DURATION_MS = 175;
const TOUR_SIMULATION_TEMPLATE: Program = {
  id: TOUR_BACK_WORKOUT_TEMPLATE_ID,
  name: 'Back Workout',
  description: 'A complete back session with horizontal and vertical pulling.',
  difficulty: 'intermediate',
  goal: 'hypertrophy',
  isPublic: false,
  isDefault: false,
  isAiCreated: true,
  isTemplate: true,
  lastPerformedAt: null,
  createdBy: 'in-app-tour',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  workouts: [{
    id: TOUR_BACK_WORKOUT_ID,
    name: 'Back Workout',
    dayNumber: 1,
    exercises: TOUR_BACK_WORKOUT_EXERCISES.map((exercise, index) => ({
      id: `tour-simulation-exercise-${index + 1}`,
      ...exercise,
      orderIndex: index,
    })),
  }],
};

export default function TabLayout() {
  const router = useRouter();
  const finishOnboarding = useFinishOnboarding();
  const { width: windowWidth } = useWindowDimensions();
  const shouldRunStartupRevealRef = useRef(!isStartupRevealComplete());
  const { colors, isDark } = useTheme();
  const {
    isAuthenticated,
    isDeferredHydrationComplete,
    isLoading,
    needsOnboarding,
    profile,
    profileResolved,
  } = useAuth();
  const {
    isPending: hasPendingOnboardingAuthCompletion,
    isResolved: pendingOnboardingAuthCompletionResolved,
  } = usePendingOnboardingAuthCompletion();
  const { isTourActive, hasTourFinished, activeStepId, advanceStep } = useInAppTour();

  const isWorkoutActive = useWorkoutStore(s => s.isWorkoutActive);
  const startTourWorkoutSimulation = useWorkoutStore(s => s.startTourWorkoutSimulation);
  const showFirstWorkoutStreakModal = useWorkoutStore(s => s.showFirstWorkoutStreakModal);
  const dismissFirstWorkoutStreakModal = useWorkoutStore(s => s.dismissFirstWorkoutStreakModal);
  const programs = useProgramsStore(s => s.programs);
  const fetchPrograms = useProgramsStore(s => s.fetchPrograms);
  const isProgramsLoading = useProgramsStore(s => s.isLoading);
  const loadProgramProgress = useProgramProgressStore(s => s.loadProgress);
  const startPreset = useStartPresetStore(s => s.preset);
  const setStartPreset = useStartPresetStore(s => s.setPreset);
  // Tab bar stays at fixed position
  const tabBarBottom = scale(14);
  const TAB_BAR_HEIGHT = scale(64);
  const TAB_BAR_RADIUS = Math.round(TAB_BAR_HEIGHT / 2);
  const TAB_BAR_PADDING_X = scale(20);
  const TAB_BAR_ITEM_MAX_WIDTH = scale(76);
  const TAB_BAR_LABEL_SIZE = moderateScale(8);
  const TAB_ICON_SIZE = scale(22);
  const CENTER_BUTTON_SIZE = scale(52);
  const CENTER_BUTTON_ICON_SIZE = scale(26);
  const FAB_BUTTON_SIZE = scale(68);
  const FAB_ICON_SIZE = scale(34);
  const TAB_BAR_MAX_WIDTH = scale(420);
  const startupVeilTranslateX = useRef(
    new Animated.Value(shouldRunStartupRevealRef.current ? 0 : -Math.max(1, windowWidth))
  ).current;
  const [showStartupVeil, setShowStartupVeil] = useState(shouldRunStartupRevealRef.current);
  useEffect(() => {
    if (!showStartupVeil) {
      return;
    }

    if (isTourActive) {
      startupVeilTranslateX.stopAnimation();
      startupVeilTranslateX.setValue(-Math.max(1, windowWidth));
      completeStartupReveal();
      setShowStartupVeil(false);
      return;
    }

    const revealFrame = requestAnimationFrame(() => {
      Animated.timing(startupVeilTranslateX, {
        toValue: -Math.max(1, windowWidth),
        duration: STARTUP_REVEAL_DURATION_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          completeStartupReveal();
          setShowStartupVeil(false);
        }
      });
    });

    return () => {
      cancelAnimationFrame(revealFrame);
      startupVeilTranslateX.stopAnimation();
    };
  }, [isTourActive, showStartupVeil, startupVeilTranslateX, windowWidth]);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace('/onboarding/welcome');
    }
  }, [isLoading, isAuthenticated, router]);

  useEffect(() => {
    if (isLoading || !isAuthenticated || !profileResolved) {
      return;
    }
    if (
      pendingOnboardingAuthCompletionResolved &&
      hasPendingOnboardingAuthCompletion
    ) {
      if (profile?.onboarding_completed === true) {
        finishOnboarding();
      } else {
        router.replace({ pathname: '/auth', params: { onboarding: 'complete' } });
      }
      return;
    }
    if (!profile || needsOnboarding) {
      if (!pendingOnboardingAuthCompletionResolved) {
        return;
      }
      router.replace('/onboarding');
    }
  }, [
    finishOnboarding,
    hasPendingOnboardingAuthCompletion,
    isAuthenticated,
    isLoading,
    needsOnboarding,
    pendingOnboardingAuthCompletionResolved,
    profile,
    profileResolved,
    router,
  ]);

  useEffect(() => {
    if (!hasTourFinished || !isDeferredHydrationComplete) return;
    loadProgramProgress();
  }, [hasTourFinished, isDeferredHydrationComplete, loadProgramProgress]);

  // AI Store
  // Select only the boolean this layout needs; the whole AI store changes on every
  // chat keystroke/stream update and would re-render the tab layout each time.
  const hasActiveChat = useAIStore(s => (s.conversation?.messages.length ?? 0) > 0);
  const fabOpacity = useRef(new Animated.Value(1)).current;
  const [detailModalVisible, setDetailModalVisible] = useState(false);
  const [startConfigVisible, setStartConfigVisible] = useState(false);
  const [draftStartPreset, setDraftStartPreset] = useState<StartPreset | null>(null);
  const [isTourStartConfigured, setIsTourStartConfigured] = useState(false);
  const startActionLock = useRef(false);
  const templates = useMemo(
    () => programs.filter((program) => program.isTemplate),
    [programs]
  );
  const programPlans = useMemo(
    () => programs.filter((program) => !program.isTemplate),
    [programs]
  );

  const startPresetLabel = useMemo(() => {
    if (!startPreset) return 'Not set';
    if (startPreset.type === 'blank') return 'Blank workout';
    if (startPreset.type === 'program') {
      return programs.find((program) => program.id === startPreset.programId)?.name ?? 'Program';
    }
    const templateMatch = programs.find((program) =>
      program.isTemplate && (
        program.id === startPreset.templateId ||
        program.workouts.some((workout) => workout.id === startPreset.templateWorkoutId)
      )
    );
    return templateMatch?.name ?? 'Workout template';
  }, [startPreset, programs]);

  const tourQuickStartTemplate = isTourActive ? TOUR_SIMULATION_TEMPLATE : null;
  const startModalTemplates = useMemo(
    () => isTourActive
      ? [TOUR_SIMULATION_TEMPLATE, ...templates.filter((template) => template.id !== TOUR_BACK_WORKOUT_TEMPLATE_ID)]
      : templates,
    [isTourActive, templates]
  );

  const isTourQuickStartPreset = (preset: StartPreset | null) => {
    if (!preset || preset.type !== 'template') return false;

    if (preset.templateId === tourQuickStartTemplate?.id) {
      return true;
    }

    if (!tourQuickStartTemplate || !preset.templateWorkoutId) {
      return false;
    }

    return tourQuickStartTemplate.workouts.some((workout) => workout.id === preset.templateWorkoutId);
  };

  const startButtonColors = startPreset
    ? (colors.buttonGradient as unknown as string[])
    : (colors.contrastGradient as unknown as string[]);

  // Track exercise detail modal visibility to disable FAB interactions
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('exerciseDetailVisible', (visible: boolean) => {
      setDetailModalVisible(!!visible);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!isTourActive) {
      setIsTourStartConfigured(false);
    }
  }, [isTourActive]);

  const handlePrimaryTabPress = (tabName: PrimaryTabRoute) => {
    showTabPressFeedback(tabName);
    triggerImmediateNavigationHaptic();
  };

  const handleAiPress = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const mode = isTourActive && activeStepId === 'ai_chat_open'
      ? 'chat'
      : await getLastAICoachMode();
    router.push({ pathname: '/ai/chat', params: { mode } });
  };

  const openStartConfig = () => {
    if (startConfigVisible || isWorkoutActive) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    setDraftStartPreset(startPreset);
    setStartConfigVisible(true);
    if (!isTourActive && !programs.length) {
      // Let React commit the modal shell before program hydration updates the store.
      requestAnimationFrame(() => {
        void fetchPrograms();
      });
    }
  };

  const startWorkoutFromPreset = async (preset: StartPreset) => {
    if (isWorkoutActive) return;
    if (startActionLock.current) return;
    startActionLock.current = true;

    try {
      const result = await startWorkoutFromStartPreset(preset);
      if (result === 'started') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        router.push('/workout/active');
        return;
      }

      await setStartPreset(null);
      openStartConfig();
    } finally {
      setTimeout(() => {
        startActionLock.current = false;
      }, 500);
    }
  };

  const handleStartPress = async () => {
    if (isWorkoutActive) return;
    if (isTourActive && activeStepId === 'quick_start') {
      openStartConfig();
      return;
    }
    if (isTourActive && activeStepId === 'launch_workout') {
      const didStart = startTourWorkoutSimulation(
        TOUR_SIMULATION_TEMPLATE.name,
        TOUR_BACK_WORKOUT_EXERCISES.map((exercise) => ({ ...exercise })),
      );
      if (didStart) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        router.push('/workout/active');
      }
      return;
    }
    if (!startPreset) {
      openStartConfig();
      return;
    }

    await startWorkoutFromPreset(startPreset);
  };

  const shouldOpenStartConfigOnPressIn = isTourActive && activeStepId === 'launch_workout'
    ? !isTourStartConfigured
    : !startPreset || (isTourActive && activeStepId === 'quick_start');

  const handleStartPressIn = () => {
    if (isWorkoutActive || !shouldOpenStartConfigOnPressIn) return;
    openStartConfig();
  };

  const handleStartLongPress = () => {
    if (isWorkoutActive) return;
    openStartConfig();
  };

  const handleChangeStartPreset = (preset: StartPreset | null) => {
    setDraftStartPreset(preset);
  };

  const handleConfirmStartPreset = async () => {
    let nextPreset = draftStartPreset ?? null;

    if (isTourActive && activeStepId === 'quick_start') {
      if (!isTourQuickStartPreset(nextPreset)) {
        nextPreset = {
          type: 'template',
          templateId: TOUR_BACK_WORKOUT_TEMPLATE_ID,
          templateWorkoutId: TOUR_BACK_WORKOUT_ID,
        };
      }
      setDraftStartPreset(nextPreset);
      setIsTourStartConfigured(true);
      setStartConfigVisible(false);
      advanceStep();
      return;
    }

    await setStartPreset(nextPreset);
    setStartConfigVisible(false);
    if (isTourActive && activeStepId === 'quick_start' && isTourQuickStartPreset(nextPreset)) {
      advanceStep();
    }
  };

  useIdleTabPreload(
    isAuthenticated && hasTourFinished && !isTourActive && isDeferredHydrationComplete && !showStartupVeil
  );

  if (!isLoading && !isAuthenticated) {
    return null;
  }

  return (
    <>
      <Tabs
        detachInactiveScreens
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.tabActive,
          tabBarInactiveTintColor: colors.tabInactive,
          animation: 'shift',
          animationEnabled: true,
          sceneStyle: { backgroundColor: colors.background },
          // Keep inactive screens off the cold-start interaction path. Each tab
          // already owns a themed loading state for its first focused render.
          lazy: true,
          unmountOnBlur: false,
          freezeOnBlur: true,
          tabBarStyle: {
            backgroundColor: isDark ? 'rgba(36, 36, 36, 0.9)' : 'rgba(255, 255, 255, 0.95)',
            borderTopColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)',
            borderTopWidth: 1,
            borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)',
            borderWidth: 1,
            paddingHorizontal: TAB_BAR_PADDING_X,
            paddingVertical: 0,
            height: TAB_BAR_HEIGHT,
            position: 'absolute',
            width: '90%',
            maxWidth: TAB_BAR_MAX_WIDTH,
            marginHorizontal: '5%',
            bottom: tabBarBottom,
            borderRadius: TAB_BAR_RADIUS,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 8 },
            shadowOpacity: isDark ? 0.4 : 0.15,
            shadowRadius: 32,
            elevation: 10,
          },
          tabBarLabelStyle: {
            fontSize: TAB_BAR_LABEL_SIZE,
            fontWeight: '600',
            marginTop: 0,
          },
          tabBarItemStyle: {
            flex: 1,
            gap: 2,
            maxWidth: TAB_BAR_ITEM_MAX_WIDTH,
            paddingTop: moderateScale(6),
          },
        }}
    >
      <Tabs.Screen
        name="history"
        listeners={{
          tabPress: () => {
            handlePrimaryTabPress('history');
          },
        }}
        options={{
          title: 'History',
          tabBarIcon: ({ color, size = 18, focused }) => (
            <TabIconHighlight tab="history" focused={focused}>
              <CalendarDaysIcon color={color} size={TAB_ICON_SIZE} strokeWidth={2} />
            </TabIconHighlight>
          ),
        }}
      />
      <Tabs.Screen
        name="insights"
        listeners={{
          tabPress: () => {
            handlePrimaryTabPress('insights');
          },
        }}
        options={{
          title: 'Insights',
          tabBarIcon: ({ color, size = 18, focused }) => (
            <TourAnchor
              id={TOUR_ANCHOR_IDS.insightsTab}
              onTourPress={() => {
                handlePrimaryTabPress('insights');
                router.navigate('/(tabs)/insights');
              }}
            >
              <TabIconHighlight tab="insights" focused={focused}>
                <ChartBarIcon color={color} size={TAB_ICON_SIZE} strokeWidth={2} />
              </TabIconHighlight>
            </TourAnchor>
          ),
        }}
      />
      <Tabs.Screen
        name="start"
        listeners={{
          tabPress: (e) => {
            e.preventDefault?.();
            handleAiPress();
          },
          tabLongPress: (e) => {
            e.preventDefault?.();
            handleAiPress();
          },
        }}
        options={{
          title: 'Coach',
          tabBarIcon: ({ color, size = 18, focused }) => (
            <View style={styles.centerButtonContainer}>
              <TourAnchor
                id={TOUR_ANCHOR_IDS.aiChatButton}
                onTourPress={() => void handleAiPress()}
              >
                <GlassButton
                  circular
                  size={CENTER_BUTTON_SIZE}
                  shadow={false}
                  style={[
                    styles.centerButton,
                    { borderColor: isDark ? 'rgba(36, 36, 36, 0.9)' : 'rgba(255, 255, 255, 0.95)' },
                  ]}
                  gradientColors={hasActiveChat ? (colors.contrastGradient as unknown as string[]) : undefined}
                  onPress={handleAiPress}
                  onLongPress={handleAiPress}
                >
                  <SparklesIcon color="#fff" size={CENTER_BUTTON_ICON_SIZE} strokeWidth={1.5} />
                </GlassButton>
              </TourAnchor>
            </View>
          ),
          tabBarLabelStyle: {
            fontSize: TAB_BAR_LABEL_SIZE,
            fontWeight: '700',
            marginTop: 0,
            transform: [{ translateY: -moderateScale(2) }],
          },
        }}
      />
      <Tabs.Screen
        name="index"
        listeners={{
          tabPress: () => {
            handlePrimaryTabPress('index');
          },
        }}
        options={{
          title: 'Programs',
          tabBarIcon: ({ color, size = 18, focused }) => (
            <TabIconHighlight tab="index" focused={focused}>
              <Squares2X2Icon color={color} size={TAB_ICON_SIZE} strokeWidth={2} />
            </TabIconHighlight>
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        listeners={{
          tabPress: () => {
            handlePrimaryTabPress('profile');
          },
        }}
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, size = 18, focused }) => (
            <TabIconHighlight tab="profile" focused={focused}>
              <UserIcon color={color} size={TAB_ICON_SIZE} strokeWidth={2} />
            </TabIconHighlight>
          ),
        }}
      />
    </Tabs>

    <StartButtonConfigModal
      visible={startConfigVisible}
      currentPreset={startPreset}
      draftPreset={draftStartPreset}
      currentLabel={startPresetLabel}
      templates={startModalTemplates}
      programs={programPlans}
      isLoading={isProgramsLoading}
      onChange={handleChangeStartPreset}
      onConfirm={handleConfirmStartPreset}
      onClose={() => setStartConfigVisible(false)}
      forceTemplateId={isTourActive && activeStepId === 'quick_start' ? tourQuickStartTemplate?.id ?? null : null}
    />

    <FirstWorkoutStreakModal
      visible={showFirstWorkoutStreakModal}
      userName={profile?.full_name}
      onClose={dismissFirstWorkoutStreakModal}
    />

    {/* Plus Button */}
    <Animated.View
      style={[
        styles.plusButtonContainer,
        {
          // FAB aligned with mini bar height (88px from bottom)
          bottom: tabBarBottom + TAB_BAR_HEIGHT + scale(20),
          opacity: fabOpacity,
          transform: [
            {
              scale: fabOpacity.interpolate({
                inputRange: [0, 1],
                outputRange: [0.85, 1],
              }),
            },
          ],
        },
      ]}
      pointerEvents="auto"
    >
      <TourAnchor
        id={TOUR_ANCHOR_IDS.quickStartFab}
        onTourPress={() => void handleStartPress()}
        style={{
          width: FAB_BUTTON_SIZE,
          height: FAB_BUTTON_SIZE,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <GlassButton
          circular
          size={FAB_BUTTON_SIZE}
          shadow={false}
          style={[
            styles.plusButton,
            { borderColor: isDark ? 'rgba(36, 36, 36, 0.9)' : 'rgba(255, 255, 255, 0.95)' },
            isWorkoutActive && styles.centerButtonDisabled,
          ]}
          gradientColors={startButtonColors}
          onPressIn={handleStartPressIn}
          onPress={shouldOpenStartConfigOnPressIn ? undefined : () => void handleStartPress()}
          onLongPress={handleStartLongPress}
          disabled={isWorkoutActive}
          pointerEvents={detailModalVisible ? 'none' : 'auto'}
        >
          <DumbbellIcon color="#fff" size={FAB_ICON_SIZE} fill="#fff" />
        </GlassButton>
      </TourAnchor>
    </Animated.View>

    <CustomExerciseFormModal />
    {showStartupVeil ? (
      <Animated.View
        pointerEvents="none"
        style={[
          styles.startupVeil,
          {
            backgroundColor: colors.background,
            transform: [{ translateX: startupVeilTranslateX }],
          },
        ]}
      >
        <StainlessSteelPattern />
        <View style={styles.startupVeilLogo}>
          <AnimatedFortifyLogo size="large" centered animate={false} />
        </View>
      </Animated.View>
    ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  startupVeil: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 5000,
    elevation: 5000,
    alignItems: 'center',
    justifyContent: 'center',
  },
  startupVeilLogo: {
    zIndex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerButtonContainer: {
    marginTop: -scale(28),
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerButton: {
    borderWidth: 2,
  },
  centerButtonDisabled: {
    opacity: 0.4,
  },
  plusButtonContainer: {
    position: 'absolute',
    bottom: scale(24 + 64 + 8),
    right: '5%',
    zIndex: 1000,
  },
  plusButton: {
    borderWidth: 2,
  },
});
