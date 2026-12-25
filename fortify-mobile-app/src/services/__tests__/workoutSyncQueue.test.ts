const mockGetUser = jest.fn();
const mockFrom = jest.fn();
const mockNetInfoFetch = jest.fn();

jest.mock('@/src/lib/supabase', () => ({
  supabase: {
    auth: { getUser: (...args: unknown[]) => mockGetUser(...args) },
    from: (...args: unknown[]) => mockFrom(...args),
  },
  isSupabaseConfigured: jest.fn(() => true),
}));

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { fetch: (...args: unknown[]) => mockNetInfoFetch(...args) },
}));

jest.mock('@/src/services/exerciseService', () => ({
  getAllExercises: jest.fn(() => Promise.resolve([])),
  getCustomExercises: jest.fn(() => Promise.resolve([])),
  isCustomExercise: (id: string) => id.startsWith('custom-'),
}));

jest.mock('@/src/services/insightsService', () => ({
  refreshTrainingInsights: jest.fn(() => Promise.resolve({ success: true })),
  setTrainingInsightsRefreshState: jest.fn(() => Promise.resolve()),
}));

import {
  clearPendingQueue,
  getPendingSyncSessions,
  processPendingQueue,
  queueUnsyncedSessions,
  syncWorkoutSession,
} from '@/src/services/workoutHistoryService';
import type { WorkoutSession } from '@/src/types/workout';

const BENCH_ID = '11111111-1111-1111-1111-111111111111';

const makeSession = (localId: string, overrides: Partial<WorkoutSession> = {}): WorkoutSession => ({
  localId,
  name: 'Push Day',
  notes: '',
  startedAt: new Date('2026-04-08T10:00:00.000Z'),
  completedAt: new Date('2026-04-08T10:30:00.000Z'),
  exercises: [makeExercise(BENCH_ID, 'Bench Press')],
  isSynced: false,
  ...overrides,
});

function makeExercise(exerciseId: string, exerciseName: string): WorkoutSession['exercises'][number] {
  return {
    localId: `exercise-${exerciseId}`,
    exerciseId,
    exerciseName,
    notes: '',
    orderIndex: 0,
    sets: [{
      localId: `set-${exerciseId}`,
      setNumber: 1,
      setType: 'normal',
      weight: 90,
      weightUnit: 'lbs',
      reps: 12,
      rpe: 8,
      restSeconds: 90,
      notes: '',
      isCompleted: true,
      orderIndex: 0,
    }],
  };
}

type SessionRow = { id: string; local_id: string; name: string };

/** Minimal in-memory stand-in for the three tables an upload touches. */
function createCloud() {
  const sessions: SessionRow[] = [];
  const sets: { session_id: string }[] = [];
  let beforeSessionInsert: () => Promise<void> = async () => undefined;

  mockFrom.mockImplementation((table: string) => {
    const filters: Record<string, unknown> = {};
    let patch: Partial<SessionRow> | null = null;
    const matching = () => sessions.filter((row) =>
      (filters.id === undefined || row.id === filters.id)
      && (filters.local_id === undefined || row.local_id === filters.local_id));
    const query: any = {
      select: () => query,
      or: () => query,
      update: (value: Partial<SessionRow>) => { patch = value; return query; },
      eq: (column: string, value: unknown) => { filters[column] = value; return query; },
      maybeSingle: async () => ({ data: matching()[0] ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown) => {
        if (table === 'workout_sets') {
          const count = sets.filter((row) => row.session_id === filters.session_id).length;
          return resolve({ count, error: null });
        }
        if (patch) matching().forEach((row) => Object.assign(row, patch));
        return resolve({ data: [], error: null });
      },
      insert: (value: any) => {
        if (table === 'workout_sets') {
          sets.push(...value);
          return Promise.resolve({ error: null });
        }
        return {
          select: () => ({
            single: async () => {
              await beforeSessionInsert();
              const row = { id: `db-${value.local_id}`, local_id: value.local_id, name: value.name };
              sessions.push(row);
              return { data: { id: row.id }, error: null };
            },
          }),
        };
      },
    };
    return query;
  });

  return {
    sessions,
    sets,
    onSessionInsert: (callback: () => Promise<void>) => { beforeSessionInsert = callback; },
  };
}

const setOnline = (isConnected: boolean) => mockNetInfoFetch.mockResolvedValue({ isConnected });
const queuedIds = async () => (await getPendingSyncSessions()).map((session) => session.localId).sort();

describe('workout sync queue', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    setOnline(true);
    await clearPendingQueue();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keeps every workout when several are queued at once', async () => {
    createCloud();
    setOnline(false);

    await Promise.all(['a', 'b', 'c'].map((id) => syncWorkoutSession(makeSession(id))));

    expect(await queuedIds()).toEqual(['a', 'b', 'c']);
  });

  it('keeps a workout that is queued while the queue is uploading', async () => {
    const cloud = createCloud();
    await queueUnsyncedSessions([makeSession('a')]);
    cloud.onSessionInsert(() => queueUnsyncedSessions([makeSession('b')]));

    const result = await processPendingQueue();

    expect(result.syncedLocalIds).toEqual(['a']);
    expect(await queuedIds()).toEqual(['b']);
  });

  it('queues only finished workouts that are not backed up or queued already', async () => {
    createCloud();
    const unsynced = makeSession('unsynced');
    const sessions = [
      unsynced,
      makeSession('synced', { isSynced: true }),
      makeSession('unfinished', { completedAt: undefined }),
      makeSession('empty', { exercises: [] }),
    ];

    await queueUnsyncedSessions(sessions);
    await queueUnsyncedSessions(sessions);

    expect(await queuedIds()).toEqual(['unsynced']);
  });

  it('does not upload part of a workout when an exercise cannot be matched', async () => {
    const cloud = createCloud();
    const session = makeSession('a', {
      exercises: [makeExercise(BENCH_ID, 'Bench Press'), makeExercise('unknown-slug', 'Mystery Lift')],
    });

    const result = await syncWorkoutSession(session);

    expect(result).toMatchObject({ success: false, queued: true });
    expect(result.error).toContain('Mystery Lift');
    expect(cloud.sessions).toHaveLength(0);
    expect(cloud.sets).toHaveLength(0);
    expect(await queuedIds()).toEqual(['a']);
  });

  it('renames an uploaded workout without inserting its sets again', async () => {
    const cloud = createCloud();
    await syncWorkoutSession(makeSession('a'));

    const result = await syncWorkoutSession(makeSession('a', { name: 'Heavy Push' }));

    expect(result.success).toBe(true);
    expect(cloud.sessions.map((row) => row.name)).toEqual(['Heavy Push']);
    expect(cloud.sets).toHaveLength(1);
  });

  it('uploads the newest name when a queued workout is renamed offline', async () => {
    const cloud = createCloud();
    setOnline(false);
    await syncWorkoutSession(makeSession('a'));
    await syncWorkoutSession(makeSession('a', { name: 'Heavy Push' }));
    setOnline(true);

    await processPendingQueue();

    expect(cloud.sessions.map((row) => row.name)).toEqual(['Heavy Push']);
    expect(await queuedIds()).toEqual([]);
  });

  it('inserts sets once when the same workout is uploaded twice at the same time', async () => {
    const cloud = createCloud();

    await Promise.all([syncWorkoutSession(makeSession('a')), syncWorkoutSession(makeSession('a'))]);

    expect(cloud.sessions).toHaveLength(1);
    expect(cloud.sets).toHaveLength(1);
  });
});
