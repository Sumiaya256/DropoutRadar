// lib/class-cache.ts
// Remembers each class's rows while the app is open, so going from page to page is instant.
// It lives in the browser's memory only: reloading the tab or logging out empties it.
// Supabase stays the truth: after every save the class is forgotten and read again.

import { loadClassRows, loadImportNames, loadStaffNames } from "./db";
import type { ClassRows, StudentRow } from "./rows";

type Entry = { rows: ClassRows; at: number };
const saved = new Map<string, Entry>();
const loading = new Map<string, Promise<ClassRows>>();
let version = 0; // goes up when something is forgotten, so an older answer still on its way is not kept

// The remembered rows, if they are not older than maxAge (milliseconds)
export function peekClass(classId: string, maxAge = Infinity): ClassRows | null {
  const e = saved.get(classId);
  return e && Date.now() - e.at <= maxAge ? e.rows : null;
}

// A student of a remembered class
export function peekStudent(studentId: string): { classId: string; student: StudentRow; rows: ClassRows } | null {
  for (const [classId, { rows }] of saved) {
    const student = rows.students.find((s) => s.id === studentId);
    if (student) return { classId, student, rows };
  }
  return null;
}

// Read the class from Supabase and remember it. Two pages asking at once share one request.
export function fetchClass(classId: string): Promise<ClassRows> {
  const running = loading.get(classId);
  if (running) return running;
  const started = version;
  const request: Promise<ClassRows> = loadClassRows(classId)
    .then((rows) => {
      if (started !== version) return rows;
      // Nothing changed: keep the same object, so the page does not redraw
      const old = saved.get(classId)?.rows;
      const same = old && JSON.stringify(old) === JSON.stringify(rows) ? old : rows;
      saved.set(classId, { rows: same, at: Date.now() });
      return same;
    })
    .finally(() => {
      if (loading.get(classId) === request) loading.delete(classId);
    });
  loading.set(classId, request);
  return request;
}

// Call right after saving attendance or marks
export function forgetClass(classId: string): void {
  version += 1;
  saved.delete(classId);
  loading.delete(classId);
}

// Call when someone logs in or out: the next person may see different rows
export function forgetAll(): void {
  version += 1;
  saved.clear();
  loading.clear();
  names = null;
}

// ---------- Teacher names and Excel file names (the "Entered by" text on the student page) ----------

export type Names = { staff: Map<string, string>; files: Map<string, string> };
let names: Names | null = null;

export const peekNames = (): Names | null => names;

export async function fetchNames(): Promise<Names> {
  const started = version;
  const [staff, files] = await Promise.all([loadStaffNames(), loadImportNames()]);
  const now = { staff, files };
  if (started === version) names = now;
  return now;
}
