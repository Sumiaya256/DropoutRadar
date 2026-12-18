"use client";

// app/dashboard/view.tsx
// Six simple charts from counts and averages (no AI, no chart library: plain boxes and SVG).
// Class and Head Teachers see all six; Subject Teachers see their own subject only.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/app-shell";
import { useClassChoice, useClassRows } from "@/components/use-class";
import { Card, LoadState, Notice, PageHeader, PlainStrip, StripBox } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { latestWeek } from "@/lib/risk/from-records";
import { homeworkVsTest } from "@/lib/patterns/homework-vs-test";
import { attendanceGrid, homeworkVsTestPoints, levelTrend, ruleCounts, subjectSummary } from "@/lib/dashboard";
import { oneDecimal } from "@/lib/risk/rules";
import { shortDate, todayInDhaka, weekLabel, weekStartOf } from "@/lib/dates";
import type { RuleId } from "@/lib/types";

const RULE_NAMES: Record<RuleId, string> = {
  absence: "Unexplained absence",
  marks: "Test fell or failed 2+",
  fees: "Fees late",
  repeating: "Repeating the class",
};

export function DashboardPage() {
  const { me } = useSession();
  const { current, classId, picker } = useClassChoice();
  const { rows, error, loading } = useClassRows(classId);
  const full = !!current?.managed;
  const asOf = rows ? (latestWeek(rows.weekly) ?? lastTestWeek(rows.assessments.map((a) => a.given_on))) : null;

  const data = useMemo(() => {
    if (!rows || !asOf) return null;
    const subjectIds = full ? undefined : current?.mySubjects.map((s) => s.id);
    // Gap names use the same subjects as the dots, so a named dot always shows its own gap
    const shown = subjectIds ? { ...rows, assessments: rows.assessments.filter((a) => subjectIds.includes(a.subject_id)) } : rows;
    const gapRolls = new Set(
      rows.students.filter((s) => homeworkVsTest(shown, s.id, asOf).length > 0).map((s) => s.roll),
    );
    return {
      trend: full ? levelTrend(rows) : [],
      rules: full ? ruleCounts(rows, asOf) : null,
      grid: full ? attendanceGrid(rows) : null,
      points: homeworkVsTestPoints(rows, asOf, subjectIds),
      subjects: subjectSummary(rows, asOf).filter((s) => full || current?.mySubjects.some((m) => m.name === s.subject)),
      gapRolls,
    };
  }, [rows, asOf, full, current]);

  if (!current) {
    return (
      <>
        <PageHeader title="Dashboard" />
        <Notice>No class to show yet.</Notice>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={`Class ${current.label}${asOf ? ` · up to the week of ${weekLabel(asOf)}` : ""}${full ? "" : ` · ${current.mySubjects.map((s) => s.name).join(", ")} only`}`}
        right={picker}
      />
      <LoadState error={error} loading={loading}>
        {!data ? (
          <Notice>Nothing entered for this class yet.</Notice>
        ) : (
          <div className="grid gap-x-5 md:grid-cols-2">
            {full && (
              <Chart title="1 · Red, Amber, Green over the weeks" help="Is the class getting better or worse?">
                <Trend trend={data.trend} />
              </Chart>
            )}
            {full && data.rules && (
              <Chart title="2 · Which rule flags most students" help="Should the school act on fees or attendance?">
                <Bars items={(Object.keys(RULE_NAMES) as RuleId[]).map((r) => ({ label: RULE_NAMES[r], value: data.rules![r] }))} />
              </Chart>
            )}
            {full && data.grid && (
              <Chart title="3 · Unexplained absences, student by week" help="Who is slipping, and since when?" wide>
                <Heatmap grid={data.grid} />
              </Chart>
            )}
            <Chart title="4 · Homework vs tests" help="Each dot is one student. Shaded corner: good homework but weak tests. Named dots have a gap note.">
              <Scatter points={data.points} highlight={data.gapRolls} />
            </Chart>
            <Chart title="5 · Latest test per subject" help="Which subject is the problem? (failing = below 33%)">
              <SubjectBars subjects={data.subjects} />
            </Chart>
            {full && (
              <Chart title="6 · Follow-ups" help="Are alerts acted on?">
                <FollowUps studentIds={rows!.students.map((s) => s.id)} />
              </Chart>
            )}
          </div>
        )}
        {me.role === "head" && (
          <Notice>
            Head Teacher views across classes (classes side by side, fees across the school, data-entry check) come after more classes are
            added to the demo school.
          </Notice>
        )}
      </LoadState>
    </>
  );
}

// Subject Teachers cannot read attendance, so use the week (Sunday start) of the latest homework or test
function lastTestWeek(dates: string[]): string | null {
  return dates.length ? weekStartOf([...dates].sort().at(-1)!) : null;
}

function Chart({ title, help, children, wide }: { title: string; help: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <section className={wide ? "md:col-span-2" : ""}>
      <PlainStrip>{title}</PlainStrip>
      <StripBox className="px-4 py-3">
        <p className="mb-3 text-xs text-muted">{help}</p>
        {children}
      </StripBox>
    </section>
  );
}

function Trend({ trend }: { trend: { week: string; red: number; amber: number; green: number }[] }) {
  if (trend.length === 0) return <p className="text-sm text-muted">No weeks saved yet.</p>;
  return (
    <div className="flex items-end gap-3">
      {trend.map((t) => {
        const total = t.red + t.amber + t.green || 1;
        return (
          <div key={t.week} className="flex flex-1 flex-col items-center gap-1">
            <div className="flex h-36 w-full max-w-12 flex-col-reverse overflow-hidden rounded-md" title={`${t.red} Red, ${t.amber} Amber, ${t.green} Green`}>
              <div className="bg-green-bg" style={{ height: `${(t.green / total) * 100}%` }} />
              <div className="bg-amber-dot" style={{ height: `${(t.amber / total) * 100}%` }} />
              <div className="bg-red" style={{ height: `${(t.red / total) * 100}%` }} />
            </div>
            <span className="tabular text-xs">
              <span className="text-red">{t.red}</span>·<span className="text-amber">{t.amber}</span>
            </span>
            <span className="text-xs text-muted">{shortDate(t.week)}</span>
          </div>
        );
      })}
    </div>
  );
}

function Bars({ items }: { items: { label: string; value: number }[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="space-y-2.5">
      {items.map((i) => (
        <div key={i.label} className="grid grid-cols-[9rem_1fr_2rem] items-center gap-2 text-sm">
          <span>{i.label}</span>
          <div className="h-3 rounded-full bg-side">
            <div className="h-3 rounded-full bg-brand" style={{ width: `${(i.value / max) * 100}%` }} />
          </div>
          <span className="tabular text-right">{i.value}</span>
        </div>
      ))}
    </div>
  );
}

function Heatmap({ grid }: { grid: ReturnType<typeof attendanceGrid> }) {
  const shade = (n: number) => (n === 0 ? "bg-side" : n === 1 ? "bg-red/25" : n === 2 ? "bg-red/55" : "bg-red text-white");
  return (
    <div className="overflow-x-auto">
      <table className="text-xs">
        <thead>
          <tr>
            <th className="pr-3 text-left font-normal text-muted">Student</th>
            {grid.weeks.map((w) => (
              <th key={w} className="px-1 font-normal text-muted">
                {shortDate(w)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.students.map(({ student, cells }) => (
            <tr key={student.id}>
              <td className="whitespace-nowrap pr-3">
                <span className="tabular text-muted">{student.roll}</span> {student.name}
              </td>
              {cells.map((c, i) => (
                <td key={i} className="p-0.5">
                  <div
                    className={`tabular flex h-6 w-12 items-center justify-center rounded ${c ? shade(c.unexplained) : "border border-dashed border-line"}`}
                    title={c ? `${c.unexplained} unexplained, ${c.excused} excused` : "not entered"}
                  >
                    {c ? (c.unexplained || "") : "–"}
                    {c && c.excused > 0 && <span className="ml-0.5 text-amber">+{c.excused}E</span>}
                  </div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted">Darker = more unexplained absent days that week. E = excused days.</p>
    </div>
  );
}

function Scatter({ points, highlight }: { points: { student: { roll: number; name: string; id: string }; homework: number; test: number }[]; highlight: Set<number> }) {
  if (points.length === 0) return <p className="text-sm text-muted">Not enough homework and tests yet.</p>;
  // Drawing area inside the box: left room for the % labels, top room for the axis name
  const W = 340;
  const H = 260;
  const left = 34;
  const right = 12;
  const top = 22;
  const bottom = 34;
  const x = (v: number) => left + (v / 100) * (W - left - right);
  const y = (v: number) => H - bottom - (v / 100) * (H - top - bottom);
  const ticks = [0, 25, 50, 75, 100];
  // Named dots last, so they sit on top
  const ordered = [...points].sort((a, b) => Number(highlight.has(a.student.roll)) - Number(highlight.has(b.student.roll)));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-lg" role="img" aria-label="Homework average against test average for each student">
      {/* the "good homework, weak tests" corner: homework 75%+ and tests 50% or less */}
      <rect x={x(75)} y={y(50)} width={x(100) - x(75)} height={y(0) - y(50)} className="fill-amber-bg" />
      {ticks.map((v) => (
        <g key={v}>
          <line x1={x(v)} y1={y(0)} x2={x(v)} y2={y(100)} className={v === 0 ? "stroke-muted/50" : "stroke-line-soft"} />
          <line x1={x(0)} y1={y(v)} x2={x(100)} y2={y(v)} className={v === 0 ? "stroke-muted/50" : "stroke-line-soft"} />
          <text x={x(v)} y={y(0) + 13} textAnchor={v === 0 ? "start" : v === 100 ? "end" : "middle"} className="fill-muted text-[9px]">{v}%</text>
          <text x={x(0) - 5} y={y(v) + 3} textAnchor="end" className="fill-muted text-[9px]">{v}%</text>
        </g>
      ))}
      <text x={x(0)} y={12} className="fill-muted text-[10px]">↑ test average</text>
      <text x={x(100)} y={H - 4} textAnchor="end" className="fill-muted text-[10px]">homework average →</text>
      {ordered.map((p) => {
        const named = highlight.has(p.student.roll);
        const cx = x(p.homework);
        const cy = y(p.test);
        const onLeft = p.homework > 70; // near the right edge: put the name on the left of the dot
        return (
          <g key={p.student.id}>
            <title>{`${p.student.name}: homework ${oneDecimal(p.homework)}%, tests ${oneDecimal(p.test)}%`}</title>
            <circle cx={cx} cy={cy} r={named ? 5 : 4} strokeWidth={1.5} className={named ? "fill-amber-dot stroke-white" : "fill-brand stroke-white"} />
            {named && (
              <text x={onLeft ? cx - 8 : cx + 8} y={cy + 3} textAnchor={onLeft ? "end" : "start"} className="fill-ink text-[10px] font-medium">
                {p.student.name.split(" ")[0]}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function SubjectBars({ subjects }: { subjects: { subject: string; average: number; failing: number; students: number }[] }) {
  if (subjects.length === 0) return <p className="text-sm text-muted">No tests yet.</p>;
  return (
    <div className="space-y-2.5">
      {subjects.map((s) => (
        <div key={s.subject} className="grid grid-cols-[9rem_1fr_6.5rem] items-center gap-2 text-sm">
          <span className="truncate" title={s.subject}>{s.subject}</span>
          <div className="relative h-3 rounded-full bg-side">
            <div className="h-3 rounded-full bg-brand" style={{ width: `${s.average}%` }} />
            <div className="absolute top-[-3px] h-[18px] w-px bg-red" style={{ left: "33%" }} title="33% pass line" />
          </div>
          <span className="tabular text-right text-xs">
            {oneDecimal(s.average)}% · <span className={s.failing ? "text-red" : "text-muted"}>{s.failing} failing</span>
          </span>
        </div>
      ))}
    </div>
  );
}

function FollowUps({ studentIds }: { studentIds: string[] }) {
  const [counts, setCounts] = useState<{ todo: number; done: number; overdue: number } | null>(null);
  // A plain string as the dependency, so a new array with the same students does not load again
  const key = studentIds.join(",");
  useEffect(() => {
    const ids = key.split(",");
    const today = todayInDhaka();
    supabase
      .from("follow_up")
      .select("status, due_date, risk_assessment!inner(student_id)")
      .in("risk_assessment.student_id", ids)
      .then(({ data }) => {
        const rows = (data ?? []) as { status: string; due_date: string }[];
        setCounts({
          done: rows.filter((r) => r.status === "done").length,
          overdue: rows.filter((r) => r.status !== "done" && r.due_date < today).length,
          todo: rows.filter((r) => r.status !== "done" && r.due_date >= today).length,
        });
      });
  }, [key]);
  if (!counts) return <p className="text-sm text-muted">Loading…</p>;
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <Card className="p-3 text-center">
          <p className="tabular font-serif text-2xl text-brand">{counts.todo}</p>
          <p className="text-xs text-muted">to do</p>
        </Card>
        <Card className="p-3 text-center">
          <p className="tabular font-serif text-2xl text-green">{counts.done}</p>
          <p className="text-xs text-muted">done</p>
        </Card>
        <Card className="p-3 text-center">
          <p className={`tabular font-serif text-2xl ${counts.overdue ? "text-red" : "text-muted"}`}>{counts.overdue}</p>
          <p className="text-xs text-muted">overdue</p>
        </Card>
      </div>
      <Link href="/follow-up" className="mt-3 inline-block text-sm text-brand">
        Open follow-ups
      </Link>
    </>
  );
}
