"use client";

// app/access/view.tsx
// Full-access requests.
//   Subject Teacher: asks for one student (on the student page) or a whole class (here), and sees the answers.
//   Class Teacher / Head Teacher: approves or declines. Requests from one teacher for one class
//   are shown as one row with "Approve all", and can still be decided one by one.
// A whole-class request is simply one row per student, so the database rules stay the same.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/app-shell";
import { Button, LoadState, Notice, PageHeader, PlainStrip, StripBox } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { stamp } from "@/lib/dates";

type Request = {
  id: string;
  student_id: string;
  requested_by: string;
  reason: string | null;
  status: "pending" | "approved" | "declined";
  decided_by: string | null;
  requested_at: string;
  decided_at: string | null;
  student: { name: string; roll: number; class_id: string; classroom: { class_level: number; section: string } } | null;
};

export function AccessPage() {
  const { me, classes } = useSession();
  const [requests, setRequests] = useState<Request[] | null>(null);
  const [staff, setStaff] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState("");
  const decides = classes.some((c) => c.managed);

  const load = useCallback(async () => {
    const [r, s] = await Promise.all([
      supabase
        .from("access_request")
        .select("id, student_id, requested_by, reason, status, decided_by, requested_at, decided_at, student(name, roll, class_id, classroom(class_level, section))")
        .order("requested_at", { ascending: false }),
      supabase.from("staff").select("id, name"),
    ]);
    if (r.error || s.error) throw new Error((r.error ?? s.error)!.message);
    setRequests(r.data as unknown as Request[]);
    setStaff(new Map((s.data ?? []).map((x) => [x.id, x.name])));
  }, []);

  useEffect(() => {
    const t = setTimeout(() => load().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e))), 0);
    return () => clearTimeout(t);
  }, [load]);

  async function decide(ids: string[], status: "approved" | "declined") {
    const { error: e } = await supabase
      .from("access_request")
      .update({ status, decided_by: me.staffId, decided_at: new Date().toISOString() })
      .in("id", ids)
      .eq("status", "pending");
    if (e) return setError(e.message);
    await load();
  }

  // Ask for every student in a class that I cannot fully see yet
  async function askClass(classId: string, label: string) {
    setError("");
    const { data, error: e1 } = await supabase.from("student").select("id").eq("class_id", classId);
    if (e1) return setError(e1.message);
    const covered = new Set(
      (requests ?? []).filter((r) => r.requested_by === me.staffId && r.status !== "declined").map((r) => r.student_id),
    );
    const rows = (data ?? [])
      .filter((st) => !covered.has(st.id))
      .map((st) => ({ student_id: st.id, reason: `All students in Class ${label}` }));
    if (rows.length === 0) return;
    const { error: e2 } = await supabase.from("access_request").insert(rows, { defaultToNull: false });
    if (e2) return setError(e2.message);
    await load();
  }

  const toDecide = groupBy((requests ?? []).filter((r) => r.status === "pending" && r.requested_by !== me.staffId), (r) => `${r.requested_by}|${r.student?.class_id}`);
  const mineAll = (requests ?? []).filter((r) => r.requested_by === me.staffId);
  const mine = groupBy(mineAll, (r) => `${r.student?.class_id}|${r.status}`);
  const history = groupBy((requests ?? []).filter((r) => r.status !== "pending" && r.requested_by !== me.staffId), (r) => `${r.requested_by}|${r.student?.class_id}|${r.status}`);
  const pendingCount = toDecide.reduce((n, g) => n + g.length, 0);
  const askable = classes.filter((c) => !c.managed && c.mySubjects.length > 0);
  const classText = (r: Request) => (r.student ? `Class ${r.student.classroom.class_level}-${r.student.classroom.section}` : "a class");
  const studentText = (r: Request) =>
    r.student ? `${r.student.name} · Class ${r.student.classroom.class_level}-${r.student.classroom.section}, Roll ${r.student.roll}` : "a student";

  return (
    <>
      <PageHeader title="Access requests" subtitle="Subject Teachers ask for a student's full overview; the Class Teacher decides." />
      <LoadState error={error} loading={!requests && !error}>
        {askable.length > 0 && (
          <>
            <PlainStrip>Ask for a whole class</PlainStrip>
            <StripBox>
              {askable.map((c) => {
                const mineHere = mineAll.filter((r) => r.student?.class_id === c.id);
                const approved = mineHere.filter((r) => r.status === "approved").length;
                const waiting = mineHere.filter((r) => r.status === "pending").length;
                return (
                  <div key={c.id} className="flex flex-wrap items-center gap-3 border-b border-line-soft px-4 py-3 last:border-b-0">
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="font-medium">Class {c.label}</p>
                      <p className="text-xs text-muted">
                        You teach {c.mySubjects.map((s) => s.name).join(", ")} · {approved} approved · {waiting} waiting
                      </p>
                    </div>
                    <Button variant="secondary" onClick={() => askClass(c.id, c.label)}>
                      Ask for all students
                    </Button>
                  </div>
                );
              })}
            </StripBox>
          </>
        )}

        {decides && (
          <>
            <PlainStrip right={<span>{pendingCount}</span>}>Waiting for your answer</PlainStrip>
            <StripBox>
              {toDecide.length === 0 && <p className="px-4 py-3 text-sm text-muted">No open requests.</p>}
              {toDecide.map((g) => (
                <Group
                  key={g[0].id}
                  rows={g}
                  title={
                    g.length === 1
                      ? `${staff.get(g[0].requested_by) ?? "A teacher"} asks to see ${studentText(g[0])}`
                      : `${staff.get(g[0].requested_by) ?? "A teacher"} asks to see ${g.length} students in ${classText(g[0])}`
                  }
                  studentText={studentText}
                  actions={(ids, small) =>
                    small ? (
                      <span className="text-xs">
                        <button type="button" onClick={() => decide(ids, "approved")} className="font-medium text-green hover:underline">
                          Approve
                        </button>
                        <span className="text-muted"> · </span>
                        <button type="button" onClick={() => decide(ids, "declined")} className="font-medium text-red hover:underline">
                          Decline
                        </button>
                      </span>
                    ) : (
                    <>
                      <Button variant="success" onClick={() => decide(ids, "approved")}>
                        {ids.length > 1 ? "Approve all" : "Approve"}
                      </Button>
                      <Button variant="danger" onClick={() => decide(ids, "declined")}>
                        {ids.length > 1 ? "Decline all" : "Decline"}
                      </Button>
                    </>
                  )}
                />
              ))}
            </StripBox>
          </>
        )}

        {(me.role === "subject" || mine.length > 0) && (
          <>
            <PlainStrip>Your requests</PlainStrip>
            <StripBox>
              {mine.length === 0 && (
                <p className="px-4 py-3 text-sm text-muted">
                  None yet. Ask for a whole class above, or open one student from{" "}
                  <Link href="/students" className="text-brand">
                    Students
                  </Link>
                  .
                </p>
              )}
              {mine.map((g) => (
                <Group
                  key={g[0].id}
                  rows={g}
                  title={g.length === 1 ? studentText(g[0]) : `${g.length} students in ${classText(g[0])}`}
                  studentText={studentText}
                  status={g[0].status}
                  who={g[0].decided_by ? staff.get(g[0].decided_by) : undefined}
                />
              ))}
            </StripBox>
          </>
        )}

        {decides && history.length > 0 && (
          <>
            <PlainStrip>Decided</PlainStrip>
            <StripBox>
              {history.map((g) => (
                <Group
                  key={g[0].id}
                  rows={g}
                  title={`${staff.get(g[0].requested_by) ?? "A teacher"} → ${g.length === 1 ? studentText(g[0]) : `${g.length} students in ${classText(g[0])}`}`}
                  studentText={studentText}
                  status={g[0].status}
                  who={g[0].decided_by ? staff.get(g[0].decided_by) : undefined}
                />
              ))}
            </StripBox>
          </>
        )}
        {!decides && me.role !== "subject" && <Notice>Nothing to show.</Notice>}
      </LoadState>
    </>
  );
}

function groupBy<T>(items: T[], key: (t: T) => string): T[][] {
  const m = new Map<string, T[]>();
  for (const t of items) m.set(key(t), [...(m.get(key(t)) ?? []), t]);
  return [...m.values()];
}

// One row for a group of requests; "Show students" opens the names (and per-student buttons)
function Group({
  rows,
  title,
  studentText,
  actions,
  status,
  who,
}: {
  rows: Request[];
  title: string;
  studentText: (r: Request) => string;
  actions?: (ids: string[], small?: boolean) => React.ReactNode;
  status?: Request["status"];
  who?: string;
}) {
  const [open, setOpen] = useState(false);
  const first = rows[0];
  const sorted = [...rows].sort((a, b) => (a.student?.roll ?? 0) - (b.student?.roll ?? 0));
  return (
    <div className="border-b border-line-soft px-4 py-3 last:border-b-0">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 text-sm">
          {rows.length === 1 ? (
            <Link href={`/students/${first.student_id}`} className="font-medium hover:text-brand">
              {title}
            </Link>
          ) : (
            <p className="font-medium">{title}</p>
          )}
          <p className="text-xs text-muted">
            asked {stamp(first.requested_at)}
            {first.reason && rows.length === 1 && ` · "${first.reason}"`}
            {status && status !== "pending" && first.decided_at && ` · ${status} by ${who ?? "the Class Teacher"} ${stamp(first.decided_at)}`}
            {rows.length > 1 && (
              <>
                {" · "}
                <button type="button" onClick={() => setOpen(!open)} className="text-brand">
                  {open ? "Hide students" : "Show students"}
                </button>
              </>
            )}
          </p>
        </div>
        {status && <StatusTag status={status} />}
        {actions?.(rows.map((r) => r.id))}
      </div>
      {open && (
        <ul className="mt-2 space-y-1.5 border-l border-line pl-3">
          {sorted.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 text-sm">
              <Link href={`/students/${r.student_id}`} className="min-w-0 flex-1 hover:text-brand">
                {studentText(r)}
              </Link>
              {actions?.([r.id], true)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function StatusTag({ status }: { status: Request["status"] }) {
  const tone = status === "approved" ? "bg-green-bg text-green" : status === "declined" ? "bg-red-bg text-red" : "bg-amber-bg text-amber";
  return <span className={`rounded-md px-2 py-0.5 text-xs font-medium capitalize ${tone}`}>{status}</span>;
}
