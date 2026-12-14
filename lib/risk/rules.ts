import type { Level, Risk, StudentWeek } from "../types";

export function scoreStudent(s: StudentWeek): Risk {
  const reasons: string[] = [];

  if (s.absencesLast10 >= 3) {
    reasons.push(`Absent ${s.absencesLast10} of the last 10 school days`);
  }

  const marksFell =
    s.previousMark > 0 &&
    (s.previousMark - s.currentMark) * 100 >= 15 * s.previousMark;
  if (marksFell) {
    reasons.push(`Marks fell from ${s.previousMark} to ${s.currentMark}`);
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
  return { points, level, reasons };
}