// lib/ai/lists.ts
// Our own reasons and actions, used ONLY for the ready-made text: when the AI is busy, offline, or its
// answer fails our checks. The AI is never shown this list; it writes its own reasons (ask.ts).
// The first four patterns come from the Lean Canvas (Table 4). Every reason says "may".

export type Text = { en: string; bn: string };

export const REASONS = {
  homework_help: {
    en: "May be getting help with homework (family, tutor, friends or AI tools)",
    bn: "বাড়ির কাজে পরিবার, গৃহশিক্ষক, বন্ধু বা এআই টুলের সাহায্য নিয়ে থাকতে পারে",
  },
  unclear_alone: { en: "May not understand the topic when working alone", bn: "একা কাজ করার সময় বিষয়টি না-ও বুঝতে পারে" },
  test_anxiety: { en: "May get anxious in tests", bn: "পরীক্ষার সময় ঘাবড়ে যেতে পারে" },
  missed_before_test: { en: "May have missed lessons before the test", bn: "পরীক্ষার আগের কিছু ক্লাসে না-ও থাকতে পারে" },
  too_easy: { en: "May find the homework too easy or boring", bn: "বাড়ির কাজ খুব সহজ বা একঘেয়ে লাগতে পারে" },
  no_time: { en: "May have no time at home (chores or work)", bn: "ঘরের কাজ বা আয়ের কাজের জন্য বাড়িতে পড়ার সময় না-ও পেতে পারে" },
  no_place: { en: "May have no quiet place or materials to study", bn: "পড়ার শান্ত জায়গা বা উপকরণ না-ও থাকতে পারে" },
  not_handed_in: { en: "May do the homework but not hand it in", bn: "বাড়ির কাজ করেও জমা না-ও দিয়ে থাকতে পারে" },
  missed_lessons: { en: "May have missed the lessons behind these tests", bn: "পরীক্ষার পড়াগুলো ক্লাসে বাদ পড়ে থাকতে পারে" },
  home_problem: { en: "There may be a problem at home", bn: "বাড়িতে কোনো সমস্যা থাকতে পারে" },
  money_worries: { en: "The family may have money worries", bn: "পরিবারে টাকার সমস্যা থাকতে পারে" },
  topic_unclear: { en: "May not have understood the topic", bn: "পড়ার বিষয়টি না-ও বুঝে থাকতে পারে" },
  class_problem: { en: "There may be a problem in class", bn: "ক্লাসে কোনো সমস্যা থাকতে পারে" },
  health_or_worry: { en: "May have a health problem or a worry", bn: "শরীর খারাপ বা কোনো দুশ্চিন্তা থাকতে পারে" },
  illness: { en: "May have been ill", bn: "অসুস্থ থাকতে পারে" },
  work_or_chores: { en: "May be needed for work or chores", bn: "ঘরের কাজ বা আয়ের কাজে সময় দিতে হতে পারে" },
  travel: { en: "The way to school may be hard or unsafe", bn: "স্কুলে আসার পথ কঠিন বা অনিরাপদ হতে পারে" },
  payment_record: { en: "A payment may have been missed or recorded wrongly", bn: "বেতন দেওয়া বাদ পড়ে থাকতে পারে, বা হিসাবে ভুল থাকতে পারে" },
  last_year_gaps: { en: "May still have gaps from last year's topics", bn: "গত বছরের পড়ায় এখনো ঘাটতি থাকতে পারে" },
  out_of_place: { en: "May feel out of place in the class", bn: "ক্লাসে নিজেকে একা মনে হতে পারে" },
  last_year_problem: { en: "What made last year hard may still be there", bn: "গত বছরের সমস্যা এখনো থাকতে পারে" },
} satisfies Record<string, Text>;

export const ACTIONS = {
  solve_in_class: {
    en: "Ask the student to solve one homework question in class, then talk with them",
    bn: "ক্লাসে বাড়ির কাজের একটি প্রশ্ন সমাধান করতে দিন, তারপর কথা বলুন",
  },
  short_retest: { en: "Give a short re-test on the same topic", bn: "একই বিষয়ে আবার একটি ছোট পরীক্ষা নিন" },
  talk: { en: "Talk with the student in private", bn: "শিক্ষার্থীর সঙ্গে একান্তে কথা বলুন" },
  harder_task: { en: "Offer a harder task, if the student wants it", bn: "শিক্ষার্থী চাইলে একটু কঠিন একটি কাজ দিন" },
  ask_home_time: { en: "Ask the guardian about time to study at home", bn: "বাড়িতে পড়ার সময় নিয়ে অভিভাবকের সঙ্গে কথা বলুন" },
  catch_up: { en: "Make a short catch-up plan for the missed lessons", bn: "বাদ পড়া পড়াগুলোর জন্য একটি ছোট পরিকল্পনা করুন" },
  guardian_call: { en: "Call the guardian and ask how the school can help", bn: "অভিভাবককে ফোন করে জানুন, স্কুল কীভাবে সাহায্য করতে পারে" },
  fee_talk: { en: "Talk with the guardian in private about fee support", bn: "বেতনে সহায়তা নিয়ে অভিভাবকের সঙ্গে একান্তে কথা বলুন" },
  extra_help: { en: "Give extra help in class on the weak topics", bn: "দুর্বল বিষয়গুলোতে ক্লাসে বাড়তি সাহায্য দিন" },
} satisfies Record<string, Text>;

export type ReasonId = keyof typeof REASONS;
export type ActionId = keyof typeof ACTIONS;

export type PatternId =
  | "homework_high_tests_low"
  | "tests_high_homework_missing"
  | "falling_with_absences"
  | "falling_no_absences"
  | "failing"
  | "absences"
  | "fees"
  | "repeating";

export const PATTERNS: Record<PatternId, { reasons: ReasonId[]; actions: ActionId[] }> = {
  homework_high_tests_low: {
    reasons: ["homework_help", "unclear_alone", "test_anxiety", "missed_before_test"],
    actions: ["solve_in_class", "short_retest", "talk"],
  },
  tests_high_homework_missing: {
    reasons: ["too_easy", "no_time", "no_place", "not_handed_in"],
    actions: ["talk", "harder_task", "ask_home_time"],
  },
  // money_worries and fee_talk are offered here only when fees are late (see brief.ts)
  falling_with_absences: {
    reasons: ["missed_lessons", "home_problem", "money_worries"],
    actions: ["catch_up", "guardian_call", "fee_talk"],
  },
  falling_no_absences: { reasons: ["topic_unclear", "class_problem", "health_or_worry"], actions: ["talk", "extra_help"] },
  failing: { reasons: ["topic_unclear", "class_problem", "health_or_worry"], actions: ["extra_help", "talk"] },
  absences: { reasons: ["illness", "home_problem", "work_or_chores", "travel"], actions: ["guardian_call"] },
  fees: { reasons: ["money_worries", "payment_record"], actions: ["fee_talk"] },
  repeating: { reasons: ["last_year_gaps", "out_of_place", "last_year_problem"], actions: ["talk", "extra_help"] },
};
