import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.0";

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405, headers: { "Content-Type": "application/json" },
    });
  }
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: "Storage cleanup is not configured" }), {
      status: 500, headers: { "Content-Type": "application/json" },
    });
  }
  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const cutoff = new Date().toISOString();
  const { data: expired, error: listError } = await admin.from("studio_files")
    .select("id, object_path").lte("expires_at", cutoff)
    .order("expires_at", { ascending: true }).limit(200);
  if (listError) return new Response(JSON.stringify({ error: listError.message }), {
    status: 500, headers: { "Content-Type": "application/json" },
  });
  if (!expired?.length) return new Response(JSON.stringify({ deleted: 0 }), {
    status: 200, headers: { "Content-Type": "application/json" },
  });
  const paths = expired.map(file => file.object_path);
  const { error: storageError } = await admin.storage.from("studio-shared").remove(paths);
  if (storageError) return new Response(JSON.stringify({ error: storageError.message, pending: paths.length }), {
    status: 502, headers: { "Content-Type": "application/json" },
  });
  const ids = expired.map(file => file.id);
  const { error: deleteError } = await admin.from("studio_files").delete().in("id", ids);
  if (deleteError) return new Response(JSON.stringify({ error: deleteError.message, removedObjects: paths.length }), {
    status: 500, headers: { "Content-Type": "application/json" },
  });
  return new Response(JSON.stringify({ deleted: ids.length }), {
    status: 200, headers: { "Content-Type": "application/json" },
  });
});
