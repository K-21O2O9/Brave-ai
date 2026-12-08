import assert from "node:assert/strict";
import { Client } from "pg";

const connectionString = process.env.K2X_TEST_DATABASE_URL || process.env.DATABASE_URL;
if (!connectionString) {
  console.error("Set K2X_TEST_DATABASE_URL to a dedicated k2x_app test connection string.");
  process.exit(2);
}

const otherUserId = process.env.K2X_OTHER_TEST_USER_ID || "00000000-0000-4000-8000-000000000001";
assert.notEqual(otherUserId, "00000000-0000-4000-8000-000000000000");

const client = new Client({ connectionString });
let transactionOpen = false;

try {
  await client.connect();
  await client.query("BEGIN");
  transactionOpen = true;

  const role = await client.query(
    "SELECT current_user AS role_name, r.rolbypassrls FROM pg_roles r WHERE r.rolname = current_user"
  );
  assert.equal(role.rows[0]?.role_name, "k2x_app", "DATABASE_URL must connect as k2x_app");
  assert.equal(role.rows[0]?.rolbypassrls, false, "k2x_app must not have BYPASSRLS");

  const owner = await client.query("SELECT owner_id::text AS owner_id, id FROM public.k2_documents ORDER BY id LIMIT 1");
  assert.ok(owner.rows.length, "Create one disposable test document before running this check");
  const ownerId = owner.rows[0].owner_id;
  const documentId = owner.rows[0].id;
  assert.notEqual(ownerId, otherUserId, "Other-account test UUID must differ from document owner");

  await client.query("SELECT set_config('app.k2x_user_id', $1, true)", [ownerId]);
  const ownDocs = await client.query("SELECT count(*)::int AS n FROM public.k2_documents");
  assert.ok(ownDocs.rows[0].n > 0, "The document owner must see their own document");

  const ownRevisions = await client.query("SELECT count(*)::int AS n FROM public.k2_document_revisions");
  const ownJobs = await client.query("SELECT count(*)::int AS n FROM public.k2_document_jobs");

  await client.query("SELECT set_config('app.k2x_user_id', $1, true)", [otherUserId]);
  for (const table of ["k2_documents", "k2_document_revisions", "k2_document_jobs"]) {
    const result = await client.query(`SELECT count(*)::int AS n FROM public.${table}`);
    assert.equal(result.rows[0].n, 0, `Simulated other account must not read ${table}`);
  }
  const crossAccountUpdate = await client.query(
    "UPDATE public.k2_documents SET title = title WHERE id = $1",
    [documentId]
  );
  assert.equal(crossAccountUpdate.rowCount, 0, "Other account must not update another user's document");

  await client.query("SELECT set_config('app.k2x_user_id', '', true)");
  for (const table of ["k2_documents", "k2_document_revisions", "k2_document_jobs"]) {
    const result = await client.query(`SELECT count(*)::int AS n FROM public.${table}`);
    assert.equal(result.rows[0].n, 0, `Missing user context must not read ${table}`);
  }

  await client.query("SELECT set_config('app.k2x_user_id', $1, true)", [ownerId]);
  await client.query("SAVEPOINT rls_write_test");
  let writeDenied = false;
  try {
    await client.query(
      "UPDATE public.k2_documents SET owner_id = $1::uuid WHERE id = $2",
      [otherUserId, documentId]
    );
  } catch (error) {
    if (error.code !== "42501") throw error;
    writeDenied = true;
    await client.query("ROLLBACK TO SAVEPOINT rls_write_test");
  }
  assert.ok(writeDenied, "WITH CHECK must reject changing a document owner to another account");

  await client.query("ROLLBACK");
  transactionOpen = false;
  console.log(JSON.stringify({
    result: "PASS",
    role: "k2x_app",
    bypassRls: false,
    ownDocumentsVisible: ownDocs.rows[0].n,
    ownRevisionsVisible: ownRevisions.rows[0].n,
    ownJobsVisible: ownJobs.rows[0].n,
    simulatedOtherAccountReads: "zero rows for documents/revisions/jobs",
    missingContextReads: "zero rows for documents/revisions/jobs",
    crossAccountUpdate: "zero rows",
    ownerChangeWithCheck: "denied",
    transaction: "rolled back; no data changes retained"
  }, null, 2));
} catch (error) {
  if (transactionOpen) {
    try { await client.query("ROLLBACK"); } catch {}
  }
  console.error("RLS isolation test failed:", error.message);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
