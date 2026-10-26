import { useEffect, useState } from "react";

/** Returns `value` after it has stopped changing for `delay` ms.
 *
 *  Used for search so typing does not fire a request per keystroke. */
export function useDebounced<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}
