/**
 * questions.js — Dynamic Question Builder + reusable Question Bank.
 * Nothing here is hardcoded: categories, types and scale labels are all
 * editable from the UI and stored as data.
 */

const Questions = (() => {

  const CATEGORIES = ['Knowledge', 'Attitude', 'Perspective', 'Confidence', 'Teaching Practice', 'Custom'];
  const TYPES = [
    { id: 'mcq', label: 'Multiple Choice (multi-select)' },
    { id: 'single', label: 'Single Choice' },
    { id: 'likert', label: 'Likert Scale' },
    { id: 'rating', label: 'Rating (1–5)' },
    { id: 'truefalse', label: 'True / False' },
    { id: 'shorttext', label: 'Short Text' },
    { id: 'longtext', label: 'Long Text' },
    { id: 'yesno', label: 'Yes / No' }
  ];
  const DEFAULT_LIKERT = ['Strongly Disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly Agree'];

  function typeLabel(id) { return (TYPES.find(t => t.id === id) || {}).label || id; }
  function isChoiceType(type) { return ['mcq', 'single', 'likert', 'truefalse', 'yesno'].includes(type); }
  function isScorable(type) { return ['mcq', 'single', 'likert', 'rating', 'truefalse', 'yesno'].includes(type); }

  async function list(projectId) {
    const all = await DB.getAll('questions');
    return all.filter(q => q.projectId === projectId);
  }
  async function create(data) { return DB.insert('questions', data); }
  async function update(id, patch) { return DB.update('questions', id, patch); }
  async function remove(id) { return DB.remove('questions', id); }
  async function getById(id) { return DB.getById('questions', id); }
  async function duplicate(id) {
    const q = await getById(id);
    const copy = Object.assign({}, q);
    delete copy.id; delete copy.createdAt; delete copy.updatedAt;
    copy.text = q.text + ' (copy)';
    return create(copy);
  }

  // ---- Question builder modal --------------------------------------------
  function optionsEditorHtml(options, type) {
    const scoreCol = type === 'mcq' || type === 'single';
    return options.map((o, i) => `
      <div class="option-row" data-idx="${i}">
        <input type="text" class="opt-text" value="${UI.escapeHtml(o.text)}" placeholder="Option ${i + 1}">
        ${scoreCol ? `<label class="checkbox-row" style="font-size:11.5px;white-space:nowrap;"><input type="checkbox" class="opt-correct" ${o.correct ? 'checked' : ''}> Correct</label>` : ''}
        <button type="button" class="icon-btn btn-sm opt-remove" title="Remove">✕</button>
      </div>`).join('');
  }

  function buildModal(existing, projectId, onSaved) {
    const q = existing || { text: '', category: 'Knowledge', type: 'single', required: true, scoringEnabled: true, options: [{ text: '', correct: false }, { text: '', correct: false }], points: 1, difficulty: 'medium' };
    let currentType = q.type;
    let options = (q.options && q.options.length) ? JSON.parse(JSON.stringify(q.options)) : [{ text: '', correct: false }, { text: '', correct: false }];
    if (currentType === 'likert' && !existing) options = DEFAULT_LIKERT.map(t => ({ text: t, correct: false }));

    const overlay = UI.openModal(`
      <div class="modal-head"><h3>${existing ? 'Edit question' : 'Create question'}</h3><button class="icon-btn" data-act="close">✕</button></div>
      <div class="modal-body">
        <div class="field"><label>Question text</label><textarea id="qText" rows="2" placeholder="e.g. Digital tools improve student engagement.">${UI.escapeHtml(q.text)}</textarea></div>
        <div class="form-grid-2">
          <div class="field"><label>Category</label>
            <select id="qCategory">${CATEGORIES.map(c => `<option value="${c}" ${q.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
          </div>
          <div class="field"><label>Question type</label>
            <select id="qType">${TYPES.map(t => `<option value="${t.id}" ${q.type === t.id ? 'selected' : ''}>${t.label}</option>`).join('')}</select>
          </div>
        </div>
        <div class="form-grid-2">
          <div class="field"><label>Difficulty</label>
            <select id="qDifficulty">
              <option value="easy" ${q.difficulty === 'easy' ? 'selected' : ''}>Easy</option>
              <option value="medium" ${q.difficulty === 'medium' ? 'selected' : ''}>Medium</option>
              <option value="hard" ${q.difficulty === 'hard' ? 'selected' : ''}>Hard</option>
            </select>
          </div>
          <div class="field"><label>Points (if scored)</label><input type="number" id="qPoints" min="0" value="${q.points || 1}"></div>
        </div>

        <div class="toggle-row">
          <div><div class="tr-label">Required</div><div class="tr-sub">Teacher cannot skip this question</div></div>
          <label class="toggle"><input type="checkbox" id="qRequired" ${q.required !== false ? 'checked' : ''}><span class="slider"></span></label>
        </div>
        <div class="toggle-row">
          <div><div class="tr-label">Enable scoring</div><div class="tr-sub">Counts toward the category / overall score</div></div>
          <label class="toggle"><input type="checkbox" id="qScoring" ${q.scoringEnabled !== false ? 'checked' : ''}><span class="slider"></span></label>
        </div>

        <div id="optionsSection" style="margin-top:10px;"></div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" data-act="close">Cancel</button>
        <button class="btn btn-primary" data-act="save">${existing ? 'Save changes' : 'Add question'}</button>
      </div>
    `, { wide: true });

    function renderOptionsSection() {
      const wrap = overlay.querySelector('#optionsSection');
      if (!isChoiceType(currentType)) { wrap.innerHTML = ''; return; }
      if (currentType === 'truefalse') options = [{ text: 'True', correct: !!(options[0] && options[0].correct) }, { text: 'False', correct: !!(options[1] && options[1].correct) }];
      if (currentType === 'yesno') options = [{ text: 'Yes', correct: !!(options[0] && options[0].correct) }, { text: 'No', correct: !!(options[1] && options[1].correct) }];
      const locked = currentType === 'truefalse' || currentType === 'yesno';
      wrap.innerHTML = `
        <label>${currentType === 'likert' ? 'Scale options (customizable)' : 'Answer options'}</label>
        <div id="optList">${optionsEditorHtml(options, currentType)}</div>
        ${!locked ? '<button type="button" class="btn btn-outline btn-sm" id="btnAddOption" style="margin-top:6px;">+ Add option</button>' : '<p class="hint">Fixed for this question type.</p>'}
      `;
      if (locked) {
        wrap.querySelectorAll('.opt-text').forEach((inp, i) => inp.disabled = true);
      }
      bindOptionEvents();
    }

    function bindOptionEvents() {
      const wrap = overlay.querySelector('#optionsSection');
      const addBtn = wrap.querySelector('#btnAddOption');
      if (addBtn) addBtn.onclick = () => { options.push({ text: '', correct: false }); renderOptionsSection(); };
      wrap.querySelectorAll('.opt-remove').forEach(btn => btn.onclick = (e) => {
        const idx = +e.target.closest('.option-row').dataset.idx;
        options.splice(idx, 1);
        renderOptionsSection();
      });
    }

    renderOptionsSection();

    overlay.querySelector('#qType').onchange = (e) => {
      currentType = e.target.value;
      if (currentType === 'likert' && (!options.length || options.length < 3)) options = DEFAULT_LIKERT.map(t => ({ text: t, correct: false }));
      renderOptionsSection();
    };

    overlay.querySelectorAll('[data-act="close"]').forEach(b => b.onclick = () => UI.closeModal(overlay));
    overlay.querySelector('[data-act="save"]').onclick = async () => {
      const text = overlay.querySelector('#qText').value.trim();
      if (!text) { UI.toast('Question text is required', 'error'); return; }
      // sync options from DOM
      if (isChoiceType(currentType)) {
        const rows = overlay.querySelectorAll('#optList .option-row');
        options = Array.from(rows).map(row => ({
          text: row.querySelector('.opt-text').value.trim(),
          correct: row.querySelector('.opt-correct') ? row.querySelector('.opt-correct').checked : false
        })).filter(o => o.text);
        if (options.length < 2) { UI.toast('Add at least two options', 'error'); return; }
      }
      const payload = {
        text,
        category: overlay.querySelector('#qCategory').value,
        type: currentType,
        difficulty: overlay.querySelector('#qDifficulty').value,
        points: +overlay.querySelector('#qPoints').value || 1,
        required: overlay.querySelector('#qRequired').checked,
        scoringEnabled: overlay.querySelector('#qScoring').checked,
        options: isChoiceType(currentType) ? options : [],
        status: 'active',
        projectId
      };
      if (existing) await update(existing.id, payload);
      else await create(payload);
      UI.closeModal(overlay);
      UI.toast(existing ? 'Question updated' : 'Question added to bank', 'success');
      onSaved && onSaved();
    };
  }

  function previewModal(q) {
    const overlay = UI.openModal(`
      <div class="modal-head"><h3>Preview</h3><button class="icon-btn" data-act="close">✕</button></div>
      <div class="modal-body">
        <span class="badge badge-cat cc-${UI.catClass(q.category)}" style="display:inline-block;margin-bottom:10px;">${q.category}</span>
        <div class="q-text" style="font-size:15px;font-weight:600;margin-bottom:16px;">${UI.escapeHtml(q.text)}</div>
        ${Assessment.renderAnswerInputPreview(q)}
      </div>
      <div class="modal-foot"><button class="btn btn-outline" data-act="close">Close</button></div>
    `, { wide: true });
    overlay.querySelectorAll('[data-act="close"]').forEach(b => b.onclick = () => UI.closeModal(overlay));
  }

  async function renderView(container) {
    App.setViewHeader('Question Bank', 'Build and reuse questions across pre-tests and post-tests.',
      `<button class="btn btn-primary btn-sm" id="btnAddQuestion">+ Create question</button>`);

    const projectId = App.state.activeProjectId;
    const all = await list(projectId);
    const state = { category: '', type: '', search: '' };

    async function draw() {
      let rows = all.filter(q => {
        if (state.category && q.category !== state.category) return false;
        if (state.type && q.type !== state.type) return false;
        if (state.search && !q.text.toLowerCase().includes(state.search)) return false;
        return true;
      });

      container.innerHTML = `
        <div class="table-toolbar">
          <div class="table-filters">
            <div class="search-input">
              <svg viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2"/><path d="M21 21l-4.3-4.3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
              <input type="text" id="fSearch" placeholder="Search question text…">
            </div>
            <select id="fCategory"><option value="">All categories</option>${CATEGORIES.map(c => `<option value="${c}">${c}</option>`).join('')}</select>
            <select id="fType"><option value="">All types</option>${TYPES.map(t => `<option value="${t.id}">${t.label}</option>`).join('')}</select>
          </div>
          <div style="font-size:12px;color:var(--text-500);">${rows.length} of ${all.length} questions</div>
        </div>
        ${rows.length ? `<div class="data-table-wrap"><table class="data-table">
          <thead><tr><th>Question</th><th>Category</th><th>Type</th><th>Scoring</th><th>Required</th><th></th></tr></thead>
          <tbody>${rows.map(q => `
            <tr data-id="${q.id}">
              <td data-label="Question" style="max-width:340px;">${UI.escapeHtml(q.text)}</td>
              <td data-label="Category"><span class="badge badge-cat cc-${UI.catClass(q.category)}">${q.category}</span></td>
              <td data-label="Type">${typeLabel(q.type)}</td>
              <td data-label="Scoring">${q.scoringEnabled ? UI.badge('Scored', 'signal') : UI.badge('Unscored', 'neutral')}</td>
              <td data-label="Required">${q.required ? 'Yes' : 'No'}</td>
              <td data-label="Actions"><div class="row-actions">
                <button class="icon-btn" data-act="preview" title="Preview">👁</button>
                <button class="icon-btn" data-act="edit" title="Edit">✎</button>
                <button class="icon-btn" data-act="dup" title="Duplicate">⧉</button>
                <button class="icon-btn" data-act="delete" title="Delete">🗑</button>
              </div></td>
            </tr>`).join('')}
          </tbody></table></div>` : UI.emptyState(UI.ICONS.inbox, 'No questions match', 'Create a question or adjust your filters.')}
      `;

      document.getElementById('fSearch').oninput = UI.debounce(e => { state.search = e.target.value.toLowerCase(); draw(); });
      document.getElementById('fCategory').onchange = e => { state.category = e.target.value; draw(); };
      document.getElementById('fType').onchange = e => { state.type = e.target.value; draw(); };

      container.querySelectorAll('tr[data-id]').forEach(tr => {
        const id = tr.dataset.id;
        const q = rows.find(x => x.id === id);
        tr.querySelector('[data-act="preview"]').onclick = () => previewModal(q);
        tr.querySelector('[data-act="edit"]').onclick = () => buildModal(q, projectId, () => renderView(container));
        tr.querySelector('[data-act="dup"]').onclick = async () => { await duplicate(id); UI.toast('Question duplicated', 'success'); renderView(container); };
        tr.querySelector('[data-act="delete"]').onclick = () => UI.confirmDialog({
          title: 'Delete question?',
          message: 'This removes it from the bank. Tests that already reference it keep a static copy of responses already submitted.',
          confirmText: 'Delete',
          onConfirm: async () => { await remove(id); UI.toast('Question deleted', 'success'); renderView(container); }
        });
      });
    }
    await draw();
    document.getElementById('btnAddQuestion').onclick = () => buildModal(null, projectId, () => renderView(container));
  }

  return { CATEGORIES, TYPES, typeLabel, isChoiceType, isScorable, DEFAULT_LIKERT, list, create, update, remove, getById, duplicate, buildModal, renderView };
})();
