import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useFinishOnboarding } from '@/src/hooks/useFinishOnboarding';

const mockRouter = { replace: jest.fn() };
const mockQueueTourStart = jest.fn();
const mockClearPending = jest.fn();

jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('@/src/contexts/InAppTourContext', () => ({
  useInAppTour: () => ({ queueTourStartAfterOnboarding: mockQueueTourStart }),
}));
jest.mock('@/src/utils/onboardingAuthCompletion', () => ({
  clearPendingOnboardingAuthCompletion: () => mockClearPending(),
}));

describe('useFinishOnboarding', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockClearPending.mockResolvedValue(undefined);
  });

  it('clears the pending flag, queues the tour and opens the app once', async () => {
    const { result } = renderHook(() => useFinishOnboarding());

    act(() => {
      result.current();
      result.current();
    });

    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/(tabs)'));
    expect(mockRouter.replace).toHaveBeenCalledTimes(1);
    expect(mockClearPending).toHaveBeenCalledTimes(1);
    expect(mockQueueTourStart).toHaveBeenCalledTimes(1);
  });

  it('still opens the app when the pending flag cannot be cleared', async () => {
    mockClearPending.mockRejectedValue(new Error('storage unavailable'));
    const { result } = renderHook(() => useFinishOnboarding());

    act(() => result.current());

    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/(tabs)'));
    expect(mockQueueTourStart).toHaveBeenCalledTimes(1);
  });
});
