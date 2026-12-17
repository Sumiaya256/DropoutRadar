// lib/auth.ts
// Who is logged in? Reads the teacher's own staff row, classes and subjects.
// Row-level security (003_policies.sql) decides what these queries may return.

import { supabase } from "@/lib/supabase";
import { classLabel, decideRole, type Me } from "@/lib/roles";

type ClassRow = { class_level: number; section: string };
type TeachingRow = { subject: { name: string } | null };

// Returns null when nobody is logged in, or the login is not linked to a teacher.
export async function getMe(): Promise<Me | null> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;

  const { data: staff, error } = await supabase
    .from("staff")
    .select("id, name, is_head_teacher")
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (error || !staff) return null;

  const [classes, teaching] = await Promise.all([
    supabase.from("classroom").select("class_level, section").eq("class_teacher_id", staff.id),
    supabase.from("teaching").select("subject(name)").eq("staff_id", staff.id),
  ]);

  const managed = ((classes.data ?? []) as ClassRow[]).map((c) => classLabel(c.class_level, c.section));
  const subjects = [
    ...new Set(((teaching.data ?? []) as unknown as TeachingRow[]).flatMap((t) => (t.subject ? [t.subject.name] : []))),
  ].sort();

  return {
    staffId: staff.id,
    name: staff.name,
    role: decideRole(staff.is_head_teacher, managed),
    classes: managed,
    subjects,
  };
}