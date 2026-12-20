# DropoutRadar · System diagrams

Goal of the whole system: **notice the students who need support, before it is too late.**
Every diagram below serves that one goal. They render on GitHub (Mermaid).

Updated 17 Dec 2026: three school roles (Head Teacher, Class Teacher, Subject Teacher),
marks and homework per subject, two kinds of absence, provenance on every record,
access requests, a dashboard without AI, and Excel import from a fixed template without AI.
The AI explains patterns our code has already found; it does not decide the risk colour.

Updated 18 Dec 2026: colours by role, so each diagram reads at a glance; homework and tests
are stored once with their total marks; the entity relationship diagram is split into three parts.

Updated 20 Dec 2026: the guardian SMS starts from our ready-made Bangla texts, not from AI. The teacher edits and
approves it, and the approval is saved. Nothing is sent yet (demo). Voice messages and the `MESSAGE` table are planned.

**Colour key used in every diagram**

| Colour | Means |
|---|---|
| 🟣 Purple | Head Teacher |
| 🔵 Blue | Class Teacher, or our code |
| 🟢 Green | Subject Teacher, or a good outcome |
| 🟠 Orange | Guardian and other people outside the school |
| 🟡 Yellow | Data that is saved (database) |
| 🩷 Pink | AI |
| 🔴 Red | A flag or a refusal |

Contents
1. Use case diagram: who uses the system and for what
2. System architecture (deployment) diagram: what runs where
3. Data flow diagram (level 1): how data moves from the school's records to action
4. Entity relationship diagrams: the database tables, in three parts
5. Sequence diagram: what happens when teachers save a week
6. State diagram: the life of one flag, from "flagged" to "still enrolled"
7. State diagram: a Subject Teacher's access request

---

## 1. Use case diagram

Actors: Head Teacher (runs the school), Class Teacher (responsible for one section),
Subject Teacher (teaches one subject in several classes), Guardian. One person can be
both a Class Teacher and a Subject Teacher. The AI service and the SMS gateway are
external systems.

Each person's lines have their colour. Boxes: 🟡 enter data · ⚪ look at results · 🔴 act on a student · 🟠 the guardian's side.

```mermaid
flowchart LR
    HT([Head Teacher])
    CT([Class Teacher])
    ST([Subject Teacher])
    G([Guardian])

    subgraph DR[DropoutRadar]
        UC1(Enter weekly attendance: unexplained / excused, and fees)
        UC2(Enter homework and test marks for own subject)
        UC3(Import an Excel sheet from our template)
        UC4(View risk list: Red / Amber / Green)
        UC5(View student page: why this flag, who entered each number)
        UC6(View dashboard charts)
        UC7(Ask for the full student overview)
        UC8(Approve or decline an access request)
        UC9(Preview and send Bangla SMS + voice message)
        UC10(Log follow-up: guardian call, home visit)
        UC11(Receive Bangla SMS / voice message)
        UC12(Call the Class Teacher back)
    end

    CT --- UC1
    CT --- UC3
    CT --- UC4
    CT --- UC5
    CT --- UC6
    CT --- UC8
    CT --- UC9
    CT --- UC10
    ST --- UC2
    ST --- UC3
    ST --- UC6
    ST --- UC7
    HT --- UC4
    HT --- UC5
    HT --- UC6
    G --- UC11
    G --- UC12

    UC3 -. fills .-> UC1
    UC3 -. fills .-> UC2
    UC1 -. updates .-> UC4
    UC2 -. updates .-> UC4
    UC7 -. sent to .-> UC8

    classDef head fill:#fbefff,stroke:#8250df,stroke-width:2px,color:#1f2328
    classDef ctc fill:#ddf4ff,stroke:#0969da,stroke-width:2px,color:#1f2328
    classDef stc fill:#dafbe1,stroke:#1a7f37,stroke-width:2px,color:#1f2328
    classDef guard fill:#fff1e5,stroke:#bc4c00,stroke-width:2px,color:#1f2328
    classDef enter fill:#fff8c5,stroke:#9a6700,color:#1f2328
    classDef view fill:#f6f8fa,stroke:#57606a,color:#1f2328
    classDef act fill:#ffebe9,stroke:#cf222e,color:#1f2328
    class HT head
    class CT ctc
    class ST stc
    class G,UC11,UC12 guard
    class UC1,UC2,UC3 enter
    class UC4,UC5,UC6 view
    class UC7,UC8,UC9,UC10 act
    linkStyle 0,1,2,3,4,5,6,7 stroke:#0969da,stroke-width:2px
    linkStyle 8,9,10,11 stroke:#1a7f37,stroke-width:2px
    linkStyle 12,13,14 stroke:#8250df,stroke-width:2px
    linkStyle 15,16 stroke:#bc4c00,stroke-width:2px
    style DR fill:#ffffff,stroke:#8c959f,color:#1f2328
```

Who sees what (checked in the database on 18 Dec with one demo login per role):

| Role | Sees | Colours |
|---|---|---|
| 🟣 Head Teacher | Whole school, every class and subject | Yes |
| 🔵 Class Teacher | Own section, all subjects | Yes |
| 🟢 Subject Teacher | Own subject in the classes they teach; the full student page only after the Class Teacher approves | Only after approval |

---

## 2. System architecture (deployment) diagram

One Next.js app holds both the screens and the backend, so there is no separate
backend server to connect later. Row-level security in the database decides what
each role may read and write. Everything runs on free tiers; SMS is demo only.

🟠 people · 🔵 our code on Vercel · 🟡 Supabase (saved data and logins) · 🩷 AI · ⚪ SMS gateway

```mermaid
flowchart TB
    subgraph Users
        T[Teacher's phone or laptop browser]
        PP[Guardian's phone]
    end

    subgraph Vercel["Vercel (Hobby, free)"]
        FE[Next.js pages: login, entry, import, risk list, student, follow-up, access, dashboard]
        RE[Risk engine: our 4 rules]
        PAT[Pattern finder: homework vs test gaps, with exact numbers]
        XL[Excel import: SheetJS, fixed template, no AI]
        CH[Dashboard charts: counts and averages, no AI]
        AIP["AI pipeline (Dec 18): explain pattern, check numbers, template fallback"]
    end

    subgraph Supabase["Supabase (free)"]
        AUTH[Auth: one login per teacher]
        DB[("Postgres + row-level security by role")]
        STO[Storage: voice message audio]
    end

    LLM["OpenRouter and Gemini, free AI models: explanation for the teacher"]
    TTS["Text-to-speech (Gemini): Bangla voice"]
    SMS[SMS gateway: demo mode]

    T --> FE
    FE <--> AUTH
    FE <--> DB
    FE --> RE
    FE --> PAT
    FE --> XL --> DB
    FE --> CH
    FE --> AIP
    AIP --> LLM
    AIP --> TTS --> STO
    AIP --> SMS --> PP

    classDef user fill:#fff1e5,stroke:#bc4c00,stroke-width:2px,color:#1f2328
    classDef code fill:#ddf4ff,stroke:#0969da,color:#1f2328
    classDef data fill:#fff8c5,stroke:#9a6700,stroke-width:2px,color:#1f2328
    classDef ai fill:#ffeff7,stroke:#bf3989,stroke-width:2px,color:#1f2328
    classDef ext fill:#f6f8fa,stroke:#57606a,color:#1f2328
    class T,PP user
    class FE,RE,PAT,XL,CH code
    class AIP,LLM,TTS ai
    class AUTH,DB,STO data
    class SMS ext
    style Users fill:#fffaf5,stroke:#bc4c00,color:#1f2328
    style Vercel fill:#f5faff,stroke:#0969da,color:#1f2328
    style Supabase fill:#fffdf0,stroke:#9a6700,color:#1f2328
```

---

## 3. Data flow diagram (level 1)

External entities are rectangles, processes are rounded, data stores are cylinders.
Every saved record keeps its provenance: who entered it, when, and whether it was
typed or imported (with the file name).

🟣 Head Teacher · 🔵 Class Teacher · 🟢 Subject Teacher · 🟠 Guardian · teal = our code's steps · 🟡 saved data · 🩷 AI

```mermaid
flowchart LR
    CT[Class Teacher]
    ST[Subject Teacher]
    HT[Head Teacher]
    G[Guardian]
    LLM[LLM + TTS services]

    P1(Step 1 · Collect: weekly entry or Excel template, with provenance)
    P2(Step 2 · Check: roll numbers exist, marks 0 to the total, no duplicate result)
    P3(Step 3 · Score: our 4 rules to Red / Amber / Green)
    P4(Step 4 · Find patterns: homework vs test gaps, with exact numbers)
    P5("Step 5 · Explain and message (Dec 18): AI reasons from our list, our checks, SMS, voice")
    P6(Step 6 · Act and track: follow-up timeline)

    D1[(Students, classes, subjects, teaching)]
    D2[(Weekly records: absences, fees)]
    D3[(Homework and tests: total marks once, one result per student)]
    D7[(Import files)]
    D4[(Risk assessments)]
    D5[(Messages)]
    D6[(Follow-ups)]

    CT -- absences, fees --> P1
    ST -- homework, test marks --> P1
    P1 -- raw rows --> P2
    D1 -- class list, who teaches what --> P2
    P2 -- clean week --> D2
    P2 -- clean results --> D3
    P2 -- file name, who imported, rows saved / rejected --> D7
    D2 -- last 10 school days, fees --> P3
    D3 -- latest and previous test, failed subjects --> P3
    D1 -- repeating the class --> P3
    D3 -- homework and test history --> P4
    P3 -- level, reasons --> CT
    P3 -- level, reasons --> HT
    P4 -- pattern notes --> CT
    P4 -- own subject only --> ST
    CT -- decides to act --> D4
    D4 -- facts and pattern --> P5
    P5 -- facts --> LLM
    LLM -- reasons, Bangla text, audio --> P5
    P5 -- checked message --> D5
    D5 -- SMS + voice --> G
    G -- call back --> CT
    CT -- call / visit logged --> P6
    P6 --> D6
    D6 -- progress, still enrolled --> HT
    D6 -. results tune the rules each term .-> P3

    classDef head fill:#fbefff,stroke:#8250df,stroke-width:2px,color:#1f2328
    classDef ctc fill:#ddf4ff,stroke:#0969da,stroke-width:2px,color:#1f2328
    classDef stc fill:#dafbe1,stroke:#1a7f37,stroke-width:2px,color:#1f2328
    classDef guard fill:#fff1e5,stroke:#bc4c00,stroke-width:2px,color:#1f2328
    classDef proc fill:#e0f7f4,stroke:#1b7c83,color:#1f2328
    classDef data fill:#fff8c5,stroke:#9a6700,color:#1f2328
    classDef ai fill:#ffeff7,stroke:#bf3989,stroke-width:2px,color:#1f2328
    class HT head
    class CT ctc
    class ST stc
    class G guard
    class P1,P2,P3,P4,P6 proc
    class P5,LLM ai
    class D1,D2,D3,D4,D5,D6,D7 data
```

---

## 4. Entity relationship diagrams

The database has 14 tables, shown in three parts so each one fits on a screen.
A box with no columns is shown in full in another part.

Provenance columns: `entered_by` (the staff member who saved it), `source`
(`typed` or `excel`), `import_id` (which file, when imported) and `entered_at`.
`risk_assessment` is saved when a Class Teacher acts on a flag, so we keep exactly
what they saw and which rules version produced it. The list itself is scored live
from the latest records.

### 4a. School and people

```mermaid
erDiagram
    SCHOOL ||--o{ STAFF : employs
    SCHOOL ||--o{ CLASSROOM : has
    SCHOOL ||--o{ SUBJECT : teaches
    STAFF ||--o{ CLASSROOM : "is Class Teacher of"
    STAFF ||--o{ TEACHING : "teaches"
    CLASSROOM ||--o{ TEACHING : "has subject teachers"
    SUBJECT ||--o{ TEACHING : "taught as"
    CLASSROOM ||--o{ STUDENT : enrols

    SCHOOL {
        uuid id PK
        text name
        text district
        text plan "school or network"
    }
    STAFF {
        uuid id PK
        uuid school_id FK
        uuid user_id FK "Supabase Auth login"
        text name
        bool is_head_teacher
        text phone
    }
    CLASSROOM {
        uuid id PK
        uuid school_id FK
        int class_level "6 to 10"
        text section "e.g. A"
        uuid class_teacher_id FK
    }
    SUBJECT {
        uuid id PK
        uuid school_id FK
        text name "Bangla, English, Mathematics..."
    }
    TEACHING {
        uuid staff_id FK "key part 1"
        uuid class_id FK "key part 2"
        uuid subject_id FK "key part 3"
    }
    STUDENT {
        uuid id PK
        uuid class_id FK
        int roll "unique in the class"
        text name
        text guardian_name
        text guardian_phone
        bool repeating_class "set once a year"
        bool enrolled
    }
```

### 4b. What teachers enter

Total marks are entered once per homework or test; each student then gets one result:
not submitted, or marks from 0 to that total. Percentages are worked out by our code.

```mermaid
erDiagram
    STUDENT ||--o{ WEEKLY_RECORD : "has one per week"
    CLASSROOM ||--o{ ASSESSMENT : "is given"
    SUBJECT ||--o{ ASSESSMENT : "has homework and tests"
    ASSESSMENT ||--o{ ASSESSMENT_RESULT : "has one per student"
    STUDENT ||--o{ ASSESSMENT_RESULT : "gets"
    STAFF ||--o{ IMPORT_FILE : uploads
    IMPORT_FILE ||--o{ WEEKLY_RECORD : "filled"
    IMPORT_FILE ||--o{ ASSESSMENT : "filled"
    IMPORT_FILE ||--o{ ASSESSMENT_RESULT : "filled"
    STAFF ||--o{ WEEKLY_RECORD : "entered"
    STAFF ||--o{ ASSESSMENT : "created"
    STAFF ||--o{ ASSESSMENT_RESULT : "entered"

    WEEKLY_RECORD {
        uuid id PK
        uuid student_id FK
        date week_start "Sunday"
        int unexplained_absences
        int excused_absences
        text absent_days "e.g. Su,Tu,We"
        int fee_months_due
        uuid entered_by FK
        text source "typed or excel"
        uuid import_id FK "null when typed"
        timestamptz entered_at
    }
    ASSESSMENT {
        uuid id PK
        uuid class_id FK
        uuid subject_id FK
        text kind "homework or test"
        text title "HW 3, CT 1"
        date given_on
        numeric total_marks "entered once, above 0"
        uuid created_by FK
        text source "typed or excel"
        uuid import_id FK "null when typed"
        timestamptz created_at
    }
    ASSESSMENT_RESULT {
        uuid id PK
        uuid assessment_id FK
        uuid student_id FK
        text status "submitted or not_submitted"
        numeric marks "0 to total, empty when not submitted"
        uuid entered_by FK
        text source "typed or excel"
        uuid import_id FK "null when typed"
        timestamptz entered_at
    }
    IMPORT_FILE {
        uuid id PK
        uuid uploaded_by FK
        text file_name
        int rows_saved
        int rows_rejected
        timestamptz uploaded_at
    }
```

### 4c. Results and actions

```mermaid
erDiagram
    STUDENT ||--o{ RISK_ASSESSMENT : "is flagged in"
    STAFF ||--o{ RISK_ASSESSMENT : "saved"
    RISK_ASSESSMENT ||--o{ MESSAGE : "leads to"
    RISK_ASSESSMENT ||--o{ GUARDIAN_MESSAGE_APPROVAL : "has approved SMS"
    STAFF ||--o{ GUARDIAN_MESSAGE_APPROVAL : approved
    STUDENT ||--o{ GUARDIAN_MESSAGE_APPROVAL : "is about"
    RISK_ASSESSMENT ||--o{ FOLLOW_UP : "is followed up by"
    STAFF ||--o{ FOLLOW_UP : logs
    STAFF ||--o{ ACCESS_REQUEST : "asks (Subject Teacher)"
    STUDENT ||--o{ ACCESS_REQUEST : "is about"

    RISK_ASSESSMENT {
        uuid id PK
        uuid student_id FK
        date week_start
        int points "0 to 4"
        text level "green, amber, red"
        jsonb reasons "which rules hit, with numbers"
        jsonb notes "excused leave, homework vs test gap"
        text ai_explanation "Dec 18, checked, teacher only"
        text rules_version
        uuid created_by FK
        timestamptz created_at
    }
    MESSAGE {
        uuid id PK
        uuid assessment_id FK
        text channel "sms or voice"
        text body_bn "SMS at most 70 characters"
        text audio_url
        text status "draft, sent, failed"
        timestamptz sent_at
    }
    GUARDIAN_MESSAGE_APPROVAL {
        uuid id PK
        uuid assessment_id FK
        uuid student_id FK
        text recipient_name
        text recipient_phone "as saved for the student"
        text body_bn "at most 70 characters"
        uuid approved_by FK
        timestamptz approved_at "never changed after saving"
    }
    FOLLOW_UP {
        uuid id PK
        uuid assessment_id FK
        uuid staff_id FK
        text step "message_sent, guardian_called_back, home_visit, attendance_check"
        text status "to_do, done"
        date due_date "7 days after"
        timestamptz done_at
        text note
        jsonb note_reading "AI sorts the note, teacher confirms"
    }
    ACCESS_REQUEST {
        uuid id PK
        uuid student_id FK
        uuid requested_by FK "Subject Teacher"
        text reason
        text status "pending, approved, declined"
        uuid decided_by FK "Class Teacher"
        timestamptz requested_at
        timestamptz decided_at
    }
```

---

## 5. Sequence diagram: teachers save a week

Shaded bands: 🔵 the Class Teacher saves · 🟢 the Subject Teacher saves · 🟡 the risk list is scored (no AI) · 🔴 the Class Teacher acts · 🩷 AI (Dec 18).

```mermaid
sequenceDiagram
    actor CT as Class Teacher
    actor ST as Subject Teacher
    participant UI as Weekly entry screen
    participant DB as Supabase (row-level security)
    participant RE as Risk engine (our 4 rules)
    participant PF as Pattern finder (our code)
    participant AI as AI pipeline (Dec 18)

    rect rgba(9, 105, 218, 0.15)
        CT->>UI: Unexplained / excused absences, fees
        UI->>DB: Save weekly records (entered_by, source = typed)
        DB-->>UI: Allowed only for own section
    end
    rect rgba(26, 127, 55, 0.15)
        ST->>UI: Homework and test marks, own subject
        UI->>DB: Save results (entered_by, source = typed)
        DB-->>UI: Allowed only for own subject and classes
    end
    rect rgba(154, 103, 0, 0.15)
        CT->>UI: Open risk list
        UI->>DB: Read last 10 school days, tests, fees
        UI->>RE: Score each student
        RE-->>UI: Points, level, reasons (no AI)
        UI->>PF: Homework and test history
        PF-->>UI: Gap notes with exact numbers (no points)
        UI-->>CT: Red / Amber / Green with reasons and notes
    end
    rect rgba(207, 34, 46, 0.15)
        CT->>UI: Act on a flagged student
        UI->>DB: Save risk assessment (what the teacher saw, rules version)
    end
    rect rgba(191, 57, 137, 0.15)
        opt From Dec 18
            UI->>AI: Facts and pattern
            AI->>AI: LLM gives reasons from our list + one action
            AI->>AI: Check every number, or use the template
            AI-->>UI: Explanation (teacher only)
        end
    end
```

---

## 6. State diagram: life of one flag

🔴 flagged · 🟡 in progress · 🟢 recovered · ⚪ left school

```mermaid
stateDiagram-v2
    [*] --> Flagged: weekly score is Amber or Red
    Flagged --> MessageSent: Class Teacher sends SMS + voice
    MessageSent --> GuardianResponded: guardian calls back
    MessageSent --> VisitDue: no reply in 3 days
    GuardianResponded --> VisitDue: Red students
    GuardianResponded --> Watching: Amber students
    VisitDue --> VisitDone: home visit logged
    VisitDone --> Watching
    Watching --> AttendanceCheck: 4 weeks after flag
    AttendanceCheck --> Recovered: back to Green
    AttendanceCheck --> Flagged: still Amber or Red
    AttendanceCheck --> LeftSchool: no longer enrolled
    Recovered --> [*]
    LeftSchool --> [*]

    classDef warn fill:#ffebe9,stroke:#cf222e,stroke-width:2px,color:#1f2328
    classDef step fill:#fff8c5,stroke:#9a6700,color:#1f2328
    classDef good fill:#dafbe1,stroke:#1a7f37,stroke-width:2px,color:#1f2328
    classDef gone fill:#f6f8fa,stroke:#57606a,color:#1f2328
    class Flagged warn
    class MessageSent,GuardianResponded,VisitDue,VisitDone,Watching,AttendanceCheck step
    class Recovered good
    class LeftSchool gone
```

`Recovered` and `LeftSchool` feed the main metric: **flagged students still enrolled next term**.

---

## 7. State diagram: a Subject Teacher's access request

🟡 waiting · 🟢 approved · 🔴 declined

```mermaid
stateDiagram-v2
    [*] --> Pending: Subject Teacher asks for the full student overview
    Pending --> Approved: Class Teacher approves
    Pending --> Declined: Class Teacher declines
    Approved --> [*]: Subject Teacher sees all subjects and the colour for this student
    Declined --> [*]: Subject Teacher keeps own subject only

    classDef step fill:#fff8c5,stroke:#9a6700,color:#1f2328
    classDef good fill:#dafbe1,stroke:#1a7f37,stroke-width:2px,color:#1f2328
    classDef warn fill:#ffebe9,stroke:#cf222e,stroke-width:2px,color:#1f2328
    class Pending step
    class Approved good
    class Declined warn
```
