import type { Level, Risk, StudentWeek } from "../types";

export function scoreStudent(s: StudentWeek): Risk {
  const reasons: string[] = [];
  const notes: string[] = [];

  if (s.unexplainedAbsencesLast10 >= 3) {
    reasons.push(
      `Absent without explanation ${s.unexplainedAbsencesLast10} of the last 10 school days`,
    );
  }
  if (s.excusedAbsencesLast10 >= 3) {
    notes.push(
      `${s.excusedAbsencesLast10} days of excused leave: may need catch-up support`,
    );
  }

  const marksFell =
    s.previousPercent !== null &&
    s.previousPercent > 0 &&
    (s.previousPercent - s.currentPercent) * 100 >= 15 * s.previousPercent;
  if (marksFell) {
    reasons.push(`Test result fell from ${s.previousPercent}% to ${s.currentPercent}%`);
  } else if (s.failedSubjects >= 2) {
    reasons.push(`Failed ${s.failedSubjects} subjects`);
  }

  if (s.feeMonthsLate >= 2) {
    reasons.push(`Fees ${s.feeMonthsLate} months late`);
  }

  if (s.repeatingGrade) {
    reasons.push("Repeating the grade");
  }

  const points = reasons.length;
  const level: Level = points === 0 ? "green" : points === 1 ? "amber" : "red";
  return { points, level, reasons, notes };
}