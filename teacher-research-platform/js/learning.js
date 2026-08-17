/**
 * learning.js — Learning Module library + a simple, admin-configurable
 * recommendation rule engine: "IF <category> score < <threshold>% THEN
 * recommend <modules>". Architecture leaves room for a more advanced
 * recommendation engine later without changing the data shape.
 */

const Learning = (() => {

  const RESOURCE_TYPES = [
    { id: 'video', label: 'Video (upload/link)' },
    { id: 'youtube', label: 'YouTube video' },
    { id: 'pdf', label: 'PDF' },
    { id: 'ppt', label: 'Slide deck (PPT)' },
    { id: 'article', label: 'Article' },
    { id: 'text', label: 'Text lesson' },
    { id: 'external', label: 'External resource' },
    { id: 'image', label: 'Image / infographic' }
  ];

  async function list(projectId) {
    const all = await DB.getAll('learningModules');
    return all.filter(m => m.projectId === projectId);
  }
  async function create(data) { return DB.insert('learningModules', data); }
  async function update(id, patch) { return DB.update('learningModules', id, patch); }
  async function remove(id) { return DB.remove('learningModules', id); }
  async function getById(id) { return DB.getById('learningModules', id); }

  async function rules(projectId) {
    const all = await DB.getAll('recoRules');
    return all.filter(r => r.projectId === projectId);
  }
  async function createRule(data) { return DB.insert('recoRules', data); }
  async function removeRule(id) { return DB.remove('recoRules', id); }

  async function progressFor(teacherId) {
    const all = await DB.getAll('learningProgress');
    return all.filter(p => p.teacherId === teacherId);
  }
  async function markStarted(teacherId, moduleId) {
    const all = await DB.getAll('learningProgress');
    const existing = all.find(p => p.teacherId === teacherId && p.moduleId === moduleId);
    if (existing) return existing;
    return DB.insert('learningProgress', { teacherId, moduleId, started: true, completed: false });
  }
  async function markCompleted(teacherId, moduleId) {
    const all = await DB.getAll('learningProgress');
    const existing = all.find(p => p.teacherId === teacherId && p.moduleId === moduleId);
    if (existing) return DB.update('learningProgress', existing.id, { completed: true, completedAt: DB.nowISO() });
    return DB.insert('learningProgress', { teacherId, moduleId, started: true, completed: true, completedAt: DB.nowISO() });
  }

  /** Core recommendation logic — given category scores {Category: pct}, return matching modules. */
  async function recommend(projectId, categoryScores) {
    const projectRules = await rules(projectId);
    const modules = await list(projectId);
    const moduleMap = Object.fromEntries(modules.map(m => [m.id, m]));
    const matched = new Map();
    const reasons = [];

    projectRules.forEach(rule => {
      const score = categoryScores[rule.category];
      if (score !== undefined && score < rule.threshold) {
        reasons.push(`${rule.category} score (${Math.round(score)}%) is below the ${rule.threshold}% target`);
        (rule.moduleIds || []).forEach(mid => { if (moduleMap[mid]) matched.set(mid, moduleMap[mid]); });
      }
    });

    // Fallback: if no rules matched anything, recommend modules tagged to the single weakest category.
    if (matched.size === 0 && modules.length) {
      const weakest = Object.entries(categoryScores).sort((a, b) => a[1] - b[1])[0];
      if (weakest) {
        modules.filter(m => m.category === weakest[0]).forEach(m => matched.set(m.id, m));
        if (matched.size) reasons.push(`${weakest[0]} was your lowest-scoring category (${Math.round(weakest[1])}%)`);
      }
    }
    return { modules: Array.from(matched.values()), reasons };
  }

  function moduleModal(existing, projectId, onSaved) {
    const m = existing || { title: '', description: '', category: 'Knowledge', topic: '', resourceType: 'article', url: '', duration: 10, requiredOptional: 'required' };
    const overlay = UI.openModal(`
      <div class="modal-head"><h3>${existing ? 'Edit' : 'Add'} learning module</h3><button class="icon-btn" data-act="close">✕</button></div>
      <div class="modal-body">
        <div class="field"><label>Title</label><input id="mTitle" value="${UI.escapeHtml(m.title)}" placeholder="e.g. Understanding Inclusive Teaching"></div>
        <div class="field"><label>Description</label><textarea id="mDesc" rows="2">${UI.escapeHtml(m.description || '')}</textarea></div>
        <div class="form-grid-2">
          <div class="field"><label>Category</label><select id="mCategory">${Questions.CATEGORIES.map(c => `<option value="${c}" ${m.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
          <div class="field"><label>Topic (optional)</label><input id="mTopic" value="${UI.escapeHtml(m.topic || '')}" placeholder="e.g. Classroom technology"></div>
        </div>
        <div class="form-grid-2">
          <div class="field"><label>Resource type</label><select id="mType">${RESOURCE_TYPES.map(r => `<option value="${r.id}" ${m.resourceType === r.id ? 'selected' : ''}>${r.label}</option>`).join('')}</select></div>
          <div class="field"><label>Estimated duration (min)</label><input type="number" id="mDuration" min="0" value="${m.duration || 10}"></div>
        </div>
        <div class="field"><label>Resource URL</label><input id="mUrl" value="${UI.escapeHtml(m.url || '')}" placeholder="https://…"></div>
        <div class="field"><label>Required / optional</label>
          <select id="mReqOpt"><option value="required" ${m.requiredOptional === 'required' ? 'selected' : ''}>Required</option><option value="optional" ${m.requiredOptional === 'optional' ? 'selected' : ''}>Optional</option></select>
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" data-act="close">Cancel</button>
        <button class="btn btn-primary" data-act="save">${existing ? 'Save changes' : 'Add module'}</button>
      </div>
    `);
    overlay.querySelectorAll('[data-act="close"]').forEach(b => b.onclick = () => UI.closeModal(overlay));
    overlay.querySelector('[data-act="save"]').onclick = async () => {
      const title = document.getElementById('mTitle').value.trim();
      if (!title) { UI.toast('Title is required', 'error'); return; }
      const payload = {
        title, description: document.getElementById('mDesc').value.trim(),
        category: document.getElementById('mCategory').value,
        topic: document.getElementById('mTopic').value.trim(),
        resourceType: document.getElementById('mType').value,
        url: document.getElementById('mUrl').value.trim(),
        duration: +document.getElementById('mDuration').value || 0,
        requiredOptional: document.getElementById('mReqOpt').value,
        projectId
      };
      if (existing) await update(existing.id, payload); else await create(payload);
      UI.closeModal(overlay);
      UI.toast('Learning module saved', 'success');
      onSaved && onSaved();
    };
  }

  function ruleModal(projectId, modules, onSaved) {
    let picked = new Set();
    const overlay = UI.openModal(`
      <div class="modal-head"><h3>Create recommendation rule</h3><button class="icon-btn" data-act="close">✕</button></div>
      <div class="modal-body">
        <p style="font-size:13px;color:var(--text-600);margin-bottom:14px;">IF a teacher's category score is below the threshold, recommend the selected module(s).</p>
        <div class="form-grid-2">
          <div class="field"><label>Category</label><select id="rCategory">${Questions.CATEGORIES.map(c => `<option value="${c}">${c}</option>`).join('')}</select></div>
          <div class="field"><label>Threshold (%)</label><input type="number" id="rThreshold" min="0" max="100" value="60"></div>
        </div>
        <div class="field"><label>Recommend module(s)</label>
          <div style="max-height:200px;overflow-y:auto;border:1px solid var(--border);border-radius:10px;">
            ${modules.length ? modules.map(m => `<label style="display:flex;gap:8px;padding:9px 12px;border-bottom:1px solid var(--border);"><input type="checkbox" class="rmod" value="${m.id}"><span style="font-size:13px;">${UI.escapeHtml(m.title)}</span></label>`).join('') : '<p style="padding:12px;font-size:12.5px;color:var(--text-500);">Add learning modules first.</p>'}
          </div>
        </div>
      </div>
      <div class="modal-foot"><button class="btn btn-outline" data-act="close">Cancel</button><button class="btn btn-primary" data-act="save">Create rule</button></div>
    `);
    overlay.querySelectorAll('[data-act="close"]').forEach(b => b.onclick = () => UI.closeModal(overlay));
    overlay.querySelectorAll('.rmod').forEach(cb => cb.onchange = () => { cb.checked ? picked.add(cb.value) : picked.delete(cb.value); });
    overlay.querySelector('[data-act="save"]').onclick = async () => {
      if (!picked.size) { UI.toast('Select at least one module', 'error'); return; }
      await createRule({ category: document.getElementById('rCategory').value, threshold: +document.getElementById('rThreshold').value, moduleIds: Array.from(picked), projectId });
      UI.closeModal(overlay);
      UI.toast('Rule created', 'success');
      onSaved && onSaved();
    };
  }

  async function renderView(container) {
    App.setViewHeader('Learning Modules', 'Add learning resources and the rules that recommend them.',
      `<button class="btn btn-outline btn-sm" id="btnAddRule">+ Recommendation rule</button>
       <button class="btn btn-primary btn-sm" id="btnAddModule">+ Add module</button>`);

    const projectId = App.state.activeProjectId;
    const modules = await list(projectId);
    const projectRules = await rules(projectId);

    container.innerHTML = `
      <div class="section-block">
        <div class="section-block-head"><h3>Modules (${modules.length})</h3></div>
        ${modules.length ? `<div class="module-list">${modules.map(m => `
          <div class="module-item" data-id="${m.id}">
            <div class="module-icon">${m.resourceType === 'video' || m.resourceType === 'youtube' ? '▶' : m.resourceType === 'pdf' ? '📄' : m.resourceType === 'ppt' ? '📊' : '📘'}</div>
            <div style="flex:1;">
              <div class="m-title">${UI.escapeHtml(m.title)}</div>
              <div class="m-meta"><span class="badge badge-cat cc-${UI.catClass(m.category)}">${m.category}</span> · ${m.duration} min · ${m.requiredOptional}</div>
              <div class="m-desc">${UI.escapeHtml(m.description || '')}</div>
            </div>
            <div class="row-actions">
              <button class="icon-btn" data-act="edit">✎</button>
              <button class="icon-btn" data-act="delete">🗑</button>
            </div>
          </div>`).join('')}</div>` : UI.emptyState(UI.ICONS.inbox, 'No modules yet', 'Add videos, PDFs, or articles teachers can review after their Pre-Test.')}
      </div>

      <div class="section-block">
        <div class="section-block-head"><h3>Recommendation rules (${projectRules.length})</h3></div>
        ${projectRules.length ? `<div class="card card-pad">${projectRules.map(r => `
          <div class="toggle-row" data-id="${r.id}" style="border-bottom:1px solid var(--border);">
            <div><div class="tr-label">IF <span class="text-tag-${UI.catClass(r.category)}">${r.category}</span> score &lt; ${r.threshold}%</div>
              <div class="tr-sub">Recommend ${r.moduleIds.length} module(s)</div></div>
            <button class="icon-btn" data-act="delete">🗑</button>
          </div>`).join('')}</div>` : UI.emptyState(UI.ICONS.inbox, 'No rules yet', 'Rules decide which modules a teacher sees based on their Pre-Test category scores.')}
      </div>
    `;

    document.getElementById('btnAddModule').onclick = () => moduleModal(null, projectId, () => renderView(container));
    document.getElementById('btnAddRule').onclick = () => ruleModal(projectId, modules, () => renderView(container));

    container.querySelectorAll('.module-item[data-id]').forEach(item => {
      const id = item.dataset.id;
      const m = modules.find(x => x.id === id);
      item.querySelector('[data-act="edit"]').onclick = () => moduleModal(m, projectId, () => renderView(container));
      item.querySelector('[data-act="delete"]').onclick = () => UI.confirmDialog({
        title: 'Delete module?', message: `"${m.title}" will be removed from the library.`, confirmText: 'Delete',
        onConfirm: async () => { await remove(id); UI.toast('Module deleted', 'success'); renderView(container); }
      });
    });
    container.querySelectorAll('.toggle-row[data-id]').forEach(row => {
      const id = row.dataset.id;
      row.querySelector('[data-act="delete"]').onclick = () => UI.confirmDialog({
        title: 'Delete rule?', message: 'This recommendation rule will be removed.', confirmText: 'Delete',
        onConfirm: async () => { await removeRule(id); UI.toast('Rule deleted', 'success'); renderView(container); }
      });
    });
  }

  return { RESOURCE_TYPES, list, create, update, remove, getById, rules, createRule, removeRule, progressFor, markStarted, markCompleted, recommend, renderView };
})();
