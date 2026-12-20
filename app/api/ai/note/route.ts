// app/api/ai/note/route.ts
// The note reader for one follow-up note (lib/ai/note.ts).
// 1. Only the student's Class Teacher or the Head Teacher may ask.
// 2. The note comes from our database, never from the browser.
// 3. Phone numbers and saved names are taken out before the AI sees it.
// 4. Nothing is saved here: the teacher confirms first (components/note-reader.tsx).

import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { askChecked } from "@/lib/ai/ask";
import { checkReading, cleanNote, notePrompt } from "@/lib/ai/note";
import { dhakaDate } from "@/lib/dates";

export const maxDuration = 75; // a little longer than our own limit in lib/ai/ask.ts

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return refuse("Log in first.", 401);
  const body = (await request.json().catch(() => null)) as { followUpId?: unknown } | null;
  const id = body?.followUpId;
  if (typeof id !== "string" || !UUID.test(id)) return refuse("Follow-up missing.", 400);

  // A connection with this teacher's login, so the database rules (003_policies.sql) apply here too
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  try {
    const { data: auth } = await db.auth.getUser(token);
    if (!auth.user) return refuse("Your login has ended. Log in again.", 401);

    const found = await db
      .from("follow_up")
      .select("note, done_at, created_at, risk_assessment!inner(student_id, student!inner(name, guardian_name))")
      .eq("id", id)
      .maybeSingle();
    if (found.error) throw new Error(found.error.message);
    const row = found.data as unknown as {
      note: string | null;
      done_at: string | null;
      created_at: string;
      risk_assessment: { student_id: string; student: { name: string; guardian_name: string | null } };
    } | null;
    if (!row) return refuse("Follow-up not found.", 404);
    const { student_id, student } = row.risk_assessment;
    const allowed = await db.rpc("manages_student", { p_student: student_id });
    if (allowed.error) throw new Error(allowed.error.message);
    if (allowed.data !== true) return refuse("Only the Class Teacher or Head Teacher can ask for this student.", 403);
    if (!row.note?.trim()) return refuse("There is no note to read.", 400);

    const note = cleanNote(row.note, [student.name, student.guardian_name]);
    const day = dhakaDate(row.done_at ?? row.created_at);
    const apiKey = process.env.OPENROUTER_API_KEY;
    const asked = apiKey
      ? await askChecked(notePrompt(note), (raw) => checkReading(raw, note, day), apiKey)
      : { ok: false as const, problem: "OPENROUTER_API_KEY is missing" };
    if (!asked.ok) {
      // For us, in the server log. The teacher can still choose the reason by hand.
      console.warn(`Note reader: no usable answer (${asked.problem})`);
      return NextResponse.json({ reading: null });
    }
    return NextResponse.json({ reading: asked.answer, model: asked.model });
  } catch (e) {
    console.error("Note reader:", e instanceof Error ? e.message : e);
    return refuse("Could not read this note. Try again.", 500);
  }
}
