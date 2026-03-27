# Lab Exam System

A full-stack programming lab exam platform. Students log in with a Student ID, receive a coding question, write a solution, and get it evaluated live via the Judge0 code execution API.

---

## Project Structure

```
lab-exam/
|-- server.js            <- Express backend
|-- package.json         <- Node dependencies
|-- questions.json       <- Question bank with hidden test cases
|-- submissions.json     <- Auto-created after first submission
|
+-- frontend/
    |-- index.html       <- Single-page app (3 screens)
    |-- style.css        <- Dark terminal theme
    +-- script.js        <- Frontend logic (timer, editor, API)
```

---

## Prerequisites

- Node.js v16+ from https://nodejs.org
- A free Judge0 API key from https://rapidapi.com/judge0-official/api/judge0-ce
  (Sign up, click Subscribe to Test, pick the free Basic plan. Your key is under X-RapidAPI-Key.)

---

## Setup

### 1. Install dependencies

```bash
cd lab-exam
npm install
```

### 2. Set your Judge0 API key

macOS / Linux:
```bash
export JUDGE0_KEY="your_key_here"
```

Windows CMD:
```cmd
set JUDGE0_KEY=your_key_here
```

Windows PowerShell:
```powershell
$env:JUDGE0_KEY="your_key_here"
```

Or open server.js and replace "YOUR_RAPIDAPI_KEY_HERE" directly.

### 3. Start the server

```bash
node server.js
# or for auto-reload:
npm run dev
```

### 4. Open the app

http://localhost:3000

---

## Student Usage

1. Enter your Student ID and click Start Exam
2. A question is assigned (same question always returns for same ID)
3. Write your solution (Tab inserts 4 spaces)
4. Choose language: C, C++, Java, or Python
5. Click Run to test against the sample input
6. Click Submit to run against all hidden test cases
7. Exam auto-submits when the 30-minute timer expires
8. Code is auto-saved in localStorage every 500ms

---

## Admin Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /api/admin/questions | All questions with hidden test cases |
| GET | /api/admin/submissions | All submission records |
| GET | /api/admin/assignments | Student to question mapping |
| POST | /api/admin/questions | Add a question at runtime |

Example (add a question):
```bash
curl -X POST http://localhost:3000/api/admin/questions \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Hello World",
    "description": "Print Hello World",
    "difficulty": "Easy",
    "sampleInput": "",
    "sampleOutput": "Hello World",
    "hiddenTestCases": [
      { "input": "", "output": "Hello World" }
    ]
  }'
```

---

## Adding Questions

Edit questions.json. Each question needs:

```json
{
  "id": "q9",
  "title": "...",
  "description": "...",
  "difficulty": "Easy",
  "sampleInput": "...",
  "sampleOutput": "...",
  "explanation": "Optional hint",
  "hiddenTestCases": [
    { "input": "...", "output": "..." }
  ]
}
```

Restart the server after editing.

---

## Judging Logic

- Run Code: sample input only (preview, no record kept)
- Submit Code: all hidden test cases run sequentially
- Outputs are trimmed and line-endings normalised before comparison
- Stops early on Compilation Error
- Verdicts: Accepted / Wrong Answer / Compilation Error / Runtime Error

---

## Persistence

| Data | Where |
|------|-------|
| Questions | questions.json (persistent) |
| Submissions | submissions.json (written after each submit) |
| Student assignments | In-memory (resets on server restart) |
| Student code | localStorage in browser |
| Exam timer | localStorage in browser |

---

## Troubleshooting

Cannot connect to server -> Run node server.js, visit http://localhost:3000

Execution failed / API key error -> Set JUDGE0_KEY env var. Check server startup log for a warning.

Wrong output even though logic is correct -> Check for trailing newlines. The system trims both sides before comparing.

Timer resets after refresh -> Use the same Student ID. Timer is keyed by Student ID in localStorage.
