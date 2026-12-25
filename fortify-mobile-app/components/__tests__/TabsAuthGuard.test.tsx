import React from 'react';
import { act, render, waitFor } from '@testing-library/react-native';

const mockReplace = jest.fn();
const mockPrefetch = jest.fn();
const mockUsePendingOnboardingAuthCompletion = jest.fn();
const mockClearPendingOnboardingAuthCompletion = jest.fn();
const mockQueueTourStart = jest.fn();
const mockTourState = {
  isTourActive: false,
  hasTourFinished: true,
  activeStepId: null as string | null,
};

const mockAuthState = {
  isAuthenticated: true,
  isLoading: false,
  needsOnboarding: true,
  profile: { onboarding_completed: false } as { onboarding_completed: boolean } | null,
  profileResolved: true,
  isDeferredHydrationComplete: false,
  user: { id: 'user-1' },
};

const MockTabs = ({ children }: { children?: React.ReactNode }) => <>{children}</>;
MockTabs.Screen = () => null;

jest.mock('expo-router', () => ({
  Tabs: MockTabs,
  usePathname: () => '/programs',
  useRouter: () => ({
    replace: mockReplace,
    prefetch: mockPrefetch,
  }),
}));

jest.mock('@/src/contexts/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

jest.mock('@/src/contexts/ThemeContext', () => ({
  useTheme: () => ({
    isDark: false,
    colors: {
      accent: '#111827',
      accentOverlay: 'rgba(17,24,39,0.12)',
      background: '#ffffff',
      glassBackground: 'rgba(0,0,0,0.04)',
      glassBorder: 'rgba(0,0,0,0.08)',
      textPrimary: '#111111',
      textSecondary: '#666666',
      white: '#ffffff',
    },
  }),
}));

jest.mock('@/src/utils/onboardingAuthCompletion', () => ({
  usePendingOnboardingAuthCompletion: () => mockUsePendingOnboardingAuthCompletion(),
  clearPendingOnboardingAuthCompletion: () => mockClearPendingOnboardingAuthCompletion(),
}));

jest.mock('@/src/contexts/InAppTourContext', () => ({
  useInAppTour: () => ({
    ...mockTourState,
    advanceStep: jest.fn(),
    queueTourStartAfterOnboarding: mockQueueTourStart,
  }),
}));

jest.mock('@/src/store/workoutStore', () => ({
  useWorkoutStore: jest.fn((selector: any) => selector({
    isWorkoutActive: false,
    startTourWorkoutSimulation: jest.fn(),
  })),
}));

jest.mock('@/src/store/programsStore', () => {
  const mockProgramsState = {
    programs: [],
    fetchPrograms: jest.fn(),
    isLoading: false,
  };
  return {
    useProgramsStore: jest.fn((selector: any) => selector(mockProgramsState)),
  };
});

jest.mock('@/src/store/programProgressStore', () => ({
  useProgramProgressStore: jest.fn((selector: any) => selector({
    loadProgress: jest.fn(),
  })),
}));

jest.mock('@/src/store/startPresetStore', () => ({
  useStartPresetStore: jest.fn((selector: any) => selector({
    preset: null,
    loadPreset: jest.fn(),
    setPreset: jest.fn(),
  })),
}));

jest.mock('@/src/hooks/useExercises', () => ({
  useExercises: () => ({
    exercises: [],
  }),
}));

jest.mock('@/src/components/tour/TourAnchor', () => ({
  TourAnchor: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@/src/components/workout/modals/StartButtonConfigModal', () => ({
  StartButtonConfigModal: () => null,
}));

jest.mock('@/src/services/startWorkoutFromPreset', () => ({
  startWorkoutFromStartPreset: jest.fn(),
}));

jest.mock('@/src/components/haptics/navigationHaptics', () => ({
  triggerImmediateNavigationHaptic: jest.fn(),
}));

jest.mock('@/src/services/exerciseService', () => ({
  saveCustomExercise: jest.fn(),
}));

jest.mock('@/src/utils/exerciseSearch', () => ({
  buildExerciseSearchIndex: jest.fn(() => []),
  searchExercises: jest.fn(() => []),
}));

jest.mock('react-native-heroicons/outline', () => ({
  CalendarDaysIcon: () => null,
  Squares2X2Icon: () => null,
  UserIcon: () => null,
  SparklesIcon: () => null,
  ChartBarIcon: () => null,
}));

jest.mock('@/src/components/icons/DumbbellIcon', () => ({
  DumbbellIcon: () => null,
}));

jest.mock('@/components/GlassButton', () => ({
  GlassButton: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@/src/components/retention/WorkoutRetentionCoordinator', () => ({
  WorkoutRetentionCoordinator: () => null,
}));

jest.mock('@/src/components/workout/modals/FirstWorkoutStreakModal', () => ({
  FirstWorkoutStreakModal: () => null,
}));

const TabLayout = require('@/app/(tabs)/_layout').default;

describe('Tabs auth guard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState.isAuthenticated = true;
    mockAuthState.isLoading = false;
    mockAuthState.profile = { onboarding_completed: false };
    mockAuthState.profileResolved = true;
    mockAuthState.needsOnboarding = true;
    mockTourState.isTourActive = false;
    mockTourState.hasTourFinished = true;
    mockTourState.activeStepId = null;
    mockUsePendingOnboardingAuthCompletion.mockReturnValue({ isPending: false, isResolved: true });
    mockClearPendingOnboardingAuthCompletion.mockResolvedValue(undefined);
    mockAuthState.isDeferredHydrationComplete = false;
  });

  it('routes incomplete profiles to onboarding when there is no pending completion', async () => {
    render(<TabLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/onboarding');
    });
  });

  it('routes pending incomplete profiles to the authoritative auth finalizer', async () => {
    mockUsePendingOnboardingAuthCompletion.mockReturnValue({ isPending: true, isResolved: true });

    render(<TabLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith({
        pathname: '/auth',
        params: { onboarding: 'complete' },
      });
      expect(mockReplace).not.toHaveBeenCalledWith('/onboarding');
    });
  });

  it('routes completed profiles with pending onboarding completion into the app and queues the tour', async () => {
    mockAuthState.profile = { onboarding_completed: true };
    mockAuthState.needsOnboarding = false;
    mockUsePendingOnboardingAuthCompletion.mockReturnValue({ isPending: true, isResolved: true });

    render(<TabLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/(tabs)');
    });
    expect(mockClearPendingOnboardingAuthCompletion).toHaveBeenCalledTimes(1);
    expect(mockQueueTourStart).toHaveBeenCalledTimes(1);
  });

  it('keeps completed users in the app', async () => {
    mockAuthState.profile = { onboarding_completed: true };
    mockAuthState.needsOnboarding = false;

    render(<TabLayout />);

    await act(async () => undefined);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('does not prewarm primary tab routes while the tour is active', async () => {
    mockAuthState.profile = { onboarding_completed: true };
    mockAuthState.needsOnboarding = false;
    mockTourState.isTourActive = true;
    mockTourState.hasTourFinished = false;
    mockTourState.activeStepId = 'support_overview';

    render(<TabLayout />);

    await waitFor(() => expect(mockReplace).not.toHaveBeenCalled());
    expect(mockPrefetch).not.toHaveBeenCalled();
  });

  it('preloads the other tabs one at a time once the app is idle', () => {
    jest.useFakeTimers();
    const { InteractionManager } = require('react-native');
    const idle = jest.spyOn(InteractionManager, 'runAfterInteractions')
      .mockImplementation((task: any) => {
        task();
        return { cancel: jest.fn() };
      });
    const { completeStartupReveal } = require('@/src/utils/startupReveal');
    completeStartupReveal();
    mockAuthState.profile = { onboarding_completed: true };
    mockAuthState.needsOnboarding = false;
    mockAuthState.isDeferredHydrationComplete = true;

    render(<TabLayout />);
    expect(mockPrefetch).not.toHaveBeenCalled();

    act(() => { jest.advanceTimersByTime(1_500); });
    expect(mockPrefetch.mock.calls).toEqual([['/(tabs)/history']]);

    act(() => { jest.advanceTimersByTime(1_200); });
    expect(mockPrefetch.mock.calls).toEqual([
      ['/(tabs)/history'],
      ['/(tabs)/insights'],
      ['/(tabs)/profile'],
    ]);
    idle.mockRestore();
    jest.useRealTimers();
  });
});
