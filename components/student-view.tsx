"use client";

// components/student-view.tsx
// One student: why the colour, every number with who entered it, when and how (typed or Excel),
// the last 6 weeks, each subject, and an empty box where the AI explanation will go.
// Subject Teachers see only their own subject until the Class Teacher approves full access.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { IconArrowLeft, IconFileSpreadsheet, IconKeyboard, IconLock, IconSparkles } from "@tabler/icons-react";
import { useSession } from "./app-shell";
import { Button, Card, Field, LoadState, Notice, PageHeader, PlainStrip, StripBox, inputClass } from "./ui";
import { supabase } from "@/lib/supabase";
import { loadClassRows, loadImportNames, loadStaffNames } from "@/lib/db";
import { factsFor, latestWeek, percentOf, weeksWithRecords } from "@/lib/risk/from-records";
import { homeworkVsTest } from "@/lib/patterns/homework-vs-test";
import { oneDecimal, scoreStudent } from "@/lib/risk/rules";
import { addDays, shortDate, stamp, weekLabel } from "@/lib/dates";
import { classLabel } from "@/lib/roles";
import { readEntered } from "@/lib/entry";
import type { ClassRows, StudentRow, Source } from "@/lib/rows";
import type { RuleId } from "@/lib/types";

type Loaded = {
  student: StudentRow;
  classText: string;
  rows: ClassRows;
  staff: Map<string, string>;
  files: Map<string, string>;
  request: { status: string } | null;
};

const RULES: { rule: RuleId; title: string; threshold: string }[] = [
  { rule: "absence", title: "Attendance", threshold: "Rule: 3 or more unexplained absences in the last 10 school days" },
  { rule: "marks", title: "Tests", threshold: "Rule: latest test fell 15% or more, or failed 2+ subjects" },
  { rule: "fees", title: "Fees", threshold: "Rule: 2 months or more late" },
  { rule: "repeating", title: "Repeating the class", threshold: "Rule: repeating this year" },
];

export function StudentView() {
  const { id } = useParams<{ id: string }>();
  const { me, classes } = useSession();
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: student, error: e1 } = await supabase
        .from("student")
        .select("id, class_id, roll, name, guardian_name, guardian_phone, repeating_class, classroom(class_level, section)")
        .eq("id", id)
        .maybeSingle();
      if (e1) throw new Error(e1.message);
      if (!student) throw new Error("this student was not found, or you are not connected to their class");
      const c = (student as unknown as { classroom: { class_level: number; section: string } }).classroom;
      const [rows, staff, files, req] = await Promise.all([
        loadClassRows(student.class_id),
        loadStaffNames(),
        loadImportNames(),
        supabase
          .from("access_request")
          .select("status, requested_at")
          .eq("student_id", id)
          .eq("requested_by", me.staffId)
          .order("requested_at", { ascending: false })
          .limit(1),
      ]);
      if (!active) return;
      setData({
        student: student as StudentRow,
        classText: classLabel(c.class_level, c.section),
        rows,
        staff,
        files,
        request: req.data?.[0] ?? null,
      });
      setError("");
    })().catch((e: unknown) => active && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      active = false;
    };
  }, [id, me.staffId, version]);

  const managed = !!data && classes.some((c) => c.id === data.student.class_id && c.managed);
  const fullAccess = managed || data?.request?.status === "approved";

  return (
    <>
      <Link href={me.role === "subject" ? "/students" : "/risk"} className="mb-3 inline-flex items-center gap-1 text-sm text-brand">
        <IconArrowLeft size={16} aria-hidden /> Back
      </Link>
      <LoadState error={error} loading={!data && !error}>
        {data && (
          <Details data={data} fullAccess={fullAccess} managed={managed} onRequested={() => setVersion((v) => v + 1)} />
        )}
      </LoadState>
    </>
  );
}

function SourceTag({ source, importId, files }: { source?: Source; importId?: string | null; files: Map<string, string> }) {
  if (source === "excel") {
    const name = importId ? files.get(importId) : undefined;
    return (
      <span className="inline-flex items-center gap-1">
        <IconFileSpreadsheet size={14} aria-hidden /> {name ?? "Excel file"}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <IconKeyboard size={14} aria-hidden /> typed
    </span>
  );
}

function Details({
  data,
  fullAccess,
  managed,
  onRequested,
}: {
  data: Loaded;
  fullAccess: boolean;
  managed: boolean;
  onRequested: () => void;
}) {
  const { student, rows, staff, files } = data;
  const who = (id?: string) => (id ? (staff.get(id) ?? "a teacher") : "");
  const asOf = latestWeek(rows.weekly);
  const weeks = weeksWithRecords(rows.weekly).slice(-6);
  const mine = rows.weekly.filter((w) => w.student_id === student.id);

  const result = useMemo(() => {
    if (!fullAccess || !asOf) return null;
    const { facts, tests } = factsFor(rows, student, asOf);
    const risk = scoreStudent(facts);
    const gaps = homeworkVsTest(rows, student.id, asOf);
    return { facts, tests, risk, gaps };
  }, [rows, student, asOf, fullAccess]);

  // Per subject: latest tests and homework, with who entered them
  const subjects = rows.subjects.map((sub) => {
    const as = rows.assessments.filter((a) => a.subject_id === sub.id);
    const res = new Map(rows.results.filter((r) => r.student_id === student.id).map((r) => [r.assessment_id, r]));
    const tests = as
      .filter((a) => a.kind === "test")
      .sort((a, b) => a.given_on.localeCompare(b.given_on))
      .map((a) => ({ a, r: res.get(a.id) }))
      .filter((x) => x.r);
    // AB (absent that day) is not counted as given: a sick day is not missing homework
    const hw = as.filter((a) => a.kind === "homework").map((a) => res.get(a.id)).filter((r) => r && r.status !== "absent");
    const handed = hw.filter((r) => r!.status === "submitted").length;
    const hwPcts = as
      .filter((a) => a.kind === "homework")
      .flatMap((a) => {
        const r = res.get(a.id);
        const p = r ? percentOf(r, a) : null;
        return p === null ? [] : [p];
      });
    return {
      sub,
      tests,
      handed,
      given: hw.length,
      hwAvg: hwPcts.length ? hwPcts.reduce((x, y) => x + y, 0) / hwPcts.length : null,
    };
  }).filter((s) => s.tests.length > 0 || s.given > 0);

  const level = result?.risk.level;
  const box = level === "red" ? "bg-red-bg text-red" : level === "amber" ? "bg-amber-bg text-amber" : "bg-green-bg text-green";
  const recent = asOf ? mine.filter((w) => w.week_start >= addDays(asOf, -7) && w.week_start <= asOf) : [];
  const newestFee = asOf ? mine.filter((w) => w.week_start <= asOf).sort((a, b) => b.week_start.localeCompare(a.week_start))[0] : undefined;

  return (
    <>
      <PageHeader
        title={student.name}
        subtitle={
          <>
            Class {data.classText} · Roll {student.roll}
            {fullAccess && student.guardian_name && (
              <>
                {" "}
                · Guardian {student.guardian_name}
                {student.guardian_phone && ` (${student.guardian_phone})`}
              </>
            )}
          </>
        }
        right={managed ? <LinkButton href="/follow-up">Follow-up</LinkButton> : undefined}
      />

      {!fullAccess && <AskAccess student={student} request={data.request} onRequested={onRequested} />}

      {result && asOf && (
        <>
          <div className={`mb-5 rounded-lg px-4 py-3 ${box}`}>
            <p className="font-serif text-xl">
              {level === "red" ? "Red" : level === "amber" ? "Amber" : "Green"} ·{" "}
              {result.risk.points === 0 ? "no warning signs" : `${result.risk.points} warning sign${result.risk.points > 1 ? "s" : ""}`}
            </p>
            <p className="text-sm">Week of {weekLabel(asOf)}. Colours come from our 4 set rules, not AI.</p>
          </div>

          <PlainStrip>Why this colour</PlainStrip>
          <StripBox>
            {RULES.map(({ rule, title, threshold }) => {
              const hit = result.risk.hits.find((h) => h.rule === rule);
              return (
                <div key={rule} className="flex gap-3 border-b border-line-soft px-4 py-3 last:border-b-0">
                  <span
                    className={`tabular mt-0.5 h-6 min-w-8 rounded px-1.5 text-center text-sm font-medium ${hit ? "bg-red-bg text-red" : "bg-side text-muted"}`}
                  >
                    {hit ? "+1" : "0"}
                  </span>
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="text-xs uppercase tracking-wider text-muted">{title}</p>
                    <p className="font-medium">{hit ? hit.detail : noHitText(rule, result.facts)}</p>
                    <p className="text-xs text-muted">{threshold}</p>
                    <p className="mt-1 text-xs text-muted">{provenance(rule)}</p>
                  </div>
                </div>
              );
            })}
          </StripBox>

          {(result.risk.notes.length > 0 || result.gaps.length > 0) && (
            <>
              <PlainStrip>Notes for the teacher (no points)</PlainStrip>
              <StripBox className="px-4 py-3 text-sm">
                <ul className="list-disc space-y-1 pl-5">
                  {result.risk.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                  {result.gaps.map((g) => (
                    <li key={g.kind}>{g.text}. Possible reasons need a conversation; this is not an accusation.</li>
                  ))}
                </ul>
              </StripBox>
            </>
          )}

          <PlainStrip right={<span className="inline-flex items-center gap-1"><IconSparkles size={14} aria-hidden /> AI, coming next</span>}>
            AI explanation
          </PlainStrip>
          <StripBox className="px-4 py-3 text-sm text-muted">
            Here the AI will suggest 2–3 possible reasons from our fixed list and one action for you. Our code will check
            every number first. It is teacher-only and never sent to guardians.
          </StripBox>

          <PlainStrip>Last {weeks.length} weeks</PlainStrip>
          <StripBox className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-sm">
              <thead className="text-left text-xs text-muted">
                <tr className="border-b border-line-soft">
                  <th className="px-4 py-2 font-normal">Week</th>
                  <th className="px-2 py-2 font-normal">Unexplained</th>
                  <th className="px-2 py-2 font-normal">Excused</th>
                  <th className="px-2 py-2 font-normal">Fees due</th>
                  <th className="px-4 py-2 font-normal">Entered by</th>
                </tr>
              </thead>
              <tbody>
                {[...weeks].reverse().map((w) => {
                  const r = mine.find((x) => x.week_start === w);
                  return (
                    <tr key={w} className="border-b border-line-soft last:border-b-0">
                      <td className="px-4 py-2">
                        {weekLabel(w)}
                        {r && readEntered(r).entered.size < 5 && (
                          <span className="block text-xs text-amber">{readEntered(r).entered.size} of 5 days entered</span>
                        )}
                      </td>
                      <td className="tabular px-2 py-2">
                        {r ? r.unexplained_absences : "–"}
                        {r?.absent_days && <span className="ml-1 text-xs text-muted">({r.absent_days.replaceAll("-E", " excused")})</span>}
                      </td>
                      <td className="tabular px-2 py-2">{r ? r.excused_absences : "–"}</td>
                      <td className="tabular px-2 py-2">{r ? `${r.fee_months_due} mo` : "–"}</td>
                      <td className="px-4 py-2 text-xs text-muted">
                        {r ? (
                          <>
                            {who(r.entered_by)} · {stamp(r.entered_at)} · <SourceTag source={r.source} importId={r.import_id} files={files} />
                          </>
                        ) : (
                          "not entered"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </StripBox>
        </>
      )}

      {fullAccess && !asOf && <Notice>No weekly record saved for this class yet, so there is no colour.</Notice>}

      <PlainStrip>{fullAccess ? "Subjects" : "Your subject"}</PlainStrip>
      <StripBox className="overflow-x-auto">
        {subjects.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted">No homework or tests entered yet.</p>
        ) : (
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="text-left text-xs text-muted">
              <tr className="border-b border-line-soft">
                <th className="px-4 py-2 font-normal">Subject</th>
                <th className="px-2 py-2 font-normal">Tests</th>
                <th className="px-2 py-2 font-normal">Homework handed in</th>
                <th className="px-2 py-2 font-normal">Homework average</th>
                <th className="px-4 py-2 font-normal">Latest test entered by</th>
              </tr>
            </thead>
            <tbody>
              {subjects.map(({ sub, tests, handed, given, hwAvg }) => {
                const last = tests[tests.length - 1];
                return (
                  <tr key={sub.id} className="border-b border-line-soft last:border-b-0">
                    <td className="px-4 py-2 font-medium">{sub.name}</td>
                    <td className="tabular px-2 py-2">
                      {tests.map(({ a, r }) => {
                        const p = percentOf(r!, a);
                        return (
                          <span key={a.id} className={`mr-2 inline-block whitespace-nowrap ${p !== null && p < 33 ? "font-medium text-red" : ""}`}>
                            {a.title} {p === null ? "AB" : `${oneDecimal(p)}%`}
                          </span>
                        );
                      })}
                    </td>
                    <td className="tabular px-2 py-2">{given ? `${handed} of ${given}` : "–"}</td>
                    <td className="tabular px-2 py-2">{hwAvg === null ? "–" : `${oneDecimal(hwAvg)}%`}</td>
                    <td className="px-4 py-2 text-xs text-muted">
                      {last?.r && (
                        <>
                          {who(last.r.entered_by)} · {stamp(last.r.entered_at)} ·{" "}
                          <SourceTag source={last.r.source} importId={last.r.import_id} files={files} />
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </StripBox>
    </>
  );

  function noHitText(rule: RuleId, f: NonNullable<typeof result>["facts"]): string {
    if (rule === "absence") return `Absent without explanation ${f.unexplainedAbsencesLast10} of the last 10 school days`;
    if (rule === "marks") {
      if (f.currentPercent === null) return "No test result yet";
      const base = `Overall test ${f.previousPercent === null ? "" : `${oneDecimal(f.previousPercent)}% → `}${oneDecimal(f.currentPercent)}%`;
      return `${base}${f.failedSubjects ? `, failed ${f.failedSubjects} subject` : ", no failed subject"}`;
    }
    if (rule === "fees") return f.feeMonthsLate === 0 ? "Fees paid" : `Fees ${f.feeMonthsLate} month late`;
    return "Not repeating the class";
  }

  function provenance(rule: RuleId): string {
    if (rule === "absence") {
      return recent.length
        ? `From ${recent.map((r) => `${shortDate(r.week_start)} (${who(r.entered_by)}, ${stamp(r.entered_at)}${r.source === "excel" ? ", Excel" : ", typed"})`).join(" and ")}`
        : "No weekly record in the last 2 weeks";
    }
    if (rule === "fees") {
      return newestFee ? `From ${shortDate(newestFee.week_start)} (${who(newestFee.entered_by)}, ${stamp(newestFee.entered_at)})` : "No weekly record yet";
    }
    if (rule === "marks") {
      const used = result?.tests.flatMap((t) => (t.latest ? [`${t.subject} ${t.latest.title} ${oneDecimal(t.latest.percent)}%`] : []));
      return used && used.length ? `Latest tests: ${used.join(", ")}` : "";
    }
    return "Set once a year in the class list";
  }
}

function LinkButton({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="rounded-full border border-brand px-4 py-2 text-sm font-medium text-brand hover:bg-brand-soft">
      {children}
    </Link>
  );
}

function AskAccess({
  student,
  request,
  onRequested,
}: {
  student: StudentRow;
  request: { status: string } | null;
  onRequested: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  if (request?.status === "pending") {
    return <Notice>You asked the Class Teacher for full access to {student.name}. Waiting for an answer.</Notice>;
  }

  async function ask() {
    setBusy(true);
    setMessage("");
    const { error } = await supabase.from("access_request").insert({ student_id: student.id, reason: reason.trim() || null });
    setBusy(false);
    if (error) setMessage(`Could not send the request: ${error.message}`);
    else onRequested();
  }

  return (
    <Card className="mb-5">
      <p className="flex items-center gap-2 font-medium">
        <IconLock size={18} aria-hidden /> You see only your own subject
      </p>
      <p className="mt-1 text-sm text-muted">
        {request?.status === "declined"
          ? "Your last request was declined. You can ask again with a reason."
          : "To see attendance, fees, colours and all subjects, ask the Class Teacher for full access."}
      </p>
      <div className="mt-3 flex flex-col gap-3 md:flex-row md:items-end">
        <div className="flex-1">
          <Field label="Reason (optional)">
            <input value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass} maxLength={200} />
          </Field>
        </div>
        <Button onClick={ask} disabled={busy}>
          {busy ? "Sending…" : "Ask for full access"}
        </Button>
      </div>
      {message && <p className="mt-2 text-sm text-red">{message}</p>}
    </Card>
  );
}
