import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createDemoState,
  demoStorageKey,
  persistDemoState,
  readDemoState,
  type DemoScenario,
  type DemoState,
} from './demoModel';

type Snapshot = { raw: string | null; state: DemoState; unavailable: boolean };

function load(scenario: DemoScenario): Snapshot {
  try {
    const raw = window.localStorage.getItem(demoStorageKey(scenario));
    return { raw, ...readDemoState(scenario, { getItem: () => raw }) };
  } catch {
    return { raw: null, state: createDemoState(scenario), unavailable: true };
  }
}

// Match the complete stored record. Dossier checks, resets and approvals can change
// without incrementing the source revision. Do not silently replace an open form.
export function useDemoSync(scenario: DemoScenario) {
  const key = demoStorageKey(scenario);
  const [snapshot, setSnapshot] = useState(() => load(scenario));
  const expected = useRef(snapshot.raw);
  const [conflict, setConflict] = useState<Snapshot | null>(null);
  const pending = useRef(false);

  const isCurrent = useCallback(() => {
    try {
      if (window.localStorage.getItem(key) === expected.current) return true;
      setConflict(load(scenario));
    } catch {
      setConflict(load(scenario));
    }
    return false;
  }, [key, scenario]);

  useEffect(() => {
    const refresh = () => {
      if (isCurrent()) setConflict(null);
    };
    const storage = (event: StorageEvent) => {
      if (!event.key || event.key === key) refresh();
    };
    // A native print shortcut can bypass the report button. Set a synchronous
    // print flag before the browser takes its snapshot, including during React updates.
    const beforePrint = () => document.documentElement.toggleAttribute('data-demo-stale', !isCurrent());
    const afterPrint = () => document.documentElement.removeAttribute('data-demo-stale');
    window.addEventListener('storage', storage);
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('beforeprint', beforePrint);
    window.addEventListener('afterprint', afterPrint);
    return () => {
      window.removeEventListener('storage', storage);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('beforeprint', beforePrint);
      window.removeEventListener('afterprint', afterPrint);
      afterPrint();
    };
  }, [key, isCurrent]);

  function acceptLatest() {
    if (!conflict || conflict.unavailable) return false;
    try {
      if (window.localStorage.getItem(key) !== conflict.raw) {
        setConflict(load(scenario));
        return false;
      }
    } catch {
      return false;
    }
    expected.current = conflict.raw;
    setSnapshot(conflict);
    setConflict(null);
    return true;
  }

  async function save(next: DemoState) {
    if (pending.current || snapshot.raw !== expected.current) return false;
    const write = () => {
      if (!isCurrent() || snapshot.raw !== expected.current) return false;
      persistDemoState(next, window.localStorage);
      expected.current = JSON.stringify(next);
      setSnapshot({ raw: expected.current, state: next, unavailable: false });
      setConflict(null);
      return true;
    };
    pending.current = true;
    try {
      return navigator.locks ? await navigator.locks.request(key, write) : write();
    } finally {
      pending.current = false;
    }
  }

  return { state: snapshot.state, unavailable: snapshot.unavailable, conflict, save, acceptLatest, isCurrent };
}
