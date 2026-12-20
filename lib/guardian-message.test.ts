import { expect, test } from "vitest";
import { messageProblems, READY_TEXTS, readyText, SMS_LIMIT, smsLength } from "./guardian-message";

test("all 16 ready-made texts fit one SMS and pass our own checks", () => {
  const texts = Object.values(READY_TEXTS);
  expect(texts).toHaveLength(16);
  for (const t of texts) {
    expect(smsLength(t)).toBeLessThanOrEqual(SMS_LIMIT);
    expect(messageProblems(t)).toEqual([]);
  }
  expect(Math.min(...texts.map(smsLength))).toBe(58);
  expect(Math.max(...texts.map(smsLength))).toBe(70);
});

test("the text follows the warning signs, in any order", () => {
  expect(readyText(["fees", "absence"])).toBe(READY_TEXTS["absence+fees" as keyof typeof READY_TEXTS]);
  expect(readyText(["repeating", "marks", "fees", "absence"])).toContain("জরুরি");
  expect(readyText([])).toBe(READY_TEXTS.general);
});

test("normal words that only contain the letters of a blocked word are fine", () => {
  for (const t of [
    "শিক্ষার্থী ফিরে আসুক, কথা বলুন।", // back
    "অফিসে এসে কথা বলুন।", // at the office
    "আপনার feedback দিন, ধন্যবাদ।",
    "কাজ ছেড়ে একটু সময় দিন, কথা বলুন।", // leave work for a moment
  ]) {
    expect(messageProblems(t)).toEqual([]);
  }
});

test("fees are stopped, also with an ending", () => {
  for (const t of ["স্কুলের ফি দিন।", "ফির বিষয়ে কথা বলুন।", "বেতনের বিষয়ে কথা বলুন।", "বকেয়া নিয়ে কথা বলুন।", "টাকা আনুন।", "স্কুলের fee নিয়ে কথা বলুন।"]) {
    expect(messageProblems(t), t).toHaveLength(1);
    expect(messageProblems(t)[0]).toContain("discuss fees in person");
  }
});

test("blame and predictions are stopped", () => {
  for (const t of ["আপনার সন্তান অলস, স্কুলে আসে না।", "সে স্কুল ছেড়ে দেবে।", "সে ঝরে পড়বে।", "আপনার অবহেলা দেখা যাচ্ছে।"]) {
    expect(messageProblems(t), t).toHaveLength(1);
    expect(messageProblems(t)[0]).toContain("blame");
  }
});

test("empty, too long, English or with numbers", () => {
  expect(messageProblems("   ")).toEqual(["The message is empty."]);
  expect(messageProblems("ক".repeat(71))).toEqual(["Too long for one SMS: remove 1 character."]);
  expect(messageProblems("Please call the teacher.")).toEqual(["Write the message in Bangla."]);
  expect(messageProblems("সে ৩ দিন আসেনি।")[0]).toContain("Leave out numbers");
});
