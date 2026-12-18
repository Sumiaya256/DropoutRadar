"use client";

// app/follow-up/view.tsx
// Acting on the flags: for each Red or Amber student this week, 4 steps
// (message sent → guardian called back → home visit → attendance check), each "to do" or "done".
// The numbers on top show whether alerts are acted on within 7 days.

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { IconCircle, IconCircleCheck } from "@tabler/icons-react";
import { useSession } from "@/components/app-shell";
import { useClassChoice, useClassRows } from "@/components/use-class";
import { Button, Card, Dot, Footnote, LoadState, Notice, PageHeader, PlainStrip, StripBox, inputClass } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { loadRiskRows, saveRiskAssessments } from "@/lib/db";
import { latestWeek, scoreClass } from "@/lib/risk/from-records";
import { addDays, shortDate, todayInDhaka, weekLabel } from "@/lib/dates";

type Step = "message_sent" | "guardian_called_back" | "home_visit" | "attendance_check";
type FollowUp = {
  id: string;
  assessment_id: string;
  step: Step;
  status: "to_do" | "done";
  due_date: string;
  done_at: string | null;
  note: string | null;
  created_at: string;
};

const STEPS: { step: Step; label: string; dueAfter: number }[] = [
  { step: "message_sent", label: "Message to guardian sent", dueAfter: 0 },
  { step: "guardian_called_back", label: "Guardian called back", dueAfter: 3 },
  { step: "home_visit", label: "Home visit", dueAfter: 7 },
  { step: "attendance_check", label: "Attendance check", dueAfter: 28 },
];

export function FollowUpPage() {
  const { me } = useSession();
  const { current, classId, picker } = useClassChoice((c) => c.managed);
  const { rows, error, loading } = useClassRows(classId);
  const [riskIds, setRiskIds] = useState<Map<string, string>>(new Map());
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [problem, setProblem] = useState("");
  const [ready, setReady] = useState(false);
  const today = todayInDhaka();

  const asOf = rows ? latestWeek(rows.weekly) : null;
  const flagged = useMemo(() => (rows && asOf ? scoreClass(rows, asOf).filter((s) => s.risk.level !== "green") : []), [rows, asOf]);

  const loadFollowUps = useCallback(async () => {
    if (!rows || !asOf) return;
    // Make sure this week's colours are saved, then read their ids and the follow-ups attached
    await saveRiskAssessments(rows, asOf);
    const risks = await loadRiskRows(rows.students.map((s) => s.id), asOf);
    const ids = new Map(risks.map((r) => [r.student_id, r.id]));
    const { data, error: e } = await supabase
      .from("follow_up")
      .select("id, assessment_id, step, status, due_date, done_at, note, created_at")
      .in("assessment_id", risks.map((r) => r.id));
    if (e) throw new Error(e.message);
    setRiskIds(ids);
    setFollowUps((data ?? []) as FollowUp[]);
    setReady(true);
  }, [rows, asOf]);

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

  const planned = new Set(followUps.map((f) => f.assessment_id));
  const done = followUps.filter((f) => f.status === "done");
  const doneIn7 = done.filter((f) => f.done_at && f.done_at.slice(0, 10) <= addDays(f.created_at.slice(0, 10), 7));
  const overdue = followUps.filter((f) => f.status === "to_do" && f.due_date < today);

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
              <Kpi n={flagged.filter((s) => planned.has(riskIds.get(s.student.id) ?? "")).length} label="with a follow-up plan" />
              <Kpi n={doneIn7.length} label="steps done within 7 days" />
              <Kpi n={overdue.length} label="steps overdue" tone={overdue.length ? "red" : undefined} />
            </div>

            {flagged.map((s) => {
              const rid = riskIds.get(s.student.id);
              const mine = STEPS.map((st) => ({ ...st, f: followUps.find((f) => f.assessment_id === rid && f.step === st.step) }));
              const hasPlan = mine.some((m) => m.f);
              return (
                <section key={s.student.id}>
                  <PlainStrip
                    right={
                      <span className="inline-flex items-center gap-1.5">
                        <Dot level={s.risk.level} /> {s.risk.level === "red" ? "Red" : "Amber"}
                      </span>
                    }
                  >
                    {s.student.name} · Roll {s.student.roll}
                  </PlainStrip>
                  <StripBox className="px-4 py-3">
                    <p className="mb-2 text-sm text-muted">
                      {s.risk.reasons.join(" · ")} ·{" "}
                      <Link href={`/students/${s.student.id}`} className="text-brand">
                        open student
                      </Link>
                      {s.student.guardian_name && ` · Guardian ${s.student.guardian_name}`}
                    </p>
                    {!hasPlan ? (
                      <Button variant="secondary" onClick={() => plan(s.student.id)}>
                        Plan follow-up
                      </Button>
                    ) : (
                      <ol className="relative ml-2 border-l border-line pl-5">
                        {mine.map(({ step, label, f }) => (
                          <StepRow key={step} label={label} f={f} today={today} onDone={markDone} onUndo={undo} />
                        ))}
                      </ol>
                    )}
                  </StripBox>
                </section>
              );
            })}
            {flagged.length === 0 && <Notice tone="success">Nobody is Red or Amber this week.</Notice>}
            {me.role === "head" && <ByClass />}
            <Footnote>Steps are planned with due dates: message today, call back in 3 days, home visit in 7, attendance check in 4 weeks.</Footnote>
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
  onDone,
  onUndo,
}: {
  label: string;
  f: FollowUp | undefined;
  today: string;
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
      {f?.note && <p className="text-xs text-muted">Note: {f.note}</p>}
      {f && !isDone && (
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note (optional)"
            maxLength={200}
            className={`${inputClass} py-1 text-sm`}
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
