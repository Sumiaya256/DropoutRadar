import { expect, test } from "vitest";
import { classLabel, decideRole, homePath, loginErrorMessage, roleLabel } from "./roles";

test("class label joins level and section", () => {
  expect(classLabel(8, "A")).toBe("8-A");
});

test("head teacher is head even if also a class teacher", () => {
  expect(decideRole(true, ["8-A"])).toBe("head");
});

test("a class teacher of any class is a class teacher", () => {
  expect(decideRole(false, ["8-A"])).toBe("class");
});

test("someone who manages no class is a subject teacher", () => {
  expect(decideRole(false, [])).toBe("subject");
});

test("labels for the top bar", () => {
  expect(roleLabel({ role: "head", classes: [], subjects: [] })).toBe("Head Teacher");
  expect(roleLabel({ role: "class", classes: ["8-A"], subjects: ["Bangla"] })).toBe("Class Teacher · 8-A");
  expect(roleLabel({ role: "subject", classes: [], subjects: ["English"] })).toBe("Subject Teacher · English");
  expect(roleLabel({ role: "subject", classes: [], subjects: [] })).toBe("Subject Teacher");
});

test("each role lands on its first page", () => {
  expect(homePath("head")).toBe("/risk");
  expect(homePath("class")).toBe("/risk");
  expect(homePath("subject")).toBe("/entry");
});

test("login errors become plain messages", () => {
  expect(loginErrorMessage({ code: "invalid_credentials" })).toBe("Wrong email or password. Check both and try again.");
  expect(loginErrorMessage({ name: "AuthRetryableFetchError" })).toContain("Could not reach the server");
  expect(loginErrorMessage({ code: "something_else" })).toBe("Could not log in. Please try again.");
});