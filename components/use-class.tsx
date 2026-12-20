"use client";

// components/use-class.tsx
// Shared by the pages: pick a class (remembered in this browser), then load its rows
// (remembered between pages, see lib/class-cache.ts).

import { useCallback, useEffect, useState } from "react";
import { useSession } from "./app-shell";
import { Select } from "./ui";
import type { ClassInfo } from "@/lib/db";
import { fetchClass, peekClass } from "@/lib/class-cache";
import type { ClassRows } from "@/lib/rows";

const KEY = "dropoutradar.class";

// canLeave: asked before switching class (returns false to stay, e.g. unsaved marks)
export function useClassChoice(filter: (c: ClassInfo) => boolean = () => true, canLeave: () => boolean = () => true) {
  const { classes } = useSession();
  const allowed = classes.filter(filter);
  const [chosen, setChosen] = useState<string>("");

  useEffect(() => {
    // Read the remembered class after the page has loaded in the browser
    const t = setTimeout(() => setChosen(localStorage.getItem(KEY) ?? ""), 0);
    return () => clearTimeout(t);
  }, []);

  const classId = allowed.some((c) => c.id === chosen) ? chosen : (allowed[0]?.id ?? "");
  const current = allowed.find((c) => c.id === classId) ?? null;

  function choose(id: string) {
    if (id !== classId && !canLeave()) return;
    setChosen(id);
    localStorage.setItem(KEY, id);
  }

  const picker =
    allowed.length > 1 ? (
      <Select label="Class" value={classId} onChange={choose}>
        {allowed.map((c) => (
          <option key={c.id} value={c.id}>
            Class {c.label}
          </option>
        ))}
      </Select>
    ) : null;

  return { classes: allowed, classId, current, choose, picker };
}

// Forms copy the saved marks into their boxes once, so they only start from rows this new
export const FORM_MAX_AGE = 60_000;

// Reading pages: show the remembered rows at once, and read Supabase again in the background.
// Forms (maxAge given): use remembered rows only if they are new enough, else wait for Supabase.
export function useClassRows(classId: string, maxAge = Infinity) {
  // Remember which class the rows belong to, so a class change never shows the old class
  const [data, setData] = useState<{ classId: string; rows: ClassRows; fresh: boolean } | null>(() => {
    const rows = peekClass(classId, maxAge);
    return rows && { classId, rows, fresh: false };
  });
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!classId) return;
    let active = true;
    const remembered = peekClass(classId, maxAge);
    const show = (rows: ClassRows, fresh: boolean) => {
      if (!active) return;
      setData({ classId, rows, fresh });
      setError("");
    };
    if (remembered) Promise.resolve(remembered).then((r) => show(r, false));
    if (!remembered || maxAge === Infinity) {
      fetchClass(classId)
        .then((r) => show(r, true))
        .catch((e: unknown) => {
          if (active && !remembered) setError(e instanceof Error ? e.message : String(e));
        });
    }
    return () => {
      active = false;
    };
  }, [classId, version, maxAge]);

  const mine = data && data.classId === classId ? data : null;
  const rows = mine?.rows ?? null;
  const fresh = mine?.fresh ?? false; // true = just read from Supabase
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const loading = !!classId && !rows && !error;
  return { rows, fresh, error, loading, reload };
}
