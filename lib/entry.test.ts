import { expect, test } from "vitest";
import { checkMark, classDays, daysSoFar, markText, nextMark, nextTitle, readDays, readEntered, saveDay, weekEntered, writeDays, writeEntered } from "./entry";

test("seed rows: plain days, first ones unexplained, the rest excused", () => {
  // Tanvir: 2 unexplained, "Mo,Tu"
  expect(readDays({ absent_days: "Mo,Tu", unexplained_absences: 2 })).toMatchObject({ Mo: "absent", Tu: "absent", We: "present" });
  // Sabbir: 0 unexplained, 2 excused, "Su,Mo"
  expect(readDays({ absent_days: "Su,Mo", unexplained_absences: 0 })).toMatchObject({ Su: "excused", Mo: "excused" });
});

test("our own format round-trips", () => {
  const marks = readDays({ absent_days: "Mo,We-E", unexplained_absences: 1 });
  expect(writeDays(marks)).toEqual({ absent_days: "Mo,We-E", unexplained: 1, excused: 1 });
});

test("a full week present saves no days", () => {
  expect(writeDays(readDays(undefined))).toEqual({ absent_days: null, unexplained: 0, excused: 0 });
});

test("tapping cycles present → absent → excused → present", () => {
  expect([nextMark("present"), nextMark("absent"), nextMark("excused")]).toEqual(["absent", "excused", "present"]);
});

test("marks: empty, NS, a number, too high, not a number", () => {
  expect(checkMark("", 10)).toEqual({ kind: "empty" });
  expect(checkMark("ns", 10)).toEqual({ kind: "not_submitted" });
  expect(checkMark("0", 10)).toEqual({ kind: "marks", marks: 0 });
  expect(checkMark("7.5", 10)).toEqual({ kind: "marks", marks: 7.5 });
  expect(checkMark("11", 10).kind).toBe("error");
  expect(checkMark("abc", 10).kind).toBe("error");
  expect(checkMark("-1", 10).kind).toBe("error");
});

test("codes: AB = absent for both; NS only for homework", () => {
  expect(checkMark("AB", 10)).toEqual({ kind: "absent" });
  expect(checkMark("ab", 50, "test")).toEqual({ kind: "absent" });
  expect(checkMark("NS", 50, "test")).toEqual({ kind: "error", message: "NS is for homework. For a test, use AB (absent) or a mark" });
  expect(checkMark("N/A", 10)).toEqual({ kind: "error", message: '"N/A" is not allowed: use a mark, NS (not handed in), AB (absent), or leave it empty' });
  expect(checkMark("x", 50, "test")).toEqual({ kind: "error", message: '"x" is not allowed: use a mark, AB (absent), or leave it empty' });
  expect([markText({ status: "submitted", marks: 0 }), markText({ status: "not_submitted", marks: null }), markText({ status: "absent", marks: null })]).toEqual(["0", "NS", "AB"]);
});

test("days entered: older rows mean all 5; holidays marked -H", () => {
  expect([...readEntered({ days_entered: null }).entered]).toEqual(["Su", "Mo", "Tu", "We", "Th"]);
  expect(readEntered(undefined).entered.size).toBe(0);
  const e = readEntered({ days_entered: "Su,Mo,Tu-H" });
  expect([...e.entered]).toEqual(["Su", "Mo", "Tu"]);
  expect([...e.holidays]).toEqual(["Tu"]);
  expect(writeEntered({ entered: new Set(["Tu", "Su"]), holidays: new Set(["Tu"]) })).toBe("Su,Tu-H");
});

test("days so far and days nobody entered yet", () => {
  // week of Sun 13 Dec; today Tue 15 Dec
  expect(daysSoFar("2026-12-13", "2026-12-15")).toEqual(["Su", "Mo", "Tu"]);
  expect(daysSoFar("2026-12-13", "2026-12-19")).toEqual(["Su", "Mo", "Tu", "We", "Th"]);
  expect(classDays([{ days_entered: "Su" }, { days_entered: "Su,Mo-H" }], "2026-12-13", "2026-12-15")).toEqual({ missing: ["Tu"], holidays: ["Mo"] });
  expect(classDays([], "2026-12-13", "2026-12-15")).toEqual({ missing: ["Su", "Mo", "Tu"], holidays: [] });
  expect(classDays([{ days_entered: null }], "2026-12-06", "2026-12-15")).toEqual({ missing: [], holidays: [] });
});

test("the next title follows the last number", () => {
  expect(nextTitle("homework", ["HW 1", "HW 18", "HW 9"])).toBe("HW 19");
  expect(nextTitle("test", ["CT 1", "CT 3"])).toBe("CT 4");
  expect(nextTitle("test", [])).toBe("CT 1");
});

test("saving one day keeps the other days and carries fees", () => {
  // Tanvir's seed row: absent Mo, Tu (unexplained), fees 3, older row = all 5 days entered
  const tanvir = { student_id: "s3", week_start: "2026-12-13", unexplained_absences: 2, excused_absences: 0, absent_days: "Mo,Tu", fee_months_due: 3, days_entered: null };
  expect(saveDay(tanvir, 0, "We", "excused")).toEqual({
    absent_days: "Mo,Tu,We-E",
    unexplained_absences: 2,
    excused_absences: 1,
    days_entered: "Su,Mo,Tu,We,Th",
    fee_months_due: 3,
  });
  // A new week, first day: absent Sunday, fees carried from last week (2)
  expect(saveDay(undefined, 2, "Su", "absent")).toEqual({
    absent_days: "Su",
    unexplained_absences: 1,
    excused_absences: 0,
    days_entered: "Su",
    fee_months_due: 2,
  });
  // Then Monday is a holiday: entered, never an absence
  const sunday = { student_id: "s1", week_start: "2026-12-20", unexplained_absences: 1, excused_absences: 0, absent_days: "Su", fee_months_due: 2, days_entered: "Su" };
  expect(saveDay(sunday, 0, "Mo", "holiday")).toMatchObject({ absent_days: "Su", unexplained_absences: 1, days_entered: "Su,Mo-H" });
});

test("the weekly grid enters days so far, never days to come", () => {
  expect(weekEntered(undefined, "2026-12-13", "2026-12-15")).toBe("Su,Mo,Tu");
  expect(weekEntered({ days_entered: "Su,Mo-H" }, "2026-12-13", "2026-12-15")).toBe("Su,Mo-H,Tu");
  expect(weekEntered(undefined, "2026-12-06", "2026-12-15")).toBe("Su,Mo,Tu,We,Th");
});
