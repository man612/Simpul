import { useRef, useMemo } from "react";
// Stable callbacks isolate page content from unrelated modal and toast state.
export function useActions(actions) {
  const latest = useRef(actions);
  latest.current = actions;
  return useMemo(
    () =>
      Object.fromEntries(
        Object.keys(actions).map((k) => [
          k,
          (...args) => latest.current[k](...args),
        ]),
      ),
    [],
  );
}
