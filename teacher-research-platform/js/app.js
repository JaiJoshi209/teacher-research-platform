/**
 * app.js — App shell: boot sequence, auth wiring, admin sidebar routing,
 * project (research study) management, and the Settings / Responses views
 * that don't warrant their own file.
 */

const App = (() => {

  const state = {
    session: null,
    activeProjectId: null,
    activeProject: null,
    currentView: 'dashboard'
  };

  const NAV_ITEMS = [
    { view: 'dashboard', label: 'Dashboard', icon: 'M4 13h6V4H4v9zm0 7h6v-5H4v5zm10 0h6V11h-6v9zm0-16v5h6V4h-6z' },
    { view: 'schools', label: 'Schools', icon: 'M3 21h18M5 21V8l7-4 7 4v13M9 21v-6h6v6' },
    { view: 'teachers', label: 'Teachers', icon: 'M17 21v-2a4 4 0 00-4-4H7a4 4 0 00-4 4v2M10 11a4 4 0 100-8 4 4 0 000 8zM21 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75' },
    { view: 'questions', label: 'Question Bank', icon: 'M9 18h6M10 21h4M12 3a6 6 0 00-4 10.5c.6.5 1 1.3 1 2.1V16h6v-.4c0-.8.4-1.6 1-2.1A6 6 0 0012 3z' },
    { view: 'tests', label: 'Tests', icon: 'M9 12l2 2 4-4M5 4h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5a1 1 0 011-1z' },
    { view: 'learning', label: 'Learning Modules', icon: 'M4 19.5A2.5 2.5 0 016.5 17H20M4 4.5A2.5 2.5 0 016.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15z' },
    { view: 'responses', label: 'Responses', icon: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01' },
    { view: 'analytics', label: 'Analytics', icon: 'M3 3v18h18M7 15l4-4 3 3 5-6' },
    { view: 'prepost', label: 'Pre vs Post', icon: 'M3 17l6-6 4 4 8-8M21 7v6h-6' },
    { view: 'integrity', label: 'Integrity Flags', icon: 'M12 9v4m0 4h.01M10.3 3.86L1.8 18a1 1 0 00.9 1.5h18.6a1 1 0 00.9-1.5L13.7 3.86a1 1 0 00-1.8 0z' },
    { view: 'export', label: 'Data Export', icon: 'M12 3v12m0 0l-4-4m4 4l4-4M4 21h16' },
    { view: 'settings', label: 'Settings', icon: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9c.26.42.7.7 1.19.78H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z' }
  ];

  function iconSvg(d) { return `<svg viewBox="0 0 24 24" fill="none"><path d="${d}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`; }

  // ---- Screen switching -----------------------------------------------------
  function hideAllScreens() { document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden')); }
  function showAuthScreen() { hideAllScreens(); document.getElementById('screen-auth').classList.remove('hidden'); refreshAuthStats(); }
  async function refreshAuthStats() {
    const projects = await DB.getAll('projects');
    const proj = projects[0];
    const el = document.getElementById('authStats');
    if (!proj) { el.innerHTML = ''; return; }
    const schools = await Schools.list(proj.id);
    const teachers = await Teachers.list(proj.id);
    const pre = teachers.filter(t => t.preStatus === 'completed').length;
    el.innerHTML = `
      <div><span class="stat-num">${schools.length}</span><span class="stat-label">Schools</span></div>
      <div><span class="stat-num">${teachers.length}</span><span class="stat-label">Teachers</span></div>
      <div><span class="stat-num">${pre}</span><span class="stat-label">Pre-tests done</span></div>`;
  }

  async function showAdminScreen() {
    hideAllScreens();
    document.getElementById('screen-admin').classList.remove('hidden');
    const projects = await DB.getAll('projects');
    if (!state.activeProjectId) state.activeProjectId = projects[0] ? projects[0].id : null;
    state.activeProject = state.activeProjectId ? await DB.getById('projects', state.activeProjectId) : null;

    document.getElementById('activeProjectName').textContent = state.activeProject ? state.activeProject.name : 'No study selected';
    document.getElementById('userName').textContent = state.session.name || state.session.username;
    document.getElementById('userRole').textContent = state.session.role;
    document.getElementById('userAvatar').textContent = (state.session.name || state.session.username || 'A')[0].toUpperCase();

    renderSidebarNav();
    Dashboard.refreshSidebarCounts();
    navigateTo('dashboard');
  }

  function renderSidebarNav() {
    const nav = document.getElementById('navGroup');
    nav.innerHTML = NAV_ITEMS.map(item => `
      <li class="nav-item" data-view="${item.view}">
        ${iconSvg(item.icon)}
        <span>${item.label}</span>
        ${item.view === 'integrity' ? '<span class="badge-count hidden">0</span>' : ''}
      </li>`).join('');
    nav.querySelectorAll('.nav-item').forEach(el => el.onclick = () => navigateTo(el.dataset.view));
  }

  function setViewHeader(title, sub, actionsHtml) {
    document.getElementById('viewTitle').textContent = title;
    document.getElementById('viewSub').textContent = sub || '';
    document.getElementById('viewActions').innerHTML = actionsHtml || '';
  }

  async function navigateTo(view) {
    if (!state.activeProjectId) { openProjectSwitcher(true); return; }
    state.currentView = view;
    document.querySelectorAll('.nav-item').forEach(el => el.classList.toggle('active', el.dataset.view === view));
    document.getElementById('sidebar').classList.remove('open');
    const body = document.getElementById('viewBody');
    body.innerHTML = `<div class="loading-inline"><span class="spinner"></span> Loading…</div>`;
    try {
      switch (view) {
        case 'dashboard': await Dashboard.renderView(body); break;
        case 'schools': await Schools.renderView(body); break;
        case 'teachers': await Teachers.renderView(body); break;
        case 'questions': await Questions.renderView(body); break;
        case 'tests': await Tests.renderView(body); break;
        case 'learning': await Learning.renderView(body); break;
        case 'responses': await renderResponsesView(body); break;
        case 'analytics': await Analytics.renderView(body); break;
        case 'prepost': await Analytics.renderPrePostView(body); break;
        case 'integrity': await Integrity.renderView(body); break;
        case 'export': await ExportModule.renderView(body); break;
        case 'settings': await renderSettingsView(body); break;
        default: body.innerHTML = '';
      }
    } catch (err) {
      console.error(err);
      body.innerHTML = `<div class="empty-state"><h4>Something went wrong loading this view</h4><p>${UI.escapeHtml(err.message)}</p></div>`;
    }
  }

  // ---- Responses view (raw log across pre/post) -----------------------------
  async function renderResponsesView(container) {
    setViewHeader('Responses', 'Every submitted response, grouped by Research ID and test stage.', '');
    const projectId = state.activeProjectId;
    const teachers = await Teachers.list(projectId);
    const teacherMap = Object.fromEntries(teachers.map(t => [t.id, t]));
    const tests = await Tests.list(projectId);
    const testMap = Object.fromEntries(tests.map(t => [t.id, t]));
    const responses = (await DB.getAll('responses')).filter(r => r.projectId === projectId && r.status === 'submitted')
      .sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));

    container.innerHTML = responses.length ? `
      <div class="data-table-wrap"><table class="data-table">
        <thead><tr><th>Research ID</th><th>Test</th><th>Stage</th><th>Overall Score</th><th>Submitted</th><th></th></tr></thead>
        <tbody>${responses.map(r => {
          const t = teacherMap[r.teacherId]; if (!t) return '';
          const test = testMap[r.testId];
          return `<tr data-id="${r.id}">
            <td data-label="Research ID"><span class="rid">${UI.escapeHtml(t.researchId)}</span></td>
            <td data-label="Test">${test ? UI.escapeHtml(test.name) : '—'}</td>
            <td data-label="Stage">${r.testStage === 'pre' ? UI.badge('Pre-Test', 'signal') : UI.badge('Post-Test', 'success')}</td>
            <td data-label="Score">${Math.round(r.overallScore)}%</td>
            <td data-label="Submitted">${UI.fmtDate(r.submittedAt)}</td>
            <td data-label="Actions"><button class="btn btn-outline btn-sm" data-act="view">View answers</button></td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>` : UI.emptyState(UI.ICONS.inbox, 'No responses yet', 'Responses will appear here once teachers submit a Pre-Test or Post-Test.');

    container.querySelectorAll('[data-act="view"]').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.closest('tr').dataset.id;
        const r = responses.find(x => x.id === id);
        const questions = await Questions.list(projectId);
        const qMap = Object.fromEntries(questions.map(q => [q.id, q]));
        const overlay = UI.openModal(`
          <div class="modal-head"><h3>Response — ${UI.escapeHtml(teacherMap[r.teacherId].researchId)}</h3><button class="icon-btn" data-act="close">✕</button></div>
          <div class="modal-body">
            ${Object.entries(r.answers || {}).map(([qid, ans]) => {
              const q = qMap[qid]; if (!q) return '';
              return `<div style="margin-bottom:14px;padding-bottom:14px;border-bottom:1px solid var(--border);">
                <div style="font-size:12.5px;color:var(--text-500);">${q.category}</div>
                <div style="font-weight:600;font-size:13.5px;margin:2px 0 6px;">${UI.escapeHtml(q.text)}</div>
                <div style="font-size:13px;">${UI.escapeHtml(Array.isArray(ans) ? ans.join(', ') : String(ans))}</div>
              </div>`;
            }).join('')}
          </div>
          <div class="modal-foot"><button class="btn btn-outline" data-act="close">Close</button></div>
        `, { wide: true });
        overlay.querySelectorAll('[data-act="close"]').forEach(b => b.onclick = () => UI.closeModal(overlay));
      };
    });
  }

  // ---- Settings view ---------------------------------------------------------
  async function renderSettingsView(container) {
    setViewHeader('Settings', 'Research project configuration, privacy text, and demographic fields.', '');
    const project = state.activeProject;
    container.innerHTML = `
      <div class="section-block">
        <div class="section-block-head"><h3>Study details</h3></div>
        <div class="card card-pad">
          <div class="field"><label>Study name</label><input id="setProjName" value="${UI.escapeHtml(project.name)}"></div>
          <div class="field"><label>Description</label><textarea id="setProjDesc" rows="2">${UI.escapeHtml(project.description || '')}</textarea></div>
          <button class="btn btn-primary btn-sm" id="btnSaveProject">Save study details</button>
        </div>
      </div>

      <div class="section-block" id="demoFieldsSection"></div>

      <div class="section-block">
        <div class="section-block-head"><h3>Data &amp; privacy</h3></div>
        <div class="card card-pad">
          ${DB.mode === 'cloud' ? `
          <p style="font-size:12.5px;color:var(--text-500);line-height:1.6;">
            <b style="color:var(--signal);">Storage: Cloud (Supabase)</b> — data is stored in your shared Supabase
            project database. Any device using this same app + Supabase project sees the same data in real time.
          </p>` : `
          <p style="font-size:12.5px;color:var(--text-500);line-height:1.6;">
            <b>Storage: Local (this browser only)</b> — data is saved in this browser's storage and is not shared
            with other devices or browsers. To make data shared across devices (e.g. teachers on their own phones,
            admin reviewing centrally), configure Supabase in <span class="mono">js/supabase-config.js</span> —
            see README.md for setup steps.
          </p>`}
        </div>
      </div>

      <div class="section-block">
        <div class="section-block-head"><h3>Danger zone</h3></div>
        <div class="card card-pad" style="display:flex;justify-content:space-between;align-items:center;">
          <div>
            <div style="font-weight:600;font-size:13px;">Reset all data</div>
            <div style="font-size:12px;color:var(--text-500);">Removes every school, teacher, test and response in this browser.</div>
          </div>
          <button class="btn btn-danger btn-sm" id="btnResetAll">Reset everything</button>
        </div>
      </div>
    `;

    document.getElementById('btnSaveProject').onclick = async () => {
      const updated = await DB.update('projects', project.id, {
        name: document.getElementById('setProjName').value.trim() || project.name,
        description: document.getElementById('setProjDesc').value.trim()
      });
      state.activeProject = updated;
      document.getElementById('activeProjectName').textContent = updated.name;
      UI.toast('Study details saved', 'success');
    };
    document.getElementById('btnResetAll').onclick = () => UI.confirmDialog({
      title: 'Reset all data?', message: 'This permanently deletes everything stored in this browser, including any real data you have entered. This cannot be undone.',
      confirmText: 'Reset everything',
      onConfirm: async () => { await DB.clearAll(); UI.toast('All data cleared', 'success'); location.reload(); }
    });

    Teachers.renderDemoFieldsEditor(document.getElementById('demoFieldsSection'), project.id);
  }

  // ---- Project switcher / research projects ----------------------------------
  async function openProjectSwitcher(forced) {
    const projects = await DB.getAll('projects');
    const overlay = UI.openModal(`
      <div class="modal-head"><h3>Research projects</h3>${forced ? '' : '<button class="icon-btn" data-act="close">✕</button>'}</div>
      <div class="modal-body">
        <div class="select-project-list">
          ${projects.map(p => `<div class="project-tile ${p.id === state.activeProjectId ? 'active' : ''}" data-id="${p.id}">
            <div class="p-name">${UI.escapeHtml(p.name)}</div>
            <div class="p-meta">${UI.escapeHtml(p.description || 'No description')}</div>
          </div>`).join('')}
        </div>
        <div style="margin-top:18px;border-top:1px solid var(--border);padding-top:16px;">
          <div class="field"><label>Create a new research project</label><input id="newProjName" placeholder="e.g. Project 2027 — STEM Confidence Study"></div>
          <button class="btn btn-outline btn-sm" id="btnCreateProject">+ Create project</button>
        </div>
      </div>
      ${forced ? '' : '<div class="modal-foot"><button class="btn btn-outline" data-act="close">Cancel</button></div>'}
    `, { wide: true, dismissable: !forced });
    if (!forced) overlay.querySelectorAll('[data-act="close"]').forEach(b => b.onclick = () => UI.closeModal(overlay));
    overlay.querySelectorAll('.project-tile').forEach(tile => tile.onclick = async () => {
      state.activeProjectId = tile.dataset.id;
      await DB.setSetting('activeProjectId', state.activeProjectId);
      UI.closeModal(overlay);
      showAdminScreen();
    });
    overlay.querySelector('#btnCreateProject').onclick = async () => {
      const name = overlay.querySelector('#newProjName').value.trim();
      if (!name) { UI.toast('Enter a study name', 'error'); return; }
      const p = await DB.insert('projects', { name, description: '', postTestEnabled: false });
      state.activeProjectId = p.id;
      await DB.setSetting('activeProjectId', p.id);
      UI.closeModal(overlay);
      UI.toast('New research project created', 'success');
      showAdminScreen();
    };
  }

  // ---- Boot -------------------------------------------------------------------
  async function init() {
    // Auth screen wiring
    document.getElementById('btnRoleAdmin').onclick = () => switchAuthRole('admin');
    document.getElementById('btnRoleTeacher').onclick = () => switchAuthRole('teacher');

    document.getElementById('btnAdminLogin').onclick = () => {
      const u = document.getElementById('adminUsername').value.trim();
      const p = document.getElementById('adminPassword').value;
      const res = AUTH.loginAdmin(u, p);
      const err = document.getElementById('adminLoginError');
      if (!res.ok) { err.textContent = res.error; err.classList.add('show'); return; }
      err.classList.remove('show');
      state.session = res.session;
      DB.getSetting('activeProjectId', null).then(pid => { state.activeProjectId = pid; showAdminScreen(); });
    };
    document.getElementById('adminPassword').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('btnAdminLogin').click(); });

    document.getElementById('btnTeacherLogin').onclick = async () => {
      const rid = document.getElementById('teacherRid').value.trim();
      const err = document.getElementById('teacherLoginError');
      const teacher = await Teachers.findByResearchId(rid);
      if (!teacher) { err.classList.add('show'); return; }
      err.classList.remove('show');
      const res = AUTH.loginTeacher(teacher.researchId);
      state.session = res.session;
      hideAllScreens();
      document.getElementById('screen-teacher').classList.remove('hidden');
      Assessment.enter(teacher);
    };
    document.getElementById('teacherRid').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('btnTeacherLogin').click(); });

    document.getElementById('btnTeacherNew').onclick = async () => {
      const projects = await DB.getAll('projects');
      const project = projects[0];
      if (!project) { UI.toast('No research project has been set up yet.', 'error'); return; }
      const schools = await Schools.list(project.id);
      const overlay = UI.openModal(`
        <div class="modal-head"><h3>Join as a new participant</h3><button class="icon-btn" data-act="close">✕</button></div>
        <div class="modal-body">
          <div class="field"><label>Your school</label>
            <select id="newTeacherSchool"><option value="">— Select your school —</option>${schools.map(s => `<option value="${s.id}">${UI.escapeHtml(s.name)}</option>`).join('')}</select>
          </div>
          <div class="privacy-note"><span>🔒</span><span>A new Research ID will be generated for you. Your name is only used for coordination and is never shown next to your responses.</span></div>
          <div class="field"><label>Full name</label><input id="newTeacherName" placeholder="Your name"></div>
        </div>
        <div class="modal-foot"><button class="btn btn-outline" data-act="close">Cancel</button><button class="btn btn-primary" data-act="join">Get my Research ID</button></div>
      `);
      overlay.querySelectorAll('[data-act="close"]').forEach(b => b.onclick = () => UI.closeModal(overlay));
      overlay.querySelector('[data-act="join"]').onclick = async () => {
        const name = document.getElementById('newTeacherName').value.trim();
        if (!name) { UI.toast('Please enter your name', 'error'); return; }
        const schoolId = document.getElementById('newTeacherSchool').value || null;
        const teacher = await Teachers.create({ name, schoolId, projectId: project.id, demographics: {} });
        UI.closeModal(overlay);
        UI.toast(`Your Research ID is ${teacher.researchId} — keep it to resume later.`, 'success');
        const res = AUTH.loginTeacher(teacher.researchId);
        state.session = res.session;
        hideAllScreens();
        document.getElementById('screen-teacher').classList.remove('hidden');
        Assessment.enter(teacher);
      };
    };

    document.getElementById('btnLogoutAdmin').onclick = () => { AUTH.logout(); state.session = null; showAuthScreen(); };
    document.getElementById('btnTeacherExit').onclick = () => UI.confirmDialog({
      title: 'Exit assessment?', message: 'Your progress is saved automatically. You can resume with your Research ID.', confirmText: 'Exit', danger: false,
      onConfirm: () => { AUTH.logout(); showAuthScreen(); }
    });
    document.getElementById('btnSwitchProject').onclick = () => openProjectSwitcher(false);
    document.getElementById('btnMenuToggle').onclick = () => document.getElementById('sidebar').classList.toggle('open');

    // Restore session if present
    const session = AUTH.getSession();
    if (session && session.role === 'teacher') {
      const teacher = await Teachers.findByResearchId(session.researchId);
      if (teacher) {
        state.session = session;
        hideAllScreens();
        document.getElementById('screen-teacher').classList.remove('hidden');
        Assessment.enter(teacher);
        return;
      }
    } else if (session && (session.role === 'admin' || session.role === 'superadmin')) {
      state.session = session;
      state.activeProjectId = await DB.getSetting('activeProjectId', null);
      showAdminScreen();
      return;
    }
    showAuthScreen();
  }

  function switchAuthRole(role) {
    document.getElementById('btnRoleAdmin').classList.toggle('active', role === 'admin');
    document.getElementById('btnRoleTeacher').classList.toggle('active', role === 'teacher');
    document.getElementById('adminLoginForm').classList.toggle('hidden', role !== 'admin');
    document.getElementById('teacherLoginForm').classList.toggle('hidden', role !== 'teacher');
  }

  document.addEventListener('DOMContentLoaded', init);

  return { state, setViewHeader, navigateTo, showAuthScreen, showAdminScreen };
})();
