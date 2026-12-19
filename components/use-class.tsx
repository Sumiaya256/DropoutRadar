"use client";

// components/use-class.tsx
// Shared by the pages: pick a class (remembered in this browser), then load its rows.

import { useCallback, useEffect, useState } from "react";
import { useSession } from "./app-shell";
import { Select } from "./ui";
import { loadClassRows, type ClassInfo } from "@/lib/db";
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

export function useClassRows(classId: string) {
  // Remember which class the rows belong to, so a class change never shows the old class
  const [data, setData] = useState<{ classId: string; rows: ClassRows } | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!classId) return;
    let active = true;
    loadClassRows(classId)
      .then((r) => {
        if (!active) return;
        setData({ classId, rows: r });
        setError("");
      })
      .catch((e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      active = false;
    };
  }, [classId, version]);

  const rows = data && data.classId === classId ? data.rows : null;
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const loading = !!classId && !rows && !error;
  return { rows, error, loading, reload };
}
