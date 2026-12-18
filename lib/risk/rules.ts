// lib/risk/rules.ts
// Our 4 rules (1 point each; 0 = Green, 1 = Amber, 2+ = Red). Not AI: every point can be explained.

import type { Hit, Level, Risk, StudentWeek } from "../types";

// 76.33333 → "76.3"
export function oneDecimal(n: number): string {
  return (Math.round(n * 10) / 10).toFixed(1);
}

export function scoreStudent(s: StudentWeek): Risk {
  const hits: Hit[] = [];
  const notes: string[] = [];

  // Rule 1: unexplained absence, 3 or more of the last 10 school days
  if (s.unexplainedAbsencesLast10 >= 3) {
    hits.push({
      rule: "absence",
      label: `Absent ${s.unexplainedAbsencesLast10} of last 10 days`,
      detail: `Absent without explanation ${s.unexplainedAbsencesLast10} of the last 10 school days (rule: 3 or more)`,
    });
  }
  if (s.excusedAbsencesLast10 >= 3) {
    notes.push(`${s.excusedAbsencesLast10} days of excused leave: may need catch-up support`);
  }

  // Rule 2: latest test fell 15% or more of the previous one, or failed 2+ subjects (only 1 point)
  const prev = s.previousPercent;
  const cur = s.currentPercent;
  const marksFell = prev !== null && cur !== null && prev > 0 && (prev - cur) * 100 >= 15 * prev;
  if (marksFell) {
    const drop = ((prev - cur) / prev) * 100;
    hits.push({
      rule: "marks",
      label: `Test fell ${oneDecimal(drop)}%`,
      detail: `Overall test result fell from ${oneDecimal(prev)}% to ${oneDecimal(cur)}%, a drop of ${oneDecimal(drop)}% (rule: 15% or more)`,
    });
  } else if (s.failedSubjects >= 2) {
    hits.push({
      rule: "marks",
      label: `Failed ${s.failedSubjects} subjects`,
      detail: `Latest test below 33% in ${s.failedSubjects} subjects (rule: 2 or more)`,
    });
  }

  // Rule 3: fees 2 or more months late
  if (s.feeMonthsLate >= 2) {
    hits.push({
      rule: "fees",
      label: `Fees ${s.feeMonthsLate} months late`,
      detail: `School fees ${s.feeMonthsLate} months late (rule: 2 months or more)`,
    });
  }

  // Rule 4: repeating the class
  if (s.repeatingClass) {
    hits.push({ rule: "repeating", label: "Repeating the class", detail: "Repeating the class this year" });
  }

  const points = hits.length;
  const level: Level = points === 0 ? "green" : points === 1 ? "amber" : "red";
  return { points, level, hits, reasons: hits.map((h) => h.label), notes };
}
