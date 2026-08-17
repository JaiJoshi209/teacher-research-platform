/**
 * integrity.js — Test Integrity / Suspicious Activity review.
 * Deliberately worded as "Suspicious Activity Detected" for manual
 * researcher review — never an automatic cheating verdict.
 */

const Integrity = (() => {

  function sevBadge(sev) {
    if (sev === 'HIGH') return UI.badge('High', 'danger');
    if (sev === 'MEDIUM') return UI.badge('Medium', 'warn');
    return UI.badge('Low', 'neutral');
  }
  function sevDotColor(sev) { return sev === 'HIGH' ? 'var(--danger)' : sev === 'MEDIUM' ? 'var(--warning)' : 'var(--text-400)'; }

  async function timelineModal(teacherId, teacherRid) {
    const events = (await DB.getAll('integrityEvents')).filter(e => e.teacherId === teacherId)
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    const overlay = UI.openModal(`
      <div class="modal-head"><h3>Activity timeline — <span class="rid">${UI.escapeHtml(teacherRid)}</span></h3><button class="icon-btn" data-act="close">✕</button></div>
      <div class="modal-body">
        <p style="font-size:12px;color:var(--text-500);margin-bottom:14px;">These are technical signals only. Please review context (e.g. connectivity issues, device switching) before drawing conclusions.</p>
        <div class="integrity-timeline">
          ${events.length ? events.map(e => `
            <div class="tl-item">
              <div class="tl-dot" style="background:${sevDotColor(e.severity)}"></div>
              <div>
                <div class="tl-event">${UI.escapeHtml(e.eventType)} ${sevBadge(e.severity)}</div>
                <div class="tl-meta">${e.testStage === 'pre' ? 'Pre-Test' : 'Post-Test'} · ${UI.fmtDate(e.timestamp)}</div>
              </div>
            </div>`).join('') : '<p style="font-size:13px;color:var(--text-500);">No events recorded.</p>'}
        </div>
      </div>
      <div class="modal-foot"><button class="btn btn-outline" data-act="close">Close</button></div>
    `, { wide: true });
    overlay.querySelectorAll('[data-act="close"]').forEach(b => b.onclick = () => UI.closeModal(overlay));
  }

  async function renderView(container) {
    App.setViewHeader('Test Integrity', 'Suspicious activity detected during tests, for manual research review.', '');
    const projectId = App.state.activeProjectId;
    const teachers = await Teachers.list(projectId);
    const teacherMap = Object.fromEntries(teachers.map(t => [t.id, t]));
    const schools = await Schools.list(projectId);
    const schoolMap = Object.fromEntries(schools.map(s => [s.id, s.name]));
    const tests = await Tests.list(projectId);
    const testMap = Object.fromEntries(tests.map(t => [t.id, t]));
    const events = (await DB.getAll('integrityEvents')).filter(e => e.projectId === projectId);

    const state = { school: '', severity: '', search: '' };

    async function draw() {
      let rows = events.filter(e => {
        const t = teacherMap[e.teacherId];
        if (!t) return false;
        if (state.school && t.schoolId !== state.school) return false;
        if (state.severity && e.severity !== state.severity) return false;
        if (state.search && !t.researchId.toLowerCase().includes(state.search)) return false;
        return true;
      }).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

      // group counts per teacher+test+eventType for a cleaner table
      const grouped = {};
      rows.forEach(e => {
        const key = e.teacherId + '|' + e.testId + '|' + e.eventType.replace(/\(\d+x\)/, '').trim();
        if (!grouped[key]) grouped[key] = { teacherId: e.teacherId, testId: e.testId, eventType: e.eventType.replace(/\(\d+x\)/, '').trim(), count: 0, severity: e.severity, latest: e.timestamp };
        grouped[key].count++;
        if (new Date(e.timestamp) > new Date(grouped[key].latest)) { grouped[key].latest = e.timestamp; grouped[key].severity = e.severity; }
      });
      const groupedRows = Object.values(grouped).sort((a, b) => new Date(b.latest) - new Date(a.latest));

      container.innerHTML = `
        <div class="table-toolbar">
          <div class="table-filters">
            <div class="search-input">
              <svg viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2"/><path d="M21 21l-4.3-4.3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
              <input type="text" id="fSearch" placeholder="Search Research ID…">
            </div>
            <select id="fSchool"><option value="">All schools</option>${schools.map(s => `<option value="${s.id}">${UI.escapeHtml(s.name)}</option>`).join('')}</select>
            <select id="fSeverity"><option value="">Any severity</option><option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option></select>
          </div>
          <div style="font-size:12px;color:var(--text-500);">${groupedRows.length} flag group(s)</div>
        </div>
        ${groupedRows.length ? `<div class="data-table-wrap"><table class="data-table">
          <thead><tr><th>Research ID</th><th>School</th><th>Test</th><th>Event</th><th>Count</th><th>Severity</th><th>Latest</th><th></th></tr></thead>
          <tbody>${groupedRows.map(g => {
            const t = teacherMap[g.teacherId];
            const test = testMap[g.testId];
            return `<tr data-tid="${g.teacherId}">
              <td data-label="Research ID"><span class="rid">${UI.escapeHtml(t.researchId)}</span></td>
              <td data-label="School">${UI.escapeHtml(schoolMap[t.schoolId] || 'Unassigned')}</td>
              <td data-label="Test">${test ? UI.escapeHtml(test.name) : '—'}</td>
              <td data-label="Event">⚠ ${UI.escapeHtml(g.eventType)}</td>
              <td data-label="Count">${g.count}</td>
              <td data-label="Severity">${sevBadge(g.severity)}</td>
              <td data-label="Time">${UI.fmtDate(g.latest)}</td>
              <td data-label="Actions"><button class="btn btn-outline btn-sm" data-act="view">View timeline</button></td>
            </tr>`;
          }).join('')}</tbody>
        </table></div>` : UI.emptyState(UI.ICONS.inbox, 'No suspicious activity recorded', 'Nothing has been flagged yet for the current filters.')}
      `;

      document.getElementById('fSearch').oninput = UI.debounce(e => { state.search = e.target.value.toLowerCase(); draw(); });
      document.getElementById('fSchool').onchange = e => { state.school = e.target.value; draw(); };
      document.getElementById('fSeverity').onchange = e => { state.severity = e.target.value; draw(); };

      container.querySelectorAll('[data-act="view"]').forEach(btn => {
        btn.onclick = () => {
          const tid = btn.closest('tr').dataset.tid;
          timelineModal(tid, teacherMap[tid].researchId);
        };
      });
    }
    await draw();
  }

  return { renderView, timelineModal };
})();
