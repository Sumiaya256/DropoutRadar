# DropoutRadar · System diagrams

Goal of the whole system: **notice the students who need support, before it is too late.**
Every diagram below serves that one goal. They render on GitHub (Mermaid).

Contents
1. Use case diagram: who uses the system and for what
2. System architecture (deployment) diagram: what runs where
3. Data flow diagram (level 1): how data moves from the school's records to action
4. Entity relationship diagram: the database tables
5. Sequence diagram: what happens when a teacher saves a week
6. State diagram: the life of one flag, from "flagged" to "still enrolled"

---

## 1. Use case diagram

Actors: class teacher, head teacher / NGO manager, parent. The AI services and the
SMS gateway are external systems.

```mermaid
flowchart LR
    CT([Class teacher])
    HT([Head teacher / NGO manager])
    P([Parent])

    subgraph DR[DropoutRadar]
        UC1(Enter weekly attendance, marks, fees)
        UC2(Upload an Excel sheet)
        UC3(View risk list: Red / Amber / Green)
        UC4(View student page: why this flag)
        UC5(Preview and send Bangla voice message + SMS)
        UC6(Log follow-up: call back, home visit)
        UC7(View follow-up dashboard and class progress)
        UC8(Manage class list and repeat-grade status)
        UC9(Receive Bangla voice message / SMS)
        UC10(Call the teacher back)
    end

    CT --- UC1
    CT --- UC2
    CT --- UC3
    CT --- UC4
    CT --- UC5
    CT --- UC6
    HT --- UC7
    HT --- UC8
    HT --- UC6
    P --- UC9
    P --- UC10

    UC2 -. includes .-> UC1
    UC1 -. triggers .-> UC3
```

---

## 2. System architecture (deployment) diagram

One Next.js app holds both the screens and the backend API, so there is no
separate backend server to connect later. Everything except the AI and SMS
providers runs on free tiers.

```mermaid
flowchart TB
    subgraph Users
        T[Teacher's phone or laptop browser]
        PP[Parent's phone]
    end

    subgraph Vercel["Vercel (Hobby, free)"]
        FE[Next.js pages: the 5 screens]
        API[Next.js API routes / server actions]
        RE[Risk engine: our 4 rules]
        AIP[AI pipeline: facts to Bangla text, checks, fallback]
        XL[Excel import: SheetJS + AI column matching]
    end

    subgraph Supabase["Supabase (free)"]
        DB[(Postgres database)]
        AUTH[Auth: teacher and head-teacher logins]
        ST[Storage: voice message audio files]
    end

    LLM[LLM API: Bangla explanation + SMS draft]
    TTS[Text-to-speech API: Bangla voice]
    SMS[SMS gateway, demo or real]

    T --> FE --> API
    API --> RE
    API --> AIP
    API --> XL
    API <--> DB
    FE <--> AUTH
    AIP --> LLM
    AIP --> TTS --> ST
    API --> SMS --> PP
```

---

## 3. Data flow diagram (level 1)

External entities are rectangles, processes are rounded, data stores are cylinders.

```mermaid
flowchart LR
    CT[Class teacher]
    HT[Head teacher / NGO manager]
    P[Parent]
    LLM[LLM + TTS services]

    P1(Step 1 · Collect: weekly entry or Excel upload)
    P2(Step 2 · Clean: match names, fill gaps, weekly totals)
    P3(Step 3 · Score: 4 rules to Red / Amber / Green)
    P4(Step 4 · Explain and speak: Bangla reason, SMS, voice)
    P5(Step 5 · Act and track: follow-up timeline)

    D1[(Students and classes)]
    D2[(Weekly records)]
    D3[(Risk assessments)]
    D4[(Messages)]
    D5[(Follow-ups)]

    CT -- attendance, marks, fees --> P1
    P1 -- raw week --> P2
    D1 -- class list --> P2
    P2 -- clean week --> D2
    D2 -- last 10 school days, mark history --> P3
    D1 -- repeat-grade flag --> P3
    P3 -- level + reasons --> D3
    D3 -- risk list, reasons --> CT
    D3 -- facts for Red / Amber --> P4
    P4 -- facts --> LLM
    LLM -- Bangla text, audio --> P4
    P4 -- message --> D4
    D4 -- voice + SMS --> P
    P -- call back --> CT
    CT -- call / visit logged --> P5
    P5 --> D5
    D5 -- progress, still enrolled --> HT
    D5 -. results tune the rules each term .-> P3
```

---

## 4. Entity relationship diagram

```mermaid
erDiagram
    SCHOOL ||--o{ CLASSROOM : has
    SCHOOL ||--o{ STAFF : employs
    CLASSROOM ||--o{ STUDENT : enrols
    STAFF ||--o{ CLASSROOM : "teaches (class teacher)"
    STUDENT ||--o{ WEEKLY_RECORD : "has one per week"
    STUDENT ||--o{ RISK_ASSESSMENT : "is scored each week"
    RISK_ASSESSMENT ||--o{ MESSAGE : "leads to"
    RISK_ASSESSMENT ||--o{ FOLLOW_UP : "is followed up by"
    STAFF ||--o{ FOLLOW_UP : logs

    SCHOOL {
        uuid id PK
        text name
        text district
        text plan "school or network"
    }
    CLASSROOM {
        uuid id PK
        uuid school_id FK
        int grade "6 to 10"
        text section
        uuid class_teacher_id FK
    }
    STAFF {
        uuid id PK
        uuid school_id FK
        text name
        text role "class_teacher, head_teacher, ngo_manager"
        text phone
    }
    STUDENT {
        uuid id PK
        uuid class_id FK
        int roll
        text name
        text guardian_name
        text guardian_phone
        bool repeating_grade "set once a year"
        bool enrolled
    }
    WEEKLY_RECORD {
        uuid id PK
        uuid student_id FK
        date week_start
        int days_present
        int days_absent
        text absent_days "e.g. Su,Tu,We"
        numeric test_mark
        int failed_subjects
        int fee_months_due
    }
    RISK_ASSESSMENT {
        uuid id PK
        uuid student_id FK
        date week_start
        int points "0 to 4"
        text level "green, amber, red"
        jsonb reasons "which rules hit, with numbers"
        text bangla_reason "AI-written, checked"
        text rules_version
    }
    MESSAGE {
        uuid id PK
        uuid assessment_id FK
        text channel "sms or voice"
        text body_bn
        text audio_url
        text status "draft, sent, failed"
        timestamptz sent_at
    }
    FOLLOW_UP {
        uuid id PK
        uuid assessment_id FK
        uuid staff_id FK
        text step "message_sent, parent_called_back, home_visit, attendance_check"
        text status "to_do, done"
        date due_date
        timestamptz done_at
        text note
    }
```

---

## 5. Sequence diagram: teacher saves a week

```mermaid
sequenceDiagram
    actor CT as Class teacher
    participant UI as Weekly entry screen
    participant API as Next.js API
    participant DB as Supabase Postgres
    participant RE as Risk engine (our rules)
    participant AI as AI pipeline
    participant LLM as LLM + TTS

    CT->>UI: Tap absences, type marks, set fees
    CT->>UI: Save week and see risk list
    UI->>API: POST /api/weeks (class, week, records)
    API->>DB: Save weekly records
    API->>DB: Read last 10 school days + mark history
    API->>RE: Score each student
    RE-->>API: Points, level, reasons (no AI)
    API->>DB: Save risk assessments
    loop Each Red or Amber student
        API->>AI: Facts (absent 6 of 10, fees 2 months)
        AI->>LLM: Write plain Bangla reason + SMS (max 70 characters)
        LLM-->>AI: Draft text
        AI->>AI: Check numbers match the facts and the length fits
        alt Check fails
            AI->>AI: Use a fixed Bangla template instead
        end
        AI-->>API: Bangla reason + SMS
    end
    API->>DB: Save reasons and message drafts
    API-->>UI: Risk list (Red first)
    UI-->>CT: Show Red / Amber / Green with reasons
```

---

## 6. State diagram: life of one flag

```mermaid
stateDiagram-v2
    [*] --> Flagged: weekly score is Amber or Red
    Flagged --> MessageSent: teacher sends voice + SMS
    MessageSent --> ParentResponded: parent calls back
    MessageSent --> VisitDue: no reply in 3 days
    ParentResponded --> VisitDue: Red students
    ParentResponded --> Watching: Amber students
    VisitDue --> VisitDone: home visit logged
    VisitDone --> Watching
    Watching --> AttendanceCheck: 4 weeks after flag
    AttendanceCheck --> Recovered: back to Green
    AttendanceCheck --> Flagged: still Amber or Red
    AttendanceCheck --> LeftSchool: no longer enrolled
    Recovered --> [*]
    LeftSchool --> [*]
```

`Recovered` and `LeftSchool` feed the main metric: **flagged students still enrolled next term**.
