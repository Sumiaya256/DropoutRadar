export type StudentWeek = {
  absencesLast10: number;
  previousMark: number;
  currentMark: number;
  failedSubjects: number;
  feeMonthsLate: number;
  repeatingGrade: boolean;
};

export type Level = "green" | "amber" | "red";

export type Risk = { points: number; level: Level; reasons: string[] };