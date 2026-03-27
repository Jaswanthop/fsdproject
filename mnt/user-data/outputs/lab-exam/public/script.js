/**
 * script.js — Lab Exam System Frontend
 * ─────────────────────────────────────────────────────────────────────────────
 * Handles:
 *  - Login / exam start
 *  - Displaying question & code editor
 *  - Language boilerplate injection
 *  - Run / Submit via backend API
 *  - 30-minute countdown timer with auto-submit
 *  - localStorage auto-save
 *  - Output rendering (pass/fail/error)
 * ─────────────────────────────────────────────────────────────────────────────
 */

// ─── Constants ────────────────────────────────────────────────────────────────
const EXAM_DURATION_SECONDS = 30 * 60; // 30 minutes
const LS_PREFIX             = 'labexam_';

// ─── State ────────────────────────────────────────────────────────────────────
let state = {
  studentId:        null,
  question:         null,
  timerInterval:    null,
  secondsRemaining: EXAM_DURATION_SECONDS,
  submitted:        false
};

// ─── Boilerplate code per language ───────────────────────────────────────────
const BOILERPLATE = {
  c: `#include <stdio.h>\n\nint main() {\n    // Write your solution here\n    \n    return 0;\n}\n`,
  cpp: `#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    // Write your solution here\n    \n    return 0;\n}\n`,
  java: `import java.util.Scanner;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        // Write your solution here\n        \n    }\n}\n`,
  python: `# Write your solution here\n`
};

// ─── DOM helpers ──────────────────────────────────────────────────────────────
const $  = id => document.getElementById(id);
const el = id => $(id);

// Show a screen (hides all others first)
function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  el(`${name}Screen`).classList.add('active');
}

// ─── Entry Point ──────────────────────────────────────────────────────────────
// When the page loads, restore any saved session
window.addEventListener('DOMContentLoaded', () => {
  const savedId = localStorage.getItem(LS_PREFIX + 'studentId');
  if (savedId) {
    el('studentIdInput').value = savedId;
  }
  updateGutter(); // init line numbers
});

// ─── START EXAM ───────────────────────────────────────────────────────────────
async function startExam() {
  const input     = el('studentIdInput');
  const errorBox  = el('loginError');
  const startBtn  = el('startBtn');
  const studentId = input.value.trim().toUpperCase();

  // Validate ID
  if (!studentId) {
    showError(errorBox, 'Please enter your Student ID.');
    input.focus();
    return;
  }

  startBtn.disabled = true;
  startBtn.textContent = 'Starting...';
  hideEl(errorBox);

  try {
    const res  = await fetch('/api/start', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ studentId })
    });

    const data = await res.json();

    if (!res.ok) {
      showError(errorBox, data.error || 'Failed to start exam.');
      return;
    }

    // ─── Save to state & localStorage ──────────────────────────────────────
    state.studentId = studentId;
    state.question  = data.question;
    localStorage.setItem(LS_PREFIX + 'studentId', studentId);

    // ─── Restore timer if already assigned ─────────────────────────────────
    if (data.alreadyAssigned) {
      const savedTime = parseInt(localStorage.getItem(LS_PREFIX + 'timeRemaining'), 10);
      state.secondsRemaining = (!isNaN(savedTime) && savedTime > 0) ? savedTime : EXAM_DURATION_SECONDS;
    } else {
      state.secondsRemaining = EXAM_DURATION_SECONDS;
      localStorage.setItem(LS_PREFIX + 'timeRemaining', EXAM_DURATION_SECONDS);
    }

    // ─── Load saved code or set boilerplate ────────────────────────────────
    const lang    = el('langSelect').value;
    const savedCode = localStorage.getItem(LS_PREFIX + 'code_' + studentId);
    el('codeEditor').value = savedCode || BOILERPLATE[lang];

    setupExamUI();
    showScreen('exam');

  } catch (err) {
    showError(errorBox, 'Cannot reach server. Is it running?');
    console.error(err);
  } finally {
    startBtn.disabled = false;
    startBtn.textContent = 'Start Exam →';
  }
}

// Allow pressing Enter in the student ID field
el('studentIdInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') startExam();
});

// ─── SETUP EXAM UI ────────────────────────────────────────────────────────────
function setupExamUI() {
  const q = state.question;

  // Populate question panel
  el('questionId').textContent    = q.id;
  el('questionTitle').textContent = q.title;
  el('questionDesc').textContent  = q.description;
  el('sampleInput').textContent   = q.sampleInput;
  el('sampleOutput').textContent  = q.sampleOutput;

  // Header meta
  el('headerStudentId').textContent = `ID: ${state.studentId}`;
  el('headerMeta').style.display   = 'flex';

  updateGutter();
  startTimer();
}

// ─── LANGUAGE CHANGE ──────────────────────────────────────────────────────────
function onLangChange() {
  const lang      = el('langSelect').value;
  const editor    = el('codeEditor');
  const savedCode = localStorage.getItem(LS_PREFIX + 'code_' + state.studentId);

  // Only inject boilerplate if editor has the old boilerplate (no user code)
  const langs = Object.keys(BOILERPLATE);
  const isBoilerplate = langs.some(l => editor.value.trim() === BOILERPLATE[l].trim());

  if (!savedCode || isBoilerplate) {
    editor.value = BOILERPLATE[lang];
    if (state.studentId) {
      localStorage.setItem(LS_PREFIX + 'code_' + state.studentId, editor.value);
    }
  }

  updateGutter();
}

// ─── CODE CHANGE (auto-save) ──────────────────────────────────────────────────
function onCodeChange() {
  if (state.studentId) {
    localStorage.setItem(LS_PREFIX + 'code_' + state.studentId, el('codeEditor').value);
  }
  updateGutter();
}

// ─── CUSTOM INPUT TOGGLE ──────────────────────────────────────────────────────
function toggleCustomInput() {
  const show = el('customInputToggle').checked;
  el('customInputArea').style.display = show ? 'block' : 'none';
}

// ─── RUN CODE (sample or custom input) ───────────────────────────────────────
async function runCode() {
  const code     = el('codeEditor').value.trim();
  const language = el('langSelect').value;
  const useCustom = el('customInputToggle').checked;
  const input    = useCustom
    ? el('customInput').value
    : state.question?.sampleInput || '';

  if (!code) {
    showOutputPanel([{ type: 'warning', label: 'ERROR', text: 'Code editor is empty.' }]);
    return;
  }

  showLoading('Running code on ' + (useCustom ? 'custom' : 'sample') + ' input...');

  try {
    const res  = await fetch('/api/run', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ code, language, input })
    });

    const data = await res.json();
    hideLoading();

    if (!res.ok) {
      showOutputPanel([{ type: 'error', label: 'ERROR', text: data.error }]);
      return;
    }

    const blocks = [];

    if (data.status === 'Compilation Error') {
      blocks.push({ type: 'error',   label: '⚠ COMPILATION ERROR', text: data.stderr });
    } else if (data.status === 'Runtime Error') {
      blocks.push({ type: 'error',   label: '⚠ RUNTIME ERROR',     text: data.stderr || 'No stderr output' });
      if (data.stdout) blocks.push({ type: 'neutral', label: 'PARTIAL OUTPUT', text: data.stdout });
    } else {
      blocks.push({ type: 'neutral', label: 'YOUR OUTPUT', text: data.stdout || '(no output)' });

      // If using sample input, show expected vs actual
      if (!useCustom && state.question) {
        const expected = normalize(state.question.sampleOutput);
        const actual   = normalize(data.stdout);
        if (actual === expected) {
          blocks.push({ type: 'success', label: '✓ MATCHES EXPECTED OUTPUT', text: '' });
        } else {
          blocks.push({
            type:     'diff',
            expected: state.question.sampleOutput,
            actual:   data.stdout
          });
        }
      }
    }

    if (data.time) {
      blocks.push({ type: 'meta', label: 'Execution time: ' + data.time + 's', text: '' });
    }

    showOutputPanel(blocks);

  } catch (err) {
    hideLoading();
    showOutputPanel([{ type: 'error', label: 'NETWORK ERROR', text: 'Could not reach server.' }]);
  }
}

// ─── SUBMIT CODE (hidden test cases) ─────────────────────────────────────────
async function submitCode() {
  const code     = el('codeEditor').value.trim();
  const language = el('langSelect').value;

  if (!code) {
    showOutputPanel([{ type: 'warning', label: 'ERROR', text: 'Code editor is empty. Please write your solution.' }]);
    return;
  }

  if (!confirm('Are you sure you want to submit? This will be evaluated against hidden test cases.')) {
    return;
  }

  showLoading('Evaluating against hidden test cases...');
  el('submitBtn').disabled = true;
  el('runBtn').disabled    = true;

  try {
    const res  = await fetch('/api/submit', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ studentId: state.studentId, code, language })
    });

    const data = await res.json();
    hideLoading();

    if (!res.ok) {
      alert(data.error || 'Submission failed.');
      el('submitBtn').disabled = false;
      el('runBtn').disabled    = false;
      return;
    }

    state.submitted = true;
    stopTimer();
    addToSubmissionLog(data.verdict, data.score);
    showResultScreen(data);

  } catch (err) {
    hideLoading();
    alert('Network error. Please try again.');
    el('submitBtn').disabled = false;
    el('runBtn').disabled    = false;
  }
}

// ─── RESULT SCREEN ────────────────────────────────────────────────────────────
function showResultScreen(data) {
  const { verdict, passed, total, results } = data;

  // Icon and colour by verdict
  const verdictConfig = {
    'Accepted':            { icon: '✅', color: 'var(--accent)',  cls: 'pass' },
    'Wrong Answer':        { icon: '❌', color: 'var(--red)',     cls: 'fail' },
    'Compilation Error':   { icon: '⚠️',  color: 'var(--yellow)', cls: 'err'  },
    'Runtime Error':       { icon: '⚠️',  color: 'var(--yellow)', cls: 'err'  },
    'Time Limit Exceeded': { icon: '⏱',  color: 'var(--yellow)', cls: 'err'  }
  };

  const cfg = verdictConfig[verdict] || { icon: '❓', color: 'var(--text)', cls: 'fail' };

  el('resultIcon').textContent           = cfg.icon;
  el('resultVerdict').textContent        = verdict;
  el('resultVerdict').style.color        = cfg.color;
  el('resultScore').textContent          = `${passed} / ${total} test cases passed`;

  // Build test case breakdown
  const detailsEl = el('resultDetails');
  detailsEl.innerHTML = '';

  results.forEach(r => {
    const row = document.createElement('div');
    row.className = 'tc-row ' + (r.passed ? 'pass' : r.status.includes('Error') ? 'err' : 'fail');

    let compareText = '';
    if (!r.passed && r.status !== 'Compilation Error' && r.actual !== undefined) {
      compareText = `Expected: "${r.expected}"  ·  Got: "${r.actual || '(empty)'}"`;
    }
    if (r.stderr) compareText += (compareText ? '  ·  ' : '') + r.stderr.split('\n')[0];

    row.innerHTML = `
      <span class="tc-num">#${r.testCase}</span>
      <span class="tc-icon">${r.passed ? '✅' : r.status.includes('Error') ? '⚠️' : '❌'}</span>
      <div class="tc-info">
        <span class="tc-status">${r.status}</span>
        ${compareText ? `<span class="tc-compare">${escapeHtml(compareText)}</span>` : ''}
      </div>
      ${r.time ? `<span style="font-size:10px;color:var(--text-3)">${r.time}s</span>` : ''}
    `;
    detailsEl.appendChild(row);
  });

  showScreen('result');
}

function goBackToEditor() {
  showScreen('exam');
  if (!state.submitted) {
    el('submitBtn').disabled = false;
    el('runBtn').disabled    = false;
  }
}

// ─── OUTPUT PANEL ─────────────────────────────────────────────────────────────
function showOutputPanel(blocks) {
  const body = el('outputBody');
  body.innerHTML = '';

  blocks.forEach(b => {
    if (b.type === 'meta') {
      const p = document.createElement('p');
      p.style.cssText = 'font-family:var(--mono);font-size:10px;color:var(--text-3);';
      p.textContent = b.label;
      body.appendChild(p);
      return;
    }

    if (b.type === 'diff') {
      const grid = document.createElement('div');
      grid.className = 'diff-grid';
      grid.innerHTML = `
        <div class="out-block error">
          <span class="out-label">EXPECTED</span>${escapeHtml(b.expected || '(empty)')}
        </div>
        <div class="out-block warning">
          <span class="out-label">YOUR OUTPUT</span>${escapeHtml(b.actual || '(empty)')}
        </div>
      `;
      body.appendChild(grid);
      return;
    }

    if (!b.label && !b.text) return; // skip empty meta

    const block = document.createElement('div');
    block.className = `out-block ${b.type}`;
    block.innerHTML = `<span class="out-label">${b.label}</span>${escapeHtml(b.text)}`;
    body.appendChild(block);
  });

  el('outputPanel').style.display = 'flex';
}

function closeOutput() {
  el('outputPanel').style.display = 'none';
}

// ─── SUBMISSION LOG (left panel, within session) ──────────────────────────────
function addToSubmissionLog(verdict, score) {
  const log   = el('submissionLog');
  const items = el('submissionLogItems');
  log.style.display = 'flex';

  const cls = verdict === 'Accepted' ? 'accepted'
    : verdict.includes('Error')      ? 'error'
    : 'failed';

  const item = document.createElement('div');
  item.className = `log-item ${cls}`;
  item.innerHTML = `
    <span>${verdict}</span>
    <span style="color:var(--text-3)">${score}</span>
  `;
  items.prepend(item);
}

// ─── TIMER ────────────────────────────────────────────────────────────────────
function startTimer() {
  updateTimerDisplay();

  state.timerInterval = setInterval(() => {
    state.secondsRemaining--;
    localStorage.setItem(LS_PREFIX + 'timeRemaining', state.secondsRemaining);
    updateTimerDisplay();

    if (state.secondsRemaining <= 0) {
      stopTimer();
      autoSubmit();
    }
  }, 1000);
}

function stopTimer() {
  if (state.timerInterval) {
    clearInterval(state.timerInterval);
    state.timerInterval = null;
  }
}

function updateTimerDisplay() {
  const s     = Math.max(0, state.secondsRemaining);
  const mins  = String(Math.floor(s / 60)).padStart(2, '0');
  const secs  = String(s % 60).padStart(2, '0');
  const disp  = el('timerDisplay');
  disp.textContent = `${mins}:${secs}`;

  disp.classList.remove('warning', 'danger');
  if (s <= 60)       disp.classList.add('danger');
  else if (s <= 300) disp.classList.add('warning');
}

// Auto-submit when timer expires
async function autoSubmit() {
  if (state.submitted) return;

  alert('⏱ Time is up! Your code is being submitted automatically.');
  await submitCode();
}

// ─── EDITOR LINE NUMBERS ──────────────────────────────────────────────────────
function updateGutter() {
  const editor = el('codeEditor');
  const gutter = el('editorGutter');
  const lines  = editor.value.split('\n').length;
  let html = '';
  for (let i = 1; i <= lines; i++) {
    html += `<span class="gutter-line">${i}</span>`;
  }
  gutter.innerHTML = html;
}

function syncGutterScroll() {
  el('editorGutter').scrollTop = el('codeEditor').scrollTop;
}

// Handle Tab key in editor
function handleEditorKey(e) {
  if (e.key === 'Tab') {
    e.preventDefault();
    const ta    = el('codeEditor');
    const start = ta.selectionStart;
    const end   = ta.selectionEnd;
    ta.value    = ta.value.substring(0, start) + '    ' + ta.value.substring(end);
    ta.selectionStart = ta.selectionEnd = start + 4;
    onCodeChange();
  }
}

// ─── LOADING OVERLAY ──────────────────────────────────────────────────────────
function showLoading(msg) {
  el('loadingMsg').textContent = msg || 'Executing code...';
  el('loadingOverlay').style.display = 'flex';
}

function hideLoading() {
  el('loadingOverlay').style.display = 'none';
}

// ─── UTILITY ──────────────────────────────────────────────────────────────────
function normalize(str) {
  return (str || '').trim().replace(/\r\n/g, '\n');
}

function escapeHtml(str) {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showError(el, msg) {
  el.textContent   = msg;
  el.style.display = 'block';
}

function hideEl(el) {
  el.style.display = 'none';
}
