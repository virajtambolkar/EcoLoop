import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

const IslandContext = createContext({
  notification: null,
  pinned: false,
  setPinned: () => {},
  togglePinned: () => {},
  notify: () => {},
  dismiss: () => {},
});

export function IslandProvider({ children }) {
  const [notification, setNotification] = useState(null);
  const [pinned, setPinned] = useState(false);
  const timerRef = useRef(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const dismiss = useCallback(() => {
    clearTimer();
    setNotification(null);
    setPinned(false);
  }, [clearTimer]);

  const notify = useCallback(
    ({ title, subtitle = '', type = 'success', icon = null, durationMs = 4200 }) => {
      clearTimer();
      setNotification({
        id: `island-${Date.now()}`,
        title,
        subtitle,
        type,
        icon,
      });

      if (durationMs > 0) {
        timerRef.current = setTimeout(() => {
          setNotification(null);
        }, durationMs);
      }
    },
    [clearTimer]
  );

  const togglePinned = useCallback(() => {
    setPinned((prev) => !prev);
  }, []);

  useEffect(() => () => clearTimer(), [clearTimer]);

  const value = useMemo(
    () => ({
      notification,
      pinned,
      setPinned,
      togglePinned,
      notify,
      dismiss,
    }),
    [notification, pinned, togglePinned, notify, dismiss]
  );

  return (
    <IslandContext.Provider value={value}>{children}</IslandContext.Provider>
  );
}

export function useIsland() {
  return useContext(IslandContext);
}
