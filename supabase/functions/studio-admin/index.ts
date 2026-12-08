import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.0";

const ALLOWED_ORIGINS = new Set([
  "https://k2-x.onrender.com",
  "https://docu-blend-studio.onrender.com",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
]);
const JSON_HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-store" };
const respond = (body: unknown, status = 200, cors: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...cors } });
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin") || "";
  if (!ALLOWED_ORIGINS.has(origin)) return respond({ error: "Origin not allowed" }, 403);
  const cors = {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Vary": "Origin"
  };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (!["GET", "POST", "PATCH", "DELETE"].includes(request.method)) {
    return respond({ error: "Method not allowed" }, 405, cors);
  }
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return respond({ error: "Admin service is not configured" }, 503, cors);
  const token = (request.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1] || "";
  if (!token) return respond({ error: "Authentication required" }, 401, cors);

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: identity, error: identityError } = await admin.auth.getUser(token);
  if (identityError || !identity.user?.email || !identity.user.email_confirmed_at) {
    return respond({ error: "A verified administrator account is required" }, 403, cors);
  }
  const actorEmail = identity.user.email.toLowerCase();
  const { data: allow, error: allowError } = await admin.from("studio_admins")
    .select("enabled").eq("email", actorEmail).maybeSingle();
  if (allowError || !allow?.enabled) return respond({ error: "Administrator access denied" }, 403, cors);

  const url = new URL(request.url);
  const pathParts = url.pathname.split("/").filter(Boolean);
  const functionIndex = pathParts.lastIndexOf("studio-admin");
  // Support the full function URL and paths rewritten by the Supabase gateway.
  const segments = functionIndex >= 0
    ? pathParts.slice(functionIndex + 1)
    : pathParts.filter(part => part !== "functions" && part !== "v1");
  const resource = segments[0] || "";
  const targetId = segments[1] || "";
  const audit = async (action: string, target: string | null, details: Record<string, unknown> = {}) => {
    await admin.from("studio_admin_audit").insert({ actor_email: actorEmail, action, target_user_id: target, details });
  };
  const readJson = async () => { try { return await request.json(); } catch { throw new Error("A valid JSON body is required"); } };

  try {
    if (request.method === "GET" && resource === "users") {
      const page = Math.max(1, Math.min(1000, Number(url.searchParams.get("page") || 1)));
      const perPage = Math.max(1, Math.min(100, Number(url.searchParams.get("per_page") || 50)));
      const search = (url.searchParams.get("search") || "").trim().toLowerCase();
      let pageUsers: any[] = [];
      let matchingTotal: number | null = null;
      if (search) {
        for (let scanPage = 1; scanPage <= 100; scanPage += 1) {
          const { data, error } = await admin.auth.admin.listUsers({ page: scanPage, perPage: 100 });
          if (error) throw error;
          const batch = data.users || [];
          pageUsers.push(...batch.filter(user => (user.email || "").toLowerCase().includes(search)));
          if (batch.length < 100) break;
        }
        matchingTotal = pageUsers.length;
        pageUsers = pageUsers.slice((page - 1) * perPage, page * perPage);
      } else {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
        if (error) throw error;
        pageUsers = data.users || [];
        matchingTotal = data.total ?? null;
      }
      const { data: limits, error: limitsError } = await admin.from("studio_storage_limits").select("user_id,quota_bytes");
      if (limitsError) throw limitsError;
      const files: { user_id: string; size_bytes: number }[] = [];
      for (let offset = 0; offset < 50000; offset += 1000) {
        const { data, error } = await admin.from("studio_files").select("user_id,size_bytes").range(offset, offset + 999);
        if (error) throw error;
        files.push(...(data || []));
        if (!data || data.length < 1000) break;
      }
      const usage = new Map<string, number>();
      for (const file of files) usage.set(file.user_id, (usage.get(file.user_id) || 0) + Number(file.size_bytes || 0));
      const quotas = new Map((limits || []).map((limit: { user_id: string; quota_bytes: number }) => [limit.user_id, Number(limit.quota_bytes)]));
      return respond({
        users: pageUsers.map(user => ({
          id: user.id, email: user.email, created_at: user.created_at,
          last_sign_in_at: user.last_sign_in_at, email_confirmed_at: user.email_confirmed_at,
          banned_until: user.banned_until || null,
          storage_used_bytes: usage.get(user.id) || 0,
          quota_bytes: quotas.get(user.id) || 52428800
        })),
        page, per_page: perPage, total: matchingTotal
      }, 200, cors);
    }
    if (request.method === "POST" && resource === "users" && targetId && uuidPattern.test(targetId) && ["ban", "unban"].includes(segments[2] || "")) {
      if (targetId === identity.user.id) return respond({ error: "You cannot suspend your own administrator account" }, 400, cors);
      const action = segments[2];
      const { data, error } = await admin.auth.admin.updateUserById(targetId, { ban_duration: action === "ban" ? "876000h" : "none" });
      if (error) throw error;
      await audit(action, targetId);
      return respond({ success: true, user: { id: data.user.id, banned_until: data.user.banned_until || null } }, 200, cors);
    }
    if (request.method === "PATCH" && resource === "users" && targetId && uuidPattern.test(targetId) && segments[2] === "quota") {
      const body = await readJson();
      const quota = Number(body.quota_bytes);
      if (!Number.isSafeInteger(quota) || quota < 1048576 || quota > 5368709120) {
        return respond({ error: "Quota must be between 1 MiB and 5 GiB" }, 400, cors);
      }
      const { error } = await admin.from("studio_storage_limits").upsert({ user_id: targetId, quota_bytes: quota, updated_at: new Date().toISOString() });
      if (error) throw error;
      await audit("quota_updated", targetId, { quota_bytes: quota });
      return respond({ success: true, quota_bytes: quota }, 200, cors);
    }
    if (request.method === "DELETE" && resource === "users" && targetId && uuidPattern.test(targetId)) {
      if (targetId === identity.user.id) return respond({ error: "You cannot delete your own administrator account" }, 400, cors);
      const { data: rows, error: listError } = await admin.from("studio_files").select("id,object_path").eq("user_id", targetId);
      if (listError) throw listError;
      const paths = (rows || []).map(row => row.object_path);
      for (let offset = 0; offset < paths.length; offset += 100) {
        const { error } = await admin.storage.from("studio-shared").remove(paths.slice(offset, offset + 100));
        if (error) throw new Error("Storage cleanup failed; account was not deleted: " + error.message);
      }
      const ids = (rows || []).map(row => row.id);
      for (let offset = 0; offset < ids.length; offset += 100) {
        const { error } = await admin.from("studio_files").delete().in("id", ids.slice(offset, offset + 100));
        if (error) throw error;
      }
      const { error: deleteError } = await admin.auth.admin.deleteUser(targetId);
      if (deleteError) throw deleteError;
      await audit("user_deleted", targetId, { removed_files: paths.length });
      return respond({ success: true, removed_files: paths.length }, 200, cors);
    }
    if (request.method === "GET" && resource === "audit") {
      const { data, error } = await admin.from("studio_admin_audit").select("id,actor_email,action,target_user_id,details,created_at")
        .order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return respond({ events: data || [] }, 200, cors);
    }
    return respond({ error: "Route not found" }, 404, cors);
  } catch (error) {
    return respond({ error: error instanceof Error ? error.message : "Admin request failed" }, 500, cors);
  }
});
