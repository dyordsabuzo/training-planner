import { useCallback, useEffect, useRef } from "react";

// Saves an existing item on its own: `delay` ms after the last change to
// `key`, and straight away on flush (Done / close), unmount or the page being
// hidden. `save` returns false when the form can't be saved yet (e.g. a
// duplicate name), so the same values are tried again next time.
export const useAutosave = (key: string, save: () => boolean, enabled: boolean, delay = 800) => {
  const saveRef = useRef(save);
  saveRef.current = save;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const keyRef = useRef(key);
  keyRef.current = key;
  const savedKey = useRef(key);

  // `force` saves even when nothing tracked changed (e.g. text still typed
  // in a tag box, which isn't part of the key).
  const flush = useCallback((force = false) => {
    if (!enabledRef.current || (!force && keyRef.current === savedKey.current)) return;
    if (saveRef.current()) savedKey.current = keyRef.current;
  }, []);

  useEffect(() => {
    if (!enabled || key === savedKey.current) return;
    const timer = setTimeout(() => flush(), delay);
    return () => clearTimeout(timer);
  }, [key, enabled, delay, flush]);

  useEffect(() => {
    const flushWhenHidden = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", flushWhenHidden);
    return () => {
      document.removeEventListener("visibilitychange", flushWhenHidden);
      flush();
    };
  }, [flush]);

  return flush;
};
