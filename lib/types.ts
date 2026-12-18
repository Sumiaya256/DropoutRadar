// lib/types.ts
// The facts our 4 rules read, and what the rules give back.

export type StudentWeek = {
  // Absences in the last 10 school days (the last 2 weekly records), split by whether the family told the school.
  unexplainedAbsencesLast10: number;
  excusedAbsencesLast10: number;
  // Overall test result as a percent (average of the subjects' latest tests).
  // previousPercent = the same for each subject's test before that. null = nothing to compare.
  previousPercent: number | null;
  currentPercent: number | null;
  failedSubjects: number; // subjects whose latest test is below 33%
  feeMonthsLate: number;
  repeatingClass: boolean;
};

export type Level = "green" | "amber" | "red";

export type RuleId = "absence" | "marks" | "fees" | "repeating";

// One rule that fired: a short label for lists, and a longer detail for the student page.
export type Hit = { rule: RuleId; label: string; detail: string };

// reasons add points. notes are information for the teacher and add no points.
export type Risk = {
  points: number;
  level: Level;
  hits: Hit[];
  reasons: string[]; // the hits' labels, kept for simple lists
  notes: string[];
};
