export type StudentWeek = {
  // Absences in the last 10 school days, split by whether the family told the school.
  unexplainedAbsencesLast10: number;
  excusedAbsencesLast10: number;
  // Overall test result as a percent of full marks (0 to 100), same grade, same year.
  // previousPercent is null when there is no earlier test to compare with.
  previousPercent: number | null;
  currentPercent: number;
  failedSubjects: number;
  feeMonthsLate: number;
  repeatingGrade: boolean;
};

export type Level = "green" | "amber" | "red";

// reasons add points. notes are information for the teacher and add no points.
export type Risk = {
  points: number;
  level: Level;
  reasons: string[];
  notes: string[];
};