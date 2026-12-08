import { useCallback, useEffect, useRef, useState } from 'react';
import { request, subscribeTrip } from './api';
export function useTrip() {
  const [state, setState] = useState(null),
    [error, setError] = useState(''),
    [syncError, setSyncError] = useState(''),
    [working, setWorking] = useState(false),
    [syncedAt, setSyncedAt] = useState(null);
  const activeId = useRef(null);
  const accept = useCallback((result) => {
    activeId.current = result.trip.id;
    setState((previous) =>
      previous?.trip.id === result.trip.id && previous.trip.version >= result.trip.version
        ? previous
        : result,
    );
    setSyncedAt(new Date());
    setSyncError('');
  }, []);
  const open = useCallback(
    async (body) => {
      setWorking(true);
      setError('');
      try {
        const result = await request(body);
        accept(result);
        return result;
      } catch (e) {
        setError(e.message);
        throw e;
      } finally {
        setWorking(false);
      }
    },
    [accept],
  );
  const refresh = useCallback(async () => {
    const id = activeId.current;
    if (!id) return;
    try {
      const result = await request({ action: 'get', tripId: id });
      if (activeId.current === id) accept(result);
    } catch (e) {
      setSyncError(e.message);
    }
  }, [accept]);
  useEffect(() => {
    if (!state?.trip.id) return;
    const unsubscribe = subscribeTrip(state.trip.id, refresh);
    const timer = setInterval(refresh, 5000);
    const onVisible = () => {
      if (!document.hidden) refresh();
    };
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      unsubscribe();
      clearInterval(timer);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [state?.trip.id, refresh]);
  const mutate = useCallback(
    async (type, data, commandId = crypto.randomUUID()) =>
      open({ action: 'command', tripId: activeId.current, command: { id: commandId, type, data } }),
    [open],
  );
  const leave = () => {
    activeId.current = null;
    setState(null);
    setError('');
    setSyncError('');
  };
  return { state, error, setError, syncError, working, syncedAt, open, mutate, refresh, leave };
}
