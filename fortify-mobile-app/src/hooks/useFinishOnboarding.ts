import { useCallback, useRef } from 'react';
import { useRouter } from 'expo-router';
import { useInAppTour } from '@/src/contexts/InAppTourContext';
import { clearPendingOnboardingAuthCompletion } from '@/src/utils/onboardingAuthCompletion';

/**
 * Final onboarding step: clears the pending-completion flag, queues the in-app tour and
 * opens the app. Safe to call from effects that may run more than once.
 */
export function useFinishOnboarding() {
  const router = useRouter();
  const { queueTourStartAfterOnboarding } = useInAppTour();
  const hasFinishedRef = useRef(false);

  return useCallback(() => {
    if (hasFinishedRef.current) return;
    hasFinishedRef.current = true;

    void clearPendingOnboardingAuthCompletion()
      .catch(() => undefined)
      .finally(() => {
        queueTourStartAfterOnboarding();
        router.replace('/(tabs)');
      });
  }, [queueTourStartAfterOnboarding, router]);
}
