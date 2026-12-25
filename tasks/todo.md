# Free app, smoother page switching, reliable workout sync

Status: **code complete** (2026-12-25). `ai-realtime-session` is deployed (version 34). Items 16 and 18 still need a real device/account.
Paths are relative to `fortify-mobile-app/` unless they start with `supabase/`.

## Findings

### Page switching
1. **The tab animation gets cut short (main suspect).** React Navigation's `BottomTabView` re-runs its
   animation effect whenever `descriptors` changes, i.e. whenever `(tabs)/_layout.tsx` re-renders.
   Every tab tap re-renders it: `pendingTabFeedback` is set on press and cleared as soon as `pathname`
   changes. On the re-run, the outgoing screen gets the 0 ms "none" animation and the incoming one restarts.
2. **The layout is 1,495 lines**, and it also holds the custom-exercise form, start modal and paywall state,
   so each of those re-renders is expensive.
3. **First visit to a tab is heavy.** `lazy: true` mounts the whole screen during the 150 ms animation.
4. **History flashes a skeleton.** `isPendingLoading` can swap in the full-page skeleton while it reads a local queue.

### Paywall
- Feature paywalls are already off (`FEATURE_PAYWALLS_ENABLED = false`). Still active: the post-sign-up
  paywall, the tabs access check and `SubscriptionAccessGuard`.
- `paywall-gate` also clears the pending-onboarding flag and starts the in-app tour. Both must be kept.
- **The server blocks Voice Coach too:** `supabase/functions/ai-realtime-session` returns 403
  `SUBSCRIPTION_REQUIRED` without a paid/trial row. Its usage limits are also switched off
  (`VOICE_COACH_RATE_LIMITS_ENABLED = false`), so the subscription check is the only cost control today.

### Sync
- See items 1-5 below. The queue is also overwritten from a stale copy after processing.

## Todo

### A. Sync fixes (first: protects user data)
- [x] 1. Queue: make queue updates run one at a time; after processing, remove only the workouts that uploaded.
- [x] 2. Retry: also re-queue saved workouts with `isSynced: false` that are missing from the queue
      (skip ones currently uploading). Mark imported workouts synced when their upload succeeds.
- [x] 3. Unmatched exercises: if any completed set can't be matched, don't upload a partial workout. Keep it pending.
- [x] 4. Renames: when the workout already exists in the cloud, update its name.
- [x] 5. Sign-out: if workouts are still unsynced after a final attempt, warn and let the user cancel.
- [x] 6. Tests for each of the above.

### B. Remove the paywall
- [x] 7. Replace `/paywall-gate` with a small `finishOnboarding` step (clear flag, queue tour, go to tabs)
      and point `app/index`, `auth/index`, `onboarding/welcome`, `onboarding/complete` and the tabs layout at it.
- [x] 8. Remove `runProFeature` / limit checks from the 10 files that use them; actions run directly.
- [x] 9. Delete `src/components/superwall/`, the provider and guards in `app/_layout.tsx`, the tour bypass,
      and the paywall-only tests. Update the remaining tests.
- [x] 10. Remove `expo-superwall`. Keep the plugin's Xcode 26 explicit-modules fix (unrelated to Superwall),
      renaming the plugin and dropping only its Superwall patch.
- [x] 11. `ai-realtime-session`: remove the subscription check and turn on the existing limits
      (30 min per session, 2 h per day by default) (deployed).

### C. Smoother page switching
- [x] 12. Move the tab highlight into a small icon component with its own state, so a tap no longer
      re-renders the layout. Isolate the `pathname` reads the same way.
- [x] 13. Move the custom-exercise modal and its form state into its own component.
- [x] 14. Preload the other tabs one at a time once Home is idle, not during cold start or the tour.
- [x] 15. History: show the skeleton only when there is no data at all.
- [ ] 16. Compare `shift` and `fade` on a device; keep whichever is smoother.

### D. Verify
- [x] 17. Full Jest suite; `tsc` at or below the current 45 errors.
- [ ] 18. iOS simulator: new sign-up to tour, existing login, every tab, offline workout then reconnect,
      sign-out with an unsynced workout.

## Not included
- Untracking `node_modules` (19,405 files) and refreshing `CLAUDE.md`: separate commits, so this diff stays reviewable.
- Dropping the `subscriptions` table or the `apple-retention-message` function: existing subscribers may still depend on them.

## Release order
1. Deploy the edge function only after approval (it affects live users immediately).
2. Ship the new app build.
3. In App Store Connect, stop new subscription sales and handle existing subscribers. Removing the paywall
   from the app does **not** cancel anyone's subscription.
4. Do **not** disable the Superwall campaign while old versions are in use: their gate treats a skipped paywall
   as a failure and retries forever, leaving non-subscribers stuck on the logo screen.

## Review

Jest: 122 suites / 717 tests pass (paywall-only tests removed, new ones added). `tsc --noEmit`: 45 errors, same as before.

### What changed
- **Sync** (`workoutHistoryService`, `workoutStore`, `AuthContext`, `settings`): queue updates run one at a time, saved
  workouts missing from the queue are re-queued, a workout is never uploaded with sets missing, renames reach the
  cloud, and sign-out warns before deleting workouts that aren't backed up.
- **Paywall**: Superwall, the gate, all feature limits and the "Go Pro" button are gone. `useFinishOnboarding` keeps the
  two things the gate also did (clear the pending flag, queue the tour). The Xcode 26 fix lives on in `plugins/withXcode26Fix.js`.
- **Voice Coach server**: no subscription check; limits on (30 min per session, 2 h per day by default).
- **Page switching**: `(tabs)/_layout.tsx` went from 1,495 to about 690 lines (`TabIconHighlight`, `CustomExerciseFormModal`,
  `useIdleTabPreload`). History only shows its skeleton when there is nothing to show.

### Root cause of the choppy tabs
The press highlight and `usePathname()` were only part of it. Measured in the simulator, `InAppTourContext` also returned a
new empty `premeasureAnchorIds` array on every route change, which re-rendered the tab layout about 70 ms into each
transition. With a shared empty array, each tab press starts one animation instead of two.

### Checked in the iOS simulator
Clean `prebuild`, pod install and native build without Superwall; all four tabs; preloading; one animation per press.
This used a throwaway copy with a fake signed-in user and no backend.

### Not checked
- Real sign-up to tour, real login, offline workout then reconnect, and sign-out with an unsynced workout (item 18).
- `shift` compared with `fade` on a device (item 16); `shift` is unchanged.
- A real Voice Coach session. The deployed function starts and rejects requests without a login; nothing past that was tested.

### Notes
- Production runs the previous live function plus only the access and limit change. The repo version also has unreleased
  prompt wording (don't offer to create workouts), which goes live the next time this function is deployed from the repo.
- The daily Voice Coach limit counts seconds reported by the app, so it limits normal use, not a tampered client.
- Local builds with Xcode 27.3 fail on old pod deployment targets unless `IPHONEOS_DEPLOYMENT_TARGET=15.1` is passed.
- The local, git-ignored `ios/` folder still has Superwall in it. Run `npx expo prebuild -p ios --clean` before the next local build.

---

# Archive: performance pass (2026-12-10)

## Performance pass: make the app smoother

## Findings (audit, 2026-12-10)

The startup / Home / tour paths were already tuned in commits 6dd879d3 and d76b86e3.
The biggest remaining jank is the **active workout screen**, the screen users spend the most time on.

1. **Active workout re-renders the whole screen every second.**
   `app/workout/active.tsx` calls `useElapsedTime()` (ticks each second) and subscribes to
   `restTimer` (changes each second while resting). Every tick re-renders the 1,185-line screen,
   the FlatList, and every `ExerciseCard` + `SetRow`.
2. **Every card and every set row subscribes to the whole session.**
   `ExerciseCard` and `SetRow` each select `s.activeSession`, then `.find()` their item.
   Editing one set re-renders every card and every row. Neither component is `memo`'d
   (only 3 files in the app use `memo`).
3. **Every keystroke writes the full workout to disk.**
   `setActiveSessionState` calls `persistSession()` → `JSON.stringify(activeSession)` +
   AsyncStorage write on every set edit, completion, and reorder.
4. **Whole-store subscriptions in always-mounted components.**
   `WorkoutMiniBar` (mounted app-wide) uses `useWorkoutStore()`; `(tabs)/_layout.tsx` uses
   `useProgramsStore()` and `useAIStore()`. Any change in those stores re-renders them.

Checked and fine: exercise library is cached in memory, stats hooks are memoized,
history uses FlatList, store updates already keep unchanged objects' references.

## Todo

- [x] 1. Move the per-second timer reads out of `active.tsx` into the header components
      (`WorkoutHeaderTopBar` / `WorkoutHeaderDetails` compute elapsed + rest display themselves).
      Analytics that need elapsed time read it from the store at the moment they fire.
- [x] 2. `ExerciseCard` and `SetRow`: select only their own exercise from the store
      instead of the whole session; wrap both in `React.memo`.
- [x] 3. Stabilize the props passed to them (`renderExerciseCard` via `useCallback`,
      memoized derived props) so `memo` actually skips renders.
- [x] 4. Debounce `persistSession()` (~300 ms trailing write) and flush immediately when the
      app goes to background, on finish, and on cancel, so no edit is ever lost.
- [x] 5. Replace whole-store subscriptions in `WorkoutMiniBar` and `(tabs)/_layout.tsx`
      with per-field selectors.
- [x] 6. Run the full Jest suite + `tsc --noEmit`; add tests for the debounced persist
      (flush on background / finish) and the per-exercise selector.

## Out of scope (possible follow-ups)
- Splitting the 3–7k-line files (`workoutStore.ts`, `(tabs)/index.tsx`, `ai/index.ts`).
- Swapping FlatList for FlashList (new native dependency).

## Review

All six items are done. Jest: 126 suites / 752 tests pass (4 new). `tsc --noEmit`:
45 errors, down from 48 before this work; all 45 already existed (mostly in tests and
`(tabs)/index.tsx`), and none are in new code.

### What changed
| File | Change |
|---|---|
| `src/components/workout/WorkoutHeader.tsx` | New `WorkoutTimersRow` owns the per-second clock + rest timer subscriptions. Only this small row ticks; the header, the muscle heatmap SVG and the screen do not. |
| `app/workout/active.tsx` | Dropped `useElapsedTime()` and the `restTimer` subscription. `useRestTimerTick()` moved into a null-rendering `<RestTimerTicker />`. Analytics read elapsed time on demand via `getWorkoutElapsedSeconds()` (read before `finishWorkout()` resets the timer). Card handlers wrapped with `useStableCallback`; `renderExerciseCard` is a `useCallback`. |
| `src/hooks/useElapsedTime.ts` | Added `getWorkoutElapsedSeconds()` (same formula the screen used inline). |
| `src/hooks/useStableCallback.ts` | New: stable-identity handler that always calls the latest closure. |
| `src/components/workout/ExerciseCard.tsx`, `SetRow.tsx` | Select only their own exercise (+ the 3 session fields the card needs) instead of the whole session; exported as `React.memo`. |
| `src/store/workoutStore.ts` | Edits now schedule one trailing 300 ms write. `persistSession()` stays immediate and cancels any pending write; `clearPersistedSession()` cancels it too (so a finished/cancelled workout can't be re-saved); an `AppState` listener flushes the pending write when the app leaves the foreground. |
| `src/components/workout/WorkoutMiniBar.tsx` | Per-field selectors; the current-exercise name is computed in a selector that returns a string. This also fixed 3 existing type errors. |
| `app/(tabs)/_layout.tsx` | Per-field selectors for programs; the AI store is reduced to one boolean (`hasConversationMessages`). |
| `components/__tests__/TabsAuthGuard.test.tsx` | Programs-store mock now honours selectors, like the other store mocks in that file. |
| `src/store/__tests__/workoutStorePerformance.test.ts` | New tests: debounce coalescing, background flush, no re-save after cancel, structural sharing that `memo` relies on. |

### Effect on the active workout screen
- Before: every second (and every set edit), the whole screen plus every ExerciseCard and SetRow re-rendered.
- After: a second's tick re-renders only the timer row. A set edit re-renders the screen shell, the edited exercise's card and its rows; other cards are skipped.

### Notes
- The editor screen (`app/workout/create.tsx`) gets the selector + memo benefits too, but it still passes inline arrows for `onMoveUp`/`onMoveDown`, so its cards re-render whenever its list re-renders. Possible follow-up.
- Under Jest, `expo-crypto`'s `randomUUID` returns `undefined`, so every `localId` is the same. The new test mocks `@/src/utils/uuid`; any store test that edits by `localId` needs to do the same.
- Not verified on a device. Worth a quick manual check: log a workout, background the app mid-edit, kill and reopen it, and confirm the last edit is still there.

---

# Archive: previous task

# Custom Exercises Implementation

## Todo
- [x] Investigate current custom exercise implementation
- [x] Check exercise types and data models
- [x] Review exerciseService.ts for custom exercise handling
- [x] Verify database schema and RLS policies
- [x] Check CustomExerciseModal and UI layer
- [x] Identify gaps and prepare recommendations
- [x] Modify saveCustomExercise() to sync to Supabase
- [x] Modify getCustomExercises() to fetch and merge from Supabase
- [x] Modify deleteCustomExercise() to sync deletion to Supabase
- [x] Verify TypeScript compiles correctly
- [x] Add delete UI to exercise detail page

## Changes Made

### Summary
Wired up the existing (but unused) Supabase sync functions to make custom exercises properly user-scoped and persisted to the database.

### Files Modified
- `fortis-mobile-app/src/services/exerciseService.ts`
- `fortis-mobile-app/app/exercise/[id].tsx`

### Implementation Details

**1. saveCustomExercise() (line 648-676)**
- Added call to `upsertCustomExerciseToSupabase()` after saving to local storage
- Fire-and-forget pattern: local save completes immediately, Supabase sync happens in background
- If Supabase sync fails, logs warning but doesn't block the user

**2. getCustomExercises() (line 601-646)**
- Now fetches from both local storage AND Supabase
- Merge strategy: local exercises take priority (offline-first)
- Remote-only exercises are added to local list (cross-device sync)
- Uses both ID and slug matching to handle ID mismatches
- Merged results are persisted to local storage

**3. deleteCustomExercise() (line 678-710)**
- Added Supabase delete in background after local delete
- Deletes by both ID and slug (handles ID mismatch between devices)
- Fire-and-forget pattern: local delete completes immediately

**4. Delete UI in exercise detail page (app/exercise/[id].tsx)**
- Added `showDeleteConfirm` state for confirmation modal
- Added `handleDeleteCustomExercise()` handler that:
  - Calls `deleteCustomExercise(exercise.id)` from exerciseService
  - Emits `customExerciseUpsert` event with `deleted: true` to notify other components
  - Provides haptic feedback (success/error)
  - Navigates back after deletion
- Added conditional delete button in header (trash icon, only for custom exercises)
- Added confirmation modal using `BaseModal` with Cancel/Delete actions

### Sync Flow

```
Create/Edit Exercise:
  User creates exercise
    → Save to AsyncStorage (sync, fast)
    → Upsert to Supabase (async, background)
    → RLS ensures created_by = current user

Load Exercises:
  App loads exercises
    → Check cache (instant if cached)
    → Load from AsyncStorage
    → Fetch from Supabase
    → Merge (local priority, add remote-only)
    → Persist merged list
    → User sees all their exercises from any device

Delete Exercise:
  User deletes exercise
    → Remove from AsyncStorage (sync, fast)
    → Delete from Supabase (async, background)
```

### Database Schema (Already Configured)
- `is_custom` column marks custom exercises
- `created_by` column stores user ID (FK to profiles)
- RLS policies restrict access to owner only
- Per-user unique indexes on (created_by, name) and (created_by, slug)

## Review

The implementation:
1. Maintains offline-first behavior (local operations are fast and work offline)
2. Syncs to Supabase in background (cross-device sync)
3. Uses existing, well-configured RLS policies for user scoping
4. Handles ID mismatches between devices via slug-based matching
5. No breaking changes to existing functionality
6. Users can now delete custom exercises from the exercise detail page
7. Delete button only appears for custom exercises (not standard library exercises)
8. Confirmation modal prevents accidental deletions
