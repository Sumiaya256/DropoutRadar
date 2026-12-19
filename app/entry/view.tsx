"use client";

// app/entry/view.tsx
// Entry, by role:
//   Class Teacher (or Head): daily attendance (one day, tap the absent students), or the weekly grid
//     (tap a day: absent → excused → present) with fees. Both save into the same weekly row.
//   Subject Teacher: one homework or test at a time; total marks once, then each student's mark, NS or AB

import { useMemo, useState } from "react";
import { useUnsaved, type Unsaved } from "@/components/unsaved";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { IconCheck, IconFileSpreadsheet } from "@tabler/icons-react";
import { useSession } from "@/components/app-shell";
import { useClassChoice, useClassRows } from "@/components/use-class";
import { Button, Field, Footnote, LoadState, Notice, PageHeader, PlainStrip, Select, StripBox, inputClass } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { saveRiskAssessments, loadClassRows } from "@/lib/db";
import { SCHOOL_DAYS, addDays, shortDate, todayInDhaka, weekLabel, weekStartOf } from "@/lib/dates";
import {
  DAY_NAME,
  checkMark,
  classDays,
  daysSoFar,
  markText,
  nextMark,
  nextTitle,
  readDays,
  readEntered,
  saveDay,
  weekEntered,
  writeDays,
  type Day,
  type DayMark,
} from "@/lib/entry";
import type { ClassRows } from "@/lib/rows";
import type { ClassInfo } from "@/lib/db";

type Tab = "daily" | "weekly" | "marks";
const TAB_LABEL: Record<Tab, string> = { daily: "Daily attendance", weekly: "Weekly attendance and fees", marks: "Homework and tests" };

export function EntryPage() {
  const { classes } = useSession();
  const canAttendance = classes.some((c) => c.managed);
  const canMarks = classes.some((c) => c.mySubjects.length > 0);
  const [tab, setTab] = useState<Tab>(canAttendance ? "daily" : "marks");
  const guard = useUnsaved(); // one for the whole page, so switching tabs asks too
  const tabs: Tab[] = [...(canAttendance ? (["daily", "weekly"] as const) : []), ...(canMarks ? (["marks"] as const) : [])];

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
      {tabs.length > 1 && (
        <div className="mb-4 inline-flex flex-wrap rounded-full bg-side p-1 text-sm" role="tablist">
          {tabs.map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => t !== tab && guard.canLeave() && setTab(t)}
              className={`rounded-full px-4 py-1.5 ${tab === t ? "bg-white font-medium shadow-sm" : "text-muted"}`}
            >
              {TAB_LABEL[t]}
            </button>
          ))}
        </div>
      )}
      {tab === "daily" && canAttendance ? (
        <Daily guard={guard} />
      ) : tab === "weekly" && canAttendance ? (
        <Attendance guard={guard} />
      ) : (
        <Marks guard={guard} />
      )}
    </>
  );
}

// ---------- Daily attendance (Class Teacher) ----------
// One school day, the whole class: everyone starts present, tap only the absent students.
// Saved into the same weekly row as the weekly grid, so the risk rules read it the same way.

function dayOf(date: string): Day | null {
  const i = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return i <= 4 ? SCHOOL_DAYS[i] : null;
}

// The last school day on or before this date (Friday and Saturday go back to Thursday)
function lastSchoolDay(d: string): string {
  let x = d;
  while (dayOf(x) === null) x = addDays(x, -1);
  return x;
}

function Daily({ guard }: { guard: Unsaved }) {
  const { current, classId, picker } = useClassChoice((c) => c.managed, guard.canLeave);
  const { rows, error, loading, reload } = useClassRows(classId);
  const today = todayInDhaka();
  const [date, setDate] = useState(lastSchoolDay(today));
  const pick = (d: string) => d && d !== date && guard.canLeave() && setDate(d);

  return (
    <>
      <PageHeader
        title="Daily attendance"
        subtitle={current ? `Class ${current.label} · one day at a time` : undefined}
        right={
          <div className="flex flex-wrap items-end gap-3">
            {picker}
            <Field label="Day">
              <input type="date" value={date} max={today} onChange={(e) => pick(e.target.value)} className={inputClass} />
            </Field>
          </div>
        }
      />
      <LoadState error={error} loading={loading}>
        {rows && current && (
          <DailyForm key={`${classId}-${date}`} rows={rows} date={date} today={today} cls={current} onSaved={reload} onDirty={guard.setDirty} onPick={pick} />
        )}
      </LoadState>
    </>
  );
}

function DailyForm({
  rows,
  date,
  today,
  cls,
  onSaved,
  onDirty,
  onPick,
}: {
  rows: ClassRows;
  date: string;
  today: string;
  cls: ClassInfo;
  onSaved: () => void;
  onDirty: (d: boolean) => void;
  onPick: (d: string) => void;
}) {
  const day = dayOf(date);
  const week = weekStartOf(date);
  const saved = rows.weekly.filter((w) => w.week_start === week);
  const { holidays, missing: missingNow } = classDays(saved, week, today);
  const enteredBefore = !!day && saved.some((w) => readEntered(w).entered.has(day));
  const [marks, setMarks] = useState<Record<string, DayMark>>(() =>
    Object.fromEntries(rows.students.map((s) => [s.id, day ? readDays(saved.find((w) => w.student_id === s.id))[day] : "present"])),
  );
  const [noSchool, setNoSchool] = useState(!!day && holidays.includes(day));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "success" | "warning"; text: string } | null>(null);

  if (date > today) return <Notice tone="warning">That day has not happened yet.</Notice>;
  if (!day) {
    const name = new Date(`${date}T00:00:00Z`).getUTCDay() === 5 ? "Friday" : "Saturday";
    return <Notice tone="warning">{shortDate(date, true)} is a {name}: no school. Pick a day from Sunday to Thursday.</Notice>;
  }
  const thisDay: Day = day;

  function tap(studentId: string) {
    setMarks((m) => ({ ...m, [studentId]: nextMark(m[studentId]) }));
    onDirty(true);
  }

  const count = (m: DayMark) => Object.values(marks).filter((x) => x === m).length;

  async function save() {
    setBusy(true);
    setMessage(null);
    const payload = rows.students.map((s) => {
      const existing = saved.find((w) => w.student_id === s.id);
      const before = rows.weekly
        .filter((w) => w.student_id === s.id && w.week_start < week)
        .sort((a, b) => b.week_start.localeCompare(a.week_start))[0];
      return {
        student_id: s.id,
        week_start: week,
        ...saveDay(existing, before?.fee_months_due ?? 0, thisDay, noSchool ? "holiday" : marks[s.id]),
        source: "typed",
        import_id: null,
      };
    });
    // One request = one database statement: the whole class saves together, or nobody does.
    const { error } = await supabase.from("weekly_record").upsert(payload, { onConflict: "student_id,week_start", defaultToNull: false });
    if (error) {
      setBusy(false);
      setMessage({ tone: "error", text: `Nothing was saved: ${error.message}` });
      return;
    }
    try {
      await saveRiskAssessments(await loadClassRows(cls.id), week);
    } catch {
      // The day is saved; the risk list recalculates colours itself when it opens.
    }
    onDirty(false);
    setBusy(false);
    const still = classDays(payload, week, today).missing;
    setMessage({
      tone: still.length ? "warning" : "success",
      text: `${noSchool ? `Saved ${DAY_NAME[thisDay]} as no school.` : `Saved ${DAY_NAME[thisDay]}: ${count("absent")} absent, ${count("excused")} excused, the rest present.`}${
        still.length ? ` Still not entered this week: ${still.map((d) => DAY_NAME[d]).join(", ")}.` : ""
      }`,
    });
    onSaved();
  }

  const otherMissing = missingNow.filter((d) => d !== thisDay);
  const label: Record<DayMark, string> = { present: "Present", absent: "Absent", excused: "Excused" };
  const style: Record<DayMark, string> = {
    present: "bg-brand text-white",
    absent: "bg-red-bg text-red border border-red/40",
    excused: "bg-amber-bg text-amber border border-amber/40",
  };

  return (
    <>
      <Notice>
        Everyone starts as present. Tap a student once for <b>Absent</b> (no explanation), twice for <b>Excused</b> (the family told the school),
        once more for present. {enteredBefore ? "This day was saved before; saving again replaces it." : "This day is not entered yet."}
      </Notice>
      {otherMissing.length > 0 && (
        <Notice tone="warning">
          Also not entered this week:{" "}
          {otherMissing.map((d, i) => (
            <span key={d}>
              {i > 0 && ", "}
              <button type="button" className="font-medium underline" onClick={() => onPick(addDays(week, SCHOOL_DAYS.indexOf(d)))}>
                {DAY_NAME[d]}
              </button>
            </span>
          ))}
          . A day nobody entered counts as neither present nor absent.
        </Notice>
      )}
      <PlainStrip
        right={
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={noSchool}
              onChange={(e) => {
                setNoSchool(e.target.checked);
                onDirty(true);
              }}
            />
            No school this day
          </label>
        }
      >
        {DAY_NAME[thisDay]} {shortDate(date, true)}
        {!noSchool && ` · ${count("absent")} absent · ${count("excused")} excused`}
      </PlainStrip>
      <StripBox>
        {noSchool ? (
          <p className="px-4 py-3 text-sm text-muted">Nobody is marked. This day will not count as an absence for anyone.</p>
        ) : (
          rows.students.map((s) => (
            <div key={s.id} className="grid grid-cols-[2.5rem_1fr_auto] items-center gap-3 border-b border-line-soft px-4 py-2 last:border-b-0">
              <span className="tabular text-sm text-muted">{s.roll}</span>
              <span className="font-medium">{s.name}</span>
              <button
                type="button"
                onClick={() => tap(s.id)}
                aria-label={`${s.name}: ${label[marks[s.id]]}`}
                className={`h-10 w-24 rounded-lg text-sm font-medium ${style[marks[s.id]]}`}
              >
                {label[marks[s.id]]}
              </button>
            </div>
          ))
        )}
      </StripBox>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Footnote>Fees stay on the weekly tab. Holidays and absences here also show on the weekly tab.</Footnote>
        <Button onClick={save} disabled={busy}>
          <IconCheck size={18} aria-hidden /> {busy ? "Saving…" : `Save ${DAY_NAME[thisDay]}`}
        </Button>
      </div>
    </>
  );
}

// ---------- Weekly attendance and fees (Class Teacher) ----------

function Attendance({ guard }: { guard: Unsaved }) {
  const { current, classId, picker } = useClassChoice((c) => c.managed, guard.canLeave);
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
            <Select label="Week" value={week} onChange={(w) => guard.canLeave() && setWeek(w)}>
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
        {rows && current && <AttendanceForm key={`${classId}-${week}`} rows={rows} week={week} cls={current} onDirty={guard.setDirty} />}
      </LoadState>
    </>
  );
}

type RowState = { marks: Record<Day, DayMark>; fees: string };

function AttendanceForm({ rows, week, cls, onDirty }: { rows: ClassRows; week: string; cls: ClassInfo; onDirty: (d: boolean) => void }) {
  const router = useRouter();
  const today = todayInDhaka();
  const saved = rows.weekly.filter((w) => w.week_start === week);
  const soFar = daysSoFar(week, today);
  const { missing, holidays } = classDays(saved, week, today);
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
    onDirty(true);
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
        days_entered: weekEntered(saved.find((w) => w.student_id === s.id), week, today),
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
    onDirty(false);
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
      {missing.length > 0 && (
        <Notice tone="warning">
          Not entered yet: {missing.map((d) => DAY_NAME[d]).join(", ")}. Check those days, then save: saving enters every day up to today.
        </Notice>
      )}
      <PlainStrip right={<span>{rows.students.length} students</span>}>Week of {weekLabel(week)}</PlainStrip>
      <StripBox>
        <div className="hidden grid-cols-[2.5rem_1fr_repeat(5,2.75rem)_5.5rem] items-center gap-2 border-b border-line-soft px-4 py-2 text-xs text-muted md:grid">
          <span>Roll</span>
          <span>Name</span>
          {SCHOOL_DAYS.map((d, i) => (
            <span key={d} className={`text-center leading-tight ${missing.includes(d) ? "text-amber" : ""}`}>
              {d} {shortDate(addDays(week, i)).split(" ")[0]}
              {holidays.includes(d) ? <span className="block text-[10px]">no school</span> : missing.includes(d) ? <span className="block text-[10px]">not entered</span> : !soFar.includes(d) ? <span className="block text-[10px]">later</span> : null}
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
              {SCHOOL_DAYS.map((d) => {
                const closed = holidays.includes(d) || !soFar.includes(d); // no school, or still to come
                return (
                  <div key={d} className="flex flex-col items-center gap-1">
                    <span className="text-xs text-muted md:hidden">{d}</span>
                    <button
                      type="button"
                      disabled={closed}
                      onClick={() => tap(s.id, d)}
                      aria-label={`${s.name}, ${d}: ${closed ? (holidays.includes(d) ? "no school" : "later") : state[s.id].marks[d]}`}
                      className={`h-10 w-10 rounded-lg text-sm font-medium md:mx-auto ${closed ? "bg-side text-muted" : style[state[s.id].marks[d]]}`}
                    >
                      {closed ? "–" : label[state[s.id].marks[d]]}
                    </button>
                  </div>
                );
              })}
              <label className="ml-auto flex flex-col items-center gap-1 md:ml-0">
                <span className="text-xs text-muted md:hidden">Fees due</span>
                <span className="flex items-center gap-1">
                  <input
                    inputMode="numeric"
                    value={state[s.id].fees}
                    onChange={(e) => {
                      onDirty(true);
                      setState((st) => ({ ...st, [s.id]: { ...st[s.id], fees: e.target.value } }));
                    }}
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

function Marks({ guard }: { guard: Unsaved }) {
  const { setDirty, canLeave } = guard;
  const { current, classId, picker } = useClassChoice((c) => c.mySubjects.length > 0, canLeave);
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
              <Select label="Subject" value={subject?.id ?? ""} onChange={(v) => canLeave() && setSubjectId(v)}>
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
          <MarksForm
            key={`${classId}-${subject.id}`}
            rows={rows}
            cls={current}
            subjectId={subject.id}
            subjectName={subject.name}
            onSaved={reload}
            onDirty={setDirty}
            canLeave={canLeave}
          />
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
  onDirty,
  canLeave,
}: {
  rows: ClassRows;
  cls: ClassInfo;
  subjectId: string;
  subjectName: string;
  onSaved: () => void;
  onDirty: (d: boolean) => void;
  canLeave: () => boolean;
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

  function edit(studentId: string, value: string) {
    setCells((x) => ({ ...x, [studentId]: value }));
    onDirty(true);
  }

  function choose(value: string) {
    if (!canLeave()) return;
    onDirty(false);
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
      // Older rows saved a missed test as NS; a missed test is AB now
      setCells(Object.fromEntries(res.map((r) => [r.student_id, a.kind === "test" && r.status === "not_submitted" ? "AB" : markText(r)])));
    }
  }

  const totalNum = Number(total);
  const totalOk = /^\d+(\.\d{1,2})?$/.test(total.trim()) && totalNum > 0;
  const checks = rows.students.map((s) => ({ s, c: totalOk ? checkMark(cells[s.id] ?? "", totalNum, kind) : ({ kind: "empty" } as const) }));
  const errors = checks.filter((x) => x.c.kind === "error");
  const empty = checks.filter((x) => x.c.kind === "empty");

  async function save() {
    setMessage(null);
    if (!title.trim()) return setMessage({ tone: "error", text: "Give the homework or test a title, e.g. HW 19." });
    if (!totalOk) return setMessage({ tone: "error", text: "Total marks must be a number above 0." });
    if (errors.length) return setMessage({ tone: "error", text: "Fix the marks shown in red first. Nothing was saved." });
    const filled = checks.filter((x) => x.c.kind === "marks" || x.c.kind === "not_submitted" || x.c.kind === "absent");
    if (filled.length === 0) return setMessage({ tone: "error", text: "Enter at least one student's marks, NS or AB." });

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
            status: c.kind === "marks" ? "submitted" : c.kind === "absent" ? "absent" : "not_submitted",
            marks: c.kind === "marks" ? c.marks : null,
          })),
        },
      ],
    });
    setBusy(false);
    if (error) return setMessage({ tone: "error", text: `Nothing was saved: ${error.message}` });
    onDirty(false);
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
                onChange={(e) => edit(s.id, e.target.value)}
                aria-label={`${s.name}, marks out of ${total}`}
                placeholder="–"
                className={`${inputClass} tabular h-10 w-20 text-center ${c.kind === "error" ? "border-red" : ""}`}
              />
              {(kind === "homework" ? (["NS", "AB"] as const) : (["AB"] as const)).map((code) => {
                const on = (cells[s.id] ?? "").trim().toUpperCase() === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => edit(s.id, on ? "" : code)}
                    aria-pressed={on}
                    title={code === "NS" ? "Not handed in (counts against the student)" : "Absent that day (not counted)"}
                    className={`h-10 rounded-lg px-2.5 text-xs font-medium ${on ? (code === "NS" ? "bg-amber-bg text-amber" : "bg-brand-soft text-brand-dark") : "bg-side text-muted"}`}
                  >
                    {code}
                  </button>
                );
              })}
            </span>
          </div>
        ))}
      </StripBox>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Footnote>
          {kind === "homework" ? <><b>NS</b> = not handed in (counts against the student). </> : null}
          <b>AB</b> = absent that day (not counted{kind === "test" ? "; there is no makeup CT" : ""}). 0 is a real mark. An empty box is
          &quot;not marked yet&quot; and is never guessed.
        </Footnote>
        <Button onClick={save} disabled={busy}>
          <IconCheck size={18} aria-hidden /> {busy ? "Saving…" : "Save marks"}
        </Button>
      </div>
    </>
  );
}
