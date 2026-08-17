/**
 * analytics.js — Research Analytics + Pre vs Post comparison views.
 * All charts are built from aggregated Research IDs / scores only —
 * never from names or raw demographic identity.
 */

const Analytics = (() => {

  const chartRegistry = {};
  function renderChart(canvasId, config) {
    const el = document.getElementById(canvasId);
    if (!el) return;
    if (chartRegistry[canvasId]) chartRegistry[canvasId].destroy();
    chartRegistry[canvasId] = new Chart(el.getContext('2d'), config);
  }

  const PALETTE = ['#0EA5A5', '#3B5BDB', '#9256E5', '#E8912D', '#1BA672', '#E5484D', '#4A5CB8'];

  function avg(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0; }

  async function computeCore(projectId) {
    const schools = await Schools.list(projectId);
    const teachers = await Teachers.list(projectId);
    const responses = (await DB.getAll('responses')).filter(r => r.projectId === projectId && r.status === 'submitted');
    const progress = await DB.getAll('learningProgress');
    const modules = await Learning.list(projectId);
    const pre = responses.filter(r => r.testStage === 'pre');
    const post = responses.filter(r => r.testStage === 'post');
    return { schools, teachers, responses, pre, post, progress, modules };
  }

  async function renderView(container) {
    App.setViewHeader('Analytics', 'Aggregate performance across the whole study — by category, school and group.', '');
    const projectId = App.state.activeProjectId;
    const { schools, teachers, pre, post, progress, modules } = await computeCore(projectId);

    // Teachers by school
    const bySchool = schools.map(s => teachers.filter(t => t.schoolId === s.id).length);
    // Avg score by school (pre)
    const avgPreBySchool = schools.map(s => {
      const ids = teachers.filter(t => t.schoolId === s.id).map(t => t.id);
      return avg(pre.filter(r => ids.includes(r.teacherId)).map(r => r.overallScore));
    });
    const avgPostBySchool = schools.map(s => {
      const ids = teachers.filter(t => t.schoolId === s.id).map(t => t.id);
      const scores = post.filter(r => ids.includes(r.teacherId)).map(r => r.overallScore);
      return scores.length ? avg(scores) : null;
    });

    // Category performance (pre)
    const categories = Questions.CATEGORIES;
    const catAvg = categories.map(cat => {
      const vals = pre.map(r => r.categoryScores && r.categoryScores[cat]).filter(v => v !== undefined && v !== null);
      return vals.length ? avg(vals) : null;
    });

    // Completion funnel
    const completion = {
      pre: teachers.filter(t => t.preStatus === 'completed').length,
      learning: teachers.filter(t => t.learningStatus === 'completed').length,
      post: teachers.filter(t => t.postStatus === 'completed').length
    };

    // Module completion
    const moduleCompletion = modules.map(m => progress.filter(p => p.moduleId === m.id && p.completed).length);

    container.innerHTML = `
      <div class="chart-grid">
        <div class="card card-pad chart-card">
          <h3>Teachers by school</h3><div class="chart-sub">Participation across the study</div>
          <canvas id="chSchoolTeachers"></canvas>
        </div>
        <div class="card card-pad chart-card">
          <h3>Assessment funnel</h3><div class="chart-sub">Teachers who reached each stage</div>
          <canvas id="chFunnel"></canvas>
        </div>
      </div>
      <div class="chart-grid">
        <div class="card card-pad chart-card">
          <h3>Average score by school</h3><div class="chart-sub">Pre-Test vs Post-Test where available</div>
          <canvas id="chSchoolScores"></canvas>
        </div>
        <div class="card card-pad chart-card">
          <h3>Category performance</h3><div class="chart-sub">Average Pre-Test score per category</div>
          <canvas id="chCategory"></canvas>
        </div>
      </div>
      <div class="chart-grid">
        <div class="card card-pad chart-card">
          <h3>Learning module completion</h3><div class="chart-sub">Teachers who marked each module complete</div>
          <canvas id="chModules"></canvas>
        </div>
        <div class="card card-pad chart-card">
          <h3>Attitude / Perspective distribution</h3><div class="chart-sub">Spread of Pre-Test scores</div>
          <canvas id="chDistribution"></canvas>
        </div>
      </div>
    `;

    renderChart('chSchoolTeachers', {
      type: 'bar',
      data: { labels: schools.map(s => s.name), datasets: [{ label: 'Teachers', data: bySchool, backgroundColor: PALETTE[1], borderRadius: 6 }] },
      options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
    });

    renderChart('chFunnel', {
      type: 'bar',
      data: { labels: ['Pre-Test', 'Learning', 'Post-Test'], datasets: [{ label: 'Completed', data: [completion.pre, completion.learning, completion.post], backgroundColor: [PALETTE[0], PALETTE[2], PALETTE[3]], borderRadius: 6 }] },
      options: { indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, max: teachers.length || 1 } } }
    });

    renderChart('chSchoolScores', {
      type: 'bar',
      data: {
        labels: schools.map(s => s.name),
        datasets: [
          { label: 'Pre-Test %', data: avgPreBySchool.map(v => Math.round(v)), backgroundColor: PALETTE[1], borderRadius: 6 },
          { label: 'Post-Test %', data: avgPostBySchool.map(v => v === null ? null : Math.round(v)), backgroundColor: PALETTE[0], borderRadius: 6 }
        ]
      },
      options: { scales: { y: { beginAtZero: true, max: 100 } } }
    });

    renderChart('chCategory', {
      type: 'radar',
      data: { labels: categories, datasets: [{ label: 'Avg Pre-Test %', data: catAvg.map(v => v === null ? 0 : Math.round(v)), backgroundColor: 'rgba(14,165,165,0.18)', borderColor: PALETTE[0], pointBackgroundColor: PALETTE[0] }] },
      options: { scales: { r: { min: 0, max: 100, ticks: { stepSize: 25 } } } }
    });

    renderChart('chModules', {
      type: 'bar',
      data: { labels: modules.map(m => m.title.length > 18 ? m.title.slice(0, 18) + '…' : m.title), datasets: [{ label: 'Completed by', data: moduleCompletion, backgroundColor: PALETTE[4], borderRadius: 6 }] },
      options: { indexAxis: 'y', plugins: { legend: { display: false } } }
    });

    const scoreBuckets = [0, 0, 0, 0, 0]; // <20,20-40,40-60,60-80,80-100
    pre.forEach(r => {
      const s = r.overallScore;
      const idx = Math.min(4, Math.floor(s / 20));
      scoreBuckets[idx]++;
    });
    renderChart('chDistribution', {
      type: 'doughnut',
      data: { labels: ['0–20%', '20–40%', '40–60%', '60–80%', '80–100%'], datasets: [{ data: scoreBuckets, backgroundColor: PALETTE }] },
      options: { plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 11 } } } } }
    });
  }

  // ---- Pre vs Post ----------------------------------------------------------
  async function renderPrePostView(container) {
    App.setViewHeader('Pre vs Post', 'Improvement between Pre-Test and Post-Test, where a Post-Test exists.', '');
    const projectId = App.state.activeProjectId;
    const { schools, teachers, pre, post } = await computeCore(projectId);

    if (!post.length) {
      container.innerHTML = UI.emptyState(UI.ICONS.inbox, 'No Post-Test data yet',
        'Enable and publish a Post-Test from the Tests page, and results will appear here once teachers complete it.');
      return;
    }

    const pairs = teachers.map(t => {
      const preR = pre.find(r => r.teacherId === t.id);
      const postR = post.find(r => r.teacherId === t.id);
      if (!preR || !postR) return null;
      return { teacher: t, pre: preR.overallScore, post: postR.overallScore, improvement: postR.overallScore - preR.overallScore };
    }).filter(Boolean);

    const overallAvgPre = avg(pairs.map(p => p.pre));
    const overallAvgPost = avg(pairs.map(p => p.post));
    const overallImprovement = overallAvgPost - overallAvgPre;

    const bySchool = schools.map(s => {
      const rows = pairs.filter(p => p.teacher.schoolId === s.id);
      return { name: s.name, pre: avg(rows.map(r => r.pre)), post: avg(rows.map(r => r.post)), n: rows.length };
    }).filter(r => r.n > 0);

    container.innerHTML = `
      <div class="stat-grid" style="grid-template-columns:repeat(3,1fr);">
        <div class="stat-card"><div class="stat-label">Avg Pre-Test</div><div class="stat-value">${UI.fmtPct(overallAvgPre)}</div></div>
        <div class="stat-card accent-success"><div class="stat-label">Avg Post-Test</div><div class="stat-value">${UI.fmtPct(overallAvgPost)}</div></div>
        <div class="stat-card accent-warn"><div class="stat-label">Avg Improvement</div><div class="stat-value">${overallImprovement >= 0 ? '+' : ''}${Math.round(overallImprovement)} pts</div></div>
      </div>

      <div class="chart-grid">
        <div class="card card-pad chart-card">
          <h3>Improvement by school</h3><div class="chart-sub">Average Pre vs Post score</div>
          <canvas id="chPPSchool"></canvas>
        </div>
        <div class="card card-pad chart-card">
          <h3>Individual improvement</h3><div class="chart-sub">Percentage-point change per Research ID</div>
          <canvas id="chPPIndividual"></canvas>
        </div>
      </div>

      <div class="section-block">
        <div class="section-block-head"><h3>By Research ID</h3></div>
        <div class="data-table-wrap"><table class="data-table">
          <thead><tr><th>Research ID</th><th>School</th><th>Pre-Test</th><th>Post-Test</th><th>Improvement</th></tr></thead>
          <tbody>${pairs.map(p => {
            const schoolName = (schools.find(s => s.id === p.teacher.schoolId) || {}).name || 'Unassigned';
            return `<tr>
              <td data-label="Research ID"><span class="rid">${UI.escapeHtml(p.teacher.researchId)}</span></td>
              <td data-label="School">${UI.escapeHtml(schoolName)}</td>
              <td data-label="Pre-Test">${Math.round(p.pre)}%</td>
              <td data-label="Post-Test">${Math.round(p.post)}%</td>
              <td data-label="Improvement">${UI.badge((p.improvement >= 0 ? '+' : '') + Math.round(p.improvement) + ' pts', p.improvement >= 0 ? 'success' : 'danger')}</td>
            </tr>`;
          }).join('')}</tbody>
        </table></div>
      </div>
    `;

    renderChart('chPPSchool', {
      type: 'bar',
      data: { labels: bySchool.map(s => s.name), datasets: [
        { label: 'Pre-Test %', data: bySchool.map(s => Math.round(s.pre)), backgroundColor: '#3B5BDB', borderRadius: 6 },
        { label: 'Post-Test %', data: bySchool.map(s => Math.round(s.post)), backgroundColor: '#0EA5A5', borderRadius: 6 }
      ]},
      options: { scales: { y: { beginAtZero: true, max: 100 } } }
    });

    renderChart('chPPIndividual', {
      type: 'bar',
      data: { labels: pairs.map(p => p.teacher.researchId), datasets: [{ label: 'Improvement (pts)', data: pairs.map(p => Math.round(p.improvement)), backgroundColor: pairs.map(p => p.improvement >= 0 ? '#1BA672' : '#E5484D'), borderRadius: 6 }] },
      options: { plugins: { legend: { display: false } } }
    });
  }

  return { renderView, renderPrePostView, computeCore, avg, renderChart };
})();
