"use client";

// components/guardian-message.tsx
// The Bangla SMS for one guardian, on the student page (idea and approval record from Sumiaya's version).
// Starts from our ready-made text for this student's warning signs; the teacher may edit it.
// Approving saves exactly this text and this guardian in guardian_message_approval (006). Nothing is sent.
// No AI is used here, and the AI's possible reasons never come into this box.

import { useEffect, useState } from "react";
import Link from "next/link";
import { IconCheck } from "@tabler/icons-react";
import { Button, PlainStrip, StripBox, inputClass } from "./ui";
import { supabase } from "@/lib/supabase";
import { fetchClass } from "@/lib/class-cache";
import { dhakaDate, stamp } from "@/lib/dates";
import { loadRiskRows, saveRiskAssessments } from "@/lib/db";
import { messageProblems, readyText, SMS_LIMIT, smsLength } from "@/lib/guardian-message";
import type { StudentRow } from "@/lib/rows";
import type { RuleId } from "@/lib/types";

type Approval = {
  id: string;
  recipient_name: string | null;
  recipient_phone: string;
  body_bn: string;
  approved_by: string;
  approved_at: string;
};
const COLUMNS = "id, recipient_name, recipient_phone, body_bn, approved_by, approved_at";

type Guardian = { name: string; phone: string };
const guardianOf = (s: Pick<StudentRow, "guardian_name" | "guardian_phone">): Guardian => ({
  name: s.guardian_name?.trim() ?? "",
  phone: s.guardian_phone?.trim() ?? "",
});

export function GuardianMessage({ student, week, rules, who }: { student: StudentRow; week: string; rules: RuleId[]; who: (id: string) => string }) {
  const ready = readyText(rules);
  const [edited, setEdited] = useState<string | null>(null); // null = the ready-made text, unchanged
  const [newGuardian, setNewGuardian] = useState<Guardian | null>(null); // set when the saved contact changed meanwhile
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    supabase
      .from("guardian_message_approval")
      .select(COLUMNS)
      .eq("student_id", student.id)
      .order("approved_at", { ascending: false })
      .limit(5)
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setMessage({ tone: "bad", text: `Could not read the saved approvals: ${error.message}` });
        else setApprovals(data as Approval[]);
      });
    return () => {
      active = false;
    };
  }, [student.id]);

  const text = edited ?? ready;
  const guardian = newGuardian ?? guardianOf(student);
  const problems = messageProblems(text);
  // The same text to the same number, already approved since this week began
  const done = approvals.some((a) => a.body_bn === text.trim() && a.recipient_phone === guardian.phone && dhakaDate(a.approved_at) >= week);

  function write(next: string | null) {
    setEdited(next);
    setMessage(null);
  }

  async function approve() {
    setBusy(true);
    setMessage(null);
    try {
      // The guardian on the screen must still be the saved one
      const now = await supabase.from("student").select("guardian_name, guardian_phone").eq("id", student.id).maybeSingle();
      if (now.error) throw new Error(now.error.message);
      if (!now.data) throw new Error("This student was not found.");
      const saved = guardianOf(now.data);
      if (saved.name !== guardian.name || saved.phone !== guardian.phone) {
        setNewGuardian(saved);
        throw new Error("The guardian's contact has changed. Check the new one above, then approve again.");
      }

      // An approval belongs to this week's colour, so make sure that row is there
      let risk = (await loadRiskRows([student.id], week))[0];
      if (!risk) {
        await saveRiskAssessments(await fetchClass(student.class_id), week);
        risk = (await loadRiskRows([student.id], week))[0];
      }
      if (!risk) throw new Error("This week's colour is not saved yet. Open the Risk list once, then try again.");

      const { data, error } = await supabase
        .from("guardian_message_approval")
        .insert({
          assessment_id: risk.id,
          student_id: student.id,
          recipient_name: guardian.name || null,
          recipient_phone: guardian.phone,
          body_bn: text.trim(),
        })
        .select(COLUMNS)
        .single();
      if (error) throw new Error(error.message);
      setApprovals((list) => [data as Approval, ...list].slice(0, 5));
      setMessage({ tone: "good", text: "Approved and saved. This is a demo, so no SMS was sent." });
    } catch (e) {
      setMessage({ tone: "bad", text: `Not approved. ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PlainStrip right="Demo · nothing is sent">Message to guardian</PlainStrip>
      <StripBox className="px-4 py-3 text-sm">
        <p>
          <span className="text-muted">To:</span> <span className="font-medium">{guardian.name || "Guardian"}</span>{" "}
          {guardian.phone ? <span className="tabular text-muted">({guardian.phone})</span> : <span className="text-red">No phone number saved, so it cannot be approved.</span>}
        </p>

        <label className="mt-3 flex flex-col gap-1">
          <span className="font-medium">Bangla SMS</span>
          <textarea
            value={text}
            onChange={(e) => write(e.target.value)}
            rows={3}
            lang="bn"
            disabled={busy}
            aria-describedby="sms-check"
            className={`${inputClass} w-full leading-relaxed`}
          />
        </label>

        <div id="sms-check" className="mt-1 flex flex-wrap items-start justify-between gap-x-4 gap-y-1 text-xs">
          <span className={`tabular ${smsLength(text) > SMS_LIMIT ? "text-red" : "text-muted"}`}>
            {smsLength(text)} of {SMS_LIMIT} characters
          </span>
          {edited !== null && edited !== ready && (
            <button type="button" onClick={() => write(null)} disabled={busy} className="text-brand">
              Use the ready-made text
            </button>
          )}
        </div>
        {problems.length > 0 && (
          <ul role="status" className="mt-2 list-disc space-y-1 pl-5 text-red">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button onClick={approve} disabled={busy || done || problems.length > 0 || !guardian.phone}>
            <IconCheck size={16} aria-hidden /> {busy ? "Saving…" : done ? "Already approved" : "Approve message"}
          </Button>
          <span className="text-xs text-muted">Read it first: you approve exactly this text.</span>
        </div>

        {message && (
          <p role={message.tone === "bad" ? "alert" : "status"} className={`mt-3 ${message.tone === "bad" ? "text-red" : "text-green"}`}>
            {message.text}
          </p>
        )}

        {approvals.length > 0 && (
          <div className="mt-4 border-t border-line-soft pt-3">
            <h3 className="mb-1 font-semibold">Approved messages</h3>
            <ul className="space-y-2">
              {approvals.map((a) => (
                <li key={a.id}>
                  <p lang="bn">{a.body_bn}</p>
                  <p className="text-xs text-muted">
                    For {a.recipient_name || "guardian"} ({a.recipient_phone}) · {who(a.approved_by)} · {stamp(a.approved_at)} · not sent (demo)
                  </p>
                </li>
              ))}
            </ul>
            {/* Comes with the saved approvals, so it is still here after a reload */}
            <Link href="/follow-up" className="mt-3 inline-block text-brand underline">
              Go to Follow-up
            </Link>
          </div>
        )}
      </StripBox>
    </>
  );
}
