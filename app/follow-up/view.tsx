"use client";

// app/follow-up/view.tsx
// Acting on the flags: for each Red or Amber student this week, 4 steps
// (message sent → guardian called back → home visit → attendance check), each "to do" or "done".
// The numbers on top show whether alerts are acted on within 7 days.
// A plan stays on this page until every step is done, even after newer weeks are saved.
// Under a finished step with a note, the note reader sorts what the family said (components/note-reader.tsx).

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { IconCircle, IconCircleCheck } from "@tabler/icons-react";
import { useSession } from "@/components/app-shell";
import { useClassChoice, useClassRows } from "@/components/use-class";
import { NoteReader } from "@/components/note-reader";
import { Button, Card, Dot, LoadState, Notice, PageHeader, PlainStrip, StripBox, inputClass } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { loadRiskRows, saveRiskAssessments } from "@/lib/db";
import { latestWeek, scoreClass, type StudentResult } from "@/lib/risk/from-records";
import { approvedSince, latestPlans, studentsToShow, type ApprovedMessage, type FollowUp, type Step } from "@/lib/follow-up";
import { addDays, dhakaDate, shortDate, todayInDhaka, weekLabel } from "@/lib/dates";

const STEPS: { step: Step; label: string; dueAfter: number }[] = [
  { step: "message_sent", label: "Message to guardian sent", dueAfter: 0 },
  { step: "guardian_called_back", label: "Guardian called back", dueAfter: 3 },
  { step: "home_visit", label: "Home visit", dueAfter: 7 },
  { step: "attendance_check", label: "Attendance check", dueAfter: 28 },
];

export function FollowUpPage() {
  const { me } = useSession();
  const { current, classId, picker } = useClassChoice((c) => c.managed);
  const { rows, fresh, error, loading } = useClassRows(classId);
  const [riskIds, setRiskIds] = useState<Map<string, string>>(new Map());
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [approvals, setApprovals] = useState<ApprovedMessage[]>([]);
  const [approvalProblem, setApprovalProblem] = useState("");
  const [readings, setReadings] = useState<Map<string, unknown>>(new Map()); // follow-up id → confirmed note reading
  const [readingProblem, setReadingProblem] = useState("");
  const [problem, setProblem] = useState("");
  const [ready, setReady] = useState(false);
  const today = todayInDhaka();

  const asOf = rows ? latestWeek(rows.weekly) : null;
  const scored = useMemo(() => (rows && asOf ? scoreClass(rows, asOf) : []), [rows, asOf]);

  const loadFollowUps = useCallback(async () => {
    if (!rows || !asOf) return;
    // Make sure this week's colours are saved (new plans attach to them), then read every plan
    // for this class from any week: a plan stays until all its steps are done.
    // (only from rows just read from Supabase, never from remembered ones)
    if (fresh) await saveRiskAssessments(rows, asOf);
    const ids = rows.students.map((s) => s.id);
    const [risks, res, approved, read] = await Promise.all([
      loadRiskRows(ids, asOf),
      supabase
        .from("follow_up")
        .select("id, assessment_id, step, status, due_date, done_at, note, created_at, risk_assessment!inner(student_id, week_start)")
        .in("risk_assessment.student_id", ids),
      supabase.from("guardian_message_approval").select("student_id, approved_at").in("student_id", ids),
      supabase.from("follow_up").select("id, note_reading, risk_assessment!inner(student_id)").in("risk_assessment.student_id", ids).not("note_reading", "is", null),
    ]);
    if (res.error) throw new Error(res.error.message);
    // Only a hint on the first step: if it cannot be read, the follow-ups still work
    setApprovals((approved.data ?? []) as ApprovedMessage[]);
    setApprovalProblem(approved.error?.message ?? "");
    // Asked apart from the steps: without migration 007 only the note reader stops working
    setReadings(new Map((read.data ?? []).map((x) => [x.id as string, x.note_reading])));
    setReadingProblem(read.error?.message ?? "");
    type Raw = Omit<FollowUp, "student_id" | "week_start"> & { risk_assessment: { student_id: string; week_start: string } };
    setRiskIds(new Map(risks.map((r) => [r.student_id, r.id])));
    setFollowUps(
      ((res.data ?? []) as unknown as Raw[]).map(({ risk_assessment, ...f }) => ({
        ...f,
        student_id: risk_assessment.student_id,
        week_start: risk_assessment.week_start,
      })),
    );
    setReady(true);
  }, [rows, asOf, fresh]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadFollowUps().catch((e: unknown) => setProblem(e instanceof Error ? e.message : String(e)));
    }, 0);
    return () => clearTimeout(t);
  }, [loadFollowUps]);

  async function plan(studentId: string) {
    const assessmentId = riskIds.get(studentId);
    if (!assessmentId) return;
    const { error: e } = await supabase.from("follow_up").insert(
      STEPS.map((s) => ({ assessment_id: assessmentId, step: s.step, due_date: addDays(today, s.dueAfter) })),
      { defaultToNull: false },
    );
    if (e) return setProblem(e.message);
    await loadFollowUps();
  }

  async function markDone(f: FollowUp, note: string) {
    const { error: e } = await supabase
      .from("follow_up")
      .update({ status: "done", done_at: new Date().toISOString(), note: note.trim() || f.note })
      .eq("id", f.id);
    if (e) return setProblem(e.message);
    await loadFollowUps();
  }

  async function undo(f: FollowUp) {
    const { error: e } = await supabase.from("follow_up").update({ status: "to_do", done_at: null }).eq("id", f.id);
    if (e) return setProblem(e.message);
    await loadFollowUps();
  }

  if (!current) {
    return (
      <>
        <PageHeader title="Follow-up" />
        <Notice>Follow-ups are for Class Teachers and the Head Teacher.</Notice>
      </>
    );
  }

  const plans = latestPlans(followUps);
  const flagged = scored.filter((s) => s.risk.level !== "green");
  const show = studentsToShow(
    flagged.map((s) => s.student.id),
    plans,
  );
  const stillOpen = scored.filter((s) => show.stillOpen.includes(s.student.id));
  const done = followUps.filter((f) => f.status === "done");
  const doneIn7 = done.filter((f) => f.done_at && f.done_at.slice(0, 10) <= addDays(f.created_at.slice(0, 10), 7));
  const overdue = followUps.filter((f) => f.status === "to_do" && f.due_date < today);

  const card = (s: StudentResult) => {
    const p = plans.get(s.student.id);
    const flaggedNow = s.risk.level !== "green";
    // A finished plan from an earlier week, and the student is flagged again: offer a new plan
    // The step list shows this plan's week; without a list, show this week's approval above the button
    const showSteps = !!p && (p.open || p.weekStart === asOf);
    const approvedAt = asOf && approvedSince(approvals, s.student.id, showSteps ? p.weekStart : asOf);
    const smsNote = approvedAt ? `SMS approved ${shortDate(dhakaDate(approvedAt))} (demo, not sent)` : "";
    const offerNew = flaggedNow && (!p || (!p.open && p.weekStart !== asOf));
    return (
      <section key={s.student.id}>
        <PlainStrip
          right={
            <span className="inline-flex items-center gap-1.5">
              <Dot level={s.risk.level} /> {s.risk.level === "red" ? "Red" : s.risk.level === "amber" ? "Amber" : "Green"} now
            </span>
          }
        >
          {s.student.name} · Roll {s.student.roll}
        </PlainStrip>
        <StripBox className="px-4 py-3">
          <p className="mb-2 text-sm text-muted">
            {s.risk.reasons.length ? s.risk.reasons.join(" · ") : "No warning signs this week"} ·{" "}
            <Link href={`/students/${s.student.id}`} className="text-brand">
              open student
            </Link>
            {s.student.guardian_name && ` · Guardian ${s.student.guardian_name}`}
          </p>
          {p && (
            <>
              {p.weekStart !== asOf && (
                <p className="mb-2 text-xs text-muted">
                  Planned when flagged in the week of {weekLabel(p.weekStart)}
                  {p.open ? "" : " · all steps done"}
                </p>
              )}
              {showSteps && (
                <ol className="relative ml-2 border-l border-line pl-5">
                  {STEPS.map(({ step, label }) => (
                    <StepRow key={step} label={label} f={p.steps.find((f) => f.step === step)} today={today} hint={step === "message_sent" ? smsNote : ""} readings={readingProblem ? null : readings} onSaved={loadFollowUps} onDone={markDone} onUndo={undo} />
                  ))}
                </ol>
              )}
            </>
          )}
          {!showSteps && smsNote && <p className="mb-2 text-sm text-green">{smsNote}</p>}
          {offerNew && (
            <Button variant="secondary" onClick={() => plan(s.student.id)} className={p ? "mt-2" : ""}>
              {p ? "Plan a new follow-up" : "Plan follow-up"}
            </Button>
          )}
        </StripBox>
      </section>
    );
  };

  return (
    <>
      <PageHeader
        title="Follow-up"
        subtitle={`Class ${current.label}${asOf ? ` · flagged in the week of ${weekLabel(asOf)}` : ""}`}
        right={picker}
      />
      <LoadState error={error || problem} loading={loading || (!!asOf && !ready)}>
        {!asOf ? (
          <Notice>No week saved yet, so nobody is flagged.</Notice>
        ) : (
          <>
            <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
              <Kpi n={flagged.length} label="flagged students (Red or Amber)" />
              <Kpi n={flagged.filter((s) => plans.get(s.student.id)?.open || plans.get(s.student.id)?.weekStart === asOf).length} label="with a follow-up plan" />
              <Kpi n={doneIn7.length} label="steps done within 7 days" />
              <Kpi n={overdue.length} label="steps overdue" tone={overdue.length ? "red" : undefined} />
            </div>

            {approvalProblem && <Notice tone="warning">Could not read the approved guardian messages: {approvalProblem}</Notice>}
            {readingProblem && <Notice tone="warning">The note reader is off: {readingProblem}</Notice>}
            {flagged.map(card)}
            {flagged.length === 0 && <Notice tone="success">Nobody is Red or Amber this week.</Notice>}

            {stillOpen.length > 0 && (
              <>
                <h2 className="mt-6 mb-2 font-serif text-lg">Still open from earlier weeks</h2>
                <p className="mb-3 text-sm text-muted">Not flagged this week, but their plan has steps left. Finish them or mark what happened.</p>
                {stillOpen.map(card)}
              </>
            )}
            {me.role === "head" && <ByClass />}
          </>
        )}
      </LoadState>
    </>
  );
}

function Kpi({ n, label, tone }: { n: number; label: string; tone?: "red" }) {
  return (
    <Card className="p-3">
      <p className={`tabular font-serif text-3xl ${tone === "red" ? "text-red" : "text-brand"}`}>{n}</p>
      <p className="text-xs text-muted">{label}</p>
    </Card>
  );
}

function StepRow({
  label,
  f,
  today,
  hint,
  readings,
  onSaved,
  onDone,
  onUndo,
}: {
  label: string;
  f: FollowUp | undefined;
  today: string;
  hint?: string;
  readings: Map<string, unknown> | null; // null = the note reader is off
  onSaved: () => Promise<void>;
  onDone: (f: FollowUp, note: string) => void;
  onUndo: (f: FollowUp) => void;
}) {
  const [note, setNote] = useState("");
  const isDone = f?.status === "done";
  const late = f && !isDone && f.due_date < today;
  return (
    <li className="mb-3 last:mb-0">
      <span className="absolute -left-[11px] mt-0.5 bg-white">
        {isDone ? <IconCircleCheck size={20} className="text-green" aria-hidden /> : <IconCircle size={20} className="text-muted" aria-hidden />}
      </span>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium">{label}</span>
        <span className={`text-xs ${late ? "text-red" : "text-muted"}`}>
          {!f ? "not planned" : isDone ? `done ${shortDate(f.done_at!.slice(0, 10))}` : `due ${shortDate(f.due_date)}${late ? " · overdue" : ""}`}
        </span>
      </div>
      {hint && <p className="text-xs text-green">{hint}</p>}
      {f?.note && <p className="text-xs text-muted">Note: {f.note}</p>}
      {f?.note && isDone && readings && <NoteReader key={f.note} followUpId={f.id} note={f.note} saved={readings.get(f.id)} onSaved={onSaved} />}
      {f && !isDone && (
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What the family said (no names)"
            maxLength={200}
            className={`${inputClass} w-full max-w-sm py-1 text-sm`}
          />
          <Button variant="success" onClick={() => onDone(f, note)} className="py-1">
            Mark done
          </Button>
        </div>
      )}
      {f && isDone && (
        <button type="button" onClick={() => onUndo(f)} className="text-xs text-brand">
          Undo
        </button>
      )}
    </li>
  );
}

// Head Teacher: follow-ups done per class, across the school
function ByClass() {
  const [rows, setRows] = useState<{ label: string; done: number; total: number }[] | null>(null);
  useEffect(() => {
    supabase
      .from("follow_up")
      .select("status, risk_assessment(student(classroom(class_level, section)))")
      .then(({ data }) => {
        const counts = new Map<string, { done: number; total: number }>();
        for (const r of (data ?? []) as unknown as {
          status: string;
          risk_assessment: { student: { classroom: { class_level: number; section: string } } } | null;
        }[]) {
          const c = r.risk_assessment?.student.classroom;
          if (!c) continue;
          const key = `${c.class_level}-${c.section}`;
          const v = counts.get(key) ?? { done: 0, total: 0 };
          v.total += 1;
          if (r.status === "done") v.done += 1;
          counts.set(key, v);
        }
        setRows([...counts.entries()].sort().map(([label, v]) => ({ label, ...v })));
      });
  }, []);
  if (!rows || rows.length === 0) return null;
  return (
    <>
      <PlainStrip>Follow-up steps done, by class</PlainStrip>
      <StripBox className="space-y-3 px-4 py-3">
        {rows.map((r) => (
          <div key={r.label}>
            <div className="flex justify-between text-sm">
              <span className="font-medium">Class {r.label}</span>
              <span className="tabular text-muted">
                {r.done} of {r.total} done
              </span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-side">
              <div className="h-2 rounded-full bg-brand" style={{ width: `${r.total ? (r.done / r.total) * 100 : 0}%` }} />
            </div>
          </div>
        ))}
      </StripBox>
    </>
  );
}
