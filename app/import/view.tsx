"use client";

// app/import/view.tsx
// Excel import of homework and test marks, using our fixed template (no AI).
// Read the file → check every cell → show what will be saved and what is wrong → save all good rows
// in one all-or-nothing call (save_marks, migration 004), with the file name kept as provenance.

import { useState, type ChangeEvent } from "react";
import { IconDownload, IconUpload } from "@tabler/icons-react";
import { useClassChoice, useClassRows } from "@/components/use-class";
import { Button, Field, Footnote, LoadState, Notice, PageHeader, PlainStrip, Select, StripBox, inputClass } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { todayInDhaka } from "@/lib/dates";
import { nextTitle } from "@/lib/entry";
import { parseSheet, templateRows, type Parsed } from "@/lib/excel/parse";

export function ImportPage() {
  const { current, classId, picker } = useClassChoice((c) => c.mySubjects.length > 0);
  const { rows, error, loading, reload } = useClassRows(classId);
  const [subjectId, setSubjectId] = useState("");
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [givenOn, setGivenOn] = useState(todayInDhaka());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  const subjects = current?.mySubjects ?? [];
  const subject = subjects.find((s) => s.id === subjectId) ?? subjects[0];

  if (!current || !subject) {
    return (
      <>
        <PageHeader title="Excel import" />
        <Notice>You do not teach a subject yet, so there are no marks to import.</Notice>
      </>
    );
  }

  const mine = rows?.assessments.filter((a) => a.subject_id === subject.id) ?? [];
  const existingTitles = new Set(mine.map((a) => a.title.toLowerCase()));

  async function downloadTemplate() {
    if (!rows || !current || !subject) return;
    const XLSX = await import("xlsx");
    const hw = nextTitle("homework", mine.filter((a) => a.kind === "homework").map((a) => a.title));
    const lastHw = mine.filter((a) => a.kind === "homework").sort((a, b) => b.given_on.localeCompare(a.given_on))[0];
    const sheet = XLSX.utils.aoa_to_sheet(templateRows(rows.students, [hw], [lastHw ? lastHw.total_marks : ""]));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Marks");
    XLSX.writeFile(book, `DropoutRadar_${current.label}_${subject.name.replaceAll(" ", "_")}_template.xlsx`);
  }

  async function readFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setMessage(null);
    setParsed(null);
    if (!file || !rows) return;
    if (file.size > 2_000_000) {
      setMessage({ tone: "error", text: "This file is larger than 2 MB. Use the DropoutRadar template." });
      return;
    }
    try {
      const XLSX = await import("xlsx");
      const book = XLSX.read(await file.arrayBuffer());
      const first = book.Sheets[book.SheetNames[0]];
      const cells = XLSX.utils.sheet_to_json<unknown[]>(first, { header: 1, raw: true, defval: "" });
      setFileName(file.name);
      setParsed(parseSheet(cells, rows.students));
    } catch {
      setMessage({ tone: "error", text: "Could not read this file. Save it as .xlsx from Excel and try again." });
    }
  }

  async function save() {
    if (!parsed?.ok || !current || !subject) return;
    setBusy(true);
    setMessage(null);
    const items = parsed.columns.map((col, i) => ({
      kind: col.kind,
      title: col.title,
      given_on: givenOn,
      total_marks: col.total,
      results: parsed.good.flatMap((g) => {
        const c = g.cells[i];
        return c ? [{ student_id: g.studentId, status: c.status, marks: c.marks }] : [];
      }),
    }));
    const { data, error: e } = await supabase.rpc("save_marks", {
      p_class: current.id,
      p_subject: subject.id,
      p_items: items,
      p_file_name: fileName,
      p_rejected: parsed.rejected.length,
    });
    setBusy(false);
    if (e) {
      setMessage({ tone: "error", text: `Nothing was saved: ${e.message}` });
      return;
    }
    const saved = (data as { saved: number } | null)?.saved ?? 0;
    setMessage({ tone: "success", text: `Saved ${saved} marks from ${fileName}. Each one shows this file as its source on the student page.` });
    setParsed(null);
    reload();
  }

  return (
    <>
      <PageHeader
        title="Excel import"
        subtitle={`Class ${current.label} · homework and test marks`}
        right={
          <div className="flex flex-wrap items-center gap-3">
            {picker}
            {subjects.length > 1 && (
              <Select label="Subject" value={subject.id} onChange={(v) => { setSubjectId(v); setParsed(null); }}>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            )}
          </div>
        }
      />
      <LoadState error={error} loading={loading}>
        <div className="mb-5 grid gap-4 rounded-lg border border-line bg-white p-4 md:grid-cols-3">
          <div className="text-sm">
            <p className="font-medium">1. Get the template</p>
            <p className="mb-2 text-muted">Header row of titles, one &quot;Total marks&quot; row, then a mark or NS per student.</p>
            <Button variant="secondary" onClick={downloadTemplate}>
              <IconDownload size={16} aria-hidden /> Download template
            </Button>
          </div>
          <Field label="2. Date the homework or test was given">
            <input type="date" value={givenOn} onChange={(e) => setGivenOn(e.target.value)} className={inputClass} />
          </Field>
          <Field label="3. Choose the filled-in file (.xlsx)">
            <span className="flex min-w-0 items-center gap-2">
              <IconUpload size={18} className="text-brand" aria-hidden />
              <input type="file" accept=".xlsx,.xls" onChange={readFile} className="w-full min-w-0 text-sm file:mr-2 file:rounded-full file:border file:border-brand file:bg-paper file:px-3 file:py-1 file:text-brand" />
            </span>
          </Field>
        </div>

        {message && <Notice tone={message.tone}>{message.text}</Notice>}
        {parsed && !parsed.ok && <Notice tone="error">{parsed.error}</Notice>}

        {parsed?.ok && (
          <>
            <PlainStrip right={<span>{fileName}</span>}>Check before saving · {subject.name}</PlainStrip>
            <StripBox className="space-y-3 px-4 py-3 text-sm">
              <p>
                <b>{parsed.columns.length}</b> column{parsed.columns.length > 1 ? "s" : ""}:{" "}
                {parsed.columns.map((c) => `${c.title} (${c.kind}, out of ${c.total})`).join(", ")}
              </p>
              {parsed.columns.some((c) => existingTitles.has(c.title.toLowerCase())) && (
                <p className="text-amber">
                  Already saved before:{" "}
                  {parsed.columns.filter((c) => existingTitles.has(c.title.toLowerCase())).map((c) => c.title).join(", ")}. Saving replaces those
                  students&apos; marks.
                </p>
              )}
              <p className="text-green">
                <b>{parsed.good.length}</b> rows ready to save.
              </p>
              {parsed.notFilled.length > 0 && (
                <p className="text-muted">
                  Not filled in (left empty, never guessed):{" "}
                  {parsed.notFilled.map((n) => `roll ${n.roll} ${n.title}`).join(", ")}
                </p>
              )}
              {parsed.rejected.length > 0 && (
                <div className="text-red">
                  <p>
                    <b>{parsed.rejected.length}</b> rows left out:
                  </p>
                  <ul className="list-disc pl-5">
                    {parsed.rejected.map((p) => (
                      <li key={p.row}>
                        Row {p.row} (roll {p.roll || "?"}): {p.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </StripBox>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Footnote>Fix left-out rows in Excel and import again; good rows already saved are simply replaced.</Footnote>
              <Button onClick={save} disabled={busy || parsed.good.length === 0}>
                {busy ? "Saving…" : `Save ${parsed.good.length} rows`}
              </Button>
            </div>
          </>
        )}
      </LoadState>
    </>
  );
}
