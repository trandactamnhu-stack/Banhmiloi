-- Lõi Operations MVP — 0002 Transactional RPC Functions
-- All multi-table mutations execute inside PostgreSQL transactions.

-- 1. Ensure checklist (idempotent + carry-forward from most recent prior date)
create or replace function public.rpc_ensure_checklist(
  p_business_date date,
  p_branch_id uuid,
  p_shift_id uuid,
  p_direction text,
  p_actor_id uuid,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing_id uuid;
  v_prev_id uuid;
  v_new_id uuid;
  v_rec record;
  v_new_ci_id uuid;
  v_item_name text;
  v_item_unit text;
  v_item_source text;
  v_item_active boolean;
  v_req_qty numeric(12,3);
  v_qty_mode text;
  v_note text;
  v_sort_order integer;
  v_copied_count integer := 0;
begin
  -- Advisory lock scoped to the unique key to prevent concurrent double-copy
  perform pg_advisory_xact_lock(
    hashtext(p_business_date::text || ':' || p_branch_id::text || ':' || p_shift_id::text || ':' || p_direction)
  );

  select id into v_existing_id
  from public.checklists
  where business_date = p_business_date
    and branch_id = p_branch_id
    and shift_id = p_shift_id
    and direction = p_direction;

  if v_existing_id is not null then
    return jsonb_build_object(
      'checklist_id', v_existing_id,
      'created', false,
      'copied_from_id', null,
      'copied_count', 0
    );
  end if;

  -- Find most recent previous checklist for the same branch, shift, direction
  select id into v_prev_id
  from public.checklists
  where branch_id = p_branch_id
    and shift_id = p_shift_id
    and direction = p_direction
    and business_date < p_business_date
  order by business_date desc
  limit 1;

  insert into public.checklists (
    business_date,
    shift_id,
    branch_id,
    direction,
    copied_from_id,
    created_by
  )
  values (
    p_business_date,
    p_shift_id,
    p_branch_id,
    p_direction,
    v_prev_id,
    p_actor_id
  )
  returning id into v_new_id;

  if v_prev_id is not null then
    for v_rec in
      select
        ci.item_id,
        ci.requested_qty,
        ci.quantity_mode,
        ci.note,
        ci.sort_order,
        ci.carry_forward_payload
      from public.checklist_items ci
      where ci.checklist_id = v_prev_id
        and ci.carry_forward = true
      order by ci.sort_order asc, ci.created_at asc
    loop
      -- Only carry forward items that are still active in catalog
      select name, unit, source, active
        into v_item_name, v_item_unit, v_item_source, v_item_active
      from public.items
      where id = v_rec.item_id;

      if v_item_active is not true then
        continue;
      end if;

      -- Read from carry_forward_payload if present, else fallback to row fields
      if v_rec.carry_forward_payload is not null then
        v_req_qty := case
          when v_rec.carry_forward_payload ? 'requested_qty'
               and v_rec.carry_forward_payload->>'requested_qty' is not null
          then (v_rec.carry_forward_payload->>'requested_qty')::numeric(12,3)
          else null
        end;
        v_qty_mode := coalesce(v_rec.carry_forward_payload->>'quantity_mode', v_rec.quantity_mode);
        v_note := coalesce(v_rec.carry_forward_payload->>'note', '');
        v_sort_order := coalesce((v_rec.carry_forward_payload->>'sort_order')::integer, v_rec.sort_order);
      else
        v_req_qty := v_rec.requested_qty;
        v_qty_mode := v_rec.quantity_mode;
        v_note := v_rec.note;
        v_sort_order := v_rec.sort_order;
      end if;

      if v_qty_mode = 'EXACT' and v_req_qty is null then
        v_qty_mode := 'CHECK_ONLY';
      end if;

      insert into public.checklist_items (
        checklist_id,
        item_id,
        name_snapshot,
        unit_snapshot,
        source_snapshot,
        requested_qty,
        quantity_mode,
        note,
        sort_order,
        carry_forward,
        carry_forward_payload,
        created_by
      )
      values (
        v_new_id,
        v_rec.item_id,
        v_item_name,
        v_item_unit,
        v_item_source,
        v_req_qty,
        v_qty_mode,
        v_note,
        v_sort_order,
        true,
        jsonb_build_object(
          'item_id', v_rec.item_id,
          'requested_qty', v_req_qty,
          'quantity_mode', v_qty_mode,
          'note', v_note,
          'sort_order', v_sort_order
        ),
        p_actor_id
      )
      returning id into v_new_ci_id;

      -- Create clean PENDING steps based on direction and item source
      if p_direction = 'OUTBOUND' then
        if v_item_source = 'KITCHEN' then
          insert into public.checklist_steps (checklist_item_id, step, state)
          values
            (v_new_ci_id, 'PREPARE', 'PENDING'),
            (v_new_ci_id, 'PICKUP', 'PENDING');
        else
          -- SUPPLIER items do not have PREPARE step
          insert into public.checklist_steps (checklist_item_id, step, state)
          values
            (v_new_ci_id, 'PICKUP', 'PENDING');
        end if;
      else
        -- RETURN direction has only RETURN step
        insert into public.checklist_steps (checklist_item_id, step, state)
        values
          (v_new_ci_id, 'RETURN', 'PENDING');
      end if;

      v_copied_count := v_copied_count + 1;
    end loop;
  end if;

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
    'checklist',
    v_new_id,
    'ENSURE_CREATED',
    null,
    jsonb_build_object(
      'business_date', p_business_date,
      'branch_id', p_branch_id,
      'shift_id', p_shift_id,
      'direction', p_direction,
      'copied_from_id', v_prev_id,
      'copied_count', v_copied_count
    ),
    p_request_id
  );

  return jsonb_build_object(
    'checklist_id', v_new_id,
    'created', true,
    'copied_from_id', v_prev_id,
    'copied_count', v_copied_count
  );
end;
$$;

-- 2. Update checklist step (atomic concurrency + idempotency + position memory + shortage incident + audit)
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

    -- Exception check: PICKUP confirmed while PREPARE is still PENDING (for KITCHEN outbound)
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

  -- Preserve existing location_note if not explicitly replaced on non-PENDING update?
  -- Actually caller passes location_note explicitly (null if cleared/empty).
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

  -- Clear needs_recheck on checklist_item if confirmed again
  if p_state in ('DONE', 'SHORT') and v_ci.needs_recheck = true then
    update public.checklist_items
    set needs_recheck = false,
        updated_at = v_now
    where id = v_ci.id;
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
    -- If step was previously SHORT and now updated to DONE/PENDING, record event on any open shortage task
    -- without silently closing/deleting the task!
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

