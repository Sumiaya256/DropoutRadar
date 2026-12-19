"use client";

// components/unsaved.tsx
// Stops typed work from being thrown away without a warning.
//   · switching class, subject, week, or homework/test inside the page asks first
//   · closing or reloading the tab asks first (the browser shows its own message)
// Clicking a sidebar link does not ask yet: save first.

import { useEffect, useRef } from "react";

export const UNSAVED = "You have changes that are not saved. Leave them and switch?";

export type Unsaved = ReturnType<typeof useUnsaved>;

export function useUnsaved() {
  const dirty = useRef(false);

  useEffect(() => {
    function warn(e: BeforeUnloadEvent) {
      if (dirty.current) e.preventDefault();
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  return {
    setDirty: (d: boolean) => {
      dirty.current = d;
    },
    // true = fine to switch (nothing unsaved, or the teacher said yes)
    canLeave: () => {
      const ok = !dirty.current || window.confirm(UNSAVED);
      if (ok) dirty.current = false; // the old work is let go
      return ok;
    },
  };
}
