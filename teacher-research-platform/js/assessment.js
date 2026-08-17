/**
 * assessment.js — The entire teacher-facing experience:
 * Welcome → Consent → Demographics → Pre-Test → Result → Learning →
 * (optional) Post-Test → Post-Result → Completion.
 *
 * Also owns: generic test-runner (shared by pre/post), autosave,
 * scoring/category calculation, and integrity-event capture.
 */

const Assessment = (() => {

  const state = {
    teacher: null,
    project: null,
    stage: null,       // 'pre' | 'post' — which test is currently running
    test: null,
    response: null,    // in-progress response record
    order: [],          // question ids in display order for this attempt
    currentIndex: 0,
    timerHandle: null,
    timeRemainingSec: 0,
    tabHiddenCount: 0
  };

  function content() { return document.getElementById('teacherContent'); }

  function setRidChip() {
    const chip = document.getElementById('teacherRidChip');
    if (state.teacher) { chip.textContent = state.teacher.researchId; chip.classList.remove('hidden'); }
    else chip.classList.add('hidden');
  }

  // ---- Entry point --------------------------------------------------------
  async function enter(teacher) {
    state.teacher = teacher;
    state.project = await DB.getById('projects', teacher.projectId);
    setRidChip();
    route();
  }

  async function route() {
    const t = state.teacher;
    if (!t.consentGiven) return renderConsentIntro();
    if (!demographicsComplete(t)) return renderDemographics();
    if (t.preStatus !== 'completed') return startTest('pre');
    if (t.learningStatus !== 'completed') return renderLearning();
    if (state.project.postTestEnabled && t.postStatus !== 'completed') {
      const published = await Tests.getPublished(state.project.id, 'post');
      if (published) return startTest('post');
    }
    return renderCompletion();
  }

  function demographicsComplete(t) {
    return t.demographicsCompleted === true;
  }

  // ---- Step: Welcome / Consent --------------------------------------------
  function renderConsentIntro() {
    content().innerHTML = `
      <div class="teacher-card">
        <h2>Welcome, and thank you for participating.</h2>
        <p class="lead">You've been invited to take part in a teacher assessment &amp; learning research study. Before we begin, please review how your information will be used.</p>
        <div class="consent-box">
          <h4>What we collect</h4>
          We collect some demographic information (e.g. teaching experience, subject, school) and your responses to a short assessment. This is used only for aggregate research analysis.
          <h4>Your identity stays confidential</h4>
          Your responses are linked to a Research ID (e.g. <span class="mono">TCH-014</span>), not your name. Your name and school are stored separately from your research data and are not shown on any public or aggregate dashboard.
          <h4>Your participation</h4>
          Completing the Pre-Test is required to see personalized learning material. A Post-Test may follow later and is used to measure improvement — you'll be told if one is enabled for this study.
          <h4>Integrity monitoring</h4>
          If enabled for a test, the system may record technical signals like switching tabs or leaving the page. This exists to support research data quality — flagged activity is reviewed manually and is never used to automatically accuse anyone.
          <h4>Note</h4>
          This is a research prototype. Please treat the information above as this study's own privacy commitments, not a claim of legal compliance with any specific privacy regulation.
        </div>
        <label class="checkbox-row" style="margin-bottom:18px;">
          <input type="checkbox" id="consentCheck">
          <span style="font-size:13px;">I have read the above and consent to participate in this research study.</span>
        </label>
        <button class="btn btn-primary btn-block" id="btnConsentContinue" disabled>Continue</button>
      </div>`;
    document.getElementById('consentCheck').onchange = (e) => {
      document.getElementById('btnConsentContinue').disabled = !e.target.checked;
    };
    document.getElementById('btnConsentContinue').onclick = async () => {
      state.teacher = await Teachers.update(state.teacher.id, { consentGiven: true, consentAt: DB.nowISO() });
      route();
    };
  }

  // ---- Step: Demographics --------------------------------------------------
  async function renderDemographics() {
    const fields = await Teachers.demoFields(state.project.id);
    const existing = state.teacher.demographics || {};
    content().innerHTML = `
      <div class="teacher-card">
        <h2>A little about you</h2>
        <p class="lead">This helps our research team understand patterns across different groups. Your name is never linked to these answers in any report.</p>
        <form id="demoForm">
          ${fields.length ? fields.map(f => `
            <div class="field">
              <label>${UI.escapeHtml(f.label)}${f.required ? '' : ' (optional)'}</label>
              ${f.type === 'select'
                ? `<select data-field="${f.id}" ${f.required ? 'required' : ''}><option value="">Select…</option>${(f.options || []).map(o => `<option value="${UI.escapeHtml(o)}" ${existing[f.id] === o ? 'selected' : ''}>${UI.escapeHtml(o)}</option>`).join('')}</select>`
                : `<input type="${f.type === 'number' ? 'number' : 'text'}" data-field="${f.id}" value="${UI.escapeHtml(existing[f.id] || '')}" ${f.required ? 'required' : ''}>`
              }
            </div>`).join('') : '<p style="color:var(--text-500);font-size:13px;">No demographic fields have been configured for this study.</p>'}
          <button type="submit" class="btn btn-primary btn-block" style="margin-top:6px;">Continue to Pre-Test</button>
        </form>
      </div>`;
    document.getElementById('demoForm').onsubmit = async (e) => {
      e.preventDefault();
      const values = {};
      let missing = false;
      document.querySelectorAll('[data-field]').forEach(el => {
        values[el.dataset.field] = el.value;
        if (el.required && !el.value) missing = true;
      });
      if (missing) { UI.toast('Please complete all required fields', 'error'); return; }
      state.teacher = await Teachers.update(state.teacher.id, { demographics: values, demographicsCompleted: true });
      route();
    };
  }

  // ---- Test runner (shared by pre/post) ------------------------------------
  async function startTest(stage) {
    const test = await Tests.getPublished(state.project.id, stage);
    if (!test) {
      // No test configured — skip forward gracefully.
      if (stage === 'pre') { UI.toast('No Pre-Test has been published yet.', 'warn'); return renderWaiting(); }
      return route();
    }
    state.stage = stage;
    state.test = test;

    // Resume an in-progress response, or start a new one.
    const allResponses = await DB.getAll('responses');
    let resp = allResponses.find(r => r.teacherId === state.teacher.id && r.testId === test.id && r.status === 'in_progress');
    if (!resp) {
      let order = test.questionIds.slice();
      if (test.randomizeQuestions) order = shuffle(order);
      resp = await DB.insert('responses', {
        teacherId: state.teacher.id, testId: test.id, testStage: stage, projectId: state.project.id,
        answers: {}, order, status: 'in_progress', startedAt: DB.nowISO()
      });
    }
    state.response = resp;
    state.order = resp.order && resp.order.length ? resp.order : test.questionIds.slice();
    state.currentIndex = 0;
    state.tabHiddenCount = 0;

    await Teachers.update(state.teacher.id, { [stage === 'pre' ? 'preStatus' : 'postStatus']: 'in_progress' });

    if (test.integrityMonitoring) attachIntegrityListeners();
    if (test.duration > 0) startTimer(test.duration * 60);

    renderTestQuestion();
  }

  function renderWaiting() {
    content().innerHTML = `<div class="teacher-card">
      <h2>Almost ready</h2>
      <p class="lead">Your research team hasn't published a Pre-Test yet. Please check back soon.</p>
    </div>`;
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  function attachIntegrityListeners() {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    content().oncopy = () => logIntegrityEvent('Copy attempt', 'LOW');
    content().onpaste = () => logIntegrityEvent('Paste attempt', 'LOW');
  }
  function detachIntegrityListeners() {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    if (content()) { content().oncopy = null; content().onpaste = null; }
  }
  function onVisibilityChange() {
    if (!state.test || !state.test.integrityMonitoring) return;
    if (document.hidden) {
      state.tabHiddenCount++;
      const severity = state.tabHiddenCount >= 4 ? 'HIGH' : state.tabHiddenCount >= 2 ? 'MEDIUM' : 'LOW';
      logIntegrityEvent(`Tab switched (${state.tabHiddenCount}x)`, severity);
    }
  }
  async function logIntegrityEvent(eventType, severity) {
    if (!state.teacher || !state.test) return;
    await DB.insert('integrityEvents', {
      teacherId: state.teacher.id, testId: state.test.id, testStage: state.stage,
      eventType, severity, projectId: state.project.id, timestamp: DB.nowISO()
    });
  }

  function startTimer(seconds) {
    stopTimer();
    state.timeRemainingSec = seconds;
    state.timerHandle = setInterval(() => {
      state.timeRemainingSec--;
      const chip = document.getElementById('timerChip');
      if (chip) chip.textContent = fmtTime(state.timeRemainingSec);
      if (state.timeRemainingSec <= 0) { stopTimer(); submitTest(true); }
    }, 1000);
  }
  function stopTimer() { if (state.timerHandle) clearInterval(state.timerHandle); state.timerHandle = null; }
  function fmtTime(s) { const m = Math.floor(s / 60), sec = s % 60; return `${m}:${String(sec).padStart(2, '0')}`; }

  // Renders the answer input for a question. `interactive` controls whether it's live (test-taking) or static (admin preview).
  function renderAnswerInputPreview(q) { return renderAnswerInput(q, null, false); }

  function renderAnswerInput(q, savedAnswer, interactive = true) {
    const dis = interactive ? '' : 'disabled';
    if (q.type === 'single' || q.type === 'truefalse' || q.type === 'yesno') {
      return `<div class="q-options">${q.options.map((o, i) => `
        <label class="q-option ${savedAnswer === o.text ? 'selected' : ''}" data-opt="${UI.escapeHtml(o.text)}">
          <input type="radio" name="ans" value="${UI.escapeHtml(o.text)}" ${savedAnswer === o.text ? 'checked' : ''} ${dis}> ${UI.escapeHtml(o.text)}
        </label>`).join('')}</div>`;
    }
    if (q.type === 'mcq') {
      const sel = Array.isArray(savedAnswer) ? savedAnswer : [];
      return `<div class="q-options">${q.options.map((o) => `
        <label class="q-option ${sel.includes(o.text) ? 'selected' : ''}" data-opt="${UI.escapeHtml(o.text)}">
          <input type="checkbox" value="${UI.escapeHtml(o.text)}" ${sel.includes(o.text) ? 'checked' : ''} ${dis}> ${UI.escapeHtml(o.text)}
        </label>`).join('')}</div>`;
    }
    if (q.type === 'likert') {
      return `<div class="q-likert-row">${q.options.map((o, i) => `
        <label class="q-option ${savedAnswer === o.text ? 'selected' : ''}" data-opt="${UI.escapeHtml(o.text)}">
          <input type="radio" name="ans" value="${UI.escapeHtml(o.text)}" ${savedAnswer === o.text ? 'checked' : ''} ${dis}><span>${UI.escapeHtml(o.text)}</span>
        </label>`).join('')}</div>`;
    }
    if (q.type === 'rating') {
      const val = savedAnswer || null;
      return `<div class="q-rating">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="rate-btn ${val == n ? 'selected' : ''}" data-rate="${n}" ${dis}>${n}</button>`).join('')}</div>`;
    }
    if (q.type === 'shorttext') {
      return `<input type="text" class="q-textarea" data-shorttext value="${UI.escapeHtml(savedAnswer || '')}" ${dis} style="min-height:auto;">`;
    }
    if (q.type === 'longtext') {
      return `<textarea class="q-textarea" data-longtext ${dis}>${UI.escapeHtml(savedAnswer || '')}</textarea>`;
    }
    return '';
  }

  function bindAnswerInput(q, container, onChange) {
    // Note: .q-option is a <label> wrapping its <input>. Clicking anywhere in a
    // label natively toggles/selects its control before this handler runs (the
    // click bubbles from the input to the label), so we only ever READ the
    // resulting checked state here — never flip it ourselves, or clicks would
    // cancel themselves out.
    if (['single', 'truefalse', 'yesno', 'likert'].includes(q.type)) {
      container.querySelectorAll('.q-option').forEach(opt => {
        opt.onclick = () => {
          container.querySelectorAll('.q-option').forEach(o => o.classList.remove('selected'));
          opt.classList.add('selected');
          onChange(opt.dataset.opt);
        };
      });
    } else if (q.type === 'mcq') {
      container.querySelectorAll('.q-option').forEach(opt => {
        opt.onclick = () => {
          opt.classList.toggle('selected', opt.querySelector('input').checked);
          const selected = Array.from(container.querySelectorAll('.q-option input:checked')).map(i => i.value);
          onChange(selected);
        };
      });
    } else if (q.type === 'rating') {
      container.querySelectorAll('.rate-btn').forEach(btn => {
        btn.onclick = () => {
          container.querySelectorAll('.rate-btn').forEach(b => b.classList.remove('selected'));
          btn.classList.add('selected');
          onChange(+btn.dataset.rate);
        };
      });
    } else if (q.type === 'shorttext') {
      container.querySelector('[data-shorttext]').oninput = UI.debounce(e => onChange(e.target.value), 300);
    } else if (q.type === 'longtext') {
      container.querySelector('[data-longtext]').oninput = UI.debounce(e => onChange(e.target.value), 300);
    }
  }

  async function saveAnswer(qid, value) {
    state.response.answers[qid] = value;
    await DB.update('responses', state.response.id, { answers: state.response.answers });
  }

  function renderTestQuestion() {
    const qid = state.order[state.currentIndex];
    Questions.getById(qid).then(q => {
      if (!q) { state.currentIndex++; return renderTestQuestion(); }
      const answered = Object.keys(state.response.answers).filter(k => state.order.includes(k)).length;
      const pct = Math.round(((state.currentIndex) / state.order.length) * 100);

      content().innerHTML = `
        <div class="test-header">
          <div class="test-header-inner">
            <span class="t-name">${UI.escapeHtml(state.test.name)}</span>
            <div style="display:flex;gap:10px;align-items:center;">
              ${state.test.duration > 0 ? `<span class="timer-chip" id="timerChip">${fmtTime(state.timeRemainingSec)}</span>` : ''}
              <span class="q-counter">Question ${state.currentIndex + 1} of ${state.order.length}</span>
            </div>
          </div>
          <div class="progress-track"><div class="fill" style="width:${pct}%"></div></div>
        </div>
        <div class="question-card">
          <span class="badge badge-cat cc-${UI.catClass(q.category)} q-cat">${q.category}</span>
          <div class="q-text">${UI.escapeHtml(q.text)}${q.required ? ' <span style="color:var(--danger);">*</span>' : ''}</div>
          <div id="answerArea">${renderAnswerInput(q, state.response.answers[qid])}</div>
        </div>
        <div class="test-nav-bar">
          <button class="btn btn-outline" id="btnPrev" ${state.currentIndex === 0 ? 'disabled' : ''}>← Previous</button>
          <div style="display:flex;gap:10px;">
            <button class="btn btn-ghost btn-sm" id="btnSaveExit">Save &amp; exit</button>
            ${state.currentIndex < state.order.length - 1
              ? `<button class="btn btn-primary" id="btnNext">Save &amp; Continue →</button>`
              : `<button class="btn btn-signal" id="btnFinish">Review &amp; Submit</button>`}
          </div>
        </div>
      `;

      bindAnswerInput(q, document.getElementById('answerArea'), (val) => saveAnswer(qid, val));

      // Reads the live DOM value directly (bypassing the input debounce) so
      // Next/Finish validation never lags behind what the user just typed.
      function flushAndGetAnswer() {
        const shortEl = document.querySelector('[data-shorttext]');
        const longEl = document.querySelector('[data-longtext]');
        if (shortEl) { state.response.answers[qid] = shortEl.value; }
        else if (longEl) { state.response.answers[qid] = longEl.value; }
        DB.update('responses', state.response.id, { answers: state.response.answers });
        return state.response.answers[qid];
      }

      document.getElementById('btnPrev').onclick = () => { flushAndGetAnswer(); state.currentIndex--; renderTestQuestion(); };
      const nextBtn = document.getElementById('btnNext');
      if (nextBtn) nextBtn.onclick = () => {
        const val = flushAndGetAnswer();
        if (q.required && !hasAnswer(val)) { UI.toast('This question is required', 'error'); return; }
        state.currentIndex++; renderTestQuestion();
      };
      const finishBtn = document.getElementById('btnFinish');
      if (finishBtn) finishBtn.onclick = () => { flushAndGetAnswer(); confirmSubmit(); };
      document.getElementById('btnSaveExit').onclick = () => {
        flushAndGetAnswer();
        UI.toast('Progress saved. You can resume anytime with your Research ID.', 'success');
        detachIntegrityListeners(); stopTimer();
        AUTH.logout();
        App.showAuthScreen();
      };
    });
  }

  function hasAnswer(v) {
    if (v === undefined || v === null) return false;
    if (Array.isArray(v)) return v.length > 0;
    return String(v).trim().length > 0;
  }

  function confirmSubmit() {
    const answeredCount = state.order.filter(qid => hasAnswer(state.response.answers[qid])).length;
    UI.confirmDialog({
      title: 'Submit your test?',
      message: `You have answered ${answeredCount} of ${state.order.length} questions. Once submitted, you cannot change your answers.`,
      confirmText: 'Submit test',
      danger: false,
      onConfirm: () => submitTest(false)
    });
  }

  function normalizedScore(q, answer) {
    if (!q.scoringEnabled || !hasAnswer(answer)) return null;
    if (q.type === 'single' || q.type === 'truefalse' || q.type === 'yesno') {
      const opt = q.options.find(o => o.text === answer);
      return opt && opt.correct ? 100 : 0;
    }
    if (q.type === 'mcq') {
      const correctSet = q.options.filter(o => o.correct).map(o => o.text).sort();
      const ansSet = (Array.isArray(answer) ? answer : []).slice().sort();
      return JSON.stringify(correctSet) === JSON.stringify(ansSet) ? 100 : 0;
    }
    if (q.type === 'likert') {
      const idx = q.options.findIndex(o => o.text === answer);
      if (idx === -1) return null;
      return (idx / Math.max(1, q.options.length - 1)) * 100;
    }
    if (q.type === 'rating') {
      return ((answer - 1) / 4) * 100;
    }
    return null; // text types unscored
  }

  async function submitTest(autoSubmitted) {
    stopTimer(); detachIntegrityListeners();
    const questions = await Promise.all(state.order.map(qid => Questions.getById(qid)));
    const catTotals = {}; // category -> {weighted, weight}
    let overallWeighted = 0, overallWeight = 0;

    questions.forEach(q => {
      if (!q) return;
      const ans = state.response.answers[q.id];
      const score = normalizedScore(q, ans);
      if (score === null) return;
      const weight = q.points || 1;
      overallWeighted += score * weight; overallWeight += weight;
      if (!catTotals[q.category]) catTotals[q.category] = { weighted: 0, weight: 0 };
      catTotals[q.category].weighted += score * weight;
      catTotals[q.category].weight += weight;
    });

    const categoryScores = {};
    Object.entries(catTotals).forEach(([cat, v]) => { categoryScores[cat] = v.weight ? v.weighted / v.weight : null; });
    const overallScore = overallWeight ? overallWeighted / overallWeight : 0;

    const updated = await DB.update('responses', state.response.id, {
      status: 'submitted', submittedAt: DB.nowISO(), overallScore, categoryScores, autoSubmitted: !!autoSubmitted
    });
    state.response = updated;

    await Teachers.update(state.teacher.id, { [state.stage === 'pre' ? 'preStatus' : 'postStatus']: 'completed' });
    state.teacher = await Teachers.getById(state.teacher.id);

    if (autoSubmitted) UI.toast('Time is up — your test was submitted automatically.', 'warn');
    renderResult();
  }

  function catColorClass(cat) { return UI.catClass(cat); }

  function renderResult() {
    const r = state.response;
    const cats = Object.entries(r.categoryScores || {});
    content().innerHTML = `
      <div class="teacher-card">
        <div class="result-hero">
          <div class="big-score">${Math.round(r.overallScore)}<span>%</span></div>
          <div class="score-label">${state.stage === 'pre' ? 'Pre-Test' : 'Post-Test'} score</div>
        </div>
        ${cats.length ? `<div class="category-bars">${cats.map(([cat, score]) => `
          <div class="cat-bar-row">
            <div class="cat-bar-head"><span>${cat}</span><span class="mono">${Math.round(score)}%</span></div>
            <div class="cat-bar-track"><div class="fill cc-${catColorClass(cat)}" style="width:${Math.round(score)}%"></div></div>
          </div>`).join('')}</div>` : ''}
        <button class="btn btn-primary btn-block" id="btnResultContinue">Continue</button>
      </div>`;
    document.getElementById('btnResultContinue').onclick = () => route();
  }

  // ---- Step: Learning --------------------------------------------------------
  async function renderLearning() {
    const preResponses = await DB.getAll('responses');
    const preResp = preResponses.find(r => r.teacherId === state.teacher.id && r.testStage === 'pre' && r.status === 'submitted');
    const catScores = preResp ? preResp.categoryScores : {};
    const { modules, reasons } = await Learning.recommend(state.project.id, catScores || {});
    const progress = await Learning.progressFor(state.teacher.id);
    const progressMap = Object.fromEntries(progress.map(p => [p.moduleId, p]));

    content().innerHTML = `
      <div class="teacher-card">
        <h2>Your learning recommendations</h2>
        <p class="lead">${reasons.length ? 'Based on your Pre-Test: ' + UI.escapeHtml(reasons.join('; ')) + '.' : 'Here are some resources selected for you.'}</p>
        ${modules.length ? `<div class="module-list">${modules.map(m => {
          const p = progressMap[m.id];
          return `<div class="module-item" data-id="${m.id}">
            <div class="module-icon">${m.resourceType === 'video' || m.resourceType === 'youtube' ? '▶' : m.resourceType === 'pdf' ? '📄' : '📘'}</div>
            <div style="flex:1;">
              <div class="m-title">${UI.escapeHtml(m.title)}</div>
              <div class="m-meta"><span class="badge badge-cat cc-${catColorClass(m.category)}">${m.category}</span> · ${m.duration} min</div>
              <div class="m-desc">${UI.escapeHtml(m.description || '')}</div>
              <div style="margin-top:8px;display:flex;gap:8px;align-items:center;">
                ${m.url ? `<a href="${UI.escapeHtml(m.url)}" target="_blank" rel="noopener" class="btn btn-outline btn-sm" data-open="${m.id}">Open resource</a>` : ''}
                ${p && p.completed ? UI.badge('Completed', 'success') : `<button class="btn btn-signal btn-sm" data-complete="${m.id}">Mark as completed</button>`}
              </div>
            </div>
          </div>`;
        }).join('')}</div>` : `<p style="color:var(--text-500);font-size:13px;">No specific modules matched — you're all set to continue.</p>`}
        <button class="btn btn-primary btn-block" id="btnLearningDone" style="margin-top:20px;">${modules.length ? 'Continue' : 'Continue'}</button>
      </div>`;

    content().querySelectorAll('[data-open]').forEach(a => a.onclick = () => Learning.markStarted(state.teacher.id, a.dataset.open));
    content().querySelectorAll('[data-complete]').forEach(btn => btn.onclick = async () => {
      await Learning.markCompleted(state.teacher.id, btn.dataset.complete);
      UI.toast('Marked as completed', 'success');
      renderLearning();
    });
    document.getElementById('btnLearningDone').onclick = async () => {
      state.teacher = await Teachers.update(state.teacher.id, { learningStatus: 'completed' });
      route();
    };
  }

  // ---- Step: Completion --------------------------------------------------------
  function renderCompletion() {
    content().innerHTML = `
      <div class="teacher-card" style="text-align:center;">
        <h2>You're all done — thank you!</h2>
        <p class="lead">Your responses have been recorded under Research ID <span class="rid">${UI.escapeHtml(state.teacher.researchId)}</span>. You may now close this window.</p>
        <button class="btn btn-outline btn-block" id="btnExitFinal">Sign out</button>
      </div>`;
    document.getElementById('btnExitFinal').onclick = () => { AUTH.logout(); App.showAuthScreen(); };
  }

  return { enter, route, renderAnswerInputPreview };
})();
