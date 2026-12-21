# DropoutRadar · ড্রপআউট রাডার

**Find the students who need support before they leave school.**

Aethermind 2026 · Category 2.6: Edtech · **SDG Target 4.1**

DropoutRadar is an early-warning app for schools in Bangladesh. Teachers enter attendance, marks and fee information. Our own rules mark students as **Red, Amber or Green** and show the reasons behind each flag. AI then does two jobs: it suggests what could explain the records, and it reads the teacher's follow-up notes. Our code checks every AI answer, and the teacher decides.

> **Built from 11 to 20 December 2026:** logins and roles, daily and weekly entry, Excel import, the risk list, follow-ups, a dashboard, a short class briefing, the AI explanation, the AI note reader, and a Bangla SMS that the teacher edits and approves. Sending the SMS and voice messages are planned, not built yet.

## Project links

| Item | Link |
|---|---|
| Lean canvas (PDF) | [View Lean Canvas (PDF)](https://drive.google.com/file/d/1WGxSzepY8SKkfB_W44fesCRMrZ_RlWPa/view?usp=sharing) |
| Video pitch (maximum 3 minutes) |[Watch the 3-minute video pitch](https://www.youtube.com/watch?v=yLRj4l9QLnU) |
| Live app | [dropoutradar.vercel.app](https://dropoutradar.vercel.app/) (invented demo data only; logins for the demo roles are given at the demo) |
| GitHub repository | [Sumiaya256/DropoutRadar](https://github.com/Sumiaya256/DropoutRadar) |
| Interactive prototype | [Open the interactive Figma prototype](https://www.figma.com/proto/Kez2nqSQEggPGYl99qQKxB/DropoutRadar-%E2%80%93-Interactive-Prototype?node-id=2-31&p=f&t=t9hlFCJZxmGaK734-1&scaling=min-zoom&content-scaling=fixed&page-id=0%3A1&starting-point-node-id=2%3A31) |

The lean canvas, video and Figma prototype are from Round 1 (5 December 2026), before the app was built.

## The problem

- **Secondary school dropout remains a serious challenge.** The secondary dropout rate was reported as 32.85% in 2023 [1].
- **Fewer than half complete upper secondary education.** Upper secondary completion was reported as 43.8% in 2025, and 21% for children from poor families [2, 3].
- **Warning signs can appear before a student leaves.** Irregular attendance and declining academic performance can signal risk; absence and fee-related difficulties are among the factors discussed in the cited research [6].
- **Information can remain separated across school records.** Attendance registers, mark sheets and fee records may be maintained separately, making it difficult for teachers to see a student's combined risk early. We did not find a documented dropout-warning feature in the BRAC BEP MIS information referenced here [10].

## How DropoutRadar works

| Step | What happens | Responsible party | Approach |
|---|---|---|---|
| 1. Collect | Enter weekly attendance, test marks, failed subjects and fee status, or upload an Excel file | Class teacher | Software |
| 2. Clean | Match student records, handle missing entries and calculate weekly totals | System | Software |
| 3. Score | Assign Red, Amber or Green risk levels and show the reasons | System | Our rule-based logic, not AI |
| 4. Explain and communicate | Suggest 2 or 3 possible reasons and one action, in English and Bangla. Prepare a Bangla SMS for the guardian, which the teacher edits and approves (demo: not sent). Voice message (planned) | System | AI writes its own reasons from the student's records; our code checks every answer. The SMS starts from our ready-made texts, not from AI |
| 5. Act and track | Teachers contact or visit families and write a short note; the head teacher monitors follow-up actions | School staff and system | Follow-up tracking. AI sorts the note, our code checks it, and the teacher confirms |

Follow-up outcomes can be reviewed each term to evaluate and adjust the initial risk thresholds.

### Initial risk-scoring rules

The following are our starting rules for the app and the pilot. Each triggered rule adds one point.

| Risk indicator | Points |
|---|---:|
| Absent without explanation on 3 or more of the last 10 school days | 1 |
| Marks have fallen by 15% or more, or the student has failed 2 or more subjects | 1 |
| Fees are 2 or more months overdue | 1 |
| Repeating the grade (updated once a year) | 1 |

**Risk levels:**

- **Green:** 0 points
- **Amber:** 1 point
- **Red:** 2 or more points

Teachers can see the reasons behind each risk level, rather than only seeing a colour. These thresholds are initial assumptions and will need to be evaluated using pilot data.

## Tech stack

<table>
  <tr>
    <td align="center" width="25%"><img src="https://cdn.simpleicons.org/nextdotjs/000000/ffffff" width="48" height="48" alt=""><br><b>Next.js</b><br>Runs our screens and backend in one app.</td>
    <td align="center" width="25%"><img src="https://cdn.simpleicons.org/typescript" width="48" height="48" alt=""><br><b>TypeScript</b><br>The language we write the app in.</td>
    <td align="center" width="25%"><img src="https://cdn.simpleicons.org/tailwindcss" width="48" height="48" alt=""><br><b>Tailwind CSS</b><br>Styles the screens.</td>
    <td align="center" width="25%"><img src="https://cdn.simpleicons.org/supabase" width="48" height="48" alt=""><br><b>Supabase</b><br>Stores data and logins.</td>
  </tr>
  <tr>
    <td align="center" width="25%"><img src="https://cdn.simpleicons.org/vercel/000000/ffffff" width="48" height="48" alt=""><br><b>Vercel</b><br>Puts the app online.</td>
    <td align="center" width="25%"><img src="https://cdn.simpleicons.org/openrouter" width="48" height="48" alt=""><br><b>OpenRouter</b><br>Free AI models that suggest reasons and read follow-up notes.</td>
    <td align="center" width="25%"><img src="https://sheetjs.com/sketch128.png" width="48" height="48" alt=""><br><b>SheetJS</b><br>Reads uploaded Excel files.</td>
    <td align="center" width="25%"><img src="https://cdn.simpleicons.org/github/181717/ffffff" width="48" height="48" alt=""><br><b>GitHub</b><br>Keeps our code and its history.</td>
  </tr>
</table>


## Round 1 prototype screens

The interactive Figma prototype demonstrates one school week using fictional sample student data (Rima, Class 8).

| # | Screen | Intended user | Main features |
|---:|---|---|---|
| 1 | Weekly entry | Class teacher | Record absences, test marks, failed subjects and fee status |
| 2 | Risk list | Class teacher | View the Class 8 overview: 2 Red, 6 Amber and 12 Green students, with reasons |
| 3 | Student page | Class teacher | Review triggered rules, the Bangla explanation and a suggested next step |
| 4 | Parent message | Parent / school staff | Preview a Bangla one-part SMS (63 of 70 characters) |
| 5 | Follow-up | Head teacher / Class teacher | Track follow-ups due within 7 days, flagged students still enrolled and progress by class |

## Target users and beneficiaries

- **Potential paying customers:** MPO-based non-government secondary schools as the primary market, followed by non-MPO private secondary schools and NGO-run schools. NGOs and donor-funded education organizations may also serve as potential partners.
- **Primary users:** Class teachers, head teachers and MPO based non-government schools.
- **Beneficiaries:** Students in Grades 6–10 and their parents.
- **Initial market to explore:** BRAC's education network, reported as including 3,903 schools and learning centres [8]. The proposed approach is to begin with a pilot in 3 schools.

## Business model

DropoutRadar proposes a school subscription and an organisation-level network plan.

- **School plan:** BDT 24,000 per school per year. This is a proposed price to test during the pilot.
- **Network plan:** A school network or central management office can purchase subscriptions for multiple MPO-based schools under one account at a discounted per-school rate.
- **Communication costs:** SMS costs are estimated at BDT 0.40 per message, while future Bangla voice-call costs will be charged separately or added to the subscription price once introduced.

**Illustrative unit-economics assumption:** For a school with 300 students and 15% flagged, the estimated annual SMS cost is approximately BDT 864, assuming four messages per flagged student per month at BDT 0.40 per SMS. This represents 3.6% of the proposed BDT 24,000 annual school-plan revenue. SMS delivery is planned but not yet implemented; actual costs will depend on message volume and provider pricing. Future Bangla voice-call costs are excluded from this estimate.


## SDG Target 4.1 and impact measurement

**SDG Target 4.1** aims to ensure that all girls and boys complete free, equitable and quality primary and secondary education.

DropoutRadar intends to contribute by helping schools identify students who may be at risk and follow up with them earlier.

| Indicator | How it will be measured |
|---|---|
| Main project metric | Percentage or number of flagged students who remain enrolled in the following term, compared with the school's previous-year baseline |
| Follow-up indicator | Number of flagged students receiving a follow-up within 7 days |
| Attendance indicator | Attendance of flagged students during the 4 weeks after they are flagged |
| SDG indicator 4.1.2 | Completion rate, reported for participating pilot schools each year where the required data is available |

These measures are intended to evaluate the pilot. They should not be interpreted as proof that the tool alone causes students to remain in school.

## Limitations and responsible use

DropoutRadar cannot solve the underlying causes of school dropout, including poverty, child labour, early marriage or harassment [6]. Some students may leave suddenly without earlier warning signs in attendance, marks or fee records, so the system may not identify every student at risk.

A risk flag is an indication that a student may need attention; it is not a final judgement about the student. School staff should review the reasons and speak with the student or family before deciding what support is appropriate.

## Project status

Round 1 was a static mockup with no backend or AI, as the Aethermind 2026 rules required. The backend, database, API and AI code were written in the build phase, from **11 December 2026 at 12:00 PM**.

### How the AI explanation works

1. **Our code finds the pattern**, with exact numbers (for example: absent 3 of the last 10 school days, fees 3 months late).
2. **The AI writes** 2 or 3 possible reasons and one action, in English and Bangla. It gets those patterns, what stands out in plain words (for example: fees went up in the same week the absences began), and the last 6 weeks: absences by day, tests and homework per subject, and fees. Each reason points to the facts behind it.
3. **Our code checks the answer:** every reason must point to real facts of that student and say "may", any number must be in those facts, it must not say the opposite of what stands out, and blaming words, predictions and sensitive guesses are refused. The facts and numbers on the screen are written by our code, not by the AI. A reason that fails is dropped. If the AI is busy or fewer than 2 good reasons are left after a second try, a ready-made text from our own list is shown instead, and the label says so.
4. **The teacher decides.** The AI never sets the Red, Amber or Green colour, and its reasons are never sent to guardians.

### How the AI note reader works

After a call or visit, the teacher writes a short note in Bangla, English or a mix. Fixed rules cannot read free text well, so this job needs AI.

1. **The AI picks one reason** from our list (cannot pay now, illness, work or help at home, trouble with lessons, may leave school, unclear) and copies the words of the note that show it, and any day the family promised.
2. **Our code checks the answer:** the reason must be on the list, and the copied words must really be in the note. Our code, not the AI, turns "১০ তারিখের পর" into a date.
3. **The teacher confirms or corrects it.** Only then is it saved, together with what the AI picked, so a pilot can measure how often teachers agree with the AI.
4. If the AI is busy, the teacher chooses the reason without it. The next step on the screen is our own ready-made text.

### How the guardian message works

1. **Our code picks a ready-made Bangla text** that fits the student's warning signs. Each of the 16 texts fits one SMS (70 characters). No AI is used.
2. **The teacher may edit it.** Our code stops numbers, fees, blame and predictions, because anyone holding the phone can read an SMS.
3. **The teacher approves it.** The exact text, the guardian, the teacher and the time are saved, and the app cannot change or delete that record. This is a demo: no SMS is sent.

The class briefing above the risk list is also written by our code, without AI.

### When an AI service is busy

Requests take turns between two services, OpenRouter and Google Gemini, and between the team's keys. If a key does not work, the next one is used. If one service has no good answer after 6 seconds, the other is asked too. After 20 seconds the teacher gets the ready-made text, or chooses the reason for a note by hand. The keys stay on the server and are never in this repository.

### Privacy

For the AI explanation, the AI gets no name, roll number or phone number. From a follow-up note, our code takes out phone numbers and the names saved in the app, spelled the same way. It cannot find a name typed in Bangla or spelled differently, so the note box asks teachers not to write names. Free AI models may keep what is sent to them, so only invented demo data is used.

All names, phone numbers and figures shown in the prototype and the app are **fictional sample data**. They do not represent real students or school records.

## AI tools and other tools used

The Aethermind rulebook (7.2) requires teams to disclose the AI tools and external APIs used.

| Tool | Type | Purpose |
|---|---|---|
| Claude (Anthropic) | AI assistant | Assisted with the lean canvas, sample data, video-script drafting and Figma prototype screen development |
| ChatGPT (OpenAI) | AI assistant | Assisted with project planning, prototype-building guidance and README review and revision |
| Claude Code (Anthropic) | AI coding assistant | Wrote and tested much of the app code with the team in the build phase, and helped invent the demo school data |
| OpenRouter (free models: Gemma or Nemotron, or another free model when those are busy) | External AI API | Suggests reasons and one action on the student page, in English and Bangla; sorts follow-up notes |
| Google Gemini API (free tier: Gemini 3.5 Flash-Lite, then Gemini 3.6 Flash) | External AI API | The same two jobs as OpenRouter. The two services take turns, and each one is the backup for the other |
| Supabase | External service | Database, logins and access rules |
| SheetJS, Tabler Icons, Next.js, React, Tailwind CSS, Vitest | Open-source tools | Excel files, icons, the app itself and its tests |
| Figma | Design and prototyping tool | Creating the interactive prototype |
| Inter and Noto Sans Bengali | Open-source fonts (SIL Open Font License) | Typography in the prototype |

- **External APIs:** none in Round 1; OpenRouter, Google Gemini and Supabase in the build phase.
- **AI-generated images, video or audio:** All images, videos and audio used in the project, including the video pitch and the Bangla parent voice clip, were AI-generated.
- **Planned:** Bangla text-to-speech for guardian voice messages. The service will be listed here when it is chosen.

## Team

Team details:

| Name | Role | University |
|---|---|---|
| **Ariana Ziauddin** | Team leader | **East West University** |
| **Sumiaya Sharif** | Team member | **East West University** |
| **Nusrat Jahan Tithi** | Team member | **East West University** |

## License

This project is licensed under the **MIT License**. See the [`LICENSE`](LICENSE) file for the full license text.

Copyright (c) 2026 DropoutRadar team.

## References

1. The Daily Star, 28 March 2024 (BANBEIS draft report): https://www.thedailystar.net/node/3577171
2. BBS and UNICEF, *MICS 2025 Preliminary Findings*: https://www.unicef.org/bangladesh/en/media/12191/file/MICS%20Preliminary%20findings%202025.pdf.pdf
3. The Daily Star, 20 November 2025 (MICS 2025): https://www.thedailystar.net/opinion/editorial/news/stop-rise-secondary-school-dropout-4038976
6. Hasan and Surjamokhey (2022), *Bangladesh Journal of Multidisciplinary Scientific Research*, 6(1), 24–29: https://doi.org/10.46281/bjmsr.v6i1.1884
8. BRAC, Education Programme: https://brac.net/program/education/
9. sms.bd, SMS packages and pricing: https://sms.bd/Pricing/
10. BRAC, BEP MIS: https://bepmis.brac.net/home.html
