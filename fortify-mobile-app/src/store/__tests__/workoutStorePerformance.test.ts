import { AppState } from 'react-native';
import { setScopedItem, removeScopedItem } from '@/src/utils/scopedStorage';
import { ACTIVE_WORKOUT_KEY } from '@/src/constants/storageKeys';

// expo-crypto returns undefined under Jest; give every local entity a distinct ID.
jest.mock('@/src/utils/uuid', () => {
  let counter = 0;
  const next = () => `test-uuid-${++counter}`;
  return { generateSecureUUID: next, generateId: next };
});

jest.mock('@/src/utils/scopedStorage', () => ({
  ...jest.requireActual('@/src/utils/scopedStorage'),
  setScopedItem: jest.fn(async () => undefined),
  removeScopedItem: jest.fn(async () => undefined),
}));

// Capture the store's AppState listener so the test can simulate backgrounding.
const appStateListeners: Array<(state: string) => void> = [];
jest.spyOn(AppState, 'addEventListener').mockImplementation(((
  _type: string,
  listener: (state: string) => void
) => {
  appStateListeners.push(listener);
  return { remove: jest.fn() };
}) as any);

// Required after the AppState spy so the store registers its listener on the spy.
const { useWorkoutStore, PERSIST_SESSION_DEBOUNCE_MS } = require('@/src/store/workoutStore');

const activeWorkoutWrites = () =>
  (setScopedItem as jest.Mock).mock.calls.filter(([key]) => key === ACTIVE_WORKOUT_KEY);

const startWorkoutWithTwoExercises = () => {
  const store = useWorkoutStore.getState();
  store.startWorkout('Perf Test');
  useWorkoutStore.getState().addExercise('ex-bench', 'Bench Press');
  useWorkoutStore.getState().addExercise('ex-squat', 'Squat');
  const [bench, squat] = useWorkoutStore.getState().activeSession.exercises;
  return { bench, squat };
};

describe('workout store performance behaviour', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    useWorkoutStore.getState().resetStore();
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it('coalesces rapid set edits into one trailing session write', () => {
    const { bench } = startWorkoutWithTwoExercises();
    jest.advanceTimersByTime(PERSIST_SESSION_DEBOUNCE_MS);
    (setScopedItem as jest.Mock).mockClear();

    const setId = bench.sets[0].localId;
    useWorkoutStore.getState().updateSet(bench.localId, setId, { weight: 100 });
    useWorkoutStore.getState().updateSet(bench.localId, setId, { weight: 105 });
    useWorkoutStore.getState().updateSet(bench.localId, setId, { reps: 8 });

    expect(activeWorkoutWrites()).toHaveLength(0);

    jest.advanceTimersByTime(PERSIST_SESSION_DEBOUNCE_MS);

    expect(activeWorkoutWrites()).toHaveLength(1);
    const saved = JSON.parse(activeWorkoutWrites()[0][1]);
    expect(saved.exercises[0].sets[0]).toMatchObject({ weight: 105, reps: 8 });
  });

  it('writes a pending edit immediately when the app goes to the background', () => {
    const { bench } = startWorkoutWithTwoExercises();
    jest.advanceTimersByTime(PERSIST_SESSION_DEBOUNCE_MS);
    (setScopedItem as jest.Mock).mockClear();

    useWorkoutStore.getState().updateSet(bench.localId, bench.sets[0].localId, { weight: 135 });
    expect(activeWorkoutWrites()).toHaveLength(0);

    appStateListeners.forEach((listener) => listener('background'));

    expect(activeWorkoutWrites()).toHaveLength(1);
    expect(JSON.parse(activeWorkoutWrites()[0][1]).exercises[0].sets[0].weight).toBe(135);

    // The flushed write replaces the debounced one rather than adding a second.
    jest.advanceTimersByTime(PERSIST_SESSION_DEBOUNCE_MS);
    expect(activeWorkoutWrites()).toHaveLength(1);
  });

  it('does not re-save a session after it is cancelled', () => {
    const { bench } = startWorkoutWithTwoExercises();
    jest.advanceTimersByTime(PERSIST_SESSION_DEBOUNCE_MS);
    (setScopedItem as jest.Mock).mockClear();

    useWorkoutStore.getState().updateSet(bench.localId, bench.sets[0].localId, { weight: 95 });
    useWorkoutStore.getState().cancelWorkout();
    jest.advanceTimersByTime(PERSIST_SESSION_DEBOUNCE_MS);

    expect(removeScopedItem).toHaveBeenCalledWith(ACTIVE_WORKOUT_KEY);
    expect(activeWorkoutWrites()).toHaveLength(0);
  });

  it('keeps untouched exercises and sets referentially stable on a set edit', () => {
    // ExerciseCard and SetRow select their own exercise and are memoized; that only
    // skips re-renders if an edit elsewhere leaves their objects untouched.
    const { bench: initialBench } = startWorkoutWithTwoExercises();
    useWorkoutStore.getState().addSet(initialBench.localId);
    const [bench, squat] = useWorkoutStore.getState().activeSession.exercises;
    expect(bench.sets).toHaveLength(2);

    useWorkoutStore.getState().updateSet(bench.localId, bench.sets[0].localId, { weight: 225 });

    const [nextBench, nextSquat] = useWorkoutStore.getState().activeSession.exercises;
    expect(nextSquat).toBe(squat);
    expect(nextBench).not.toBe(bench);
    expect(nextBench.sets[0].weight).toBe(225);
    expect(nextBench.sets[1]).toBe(bench.sets[1]);
  });
});
