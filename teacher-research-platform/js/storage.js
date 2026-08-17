/**
 * storage.js
 * -----------------------------------------------------------------------
 * Data access layer for the platform.
 *
 * Every function returns a Promise. The rest of the app never touches
 * localStorage or Supabase directly — this file is the ONLY place that
 * knows which backend is active, so nothing else in the app needs to
 * change when you switch modes.
 *
 * Two modes, auto-detected from js/supabase-config.js:
 *
 *  - CLOUD (Supabase configured): every read/write goes to a shared
 *    Postgres database. Any device with this app + the same project URL
 *    sees the same data. This is what you want for a real multi-device
 *    study — an admin on one computer, teachers on their own phones.
 *
 *  - LOCAL (nothing configured): falls back to localStorage, exactly as
 *    before. Data stays on this one device/browser only. Useful for
 *    quick local testing without setting anything up.
 *
 * See README.md for how to switch to CLOUD mode.
 * -----------------------------------------------------------------------
 */

const DB = (() => {
  const NS = 'trp_';

  const COLLECTIONS = [
    'projects', 'schools', 'teachers', 'questions', 'tests',
    'assignments', 'responses', 'learningModules', 'recoRules',
    'integrityEvents', 'demographicFields', 'admins', 'settings',
    'learningProgress'
  ];

  function uid(prefix) {
    return (prefix ? prefix + '_' : '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function nowISO() { return new Date().toISOString(); }

  const isCloudConfigured = !!(
    window.SUPABASE_URL && window.SUPABASE_ANON_KEY &&
    window.SUPABASE_URL.trim() && window.SUPABASE_ANON_KEY.trim() &&
    window.supabase && typeof window.supabase.createClient === 'function'
  );

  // =========================================================================
  // LOCAL MODE — localStorage, namespaced under trp_<collection>
  // =========================================================================
  const local = (() => {
    function read(collection) {
      try {
        const raw = localStorage.getItem(NS + collection);
        return raw ? JSON.parse(raw) : [];
      } catch (e) {
        console.error('DB read error', collection, e);
        return [];
      }
    }

    function write(collection, data) {
      try {
        localStorage.setItem(NS + collection, JSON.stringify(data));
        return true;
      } catch (e) {
        console.error('DB write error', collection, e);
        return false;
      }
    }

    function getAll(collection) { return Promise.resolve(read(collection)); }

    function getById(collection, id) {
      const rows = read(collection);
      return Promise.resolve(rows.find(r => r.id === id) || null);
    }

    function insert(collection, record) {
      const rows = read(collection);
      const rec = Object.assign({ id: uid(collection.slice(0, 3)), createdAt: nowISO(), updatedAt: nowISO() }, record);
      rows.push(rec);
      write(collection, rows);
      return Promise.resolve(rec);
    }

    function update(collection, id, patch) {
      const rows = read(collection);
      const idx = rows.findIndex(r => r.id === id);
      if (idx === -1) return Promise.resolve(null);
      rows[idx] = Object.assign({}, rows[idx], patch, { updatedAt: nowISO() });
      write(collection, rows);
      return Promise.resolve(rows[idx]);
    }

    function remove(collection, id) {
      const rows = read(collection);
      write(collection, rows.filter(r => r.id !== id));
      return Promise.resolve(true);
    }

    function replaceAll(collection, rows) { write(collection, rows); return Promise.resolve(rows); }
    function clearCollection(collection) { write(collection, []); return Promise.resolve(true); }

    function clearAll() {
      COLLECTIONS.forEach(c => localStorage.removeItem(NS + c));
      return Promise.resolve(true);
    }

    function getSetting(key, fallback) {
      const settings = read('settings')[0] || {};
      return Promise.resolve(key in settings ? settings[key] : fallback);
    }

    function setSetting(key, value) {
      const rows = read('settings');
      let settings = rows[0];
      if (!settings) { settings = { id: 'settings' }; rows.push(settings); }
      settings[key] = value;
      write('settings', rows);
      return Promise.resolve(value);
    }

    return { getAll, getById, insert, update, remove, replaceAll, clearCollection, clearAll, getSetting, setSetting };
  })();

  // =========================================================================
  // CLOUD MODE — Supabase (Postgres). Each row: { id text primary key, data jsonb }
  // Run supabase/schema.sql once in your Supabase project's SQL editor first.
  // =========================================================================
  const cloud = (() => {
    let client = null;
    function getClient() {
      if (!client) client = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);
      return client;
    }

    async function getAll(collection) {
      const { data, error } = await getClient().from(collection).select('data');
      if (error) { console.error('Supabase read error', collection, error); return []; }
      return data.map(row => row.data);
    }

    async function getById(collection, id) {
      const { data, error } = await getClient().from(collection).select('data').eq('id', id).maybeSingle();
      if (error || !data) return null;
      return data.data;
    }

    async function insert(collection, record) {
      const rec = Object.assign({ id: uid(collection.slice(0, 3)), createdAt: nowISO(), updatedAt: nowISO() }, record);
      const { error } = await getClient().from(collection).insert({ id: rec.id, data: rec });
      if (error) console.error('Supabase insert error', collection, error);
      return rec;
    }

    async function update(collection, id, patch) {
      const existing = await getById(collection, id);
      if (!existing) return null;
      const merged = Object.assign({}, existing, patch, { updatedAt: nowISO() });
      const { error } = await getClient().from(collection).update({ data: merged }).eq('id', id);
      if (error) { console.error('Supabase update error', collection, error); return null; }
      return merged;
    }

    async function remove(collection, id) {
      const { error } = await getClient().from(collection).delete().eq('id', id);
      if (error) console.error('Supabase delete error', collection, error);
      return !error;
    }

    async function replaceAll(collection, rows) {
      await getClient().from(collection).delete().not('id', 'is', null);
      if (rows.length) {
        const { error } = await getClient().from(collection).insert(rows.map(r => ({ id: r.id, data: r })));
        if (error) console.error('Supabase replaceAll error', collection, error);
      }
      return rows;
    }

    async function clearCollection(collection) {
      const { error } = await getClient().from(collection).delete().not('id', 'is', null);
      if (error) console.error('Supabase clear error', collection, error);
      return !error;
    }

    async function clearAll() {
      for (const c of COLLECTIONS) await clearCollection(c);
      return true;
    }

    async function getSetting(key, fallback) {
      const { data } = await getClient().from('settings').select('data').eq('id', 'settings').maybeSingle();
      const settings = (data && data.data) || {};
      return key in settings ? settings[key] : fallback;
    }

    async function setSetting(key, value) {
      const { data } = await getClient().from('settings').select('data').eq('id', 'settings').maybeSingle();
      const settings = (data && data.data) || { id: 'settings' };
      settings[key] = value;
      const { error } = await getClient().from('settings').upsert({ id: 'settings', data: settings });
      if (error) console.error('Supabase setSetting error', error);
      return value;
    }

    return { getAll, getById, insert, update, remove, replaceAll, clearCollection, clearAll, getSetting, setSetting };
  })();

  const impl = isCloudConfigured ? cloud : local;
  const mode = isCloudConfigured ? 'cloud' : 'local';

  if (isCloudConfigured) {
    console.info('[Meridian] Storage mode: CLOUD (Supabase) — data is shared across devices.');
  } else {
    console.info('[Meridian] Storage mode: LOCAL (this browser only). See README.md to enable cloud sync.');
  }

  return {
    NS, COLLECTIONS, uid, nowISO, mode,
    getAll: impl.getAll, getById: impl.getById, insert: impl.insert, update: impl.update,
    remove: impl.remove, replaceAll: impl.replaceAll, clearCollection: impl.clearCollection,
    clearAll: impl.clearAll, getSetting: impl.getSetting, setSetting: impl.setSetting
  };
})();
