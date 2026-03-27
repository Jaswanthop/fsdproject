/**
 * script.js — Lab Exam System Frontend
 *
 * Responsibilities:
 *  - Login flow (student ID → start exam)
 *  - Display assigned question
 *  - Code editor with language switching + auto-save
 *  - Timer with auto-submit
 *  - Run Code (sample input only)
 *  - Submit Code (hidden test cases)
 *  - Render results (verdict badges, per-test-case chips)
 */

// ─── Constants ────────────────────────────────────────────────
const API       = "http://localhost:3000/api";
const EXAM_MINS = 30;       // Exam duration in minutes

// Boilerplate starter code for each language
const STARTER_CODE = {
  python: `# Write your Python solution here
import sys

def solve():
    line = input()
    # TODO: implement your solution

solve()
`,
  c: `#include <stdio.h>

int main() {
    // TODO: implement your solution

    return 0;
}
`,
  cpp: `#include <iostream>
using namespace std;

int main() {
    // TODO: implement your solution

    return 0;
}
`,
  java: `import java.util.Scanner;

public class Solution {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        // TODO: implement your solution
    }
}
`
};

// ─── State ────────────────────────────────────────────────────
let studentId       = null;   // Current student ID
let currentQuestion = null;   // Assigned question object
let timerInterval   = null;   // setInterval handle
let secondsLeft     = EXAM_MINS * 60;
let submitted       = false;  // Prevent double-submits

// ─── DOM References ───────────────────────────────────────────
const loginScreen    = document.getElementById("loginScreen");
const examScreen     = document.getElementById("examScreen");
const submittedScreen= document.getElementById("submittedScreen");

const studentIdInput = document.getElementById("studentIdInput");
const startBtn       = document.getElementById("startBtn");
const loginError     = document.getElementById("loginError");

const topbarStudentId= document.getElementById("topbarStudentId");
const questionBadge  = document.getElementById("questionBadge");
const timerDisplay   = document.getElementById("timerDisplay");
const timerWrap      = document.querySelector(".timer-wrap");

const questionTitle  = document.getElementById("questionTitle");
const difficultyBadge= document.getElementById("difficultyBadge");
const questionDesc   = document.getElementById("questionDesc");
const sampleInput    = document.getElementById("sampleInput");
const sampleOutput   = document.getElementById("sampleOutput");
const explanationBlock = document.getElementById("explanationBlock");
const questionExplanation = document.getElementById("questionExplanation");

const languageSelect = document.getElementById("languageSelect");
const codeEditor     = document.getElementById("codeEditor");
const runBtn         = document.getElementById("runBtn");
const submitBtn      = document.getElementById("submitBtn");

const outputPanel    = document.getElementById("outputPanel");
const loadingIndicator = document.getElementById("loadingIndicator");
const loadingText    = document.getElementById("loadingText");
const verdictBadge   = document.getElementById("verdictBadge");
const clearOutputBtn = document.getElementById("clearOutputBtn");

const runResult      = document.getElementById("runResult");
const runStdout      = document.getElementById("runStdout");
const runExpectedWrap= document.getElementById("runExpectedWrap");
const runExpected    = document.getElementById("runExpected");
const runErrorWrap   = document.getElementById("runErrorWrap");
const runError       = document.getElementById("runError");

const submitResult   = document.getElementById("submitResult");
const submitSummary  = document.getElementById("submitSummary");
const testCaseList   = document.getElementById("testCaseList");

// ─── Utility: Show / Hide Screens ────────────────────────────
function showScreen(id) {
  document.querySelectorAll(".screen").forEach(s => {
    s.classList.remove("active");
    s.classList.add("hidden");
  });
  const target = document.getElementById(id);
  target.classList.remove("hidden");
  target.classList.add("active");
}

// ─── Utility: LocalStorage ────────────────────────────────────
function saveKey(sid)       { return `labexam_code_${sid}`; }
function timerKey(sid)      { return `labexam_timer_${sid}`; }
function langKey(sid)       { return `labexam_lang_${sid}`; }

function loadSavedCode(sid) {
  return localStorage.getItem(saveKey(sid)) || null;
}
function saveCode(sid, code) {
  localStorage.setItem(saveKey(sid), code);
}
function loadSavedLang(sid) {
  return localStorage.getItem(langKey(sid)) || "python";
}
function saveLang(sid, lang) {
  localStorage.setItem(langKey(sid), lang);
}
function loadSavedSeconds(sid) {
  const v = localStorage.getItem(timerKey(sid));
  return v ? parseInt(v, 10) : EXAM_MINS * 60;
}
function saveSeconds(sid, secs) {
  localStorage.setItem(timerKey(sid), secs);
}

// ─── Utility: Format Time ─────────────────────────────────────
function formatTime(secs) {
  const m = Math.floor(secs / 60).toString().padStart(2, "0");
  const s = (secs % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

// ─── Utility: Set Loading State ───────────────────────────────
function setLoading(msg) {
  loadingText.textContent = msg || "Running…";
  loadingIndicator.classList.remove("hidden");
  runResult.classList.add("hidden");
  submitResult.classList.add("hidden");
  verdictBadge.classList.add("hidden");
  runBtn.disabled    = true;
  submitBtn.disabled = true;
}

function clearLoading() {
  loadingIndicator.classList.add("hidden");
  runBtn.disabled    = false;
  submitBtn.disabled = false;
}

// ─── Utility: Show Verdict Badge ──────────────────────────────
function showVerdict(text, type) {
  verdictBadge.textContent = text;
  verdictBadge.className   = "verdict-badge"; // reset
  verdictBadge.classList.add(type);           // accepted | wrong | error
  verdictBadge.classList.remove("hidden");
}

// ─── Login Flow ───────────────────────────────────────────────
startBtn.addEventListener("click", handleStart);
studentIdInput.addEventListener("keydown", e => {
  if (e.key === "Enter") handleStart();
});

async function handleStart() {
  const id = studentIdInput.value.trim();
  if (!id) {
    showLoginError("Please enter your Student ID.");
    return;
  }

  setBtnLoading(startBtn, true);
  loginError.classList.add("hidden");

  try {
    const res  = await fetch(`${API}/start`, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ studentId: id })
    });
    const data = await res.json();

    if (!res.ok) {
      showLoginError(data.error || "Something went wrong.");
      return;
    }

    studentId       = data.studentId;
    currentQuestion = data.question;

    initExamScreen(data.isExisting);

  } catch (err) {
    showLoginError("Cannot connect to server. Is it running on port 3000?");
  } finally {
    setBtnLoading(startBtn, false);
  }
}

function showLoginError(msg) {
  loginError.textContent = msg;
  loginError.classList.remove("hidden");
}

function setBtnLoading(btn, loading) {
  const text   = btn.querySelector(".btn-text");
  const loader = btn.querySelector(".btn-loader");
  if (loading) {
    text.classList.add("hidden");
    loader.classList.remove("hidden");
    btn.disabled = true;
  } else {
    text.classList.remove("hidden");
    loader.classList.add("hidden");
    btn.disabled = false;
  }
}

// ─── Init Exam Screen ─────────────────────────────────────────
function initExamScreen(isExisting) {
  // Populate question details
  questionTitle.textContent = currentQuestion.title;
  questionDesc.textContent  = currentQuestion.description;
  sampleInput.textContent   = currentQuestion.sampleInput;
  sampleOutput.textContent  = currentQuestion.sampleOutput;
  topbarStudentId.textContent = `${studentId}`;
  questionBadge.textContent   = currentQuestion.id.toUpperCase();

  // Difficulty badge
  const diff = (currentQuestion.difficulty || "Easy").toLowerCase();
  difficultyBadge.textContent = currentQuestion.difficulty || "Easy";
  difficultyBadge.className   = `diff-badge ${diff}`;

  // Explanation
  if (currentQuestion.explanation) {
    questionExplanation.textContent = currentQuestion.explanation;
    explanationBlock.classList.remove("hidden");
  } else {
    explanationBlock.classList.add("hidden");
  }

  // Restore saved language or default
  const savedLang = loadSavedLang(studentId);
  languageSelect.value = savedLang;

  // Restore saved code, else load starter
  const savedCode = loadSavedCode(studentId);
  codeEditor.value = savedCode !== null ? savedCode : STARTER_CODE[savedLang] || "";

  // Restore timer
  secondsLeft = isExisting ? loadSavedSeconds(studentId) : EXAM_MINS * 60;
  if (secondsLeft <= 0) {
    // Time already expired — auto-submit immediately
    showScreen("examScreen");
    handleAutoSubmit();
    return;
  }

  startTimer();
  showScreen("examScreen");
  codeEditor.focus();
}

// ─── Timer ────────────────────────────────────────────────────
function startTimer() {
  updateTimerDisplay();

  timerInterval = setInterval(() => {
    secondsLeft--;
    saveSeconds(studentId, secondsLeft);
    updateTimerDisplay();

    if (secondsLeft <= 0) {
      clearInterval(timerInterval);
      handleAutoSubmit();
    }
  }, 1000);
}

function updateTimerDisplay() {
  timerDisplay.textContent = formatTime(secondsLeft);

  // Visual warnings
  timerWrap.classList.remove("warning", "critical");
  if (secondsLeft <= 60)          timerWrap.classList.add("critical");
  else if (secondsLeft <= 5 * 60) timerWrap.classList.add("warning");
}

function handleAutoSubmit() {
  if (submitted) return;
  const code = codeEditor.value.trim();
  if (!code) {
    // Nothing to submit — just show submitted screen
    showSubmittedScreen({ verdict: "No Submission", passed: 0, total: 0 });
    return;
  }
  // Disable UI
  runBtn.disabled    = true;
  submitBtn.disabled = true;
  showScreen("examScreen"); // stay on exam screen while submitting
  performSubmit(true);
}

// ─── Auto-save Code on Edit ───────────────────────────────────
let saveDebounce = null;
codeEditor.addEventListener("input", () => {
  clearTimeout(saveDebounce);
  saveDebounce = setTimeout(() => {
    if (studentId) saveCode(studentId, codeEditor.value);
  }, 500); // save after 500ms of inactivity
});

// Handle Tab key in editor (insert 4 spaces instead of changing focus)
codeEditor.addEventListener("keydown", e => {
  if (e.key === "Tab") {
    e.preventDefault();
    const start = codeEditor.selectionStart;
    const end   = codeEditor.selectionEnd;
    codeEditor.value =
      codeEditor.value.substring(0, start) + "    " +
      codeEditor.value.substring(end);
    codeEditor.selectionStart = codeEditor.selectionEnd = start + 4;
  }
});

// ─── Language Switch ──────────────────────────────────────────
languageSelect.addEventListener("change", () => {
  const lang = languageSelect.value;
  saveLang(studentId, lang);

  // Offer to reset to starter code only if editor is unchanged/empty
  const current = codeEditor.value.trim();
  const isStarter = Object.values(STARTER_CODE).some(s => s.trim() === current);
  if (!current || isStarter) {
    codeEditor.value = STARTER_CODE[lang] || "";
    saveCode(studentId, codeEditor.value);
  }
});

// ─── Clear Output ─────────────────────────────────────────────
clearOutputBtn.addEventListener("click", () => {
  outputPanel.classList.add("hidden");
  runResult.classList.add("hidden");
  submitResult.classList.add("hidden");
  verdictBadge.classList.add("hidden");
  loadingIndicator.classList.add("hidden");
});

// ─── Run Code ─────────────────────────────────────────────────
runBtn.addEventListener("click", async () => {
  const code = codeEditor.value.trim();
  if (!code) {
    alert("Please write some code before running.");
    return;
  }

  setLoading("Running on sample input…");

  try {
    const res  = await fetch(`${API}/run`, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({
        studentId,
        code:     codeEditor.value,
        language: languageSelect.value
      })
    });
    const data = await res.json();

    if (!res.ok) {
      clearLoading();
      showRunError(data.error || "Server error");
      return;
    }

    clearLoading();
    renderRunResult(data);

  } catch (err) {
    clearLoading();
    showRunError("Network error — is the server running?");
  }
});

function renderRunResult(data) {
  // Show result block, hide submit result
  outputPanel.classList.remove("hidden");
  submitResult.classList.add("hidden");
  runResult.classList.remove("hidden");

  // stdout
  runStdout.textContent = data.stdout || "(no output)";

  // Verdict badge
  if (data.verdict === "Accepted") {
    showVerdict("✅ Accepted", "accepted");
    runExpectedWrap.classList.add("hidden");
  } else if (data.verdict === "Compilation Error" || data.verdict.startsWith("Runtime")) {
    showVerdict("⚠ " + data.verdict, "error");
    runExpectedWrap.classList.add("hidden");
  } else {
    showVerdict("✗ Wrong Answer", "wrong");
    // Show expected vs actual
    runExpected.textContent = data.expected || "";
    runExpectedWrap.classList.remove("hidden");
  }

  // Error output
  const errText = data.compileOutput || data.stderr || "";
  if (errText) {
    runError.textContent = errText;
    runErrorWrap.classList.remove("hidden");
  } else {
    runErrorWrap.classList.add("hidden");
  }
}

function showRunError(msg) {
  outputPanel.classList.remove("hidden");
  runResult.classList.remove("hidden");
  submitResult.classList.add("hidden");
  runStdout.textContent = msg;
  runExpectedWrap.classList.add("hidden");
  runErrorWrap.classList.add("hidden");
  showVerdict("⚠ Error", "error");
}

// ─── Submit Code ──────────────────────────────────────────────
submitBtn.addEventListener("click", () => {
  const code = codeEditor.value.trim();
  if (!code) {
    alert("Please write some code before submitting.");
    return;
  }
  if (!confirm("Are you sure you want to submit your solution? This will be your final submission.")) return;
  performSubmit(false);
});

async function performSubmit(isAuto) {
  if (submitted) return;
  submitted = true;

  clearInterval(timerInterval); // Stop timer on submit

  setLoading(isAuto ? "Time's up! Auto-submitting…" : "Evaluating against hidden test cases…");
  runBtn.disabled    = true;
  submitBtn.disabled = true;

  try {
    const res  = await fetch(`${API}/submit`, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({
        studentId,
        code:     codeEditor.value,
        language: languageSelect.value
      })
    });
    const data = await res.json();

    if (!res.ok) {
      clearLoading();
      showRunError(data.error || "Submission failed.");
      submitted = false; // Allow retry on error
      runBtn.disabled    = false;
      submitBtn.disabled = false;
      return;
    }

    clearLoading();

    // Show results inline briefly, then show submitted screen
    renderSubmitResult(data);

    // Transition to submitted screen after a short delay
    setTimeout(() => showSubmittedScreen(data), 1800);

  } catch (err) {
    clearLoading();
    showRunError("Network error during submission.");
    submitted = false;
    runBtn.disabled    = false;
    submitBtn.disabled = false;
  }
}

function renderSubmitResult(data) {
  outputPanel.classList.remove("hidden");
  runResult.classList.add("hidden");
  submitResult.classList.remove("hidden");

  // Summary score line
  const scoreColor = data.verdict === "Accepted" ? "var(--accent)"
                   : data.verdict.includes("Error") ? "var(--yellow)"
                   : "var(--red)";
  submitSummary.innerHTML = `
    <span class="summary-score" style="color:${scoreColor}">
      ${data.passed}/${data.total}
    </span>
    <span class="summary-label">test cases passed &nbsp;·&nbsp; ${data.verdict}</span>
  `;

  // Per-test-case chips
  testCaseList.innerHTML = "";
  (data.results || []).forEach(tc => {
    const chip = document.createElement("span");
    chip.className = `tc-chip ${chipClass(tc.verdict)}`;
    chip.textContent = `TC ${tc.testCase} ${chipIcon(tc.verdict)}`;
    chip.title = `Test case ${tc.testCase}: ${tc.verdict}`;

    // Click to expand details
    let expanded = false;
    chip.addEventListener("click", () => {
      expanded = !expanded;
      const detailId = `tc-detail-${tc.testCase}`;
      const existing = document.getElementById(detailId);
      if (existing) { existing.remove(); return; }

      const detail = document.createElement("pre");
      detail.className = "tc-detail";
      detail.id = detailId;
      detail.textContent = buildTcDetail(tc);

      // Insert after the chip list
      testCaseList.after(detail);
    });

    testCaseList.appendChild(chip);
  });

  // Verdict badge
  if (data.verdict === "Accepted") showVerdict("✅ All Passed", "accepted");
  else if (data.verdict.includes("Error")) showVerdict("⚠ " + data.verdict, "error");
  else showVerdict(`✗ ${data.passed}/${data.total} Passed`, "wrong");
}

function chipClass(verdict) {
  if (verdict === "Accepted")                  return "accepted";
  if (verdict.includes("Error"))               return "error";
  return "wrong";
}

function chipIcon(verdict) {
  if (verdict === "Accepted")    return "✓";
  if (verdict.includes("Error")) return "!";
  return "✗";
}

function buildTcDetail(tc) {
  const lines = [`Verdict: ${tc.verdict}`];
  if (tc.actual !== undefined) {
    lines.push(`\nActual output:\n${tc.actual || "(empty)"}`);
  }
  if (tc.verdict === "Wrong Answer" && tc.expected !== undefined) {
    lines.push(`\nExpected output:\n${tc.expected}`);
  }
  if (tc.stderr)        lines.push(`\nStderr:\n${tc.stderr}`);
  if (tc.compileOutput) lines.push(`\nCompile output:\n${tc.compileOutput}`);
  if (tc.error)         lines.push(`\nError:\n${tc.error}`);
  return lines.join("\n");
}

// ─── Submitted Screen ─────────────────────────────────────────
function showSubmittedScreen(data) {
  const submittedIcon  = document.getElementById("submittedIcon");
  const submittedTitle = document.getElementById("submittedTitle");
  const submittedDesc  = document.getElementById("submittedDesc");
  const submittedScore = document.getElementById("submittedScore");

  if (data.verdict === "Accepted" || data.passed === data.total) {
    submittedIcon.textContent  = "🎉";
    submittedTitle.textContent = "All Tests Passed!";
    submittedTitle.style.color = "var(--accent)";
    submittedDesc.textContent  = "Excellent work. Your solution is correct.";
  } else if (data.verdict === "Compilation Error") {
    submittedIcon.textContent  = "⚠️";
    submittedTitle.textContent = "Compilation Error";
    submittedTitle.style.color = "var(--yellow)";
    submittedDesc.textContent  = "Your code could not be compiled.";
  } else if (data.verdict === "Runtime Error") {
    submittedIcon.textContent  = "⚠️";
    submittedTitle.textContent = "Runtime Error";
    submittedTitle.style.color = "var(--yellow)";
    submittedDesc.textContent  = "Your code crashed during execution.";
  } else if (data.verdict === "No Submission") {
    submittedIcon.textContent  = "⏱";
    submittedTitle.textContent = "Time's Up";
    submittedTitle.style.color = "var(--text-muted)";
    submittedDesc.textContent  = "The exam ended with no submission recorded.";
  } else {
    submittedIcon.textContent  = "📋";
    submittedTitle.textContent = "Submission Recorded";
    submittedTitle.style.color = "var(--text)";
    submittedDesc.textContent  = `Result: ${data.verdict}`;
  }

  if (data.total > 0) {
    submittedScore.textContent = `Score: ${data.passed} / ${data.total} test cases passed`;
    submittedScore.style.color = data.passed === data.total ? "var(--accent)" : "var(--text)";
  } else {
    submittedScore.textContent = "";
  }

  showScreen("submittedScreen");
}

const goBackBtn = document.getElementById("goBackBtn");
if (goBackBtn) {
  goBackBtn.addEventListener("click", () => {
    showScreen("examScreen");
  });
}

