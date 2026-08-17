/**
 * auth.js
 * -----------------------------------------------------------------------
 * Prototype-only authentication. In production this MUST move to a
 * secure backend (hashed credentials, sessions/JWT, server-side checks).
 * Here we only gate the UI and never store plaintext passwords in any
 * persisted collection — the demo admin credential lives in memory only.
 * -----------------------------------------------------------------------
 */

const AUTH = (() => {
  const SESSION_KEY = 'trp_session';

  // Demo credentials — not persisted anywhere, purely for prototype gating.
  const DEMO_ADMIN = { username: 'admin', password: 'research2026', role: 'admin', name: 'Dr. A. Sharma' };
  const DEMO_SUPER = { username: 'superadmin', password: 'super2026', role: 'superadmin', name: 'System Owner' };

  function getSession() {
    try { return JSON.parse(sessionStorage.getItem(SESSION_KEY)); } catch (e) { return null; }
  }

  function setSession(session) {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }

  function clearSession() {
    sessionStorage.removeItem(SESSION_KEY);
  }

  function loginAdmin(username, password) {
    const match = [DEMO_ADMIN, DEMO_SUPER].find(u => u.username === username && u.password === password);
    if (!match) return { ok: false, error: 'Incorrect username or password.' };
    setSession({ role: match.role, name: match.name, username: match.username });
    return { ok: true, session: getSession() };
  }

  function loginTeacher(researchId) {
    setSession({ role: 'teacher', researchId });
    return { ok: true, session: getSession() };
  }

  function logout() {
    clearSession();
  }

  return { getSession, setSession, clearSession, loginAdmin, loginTeacher, logout, DEMO_ADMIN, DEMO_SUPER };
})();
