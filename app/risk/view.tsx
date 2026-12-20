"use client";

// app/risk/view.tsx
// The risk list for one class and one week, from the database.
// Red and Amber are open; Green opens on click. Each row opens the student page.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { IconChevronDown, IconChevronUp } from "@tabler/icons-react";
import { ClassBriefing } from "@/components/class-briefing";
import { useClassChoice, useClassRows } from "@/components/use-class";
import { ButtonLink, Chevron, LevelPill, LoadState, Notice, PageHeader, Select, Strip, StripBox, Tag } from "@/components/ui";
import { latestWeek, scoreClass, weeksWithRecords, type StudentResult } from "@/lib/risk/from-records";
import { briefingFor } from "@/lib/briefing";
import { saveRiskAssessments } from "@/lib/db";
import { todayInDhaka, weekLabel } from "@/lib/dates";
import { DAY_NAME, classDays } from "@/lib/entry";
import type { Level } from "@/lib/types";

const HEADINGS: Record<Level, string> = {
  red: "Red · 2 or more warning signs",
  amber: "Amber · 1 warning sign",
  green: "Green · no warning signs",
};

export function RiskPage() {
  const { current, classId, picker } = useClassChoice((c) => c.managed);
  const { rows, fresh, error, loading } = useClassRows(classId);
  const [pickedWeek, setPickedWeek] = useState("");
  const [greenOpen, setGreenOpen] = useState(false);
  const [saveProblem, setSaveProblem] = useState("");

  const weeks = useMemo(() => (rows ? weeksWithRecords(rows.weekly) : []), [rows]);
  const asOf = weeks.includes(pickedWeek) ? pickedWeek : (rows ? latestWeek(rows.weekly) : null);
  const scored = useMemo(() => (rows && asOf ? scoreClass(rows, asOf) : []), [rows, asOf]);
  const briefing = useMemo(() => (rows && asOf ? briefingFor(rows, asOf, scored) : null), [rows, asOf, scored]);
  // School days of this week (up to today) that nobody has entered yet
  const missing = rows && asOf ? classDays(rows.weekly.filter((w) => w.week_start === asOf), asOf, todayInDhaka()).missing : [];

  // Keep risk_assessment in step with what the screen shows (follow-ups attach to those rows).
  // Only from rows just read from Supabase, never from remembered ones.
  useEffect(() => {
    if (!rows || !asOf || !fresh) return;
    let active = true;
    saveRiskAssessments(rows, asOf)
      .then(() => active && setSaveProblem(""))
      .catch((e: unknown) => active && setSaveProblem(e instanceof Error ? e.message : String(e)));
    return () => {
      active = false;
    };
  }, [rows, asOf, fresh]);

  if (!current) {
    return (
      <>
        <PageHeader title="Risk list" />
        <Notice>You are not the Class Teacher of any class, so there is no risk list for you.</Notice>
      </>
    );
  }

  const by = (level: Level) => scored.filter((s) => s.risk.level === level);

  return (
    <>
      <PageHeader
        title={`Class ${current.label}`}
        subtitle={
          <div className="flex flex-wrap items-center gap-2">
            {(["red", "amber", "green"] as Level[]).map((l) => (
              <LevelPill key={l} level={l} count={by(l).length} />
            ))}
            {asOf && (
              <span>
                · {scored.length} students · week of {weekLabel(asOf)}
              </span>
            )}
          </div>
        }
        right={
          <div className="flex flex-wrap items-center gap-3">
            {picker}
            {weeks.length > 1 && asOf && (
              <Select label="Week" value={asOf} onChange={setPickedWeek}>
                {[...weeks].reverse().map((w) => (
                  <option key={w} value={w}>
                    {weekLabel(w)}
                  </option>
                ))}
              </Select>
            )}
          </div>
        }
      />

      <LoadState error={error} loading={loading}>
        {saveProblem && <Notice tone="warning">The list is correct, but saving it for follow-ups failed: {saveProblem}</Notice>}
        {missing.length > 0 && (
          <Notice tone="warning">
            Attendance not entered yet for {missing.map((d) => DAY_NAME[d]).join(", ")}. Those days count as neither present nor absent, so
            this week&apos;s colours may change.{" "}
            <Link href="/entry" className="font-medium underline">
              Enter attendance
            </Link>
          </Notice>
        )}

        {!asOf ? (
          <Notice>
            No week has been saved for this class yet.{" "}
            <Link href="/entry" className="font-medium underline">
              Enter this week
            </Link>{" "}
            to see the risk list.
          </Notice>
        ) : (
          <>
            {briefing && <ClassBriefing briefing={briefing} />}

            {(["red", "amber"] as Level[]).map((level) => (
              <section key={level}>
                <Strip level={level}>
                  {HEADINGS[level]} · {by(level).length}
                </Strip>
                <StripBox>
                  {by(level).length === 0 ? (
                    <p className="px-4 py-3 text-sm text-muted">Nobody this week.</p>
                  ) : (
                    by(level).map((s) => <Row key={s.student.id} s={s} />)
                  )}
                </StripBox>
              </section>
            ))}

            <section>
              <Strip
                level="green"
                onClick={() => setGreenOpen((o) => !o)}
                expanded={greenOpen}
                right={greenOpen ? <IconChevronUp size={18} aria-hidden /> : <IconChevronDown size={18} aria-hidden />}
              >
                {HEADINGS.green} · {by("green").length}
              </Strip>
              <StripBox>
                {greenOpen ? (
                  by("green").map((s) => <Row key={s.student.id} s={s} />)
                ) : (
                  <button type="button" onClick={() => setGreenOpen(true)} className="w-full px-4 py-3 text-left text-sm text-muted">
                    {by("green").length} students · <span className="font-medium text-brand">Show</span>
                  </button>
                )}
              </StripBox>
            </section>

            <div className="flex justify-end">
              <ButtonLink href="/follow-up" variant="secondary">
                Plan follow-ups
              </ButtonLink>
            </div>
          </>
        )}
      </LoadState>
    </>
  );
}

function Row({ s }: { s: StudentResult }) {
  return (
    <Link
      href={`/students/${s.student.id}`}
      className="grid grid-cols-[2.5rem_1fr_auto] items-start gap-x-3 border-b border-line-soft px-4 py-3 last:border-b-0 hover:bg-paper md:grid-cols-[2.5rem_14rem_1fr_auto] md:items-center"
    >
      <span className="tabular pt-0.5 text-sm text-muted md:pt-0">{s.student.roll}</span>
      <span className={s.risk.level === "green" ? "" : "font-medium"}>{s.student.name}</span>
      <span className="col-start-2 row-start-2 mt-1 md:col-start-3 md:row-start-1 md:mt-0">
        {s.risk.reasons.map((r) => (
          <Tag key={r}>{r}</Tag>
        ))}
        {s.risk.notes.map((n) => (
          <span key={n} className="mr-1.5 mb-1 inline-block rounded-md bg-brand-soft px-2 py-0.5 text-xs text-brand-dark">
            Note: {n}
          </span>
        ))}
      </span>
      <span className="col-start-3 row-start-1 md:col-start-4">
        <Chevron />
      </span>
    </Link>
  );
}
