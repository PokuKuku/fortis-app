import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * Returns a function whose identity never changes but always calls the latest
 * `callback`. Use it for handlers passed to memoized children (list rows, cards)
 * so a parent re-render doesn't hand them a "new" prop and defeat `memo`.
 *
 * Only call the returned function from event handlers or effects, not during render.
 */
export function useStableCallback<Args extends unknown[], Result>(
  callback: (...args: Args) => Result
): (...args: Args) => Result {
  const callbackRef = useRef(callback);

  useLayoutEffect(() => {
    callbackRef.current = callback;
  });

  return useCallback((...args: Args) => callbackRef.current(...args), []);
}
