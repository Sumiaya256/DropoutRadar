"use client";

// app/import/view.tsx
// Excel import of one week of homework and CT marks, using our fixed template (no AI).
// Read the file → check every box → show what will be saved and what is wrong → save all good boxes
// in one all-or-nothing call (save_marks, migration 004), with the file name kept as provenance.
// A teacher can fill the week at their own pace and upload once; uploading again replaces marks.

import { useState, type ChangeEvent } from "react";
import { IconDownload, IconUpload } from "@tabler/icons-react";
import { FORM_MAX_AGE, useClassChoice, useClassRows } from "@/components/use-class";
import { Button, Field, Footnote, LoadState, Notice, PageHeader, PlainStrip, Select, StripBox, inputClass } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { forgetClass } from "@/lib/class-cache";
import { todayInDhaka } from "@/lib/dates";
import { nextTitle } from "@/lib/entry";
import { parseSheet, templateRows, type Parsed } from "@/lib/excel/parse";
import { shortDate } from "@/lib/dates";

export function ImportPage() {
  const { current, classId, picker } = useClassChoice((c) => c.mySubjects.length > 0);
  const { rows, error, loading, reload } = useClassRows(classId, FORM_MAX_AGE);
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
  // Same title and same kind = the same homework or test (the database's one_title_per_subject)
  const key = (kind: string, title: string) => `${kind}|${title.toLowerCase()}`;
  const existing = new Map(mine.map((a) => [key(a.kind, a.title), a]));

  // One week's template: the next 3 homework titles and the next CT, totals from the last ones
  const marksToSave = parsed?.ok ? parsed.good.reduce((n, g) => n + g.cells.filter((c) => c !== null).length, 0) : 0;
  const notFilledByColumn: [string, number[]][] = parsed?.ok
    ? parsed.columns.flatMap((c) => {
        const rolls = parsed.notFilled.filter((n) => n.title === c.title).map((n) => n.roll);
        return rolls.length ? [[c.title, rolls] as [string, number[]]] : [];
      })
    : [];

  async function downloadTemplate() {
    if (!rows || !current || !subject) return;
    const XLSX = await import("xlsx");
    const titlesOf = (k: "homework" | "test") => mine.filter((a) => a.kind === k).map((a) => a.title);
    const lastTotal = (k: "homework" | "test") =>
      mine.filter((a) => a.kind === k).sort((a, b) => b.given_on.localeCompare(a.given_on))[0]?.total_marks ?? "";
    const hwTitles: string[] = [];
    for (let i = 0; i < 3; i++) hwTitles.push(nextTitle("homework", [...titlesOf("homework"), ...hwTitles]));
    const columns = [
      ...hwTitles.map((title) => ({ title, kind: "homework" as const, total: lastTotal("homework") })),
      { title: nextTitle("test", titlesOf("test")), kind: "test" as const, total: lastTotal("test") },
    ];
    const heading = `DropoutRadar · Class ${current.label} · ${subject.name} · one week (Sunday to Thursday)`;
    const aoa = templateRows(heading, rows.students, columns);
    const sheet = XLSX.utils.aoa_to_sheet(aoa);
    // The "Date given" boxes are kept as text, so 05/12/2026 always means 5 December, whatever Excel's language
    const dateRow = aoa.findIndex((r) => r[0] === "Date given");
    columns.forEach((_, i) => {
      sheet[XLSX.utils.encode_cell({ r: dateRow, c: i + 2 })] = { t: "s", v: "", z: "@" };
    });
    sheet["!cols"] = [{ wch: 12 }, { wch: 24 }, ...columns.map(() => ({ wch: 12 }))];
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Marks");
    XLSX.writeFile(book, `DropoutRadar_${current.label}_${subject.name.replaceAll(" ", "_")}_week.xlsx`);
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
      setParsed(parseSheet(cells, rows.students, todayInDhaka()));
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
      // The file's own date; an older file without dates keeps a saved date, else the page's date
      given_on: col.date ?? existing.get(key(col.kind, col.title))?.given_on ?? givenOn,
      total_marks: col.total,
      results: parsed.good.flatMap((g) => {
        const c = g.cells[i];
        return c ? [{ student_id: g.studentId, status: c.status, marks: c.marks }] : [];
      }),
    })).filter((item) => item.results.length > 0); // never create an empty homework or test
    const { data, error: e } = await supabase.rpc("save_marks", {
      p_class: current.id,
      p_subject: subject.id,
      p_items: items,
      p_file_name: fileName,
      p_rejected: parsed.rejected.length + parsed.cellProblems.length,
    });
    setBusy(false);
    if (e) {
      setMessage({ tone: "error", text: `Nothing was saved: ${e.message}` });
      return;
    }
    const saved = (data as { saved: number } | null)?.saved ?? 0;
    setMessage({ tone: "success", text: `Saved ${saved} marks from ${fileName}. Each one shows this file as its source on the student page.` });
    setParsed(null);
    forgetClass(current.id);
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
            <p className="font-medium">1. Get this week&apos;s template</p>
            <p className="mb-2 text-muted">3 homework columns and 1 CT column. Fill it in at your own pace, then upload once.</p>
            <Button variant="secondary" onClick={downloadTemplate}>
              <IconDownload size={16} aria-hidden /> Download template
            </Button>
          </div>
          <div className="text-sm">
            <p className="font-medium">2. What to write in each box</p>
            <ul className="mt-1 space-y-0.5 text-muted">
              <li>a number = the marks (0 is a real mark)</li>
              <li>
                <b>NS</b> = homework not handed in (counts against the student)
              </li>
              <li>
                <b>AB</b> = absent that day (not counted). Use AB for a missed CT.
              </li>
              <li>empty = not marked yet. A whole empty column = not given this week.</li>
            </ul>
          </div>
          <Field label="3. Choose the filled-in file (.xlsx)">
            <span className="flex min-w-0 items-center gap-2">
              <IconUpload size={18} className="text-brand" aria-hidden />
              <input type="file" accept=".xlsx,.xls" onChange={readFile} className="w-full min-w-0 text-sm file:mr-2 file:rounded-full file:border file:border-brand file:bg-paper file:px-3 file:py-1 file:text-brand" />
            </span>
          </Field>
        </div>

        {message && <Notice tone={message.tone}>{message.text}</Notice>}
        {parsed && !parsed.ok && <Notice tone="error">{parsed.error}</Notice>}

        {parsed?.ok && parsed.columns.some((c) => !c.date) && (
          <div className="mb-4 max-w-xs">
            <Field label="This older file has no Date given row. Date given:">
              <input type="date" value={givenOn} onChange={(e) => setGivenOn(e.target.value)} className={inputClass} />
            </Field>
          </div>
        )}

        {parsed?.ok && (
          <>
            <PlainStrip right={<span>{fileName}</span>}>Check before saving · {subject.name}</PlainStrip>
            <StripBox className="space-y-3 px-4 py-3 text-sm">
              {parsed.columns.length > 0 && (
                <div>
                  <p className="font-medium">Will be saved:</p>
                  <ul className="list-disc pl-5">
                    {parsed.columns.map((c) => {
                      const date = c.date ?? existing.get(key(c.kind, c.title))?.given_on ?? givenOn;
                      const again = existing.has(key(c.kind, c.title));
                      return (
                        <li key={c.title}>
                          <b>{c.title}</b> · {c.kind === "test" ? "CT" : "homework"} · out of {c.total} · given {shortDate(date, true)}
                          {again && <span className="text-amber"> · saved before: these marks replace the old ones</span>}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              {parsed.notGiven.length > 0 && <p className="text-muted">Not given this week (empty column, skipped): {parsed.notGiven.join(", ")}</p>}
              {parsed.warnings.map((w) => (
                <p key={w.title} className="text-amber">
                  {w.title}: {w.reason}.
                </p>
              ))}
              {parsed.columnProblems.length > 0 && (
                <div className="text-red">
                  <p className="font-medium">Columns left out:</p>
                  <ul className="list-disc pl-5">
                    {parsed.columnProblems.map((c) => (
                      <li key={c.title}>
                        {c.title}: {c.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="text-green">
                <b>{marksToSave}</b> marks ready to save, for {parsed.good.length} students.
              </p>
              {parsed.cellProblems.length > 0 && (
                <div className="text-red">
                  <p className="font-medium">Boxes left out (the student&apos;s other marks are still saved):</p>
                  <ul className="list-disc pl-5">
                    {parsed.cellProblems.map((p) => (
                      <li key={`${p.row}-${p.title}`}>
                        Row {p.row}, roll {p.roll}, {p.title}: {p.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {parsed.rejected.length > 0 && (
                <div className="text-red">
                  <p className="font-medium">Rows left out:</p>
                  <ul className="list-disc pl-5">
                    {parsed.rejected.map((p) => (
                      <li key={p.row}>
                        Row {p.row} (roll {p.roll || "?"}): {p.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {notFilledByColumn.length > 0 && (
                <div className="text-muted">
                  <p>Not marked yet (left empty, never guessed):</p>
                  <ul className="list-disc pl-5">
                    {notFilledByColumn.map(([title, rolls]) => (
                      <li key={title}>
                        {title}: roll {rolls.join(", ")}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </StripBox>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Footnote>Fix anything in red in Excel and upload again: marks already saved are simply replaced.</Footnote>
              <Button onClick={save} disabled={busy || marksToSave === 0}>
                {busy ? "Saving…" : `Save ${marksToSave} marks`}
              </Button>
            </div>
          </>
        )}
      </LoadState>
    </>
  );
}
