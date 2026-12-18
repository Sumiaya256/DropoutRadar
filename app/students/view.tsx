"use client";

// app/students/view.tsx
// For Subject Teachers: the students in the classes they teach, without colours.
// Opening a student shows their own subject; full access needs the Class Teacher's approval.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/app-shell";
import { useClassChoice } from "@/components/use-class";
import { Chevron, LoadState, Notice, PageHeader, StripBox, PlainStrip } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import type { StudentRow } from "@/lib/rows";

export function StudentsPage() {
  const { me } = useSession();
  const { current, classId, picker } = useClassChoice();
  const [students, setStudents] = useState<StudentRow[] | null>(null);
  const [access, setAccess] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState("");

  useEffect(() => {
    if (!classId) return;
    let active = true;
    Promise.all([
      supabase.from("student").select("id, class_id, roll, name, guardian_name, guardian_phone, repeating_class").eq("class_id", classId).eq("enrolled", true).order("roll"),
      supabase.from("access_request").select("student_id, status, requested_at").eq("requested_by", me.staffId).order("requested_at"),
    ]).then(([s, a]) => {
      if (!active) return;
      if (s.error || a.error) return setError((s.error ?? a.error)!.message);
      setStudents(s.data as StudentRow[]);
      // The newest request per student wins
      setAccess(new Map((a.data ?? []).map((r) => [r.student_id, r.status])));
    });
    return () => {
      active = false;
    };
  }, [classId, me.staffId]);

  if (!current) {
    return (
      <>
        <PageHeader title="Students" />
        <Notice>You do not teach any class yet.</Notice>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={`Class ${current.label}`}
        subtitle={`Students · you teach ${current.mySubjects.map((s) => s.name).join(", ") || "no subject here"}`}
        right={picker}
      />
      <LoadState error={error} loading={!students && !error}>
        <PlainStrip>Students · {students?.length ?? 0}</PlainStrip>
        <StripBox>
          {students?.map((s) => (
            <Link
              key={s.id}
              href={`/students/${s.id}`}
              className="grid grid-cols-[2.5rem_1fr_auto_auto] items-center gap-3 border-b border-line-soft px-4 py-3 last:border-b-0 hover:bg-paper"
            >
              <span className="tabular text-sm text-muted">{s.roll}</span>
              <span>{s.name}</span>
              <span className="text-xs text-muted">
                {access.get(s.id) === "approved" ? "Full access" : access.get(s.id) === "pending" ? "Asked for full access" : ""}
              </span>
              <Chevron />
            </Link>
          ))}
        </StripBox>
        <p className="text-xs text-muted">Colours, attendance and fees show only after the Class Teacher approves full access.</p>
      </LoadState>
    </>
  );
}
