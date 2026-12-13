# DropoutRadar · ড্রপআউট রাডার

**Find the students who need support before they leave school.**

Aethermind 2026 · Round 1 · Category 2.6: Edtech · **SDG Target 4.1**

DropoutRadar is an early-warning concept for schools in Bangladesh. Class teachers enter attendance, marks and fee information once a week. A rule-based system identifies students as **Red, Amber or Green** and shows the reasons behind each flag. AI is planned to explain those reasons in simple Bangla and help prepare parent voice messages or SMS. Teachers follow up with students and parents, while the head teacher monitors the progress.

> **Round 1 prototype:** This repository contains only the static frontend mockup and project documentation. It does not contain a backend, database, API integration or AI implementation.

## Round 1 submission links

| Item | Link |
|---|---|
| Lean canvas (PDF) | [View Lean Canvas (PDF)](https://drive.google.com/file/d/1WGxSzepY8SKkfB_W44fesCRMrZ_RlWPa/view?usp=sharing) |
| Video pitch (maximum 3 minutes) |[Watch the 3-minute video pitch](https://www.youtube.com/watch?v=yLRj4l9QLnU) |
| GitHub repository | [Sumiaya256/DropoutRadar](https://github.com/Sumiaya256/DropoutRadar) |
| Interactive prototype | [Open the interactive Figma prototype](https://www.figma.com/proto/Kez2nqSQEggPGYl99qQKxB/DropoutRadar-%E2%80%93-Interactive-Prototype?node-id=2-31&p=f&t=t9hlFCJZxmGaK734-1&scaling=min-zoom&content-scaling=fixed&page-id=0%3A1&starting-point-node-id=2%3A31) |

**Before submission:** Add the YouTube video pitch link and confirm that the Drive and Figma links are accessible to anyone with the link.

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
| 4. Explain and communicate | Generate a simple Bangla explanation and prepare a parent voice message or SMS | System | Planned AI functionality |
| 5. Act and track | Teachers contact or visit families; the head teacher monitors follow-up actions | School staff | Follow-up tracking |

Follow-up outcomes can be reviewed each term to evaluate and adjust the initial risk thresholds.

### Initial risk-scoring rules

The following are proposed starting rules for the prototype and pilot. Each triggered rule adds one point.

| Risk indicator | Points |
|---|---:|
| Absent on 3 or more of the last 10 school days | 1 |
| Marks have fallen by 15% or more, or the student has failed 2 or more subjects | 1 |
| Fees are 2 or more months overdue | 1 |
| Repeating the grade (updated once a year) | 1 |

**Risk levels:**

- **Green:** 0 points
- **Amber:** 1 point
- **Red:** 2 or more points

Teachers can see the reasons behind each risk level, rather than only seeing a colour. These thresholds are initial assumptions and will need to be evaluated using pilot data.

## Tech stack (planned for the build phase)

<table>
  <tr>
    <td align="center" width="25%"><img src="https://cdn.simpleicons.org/nextdotjs/000000/ffffff" width="48" height="48" alt=""><br><b>Next.js</b><br>Runs our screens and backend in one app.</td>
    <td align="center" width="25%"><img src="https://cdn.simpleicons.org/typescript" width="48" height="48" alt=""><br><b>TypeScript</b><br>The language we write the app in.</td>
    <td align="center" width="25%"><img src="https://cdn.simpleicons.org/tailwindcss" width="48" height="48" alt=""><br><b>Tailwind CSS</b><br>Styles the screens.</td>
    <td align="center" width="25%"><img src="https://cdn.simpleicons.org/supabase" width="48" height="48" alt=""><br><b>Supabase</b><br>Stores data, logins and audio files.</td>
  </tr>
  <tr>
    <td align="center" width="25%"><img src="https://cdn.simpleicons.org/vercel/000000/ffffff" width="48" height="48" alt=""><br><b>Vercel</b><br>Puts the app online.</td>
    <td align="center" width="25%"><img src="https://cdn.simpleicons.org/googlegemini" width="48" height="48" alt=""><br><b>Gemini API</b><br>Writes the Bangla explanation and voice message.</td>
    <td align="center" width="25%"><img src="https://sheetjs.com/sketch128.png" width="48" height="48" alt=""><br><b>SheetJS</b><br>Reads uploaded Excel files.</td>
    <td align="center" width="25%"><img src="https://cdn.simpleicons.org/github/181717/ffffff" width="48" height="48" alt=""><br><b>GitHub</b><br>Keeps our code and its history.</td>
  </tr>
</table>


## Prototype screens

The interactive Figma prototype demonstrates one school week using fictional sample student data (Rima, Class 8).

| # | Screen | Intended user | Main features |
|---:|---|---|---|
| 1 | Weekly entry | Class teacher | Record absences, test marks, failed subjects and fee status |
| 2 | Risk list | Class teacher | View the Class 8 overview: 3 Red, 5 Amber and 12 Green students, with reasons |
| 3 | Student page | Class teacher | Review triggered rules, the Bangla explanation and a suggested next step |
| 4 | Parent message | Parent / school staff | Preview a Bangla voice message and a one-part SMS (63 of 70 characters) |
| 5 | Follow-up | Head teacher / NGO manager | Track follow-ups due within 7 days, flagged students still enrolled and progress by class |

## Target users and beneficiaries

- **Potential paying customers:** NGO school networks, low-cost private schools and donor-funded education projects.
- **Primary users:** Class teachers, head teachers and NGO programme managers.
- **Beneficiaries:** Students in Grades 6–10 and their parents.
- **Initial market to explore:** BRAC's education network, reported as including 3,903 schools and learning centres [8]. The proposed approach is to begin with a pilot in 3 schools.

## Business model

DropoutRadar proposes a school subscription and an organisation-level network plan.

- **School plan:** BDT 24,000 per school per year. This is a proposed price to test during the pilot.
- **Network plan:** An NGO or school-network head office pays for multiple schools, at a lower price per school.
- **Communication costs:** SMS and voice-call usage would be included up to an agreed monthly limit.

**Illustrative unit-economics assumption:** For a school with 300 students and 15% of students flagged, estimated SMS costs are approximately BDT 864 per year. This is under 4% of the proposed annual school-plan revenue, based on the pricing reference used in the project [9]. Actual costs will depend on message volume, provider pricing and the communication mix.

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

## Round 1 scope and project status

In accordance with the Aethermind 2026 Round 1 restrictions, this repository contains only the static frontend mockup and documentation. It has **no backend, database, API integration or AI code**. Development of those components is planned to begin in the build phase from **11 December 2026 at 12:00 PM**.

All names, phone numbers and figures shown in the prototype are **fictional sample data**. They do not represent real students or school records.

## AI tools and other tools used

The Aethermind playbook requires teams to disclose the AI tools and external APIs used.

| Tool | Type | Purpose |
|---|---|---|
| Claude (Anthropic) | AI assistant | Assisted with the lean canvas, sample data, video-script drafting and Figma prototype screen development |
| ChatGPT (OpenAI) | AI assistant | Assisted with project planning, prototype-building guidance and README review and revision |
| Figma | Design and prototyping tool | Creating the interactive prototype |
| Inter and Noto Sans Bengali | Open-source fonts (SIL Open Font License) | Typography in the prototype |

- **External APIs used in Round 1:** None.
- **AI-generated images, video or audio:** All images, videos and audio used in the project, including the video pitch and the Bangla parent voice clip, were AI-generated.
- **Planned for the build phase:** An AI model to generate Bangla explanations and Bangla text-to-speech for parent voice calls. The specific models and APIs will be documented here if and when they are selected and integrated.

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
