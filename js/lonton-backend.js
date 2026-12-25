/*
 * LontonHanoi: nối trang với Firebase (đăng nhập Google + Firestore) khi có cấu hình
 * trong js/firebase-config.js. Không có cấu hình thì giữ nguyên chế độ chỉ xem của
 * js/claude-shim.js.
 *
 * Trang dùng cùng một giao diện claude.use("db") / claude.use("user") như trên claude.ai,
 * nên đường dẫn dữ liệu giống hệt:
 *   places, categories, tours (tour mẫu), rankings   dữ liệu chung: ai cũng đọc, chỉ admin ghi
 *   data/users/<uid>/state                          lịch trình, check list của từng người
 *   data/users/<uid>/t-...                          tour tùy chỉnh của từng người
 * Quyền thật sự được kiểm tra bởi firestore.rules; phần dưới chỉ để giao diện biết nên hiện nút nào.
 */
(function () {
  var CFG = window.LONTON_CONFIG || {};
  if (!CFG.firebase || !CFG.firebase.apiKey) return; // chế độ chỉ xem (claude-shim)

  var V = "10.14.1", BASE = "https://www.gstatic.com/firebasejs/" + V + "/";
  var ADMINS = (CFG.admins || []).map(function (x) { return String(x).trim().toLowerCase(); });

  function loadScript(src) {
    return new Promise(function (ok, bad) {
      var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = function () { bad(new Error("Không tải được " + src)); };
      document.head.appendChild(s);
    });
  }

  var ready = loadScript(BASE + "firebase-app-compat.js")
    .then(function () { return Promise.all([loadScript(BASE + "firebase-auth-compat.js"), loadScript(BASE + "firebase-firestore-compat.js")]); })
    .then(function () {
      var app = firebase.initializeApp(CFG.firebase);
      var auth = firebase.auth(), fs = firebase.firestore();
      return new Promise(function (ok) {
        var first = true;
        auth.onAuthStateChanged(function (u) {
          if (first) { first = false; ok({ app: app, auth: auth, fs: fs, user: u }); return; }
          location.reload(); // đăng nhập / đăng xuất: tải lại để trang đọc đúng dữ liệu của người đó
        });
        auth.getRedirectResult().catch(function (e) { showAuthError(e); });
      });
    });

  function isAdmin(u) { return !!(u && u.email && u.emailVerified && ADMINS.indexOf(u.email.toLowerCase()) >= 0); }

  /* Firestore báo "permission-denied"; trang hiểu mã "invalid_argument" là "không có quyền". */
  function mapErr(e) { if (e && (e.code === "permission-denied" || e.code === "unauthenticated")) { var x = new Error(e.message); x.code = "invalid_argument"; return x; } return e; }
  function wrapDoc(ref) {
    return {
      id: ref.id, path: ref.path,
      get: function () { return ref.get(); },
      set: function (d) { return ref.set(d).catch(function (e) { throw mapErr(e); }); },
      update: function (d) { return ref.update(d).catch(function (e) { throw mapErr(e); }); },
      delete: function () { return ref.delete().catch(function (e) { throw mapErr(e); }); },
      onSnapshot: function (n, er) { return ref.onSnapshot(n, er); },
      collection: function (sub) { return wrapCol(ref.collection(sub)); },
      acquire: function () { return Promise.resolve({ acquired: true }); }
    };
  }
  function wrapCol(q) {
    return {
      path: q.path,
      where: function (a, op, b) { return wrapCol(q.where(a, op === "eq" ? "==" : op, b)); },
      orderBy: function (f, d) { return wrapCol(q.orderBy(f, d)); },
      limit: function (n) { return wrapCol(q.limit(n)); },
      get: function () { return q.get(); },
      onSnapshot: function (n, er) { return q.onSnapshot(n, er); },
      doc: function (id) { return wrapDoc(id ? q.doc(id) : q.doc()); },
      add: function (d) { return q.add(d).catch(function (e) { throw mapErr(e); }); }
    };
  }

  window.claude = {
    use: function (name) {
      return ready.then(function (F) {
        if (name === "db") return { doc: function (p) { return wrapDoc(F.fs.doc(p)); }, collection: function (p) { return wrapCol(F.fs.collection(p)); } };
        if (name === "user") {
          var u = F.user, adm = isAdmin(u);
          return {
            id: function () { return Promise.resolve(u ? u.uid : null); },
            me: function () { return Promise.resolve({ id: u ? u.uid : null, name: u ? (u.displayName || "") : "" }); },
            isOwner: function () { return Promise.resolve(adm); },
            canEdit: function () { return Promise.resolve(adm); },
            can: function () { return Promise.resolve(adm); },
            profiles: function () { return Promise.resolve({}); }
          };
        }
        return null;
      }, function () { return null; });
    }
  };

  /* ---------- nút đăng nhập / đăng xuất và công cụ admin ---------- */
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function showAuthError(e) {
    if (!e || e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") return;
    var t = document.getElementById("toast");
    var msg = e.code === "auth/unauthorized-domain" ? "Tên miền này chưa được thêm vào Firebase (Authentication › Settings › Authorized domains)." : "Đăng nhập chưa được: " + (e.message || e.code);
    if (t) { t.textContent = msg; t.classList.add("show"); setTimeout(function () { t.classList.remove("show"); }, 5000); } else alert(msg);
  }
  function signIn() {
    var F = window.__lontonF; if (!F) return;
    var prov = new firebase.auth.GoogleAuthProvider(); prov.setCustomParameters({ prompt: "select_account" });
    F.auth.signInWithPopup(prov).catch(function (e) {
      if (e && (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment")) return F.auth.signInWithRedirect(prov);
      showAuthError(e);
    });
  }
  var G = '<svg viewBox="0 0 18 18" width="16" height="16" aria-hidden="true"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"/></svg>';
  function authBox(F) {
    var u = F.user, box = el("div", "lauth");
    if (!u) {
      box.innerHTML = '<button type="button" class="lauth-in">' + G + '<span>Đăng nhập bằng Google</span></button><small>Để lưu lịch trình và tour riêng của bạn</small>';
      box.querySelector("button").addEventListener("click", signIn);
    } else {
      var av = u.photoURL && /^https:\/\//.test(u.photoURL) ? '<img src="' + esc(u.photoURL) + '" alt="" referrerpolicy="no-referrer">' : '<span class="lauth-av">' + esc((u.displayName || u.email || "?").slice(0, 1).toUpperCase()) + "</span>";
      box.innerHTML = '<div class="lauth-me">' + av + '<div><b>' + esc(u.displayName || u.email) + "</b>" + (isAdmin(u) ? '<span class="lauth-adm">Quản trị viên</span>' : "<span>" + esc(u.email || "") + "</span>") + '</div></div><button type="button" class="lauth-out">Đăng xuất</button>';
      box.querySelector(".lauth-out").addEventListener("click", function () { F.auth.signOut(); });
    }
    return box;
  }
  function mount(F) {
    window.__lontonF = F;
    var css = el("style", null, ".lauth{display:flex;flex-direction:column;gap:6px;margin:4px 0 8px}.lauth small{font-size:12px;color:var(--muted,#6e6e78);padding:0 4px}" +
      ".lauth-in{display:flex;align-items:center;justify-content:center;gap:8px;border:1px solid var(--line,#ececef);background:#fff;border-radius:999px;padding:10px 14px;font:inherit;font-weight:600;cursor:pointer;color:var(--ink,#1b1b1f)}.lauth-in:hover{background:var(--off,#f4f4f6)}" +
      ".lauth-me{display:flex;align-items:center;gap:10px;padding:4px}.lauth-me img,.lauth-av{width:34px;height:34px;border-radius:50%;flex:0 0 auto;object-fit:cover;background:var(--off,#f4f4f6);display:flex;align-items:center;justify-content:center;font-weight:700}" +
      ".lauth-me div{display:flex;flex-direction:column;min-width:0}.lauth-me b{font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.lauth-me span{font-size:12px;color:var(--muted,#6e6e78);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      ".lauth-adm{color:var(--brand-ink,#b33a00)!important;font-weight:700}.lauth-out{align-self:flex-start;border:0;background:none;color:var(--muted,#6e6e78);font:inherit;font-size:13px;text-decoration:underline;cursor:pointer;padding:0 4px}" +
      ".brandbar .lauth{margin:0 0 0 auto;align-items:flex-end}.brandbar .lauth small{display:none}.brandbar .lauth-in{padding:7px 12px;font-size:13px}.brandbar .lauth-me div{display:none}.brandbar .lauth-out{display:none}.brandbar .lauth-me{cursor:pointer}" +
      "@media (max-width:980px){.top .lauth{display:none}}.brandbar .lauth-in span{display:none}.brandbar .lauth-in{width:36px;height:36px;padding:0}.brandbar .lauth{flex-direction:row}" +
      ".lseed{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:60;background:#1b1b1f;color:#fff;border-radius:16px;padding:12px 14px;display:flex;gap:10px;align-items:center;max-width:calc(100vw - 24px);font-size:14px;box-shadow:0 10px 30px rgba(0,0,0,.25)}.lseed button{border:0;border-radius:999px;padding:8px 14px;font:inherit;font-weight:600;cursor:pointer}");
    document.head.appendChild(css);
    var side = document.querySelector(".top .sbcreate");
    if (side) side.parentNode.insertBefore(authBox(F), side);
    var bb = document.querySelector(".brandbar");
    if (bb) { var b2 = authBox(F); bb.appendChild(b2); var me = b2.querySelector(".lauth-me"); if (me) me.addEventListener("click", function () { if (confirm("Đăng xuất khỏi " + (F.user.email || "tài khoản") + "?")) F.auth.signOut(); }); }
    if (isAdmin(F.user)) offerSeed(F);
  }
  /* Admin: nạp dữ liệu mẫu từ data/*.json khi Firestore còn trống */
  function offerSeed(F) {
    F.fs.collection("places").limit(1).get().then(function (s) {
      if (!s.empty) return;
      var bar = el("div", "lseed", '<span>Cơ sở dữ liệu Firestore đang trống.</span><button type="button" style="background:#F55200;color:#fff">Nạp dữ liệu mẫu</button><button type="button" style="background:#333;color:#fff">Để sau</button>');
      document.body.appendChild(bar);
      var bs = bar.querySelectorAll("button");
      bs[1].addEventListener("click", function () { bar.remove(); });
      bs[0].addEventListener("click", function () {
        bs[0].disabled = true; bs[0].textContent = "Đang nạp…";
        Promise.all(["places", "categories", "tours", "rankings"].map(function (c) {
          return fetch("data/" + c + ".json", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }).then(function (all) { return [c, all]; });
        })).then(function (cols) {
          var ops = []; cols.forEach(function (x) { Object.keys(x[1] || {}).forEach(function (id) { ops.push([x[0], id, x[1][id]]); }); });
          var chain = Promise.resolve(), done = 0;
          for (var i = 0; i < ops.length; i += 400) (function (part) {
            chain = chain.then(function () { var b = F.fs.batch(); part.forEach(function (o) { b.set(F.fs.collection(o[0]).doc(o[1]), o[2]); }); return b.commit().then(function () { done += part.length; bs[0].textContent = "Đã nạp " + done + "/" + ops.length; }); });
          })(ops.slice(i, i + 400));
          return chain.then(function () { location.reload(); });
        }).catch(function (e) { bs[0].disabled = false; bs[0].textContent = "Thử lại"; alert("Nạp chưa được: " + (e.message || e) + "\nKiểm tra firestore.rules đã có Gmail của bạn chưa."); });
      });
    }).catch(function () {});
  }
  ready.then(function (F) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { mount(F); }); else mount(F); }, function (e) {
    var s = document.getElementById("status"); if (s) { s.hidden = false; s.textContent = "Không kết nối được Firebase: " + (e.message || e); }
  });
})();
