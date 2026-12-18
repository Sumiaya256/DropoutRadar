"use client";

// app/entry/view.tsx
// Weekly entry, by role:
//   Class Teacher (or Head): attendance (tap a day: absent → excused → present) and fees, whole class at once
//   Subject Teacher: one homework or test at a time; total marks once, then each student's marks or NS

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { IconCheck, IconFileSpreadsheet } from "@tabler/icons-react";
import { useSession } from "@/components/app-shell";
import { useClassChoice, useClassRows } from "@/components/use-class";
import { Button, Field, Footnote, LoadState, Notice, PageHeader, PlainStrip, Select, StripBox, inputClass } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { saveRiskAssessments, loadClassRows } from "@/lib/db";
import { SCHOOL_DAYS, addDays, shortDate, todayInDhaka, weekLabel, weekStartOf } from "@/lib/dates";
import { checkMark, nextMark, nextTitle, readDays, writeDays, type Day, type DayMark } from "@/lib/entry";
import type { ClassRows } from "@/lib/rows";
import type { ClassInfo } from "@/lib/db";

export function EntryPage() {
  const { classes } = useSession();
  const canAttendance = classes.some((c) => c.managed);
  const canMarks = classes.some((c) => c.mySubjects.length > 0);
  const [tab, setTab] = useState<"attendance" | "marks">(canAttendance ? "attendance" : "marks");

  if (!canAttendance && !canMarks) {
    return (
      <>
        <PageHeader title="Weekly entry" />
        <Notice>You have no class or subject to enter yet. Ask the Head Teacher.</Notice>
      </>
    );
  }

  return (
    <>
      {canAttendance && canMarks && (
        <div className="mb-4 inline-flex rounded-full bg-side p-1 text-sm" role="tablist">
          {(["attendance", "marks"] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`rounded-full px-4 py-1.5 ${tab === t ? "bg-white font-medium shadow-sm" : "text-muted"}`}
            >
              {t === "attendance" ? "Attendance and fees" : "Homework and tests"}
            </button>
          ))}
        </div>
      )}
      {tab === "attendance" && canAttendance ? <Attendance /> : <Marks />}
    </>
  );
}

// ---------- Attendance and fees (Class Teacher) ----------

function Attendance() {
  const { current, classId, picker } = useClassChoice((c) => c.managed);
  const { rows, error, loading } = useClassRows(classId);
  const thisWeek = weekStartOf(todayInDhaka());
  const [week, setWeek] = useState(thisWeek);
  const weeks = [0, 1, 2, 3, 4, 5].map((i) => addDays(thisWeek, -7 * i));

  return (
    <>
      <PageHeader
        title="Weekly entry"
        subtitle={current ? `Class ${current.label} · attendance and fees` : undefined}
        right={
          <div className="flex flex-wrap items-center gap-3">
            {picker}
            <Select label="Week" value={week} onChange={setWeek}>
              {weeks.map((w) => (
                <option key={w} value={w}>
                  {weekLabel(w)}
                  {w === thisWeek ? " (this week)" : ""}
                </option>
              ))}
            </Select>
          </div>
        }
      />
      <LoadState error={error} loading={loading}>
        {rows && current && <AttendanceForm key={`${classId}-${week}`} rows={rows} week={week} cls={current} />}
      </LoadState>
    </>
  );
}

type RowState = { marks: Record<Day, DayMark>; fees: string };

function AttendanceForm({ rows, week, cls }: { rows: ClassRows; week: string; cls: ClassInfo }) {
  const router = useRouter();
  const saved = rows.weekly.filter((w) => w.week_start === week);
  const [state, setState] = useState<Record<string, RowState>>(() =>
    Object.fromEntries(
      rows.students.map((s) => {
        const mine = saved.find((w) => w.student_id === s.id);
        // Fees start from this week's record, or the student's latest record before it
        const before = rows.weekly
          .filter((w) => w.student_id === s.id && w.week_start < week)
          .sort((a, b) => b.week_start.localeCompare(a.week_start))[0];
        return [s.id, { marks: readDays(mine), fees: String(mine?.fee_months_due ?? before?.fee_months_due ?? 0) }];
      }),
    ),
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  function tap(studentId: string, day: Day) {
    setState((s) => ({ ...s, [studentId]: { ...s[studentId], marks: { ...s[studentId].marks, [day]: nextMark(s[studentId].marks[day]) } } }));
  }

  async function save() {
    setMessage(null);
    const bad = rows.students.filter((s) => !/^\d{1,2}$/.test(state[s.id].fees) || Number(state[s.id].fees) > 12);
    if (bad.length) {
      setMessage({ tone: "error", text: `Fees must be a whole number of months from 0 to 12. Check roll ${bad.map((b) => b.roll).join(", ")}.` });
      return;
    }
    setBusy(true);
    // One request = one database statement: all 20 rows save together, or none do.
    const payload = rows.students.map((s) => {
      const d = writeDays(state[s.id].marks);
      return {
        student_id: s.id,
        week_start: week,
        unexplained_absences: d.unexplained,
        excused_absences: d.excused,
        absent_days: d.absent_days,
        fee_months_due: Number(state[s.id].fees),
        source: "typed",
        import_id: null,
      };
    });
    const { error } = await supabase.from("weekly_record").upsert(payload, { onConflict: "student_id,week_start", defaultToNull: false });
    if (error) {
      setBusy(false);
      setMessage({ tone: "error", text: `Nothing was saved: ${error.message}` });
      return;
    }
    // Recalculate this week's colours from the fresh data, then show the risk list
    try {
      const fresh = await loadClassRows(cls.id);
      await saveRiskAssessments(fresh, week);
    } catch {
      // The week is saved; the risk list recalculates colours itself when it opens.
    }
    router.push("/risk");
  }

  const label: Record<DayMark, string> = { present: "✓", absent: "A", excused: "E" };
  const style: Record<DayMark, string> = {
    present: "bg-brand text-white",
    absent: "bg-red-bg text-red border border-red/40",
    excused: "bg-amber-bg text-amber border border-amber/40",
  };

  return (
    <>
      <Notice>
        Tap a day to mark it: <b>A</b> = absent without explanation, <b>E</b> = excused (the family told the school), tap again for present.{" "}
        {saved.length > 0 ? `This week was saved before; saving again replaces it.` : "This week is not saved yet."}
      </Notice>
      <PlainStrip right={<span>{rows.students.length} students</span>}>Week of {weekLabel(week)}</PlainStrip>
      <StripBox>
        <div className="hidden grid-cols-[2.5rem_1fr_repeat(5,2.75rem)_5.5rem] items-center gap-2 border-b border-line-soft px-4 py-2 text-xs text-muted md:grid">
          <span>Roll</span>
          <span>Name</span>
          {SCHOOL_DAYS.map((d, i) => (
            <span key={d} className="text-center">
              {d} {shortDate(addDays(week, i)).split(" ")[0]}
            </span>
          ))}
          <span className="text-center">Fees due</span>
        </div>
        {rows.students.map((s) => (
          <div
            key={s.id}
            className="grid grid-cols-[2rem_1fr] items-center gap-x-2 gap-y-2 border-b border-line-soft px-4 py-3 last:border-b-0 md:grid-cols-[2.5rem_1fr_repeat(5,2.75rem)_5.5rem]"
          >
            <span className="tabular text-sm text-muted">{s.roll}</span>
            <span className="font-medium">
              {s.name}
              {s.repeating_class && <span className="ml-2 text-xs font-normal text-muted">repeating</span>}
            </span>
            <div className="col-span-2 flex items-end gap-2 md:contents">
              {SCHOOL_DAYS.map((d) => (
                <div key={d} className="flex flex-col items-center gap-1">
                  <span className="text-xs text-muted md:hidden">{d}</span>
                  <button
                    type="button"
                    onClick={() => tap(s.id, d)}
                    aria-label={`${s.name}, ${d}: ${state[s.id].marks[d]}`}
                    className={`h-10 w-10 rounded-lg text-sm font-medium md:mx-auto ${style[state[s.id].marks[d]]}`}
                  >
                    {label[state[s.id].marks[d]]}
                  </button>
                </div>
              ))}
              <label className="ml-auto flex flex-col items-center gap-1 md:ml-0">
                <span className="text-xs text-muted md:hidden">Fees due</span>
                <span className="flex items-center gap-1">
                  <input
                    inputMode="numeric"
                    value={state[s.id].fees}
                    onChange={(e) => setState((st) => ({ ...st, [s.id]: { ...st[s.id], fees: e.target.value } }))}
                    aria-label={`${s.name}, months of fees due`}
                    className={`${inputClass} tabular h-10 w-14 px-2 text-center`}
                  />
                  <span className="text-xs text-muted">mo</span>
                </span>
              </label>
            </div>
          </div>
        ))}
      </StripBox>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Footnote>Repeating the class is set once a year in the class list. It counts in every week&apos;s risk score.</Footnote>
        <Button onClick={save} disabled={busy}>
          <IconCheck size={18} aria-hidden /> {busy ? "Saving…" : "Save week and see risk list"}
        </Button>
      </div>
    </>
  );
}

// ---------- Homework and tests (Subject Teacher) ----------

function Marks() {
  const { current, classId, picker } = useClassChoice((c) => c.mySubjects.length > 0);
  const { rows, error, loading, reload } = useClassRows(classId);
  const [subjectId, setSubjectId] = useState("");
  const subjects = current?.mySubjects ?? [];
  const subject = subjects.find((s) => s.id === subjectId) ?? subjects[0];

  return (
    <>
      <PageHeader
        title="Weekly entry"
        subtitle={current ? `Class ${current.label} · homework and test marks` : undefined}
        right={
          <div className="flex flex-wrap items-center gap-3">
            {picker}
            {subjects.length > 1 && (
              <Select label="Subject" value={subject?.id ?? ""} onChange={setSubjectId}>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            )}
          </div>
        }
      />
      <p className="mb-4 flex items-center gap-1.5 text-sm">
        <IconFileSpreadsheet size={16} className="text-brand" aria-hidden />
        <Link href="/import" className="font-medium text-brand">
          Or upload an Excel sheet
        </Link>
      </p>
      <LoadState error={error} loading={loading}>
        {rows && current && subject && (
          <MarksForm key={`${classId}-${subject.id}`} rows={rows} cls={current} subjectId={subject.id} subjectName={subject.name} onSaved={reload} />
        )}
      </LoadState>
    </>
  );
}

function MarksForm({
  rows,
  cls,
  subjectId,
  subjectName,
  onSaved,
}: {
  rows: ClassRows;
  cls: ClassInfo;
  subjectId: string;
  subjectName: string;
  onSaved: () => void;
}) {
  const list = useMemo(
    () =>
      rows.assessments
        .filter((a) => a.subject_id === subjectId)
        .sort((a, b) => b.given_on.localeCompare(a.given_on) || b.title.localeCompare(a.title, "en", { numeric: true })),
    [rows, subjectId],
  );
  const [pick, setPick] = useState<string>("new-homework");
  const isNew = pick.startsWith("new-");
  const kind = isNew ? (pick === "new-test" ? "test" : "homework") : (list.find((a) => a.id === pick)?.kind ?? "homework");
  const existing = isNew ? undefined : list.find((a) => a.id === pick);

  // Total marks pre-filled from the last homework or test of the same kind, always editable
  const lastOfKind = list.find((a) => a.kind === kind);
  const [title, setTitle] = useState(() => nextTitle("homework", list.filter((a) => a.kind === "homework").map((a) => a.title)));
  const [total, setTotal] = useState(String(list.find((a) => a.kind === "homework")?.total_marks ?? 10));
  const [givenOn, setGivenOn] = useState(todayInDhaka());
  const [cells, setCells] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "success" | "warning"; text: string } | null>(null);

  function choose(value: string) {
    setPick(value);
    setMessage(null);
    if (value.startsWith("new-")) {
      const k = value === "new-test" ? "test" : "homework";
      setTitle(nextTitle(k, list.filter((a) => a.kind === k).map((a) => a.title)));
      setTotal(String(list.find((a) => a.kind === k)?.total_marks ?? (k === "test" ? 50 : 10)));
      setGivenOn(todayInDhaka());
      setCells({});
    } else {
      const a = list.find((x) => x.id === value)!;
      setTitle(a.title);
      setTotal(String(a.total_marks));
      setGivenOn(a.given_on);
      const res = rows.results.filter((r) => r.assessment_id === a.id);
      setCells(
        Object.fromEntries(
          res.map((r) => [r.student_id, r.status === "not_submitted" ? "NS" : String(r.marks ?? "")]),
        ),
      );
    }
  }

  const totalNum = Number(total);
  const totalOk = /^\d+(\.\d{1,2})?$/.test(total.trim()) && totalNum > 0;
  const checks = rows.students.map((s) => ({ s, c: totalOk ? checkMark(cells[s.id] ?? "", totalNum) : ({ kind: "empty" } as const) }));
  const errors = checks.filter((x) => x.c.kind === "error");
  const empty = checks.filter((x) => x.c.kind === "empty");

  async function save() {
    setMessage(null);
    if (!title.trim()) return setMessage({ tone: "error", text: "Give the homework or test a title, e.g. HW 19." });
    if (!totalOk) return setMessage({ tone: "error", text: "Total marks must be a number above 0." });
    if (errors.length) return setMessage({ tone: "error", text: "Fix the marks shown in red first. Nothing was saved." });
    const filled = checks.filter((x) => x.c.kind === "marks" || x.c.kind === "not_submitted");
    if (filled.length === 0) return setMessage({ tone: "error", text: "Enter at least one student's marks or NS." });

    setBusy(true);
    const { error } = await supabase.rpc("save_marks", {
      p_class: cls.id,
      p_subject: subjectId,
      p_items: [
        {
          kind,
          title: title.trim(),
          given_on: givenOn,
          total_marks: totalNum,
          results: filled.map(({ s, c }) => ({
            student_id: s.id,
            status: c.kind === "marks" ? "submitted" : "not_submitted",
            marks: c.kind === "marks" ? c.marks : null,
          })),
        },
      ],
    });
    setBusy(false);
    if (error) return setMessage({ tone: "error", text: `Nothing was saved: ${error.message}` });
    setMessage({
      tone: empty.length ? "warning" : "success",
      text: `Saved ${filled.length} students for ${subjectName} ${title.trim()}.${
        empty.length ? ` Not filled in yet: roll ${empty.map((x) => x.s.roll).join(", ")}.` : ""
      }`,
    });
    onSaved();
  }

  return (
    <>
      <div className="mb-4 grid gap-3 rounded-lg border border-line bg-white p-4 md:grid-cols-4">
        <Field label="Homework or test">
          <select value={pick} onChange={(e) => choose(e.target.value)} className={inputClass}>
            <option value="new-homework">New homework</option>
            <option value="new-test">New test</option>
            {list.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title} · {shortDate(a.given_on)} · out of {a.total_marks}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Title">
          <input value={title} onChange={(e) => setTitle(e.target.value)} disabled={!isNew} className={inputClass} />
        </Field>
        <Field label="Given on">
          <input type="date" value={givenOn} onChange={(e) => setGivenOn(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Total marks (once for everyone)" hint={isNew && lastOfKind ? `Last ${kind}: out of ${lastOfKind.total_marks}` : undefined}>
          <input inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} className={`${inputClass} tabular`} />
        </Field>
      </div>

      <PlainStrip right={<span>{existing ? "editing saved marks" : "new"}</span>}>
        {subjectName} · {title || "untitled"} · out of {totalOk ? totalNum : "?"}
      </PlainStrip>
      <StripBox>
        {checks.map(({ s, c }) => (
          <div key={s.id} className="grid grid-cols-[2.5rem_1fr_auto] items-center gap-3 border-b border-line-soft px-4 py-2 last:border-b-0">
            <span className="tabular text-sm text-muted">{s.roll}</span>
            <span>
              {s.name}
              {c.kind === "error" && <span className="block text-xs text-red">{c.message}</span>}
            </span>
            <span className="flex items-center gap-2">
              <input
                value={cells[s.id] ?? ""}
                onChange={(e) => setCells((x) => ({ ...x, [s.id]: e.target.value }))}
                aria-label={`${s.name}, marks out of ${total}`}
                placeholder="–"
                className={`${inputClass} tabular h-10 w-20 text-center ${c.kind === "error" ? "border-red" : ""}`}
              />
              <button
                type="button"
                onClick={() => setCells((x) => ({ ...x, [s.id]: (x[s.id] ?? "").toUpperCase() === "NS" ? "" : "NS" }))}
                className={`h-10 rounded-lg px-2.5 text-xs font-medium ${(cells[s.id] ?? "").toUpperCase() === "NS" ? "bg-amber-bg text-amber" : "bg-side text-muted"}`}
              >
                NS
              </button>
            </span>
          </div>
        ))}
      </StripBox>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Footnote>
          NS = not submitted. 0 is a real mark. An empty box is &quot;not filled in&quot; and is never guessed. DropoutRadar works out every percentage.
        </Footnote>
        <Button onClick={save} disabled={busy}>
          <IconCheck size={18} aria-hidden /> {busy ? "Saving…" : "Save marks"}
        </Button>
      </div>
    </>
  );
}
