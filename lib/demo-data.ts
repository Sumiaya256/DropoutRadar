import type { StudentWeek } from "./types";

export type DemoStudent = StudentWeek & { roll: number; name: string };

// Invented students. A healthy week, so each line below only says what is different.
const healthy: StudentWeek = {
  unexplainedAbsencesLast10: 0,
  excusedAbsencesLast10: 0,
  previousPercent: 70,
  currentPercent: 70,
  failedSubjects: 0,
  feeMonthsLate: 0,
  repeatingGrade: false,
};

const student = (
  roll: number,
  name: string,
  change: Partial<StudentWeek> = {},
): DemoStudent => ({ ...healthy, ...change, roll, name });

export const demoStudents: DemoStudent[] = [
  student(1, "Rima", { unexplainedAbsencesLast10: 6, feeMonthsLate: 2 }),
  student(2, "Sakib", { unexplainedAbsencesLast10: 1 }),
  student(3, "Nadia"),
  student(4, "Tanvir", { currentPercent: 55 }),
  student(5, "Mim"),
  student(6, "Rakib", { unexplainedAbsencesLast10: 4, failedSubjects: 2, repeatingGrade: true }),
  student(7, "Sadia"),
  student(8, "Hasan", { feeMonthsLate: 3 }),
  student(9, "Farhana"),
  student(10, "Imran", { unexplainedAbsencesLast10: 2 }),
  student(11, "Jannat", { unexplainedAbsencesLast10: 3 }),
  student(12, "Arif"),
  student(13, "Sumi", { currentPercent: 52, feeMonthsLate: 2 }),
  student(14, "Nayeem", { excusedAbsencesLast10: 6, failedSubjects: 1 }),
  student(15, "Tania", { repeatingGrade: true }),
  student(16, "Shuvo"),
  student(17, "Lamia", { feeMonthsLate: 1 }),
  student(18, "Fahim", { failedSubjects: 2 }),
  student(19, "Priya"),
  student(20, "Rafi"),
];