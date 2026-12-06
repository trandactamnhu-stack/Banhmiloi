import { describe, expect, it } from "vitest";
import crypto from "crypto";
import { createLocalPgClient } from "@/lib/server/local-pg";

describe("Embedded PostgreSQL (PGlite) — Real Schema, Seed, RPC & Concurrency", () => {
  const client = createLocalPgClient();
  const SANG_ID = "22222222-2222-4222-8222-222222222202";
  const HOANG_ID = "22222222-2222-4222-8222-222222222203";
  const PHUOC_HAI_ID = "11111111-1111-4111-8111-111111111102";
  const SHIFT_MORNING_ID = "33333333-3333-4333-8333-333333333301";
  const TEST_DATE = "2099-02-20";

  it(
    "loads seeded employees, locations, shifts, and catalog items",
    { timeout: 30_000 },
    async () => {
    const [emps, locs, shifts, items] = await Promise.all([
      client.from("employees").select("id, display_name, active"),
      client.from("locations").select("id, name, type"),
      client.from("shift_schedules").select("id, name"),
      client.from("items").select("id, name, source"),
    ]);

    expect(emps.error).toBeNull();
    expect(locs.error).toBeNull();
    expect(shifts.error).toBeNull();
    expect(items.error).toBeNull();

    expect((emps.data ?? []).length).toBeGreaterThanOrEqual(4);
    expect((locs.data ?? []).length).toBeGreaterThanOrEqual(3);
    expect((shifts.data ?? []).length).toBeGreaterThanOrEqual(2);
    expect((items.data ?? []).length).toBeGreaterThanOrEqual(7);
  });

  it("runs rpc_ensure_checklist + rpc_update_checklist_step with concurrency, idempotency, and shortage incident", async () => {
    // Cleanup any prior run
    await client.from("checklists").delete().eq("business_date", TEST_DATE);

    // 1. Ensure checklist (inherits from yesterday seed)
    const ensure1 = await client.rpc("rpc_ensure_checklist", {
      p_business_date: TEST_DATE,
      p_branch_id: PHUOC_HAI_ID,
      p_shift_id: SHIFT_MORNING_ID,
      p_direction: "OUTBOUND",
      p_actor_id: SANG_ID,
      p_request_id: null,
    });
    expect(ensure1.error).toBeNull();
    const checklistId = ensure1.data.checklist_id as string;
    expect(checklistId).toBeTruthy();
    expect(ensure1.data.copied_count).toBeGreaterThanOrEqual(2);

    // Calling ensure again returns same checklist without duplicating
    const ensure2 = await client.rpc("rpc_ensure_checklist", {
      p_business_date: TEST_DATE,
      p_branch_id: PHUOC_HAI_ID,
      p_shift_id: SHIFT_MORNING_ID,
      p_direction: "OUTBOUND",
      p_actor_id: HOANG_ID,
      p_request_id: null,
    });
    expect(ensure2.data.checklist_id).toBe(checklistId);
    expect(ensure2.data.created).toBe(false);

    // 2. Find a KITCHEN item & its PREPARE step
    const itemsRes = await client
      .from("checklist_items")
      .select("id, version")
      .eq("checklist_id", checklistId)
      .eq("source_snapshot", "KITCHEN")
      .limit(1)
      .single();
    expect(itemsRes.error).toBeNull();
    const ciId = itemsRes.data!.id as string;
    const ciVersion = Number(itemsRes.data!.version);

    const stepRes = await client
      .from("checklist_steps")
      .select("id, version")
      .eq("checklist_item_id", ciId)
      .eq("step", "PREPARE")
      .single();
    expect(stepRes.error).toBeNull();
    const stepVersion = Number(stepRes.data!.version);

    // 3. Report shortage on PREPARE with requestId
    const reqId = `pglite-req-${crypto.randomUUID()}`;
    const hash = crypto.createHash("sha256").update("shortage-1").digest("hex");

    const upd1 = await client.rpc("rpc_update_checklist_step", {
      p_checklist_item_id: ciId,
      p_step: "PREPARE",
      p_state: "SHORT",
      p_actual_qty: 2,
      p_location_note: "Thùng xanh test",
      p_note: "Thiếu 1 kg",
      p_expected_step_version: stepVersion,
      p_expected_item_version: ciVersion,
      p_actor_id: SANG_ID,
      p_request_id: reqId,
      p_payload_hash: hash,
      p_shortage_priority: "URGENT",
      p_policy_deadline_at: null,
    });
    expect(upd1.error).toBeNull();
    expect(upd1.data.ok).toBe(true);
    expect(upd1.data.task_created).toBe(true);

    // 4. Retry with same requestId + hash returns cached result
    const updRetry = await client.rpc("rpc_update_checklist_step", {
      p_checklist_item_id: ciId,
      p_step: "PREPARE",
      p_state: "SHORT",
      p_actual_qty: 2,
      p_location_note: "Thùng xanh test",
      p_note: "Thiếu 1 kg",
      p_expected_step_version: stepVersion,
      p_expected_item_version: ciVersion,
      p_actor_id: SANG_ID,
      p_request_id: reqId,
      p_payload_hash: hash,
      p_shortage_priority: "URGENT",
      p_policy_deadline_at: null,
    });
    expect(updRetry.data.ok).toBe(true);
    expect(updRetry.data.task_id).toBe(upd1.data.task_id);

    // 5. Stale version returns CONFLICT
    const updStale = await client.rpc("rpc_update_checklist_step", {
      p_checklist_item_id: ciId,
      p_step: "PREPARE",
      p_state: "DONE",
      p_actual_qty: 3,
      p_location_note: "Thùng xanh test",
      p_note: "",
      p_expected_step_version: stepVersion,
      p_expected_item_version: ciVersion,
      p_actor_id: HOANG_ID,
      p_request_id: `pglite-req-${crypto.randomUUID()}`,
      p_payload_hash: "other-hash",
      p_shortage_priority: "HIGH",
      p_policy_deadline_at: null,
    });
    expect(updStale.data.ok).toBe(false);
    expect(updStale.data.error_code).toBe("CONFLICT");

    // Cleanup test checklist & task
    if (upd1.data.task_id) {
      await client.from("tasks").delete().eq("id", upd1.data.task_id);
    }
    await client.from("checklists").delete().eq("id", checklistId);
  });

  it("subtracts kitchen inventory on PICKUP and adds branch inventory on RETURN", async () => {
    const KITCHEN_ID = "11111111-1111-4111-8111-111111111101";
    const THIT_NUONG_ID = "44444444-4444-4444-8444-444444444401";
    const SYNC_DATE = "2099-03-10";

    await client.from("checklists").delete().eq("business_date", SYNC_DATE);

    // Ensure OUTBOUND & RETURN checklists for Phước Hải
    const outRes = await client.rpc("rpc_ensure_checklist", {
      p_business_date: SYNC_DATE,
      p_branch_id: PHUOC_HAI_ID,
      p_shift_id: SHIFT_MORNING_ID,
      p_direction: "OUTBOUND",
      p_actor_id: HOANG_ID,
      p_request_id: null,
    });
    const retRes = await client.rpc("rpc_ensure_checklist", {
      p_business_date: SYNC_DATE,
      p_branch_id: PHUOC_HAI_ID,
      p_shift_id: SHIFT_MORNING_ID,
      p_direction: "RETURN",
      p_actor_id: HOANG_ID,
      p_request_id: null,
    });

    // Set initial kitchen stock = 5 for this test
    await client.rpc("rpc_record_inventory_movement", {
      p_item_id: THIT_NUONG_ID,
      p_location_id: KITCHEN_ID,
      p_movement_type: "STOCKTAKE",
      p_qty: 5,
      p_min_threshold: null,
      p_clear_threshold: false,
      p_note: "test setup",
      p_actor_id: SANG_ID,
      p_request_id: null,
    });

    const beforeKitchen = await client
      .from("inventory_balances")
      .select("qty_on_hand")
      .eq("item_id", THIT_NUONG_ID)
      .eq("location_id", KITCHEN_ID)
      .maybeSingle();
    const startKitchenQty = Number(beforeKitchen.data?.qty_on_hand ?? 0);
    expect(startKitchenQty).toBe(5);

    // 1. Tick PICKUP for Thịt nướng (1 bịch) -> subtracts 1 from Bếp
    const outCi = await client
      .from("checklist_items")
      .select("id, version")
      .eq("checklist_id", outRes.data.checklist_id)
      .eq("item_id", THIT_NUONG_ID)
      .single();
    const pickStep = await client
      .from("checklist_steps")
      .select("id, version")
      .eq("checklist_item_id", outCi.data!.id)
      .eq("step", "PICKUP")
      .single();

    const pickUpd = await client.rpc("rpc_update_checklist_step", {
      p_checklist_item_id: outCi.data!.id,
      p_step: "PICKUP",
      p_state: "DONE",
      p_actual_qty: 1,
      p_location_note: null,
      p_note: "",
      p_expected_step_version: Number(pickStep.data!.version),
      p_expected_item_version: Number(outCi.data!.version),
      p_actor_id: HOANG_ID,
      p_request_id: `sync-pick-${crypto.randomUUID()}`,
      p_payload_hash: "pick-hash",
      p_shortage_priority: "HIGH",
      p_policy_deadline_at: null,
    });
    expect(pickUpd.data.ok).toBe(true);

    const afterKitchen = await client
      .from("inventory_balances")
      .select("qty_on_hand")
      .eq("item_id", THIT_NUONG_ID)
      .eq("location_id", KITCHEN_ID)
      .single();
    expect(Number(afterKitchen.data!.qty_on_hand)).toBe(Math.max(startKitchenQty - 1, 0));

    // 2. Tick RETURN for Thịt nướng (0.5 bịch) -> adds 0.5 to Phước Hải branch inventory
    const beforeBranch = await client
      .from("inventory_balances")
      .select("qty_on_hand")
      .eq("item_id", THIT_NUONG_ID)
      .eq("location_id", PHUOC_HAI_ID)
      .maybeSingle();
    const startBranchQty = Number(beforeBranch.data?.qty_on_hand ?? 0);

    const retCi = await client
      .from("checklist_items")
      .select("id, version")
      .eq("checklist_id", retRes.data.checklist_id)
      .eq("item_id", THIT_NUONG_ID)
      .single();
    const retStep = await client
      .from("checklist_steps")
      .select("id, version")
      .eq("checklist_item_id", retCi.data!.id)
      .eq("step", "RETURN")
      .single();

    const retUpd = await client.rpc("rpc_update_checklist_step", {
      p_checklist_item_id: retCi.data!.id,
      p_step: "RETURN",
      p_state: "DONE",
      p_actual_qty: 0.5,
      p_location_note: "Tủ mát",
      p_note: "Còn dư nửa bịch",
      p_expected_step_version: Number(retStep.data!.version),
      p_expected_item_version: Number(retCi.data!.version),
      p_actor_id: HOANG_ID,
      p_request_id: `sync-ret-${crypto.randomUUID()}`,
      p_payload_hash: "ret-hash",
      p_shortage_priority: "HIGH",
      p_policy_deadline_at: null,
    });
    expect(retUpd.data.ok).toBe(true);

    const afterBranch = await client
      .from("inventory_balances")
      .select("qty_on_hand")
      .eq("item_id", THIT_NUONG_ID)
      .eq("location_id", PHUOC_HAI_ID)
      .single();
    expect(Number(afterBranch.data!.qty_on_hand)).toBe(startBranchQty + 0.5);

    // Cleanup test records so local DB stays completely clean
    await client.from("checklists").delete().eq("business_date", SYNC_DATE);
    await client.from("inventory_movements").delete().eq("item_id", THIT_NUONG_ID);
    await client.from("inventory_balances").delete().eq("item_id", THIT_NUONG_ID);
    await client.from("activity_logs").delete().eq("entity_type", "inventory_balance");
  });
});
