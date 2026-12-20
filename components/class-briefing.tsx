// components/class-briefing.tsx
// "This week in short" above the risk list: the count, the most common sign, who is new,
// and one action per warning sign. Written by our code (lib/briefing.ts), not by AI.

import Link from "next/link";
import { PlainStrip, StripBox } from "./ui";
import type { Briefing } from "@/lib/briefing";

export function ClassBriefing({ briefing }: { briefing: Briefing }) {
  const { summary, change, priorities } = briefing;
  return (
    <section>
      <PlainStrip>This week in short</PlainStrip>
      <StripBox className="px-4 py-3 text-sm">
        <p>
          {summary.en} {change?.en}
        </p>
        <p className="mt-1 text-muted" lang="bn">
          {summary.bn} {change?.bn}
        </p>
        {priorities.length > 0 && (
          <details className="mt-2">
            <summary className="cursor-pointer font-medium text-brand">What to do first</summary>
            <ol className="mt-2 list-decimal space-y-3 pl-5">
              {priorities.map((p) => (
                <li key={p.rule}>
                  <p>{p.en}</p>
                  <p className="text-muted" lang="bn">
                    {p.bn}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {LABEL[p.rule]} ({p.count}):{" "}
                    {p.students.map((s, i) => (
                      <span key={s.id}>
                        {i > 0 && ", "}
                        <Link href={`/students/${s.id}`} className="text-brand">
                          {s.name}
                        </Link>
                      </span>
                    ))}
                  </p>
                </li>
              ))}
            </ol>
          </details>
        )}
      </StripBox>
    </section>
  );
}

const LABEL: Record<Briefing["priorities"][number]["rule"], string> = {
  absence: "Unexplained absences",
  marks: "Tests",
  fees: "Late fees",
  repeating: "Repeating the class",
};
