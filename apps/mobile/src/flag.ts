import { useSyncExternalStore } from "react";

// A boolean that lives in memory and that components watch: set by code
// outside React (an API response), read by a screen.
export function createFlag() {
  let value = false;
  const listeners = new Set<() => void>();
  const change = (next: boolean) => {
    if (value === next) return;
    value = next;
    for (const listener of listeners) listener();
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return {
    set: () => change(true),
    clear: () => change(false),
    useValue: () => useSyncExternalStore(subscribe, () => value),
  };
}
