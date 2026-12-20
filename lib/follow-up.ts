// lib/follow-up.ts
// Which follow-up plan to show for each student.
// A plan belongs to the week the student was flagged. It stays on the Follow-up page until every
// step is done, even after newer weeks are saved (the home visit is due in 7 days, the
// attendance check in 4 weeks, so a plan always outlives its week).

import { dhakaDate } from "./dates";

export type Step = "message_sent" | "guardian_called_back" | "home_visit" | "attendance_check";

export type FollowUp = {
  id: string;
  assessment_id: string; // the risk_assessment row (one student, one week)
  step: Step;
  status: "to_do" | "done";
  due_date: string;
  done_at: string | null;
  note: string | null;
  created_at: string;
  student_id: string;
  week_start: string;
};

export type Plan = { assessmentId: string; weekStart: string; steps: FollowUp[]; open: boolean };

// Each student's newest plan (by the week it was made for)
export function latestPlans(followUps: FollowUp[]): Map<string, Plan> {
  const byWeek = new Map<string, Plan>(); // key: student|week
  for (const f of followUps) {
    const k = `${f.student_id}|${f.week_start}`;
    const p = byWeek.get(k) ?? { assessmentId: f.assessment_id, weekStart: f.week_start, steps: [], open: false };
    p.steps.push(f);
    if (f.status === "to_do") p.open = true;
    byWeek.set(k, p);
  }
  const out = new Map<string, Plan>();
  for (const [k, p] of byWeek) {
    const student = k.split("|")[0];
    const best = out.get(student);
    if (!best || p.weekStart > best.weekStart) out.set(student, p);
  }
  return out;
}

// Who is on the page: everyone flagged this week, plus anyone whose plan still has steps to do
export function studentsToShow(flagged: string[], plans: Map<string, Plan>): { flagged: string[]; stillOpen: string[] } {
  const set = new Set(flagged);
  const stillOpen = [...plans.entries()].filter(([id, p]) => p.open && !set.has(id)).map(([id]) => id);
  return { flagged, stillOpen };
}

export type ApprovedMessage = { student_id: string; approved_at: string };

// The newest guardian message approved for this student since a plan's week began (null if none).
// An approval from before that week belongs to an older plan.
export function approvedSince(approvals: ApprovedMessage[], studentId: string, weekStart: string): string | null {
  const times = approvals.filter((a) => a.student_id === studentId && dhakaDate(a.approved_at) >= weekStart).map((a) => a.approved_at);
  return times.sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
}
