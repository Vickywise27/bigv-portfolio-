/* Shared Supabase configuration and lightweight zero-dependency client */
window.BIGV_CONFIG = {
  supabaseUrl: "https://ubhpeosuwjqmrilrmxje.supabase.co",
  supabaseKey: "sb_publishable_toRguqWYORLVJwhi8hKBcg_qgP8AAkL",
  mediaBucket: "portfolio-media",
  docsBucket: "portfolio-docs",
  sessionKey: "bigv_sb_session"
};

window.SB = (function () {
  const cfg = window.BIGV_CONFIG;
  const url = cfg.supabaseUrl.replace(/\/$/, "");
  const key = cfg.supabaseKey;

  function readSession() {
    try {
      const raw = localStorage.getItem(cfg.sessionKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveSession(session) {
    try {
      if (session) localStorage.setItem(cfg.sessionKey, JSON.stringify(session));
      else localStorage.removeItem(cfg.sessionKey);
    } catch {}
  }

  function normalizeSession(data) {
    if (!data || !data.access_token) return null;
    const expiresAt = data.expires_at
      ? Number(data.expires_at)
      : Math.floor(Date.now() / 1000) + Number(data.expires_in || 3600);
    return {
      access_token: data.access_token,
      refresh_token: data.refresh_token || "",
      expires_at: expiresAt,
      user: data.user || null
    };
  }

  function headers(extra, token) {
    const h = Object.assign({ apikey: key }, extra || {});
    if (token) h.Authorization = "Bearer " + token;
    return h;
  }

  async function parseJson(res) {
    const txt = await res.text();
    if (!txt) return null;
    try {
      return JSON.parse(txt);
    } catch {
      return txt;
    }
  }

  async function extractError(res) {
    const body = await parseJson(res);
    if (body && typeof body === "object") {
      return body.msg || body.message || body.error_description || body.error || ("Request failed (" + res.status + ")");
    }
    return body || ("Request failed (" + res.status + ")");
  }

  async function refreshSession() {
    const cur = readSession();
    if (!cur || !cur.refresh_token) return null;
    const res = await fetch(url + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      headers: headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({ refresh_token: cur.refresh_token })
    });
    if (!res.ok) {
      saveSession(null);
      return null;
    }
    const next = normalizeSession(await parseJson(res));
    saveSession(next);
    return next;
  }

  async function getValidToken() {
    const cur = readSession();
    if (!cur) return null;
    const now = Math.floor(Date.now() / 1000);
    if (cur.expires_at && cur.expires_at - now < 60 && cur.refresh_token) {
      const next = await refreshSession();
      return next ? next.access_token : null;
    }
    return cur.access_token;
  }

  async function authedFetch(path, opts, useAuth) {
    const options = Object.assign({}, opts || {});
    let token = useAuth ? await getValidToken() : null;
    options.headers = headers(options.headers, token);
    let res = await fetch(url + path, options);
    if (res.status === 401 && useAuth && readSession()?.refresh_token) {
      const next = await refreshSession();
      if (next) {
        token = next.access_token;
        options.headers = headers((opts && opts.headers) || {}, token);
        res = await fetch(url + path, options);
      }
    }
    return res;
  }

  return {
    url,
    key,
    publicUrl(bucket, path) {
      const clean = String(path || "").split("/").map(encodeURIComponent).join("/");
      return url + "/storage/v1/object/public/" + encodeURIComponent(bucket) + "/" + clean;
    },
    async rest(path, opts = {}, useAuth = false) {
      const h = Object.assign({}, opts.headers || {});
      if (opts.body && typeof opts.body === "string" && !h["Content-Type"]) {
        h["Content-Type"] = "application/json";
      }
      const res = await authedFetch("/rest/v1/" + path.replace(/^\//, ""), Object.assign({}, opts, { headers: h }), useAuth);
      if (!res.ok) throw new Error(await extractError(res));
      return parseJson(res);
    },
    auth: {
      getSession: readSession,
      async signIn(email, password) {
        const res = await fetch(url + "/auth/v1/token?grant_type=password", {
          method: "POST",
          headers: headers({ "Content-Type": "application/json" }),
          body: JSON.stringify({ email, password })
        });
        if (!res.ok) throw new Error(await extractError(res));
        const session = normalizeSession(await parseJson(res));
        saveSession(session);
        return session;
      },
      async signUp(email, password) {
        const res = await fetch(url + "/auth/v1/signup", {
          method: "POST",
          headers: headers({ "Content-Type": "application/json" }),
          body: JSON.stringify({ email, password })
        });
        if (!res.ok) throw new Error(await extractError(res));
        const data = await parseJson(res);
        const session = normalizeSession(data);
        if (session) saveSession(session);
        return { session, user: data.user || (session && session.user) || null };
      },
      async getUser() {
        const token = await getValidToken();
        if (!token) return null;
        const res = await fetch(url + "/auth/v1/user", {
          headers: headers({}, token)
        });
        if (!res.ok) {
          if (res.status === 401) saveSession(null);
          return null;
        }
        return parseJson(res);
      },
      async signOut() {
        const cur = readSession();
        if (cur && cur.access_token) {
          try {
            await fetch(url + "/auth/v1/logout", {
              method: "POST",
              headers: headers({}, cur.access_token)
            });
          } catch {}
        }
        saveSession(null);
      },
      async isAdmin() {
        const user = await this.getUser();
        if (!user) return { ok: false, user: null };
        const rows = await window.SB.rest("admin_users?select=user_id,email&limit=1", {}, true);
        return { ok: Array.isArray(rows) && rows.length > 0, user };
      }
    },
    storage: {
      async upload(bucket, path, file, upsert = true) {
        const clean = String(path).split("/").map(encodeURIComponent).join("/");
        const res = await authedFetch(
          "/storage/v1/object/" + encodeURIComponent(bucket) + "/" + clean,
          {
            method: "POST",
            headers: {
              "Content-Type": file.type || "application/octet-stream",
              "x-upsert": upsert ? "true" : "false",
              "cache-control": "3600"
            },
            body: file
          },
          true
        );
        if (!res.ok) throw new Error(await extractError(res));
        return {
          path,
          publicUrl: window.SB.publicUrl(bucket, path)
        };
      },
      async remove(bucket, paths) {
        const list = (Array.isArray(paths) ? paths : [paths]).filter(Boolean);
        if (!list.length) return;
        const res = await authedFetch(
          "/storage/v1/object/" + encodeURIComponent(bucket),
          {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ prefixes: list })
          },
          true
        );
        if (!res.ok) throw new Error(await extractError(res));
      }
    }
  };
})();
