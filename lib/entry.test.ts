import { expect, test } from "vitest";
import { checkMark, nextMark, nextTitle, readDays, writeDays } from "./entry";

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

test("the next title follows the last number", () => {
  expect(nextTitle("homework", ["HW 1", "HW 18", "HW 9"])).toBe("HW 19");
  expect(nextTitle("test", ["CT 1", "CT 3"])).toBe("CT 4");
  expect(nextTitle("test", [])).toBe("CT 1");
});
