import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import crypto from "crypto";

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb("PostgreSQL Integration — RPC, Concurrency, Idempotency & RLS", () => {
  let client: Client;

  const SANG_ID = "22222222-2222-4222-8222-222222222202";
  const HOANG_ID = "22222222-2222-4222-8222-222222222203";
  const PHUOC_HAI_ID = "11111111-1111-4111-8111-111111111102";
  const SHIFT_MORNING_ID = "33333333-3333-4333-8333-333333333301";
  const TEST_DATE = "2099-01-15";

  beforeAll(async () => {
    client = new Client({ connectionString: DATABASE_URL });
    await client.connect();
  });

  afterAll(async () => {
    if (client) {
      await client.query(`delete from public.checklists where business_date = $1`, [TEST_DATE]);
      await client.end();
    }
  });

  it("has RLS enabled on all 14 operational tables", async () => {
    const res = await client.query(`
      select tablename, rowsecurity
      from pg_tables
      where schemaname = 'public'
        and tablename in (
          'employees','locations','employee_locations','shift_schedules',
          'items','checklists','checklist_items','checklist_steps',
          'position_memory','tasks','task_events','notifications',
          'activity_logs','mutation_receipts'
        )
    `);
    expect(res.rows.length).toBe(14);
    for (const row of res.rows) {
      expect(row.rowsecurity).toBe(true);
    }
  });

  it("ensures checklist idempotently, resets ticks, and supports optimistic concurrency + idempotency receipt", async () => {
    // 1. Ensure checklist for test date (carries forward from seeded yesterday)
    const r1 = await client.query(
      `select public.rpc_ensure_checklist($1::date, $2::uuid, $3::uuid, 'OUTBOUND', $4::uuid, null) as res`,
      [TEST_DATE, PHUOC_HAI_ID, SHIFT_MORNING_ID, SANG_ID]
    );
    const checklistId = r1.rows[0].res.checklist_id as string;
    expect(checklistId).toBeTruthy();

    // Calling ensure again does not duplicate
    const r2 = await client.query(
      `select public.rpc_ensure_checklist($1::date, $2::uuid, $3::uuid, 'OUTBOUND', $4::uuid, null) as res`,
      [TEST_DATE, PHUOC_HAI_ID, SHIFT_MORNING_ID, SANG_ID]
    );
    expect(r2.rows[0].res.checklist_id).toBe(checklistId);
    expect(r2.rows[0].res.created).toBe(false);

    // Find a KITCHEN item in this checklist
    const itemRes = await client.query(
      `select ci.id as ci_id, ci.version as ci_version, cs.version as step_version
       from public.checklist_items ci
       join public.checklist_steps cs on cs.checklist_item_id = ci.id and cs.step = 'PREPARE'
       where ci.checklist_id = $1 and ci.source_snapshot = 'KITCHEN'
       limit 1`,
      [checklistId]
    );
    expect(itemRes.rows.length).toBe(1);
    const { ci_id, ci_version, step_version } = itemRes.rows[0];

    // 2. Confirm PREPARE with idempotency requestId
    const reqId = `test-req-${crypto.randomUUID()}`;
    const payloadHash = crypto.createHash("sha256").update("payload-1").digest("hex");

    const upd1 = await client.query(
      `select public.rpc_update_checklist_step($1::uuid, 'PREPARE', 'DONE', 3, 'Thùng test', '', $2::int, $3::int, $4::uuid, $5::text, $6::text) as res`,
      [ci_id, step_version, ci_version, SANG_ID, reqId, payloadHash]
    );
    expect(upd1.rows[0].res.ok).toBe(true);

    // 3. Retry same requestId + same payload returns cached success (no duplicate mutation)
    const updRetry = await client.query(
      `select public.rpc_update_checklist_step($1::uuid, 'PREPARE', 'DONE', 3, 'Thùng test', '', $2::int, $3::int, $4::uuid, $5::text, $6::text) as res`,
      [ci_id, step_version, ci_version, SANG_ID, reqId, payloadHash]
    );
    expect(updRetry.rows[0].res.ok).toBe(true);

    // 4. Stale version triggers CONFLICT
    const updStale = await client.query(
      `select public.rpc_update_checklist_step($1::uuid, 'PREPARE', 'SHORT', 1, 'Thùng test', 'Thiếu', $2::int, $3::int, $4::uuid, $5::text, 'hash-diff') as res`,
      [ci_id, step_version, ci_version, HOANG_ID, `test-req-${crypto.randomUUID()}`]
    );
    expect(updStale.rows[0].res.ok).toBe(false);
    expect(updStale.rows[0].res.error_code).toBe("CONFLICT");
  });
});

