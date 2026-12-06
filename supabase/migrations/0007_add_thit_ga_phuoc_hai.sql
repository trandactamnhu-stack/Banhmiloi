-- Lõi Operations — 0007 Add Thịt gà (chỉ Phước Hải - mục Bánh mì, Soạn hàng đi & về; Đất Đỏ không bán)

-- 1. Thêm hoặc cập nhật Thịt gà (dùng lại ID sẵn có nếu đã tạo trên web trước đó)
do $$
declare
  v_existing_id uuid;
begin
  select id into v_existing_id
  from public.items
  where lower(trim(name)) = 'thịt gà' and active = true
  limit 1;

  if v_existing_id is not null then
    update public.items
    set category = 'Bánh mì',
        unit = coalesce(nullif(trim(unit), ''), 'bịch'),
        source = 'KITCHEN',
        note = 'Chỉ bán tại Phước Hải'
    where id = v_existing_id;
  else
    insert into public.items (id, name, category, unit, source, note, active)
    values (
      '44444444-4444-4444-8444-444444444439',
      'Thịt gà',
      'Bánh mì',
      'bịch',
      'KITCHEN',
      'Chỉ bán tại Phước Hải',
      true
    );
  end if;
end $$;

-- 2. Cập nhật rpc_ensure_checklist: fallback mặc định chỉ đưa Thịt gà vào Phước Hải (không đưa vào Đất Đỏ)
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
  v_branch_name text;
  v_is_phuoc_hai boolean := false;
  v_order integer := 0;
  v_def_item record;
begin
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

  select c.id into v_prev_id
  from public.checklists c
  where c.branch_id = p_branch_id
    and c.shift_id = p_shift_id
    and c.direction = p_direction
    and c.business_date < p_business_date
    and exists (
      select 1 from public.checklist_items ci
      where ci.checklist_id = c.id and ci.carry_forward = true
    )
  order by c.business_date desc
  limit 1;

  if v_prev_id is null then
    select c.id into v_prev_id
    from public.checklists c
    where c.branch_id = p_branch_id
      and c.direction = p_direction
      and exists (
        select 1 from public.checklist_items ci
        where ci.checklist_id = c.id and ci.carry_forward = true
      )
    order by c.business_date desc, c.created_at desc
    limit 1;
  end if;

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
      select name, unit, source, active
        into v_item_name, v_item_unit, v_item_source, v_item_active
      from public.items
      where id = v_rec.item_id;

      if v_item_active is not true then
        continue;
      end if;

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

      if p_direction = 'OUTBOUND' then
        if v_item_source = 'KITCHEN' then
          insert into public.checklist_steps (checklist_item_id, step, state)
          values
            (v_new_ci_id, 'PREPARE', 'PENDING'),
            (v_new_ci_id, 'PICKUP', 'PENDING');
        else
          insert into public.checklist_steps (checklist_item_id, step, state)
          values
            (v_new_ci_id, 'PICKUP', 'PENDING');
        end if;
      else
        insert into public.checklist_steps (checklist_item_id, step, state)
        values
          (v_new_ci_id, 'RETURN', 'PENDING');
      end if;

      v_copied_count := v_copied_count + 1;
    end loop;
  else
    select name into v_branch_name from public.locations where id = p_branch_id;
    v_is_phuoc_hai := coalesce(v_branch_name, '') ilike '%Phước Hải%';

    for v_def_item in
      select id, name, category, unit, source
      from public.items
      where active = true
        and id not in (
          '44444444-4444-4444-8444-444444444418',
          '44444444-4444-4444-8444-444444444419',
          '44444444-4444-4444-8444-444444444420',
          '44444444-4444-4444-8444-444444444421',
          '44444444-4444-4444-8444-444444444422',
          '44444444-4444-4444-8444-444444444423',
          '44444444-4444-4444-8444-444444444426'
        )
        and (not v_is_phuoc_hai or id <> '44444444-4444-4444-8444-444444444438')
        -- Đất Đỏ không bán Thịt gà, không có Spatula & Muỗng lấy thịt
        and (
          v_is_phuoc_hai
          or (
            lower(trim(name)) <> 'thịt gà'
            and id not in (
              '44444444-4444-4444-8444-444444444435',
              '44444444-4444-4444-8444-444444444436'
            )
          )
        )
        and (p_direction = 'OUTBOUND' or source = 'KITCHEN')
      order by
        case category
          when 'Bánh mì' then 1
          when 'Nước' then 2
          else 3
        end,
        case
          when id = '44444444-4444-4444-8444-444444444401' then 1
          when lower(trim(name)) = 'thịt gà' then 2
          when id = '44444444-4444-4444-8444-444444444438' then 35
          when id = '44444444-4444-4444-8444-444444444437' then 99
          else 10
        end,
        id asc
    loop
      v_order := v_order + 1;

      if p_direction = 'OUTBOUND' then
        if v_def_item.source = 'KITCHEN' and v_def_item.category in ('Bánh mì', 'Nước') then
          v_qty_mode := 'EXACT';
          if v_is_phuoc_hai then
            v_req_qty := case when v_def_item.id = '44444444-4444-4444-8444-444444444407' then 7 else 1 end;
          else
            v_req_qty := case
              when v_def_item.id = '44444444-4444-4444-8444-444444444401' then 3
              when v_def_item.id = '44444444-4444-4444-8444-444444444403' then 2
              when v_def_item.id = '44444444-4444-4444-8444-444444444407' then 15
              when v_def_item.id = '44444444-4444-4444-8444-444444444411' then 2
              else 1
            end;
          end if;
        elsif v_def_item.id = '44444444-4444-4444-8444-444444444437' then
          v_qty_mode := 'EXACT';
          v_req_qty := case when v_is_phuoc_hai then 1 else 2 end;
        else
          v_req_qty := null;
          v_qty_mode := 'CHECK_ONLY';
        end if;
      else
        if v_def_item.category in ('Bánh mì', 'Nước') then
          v_req_qty := null;
          v_qty_mode := 'REMAINDER';
        elsif v_def_item.id = '44444444-4444-4444-8444-444444444437' then
          v_qty_mode := 'EXACT';
          v_req_qty := case when v_is_phuoc_hai then 1 else 2 end;
        else
          v_req_qty := null;
          v_qty_mode := 'CHECK_ONLY';
        end if;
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
        v_def_item.id,
        v_def_item.name,
        v_def_item.unit,
        v_def_item.source,
        v_req_qty,
        v_qty_mode,
        '',
        v_order,
        true,
        jsonb_build_object(
          'item_id', v_def_item.id,
          'requested_qty', v_req_qty,
          'quantity_mode', v_qty_mode,
          'note', '',
          'sort_order', v_order
        ),
        p_actor_id
      )
      returning id into v_new_ci_id;

      if p_direction = 'OUTBOUND' then
        if v_def_item.source = 'KITCHEN' then
          insert into public.checklist_steps (checklist_item_id, step, state)
          values
            (v_new_ci_id, 'PREPARE', 'PENDING'),
            (v_new_ci_id, 'PICKUP', 'PENDING');
        else
          insert into public.checklist_steps (checklist_item_id, step, state)
          values
            (v_new_ci_id, 'PICKUP', 'PENDING');
        end if;
      else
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

-- 3. Tự động thêm Thịt gà vào toàn bộ danh sách Mang đi & Đem về hiện có của Phước Hải (không thêm vào Đất Đỏ)
do $$
declare
  v_cl record;
  v_ci_id uuid;
  v_thit_ga_id uuid;
  v_thit_ga_unit text;
  v_req_qty numeric(12,3);
  v_qty_mode text;
begin
  select id, unit into v_thit_ga_id, v_thit_ga_unit
  from public.items
  where lower(trim(name)) = 'thịt gà' and active = true
  limit 1;

  if v_thit_ga_id is null then
    return;
  end if;

  for v_cl in
    select c.id, c.direction
    from public.checklists c
    join public.locations l on l.id = c.branch_id
    where l.name ilike '%Phước Hải%'
      and not exists (
        select 1 from public.checklist_items ci
        where ci.checklist_id = c.id
          and ci.item_id = v_thit_ga_id
          and ci.removed_at is null
      )
  loop
    v_req_qty := case when v_cl.direction = 'OUTBOUND' then 1 else null end;
    v_qty_mode := case when v_cl.direction = 'OUTBOUND' then 'EXACT' else 'REMAINDER' end;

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
      carry_forward_payload
    )
    values (
      v_cl.id,
      v_thit_ga_id,
      'Thịt gà',
      coalesce(v_thit_ga_unit, 'bịch'),
      'KITCHEN',
      v_req_qty,
      v_qty_mode,
      '',
      2,
      true,
      jsonb_build_object(
        'item_id', v_thit_ga_id,
        'requested_qty', v_req_qty,
        'quantity_mode', v_qty_mode,
        'note', '',
        'sort_order', 2
      )
    )
    returning id into v_ci_id;

    if v_cl.direction = 'OUTBOUND' then
      insert into public.checklist_steps (checklist_item_id, step, state)
      values
        (v_ci_id, 'PREPARE', 'PENDING'),
        (v_ci_id, 'PICKUP', 'PENDING');
    else
      insert into public.checklist_steps (checklist_item_id, step, state)
      values
        (v_ci_id, 'RETURN', 'PENDING');
    end if;
  end loop;
end $$;

