/*
 * claude-shim.js — lets the page run outside claude.ai.
 *
 * On claude.ai the page gets its database from `window.claude.use("db")`.
 * This file provides the same small API, backed by:
 *   - data/places.json, data/categories.json, data/tours.json, data/rankings.json  (shared data, read-only)
 *   - localStorage                                              (each visitor's own plan, under data/users/...)
 *
 * To switch to a real backend later (e.g. Firebase Firestore), replace this file with
 * one that exposes the same methods: collection(path).limit(n).onSnapshot(next, error),
 * collection(path).doc(id), doc(path).get/set/update/delete.
 */
(function () {
  "use strict";
  if (window.claude && window.claude.use) return; // running on claude.ai: keep the real runtime

  var SHARED = { places: "data/places.json", categories: "data/categories.json", tours: "data/tours.json", rankings: "data/rankings.json" };
  var LOCAL_PREFIX = "hn-walk-eat-db:";
  var LOCAL_USER = "local";
  var cache = {};

  function err(code, message) { return { code: code, message: message }; }
  function load(col) {
    if (!cache[col]) {
      cache[col] = fetch(SHARED[col], { cache: "no-cache" })
        .then(function (r) { if (!r.ok) throw err("unavailable", col + ": HTTP " + r.status); return r.json(); })
        .catch(function (e) { cache[col] = null; throw (e && e.code) ? e : err("unavailable", String(e)); });
    }
    return cache[col];
  }
  function snapDoc(id, data) {
    return { id: id, exists: data !== undefined, data: function () { return data; }, metadata: { fromCache: false, hasPendingWrites: false } };
  }
  function querySnap(docs) {
    return { docs: docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false, hasPendingWrites: false },
      docChanges: function () { return docs.map(function (d, i) { return { type: "added", doc: d, oldIndex: -1, newIndex: i }; }); } };
  }
  function isUserPath(path) { return /^data\/users\//.test(path); }
  function readLocal(path) { try { var v = localStorage.getItem(LOCAL_PREFIX + path); return v ? JSON.parse(v) : undefined; } catch (e) { return undefined; } }
  function writeLocal(path, val) { try { if (val === undefined) localStorage.removeItem(LOCAL_PREFIX + path); else localStorage.setItem(LOCAL_PREFIX + path, JSON.stringify(val)); } catch (e) {} }
  function readOnly() { return Promise.reject(err("invalid_argument", "This copy of the site is read-only.")); }

  function doc(path) {
    var parts = path.split("/"), id = parts[parts.length - 1], col = parts.slice(0, -1).join("/");
    var ref = {
      id: id, path: path,
      get: function () {
        if (isUserPath(path)) return Promise.resolve(snapDoc(id, readLocal(path)));
        if (!SHARED[col]) return Promise.resolve(snapDoc(id, undefined));
        return load(col).then(function (all) { return snapDoc(id, all[id]); });
      },
      set: function (data) { if (!isUserPath(path)) return readOnly(); writeLocal(path, JSON.parse(JSON.stringify(data))); return Promise.resolve(); },
      update: function (data) {
        if (!isUserPath(path)) return readOnly();
        var cur = readLocal(path); if (cur === undefined) return Promise.reject(err("invalid_argument", "Document does not exist."));
        writeLocal(path, Object.assign(cur, JSON.parse(JSON.stringify(data)))); return Promise.resolve();
      },
      delete: function () { if (isUserPath(path)) writeLocal(path, undefined); else return readOnly(); return Promise.resolve(); },
      acquire: function () { return Promise.resolve({ acquired: true }); },
      onSnapshot: function (next, error) { var on = true; ref.get().then(function (s) { if (on) next(s); }, function (e) { if (on && error) error(e); }); return function () { on = false; }; },
      collection: function (sub) { return collection(path + "/" + sub); }
    };
    return ref;
  }

  function collection(path) {
    var q = {
      path: path,
      where: function () { return q; }, orderBy: function () { return q; }, limit: function () { return q; },
      get: function () {
        if (isUserPath(path + "/x")) { /* tài liệu riêng của người dùng, lưu trong trình duyệt */
          var out = [], pre = LOCAL_PREFIX + path + "/";
          try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(pre) === 0 && k.slice(pre.length).indexOf("/") < 0) { var id = k.slice(pre.length); out.push(snapDoc(id, readLocal(path + "/" + id))); } } } catch (e) {}
          return Promise.resolve(querySnap(out));
        }
        if (!SHARED[path]) return Promise.resolve(querySnap([]));
        return load(path).then(function (all) { return querySnap(Object.keys(all).map(function (id) { return snapDoc(id, all[id]); })); });
      },
      onSnapshot: function (next, error) { var on = true; q.get().then(function (s) { if (on) next(s); }, function (e) { if (on && error) error(e); }); return function () { on = false; }; },
      doc: function (id) { return doc(path + "/" + (id || Math.random().toString(36).slice(2))); },
      add: function (data) { var r = q.doc(); return r.set(data).then(function () { return r; }); }
    };
    return q;
  }

  var db = { doc: doc, collection: collection };
  var user = {
    id: function () { return Promise.resolve(LOCAL_USER); },
    me: function () { return Promise.resolve({ id: LOCAL_USER, name: "" }); },
    isOwner: function () { return Promise.resolve(false); },
    canEdit: function () { return Promise.resolve(false); },
    can: function () { return Promise.resolve(false); }, // shared data is read-only here
    profiles: function () { return Promise.resolve({}); }
  };

  window.claude = { use: function (name) { return Promise.resolve(name === "db" ? db : name === "user" ? user : null); } };
})();
