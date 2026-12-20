import { expect, test } from "vitest";
import { approvedSince, latestPlans, studentsToShow, type FollowUp } from "./follow-up";

const f = (student: string, week: string, step: FollowUp["step"], status: FollowUp["status"]): FollowUp => ({
  id: `${student}-${week}-${step}`,
  assessment_id: `${student}-${week}`,
  step,
  status,
  due_date: week,
  done_at: status === "done" ? `${week}T10:00:00Z` : null,
  note: null,
  created_at: `${week}T09:00:00Z`,
  student_id: student,
  week_start: week,
});

test("a plan made last week is still shown this week while a step is to do", () => {
  const plans = latestPlans([f("tanvir", "2026-12-13", "message_sent", "done"), f("tanvir", "2026-12-13", "home_visit", "to_do")]);
  expect(plans.get("tanvir")).toMatchObject({ weekStart: "2026-12-13", open: true });
  expect(plans.get("tanvir")!.steps).toHaveLength(2);
  // This week (20 Dec) Tanvir is Green, but his home visit is not done: he stays on the page
  expect(studentsToShow(["mehedi"], plans)).toEqual({ flagged: ["mehedi"], stillOpen: ["tanvir"] });
});

test("the newest plan wins; a finished plan is not 'still open'", () => {
  const plans = latestPlans([
    f("arif", "2026-11-29", "message_sent", "to_do"),
    f("arif", "2026-12-13", "message_sent", "done"),
    f("arif", "2026-12-13", "home_visit", "done"),
  ]);
  expect(plans.get("arif")).toMatchObject({ weekStart: "2026-12-13", open: false });
  expect(studentsToShow([], plans).stillOpen).toEqual([]);
});

test("the newest approved message since the plan's week, in Dhaka time", () => {
  const a = (student_id: string, approved_at: string) => ({ student_id, approved_at });
  const list = [a("mehedi", "2026-12-14T05:00:00Z"), a("mehedi", "2026-12-20T05:00:00Z"), a("sadia", "2026-12-21T05:00:00Z")];
  expect(approvedSince(list, "mehedi", "2026-12-13")).toBe("2026-12-20T05:00:00Z");
  expect(approvedSince(list, "mehedi", "2026-12-27")).toBeNull();
  expect(approvedSince(list, "arif", "2026-12-13")).toBeNull();
  // 1:00 AM on Sunday 20 Dec in Dhaka is still Saturday in UTC: it belongs to the new week
  expect(approvedSince([a("arif", "2026-12-19T19:00:00Z")], "arif", "2026-12-20")).toBe("2026-12-19T19:00:00Z");
});
