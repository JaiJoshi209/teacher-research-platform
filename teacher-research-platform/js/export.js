/**
 * export.js — Excel (.xlsx) export via SheetJS. Research IDs are the
 * join key everywhere; teacher names/emails are only included on the
 * "Teachers" sheet, which the export screen labels as identifiable.
 */

const ExportModule = (() => {

  function downloadWorkbook(sheets, filename) {
    const wb = XLSX.utils.book_new();
    sheets.forEach(({ name, rows }) => {
      const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 'No data': 'No records for this study yet' }]);
      XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
    });
    XLSX.writeFile(wb, filename);
  }

  async function teacherRows(projectId, schoolFilter) {
    const teachers = await Teachers.list(projectId);
    const schools = await Schools.list(projectId);
    const schoolMap = Object.fromEntries(schools.map(s => [s.id, s.name]));
    const fields = await Teachers.demoFields(projectId);
    return teachers.filter(t => !schoolFilter || t.schoolId === schoolFilter).map(t => {
      const row = {
        'Research ID': t.researchId,
        'School': schoolMap[t.schoolId] || 'Unassigned',
        'Name': t.name,
        'Email': t.email || ''
      };
      fields.forEach(f => row[f.label] = (t.demographics || {})[f.id] || '');
      row['Pre-Test Status'] = t.preStatus;
      row['Learning Status'] = t.learningStatus;
      row['Post-Test Status'] = t.postStatus;
      return row;
    });
  }

  async function responseRows(projectId, stage, schoolFilter) {
    const teachers = await Teachers.list(projectId);
    const teacherMap = Object.fromEntries(teachers.map(t => [t.id, t]));
    const tests = await Tests.list(projectId);
    const testMap = Object.fromEntries(tests.map(t => [t.id, t]));
    const questions = await Questions.list(projectId);
    const qMap = Object.fromEntries(questions.map(q => [q.id, q]));
    const responses = (await DB.getAll('responses')).filter(r => r.projectId === projectId && r.testStage === stage && r.status === 'submitted');

    const rows = [];
    responses.forEach(r => {
      const t = teacherMap[r.teacherId];
      if (!t) return;
      if (schoolFilter && t.schoolId !== schoolFilter) return;
      const test = testMap[r.testId];
      Object.entries(r.answers || {}).forEach(([qid, answer]) => {
        const q = qMap[qid];
        if (!q) return;
        rows.push({
          'Research ID': t.researchId,
          'Test': test ? test.name : '',
          'Question': q.text,
          'Category': q.category,
          'Answer': Array.isArray(answer) ? answer.join('; ') : answer,
          'Score (0-100)': q.scoringEnabled ? (r.categoryScores && r.categoryScores[q.category] !== undefined ? Math.round(r.categoryScores[q.category]) : '') : 'unscored',
          'Overall Score': Math.round(r.overallScore),
          'Timestamp': r.submittedAt
        });
      });
    });
    return rows;
  }

  async function learningRows(projectId, schoolFilter) {
    const teachers = await Teachers.list(projectId);
    const teacherMap = Object.fromEntries(teachers.map(t => [t.id, t]));
    const modules = await Learning.list(projectId);
    const moduleMap = Object.fromEntries(modules.map(m => [m.id, m]));
    const progress = await DB.getAll('learningProgress');
    return progress.filter(p => teacherMap[p.teacherId] && moduleMap[p.moduleId] && teacherMap[p.teacherId].projectId === projectId)
      .filter(p => !schoolFilter || teacherMap[p.teacherId].schoolId === schoolFilter)
      .map(p => ({
        'Research ID': teacherMap[p.teacherId].researchId,
        'Module': moduleMap[p.moduleId].title,
        'Started': p.started ? 'Yes' : 'No',
        'Completed': p.completed ? 'Yes' : 'No',
        'Completion Date': p.completedAt || ''
      }));
  }

  async function integrityRows(projectId, schoolFilter) {
    const teachers = await Teachers.list(projectId);
    const teacherMap = Object.fromEntries(teachers.map(t => [t.id, t]));
    const tests = await Tests.list(projectId);
    const testMap = Object.fromEntries(tests.map(t => [t.id, t]));
    const events = (await DB.getAll('integrityEvents')).filter(e => e.projectId === projectId);
    return events.filter(e => teacherMap[e.teacherId] && (!schoolFilter || teacherMap[e.teacherId].schoolId === schoolFilter))
      .map(e => ({
        'Research ID': teacherMap[e.teacherId].researchId,
        'Test': testMap[e.testId] ? testMap[e.testId].name : '',
        'Event': e.eventType,
        'Severity': e.severity,
        'Timestamp': e.timestamp
      }));
  }

  async function summaryRows(projectId) {
    const schools = await Schools.list(projectId);
    return Promise.all(schools.map(async s => {
      const st = await Schools.statsFor(s.id);
      const improvement = (st.avgPre !== null && st.avgPost !== null) ? Math.round(st.avgPost - st.avgPre) : '';
      return {
        'School': s.name,
        'Teachers': st.teacherCount,
        'Pre Average': st.avgPre !== null ? Math.round(st.avgPre) : '',
        'Post Average': st.avgPost !== null ? Math.round(st.avgPost) : '',
        'Improvement (pts)': improvement
      };
    }));
  }

  async function renderView(container) {
    App.setViewHeader('Data Export', 'Download research data as Excel workbooks. Filter by school before exporting if needed.', '');
    const projectId = App.state.activeProjectId;
    const schools = await Schools.list(projectId);

    container.innerHTML = `
      <div class="card card-pad" style="margin-bottom:18px;">
        <div class="field" style="max-width:280px;margin-bottom:0;">
          <label>Filter by school (optional)</label>
          <select id="exSchoolFilter"><option value="">All schools</option>${schools.map(s => `<option value="${s.id}">${UI.escapeHtml(s.name)}</option>`).join('')}</select>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px;">
        ${exportCard('exTeachers', 'Export Teachers', 'Research IDs with school and demographics.')}
        ${exportCard('exResponsesAll', 'Export Responses', 'All Pre + Post responses, one row per answer.')}
        ${exportCard('exPre', 'Export Pre-Test', 'Pre-Test responses only.')}
        ${exportCard('exPost', 'Export Post-Test', 'Post-Test responses only.')}
        ${exportCard('exLearning', 'Export Learning Progress', 'Module start/completion per teacher.')}
        ${exportCard('exIntegrity', 'Export Integrity Logs', 'All suspicious-activity events.')}
        ${exportCard('exFull', 'Export Complete Research Dataset', 'Every sheet in one workbook.', true)}
      </div>
    `;

    const proj = App.state.activeProject;
    const stamp = new Date().toISOString().slice(0, 10);
    const fname = (suffix) => `${proj.name.replace(/[^a-z0-9]+/gi, '_')}_${suffix}_${stamp}.xlsx`;
    const getSchoolFilter = () => document.getElementById('exSchoolFilter').value || null;

    document.getElementById('exTeachers').onclick = async () => downloadWorkbook([{ name: 'Teachers', rows: await teacherRows(projectId, getSchoolFilter()) }], fname('Teachers'));
    document.getElementById('exResponsesAll').onclick = async () => downloadWorkbook([
      { name: 'Pre-Test Responses', rows: await responseRows(projectId, 'pre', getSchoolFilter()) },
      { name: 'Post-Test Responses', rows: await responseRows(projectId, 'post', getSchoolFilter()) }
    ], fname('Responses'));
    document.getElementById('exPre').onclick = async () => downloadWorkbook([{ name: 'Pre-Test Responses', rows: await responseRows(projectId, 'pre', getSchoolFilter()) }], fname('PreTest'));
    document.getElementById('exPost').onclick = async () => downloadWorkbook([{ name: 'Post-Test Responses', rows: await responseRows(projectId, 'post', getSchoolFilter()) }], fname('PostTest'));
    document.getElementById('exLearning').onclick = async () => downloadWorkbook([{ name: 'Learning', rows: await learningRows(projectId, getSchoolFilter()) }], fname('Learning'));
    document.getElementById('exIntegrity').onclick = async () => downloadWorkbook([{ name: 'Integrity', rows: await integrityRows(projectId, getSchoolFilter()) }], fname('Integrity'));
    document.getElementById('exFull').onclick = async () => {
      const sf = getSchoolFilter();
      downloadWorkbook([
        { name: 'Teachers', rows: await teacherRows(projectId, sf) },
        { name: 'Pre-Test Responses', rows: await responseRows(projectId, 'pre', sf) },
        { name: 'Post-Test Responses', rows: await responseRows(projectId, 'post', sf) },
        { name: 'Learning', rows: await learningRows(projectId, sf) },
        { name: 'Integrity', rows: await integrityRows(projectId, sf) },
        { name: 'Summary', rows: await summaryRows(projectId) }
      ], fname('Complete_Dataset'));
      UI.toast('Complete research dataset exported', 'success');
    };
  }

  function exportCard(id, title, sub, featured) {
    return `<div class="card card-pad" style="display:flex;flex-direction:column;gap:10px;${featured ? 'border-color:var(--signal);' : ''}">
      <div>
        <div style="font-weight:700;font-size:13.5px;">${title}</div>
        <div style="font-size:12px;color:var(--text-500);margin-top:4px;">${sub}</div>
      </div>
      <button class="btn ${featured ? 'btn-signal' : 'btn-outline'} btn-sm" id="${id}">Download .xlsx</button>
    </div>`;
  }

  return { renderView, downloadWorkbook, teacherRows, responseRows, learningRows, integrityRows, summaryRows };
})();
