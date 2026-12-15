import { RiskBadge } from "@/components/risk-badge";
import { demoStudents } from "@/lib/demo-data";
import { scoreStudent } from "@/lib/risk/rules";

export default function RiskPage() {
  const scored = demoStudents
    .map((student) => ({ ...student, ...scoreStudent(student) }))
    .sort((a, b) => b.points - a.points || a.roll - b.roll);

  const count = (level: string) => scored.filter((s) => s.level === level).length;

  return (
    <main className="mx-auto w-full max-w-2xl p-4">
      <h1 className="text-2xl font-bold">Class 8 · Risk list</h1>
      <p className="mt-1">
        {count("red")} Red · {count("amber")} Amber · {count("green")} Green
      </p>
      <p className="text-sm opacity-70">Demo data: these students are invented.</p>

      <ul className="mt-4 divide-y divide-gray-500/30">
        {scored.map((s) => (
          <li key={s.roll} className="flex items-center justify-between gap-3 py-3">
            <div>
              <p className="font-semibold">
                {s.roll}. {s.name}
              </p>
              <p className="text-sm opacity-70">{s.reasons.join(" · ")}</p>
                {s.notes.map((note) => (
                <p key={note} className="text-sm italic opacity-70">
                  Note: {note}
                </p>
              ))}
            </div>
            <RiskBadge level={s.level} />
          </li>
        ))}
      </ul>
    </main>
  );
}