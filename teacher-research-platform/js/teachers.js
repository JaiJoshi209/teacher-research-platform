/**
 * teachers.js — Teacher management (CRUD, bulk import, Research ID
 * generation) and the configurable Demographic Fields registry.
 *
 * Privacy note: identifiable fields (name, email, school, demographics)
 * live on the teacher record but are never shown in aggregate/analytics
 * views — only the Research ID and status are. See renderView() below,
 * which deliberately omits name/email from the main table.
 */

const Teachers = (() => {

  async function list(projectId) {
    const all = await DB.getAll('teachers');
    return all.filter(t => t.projectId === projectId);
  }

  async function nextResearchId(projectId) {
    const existing = await list(projectId);
    const nums = existing.map(t => {
      const m = /TCH-(\d+)/.exec(t.researchId || '');
      return m ? parseInt(m[1], 10) : 0;
    });
    const next = (nums.length ? Math.max(...nums) : 0) + 1;
    return 'TCH-' + String(next).padStart(3, '0');
  }

  async function create(data) {
    const researchId = data.researchId || await nextResearchId(data.projectId);
    return DB.insert('teachers', Object.assign({ researchId, status: 'active', preStatus: 'not_started', postStatus: 'not_started', learningStatus: 'not_started' }, data));
  }
  async function update(id, patch) { return DB.update('teachers', id, patch); }
  async function remove(id) { return DB.remove('teachers', id); }
  async function getById(id) { return DB.getById('teachers', id); }
  async function findByResearchId(researchId) {
    const all = await DB.getAll('teachers');
    return all.find(t => t.researchId.toUpperCase() === String(researchId).toUpperCase()) || null;
  }

  // ---- Demographic fields (admin-configurable, not hardcoded) -----------
  async function demoFields(projectId) {
    const all = await DB.getAll('demographicFields');
    let fields = all.filter(f => f.projectId === projectId).sort((a, b) => (a.order || 0) - (b.order || 0));
    return fields;
  }
  async function addDemoField(data) { return DB.insert('demographicFields', data); }
  async function updateDemoField(id, patch) { return DB.update('demographicFields', id, patch); }
  async function removeDemoField(id) { return DB.remove('demographicFields', id); }

  function demoFieldModal(existing, projectId, onSaved) {
    const f = existing || {};
    const overlay = UI.openModal(`
      <div class="modal-head"><h3>${existing ? 'Edit field' : 'Add demographic field'}</h3><button class="icon-btn" data-act="close">✕</button></div>
      <div class="modal-body">
        <div class="field"><label>Field label</label><input id="dfLabel" value="${UI.escapeHtml(f.label || '')}" placeholder="e.g. Teaching Experience"></div>
        <div class="field"><label>Field type</label>
          <select id="dfType">
            <option value="select" ${f.type === 'select' ? 'selected' : ''}>Dropdown</option>
            <option value="text" ${f.type === 'text' ? 'selected' : ''}>Short text</option>
            <option value="number" ${f.type === 'number' ? 'selected' : ''}>Number</option>
          </select>
        </div>
        <div class="field" id="dfOptionsWrap"><label>Options (one per line, dropdown only)</label><textarea id="dfOptions" rows="4">${UI.escapeHtml((f.options || []).join('\n'))}</textarea></div>
        <div class="toggle-row">
          <div><div class="tr-label">Required</div><div class="tr-sub">Teacher must fill this before starting the test</div></div>
          <label class="toggle"><input type="checkbox" id="dfRequired" ${f.required !== false ? 'checked' : ''}><span class="slider"></span></label>
        </div>
        <div class="toggle-row">
          <div><div class="tr-label">Sensitive field</div><div class="tr-sub">Excluded from any aggregate/public breakdowns</div></div>
          <label class="toggle"><input type="checkbox" id="dfSensitive" ${f.sensitive ? 'checked' : ''}><span class="slider"></span></label>
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" data-act="close">Cancel</button>
        <button class="btn btn-primary" data-act="save">${existing ? 'Save changes' : 'Add field'}</button>
      </div>
    `);
    overlay.querySelectorAll('[data-act="close"]').forEach(b => b.onclick = () => UI.closeModal(overlay));
    overlay.querySelector('[data-act="save"]').onclick = async () => {
      const label = document.getElementById('dfLabel').value.trim();
      if (!label) { UI.toast('Field label is required', 'error'); return; }
      const type = document.getElementById('dfType').value;
      const options = document.getElementById('dfOptions').value.split('\n').map(s => s.trim()).filter(Boolean);
      const payload = {
        label, type, options,
        required: document.getElementById('dfRequired').checked,
        sensitive: document.getElementById('dfSensitive').checked,
        projectId
      };
      if (existing) await updateDemoField(existing.id, payload);
      else await addDemoField(Object.assign({ order: Date.now() }, payload));
      UI.closeModal(overlay);
      UI.toast('Demographic field saved', 'success');
      onSaved && onSaved();
    };
  }

  async function renderDemoFieldsEditor(container, projectId) {
    const fields = await demoFields(projectId);
    container.innerHTML = `
      <div class="section-block-head"><h3>Demographic fields</h3><button class="btn btn-outline btn-sm" id="btnAddDemoField">+ Add field</button></div>
      <div class="card card-pad">
        ${fields.length ? fields.map(f => `
          <div class="toggle-row" data-id="${f.id}" style="border-bottom:1px solid var(--border);">
            <div>
              <div class="tr-label">${UI.escapeHtml(f.label)} ${f.sensitive ? UI.badge('sensitive', 'warn') : ''} ${f.required ? '' : UI.badge('optional', 'neutral')}</div>
              <div class="tr-sub">${f.type}${f.options && f.options.length ? ' · ' + f.options.slice(0, 4).join(', ') + (f.options.length > 4 ? '…' : '') : ''}</div>
            </div>
            <div class="row-actions">
              <button class="icon-btn" data-act="edit">✎</button>
              <button class="icon-btn" data-act="delete">🗑</button>
            </div>
          </div>`).join('') : '<p style="color:var(--text-500);font-size:13px;">No demographic fields configured yet. Add fields like Age Group, Gender, Subject, or Qualification.</p>'}
      </div>`;
    document.getElementById('btnAddDemoField').onclick = () => demoFieldModal(null, projectId, () => renderDemoFieldsEditor(container, projectId));
    container.querySelectorAll('[data-id]').forEach(row => {
      const id = row.dataset.id;
      const field = fields.find(f => f.id === id);
      row.querySelector('[data-act="edit"]').onclick = () => demoFieldModal(field, projectId, () => renderDemoFieldsEditor(container, projectId));
      row.querySelector('[data-act="delete"]').onclick = () => UI.confirmDialog({
        title: 'Delete demographic field?',
        message: `"${field.label}" will no longer be collected from new participants.`,
        confirmText: 'Delete field',
        onConfirm: async () => { await removeDemoField(id); renderDemoFieldsEditor(container, projectId); }
      });
    });
  }

  // ---- Bulk import --------------------------------------------------------
  function parseCSV(text) {
    const lines = text.trim().split(/\r?\n/).filter(Boolean);
    if (!lines.length) return [];
    const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
    return lines.slice(1).map(line => {
      const cells = line.split(',').map(c => c.trim());
      const row = {};
      headers.forEach((h, i) => row[h] = cells[i] || '');
      return row;
    });
  }

  async function bulkImportModal(projectId, onDone) {
    const schools = await Schools.list(projectId);
    const overlay = UI.openModal(`
      <div class="modal-head"><h3>Bulk import teachers</h3><button class="icon-btn" data-act="close">✕</button></div>
      <div class="modal-body">
        <p style="font-size:12.5px;color:var(--text-500);margin-bottom:10px;">Paste CSV with columns: <span class="mono">name, email, school</span>. School must match an existing school name — unmatched rows are assigned "Unassigned".</p>
        <textarea id="csvInput" rows="8" placeholder="name,email,school
Anita Rao,anita@example.com,${schools[0] ? UI.escapeHtml(schools[0].name) : 'School A'}
Vikram Shah,vikram@example.com,${schools[0] ? UI.escapeHtml(schools[0].name) : 'School A'}"></textarea>
        <div id="importPreview" style="margin-top:12px;font-size:12.5px;color:var(--text-500);"></div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" data-act="close">Cancel</button>
        <button class="btn btn-primary" data-act="import">Import teachers</button>
      </div>
    `, { wide: true });
    overlay.querySelectorAll('[data-act="close"]').forEach(b => b.onclick = () => UI.closeModal(overlay));
    overlay.querySelector('[data-act="import"]').onclick = async () => {
      const rows = parseCSV(document.getElementById('csvInput').value);
      if (!rows.length) { UI.toast('Paste at least one row', 'error'); return; }
      let count = 0;
      for (const row of rows) {
        if (!row.name) continue;
        const school = schools.find(s => s.name.toLowerCase() === (row.school || '').toLowerCase());
        await create({ name: row.name, email: row.email || '', schoolId: school ? school.id : null, projectId, demographics: {} });
        count++;
      }
      UI.closeModal(overlay);
      UI.toast(`Imported ${count} teacher(s)`, 'success');
      onDone && onDone();
    };
  }

  function statusBadge(status) {
    if (status === 'completed' || status === 'submitted') return UI.badge('Completed', 'success');
    if (status === 'in_progress') return UI.badge('In progress', 'warn');
    return UI.badge('Not started', 'neutral');
  }

  function teacherModal(existing, projectId, onSaved) {
    const t = existing || {};
    Schools.list(projectId).then(schools => {
      const overlay = UI.openModal(`
        <div class="modal-head"><h3>${existing ? 'Edit teacher' : 'Add teacher'}</h3><button class="icon-btn" data-act="close">✕</button></div>
        <div class="modal-body">
          <div class="form-grid-2">
            <div class="field"><label>Full name</label><input id="tName" value="${UI.escapeHtml(t.name || '')}" placeholder="Confidential — used for coordination only"></div>
            <div class="field"><label>Email (optional)</label><input id="tEmail" value="${UI.escapeHtml(t.email || '')}"></div>
          </div>
          <div class="field"><label>School</label>
            <select id="tSchool">
              <option value="">— Unassigned —</option>
              ${schools.map(s => `<option value="${s.id}" ${t.schoolId === s.id ? 'selected' : ''}>${UI.escapeHtml(s.name)}</option>`).join('')}
            </select>
          </div>
          <div class="privacy-note"><span>🔒</span><span>Name and email are kept separate from research data and are never shown on analytics or export summary sheets — only the Research ID is.</span></div>
        </div>
        <div class="modal-foot">
          <button class="btn btn-outline" data-act="close">Cancel</button>
          <button class="btn btn-primary" data-act="save">${existing ? 'Save changes' : 'Add teacher'}</button>
        </div>
      `);
      overlay.querySelectorAll('[data-act="close"]').forEach(b => b.onclick = () => UI.closeModal(overlay));
      overlay.querySelector('[data-act="save"]').onclick = async () => {
        const name = document.getElementById('tName').value.trim();
        if (!name) { UI.toast('Name is required', 'error'); return; }
        const payload = {
          name, email: document.getElementById('tEmail').value.trim(),
          schoolId: document.getElementById('tSchool').value || null,
          projectId
        };
        if (existing) await update(existing.id, payload);
        else await create(Object.assign({ demographics: {} }, payload));
        UI.closeModal(overlay);
        UI.toast(existing ? 'Teacher updated' : 'Teacher added', 'success');
        onSaved && onSaved();
      };
    });
  }

  async function renderView(container) {
    App.setViewHeader('Teachers', 'Manage participating teachers and track assessment progress.',
      `<button class="btn btn-outline btn-sm" id="btnBulkImport">Bulk import</button>
       <button class="btn btn-primary btn-sm" id="btnAddTeacher">+ Add teacher</button>`);

    const projectId = App.state.activeProjectId;
    const teachers = await list(projectId);
    const schools = await Schools.list(projectId);
    const schoolMap = Object.fromEntries(schools.map(s => [s.id, s.name]));

    const state = { search: '', school: '', status: '' };

    async function draw() {
      let rows = teachers.filter(t => {
        if (state.search && !(t.researchId.toLowerCase().includes(state.search) || (schoolMap[t.schoolId] || '').toLowerCase().includes(state.search))) return false;
        if (state.school && t.schoolId !== state.school) return false;
        if (state.status && t.preStatus !== state.status) return false;
        return true;
      });

      const toolbar = `
        <div class="table-toolbar">
          <div class="table-filters">
            <div class="search-input">
              <svg viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2"/><path d="M21 21l-4.3-4.3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
              <input type="text" id="fSearch" placeholder="Search by Research ID or school…">
            </div>
            <select id="fSchool"><option value="">All schools</option>${schools.map(s => `<option value="${s.id}">${UI.escapeHtml(s.name)}</option>`).join('')}</select>
            <select id="fStatus"><option value="">Any pre-test status</option><option value="not_started">Not started</option><option value="in_progress">In progress</option><option value="completed">Completed</option></select>
          </div>
          <div style="font-size:12px;color:var(--text-500);">${rows.length} of ${teachers.length} teachers</div>
        </div>`;

      const table = rows.length ? `
        <div class="data-table-wrap">
          <table class="data-table">
            <thead><tr><th>Research ID</th><th>School</th><th>Pre-Test</th><th>Learning</th><th>Post-Test</th><th>Status</th><th></th></tr></thead>
            <tbody>${rows.map(t => `
              <tr data-id="${t.id}">
                <td data-label="Research ID"><span class="rid">${UI.escapeHtml(t.researchId)}</span></td>
                <td data-label="School">${UI.escapeHtml(schoolMap[t.schoolId] || 'Unassigned')}</td>
                <td data-label="Pre-Test">${statusBadge(t.preStatus)}</td>
                <td data-label="Learning">${statusBadge(t.learningStatus)}</td>
                <td data-label="Post-Test">${statusBadge(t.postStatus)}</td>
                <td data-label="Active">${t.status === 'active' ? UI.badge('Active', 'success') : UI.badge('Inactive', 'neutral')}</td>
                <td data-label="Actions"><div class="row-actions">
                  <button class="icon-btn" data-act="edit" title="Edit">✎</button>
                  <button class="icon-btn" data-act="toggle" title="Activate/Deactivate">⏻</button>
                  <button class="icon-btn" data-act="delete" title="Delete">🗑</button>
                </div></td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>` : UI.emptyState(UI.ICONS.inbox, 'No matching teachers', 'Try adjusting your filters, or add a new teacher.');

      container.innerHTML = toolbar + table;

      document.getElementById('fSearch').value = state.search;
      document.getElementById('fSchool').value = state.school;
      document.getElementById('fStatus').value = state.status;
      document.getElementById('fSearch').oninput = UI.debounce(e => { state.search = e.target.value.toLowerCase(); draw(); });
      document.getElementById('fSchool').onchange = e => { state.school = e.target.value; draw(); };
      document.getElementById('fStatus').onchange = e => { state.status = e.target.value; draw(); };

      container.querySelectorAll('tr[data-id]').forEach(tr => {
        const id = tr.dataset.id;
        const t = teachers.find(x => x.id === id);
        tr.querySelector('[data-act="edit"]').onclick = () => teacherModal(t, projectId, () => renderView(container));
        tr.querySelector('[data-act="toggle"]').onclick = async () => {
          await update(id, { status: t.status === 'active' ? 'inactive' : 'active' });
          renderView(container);
        };
        tr.querySelector('[data-act="delete"]').onclick = () => UI.confirmDialog({
          title: 'Delete teacher record?',
          message: `This permanently removes ${t.researchId} and cannot be undone.`,
          confirmText: 'Delete',
          onConfirm: async () => { await remove(id); UI.toast('Teacher removed', 'success'); renderView(container); Dashboard.refreshSidebarCounts(); }
        });
      });
    }

    await draw();
    document.getElementById('btnAddTeacher').onclick = () => teacherModal(null, projectId, () => renderView(container));
    document.getElementById('btnBulkImport').onclick = () => bulkImportModal(projectId, () => renderView(container));
  }

  return {
    list, create, update, remove, getById, findByResearchId, nextResearchId,
    demoFields, addDemoField, updateDemoField, removeDemoField, renderDemoFieldsEditor,
    renderView
  };
})();
