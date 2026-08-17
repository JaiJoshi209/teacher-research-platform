/**
 * tests.js — Test Builder. The same structure powers both Pre-Tests and
 * Post-Tests. A project can have at most one PUBLISHED pre-test and one
 * PUBLISHED post-test at a time — that published test is what teachers see.
 * Post-Test only appears in the teacher flow if the project setting
 * `postTestEnabled` is ON (see Settings view / App.state.activeProject).
 */

const Tests = (() => {

  async function list(projectId) {
    const all = await DB.getAll('tests');
    return all.filter(t => t.projectId === projectId);
  }
  async function getById(id) { return DB.getById('tests', id); }
  async function create(data) { return DB.insert('tests', data); }
  async function update(id, patch) { return DB.update('tests', id, patch); }
  async function remove(id) { return DB.remove('tests', id); }

  async function getPublished(projectId, stage) {
    const all = await list(projectId);
    return all.find(t => t.stage === stage && t.status === 'published') || null;
  }

  async function publish(id, projectId, stage) {
    // unpublish any other test of the same stage first (single active test per stage)
    const all = await list(projectId);
    for (const t of all) {
      if (t.stage === stage && t.id !== id && t.status === 'published') await update(t.id, { status: 'draft' });
    }
    return update(id, { status: 'published' });
  }

  function defaultTest(stage, projectId) {
    return {
      name: stage === 'pre' ? 'Pre-Test' : 'Post-Test',
      description: '',
      stage,
      questionIds: [],
      duration: 0,
      passingScore: null,
      randomizeQuestions: false,
      randomizeOptions: false,
      allowReview: true,
      attemptMode: 'one',
      showResultImmediately: true,
      integrityMonitoring: true,
      status: 'draft',
      projectId
    };
  }

  function builderModal(existing, projectId, stage, onSaved) {
    const t = existing || defaultTest(stage, projectId);
    let selectedIds = new Set(t.questionIds || []);

    Questions.list(projectId).then(bank => {
      const overlay = UI.openModal(`
        <div class="modal-head"><h3>${existing ? 'Edit' : 'Create'} ${stage === 'pre' ? 'Pre-Test' : 'Post-Test'}</h3><button class="icon-btn" data-act="close">✕</button></div>
        <div class="modal-body">
          <div class="tab-strip">
            <button type="button" class="active" data-tab="details">Details</button>
            <button type="button" data-tab="questions">Questions (<span id="selCount">${selectedIds.size}</span>)</button>
            <button type="button" data-tab="rules">Rules</button>
          </div>

          <div data-pane="details">
            <div class="field"><label>Test name</label><input id="testName" value="${UI.escapeHtml(t.name)}"></div>
            <div class="field"><label>Description</label><textarea id="testDesc" rows="2">${UI.escapeHtml(t.description || '')}</textarea></div>
            <div class="form-grid-2">
              <div class="field"><label>Duration (minutes, 0 = untimed)</label><input type="number" id="testDuration" min="0" value="${t.duration || 0}"></div>
              <div class="field"><label>Passing score % (optional)</label><input type="number" id="testPassing" min="0" max="100" value="${t.passingScore ?? ''}"></div>
            </div>
          </div>

          <div data-pane="questions" class="hidden">
            <p style="font-size:12.5px;color:var(--text-500);margin-bottom:10px;">Select questions from the bank. ${bank.length === 0 ? 'No questions yet — create some in the Question Bank first.' : ''}</p>
            <div style="max-height:320px;overflow-y:auto;border:1px solid var(--border);border-radius:10px;">
              ${bank.map(q => `
                <label style="display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-bottom:1px solid var(--border);cursor:pointer;">
                  <input type="checkbox" class="qpick" value="${q.id}" ${selectedIds.has(q.id) ? 'checked' : ''} style="margin-top:3px;">
                  <span style="flex:1;">
                    <span style="font-size:13px;">${UI.escapeHtml(q.text)}</span><br>
                    <span class="badge badge-cat cc-${UI.catClass(q.category)}" style="margin-top:4px;display:inline-block;">${q.category}</span>
                    <span class="badge badge-neutral" style="margin-left:4px;">${Questions.typeLabel(q.type)}</span>
                  </span>
                </label>`).join('')}
            </div>
          </div>

          <div data-pane="rules" class="hidden">
            <div class="toggle-row"><div><div class="tr-label">Randomize questions</div></div><label class="toggle"><input type="checkbox" id="rndQ" ${t.randomizeQuestions ? 'checked' : ''}><span class="slider"></span></label></div>
            <div class="toggle-row"><div><div class="tr-label">Randomize options</div></div><label class="toggle"><input type="checkbox" id="rndO" ${t.randomizeOptions ? 'checked' : ''}><span class="slider"></span></label></div>
            <div class="toggle-row"><div><div class="tr-label">Allow review before submit</div></div><label class="toggle"><input type="checkbox" id="allowRev" ${t.allowReview !== false ? 'checked' : ''}><span class="slider"></span></label></div>
            <div class="toggle-row"><div><div class="tr-label">Show result immediately</div></div><label class="toggle"><input type="checkbox" id="showRes" ${t.showResultImmediately !== false ? 'checked' : ''}><span class="slider"></span></label></div>
            <div class="toggle-row"><div><div class="tr-label">Integrity monitoring</div><div class="tr-sub">Logs tab switches / interruptions during this test</div></div><label class="toggle"><input type="checkbox" id="integMon" ${t.integrityMonitoring !== false ? 'checked' : ''}><span class="slider"></span></label></div>
            <div class="field" style="margin-top:10px;"><label>Attempt mode</label>
              <select id="attemptMode">
                <option value="one" ${t.attemptMode === 'one' ? 'selected' : ''}>One attempt only</option>
                <option value="multiple" ${t.attemptMode === 'multiple' ? 'selected' : ''}>Multiple attempts allowed</option>
              </select>
            </div>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn btn-outline" data-act="close">Cancel</button>
          <button class="btn btn-outline" data-act="saveDraft">Save as draft</button>
          <button class="btn btn-primary" data-act="savePublish">Save &amp; publish</button>
        </div>
      `, { wide: true });

      overlay.querySelectorAll('.tab-strip button').forEach(btn => {
        btn.onclick = () => {
          overlay.querySelectorAll('.tab-strip button').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          overlay.querySelectorAll('[data-pane]').forEach(p => p.classList.add('hidden'));
          overlay.querySelector(`[data-pane="${btn.dataset.tab}"]`).classList.remove('hidden');
        };
      });
      overlay.querySelectorAll('.qpick').forEach(cb => cb.onchange = () => {
        if (cb.checked) selectedIds.add(cb.value); else selectedIds.delete(cb.value);
        overlay.querySelector('#selCount').textContent = selectedIds.size;
      });

      overlay.querySelectorAll('[data-act="close"]').forEach(b => b.onclick = () => UI.closeModal(overlay));

      async function collectAndSave(publishAfter) {
        const name = overlay.querySelector('#testName').value.trim();
        if (!name) { UI.toast('Test name is required', 'error'); return; }
        if (selectedIds.size === 0) { UI.toast('Select at least one question', 'error'); return; }
        const payload = {
          name,
          description: overlay.querySelector('#testDesc').value.trim(),
          duration: +overlay.querySelector('#testDuration').value || 0,
          passingScore: overlay.querySelector('#testPassing').value ? +overlay.querySelector('#testPassing').value : null,
          randomizeQuestions: overlay.querySelector('#rndQ').checked,
          randomizeOptions: overlay.querySelector('#rndO').checked,
          allowReview: overlay.querySelector('#allowRev').checked,
          showResultImmediately: overlay.querySelector('#showRes').checked,
          integrityMonitoring: overlay.querySelector('#integMon').checked,
          attemptMode: overlay.querySelector('#attemptMode').value,
          questionIds: Array.from(selectedIds),
          stage, projectId
        };
        let saved;
        if (existing) saved = await update(existing.id, payload);
        else saved = await create(payload);
        if (publishAfter) await publish(saved.id, projectId, stage);
        UI.closeModal(overlay);
        UI.toast(publishAfter ? `${payload.name} published` : 'Draft saved', 'success');
        onSaved && onSaved();
      }
      overlay.querySelector('[data-act="saveDraft"]').onclick = () => collectAndSave(false);
      overlay.querySelector('[data-act="savePublish"]').onclick = () => collectAndSave(true);
    });
  }

  async function renderView(container) {
    App.setViewHeader('Tests', 'Build the Pre-Test and, when you\'re ready, the optional Post-Test.',
      '');

    const projectId = App.state.activeProjectId;
    const project = App.state.activeProject;
    const all = await list(projectId);
    const pre = all.filter(t => t.stage === 'pre');
    const post = all.filter(t => t.stage === 'post');

    function testCard(t) {
      const q = (t.questionIds || []).length;
      return `<div class="card card-pad" data-id="${t.id}" style="margin-bottom:10px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;">
              <strong style="font-size:14px;">${UI.escapeHtml(t.name)}</strong>
              ${t.status === 'published' ? UI.badge('Published', 'success') : UI.badge('Draft', 'neutral')}
            </div>
            <div style="font-size:12px;color:var(--text-500);margin-top:4px;">${q} question${q === 1 ? '' : 's'} · ${t.duration ? t.duration + ' min' : 'Untimed'} · ${t.attemptMode === 'one' ? 'One attempt' : 'Multiple attempts'}</div>
          </div>
          <div class="row-actions">
            ${t.status !== 'published' ? `<button class="btn btn-outline btn-sm" data-act="publish">Publish</button>` : `<button class="btn btn-outline btn-sm" data-act="unpublish">Unpublish</button>`}
            <button class="icon-btn" data-act="edit" title="Edit">✎</button>
            <button class="icon-btn" data-act="delete" title="Delete">🗑</button>
          </div>
        </div>
      </div>`;
    }

    container.innerHTML = `
      <div class="section-block">
        <div class="section-block-head"><h3>Pre-Test</h3><button class="btn btn-primary btn-sm" id="btnNewPre">+ New Pre-Test</button></div>
        ${pre.length ? pre.map(testCard).join('') : UI.emptyState(UI.ICONS.inbox, 'No pre-test yet', 'Every teacher completes the Pre-Test before seeing learning material.')}
      </div>

      <div class="section-block">
        <div class="section-block-head">
          <h3>Post-Test <span style="font-weight:400;color:var(--text-500);font-size:12.5px;">— optional</span></h3>
          <div style="display:flex;align-items:center;gap:12px;">
            <label class="toggle-row" style="padding:0;gap:8px;">
              <span class="tr-sub" style="margin:0;">Enable Post-Test for this study</span>
              <label class="toggle"><input type="checkbox" id="togglePostEnabled" ${project.postTestEnabled ? 'checked' : ''}><span class="slider"></span></label>
            </label>
            <button class="btn btn-primary btn-sm" id="btnNewPost">+ New Post-Test</button>
          </div>
        </div>
        ${post.length ? post.map(testCard).join('') : UI.emptyState(UI.ICONS.inbox, 'No post-test yet', 'Post-Test can reuse the same questions, different ones, or a custom mix from the bank.')}
      </div>
    `;

    document.getElementById('togglePostEnabled').onchange = async (e) => {
      const proj = await DB.update('projects', projectId, { postTestEnabled: e.target.checked });
      App.state.activeProject = proj;
      UI.toast(`Post-Test ${e.target.checked ? 'enabled' : 'disabled'} for this study`, 'success');
    };
    document.getElementById('btnNewPre').onclick = () => builderModal(null, projectId, 'pre', () => renderView(container));
    document.getElementById('btnNewPost').onclick = () => builderModal(null, projectId, 'post', () => renderView(container));

    container.querySelectorAll('[data-id]').forEach(card => {
      const id = card.dataset.id;
      const t = all.find(x => x.id === id);
      const editBtn = card.querySelector('[data-act="edit"]');
      if (editBtn) editBtn.onclick = () => builderModal(t, projectId, t.stage, () => renderView(container));
      const delBtn = card.querySelector('[data-act="delete"]');
      if (delBtn) delBtn.onclick = () => UI.confirmDialog({
        title: 'Delete test?', message: `"${t.name}" will be removed. Already-submitted responses are kept for research records.`, confirmText: 'Delete',
        onConfirm: async () => { await remove(id); UI.toast('Test deleted', 'success'); renderView(container); }
      });
      const pubBtn = card.querySelector('[data-act="publish"]');
      if (pubBtn) pubBtn.onclick = async () => { await publish(id, projectId, t.stage); UI.toast(`${t.name} published`, 'success'); renderView(container); };
      const unpubBtn = card.querySelector('[data-act="unpublish"]');
      if (unpubBtn) unpubBtn.onclick = async () => { await update(id, { status: 'draft' }); UI.toast(`${t.name} unpublished`, 'success'); renderView(container); };
    });
  }

  return { list, getById, create, update, remove, getPublished, publish, renderView };
})();
