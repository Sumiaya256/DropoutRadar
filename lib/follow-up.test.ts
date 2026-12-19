import { expect, test } from "vitest";
import { latestPlans, studentsToShow, type FollowUp } from "./follow-up";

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
