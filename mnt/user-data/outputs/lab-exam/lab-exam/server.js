/**
 * server.js — Lab Exam System Backend
 *
 * Handles:
 *  - Student session management (assign question by student ID)
 *  - Code execution via Judge0 API
 *  - Submission evaluation against hidden test cases
 *  - Admin endpoints (view questions, submissions)
 */

const express = require("express");
const cors    = require("cors");
const axios   = require("axios");
const fs      = require("fs");
const path    = require("path");

const app  = express();
const PORT = process.env.PORT || 3000;

// ─── Middleware ────────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "frontend")));

// ─── Judge0 Configuration ─────────────────────────────────────────────────────
// Sign up for a free key at https://rapidapi.com/judge0-official/api/judge0-ce
// Then set JUDGE0_KEY in your environment or replace the placeholder below.
const JUDGE0_BASE = process.env.JUDGE0_URL || "https://judge0-ce.p.rapidapi.com";
const JUDGE0_KEY  = process.env.JUDGE0_KEY  || "YOUR_RAPIDAPI_KEY_HERE";

// Judge0 language IDs (see https://ce.judge0.com/languages)
const LANGUAGE_IDS = {
  c:      50,   // C (GCC 9.2.0)
  cpp:    54,   // C++ (GCC 9.2.0)
  java:   62,   // Java (OpenJDK 13.0.1)
  python: 71    // Python (3.8.1)
};

// ─── Data Store ───────────────────────────────────────────────────────────────
const QUESTIONS = JSON.parse(
  fs.readFileSync(path.join(__dirname, "questions.json"), "utf-8")
);

const studentAssignments = {};  // { studentId: questionId }
const submissions        = [];  // Array of all submission records

// ─── Helper: Assign Question ──────────────────────────────────────────────────
/**
 * Returns the existing assigned question for a student, or picks a new one
 * using a simple load-balancing strategy (least-assigned question wins).
 */
function assignQuestion(studentId) {
  if (studentAssignments[studentId]) {
    return QUESTIONS.find(q => q.id === studentAssignments[studentId]);
  }

  // Count current assignments per question
  const counts = {};
  QUESTIONS.forEach(q => (counts[q.id] = 0));
  Object.values(studentAssignments).forEach(qid => {
    if (counts[qid] !== undefined) counts[qid]++;
  });

  // Pick from questions with the fewest assignments (random tiebreak)
  const min = Math.min(...Object.values(counts));
  const pool = QUESTIONS.filter(q => counts[q.id] === min);
  const picked = pool[Math.floor(Math.random() * pool.length)];

  studentAssignments[studentId] = picked.id;
  return picked;
}

// ─── Helper: Judge0 Execute ───────────────────────────────────────────────────
/**
 * Submits code to Judge0 and polls until the result is ready.
 * Returns the full Judge0 result object.
 */
async function runOnJudge0(sourceCode, languageId, stdin) {
  const headers = {
    "Content-Type":    "application/json",
    "X-RapidAPI-Key":  JUDGE0_KEY,
    "X-RapidAPI-Host": "judge0-ce.p.rapidapi.com"
  };

  // Create a submission (wait=false means we poll manually)
  const create = await axios.post(
    `${JUDGE0_BASE}/submissions?base64_encoded=false&wait=false`,
    { source_code: sourceCode, language_id: languageId, stdin },
    { headers }
  );

  const token = create.data.token;
  if (!token) throw new Error("Judge0 did not return a submission token.");

  // Poll up to 15 times with 1.5s between each
  for (let i = 0; i < 15; i++) {
    await new Promise(r => setTimeout(r, 1500));
    const poll = await axios.get(
      `${JUDGE0_BASE}/submissions/${token}?base64_encoded=false`,
      { headers }
    );
    const result = poll.data;
    // Status IDs 1 = In Queue, 2 = Processing; anything > 2 is a final state
    if (result.status && result.status.id > 2) return result;
  }

  throw new Error("Judge0 timed out waiting for result.");
}

// ─── Helper: Normalise Output ─────────────────────────────────────────────────
function normalise(s) {
  return (s || "").replace(/\r\n/g, "\n").trim();
}

// ─── Helper: Status Description ───────────────────────────────────────────────
function statusDesc(id) {
  const map = {
    3:  "Accepted",
    4:  "Wrong Answer",
    5:  "Time Limit Exceeded",
    6:  "Compilation Error",
    7:  "Runtime Error (SIGSEGV)",
    8:  "Runtime Error (SIGXFSZ)",
    9:  "Runtime Error (SIGFPE)",
    10: "Runtime Error (SIGABRT)",
    11: "Runtime Error (NZEC)",
    12: "Runtime Error (Other)",
    13: "Internal Error",
    14: "Exec Format Error"
  };
  return map[id] || `Unknown (${id})`;
}

// ─── Route: Start Exam ────────────────────────────────────────────────────────
/**
 * POST /api/start
 * Body: { studentId }
 * Assigns (or retrieves) a question for the given student ID.
 * Returns the question WITHOUT hidden test cases.
 */
app.post("/api/start", (req, res) => {
  const { studentId } = req.body;
  if (!studentId || !studentId.trim()) {
    return res.status(400).json({ error: "Student ID is required." });
  }

  const id = studentId.trim().toUpperCase();
  const isExisting = !!studentAssignments[id];
  const question   = assignQuestion(id);

  if (!question) {
    return res.status(500).json({ error: "No questions available." });
  }

  // Strip hidden test cases before sending to student
  const { hiddenTestCases, ...safeQ } = question;

  console.log(`[START] ${id} -> "${question.title}" (${isExisting ? "existing" : "new"})`);
  res.json({ studentId: id, question: safeQ, isExisting });
});

// ─── Route: Run Code (sample input) ──────────────────────────────────────────
/**
 * POST /api/run
 * Body: { studentId, code, language }
 * Runs student code against the question's SAMPLE input only.
 * Used for the "Run Code" button — no submission recorded.
 */
app.post("/api/run", async (req, res) => {
  const { studentId, code, language } = req.body;
  if (!studentId || !code || !language) {
    return res.status(400).json({ error: "studentId, code, and language are required." });
  }
  if (!LANGUAGE_IDS[language]) {
    return res.status(400).json({ error: `Unsupported language: ${language}` });
  }

  const id = studentId.trim().toUpperCase();
  const qid = studentAssignments[id];
  if (!qid) return res.status(400).json({ error: "No question assigned. Start the exam first." });

  const question = QUESTIONS.find(q => q.id === qid);
  console.log(`[RUN]  ${id} | ${language}`);

  try {
    const result   = await runOnJudge0(code, LANGUAGE_IDS[language], question.sampleInput);
    const statusId = result.status?.id;
    const actual   = normalise(result.stdout);
    const expected = normalise(question.sampleOutput);

    let verdict;
    if (statusId === 6)       verdict = "Compilation Error";
    else if (statusId > 6)    verdict = statusDesc(statusId);
    else if (actual === expected) verdict = "Accepted";
    else                      verdict = "Wrong Answer";

    res.json({
      verdict,
      statusDescription: statusDesc(statusId),
      stdout:        result.stdout        || "",
      stderr:        result.stderr        || "",
      compileOutput: result.compile_output || "",
      expected:      question.sampleOutput,
      time:          result.time,
      memory:        result.memory
    });

  } catch (err) {
    console.error("[RUN ERROR]", err.message);
    res.status(502).json({
      error: "Execution failed. Ensure your Judge0 API key is set correctly.",
      detail: err.message
    });
  }
});

// ─── Route: Submit Code (all hidden test cases) ───────────────────────────────
/**
 * POST /api/submit
 * Body: { studentId, code, language }
 * Runs code against every hidden test case and records the submission.
 */
app.post("/api/submit", async (req, res) => {
  const { studentId, code, language } = req.body;
  if (!studentId || !code || !language) {
    return res.status(400).json({ error: "studentId, code, and language are required." });
  }
  if (!LANGUAGE_IDS[language]) {
    return res.status(400).json({ error: `Unsupported language: ${language}` });
  }

  const id = studentId.trim().toUpperCase();
  const qid = studentAssignments[id];
  if (!qid) return res.status(400).json({ error: "No question assigned. Start the exam first." });

  const question = QUESTIONS.find(q => q.id === qid);
  console.log(`[SUBMIT] ${id} | ${language} | "${question.title}"`);

  const testCases      = question.hiddenTestCases;
  const caseResults    = [];
  let passed           = 0;
  let overallVerdict   = "Accepted"; // degraded on first failure

  for (let i = 0; i < testCases.length; i++) {
    const tc = testCases[i];
    try {
      const result   = await runOnJudge0(code, LANGUAGE_IDS[language], tc.input);
      const statusId = result.status?.id;
      const actual   = normalise(result.stdout);
      const expected = normalise(tc.output);

      let tcVerdict;
      if (statusId === 6) {
        tcVerdict = "Compilation Error";
        overallVerdict = "Compilation Error";
      } else if (statusId > 6) {
        tcVerdict = statusDesc(statusId);
        if (overallVerdict === "Accepted") overallVerdict = "Runtime Error";
      } else if (actual === expected) {
        tcVerdict = "Accepted";
        passed++;
      } else {
        tcVerdict = "Wrong Answer";
        if (overallVerdict === "Accepted") overallVerdict = "Wrong Answer";
      }

      caseResults.push({
        testCase:      i + 1,
        verdict:       tcVerdict,
        expected:      tc.output,
        actual:        result.stdout        || "",
        stderr:        result.stderr        || "",
        compileOutput: result.compile_output || ""
      });

      // No point running more cases if it won't compile
      if (statusId === 6) break;

    } catch (err) {
      console.error(`[SUBMIT] TC ${i+1} error:`, err.message);
      caseResults.push({ testCase: i + 1, verdict: "Execution Error", error: err.message });
      overallVerdict = "Execution Error";
      break;
    }
  }

  // Record submission in memory + file
  const record = {
    id:            `sub_${Date.now()}`,
    studentId:     id,
    questionId:    qid,
    questionTitle: question.title,
    language,
    code,
    verdict:       overallVerdict,
    passed,
    total:         testCases.length,
    timestamp:     new Date().toISOString()
  };
  submissions.push(record);

  try {
    fs.writeFileSync(
      path.join(__dirname, "submissions.json"),
      JSON.stringify(submissions, null, 2)
    );
  } catch (e) { /* non-fatal */ }

  console.log(`[SUBMIT RESULT] ${id}: ${overallVerdict} (${passed}/${testCases.length})`);

  res.json({ verdict: overallVerdict, passed, total: testCases.length, results: caseResults });
});

// ─── Admin Routes ─────────────────────────────────────────────────────────────

/** GET /api/admin/questions — All questions with hidden cases (admin only) */
app.get("/api/admin/questions", (_req, res) => res.json(QUESTIONS));

/** GET /api/admin/submissions — All submission records (code omitted) */
app.get("/api/admin/submissions", (_req, res) => {
  res.json({
    total:       submissions.length,
    submissions: submissions.map(({ code, ...rest }) => rest)
  });
});

/** GET /api/admin/assignments — Current student → question mapping */
app.get("/api/admin/assignments", (_req, res) => {
  const data = Object.entries(studentAssignments).map(([sid, qid]) => ({
    studentId:     sid,
    questionId:    qid,
    questionTitle: QUESTIONS.find(q => q.id === qid)?.title
  }));
  res.json({ total: data.length, assignments: data });
});

/** POST /api/admin/questions — Add a question at runtime */
app.post("/api/admin/questions", (req, res) => {
  const q = req.body;
  if (!q.title || !q.description || !q.hiddenTestCases) {
    return res.status(400).json({ error: "title, description, and hiddenTestCases are required." });
  }
  q.id = `q${Date.now()}`;
  QUESTIONS.push(q);
  fs.writeFileSync(path.join(__dirname, "questions.json"), JSON.stringify(QUESTIONS, null, 2));
  res.status(201).json({ message: "Question added.", question: q });
});

// ─── Catch-all: serve frontend ────────────────────────────────────────────────
app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "frontend", "index.html"));
});

// ─── Start ────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🚀  Lab Exam Server  →  http://localhost:${PORT}`);
  console.log(`📚  Questions loaded: ${QUESTIONS.length}`);
  const keyOk = JUDGE0_KEY !== "YOUR_RAPIDAPI_KEY_HERE";
  console.log(`🔑  Judge0 API key : ${keyOk ? "✅ configured" : "⚠️  NOT SET (add JUDGE0_KEY env var)"}\n`);
});
