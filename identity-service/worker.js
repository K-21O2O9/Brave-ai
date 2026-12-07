import clientBundle from "./client.bundle.js";
import dashboardHtml from "./dashboard.bundle.js";
import resetHtml from "./reset.bundle.js";
import adminHtml from "./admin.bundle.js";

const SESSION_TTL = 30 * 24 * 60 * 60;
const VERIFY_TTL = 30 * 60;
const RESET_TTL = 30 * 60;
const FILE_TTL = 7 * 24 * 60 * 60;
const USER_QUOTA = 50 * 1024 * 1024;
const ADMIN_EMAIL = "k210209.studios@gmail.com";
const DEFAULT_PLATFORM_CAPACITY = 400 * 1024 * 1024;
// D1 limits each BLOB/row to 2,000,000 bytes. Keep each stored chunk safely below it.
const D1_CHUNK_SIZE = 1_500_000;
const MAX_UPLOAD = USER_QUOTA;
const PASSWORD_ITERATIONS = 310000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const ALLOWED_ORIGINS = new Set([
  "https://k2-x.onrender.com",
  "https://docu-blend-studio.onrender.com",
  "https://k2x-identity.k210209identity.workers.dev",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
]);

const MIME_BY_EXTENSION = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  json: "application/json",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif"
};
const ALLOWED_EXTENSIONS = new Set(Object.keys(MIME_BY_EXTENSION));

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}
function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function base64UrlToBytes(value) {
  const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}
async function sha256(value) {
  return bytesToBase64Url(await crypto.subtle.digest("SHA-256", encoder.encode(String(value))));
}
function randomToken(bytes = 32) {
  const value = new Uint8Array(bytes);
  crypto.getRandomValues(value);
  return bytesToBase64Url(value);
}
function safeEqual(left, right) {
  const a = encoder.encode(String(left));
  const b = encoder.encode(String(right));
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}
async function hashPassword(password) {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: PASSWORD_ITERATIONS, hash: "SHA-256" },
    key,
    256
  );
  return "pbkdf2$" + PASSWORD_ITERATIONS + "$" + bytesToBase64Url(salt) + "$" + bytesToBase64Url(bits);
}
async function verifyPassword(password, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 100000 || iterations > 1000000) return false;
  try {
    const salt = base64UrlToBytes(parts[2]);
    const expected = base64UrlToBytes(parts[3]);
    const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
      key,
      expected.byteLength * 8
    );
    return safeEqual(bytesToBase64Url(bits), parts[3]);
  } catch {
    return false;
  }
}
function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}
function validEmail(value) {
  return value.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}
async function readBodyLimited(request, maximum) {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maximum) {
        await reader.cancel("Upload exceeds configured limit").catch(() => {});
        throw new Error("UPLOAD_TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}
function cleanFileName(value) {
  const name = String(value || "file").replace(/[\\/\u0000-\u001f\u007f]/g, "_").trim();
  return name.slice(0, 180) || "file";
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
function originAllowed(origin, env) {
  if (!origin) return true;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  const configured = String(env.APP_ORIGINS || "").split(",").map((item) => item.trim()).filter(Boolean);
  return configured.includes(origin);
}
function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const headers = {
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Authorization,Content-Type,X-App-ID,X-File-Name",
    "Access-Control-Expose-Headers": "Content-Disposition,Content-Length",
    "Access-Control-Max-Age": "86400"
  };
  if (origin && originAllowed(origin, env)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}
function json(request, env, data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders(request, env),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      ...extra
    }
  });
}
function html(content, status = 200) {
  return new Response(content, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
    }
  });
}
function serviceState(env) {
  const database = Boolean(env.DB);
  const files = database;
  return {
    identity: database ? "operational" : "unavailable",
    fileStorage: files ? "operational" : "setup-required",
    emailDelivery: "disabled",
    overall: database && files ? "operational" : "setup-required"
  };
}
async function rateLimit(request, env, action, maximum, windowSeconds) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const key = action + ":" + (await sha256(ip));
  const now = nowSeconds();
  const reset = now + windowSeconds;
  const row = await env.DB.prepare(
    "INSERT INTO rate_limits(rate_key,hit_count,reset_at) VALUES(?,?,?) " +
    "ON CONFLICT(rate_key) DO UPDATE SET " +
    "hit_count=CASE WHEN rate_limits.reset_at<=? THEN 1 ELSE rate_limits.hit_count+1 END, " +
    "reset_at=CASE WHEN rate_limits.reset_at<=? THEN excluded.reset_at ELSE rate_limits.reset_at END " +
    "RETURNING hit_count,reset_at"
  ).bind(key, 1, reset, now, now).first();
  return row && row.hit_count <= maximum;
}
async function getSession(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const match = /^Bearer\s+([A-Za-z0-9_-]{32,128})$/i.exec(authorization);
  if (!match) return null;
  const tokenHash = await sha256(match[1]);
  const now = nowSeconds();
  const row = await env.DB.prepare(
    "SELECT s.id AS session_id,s.user_id,s.expires_at,u.email,u.email_verified,u.status," +
    "a.quota_bytes,a.used_bytes,p.setting_value AS admin_user_id FROM user_sessions s " +
    "JOIN users u ON u.id=s.user_id LEFT JOIN storage_accounts a ON a.user_id=u.id " +
    "LEFT JOIN platform_settings p ON p.setting_key='admin_user_id' " +
    "WHERE s.token_hash=? AND s.expires_at>? LIMIT 1"
  ).bind(tokenHash, now).first();
  if (!row || row.status !== "active") return null;
  row.is_admin = normalizeEmail(row.email) === ADMIN_EMAIL && row.admin_user_id === row.user_id;
  return row;
}
async function sendEmail(env, to, subject, textBody, htmlBody) {
  if (!env.EMAIL || !env.MAIL_FROM) throw new Error("Email delivery is not configured.");
  return env.EMAIL.send({
    from: env.MAIL_FROM,
    to,
    subject,
    text: textBody,
    html: htmlBody
  });
}
function appId(request) {
  const value = request.headers.get("X-App-ID") || "";
  return value === "docu-blend" || value === "k2-x" ? value : null;
}
async function publicStats(env) {
  const [users, verified, fileStats, capacity, lastCleanup, cleanupStatus] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS count FROM users").first(),
    env.DB.prepare("SELECT COUNT(*) AS count FROM users WHERE status='active'").first(),
    env.DB.prepare(
      "SELECT COUNT(CASE WHEN status='active' THEN 1 END) AS count,COALESCE(SUM(size_bytes),0) AS bytes " +
      "FROM storage_files WHERE status IN ('active','uploading')"
    ).first(),
    env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='platform_capacity_bytes'").first(),
    env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='last_cleanup_at'").first(),
    env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='last_cleanup_result'").first()
  ]);
  const configuredCapacity = Number(capacity?.setting_value || 0);
  const totalBytes = Number(fileStats?.bytes || 0);
  return {
    updatedAt: new Date().toISOString(),
    users: { registered: Number(users?.count || 0), active: Number(verified?.count || 0), verified: Number(verified?.count || 0) },
    files: { active: Number(fileStats?.count || 0), storedBytes: totalBytes },
    pools: {
      perAccount: { quotaBytes: USER_QUOTA, label: "50 MiB shared across Docu Blend Studio and K2-X" },
      platform: {
        capacityBytes: configuredCapacity > 0 ? configuredCapacity : null,
        remainingBytes: configuredCapacity > 0 ? Math.max(0, configuredCapacity - totalBytes) : null,
        label: configuredCapacity > 0 ? "Configured platform limit" : "Provider-managed; no platform-wide cap configured"
      }
    },
    storageProvider: env.DB ? "Cloudflare D1 chunked storage connected" : "Cloudflare D1 unavailable",
    emailProvider: "Disabled — account access does not depend on email delivery",
    service: serviceState(env),
    cleanup: {
      lastRunAt: Number(lastCleanup?.setting_value || 0) || null,
      lastResult: cleanupStatus?.setting_value || "not-run"
    }
  };
}
async function issueEmailToken(env, user, purpose, baseUrl) {
  const token = randomToken(32);
  const tokenHash = await sha256(token);
  const now = nowSeconds();
  const expires = now + (purpose === "verify" ? VERIFY_TTL : RESET_TTL);
  await env.DB.prepare(
    "INSERT INTO email_tokens(id,user_id,token_hash,purpose,expires_at,created_at) VALUES(?,?,?,?,?,?)"
  ).bind(crypto.randomUUID(), user.id, tokenHash, purpose, expires, now).run();
  const link = baseUrl + (purpose === "verify" ? "/verify?token=" : "/reset?token=") + encodeURIComponent(token);
  if (purpose === "verify") {
    await sendEmail(
      env,
      user.email,
      "Verify your K210209♤ Studios account",
      "Verify your email address: " + link + "\n\nThis link expires in 30 minutes. If you did not create this account, ignore this message.",
      "<p>Verify your K210209♤ Studios account by opening the link below.</p><p><a href=\"" + escapeHtml(link) + "\">Verify email address</a></p><p>This link expires in 30 minutes. If you did not create this account, ignore this message.</p>"
    );
  } else {
    await sendEmail(
      env,
      user.email,
      "Reset your K210209♤ Studios password",
      "Reset your password: " + link + "\n\nThis link expires in 30 minutes. If you did not request a reset, ignore this message.",
      "<p>A password reset was requested for your K210209♤ Studios account.</p><p><a href=\"" + escapeHtml(link) + "\">Set a new password</a></p><p>This link expires in 30 minutes. If you did not request a reset, ignore this message.</p>"
    );
  }
}
async function handleAuth(path, request, env, url) {
  if (path === "/api/auth/register" && request.method === "POST") {
    if (!(await rateLimit(request, env, "register", 5, 900))) return json(request, env, { error: "Too many registration attempts. Try again later." }, 429);
    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(body.email);
    const password = String(body.password || "");
    if (!validEmail(email)) return json(request, env, { error: "Enter a valid email address." }, 400);
    if (password.length < 12 || password.length > 128) return json(request, env, { error: "Use a password between 12 and 128 characters." }, 400);

    const isAdminRegistration = email === ADMIN_EMAIL;
    let claimedAdminId = "";
    if (isAdminRegistration) {
      if (!env.ADMIN_BOOTSTRAP_SECRET) return json(request, env, {
        error: "Administrator setup is not ready. Set the ADMIN_BOOTSTRAP_SECRET Worker secret first.",
        code: "ADMIN_SETUP_REQUIRED"
      }, 503);
      if (!safeEqual(String(body.adminBootstrapKey || ""), env.ADMIN_BOOTSTRAP_SECRET)) {
        return json(request, env, { error: "The administrator setup key is incorrect." }, 403);
      }
      const claimed = await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='admin_user_id'").first();
      claimedAdminId = String(claimed?.setting_value || "");
    }

    const exists = await env.DB.prepare("SELECT id FROM users WHERE email=? COLLATE NOCASE LIMIT 1").bind(email).first();
    const now = nowSeconds();
    const passwordHash = await hashPassword(password);

    if (exists) {
      if (!isAdminRegistration) return json(request, env, { error: "An account with this email already exists. Sign in instead." }, 409);
      if (claimedAdminId && claimedAdminId !== exists.id) {
        return json(request, env, { error: "The administrator identity is already pinned to a different account. Contact the service maintainer for recovery." }, 409);
      }
      try {
        await env.DB.batch([
          env.DB.prepare("UPDATE users SET password_hash=?,email_verified=1,verified_at=?,status='active' WHERE id=?")
            .bind(passwordHash, now, exists.id),
          env.DB.prepare("INSERT OR IGNORE INTO storage_accounts(user_id,quota_bytes,used_bytes,created_at,updated_at) VALUES(?,?,0,?,?)")
            .bind(exists.id, USER_QUOTA, now, now),
          env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value,updated_at) VALUES('admin_user_id',?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at")
            .bind(exists.id, now),
          env.DB.prepare("DELETE FROM user_sessions WHERE user_id=?").bind(exists.id)
        ]);
      } catch {
        return json(request, env, { error: "The administrator account could not be securely provisioned. Try again." }, 500);
      }
      return json(request, env, {
        ok: true,
        isAdmin: true,
        message: "Administrator account credentials updated and owner access provisioned. Sign in with your new password."
      }, 200);
    }

    const user = { id: crypto.randomUUID(), email };
    const statements = [
      env.DB.prepare("INSERT INTO users(id,email,password_hash,email_verified,status,created_at,verified_at) VALUES(?,?,?,1,'active',?,?)")
        .bind(user.id, user.email, passwordHash, now, now),
      env.DB.prepare("INSERT OR IGNORE INTO storage_accounts(user_id,quota_bytes,used_bytes,created_at,updated_at) VALUES(?,?,0,?,?)")
        .bind(user.id, USER_QUOTA, now, now)
    ];
    if (isAdminRegistration) {
      if (claimedAdminId) {
        const pinnedAccount = await env.DB.prepare("SELECT id,email FROM users WHERE id=? LIMIT 1").bind(claimedAdminId).first();
        if (pinnedAccount) return json(request, env, { error: "The administrator identity is already pinned to another account. Contact the service maintainer for recovery." }, 409);
      }
      statements.push(env.DB.prepare(
        "INSERT INTO platform_settings(setting_key,setting_value,updated_at) VALUES('admin_user_id',?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at"
      ).bind(user.id, now));
    }
    try {
      await env.DB.batch(statements);
    } catch {
      return json(request, env, { error: "The account could not be created. Check the details and try again." }, 409);
    }
    return json(request, env, {
      ok: true,
      isAdmin: isAdminRegistration,
      message: isAdminRegistration
        ? "Administrator account created and owner access provisioned. Sign in to open the Admin Console."
        : "Account created. Sign in to access your shared storage."
    }, 201);
  }

  if (path === "/api/auth/login" && request.method === "POST") {
    if (!(await rateLimit(request, env, "login", 10, 900))) return json(request, env, { error: "Too many sign-in attempts. Try again later." }, 429);
    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(body.email);
    const password = String(body.password || "");
    const user = await env.DB.prepare("SELECT id,email,password_hash,email_verified,status FROM users WHERE email=? COLLATE NOCASE LIMIT 1").bind(email).first();
    if (!user || user.status !== "active" || !(await verifyPassword(password, user.password_hash))) {
      return json(request, env, { error: "Email or password is incorrect." }, 401);
    }
    const token = randomToken(32);
    const now = nowSeconds();
    const expiry = now + SESSION_TTL;
    await env.DB.prepare(
      "INSERT INTO user_sessions(id,user_id,token_hash,created_at,expires_at,last_seen_at,user_agent_hash) VALUES(?,?,?,?,?,?,?)"
    ).bind(crypto.randomUUID(), user.id, await sha256(token), now, expiry, now, await sha256(request.headers.get("User-Agent") || "")).run();
    return json(request, env, {
      ok: true,
      token,
      expiresAt: expiry,
      user: { id: user.id, email: user.email, isAdmin: normalizeEmail(user.email) === ADMIN_EMAIL && Boolean((await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='admin_user_id'").first())?.setting_value === user.id) }
    });
  }

  if (path === "/api/auth/resend" && request.method === "POST") {
    return json(request, env, { error: "Email verification is disabled. Your account is ready as soon as it is created.", code: "EMAIL_VERIFICATION_DISABLED" }, 410);
  }

  if (path === "/api/auth/forgot" && request.method === "POST") {
    return json(request, env, { error: "Email password recovery is disabled. Contact the Studio administrator for a manual password reset.", code: "EMAIL_RECOVERY_DISABLED" }, 410);
  }

  if (path === "/api/auth/admin-claim" && request.method === "POST") {
    const session = await getSession(request, env);
    if (!session) return json(request, env, { error: "Sign in with the administrator email first." }, 401);
    if (normalizeEmail(session.email) !== ADMIN_EMAIL) return json(request, env, { error: "This account is not eligible to become the administrator." }, 403);
    if (!env.ADMIN_BOOTSTRAP_SECRET) return json(request, env, { error: "Set the ADMIN_BOOTSTRAP_SECRET Worker secret first." }, 503);
    if (!(await rateLimit(request, env, "admin-claim", 3, 900))) return json(request, env, { error: "Too many setup attempts. Try again later." }, 429);
    const body = await request.json().catch(() => ({}));
    if (!safeEqual(String(body.adminBootstrapKey || ""), env.ADMIN_BOOTSTRAP_SECRET)) return json(request, env, { error: "The administrator setup key is incorrect." }, 403);
    const claimed = await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='admin_user_id'").first();
    if (claimed?.setting_value && claimed.setting_value !== session.user_id) return json(request, env, { error: "An administrator account has already been claimed." }, 409);
    await env.DB.prepare("INSERT OR IGNORE INTO platform_settings(setting_key,setting_value,updated_at) VALUES('admin_user_id',?,?)").bind(session.user_id, nowSeconds()).run();
    const confirmed = await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='admin_user_id'").first();
    if (confirmed?.setting_value !== session.user_id) return json(request, env, { error: "The administrator account could not be claimed." }, 409);
    return json(request, env, { ok: true, isAdmin: true, message: "Administrator access is now active." });
  }

  if (path === "/api/auth/change-password" && request.method === "POST") {
    const session = await getSession(request, env);
    if (!session) return json(request, env, { error: "Sign in to change your password." }, 401);
    if (!(await rateLimit(request, env, "change-password", 5, 900))) return json(request, env, { error: "Too many password-change attempts. Try again later." }, 429);
    const body = await request.json().catch(() => ({}));
    const currentPassword = String(body.currentPassword || "");
    const newPassword = String(body.newPassword || "");
    if (newPassword.length < 12 || newPassword.length > 128) return json(request, env, { error: "Use a new password between 12 and 128 characters." }, 400);
    const user = await env.DB.prepare("SELECT password_hash FROM users WHERE id=? AND status='active' LIMIT 1").bind(session.user_id).first();
    if (!user || !(await verifyPassword(currentPassword, user.password_hash))) return json(request, env, { error: "Your current password is incorrect." }, 401);
    const hash = await hashPassword(newPassword);
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET password_hash=? WHERE id=?").bind(hash, session.user_id),
      env.DB.prepare("DELETE FROM user_sessions WHERE user_id=? AND id<>?").bind(session.user_id, session.session_id)
    ]);
    return json(request, env, { ok: true, message: "Password changed. Other signed-in sessions have been signed out." });
  }

  if (path === "/api/auth/reset" && request.method === "POST") {
    if (!(await rateLimit(request, env, "reset", 5, 900))) return json(request, env, { error: "Too many reset attempts. Try again later." }, 429);
    const body = await request.json().catch(() => ({}));
    const token = String(body.token || "");
    const password = String(body.password || "");
    if (password.length < 12 || password.length > 128) return json(request, env, { error: "Use a password between 12 and 128 characters." }, 400);
    if (token.length < 32 || token.length > 128) return json(request, env, { error: "This reset link is invalid or expired." }, 400);
    const row = await env.DB.prepare(
      "SELECT t.id AS token_id,t.user_id FROM email_tokens t JOIN users u ON u.id=t.user_id " +
      "WHERE t.token_hash=? AND t.purpose='reset' AND t.used_at IS NULL AND t.expires_at>? AND u.email_verified=1 LIMIT 1"
    ).bind(await sha256(token), nowSeconds()).first();
    if (!row) return json(request, env, { error: "This reset link is invalid or expired." }, 400);
    const newHash = await hashPassword(password);
    const now = nowSeconds();
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET password_hash=? WHERE id=?").bind(newHash, row.user_id),
      env.DB.prepare("UPDATE email_tokens SET used_at=? WHERE id=? AND used_at IS NULL").bind(now, row.token_id),
      env.DB.prepare("DELETE FROM user_sessions WHERE user_id=?").bind(row.user_id)
    ]);
    return json(request, env, { ok: true, message: "Your password has been updated. Sign in again." });
  }

  if (path === "/api/auth/verify" && request.method === "POST") {
    if (!(await rateLimit(request, env, "verify", 8, 900))) return json(request, env, { error: "Too many verification attempts. Try again later." }, 429);
    const body = await request.json().catch(() => ({}));
    const token = String(body.token || "");
    if (token.length < 32 || token.length > 128 || !/^[A-Za-z0-9_-]+$/.test(token)) {
      return json(request, env, { error: "This verification link is invalid or expired." }, 400);
    }
    const row = await env.DB.prepare(
      "SELECT t.id AS token_id,t.user_id FROM email_tokens t JOIN users u ON u.id=t.user_id " +
      "WHERE t.token_hash=? AND t.purpose='verify' AND t.used_at IS NULL AND t.expires_at>? AND u.status='active' LIMIT 1"
    ).bind(await sha256(token), nowSeconds()).first();
    if (!row) return json(request, env, { error: "This verification link is invalid or expired. Request a new one from the app." }, 400);
    const now = nowSeconds();
    await env.DB.batch([
      env.DB.prepare("UPDATE email_tokens SET used_at=? WHERE id=? AND used_at IS NULL").bind(now, row.token_id),
      env.DB.prepare("UPDATE users SET email_verified=1,verified_at=? WHERE id=? AND status='active'").bind(now, row.user_id)
    ]);
    return json(request, env, { ok: true, message: "Your email is verified. You can now sign in." });
  }

  if (path === "/api/auth/logout" && request.method === "POST") {
    const session = await getSession(request, env);
    if (session) await env.DB.prepare("DELETE FROM user_sessions WHERE id=?").bind(session.session_id).run();
    return json(request, env, { ok: true });
  }

  if (path === "/api/auth/me" && request.method === "GET") {
    const session = await getSession(request, env);
    if (!session) return json(request, env, { error: "Sign in to continue." }, 401);
    return json(request, env, {
      user: { id: session.user_id, email: session.email, isAdmin: Boolean(session.is_admin) },
      storage: {
        quotaBytes: Number(session.quota_bytes ?? USER_QUOTA),
        usedBytes: Number(session.used_bytes || 0),
        remainingBytes: Math.max(0, Number(session.quota_bytes ?? USER_QUOTA) - Number(session.used_bytes || 0))
      },
      expiresAt: session.expires_at
    });
  }
  return null;
}
async function handleAdmin(path, request, env) {
  if (!path.startsWith("/api/admin/")) return null;
  const session = await getSession(request, env);
  if (!session) return json(request, env, { error: "Sign in to use the Admin Console." }, 401);
  if (!session.is_admin) return json(request, env, { error: "Administrator access is required." }, 403);
  if (!(await rateLimit(request, env, "admin", 60, 60))) return json(request, env, { error: "Too many administrator requests. Slow down and try again." }, 429);

  if (path === "/api/admin/summary" && request.method === "GET") {
    const [users, storage, capacity] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS total,COUNT(CASE WHEN status='active' THEN 1 END) AS active,COUNT(CASE WHEN status='disabled' THEN 1 END) AS disabled FROM users").first(),
      env.DB.prepare("SELECT COUNT(CASE WHEN status='active' THEN 1 END) AS active_files,COALESCE(SUM(size_bytes),0) AS stored_bytes FROM storage_files WHERE status IN ('active','uploading')").first(),
      env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='platform_capacity_bytes'").first()
    ]);
    const cap = Number(capacity?.setting_value || DEFAULT_PLATFORM_CAPACITY);
    const stored = Number(storage?.stored_bytes || 0);
    return json(request, env, {
      users: { total: Number(users?.total || 0), active: Number(users?.active || 0), disabled: Number(users?.disabled || 0) },
      storage: { activeFiles: Number(storage?.active_files || 0), storedBytes: stored, capacityBytes: cap, remainingBytes: Math.max(0, cap - stored) }
    });
  }

  if (path === "/api/admin/users" && request.method === "GET") {
    const url = new URL(request.url);
    const query = String(url.searchParams.get("q") || "").trim().slice(0, 120).toLowerCase();
    const page = Math.max(1, Math.min(1000, Number(url.searchParams.get("page") || 1) || 1));
    const limit = 100;
    const result = await env.DB.prepare(
      "SELECT u.id,u.email,u.status,u.created_at,a.quota_bytes,a.used_bytes," +
      "(SELECT COUNT(*) FROM storage_files f WHERE f.user_id=u.id AND f.status='active') AS active_files " +
      "FROM users u LEFT JOIN storage_accounts a ON a.user_id=u.id " +
      "WHERE (?='' OR lower(u.email) LIKE ?) ORDER BY u.created_at DESC LIMIT ? OFFSET ?"
    ).bind(query, "%" + query + "%", limit, (page - 1) * limit).all();
    const rows = (result.results || []).map((row) => ({
      id: row.id,
      email: row.email,
      status: row.status,
      createdAt: Number(row.created_at || 0),
      quotaBytes: Number(row.quota_bytes || 0),
      usedBytes: Number(row.used_bytes || 0),
      activeFiles: Number(row.active_files || 0),
      isAdmin: normalizeEmail(row.email) === ADMIN_EMAIL && row.id === session.user_id
    }));
    return json(request, env, { users: rows, page, pageSize: limit, hasMore: rows.length === limit });
  }

  const quotaMatch = /^\/api\/admin\/users\/([0-9a-f-]{36})\/quota$/i.exec(path);
  if (quotaMatch && request.method === "PATCH") {
    const body = await request.json().catch(() => ({}));
    const quotaBytes = Number(body.quotaBytes);
    if (!Number.isSafeInteger(quotaBytes) || quotaBytes < 0) return json(request, env, { error: "Enter a valid storage limit in bytes." }, 400);
    const capacity = await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='platform_capacity_bytes'").first();
    const maxQuota = Number(capacity?.setting_value || DEFAULT_PLATFORM_CAPACITY);
    if (quotaBytes > maxQuota) return json(request, env, { error: "A user's limit cannot exceed the configured platform storage capacity." }, 400);
    const account = await env.DB.prepare("SELECT u.id,a.used_bytes FROM users u JOIN storage_accounts a ON a.user_id=u.id WHERE u.id=? LIMIT 1").bind(quotaMatch[1]).first();
    if (!account) return json(request, env, { error: "Account not found." }, 404);
    if (Number(account.used_bytes || 0) > quotaBytes) return json(request, env, { error: "The new limit is below the user's current usage. Reset or delete files first." }, 409);
    try {
      const changed = await env.DB.prepare(
        "UPDATE storage_accounts SET quota_bytes=?,updated_at=? WHERE user_id=? AND used_bytes<=?"
      ).bind(quotaBytes, nowSeconds(), account.id, quotaBytes).run();
      if (!changed.meta || changed.meta.changes !== 1) {
        return json(request, env, { error: "Storage usage changed while the limit was being updated. Refresh and try again." }, 409);
      }
    } catch {
      return json(request, env, { error: "The new limit conflicts with current storage usage. Refresh and try again." }, 409);
    }
    return json(request, env, { ok: true, quotaBytes, usedBytes: Number(account.used_bytes || 0) });
  }

  const resetMatch = /^\/api\/admin\/users\/([0-9a-f-]{36})\/storage\/reset$/i.exec(path);
  if (resetMatch && request.method === "POST") {
    const target = await env.DB.prepare("SELECT id FROM users WHERE id=? LIMIT 1").bind(resetMatch[1]).first();
    if (!target) return json(request, env, { error: "Account not found." }, 404);
    const now = nowSeconds();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM storage_upload_chunks WHERE file_id IN (SELECT id FROM storage_files WHERE user_id=?)").bind(target.id),
      env.DB.prepare("UPDATE storage_files SET status='deleted',deleted_at=? WHERE user_id=? AND status IN ('active','uploading')").bind(now, target.id)
    ]);
    const account = await env.DB.prepare("SELECT quota_bytes,used_bytes FROM storage_accounts WHERE user_id=?").bind(target.id).first();
    return json(request, env, { ok: true, storage: {
      quotaBytes: Number(account?.quota_bytes || 0),
      usedBytes: Number(account?.used_bytes || 0),
      remainingBytes: Math.max(0, Number(account?.quota_bytes || 0) - Number(account?.used_bytes || 0))
    }});
  }

  const statusMatch = /^\/api\/admin\/users\/([0-9a-f-]{36})\/status$/i.exec(path);
  if (statusMatch && request.method === "PATCH") {
    const body = await request.json().catch(() => ({}));
    const status = String(body.status || "");
    if (!["active", "disabled"].includes(status)) return json(request, env, { error: "Choose active or disabled." }, 400);
    const target = await env.DB.prepare("SELECT id,email FROM users WHERE id=? LIMIT 1").bind(statusMatch[1]).first();
    if (!target) return json(request, env, { error: "Account not found." }, 404);
    if (target.id === session.user_id || normalizeEmail(target.email) === ADMIN_EMAIL) return json(request, env, { error: "The administrator account cannot be disabled." }, 403);
    await env.DB.prepare("UPDATE users SET status=? WHERE id=?").bind(status, target.id).run();
    if (status === "disabled") await env.DB.prepare("DELETE FROM user_sessions WHERE user_id=?").bind(target.id).run();
    return json(request, env, { ok: true, status });
  }

  const passwordMatch = /^\/api\/admin\/users\/([0-9a-f-]{36})\/password-reset$/i.exec(path);
  if (passwordMatch && request.method === "POST") {
    const target = await env.DB.prepare("SELECT id,email FROM users WHERE id=? LIMIT 1").bind(passwordMatch[1]).first();
    if (!target) return json(request, env, { error: "Account not found." }, 404);
    if (target.id === session.user_id || normalizeEmail(target.email) === ADMIN_EMAIL) return json(request, env, { error: "The administrator password cannot be reset from this control." }, 403);
    const temporaryPassword = "K2x-" + randomToken(24);
    const passwordHash = await hashPassword(temporaryPassword);
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET password_hash=? WHERE id=?").bind(passwordHash, target.id),
      env.DB.prepare("DELETE FROM user_sessions WHERE user_id=?").bind(target.id)
    ]);
    return json(request, env, {
      ok: true,
      temporaryPassword,
      message: "Temporary password generated. Copy it now and share it with the account owner through a private channel."
    });
  }

  const deleteMatch = /^\/api\/admin\/users\/([0-9a-f-]{36})$/i.exec(path);
  if (deleteMatch && request.method === "DELETE") {
    const target = await env.DB.prepare("SELECT id,email FROM users WHERE id=? LIMIT 1").bind(deleteMatch[1]).first();
    if (!target) return json(request, env, { error: "Account not found." }, 404);
    if (target.id === session.user_id || normalizeEmail(target.email) === ADMIN_EMAIL) return json(request, env, { error: "The administrator account cannot be deleted." }, 403);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM storage_upload_chunks WHERE file_id IN (SELECT id FROM storage_files WHERE user_id=?)").bind(target.id),
      env.DB.prepare("DELETE FROM users WHERE id=?").bind(target.id)
    ]);
    return json(request, env, { ok: true, deleted: true });
  }

  return json(request, env, { error: "Administrator endpoint not found." }, 404);
}

async function handleStorage(path, request, env) {
  if (!path.startsWith("/api/storage/")) return null;
  const session = await getSession(request, env);
  if (!session) return json(request, env, { error: "Sign in to access shared storage." }, 401);

  if (path === "/api/storage/files" && request.method === "GET") {
    const result = await env.DB.prepare(
      "SELECT id,app_id,file_name,content_type,size_bytes,created_at,expires_at " +
      "FROM storage_files WHERE user_id=? AND status='active' ORDER BY created_at DESC LIMIT 250"
    ).bind(session.user_id).all();
    const files = (result.results || []).map((file) => ({
      ...file,
      size_bytes: Number(file.size_bytes),
      created_at: Number(file.created_at),
      expires_at: Number(file.expires_at)
    }));
    const account = await env.DB.prepare("SELECT quota_bytes,used_bytes FROM storage_accounts WHERE user_id=?").bind(session.user_id).first();
    return json(request, env, {
      files,
      storage: {
        quotaBytes: Number(account?.quota_bytes || USER_QUOTA),
        usedBytes: Number(account?.used_bytes || 0),
        remainingBytes: Math.max(0, Number(account?.quota_bytes || USER_QUOTA) - Number(account?.used_bytes || 0))
      },
      fileStorageAvailable: Boolean(env.DB),
      storageProvider: "d1-chunks"
    });
  }

  if (path === "/api/storage/upload/begin" && request.method === "POST") {
    const app = appId(request);
    if (!app) return json(request, env, { error: "The requesting application is not recognized." }, 400);
    const body = await request.json().catch(() => ({}));
    const sizeBytes = Number(body.sizeBytes);
    if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > MAX_UPLOAD) {
      return json(request, env, { error: "Choose a file between 1 byte and 50 MiB." }, 413);
    }
    const fileName = cleanFileName(body.fileName);
    const extension = fileName.includes(".") ? fileName.split(".").pop().toLowerCase() : "";
    if (!ALLOWED_EXTENSIONS.has(extension)) {
      return json(request, env, { error: "This file type is not supported for shared storage." }, 415);
    }
    const contentType = MIME_BY_EXTENSION[extension];
    const id = crypto.randomUUID();
    const created = nowSeconds();
    const expires = created + FILE_TTL;
    const objectKey = "d1-chunks/" + id;
    try {
      await env.DB.prepare(
        "INSERT INTO storage_files(id,user_id,app_id,object_key,file_name,content_type,size_bytes,status,created_at,expires_at) " +
        "VALUES(?,?,?,?,?,?,?,'uploading',?,?)"
      ).bind(id, session.user_id, app, objectKey, fileName, contentType, sizeBytes, created, expires).run();
    } catch (error) {
      if (String(error.message || error).includes("STORAGE_QUOTA_EXCEEDED")) {
        return json(request, env, { error: "Your shared 50 MiB storage allocation is full. Delete a file or wait for an expired file to clear." }, 409);
      }
      if (String(error.message || error).includes("PLATFORM_STORAGE_LIMIT_EXCEEDED")) {
        return json(request, env, { error: "The Studio's current free storage pool is full. Existing files are safe; please try again after older files expire or are deleted." }, 507);
      }
      return json(request, env, { error: "A storage reservation could not be created." }, 500);
    }
    return json(request, env, {
      ok: true,
      upload: {
        id,
        chunkSizeBytes: D1_CHUNK_SIZE,
        chunkCount: Math.ceil(sizeBytes / D1_CHUNK_SIZE),
        sizeBytes,
        expiresAt: expires
      }
    }, 201);
  }

  const chunkMatch = /^\/api\/storage\/upload\/([0-9a-f-]{36})\/chunks\/(\d+)$/i.exec(path);
  if (chunkMatch && request.method === "PUT") {
    const uploadId = chunkMatch[1];
    const chunkIndex = Number(chunkMatch[2]);
    if (!Number.isSafeInteger(chunkIndex) || chunkIndex < 0) return json(request, env, { error: "Invalid upload chunk." }, 400);
    const file = await env.DB.prepare(
      "SELECT id,size_bytes,status,created_at FROM storage_files WHERE id=? AND user_id=? LIMIT 1"
    ).bind(uploadId, session.user_id).first();
    if (!file || file.status !== "uploading" || Number(file.created_at) < nowSeconds() - 1800) {
      return json(request, env, { error: "This upload is no longer active. Start the upload again." }, 409);
    }
    const chunkCount = Math.ceil(Number(file.size_bytes) / D1_CHUNK_SIZE);
    if (chunkIndex >= chunkCount) return json(request, env, { error: "Invalid upload chunk number." }, 400);
    const expectedSize = chunkIndex === chunkCount - 1
      ? Number(file.size_bytes) - D1_CHUNK_SIZE * (chunkCount - 1)
      : D1_CHUNK_SIZE;
    const declaredLength = Number(request.headers.get("Content-Length") || 0);
    if (declaredLength > D1_CHUNK_SIZE) return json(request, env, { error: "An upload chunk is too large." }, 413);
    let data;
    try {
      data = await readBodyLimited(request, D1_CHUNK_SIZE);
    } catch (error) {
      if (String(error.message || error).includes("UPLOAD_TOO_LARGE")) {
        return json(request, env, { error: "An upload chunk is too large." }, 413);
      }
      throw error;
    }
    if (data.byteLength !== expectedSize) return json(request, env, { error: "The upload chunk length is invalid. Retry this chunk." }, 400);
    // Make the status/ownership test part of the write itself. This closes a race
    // where a reset or cancellation could finish after the earlier SELECT.
    const written = await env.DB.prepare(
      "INSERT INTO storage_upload_chunks(file_id,chunk_index,chunk_data,size_bytes,created_at) " +
      "SELECT ?,?,?,?,? WHERE EXISTS(" +
      "SELECT 1 FROM storage_files WHERE id=? AND user_id=? AND status='uploading' AND created_at>=?) " +
      "ON CONFLICT(file_id,chunk_index) DO UPDATE SET chunk_data=excluded.chunk_data,size_bytes=excluded.size_bytes,created_at=excluded.created_at"
    ).bind(uploadId, chunkIndex, data, data.byteLength, nowSeconds(), uploadId, session.user_id, nowSeconds() - 1800).run();
    if (!written.meta || written.meta.changes !== 1) {
      return json(request, env, { error: "This upload was canceled or expired before the chunk could be stored." }, 409);
    }
    return json(request, env, { ok: true, chunkIndex, receivedBytes: data.byteLength });
  }

  const completeMatch = /^\/api\/storage\/upload\/([0-9a-f-]{36})\/complete$/i.exec(path);
  if (completeMatch && request.method === "POST") {
    const uploadId = completeMatch[1];
    const file = await env.DB.prepare(
      "SELECT id,size_bytes,status,created_at FROM storage_files WHERE id=? AND user_id=? LIMIT 1"
    ).bind(uploadId, session.user_id).first();
    if (!file) return json(request, env, { error: "Upload not found." }, 404);
    if (file.status === "active") return json(request, env, { ok: true, alreadyComplete: true });
    if (file.status !== "uploading" || Number(file.created_at) < nowSeconds() - 1800) {
      return json(request, env, { error: "This upload has expired. Start again." }, 409);
    }
    const stats = await env.DB.prepare(
      "SELECT COUNT(*) AS chunk_count,COALESCE(SUM(size_bytes),0) AS total_bytes,MIN(chunk_index) AS first_index,MAX(chunk_index) AS last_index " +
      "FROM storage_upload_chunks WHERE file_id=?"
    ).bind(uploadId).first();
    const expectedCount = Math.ceil(Number(file.size_bytes) / D1_CHUNK_SIZE);
    if (Number(stats?.chunk_count || 0) !== expectedCount ||
        Number(stats?.total_bytes || 0) !== Number(file.size_bytes) ||
        Number(stats?.first_index) !== 0 ||
        Number(stats?.last_index) !== expectedCount - 1) {
      return json(request, env, { error: "The upload is incomplete. Retry any missing chunks, then finish again." }, 409);
    }
    const activated = await env.DB.prepare(
      "UPDATE storage_files SET status='active' WHERE id=? AND user_id=? AND status='uploading'"
    ).bind(uploadId, session.user_id).run();
    if (!activated.meta || activated.meta.changes !== 1) {
      return json(request, env, { error: "The upload could not be finalized. Refresh your file list." }, 409);
    }
    return json(request, env, { ok: true, file: { id: uploadId, size_bytes: Number(file.size_bytes) } }, 201);
  }

  const cancelMatch = /^\/api\/storage\/upload\/([0-9a-f-]{36})$/i.exec(path);
  if (cancelMatch && request.method === "DELETE") {
    const uploadId = cancelMatch[1];
    const file = await env.DB.prepare(
      "SELECT id,status FROM storage_files WHERE id=? AND user_id=? LIMIT 1"
    ).bind(uploadId, session.user_id).first();
    if (!file) return json(request, env, { ok: true });
    if (file.status !== "uploading") return json(request, env, { error: "This upload has already been finalized." }, 409);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM storage_upload_chunks WHERE file_id=?").bind(uploadId),
      env.DB.prepare("UPDATE storage_files SET status='failed',deleted_at=? WHERE id=? AND user_id=? AND status='uploading'")
        .bind(nowSeconds(), uploadId, session.user_id)
    ]);
    return json(request, env, { ok: true, canceled: true });
  }

  const downloadMatch = /^\/api\/storage\/download\/([0-9a-f-]{36})$/i.exec(path);
  if (downloadMatch && request.method === "GET") {
    const file = await env.DB.prepare(
      "SELECT id,file_name,content_type,size_bytes FROM storage_files " +
      "WHERE id=? AND user_id=? AND status='active' AND expires_at>? LIMIT 1"
    ).bind(downloadMatch[1], session.user_id, nowSeconds()).first();
    if (!file) return json(request, env, { error: "File not found or expired." }, 404);
    const chunkCount = Math.ceil(Number(file.size_bytes) / D1_CHUNK_SIZE);
    let nextChunk = 0;
    const body = new ReadableStream({
      async pull(controller) {
        if (nextChunk >= chunkCount) {
          controller.close();
          return;
        }
        try {
          const row = await env.DB.prepare(
            "SELECT chunk_data FROM storage_upload_chunks WHERE file_id=? AND chunk_index=? LIMIT 1"
          ).bind(file.id, nextChunk).first();
          if (!row || row.chunk_data == null) throw new Error("A stored file chunk is missing.");
          const bytes = row.chunk_data instanceof ArrayBuffer
            ? new Uint8Array(row.chunk_data)
            : ArrayBuffer.isView(row.chunk_data)
              ? new Uint8Array(row.chunk_data.buffer, row.chunk_data.byteOffset, row.chunk_data.byteLength)
              : Uint8Array.from(row.chunk_data);
          controller.enqueue(bytes);
          nextChunk += 1;
        } catch (error) {
          controller.error(error);
        }
      }
    });
    const safeName = encodeURIComponent(file.file_name).replace(/['()]/g, escapeURIComponentChar);
    return new Response(body, {
      status: 200,
      headers: {
        ...corsHeaders(request, env),
        "Content-Type": file.content_type,
        "Content-Disposition": "attachment; filename*=UTF-8''" + safeName,
        "Content-Length": String(file.size_bytes),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff"
      }
    });
  }

  const deleteMatch = /^\/api\/storage\/files\/([0-9a-f-]{36})$/i.exec(path);
  if (deleteMatch && request.method === "DELETE") {
    const file = await env.DB.prepare(
      "SELECT id FROM storage_files WHERE id=? AND user_id=? AND status='active' LIMIT 1"
    ).bind(deleteMatch[1], session.user_id).first();
    if (!file) return json(request, env, { error: "File not found." }, 404);
    try {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM storage_upload_chunks WHERE file_id=?").bind(file.id),
        env.DB.prepare("UPDATE storage_files SET status='deleted',deleted_at=? WHERE id=? AND user_id=? AND status='active'")
          .bind(nowSeconds(), file.id, session.user_id)
      ]);
      return json(request, env, { ok: true });
    } catch {
      return json(request, env, { error: "The file could not be deleted. Its storage allocation remains reserved until deletion is confirmed." }, 502);
    }
  }
  return json(request, env, { error: "Storage endpoint not found." }, 404);
}
function escapeURIComponentChar(char) {
  return "%" + char.charCodeAt(0).toString(16).toUpperCase();
}
async function handleVerification(request, env, url) {
  const token = url.searchParams.get("token") || "";
  if (token.length < 32 || token.length > 128 || !/^[A-Za-z0-9_-]+$/.test(token)) {
    return html("<!doctype html><title>Verification link unavailable</title><p>This verification link is invalid or expired. Request a new one from your account panel.</p>", 400);
  }
  const tokenJson = JSON.stringify(token);
  const page = "<!doctype html><html lang='en'><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>Verify email · K210209♤ Studios</title>" +
    "<body style='margin:0;background:#0b0b0f;color:#f5f5f5;font:16px system-ui;display:grid;min-height:100vh;place-items:center'>" +
    "<main style='max-width:520px;width:calc(100% - 40px);padding:30px;border:1px solid #451323;border-radius:18px;background:#15151b'>" +
    "<p style='color:#ff718a;font-weight:700;letter-spacing:.15em'>K210209♤ STUDIOS</p><h1>Verify your email</h1>" +
    "<p style='color:#b9adb3;line-height:1.6'>Confirm this action to activate your account. The verification link can only be used once.</p>" +
    "<button id='verify' style='min-height:46px;width:100%;border:1px solid #e34b6c;border-radius:11px;background:#9e1638;color:white;font-weight:700'>Confirm email address</button>" +
    "<p id='status' role='status' aria-live='polite' style='color:#ffb2c2;line-height:1.5'></p></main>" +
    "<script>const token=" + tokenJson + ";const b=document.getElementById('verify'),s=document.getElementById('status');b.addEventListener('click',async()=>{b.disabled=true;s.textContent='Verifying…';try{const r=await fetch('/api/auth/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})});const d=await r.json();if(!r.ok)throw Error(d.error||'Verification failed.');b.textContent='Email verified';s.textContent=d.message;}catch(e){s.textContent=e.message;b.disabled=false;}});</script></body></html>";
  return html(page);
}
async function runCleanup(env) {
  const started = nowSeconds();
  const runId = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO cleanup_runs(id,started_at,status) VALUES(?,?,'running')").bind(runId, started).run();
  let deleted = 0;
  let failed = 0;

  // Release abandoned reservations only after their chunk rows are removed in the same D1 transaction.
  const staleUploads = await env.DB.prepare(
    "SELECT id FROM storage_files WHERE status='uploading' AND created_at<=? ORDER BY created_at LIMIT 10"
  ).bind(started - 1800).all();
  for (const file of staleUploads.results || []) {
    try {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM storage_upload_chunks WHERE file_id=?").bind(file.id),
        env.DB.prepare("UPDATE storage_files SET status='failed',deleted_at=? WHERE id=? AND status='uploading'")
          .bind(nowSeconds(), file.id)
      ]);
    } catch {
      failed += 1;
    }
  }

  const due = await env.DB.prepare(
    "SELECT id,user_id FROM storage_files WHERE status='active' AND expires_at<=? ORDER BY expires_at LIMIT 10"
  ).bind(started).all();
  for (const file of due.results || []) {
    try {
      const results = await env.DB.batch([
        env.DB.prepare("DELETE FROM storage_upload_chunks WHERE file_id=?").bind(file.id),
        env.DB.prepare("UPDATE storage_files SET status='expired',deleted_at=? WHERE id=? AND status='active'")
          .bind(nowSeconds(), file.id)
      ]);
      if (results[1]?.meta?.changes === 1) deleted += 1;
    } catch {
      failed += 1;
    }
  }

  // Email delivery is intentionally disabled in this release; expiry is shown in the account panel.
  const warningDue = { results: [] };

  const finished = nowSeconds();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM user_sessions WHERE expires_at<=?").bind(finished),
    env.DB.prepare("DELETE FROM email_tokens WHERE expires_at<=? OR used_at IS NOT NULL").bind(finished),
    env.DB.prepare("DELETE FROM rate_limits WHERE reset_at<=?").bind(finished),
    env.DB.prepare("UPDATE platform_settings SET setting_value=?,updated_at=? WHERE setting_key='last_cleanup_at'").bind(String(finished), finished),
    env.DB.prepare("UPDATE platform_settings SET setting_value=?,updated_at=? WHERE setting_key='last_cleanup_result'").bind(failed ? "partial" : "completed", finished),
    env.DB.prepare("UPDATE cleanup_runs SET finished_at=?,deleted_count=?,failed_count=?,status=? WHERE id=?")
      .bind(finished, deleted, failed, failed ? "partial" : "completed", runId)
  ]);
  return { deleted, failed, warningCandidates: (warningDue.results || []).length };
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (request.method === "OPTIONS") {
      if (!originAllowed(request.headers.get("Origin"), env)) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }
    if (!originAllowed(request.headers.get("Origin"), env)) {
      return json(request, env, { error: "Origin is not allowed." }, 403);
    }
    try {
      if (path === "/client.js" && request.method === "GET") {
        return new Response(clientBundle, {
          headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" }
        });
      }
      if ((path === "/" || path === "/dashboard") && request.method === "GET") {
        return html(dashboardHtml);
      }
      if (path === "/reset" && request.method === "GET") {
        const token = escapeHtml(url.searchParams.get("token") || "");
        return html(resetHtml.replace("{{RESET_TOKEN}}", token));
      }
      if (path === "/admin" && request.method === "GET") return html(adminHtml);
      if (path === "/verify" && request.method === "GET") return await handleVerification(request, env, url);
      if (path === "/api/health" && request.method === "GET") {
        return json(request, env, { ok: Boolean(env.DB), name: "K2-X Identity", version: "1.1.0", service: serviceState(env), time: new Date().toISOString() });
      }
      if (path === "/api/public-stats" && request.method === "GET") {
        return json(request, env, await publicStats(env));
      }
      if (path.startsWith("/api/auth/")) {
        const result = await handleAuth(path, request, env, url);
        if (result) return result;
      }
      if (path.startsWith("/api/admin/")) return await handleAdmin(path, request, env);
      if (path.startsWith("/api/storage/")) return await handleStorage(path, request, env);
      return json(request, env, { error: "Not found." }, 404);
    } catch (error) {
      return json(request, env, { error: "The request could not be completed. Please try again." }, 500);
    }
  },

  async scheduled(controller, env) {
    try {
      await runCleanup(env);
    } catch {
      const now = nowSeconds();
      await env.DB.prepare("UPDATE platform_settings SET setting_value='error',updated_at=? WHERE setting_key='last_cleanup_result'")
        .bind(now).run().catch(() => {});
      throw new Error("Scheduled cleanup failed.");
    }
  }
};
