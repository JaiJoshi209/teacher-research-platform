/**
 * dashboard.js — Admin dashboard overview: stat cards + top-level charts.
 */

const Dashboard = (() => {

  async function refreshSidebarCounts() {
    const projectId = App.state.activeProjectId;
    if (!projectId) return;
    const events = (await DB.getAll('integrityEvents')).filter(e => e.projectId === projectId);
    const badge = document.querySelector('.nav-item[data-view="integrity"] .badge-count');
    const navItem = document.querySelector('.nav-item[data-view="integrity"]');
    if (badge) {
      if (events.length) { badge.textContent = events.length; badge.classList.remove('hidden'); navItem.classList.add('flag-active'); }
      else { badge.classList.add('hidden'); navItem.classList.remove('flag-active'); }
    }
  }

  async function renderView(container) {
    App.setViewHeader('Dashboard', 'Overview of ' + (App.state.activeProject ? App.state.activeProject.name : 'the current study') + '.', '');
    const projectId = App.state.activeProjectId;
    const { schools, teachers, pre, post, modules } = await Analytics.computeCore(projectId);
    const events = (await DB.getAll('integrityEvents')).filter(e => e.projectId === projectId);

    const avgPre = Analytics.avg(pre.map(r => r.overallScore));
    const avgPost = post.length ? Analytics.avg(post.map(r => r.overallScore)) : null;
    const improvement = avgPost !== null ? avgPost - avgPre : null;

    container.innerHTML = `
      <div class="stat-grid">
        <div class="stat-card"><div class="stat-label">Total schools</div><div class="stat-value">${schools.length}</div></div>
        <div class="stat-card"><div class="stat-label">Total teachers</div><div class="stat-value">${teachers.length}</div></div>
        <div class="stat-card accent-success"><div class="stat-label">Pre-Tests completed</div><div class="stat-value">${teachers.filter(t => t.preStatus === 'completed').length}<span style="font-size:14px;color:var(--text-400);"> / ${teachers.length}</span></div></div>
        <div class="stat-card accent-navy"><div class="stat-label">Post-Tests completed</div><div class="stat-value">${teachers.filter(t => t.postStatus === 'completed').length}<span style="font-size:14px;color:var(--text-400);"> / ${teachers.length}</span></div></div>
        <div class="stat-card"><div class="stat-label">Average Pre-Test</div><div class="stat-value">${UI.fmtPct(avgPre)}</div></div>
        <div class="stat-card accent-success"><div class="stat-label">Average Post-Test</div><div class="stat-value">${avgPost !== null ? UI.fmtPct(avgPost) : '—'}</div></div>
        <div class="stat-card accent-warn"><div class="stat-label">Average improvement</div><div class="stat-value">${improvement !== null ? (improvement >= 0 ? '+' : '') + Math.round(improvement) + ' pts' : '—'}</div></div>
        <div class="stat-card ${events.length ? 'accent-warn' : ''}"><div class="stat-label">Integrity flags</div><div class="stat-value">${events.length}</div></div>
      </div>

      <div class="chart-grid">
        <div class="card card-pad chart-card">
          <h3>Teachers by school</h3><div class="chart-sub">Distribution across participating schools</div>
          <canvas id="dChSchools"></canvas>
        </div>
        <div class="card card-pad chart-card">
          <h3>Test completion</h3><div class="chart-sub">Pre-Test vs Post-Test progress</div>
          <canvas id="dChCompletion"></canvas>
        </div>
      </div>

      <div class="section-block">
        <div class="section-block-head"><h3>Quick actions</h3></div>
        <div style="display:flex;gap:12px;flex-wrap:wrap;">
          <button class="btn btn-outline btn-sm" data-nav="schools">+ Add school</button>
          <button class="btn btn-outline btn-sm" data-nav="teachers">+ Add teacher</button>
          <button class="btn btn-outline btn-sm" data-nav="questions">+ Create question</button>
          <button class="btn btn-outline btn-sm" data-nav="tests">Build a test</button>
          <button class="btn btn-outline btn-sm" data-nav="export">Export data</button>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => App.navigateTo(b.dataset.nav));

    Analytics.renderChart('dChSchools', {
      type: 'doughnut',
      data: { labels: schools.map(s => s.name), datasets: [{ data: schools.map(s => teachers.filter(t => t.schoolId === s.id).length), backgroundColor: ['#0EA5A5', '#3B5BDB', '#9256E5', '#E8912D', '#1BA672', '#E5484D', '#4A5CB8', '#666E8C'] }] },
      options: { plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 11 } } } } }
    });

    Analytics.renderChart('dChCompletion', {
      type: 'bar',
      data: {
        labels: ['Pre-Test', 'Post-Test'],
        datasets: [
          { label: 'Completed', data: [teachers.filter(t => t.preStatus === 'completed').length, teachers.filter(t => t.postStatus === 'completed').length], backgroundColor: '#0EA5A5', borderRadius: 6 },
          { label: 'Remaining', data: [teachers.length - teachers.filter(t => t.preStatus === 'completed').length, teachers.length - teachers.filter(t => t.postStatus === 'completed').length], backgroundColor: '#E4E7F0', borderRadius: 6 }
        ]
      },
      options: { scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } } }
    });
  }

  return { renderView, refreshSidebarCounts };
})();
