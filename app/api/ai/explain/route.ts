
import { NextResponse } from "next/server";

const MODEL = "openrouter/free";

type StudentFacts = {
  unexplainedAbsencesLast10: number;
  excusedAbsencesLast10: number;
  previousPercent: number | null;
  currentPercent: number | null;
  failedSubjects: number;
  feeMonthsLate: number;
  repeatingClass: boolean;
};

type RiskData = {
  points: number;
  level: "green" | "amber" | "red";
  reasons: string[];
};

function isValidFacts(value: unknown): value is StudentFacts {
  if (!value || typeof value !== "object") return false;

  const facts = value as Record<string, unknown>;

  const numberFields = [
    "unexplainedAbsencesLast10",
    "excusedAbsencesLast10",
    "failedSubjects",
    "feeMonthsLate",
  ];

  for (const field of numberFields) {
    if (
      typeof facts[field] !== "number" ||
      !Number.isFinite(facts[field]) ||
      (facts[field] as number) < 0
    ) {
      return false;
    }
  }

  for (const field of ["previousPercent", "currentPercent"]) {
    const number = facts[field];

    if (
      number !== null &&
      (typeof number !== "number" ||
        !Number.isFinite(number) ||
        number < 0 ||
        number > 100)
    ) {
      return false;
    }
  }

  return typeof facts.repeatingClass === "boolean";
}

function isValidRisk(value: unknown): value is RiskData {
  if (!value || typeof value !== "object") return false;

  const risk = value as Record<string, unknown>;

  return (
    typeof risk.points === "number" &&
    Number.isInteger(risk.points) &&
    risk.points >= 0 &&
    risk.points <= 4 &&
    ["green", "amber", "red"].includes(String(risk.level)) &&
    Array.isArray(risk.reasons) &&
    risk.reasons.length <= 10 &&
    risk.reasons.every(
      (reason) =>
        typeof reason === "string" && reason.length <= 300
    )
  );
}

export async function POST(request: Request) {
  try {
    const apiKey = process.env.OPENROUTER_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        {
          success: false,
          error: "OpenRouter API key is missing.",
        },
        { status: 500 }
      );
    }

    const body = await request.json();

    const facts = body?.facts;
    const risk = body?.risk;

    if (!isValidFacts(facts) || !isValidRisk(risk)) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid student risk information.",
        },
        { status: 400 }
      );
    }

    const prompt = `
You are a supportive school teacher assistant.

Explain the existing student risk assessment.

STRICT RULES:
1. Never calculate or change the existing risk score.
2. Never invent student information.
3. Explain the warning indicators in simple English.
4. Suggest exactly three practical teacher actions.
5. Never blame, shame, or label a student.
6. Treat fee delays as a possible need for financial support.
7. Treat excused absences respectfully.
8. Write a respectful Bangla parent message.
9. The parent message is only a draft for teacher review.
10. If information is insufficient, say so clearly.

EXISTING RISK DATA:
${JSON.stringify({ risk, facts }, null, 2)}

Return ONLY valid JSON with these four fields:

{
  "explanation": "Short explanation of the existing warning indicators",
  "teacherActions": [
    "First supportive action",
    "Second supportive action",
    "Third supportive action"
  ],
  "parentMessageBangla": "A respectful Bangla message for the parent",
  "caution": "A reminder that this is an indicator, not a final judgment"
}
`;

    const apiResponse = await fetch(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "X-Title": "DropoutRadar",
        },
        body: JSON.stringify({
          model: MODEL,
          messages: [
            {
              role: "system",
              content:
                "You are a careful educational support assistant. Return valid JSON only.",
            },
            {
              role: "user",
              content: prompt,
            },
          ],
          response_format: {
            type: "json_object",
          },
          temperature: 0.4,
          max_tokens: 1200,
        }),
      }
    );

    const result = await apiResponse.json();

    if (!apiResponse.ok) {
      console.error("OpenRouter API error:", result);

      return NextResponse.json(
        {
          success: false,
          error:
            result?.error?.message ||
            "OpenRouter request failed. Check API key, free model availability and quota.",
        },
        { status: apiResponse.status }
      );
    }

    const responseText =
      result?.choices?.[0]?.message?.content;

    if (typeof responseText !== "string" || !responseText.trim()) {
      throw new Error("OpenRouter returned an empty response.");
    }

    const generated = JSON.parse(responseText);

    if (
      typeof generated.explanation !== "string" ||
      !Array.isArray(generated.teacherActions) ||
      generated.teacherActions.length !== 3 ||
      !generated.teacherActions.every(
        (action: unknown) => typeof action === "string"
      ) ||
      typeof generated.parentMessageBangla !== "string" ||
      typeof generated.caution !== "string"
    ) {
      throw new Error("Invalid AI response format.");
    }

    return NextResponse.json({
      success: true,
      risk,
      ai: {
        explanation: generated.explanation,
        teacherActions: generated.teacherActions,
        parentMessageBangla: generated.parentMessageBangla,
        caution: generated.caution,
      },
    });
  } catch (error) {
    console.error("OpenRouter explanation error:", error);

    return NextResponse.json(
      {
        success: false,
        error:
          "Could not generate the AI explanation. Please try again.",
      },
      { status: 500 }
    );
  }
}
