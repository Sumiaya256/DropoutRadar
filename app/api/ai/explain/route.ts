// app/api/ai/explain/route.ts
// The AI explanation for one student (based on Sumiaya's first version).
// 1. Who is asking? Only the student's Class Teacher or the Head Teacher may spend an AI request.
// 2. The facts come from our database, never from the browser.
// 3. The AI writes 2 or 3 possible reasons and one action; our code checks the answer (lib/ai/check.ts).
// 4. A good answer is saved, so opening the page again uses no new request.
// If anything goes wrong with the AI, the teacher gets our ready-made text instead.

import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { askAi } from "@/lib/ai/ask";
import { buildBrief } from "@/lib/ai/brief";
import { backupFor, readSaved, toSaved } from "@/lib/ai/check";
import { todayInDhaka, weekStartOf } from "@/lib/dates";
import { loadClassRows, saveRiskAssessments } from "@/lib/db";

// Free models can be slow: let the server wait a little longer than our own limit (55 seconds, lib/ai/ask.ts)
export const maxDuration = 75;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return refuse("Log in first.", 401);

  const body = (await request.json().catch(() => null)) as { studentId?: unknown; week?: unknown; again?: unknown } | null;
  const studentId = body?.studentId;
  const week = body?.week;
  if (typeof studentId !== "string" || !UUID.test(studentId) || typeof week !== "string" || !DAY.test(week)) {
    return refuse("Student or week missing.", 400);
  }
  if (Number.isNaN(Date.parse(week)) || weekStartOf(week) !== week || week > todayInDhaka()) return refuse("That is not a school week.", 400);

  // A connection with this teacher's login, so the database rules (003_policies.sql) apply here too
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  try {
    const { data: auth } = await db.auth.getUser(token);
    if (!auth.user) return refuse("Your login has ended. Log in again.", 401);
    const allowed = await db.rpc("manages_student", { p_student: studentId });
    if (allowed.error) throw new Error(allowed.error.message);
    if (allowed.data !== true) return refuse("Only the Class Teacher or Head Teacher can ask for this student.", 403);

    const found = await db.from("student").select("class_id").eq("id", studentId).maybeSingle();
    if (found.error) throw new Error(found.error.message);
    if (!found.data) return refuse("Student not found.", 404);

    const rows = await loadClassRows(found.data.class_id, db, studentId);
    const student = rows.students[0];
    if (!student) return refuse("Student not found.", 404);
    const brief = buildBrief(rows, student, week);
    if (!brief) return refuse("No warning signs or gaps, so there is nothing to explain.", 400);

    // The answer is saved next to this week's colour, so make sure that row is there
    await saveRiskAssessments(rows, week, db);
    const row = () => db.from("risk_assessment");
    const before = await row().select("ai_explanation").eq("student_id", studentId).eq("week_start", week).maybeSingle();
    if (before.error) throw new Error(before.error.message);
    const saved = readSaved(before.data?.ai_explanation, brief);
    if (saved && saved !== "changed" && body?.again !== true) return NextResponse.json({ suggestion: saved, saved: true });

    const apiKey = process.env.OPENROUTER_API_KEY;
    const asked = apiKey ? await askAi(brief, apiKey) : { ok: false as const, problem: "OPENROUTER_API_KEY is missing" };
    if (!asked.ok) {
      // For us, in the server log. The teacher sees the ready-made text and a plain sentence.
      console.warn(`AI explanation: ready-made text used (${asked.problem})`);
      return NextResponse.json({ suggestion: backupFor(brief), saved: false });
    }

    const at = new Date().toISOString();
    const save = await row().update({ ai_explanation: toSaved(asked.answer, brief, asked.model, at) }).eq("student_id", studentId).eq("week_start", week);
    if (save.error) console.error("AI explanation was not saved:", save.error.message);
    return NextResponse.json({ suggestion: { ...asked.answer, kind: "ai", model: asked.model, at }, saved: !save.error });
  } catch (e) {
    console.error("AI explanation:", e instanceof Error ? e.message : e);
    return refuse("Could not read this student's records. Try again.", 500);
  }
}
