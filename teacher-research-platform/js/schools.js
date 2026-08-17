/**
 * schools.js — School management (CRUD) + admin "Schools" view.
 */

const Schools = (() => {

  async function list(projectId) {
    const all = await DB.getAll('schools');
    return all.filter(s => s.projectId === projectId);
  }

  async function create(data) {
    return DB.insert('schools', data);
  }
  async function update(id, patch) { return DB.update('schools', id, patch); }
  async function remove(id) { return DB.remove('schools', id); }

  async function statsFor(schoolId) {
    const teachers = (await DB.getAll('teachers')).filter(t => t.schoolId === schoolId);
    const responses = await DB.getAll('responses');
    const integrity = await DB.getAll('integrityEvents');
    const rids = teachers.map(t => t.id);
    const pre = responses.filter(r => rids.includes(r.teacherId) && r.testStage === 'pre' && r.status === 'submitted');
    const post = responses.filter(r => rids.includes(r.teacherId) && r.testStage === 'post' && r.status === 'submitted');
    const avg = (arr) => arr.length ? arr.reduce((s, r) => s + r.overallScore, 0) / arr.length : null;
    const flags = integrity.filter(e => rids.includes(e.teacherId));
    return {
      teacherCount: teachers.length,
      preCompleted: pre.length,
      postCompleted: post.length,
      avgPre: avg(pre),
      avgPost: avg(post),
      flagCount: flags.length
    };
  }

  function modalForm(existing) {
    const s = existing || {};
    const overlay = UI.openModal(`
      <div class="modal-head"><h3>${existing ? 'Edit school' : 'Add school'}</h3><button class="icon-btn" data-act="close">✕</button></div>
      <div class="modal-body">
        <div class="form-grid-2">
          <div class="field"><label>School name</label><input id="schoolName" value="${UI.escapeHtml(s.name || '')}" placeholder="e.g. Riverdale Public School"></div>
          <div class="field"><label>School code</label><input id="schoolCode" value="${UI.escapeHtml(s.code || '')}" placeholder="e.g. RPS-01"></div>
        </div>
        <div class="field"><label>Location</label><input id="schoolLocation" value="${UI.escapeHtml(s.location || '')}" placeholder="City, State"></div>
        <div class="field"><label>Notes (optional)</label><textarea id="schoolNotes" rows="2">${UI.escapeHtml(s.notes || '')}</textarea></div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" data-act="close">Cancel</button>
        <button class="btn btn-primary" data-act="save">${existing ? 'Save changes' : 'Add school'}</button>
      </div>
    `);
    overlay.querySelectorAll('[data-act="close"]').forEach(b => b.onclick = () => UI.closeModal(overlay));
    overlay.querySelector('[data-act="save"]').onclick = async () => {
      const name = document.getElementById('schoolName').value.trim();
      if (!name) { UI.toast('School name is required', 'error'); return; }
      const payload = {
        name,
        code: document.getElementById('schoolCode').value.trim() || name.slice(0, 3).toUpperCase(),
        location: document.getElementById('schoolLocation').value.trim(),
        notes: document.getElementById('schoolNotes').value.trim(),
        projectId: App.state.activeProjectId
      };
      if (existing) { await update(existing.id, payload); UI.toast('School updated', 'success'); }
      else { await create(payload); UI.toast('School added', 'success'); }
      UI.closeModal(overlay);
      renderView(document.getElementById('viewBody'));
      Dashboard.refreshSidebarCounts();
    };
  }

  async function renderView(container) {
    App.setViewHeader('Schools', 'Manage the schools participating in this study.',
      `<button class="btn btn-primary btn-sm" id="btnAddSchool">+ Add school</button>`);

    const schools = await list(App.state.activeProjectId);
    if (!schools.length) {
      container.innerHTML = UI.emptyState(UI.ICONS.inbox, 'No schools yet',
        'Add the schools taking part in this research project to start assigning teachers.',
        `<button class="btn btn-primary btn-sm" id="btnAddSchoolEmpty">+ Add school</button>`);
      document.getElementById('btnAddSchoolEmpty').onclick = () => modalForm();
    } else {
      const rows = await Promise.all(schools.map(async s => {
        const st = await statsFor(s.id);
        return `<tr data-id="${s.id}">
          <td data-label="School"><strong>${UI.escapeHtml(s.name)}</strong><div style="color:var(--text-400);font-size:11.5px;">${UI.escapeHtml(s.location || '')}</div></td>
          <td data-label="Code" class="mono">${UI.escapeHtml(s.code)}</td>
          <td data-label="Teachers">${st.teacherCount}</td>
          <td data-label="Pre-Test">${st.preCompleted}/${st.teacherCount}</td>
          <td data-label="Post-Test">${st.postCompleted}/${st.teacherCount}</td>
          <td data-label="Avg Pre">${UI.fmtPct(st.avgPre)}</td>
          <td data-label="Avg Post">${UI.fmtPct(st.avgPost)}</td>
          <td data-label="Flags">${st.flagCount ? UI.badge(st.flagCount, 'warn') : '—'}</td>
          <td data-label="Actions"><div class="row-actions">
            <button class="icon-btn" data-act="edit" title="Edit">✎</button>
            <button class="icon-btn" data-act="delete" title="Delete">🗑</button>
          </div></td>
        </tr>`;
      }));
      container.innerHTML = `
        <div class="data-table-wrap">
          <table class="data-table">
            <thead><tr><th>School</th><th>Code</th><th>Teachers</th><th>Pre-Test</th><th>Post-Test</th><th>Avg Pre</th><th>Avg Post</th><th>Flags</th><th></th></tr></thead>
            <tbody>${rows.join('')}</tbody>
          </table>
        </div>`;

      container.querySelectorAll('tr[data-id]').forEach(tr => {
        const id = tr.dataset.id;
        const school = schools.find(s => s.id === id);
        tr.querySelector('[data-act="edit"]').onclick = () => modalForm(school);
        tr.querySelector('[data-act="delete"]').onclick = () => {
          UI.confirmDialog({
            title: 'Delete school?',
            message: `This removes "${school.name}" from the project. Teachers already linked to it will keep their records but lose their school reference.`,
            confirmText: 'Delete school',
            onConfirm: async () => { await remove(id); UI.toast('School deleted', 'success'); renderView(container); Dashboard.refreshSidebarCounts(); }
          });
        };
      });
    }

    document.getElementById('btnAddSchool') && (document.getElementById('btnAddSchool').onclick = () => modalForm());
  }

  return { list, create, update, remove, statsFor, renderView };
})();
