-- Lõi Operations — 0004 Sync Checklist PICKUP/RETURN with Inventory
-- - PICKUP (hàng bếp): trừ hàng tồn tại Bếp (có bù trừ chính xác khi sửa SL hoặc bỏ tick)
-- - RETURN: cộng hàng tồn vào chi nhánh tương ứng (v_cl.branch_id)

alter table public.inventory_movements
  drop constraint if exists inventory_movements_movement_type_check;

alter table public.inventory_movements
  add constraint inventory_movements_movement_type_check check (
    movement_type in (
      'IN_PURCHASE',
      'IN_PRODUCED',
      'STOCKTAKE',
      'OUT_USE',
      'DAMAGED',
      'THRESHOLD_SET',
      'RETURN_IN'
    )
  );

create or replace function public.rpc_update_checklist_step(
  p_checklist_item_id uuid,
  p_step text,
  p_state text,
  p_actual_qty numeric(12,3),
  p_location_note text,
  p_note text,
  p_expected_step_version integer,
  p_expected_item_version integer,
  p_actor_id uuid,
  p_request_id text,
  p_payload_hash text,
  p_shortage_priority text default 'HIGH',
  p_policy_deadline_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_receipt record;
  v_ci record;
  v_cl record;
  v_step record;
  v_prepare_step record;
  v_before jsonb;
  v_after jsonb;
  v_prev_qty numeric(12,3) := 0;
  v_new_qty numeric(12,3) := 0;
  v_qty_diff numeric(12,3) := 0;
  v_effective_actual numeric(12,3);
  v_exception_flag text := null;
  v_shortage_qty numeric(12,3) := null;
  v_existing_task record;
  v_task_id uuid := null;
  v_task_created boolean := false;
  v_task_updated boolean := false;
  v_new_step_version integer;
  v_now timestamptz := now();
  v_result jsonb;
  v_confirmed_by uuid;
  v_confirmed_at timestamptz;
  v_clean_location text;
  v_shortage_title text;
  v_step_label text;
  v_inv_loc_id uuid;
  v_branch_name text;
  v_bal record;
  v_bal_before numeric(12,3);
  v_bal_after numeric(12,3);
  v_inv_delta numeric(12,3);
  v_inv_type text;
  v_inv_note text;
begin
  -- 1. Check idempotency receipt
  if p_request_id is not null then
    select * into v_receipt
    from public.mutation_receipts
    where request_id = p_request_id;

    if found then
      if v_receipt.actor_id <> p_actor_id
         or v_receipt.operation <> 'UPDATE_CHECKLIST_STEP'
         or v_receipt.payload_hash <> p_payload_hash then
        return jsonb_build_object(
          'ok', false,
          'error_code', 'IDEMPOTENCY_CONFLICT',
          'message', 'requestId đã được sử dụng cho thao tác hoặc nội dung khác.'
        );
      end if;
      return v_receipt.result;
    end if;
  end if;

  -- 2. Lock checklist_item and step
  select * into v_ci
  from public.checklist_items
  where id = p_checklist_item_id
  for update;

  if not found or v_ci.removed_at is not null then
    return jsonb_build_object(
      'ok', false,
      'error_code', 'NOT_FOUND',
      'message', 'Không tìm thấy dòng checklist đang hoạt động.'
    );
  end if;

  select * into v_cl
  from public.checklists
  where id = v_ci.checklist_id;

  select * into v_step
  from public.checklist_steps
  where checklist_item_id = p_checklist_item_id
    and step = p_step
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error_code', 'NOT_FOUND',
      'message', 'Không tìm thấy công đoạn phù hợp cho dòng này.'
    );
  end if;

  -- 3. Optimistic concurrency check
  if v_step.version <> p_expected_step_version
     or (p_expected_item_version is not null and v_ci.version <> p_expected_item_version) then
    return jsonb_build_object(
      'ok', false,
      'error_code', 'CONFLICT',
      'message', 'Dữ liệu đã được người khác cập nhật. Vui lòng tải lại trước khi xác nhận.',
      'current_step', to_jsonb(v_step),
      'current_item', to_jsonb(v_ci)
    );
  end if;

  v_before := to_jsonb(v_step);

  -- Capture previous effective quantity for inventory delta calculation
  if v_step.state in ('DONE', 'SHORT') then
    v_prev_qty := coalesce(v_step.actual_qty, 0);
  else
    v_prev_qty := 0;
  end if;

  -- 4. Determine actual_qty, confirmation metadata, and exception flag
  v_clean_location := nullif(trim(coalesce(p_location_note, '')), '');

  if p_state = 'PENDING' then
    v_effective_actual := null;
    v_confirmed_by := null;
    v_confirmed_at := null;
    v_exception_flag := null;
  else
    if p_state = 'DONE' and p_actual_qty is null and v_ci.quantity_mode = 'EXACT' then
      v_effective_actual := v_ci.requested_qty;
    else
      v_effective_actual := p_actual_qty;
    end if;
    v_confirmed_by := p_actor_id;
    v_confirmed_at := v_now;

    if p_step = 'PICKUP' and v_ci.source_snapshot = 'KITCHEN' then
      select * into v_prepare_step
      from public.checklist_steps
      where checklist_item_id = p_checklist_item_id
        and step = 'PREPARE';

      if found and v_prepare_step.state = 'PENDING' then
        v_exception_flag := 'PICKUP_WITHOUT_PREPARE';
      end if;
    end if;
  end if;

  if p_state in ('DONE', 'SHORT') then
    v_new_qty := coalesce(v_effective_actual, 0);
  else
    v_new_qty := 0;
  end if;

  v_new_step_version := v_step.version + 1;

  update public.checklist_steps
  set
    state = p_state,
    actual_qty = v_effective_actual,
    location_note = case
      when p_state = 'PENDING' then null
      else v_clean_location
    end,
    note = coalesce(p_note, ''),
    exception_flag = v_exception_flag,
    confirmed_by = v_confirmed_by,
    confirmed_at = v_confirmed_at,
    version = v_new_step_version,
    updated_at = v_now
  where id = v_step.id
  returning * into v_step;

  v_after := to_jsonb(v_step);

  if p_state in ('DONE', 'SHORT') and v_ci.needs_recheck = true then
    update public.checklist_items
    set needs_recheck = false,
        updated_at = v_now
    where id = v_ci.id;
  end if;

  -- 4b. Sync Inventory for KITCHEN items:
  -- - PICKUP: subtract from Bếp (KITCHEN)
  -- - RETURN: add to Chi nhánh (v_cl.branch_id)
  v_qty_diff := v_new_qty - v_prev_qty;

  if v_qty_diff <> 0 and v_ci.source_snapshot = 'KITCHEN' and p_step in ('PICKUP', 'RETURN') then
    select name into v_branch_name from public.locations where id = v_cl.branch_id;

    if p_step = 'PICKUP' then
      select id into v_inv_loc_id
      from public.locations
      where type = 'KITCHEN' and active = true
      order by created_at asc
      limit 1;

      v_inv_delta := -v_qty_diff;
      v_inv_type := 'OUT_USE';
      v_inv_note := format('Lấy hàng đi (%s)', coalesce(v_branch_name, 'Chi nhánh'));
    else
      -- RETURN adds to the branch's inventory
      v_inv_loc_id := v_cl.branch_id;
      v_inv_delta := v_qty_diff;
      v_inv_type := 'RETURN_IN';
      v_inv_note := format('Đem hàng về (%s)', coalesce(v_branch_name, 'Chi nhánh'));
    end if;

    if v_inv_loc_id is not null then
      insert into public.inventory_balances (item_id, location_id, qty_on_hand, qty_damaged, updated_by, updated_at)
      values (v_ci.item_id, v_inv_loc_id, 0, 0, p_actor_id, v_now)
      on conflict (item_id, location_id) do nothing;

      select * into v_bal
      from public.inventory_balances
      where item_id = v_ci.item_id and location_id = v_inv_loc_id
      for update;

      v_bal_before := v_bal.qty_on_hand;
      v_bal_after := greatest(v_bal_before + v_inv_delta, 0);

      update public.inventory_balances
      set
        qty_on_hand = v_bal_after,
        updated_by = p_actor_id,
        updated_at = v_now,
        version = version + 1
      where id = v_bal.id;

      insert into public.inventory_movements (
        item_id,
        location_id,
        movement_type,
        delta_qty,
        before_qty,
        after_qty,
        note,
        actor_id
      )
      values (
        v_ci.item_id,
        v_inv_loc_id,
        v_inv_type,
        v_bal_after - v_bal_before,
        v_bal_before,
        v_bal_after,
        v_inv_note,
        p_actor_id
      );
    end if;
  end if;

  -- 5. Update position memory ONLY when confirming PREPARE or RETURN with non-empty location
  if p_state in ('DONE', 'SHORT')
     and p_step in ('PREPARE', 'RETURN')
     and v_clean_location is not null then
    insert into public.position_memory (
      item_id,
      branch_id,
      context,
      location_note,
      observed_by,
      observed_at,
      source_step_id
    )
    values (
      v_ci.item_id,
      v_cl.branch_id,
      p_step,
      v_clean_location,
      p_actor_id,
      v_now,
      v_step.id
    )
    on conflict (item_id, branch_id, context)
    do update set
      location_note = excluded.location_note,
      observed_by = excluded.observed_by,
      observed_at = excluded.observed_at,
      source_step_id = excluded.source_step_id;
  end if;

  -- 6. Handle shortage incident (single open shortage incident per checklist_item)
  if p_state = 'SHORT' then
    if v_ci.requested_qty is not null and v_effective_actual is not null then
      v_shortage_qty := greatest(v_ci.requested_qty - v_effective_actual, 0);
    end if;

    v_step_label := case p_step
      when 'PREPARE' then 'soạn hàng'
      when 'PICKUP' then 'lấy hàng'
      else 'đem về'
    end;

    if v_shortage_qty is not null and v_shortage_qty > 0 then
      v_shortage_title := format(
        'Thiếu %s%s %s (%s)',
        trim(to_char(v_shortage_qty, 'FM999999990.###')),
        case when v_ci.unit_snapshot is not null and v_ci.unit_snapshot <> '' then ' ' || v_ci.unit_snapshot else '' end,
        v_ci.name_snapshot,
        v_step_label
      );
    else
      v_shortage_title := format('Thiếu %s (%s)', v_ci.name_snapshot, v_step_label);
    end if;

    select * into v_existing_task
    from public.tasks
    where checklist_item_id = v_ci.id
      and type = 'INCIDENT'
      and incident_kind = 'SHORTAGE'
      and status in ('OPEN', 'IN_PROGRESS')
    for update;

    if found then
      v_task_id := v_existing_task.id;
      v_task_updated := true;

      update public.tasks
      set
        quantity = coalesce(v_shortage_qty, quantity),
        title = v_shortage_title,
        description = case
          when coalesce(p_note, '') <> '' then p_note
          else description
        end,
        version = version + 1,
        updated_at = v_now
      where id = v_existing_task.id;

      insert into public.task_events (task_id, actor_id, event_type, payload)
      values (
        v_existing_task.id,
        p_actor_id,
        'SHORTAGE_STEP_UPDATED',
        jsonb_build_object(
          'step', p_step,
          'actual_qty', v_effective_actual,
          'requested_qty', v_ci.requested_qty,
          'shortage_qty', v_shortage_qty,
          'note', coalesce(p_note, '')
        )
      );
    else
      insert into public.tasks (
        type,
        incident_kind,
        title,
        description,
        location_id,
        checklist_item_id,
        first_step,
        item_id,
        quantity,
        unit,
        business_date,
        shift_id,
        priority,
        status,
        created_by,
        policy_deadline_at
      )
      values (
        'INCIDENT',
        'SHORTAGE',
        v_shortage_title,
        coalesce(p_note, ''),
        v_cl.branch_id,
        v_ci.id,
        p_step,
        v_ci.item_id,
        v_shortage_qty,
        v_ci.unit_snapshot,
        v_cl.business_date,
        v_cl.shift_id,
        coalesce(p_shortage_priority, 'HIGH'),
        'OPEN',
        p_actor_id,
        p_policy_deadline_at
      )
      returning id into v_task_id;

      v_task_created := true;

      insert into public.task_events (task_id, actor_id, event_type, payload)
      values (
        v_task_id,
        p_actor_id,
        'CREATED_FROM_SHORTAGE',
        jsonb_build_object(
          'step', p_step,
          'actual_qty', v_effective_actual,
          'requested_qty', v_ci.requested_qty,
          'shortage_qty', v_shortage_qty,
          'note', coalesce(p_note, '')
        )
      );
    end if;
  else
    select * into v_existing_task
    from public.tasks
    where checklist_item_id = v_ci.id
      and type = 'INCIDENT'
      and incident_kind = 'SHORTAGE'
      and status in ('OPEN', 'IN_PROGRESS')
    limit 1;

    if found then
      v_task_id := v_existing_task.id;
      insert into public.task_events (task_id, actor_id, event_type, payload)
      values (
        v_existing_task.id,
        p_actor_id,
        'LINKED_STEP_CHANGED',
        jsonb_build_object(
          'step', p_step,
          'new_state', p_state,
          'actual_qty', v_effective_actual,
          'note', coalesce(p_note, '')
        )
      );
    end if;
  end if;

  -- 7. Write audit log
  insert into public.activity_logs (
    actor_id,
    entity_type,
    entity_id,
    action,
    before,
    after,
    request_id
  )
  values (
    p_actor_id,
    'checklist_step',
    v_step.id,
    'STEP_UPDATED',
    v_before,
    v_after,
    p_request_id
  );

  v_result := jsonb_build_object(
    'ok', true,
    'step', v_after,
    'checklist_id', v_cl.id,
    'branch_id', v_cl.branch_id,
    'business_date', v_cl.business_date,
    'shift_id', v_cl.shift_id,
    'direction', v_cl.direction,
    'shortage_qty', v_shortage_qty,
    'task_id', v_task_id,
    'task_created', v_task_created,
    'task_updated', v_task_updated
  );

  -- 8. Store idempotency receipt
  if p_request_id is not null then
    insert into public.mutation_receipts (
      request_id,
      actor_id,
      operation,
      payload_hash,
      result
    )
    values (
      p_request_id,
      p_actor_id,
      'UPDATE_CHECKLIST_STEP',
      p_payload_hash,
      v_result
    );
  end if;

  return v_result;
end;
$$;

