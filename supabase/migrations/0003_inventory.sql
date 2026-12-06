-- Lõi Operations — 0003 Inventory (Hàng tồn: Bếp, Phước Hải, Đất Đỏ, Bao bì & Than)
-- Không tự trừ tồn kho từ tick checklist; mọi biến động lưu sổ inventory_movements.

create table if not exists public.inventory_balances (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  location_id uuid not null references public.locations(id) on delete cascade,
  qty_on_hand numeric(12,3) not null default 0 check (qty_on_hand >= 0),
  qty_damaged numeric(12,3) not null default 0 check (qty_damaged >= 0),
  min_threshold numeric(12,3) null check (min_threshold is null or min_threshold >= 0),
  note text not null default '',
  updated_by uuid null references public.employees(id) on delete set null,
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (item_id, location_id)
);

create index if not exists idx_inventory_balances_location
  on public.inventory_balances (location_id, item_id);

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  location_id uuid not null references public.locations(id) on delete cascade,
  movement_type text not null check (
    movement_type in ('IN_PURCHASE', 'IN_PRODUCED', 'STOCKTAKE', 'OUT_USE', 'DAMAGED', 'THRESHOLD_SET')
  ),
  delta_qty numeric(12,3) not null default 0,
  before_qty numeric(12,3) not null default 0,
  after_qty numeric(12,3) not null default 0,
  note text not null default '',
  actor_id uuid not null references public.employees(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_inventory_movements_time
  on public.inventory_movements (created_at desc);

create index if not exists idx_inventory_movements_item_loc
  on public.inventory_movements (item_id, location_id, created_at desc);

alter table public.inventory_balances enable row level security;
alter table public.inventory_movements enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on table public.inventory_balances, public.inventory_movements from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table public.inventory_balances, public.inventory_movements from authenticated;
  end if;
end $$;

-- Atomic RPC for inventory movements & threshold updates
create or replace function public.rpc_record_inventory_movement(
  p_item_id uuid,
  p_location_id uuid,
  p_movement_type text,
  p_qty numeric(12,3),
  p_min_threshold numeric(12,3),
  p_clear_threshold boolean,
  p_note text,
  p_actor_id uuid,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bal record;
  v_before jsonb;
  v_after jsonb;
  v_before_qty numeric(12,3) := 0;
  v_after_qty numeric(12,3) := 0;
  v_delta numeric(12,3) := 0;
  v_damaged numeric(12,3) := 0;
  v_threshold numeric(12,3) := null;
  v_now timestamptz := now();
  v_mov_id uuid;
begin
  -- Ensure balance row exists then lock it
  insert into public.inventory_balances (item_id, location_id, qty_on_hand, qty_damaged, updated_by, updated_at)
  values (p_item_id, p_location_id, 0, 0, p_actor_id, v_now)
  on conflict (item_id, location_id) do nothing;

  select * into v_bal
  from public.inventory_balances
  where item_id = p_item_id and location_id = p_location_id
  for update;

  v_before := to_jsonb(v_bal);
  v_before_qty := v_bal.qty_on_hand;
  v_damaged := v_bal.qty_damaged;
  v_threshold := v_bal.min_threshold;

  if p_movement_type in ('IN_PURCHASE', 'IN_PRODUCED') then
    v_delta := coalesce(p_qty, 0);
    v_after_qty := v_before_qty + v_delta;
  elsif p_movement_type = 'OUT_USE' then
    v_after_qty := greatest(v_before_qty - coalesce(p_qty, 0), 0);
    v_delta := v_after_qty - v_before_qty;
  elsif p_movement_type = 'DAMAGED' then
    v_after_qty := greatest(v_before_qty - coalesce(p_qty, 0), 0);
    v_delta := v_after_qty - v_before_qty;
    v_damaged := v_damaged + coalesce(p_qty, 0);
  elsif p_movement_type = 'STOCKTAKE' then
    v_after_qty := greatest(coalesce(p_qty, 0), 0);
    v_delta := v_after_qty - v_before_qty;
  elsif p_movement_type = 'THRESHOLD_SET' then
    v_after_qty := v_before_qty;
    v_delta := 0;
    if p_clear_threshold then
      v_threshold := null;
    else
      v_threshold := p_min_threshold;
    end if;
  else
    return jsonb_build_object('ok', false, 'error_code', 'VALIDATION', 'message', 'Loại giao dịch tồn kho không hợp lệ.');
  end if;

  update public.inventory_balances
  set
    qty_on_hand = v_after_qty,
    qty_damaged = v_damaged,
    min_threshold = v_threshold,
    note = case when coalesce(trim(p_note), '') <> '' then trim(p_note) else note end,
    updated_by = p_actor_id,
    updated_at = v_now,
    version = version + 1
  where id = v_bal.id
  returning * into v_bal;

  v_after := to_jsonb(v_bal);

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
    p_item_id,
    p_location_id,
    p_movement_type,
    v_delta,
    v_before_qty,
    v_after_qty,
    coalesce(trim(p_note), ''),
    p_actor_id
  )
  returning id into v_mov_id;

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
    'inventory_balance',
    v_bal.id,
    p_movement_type,
    v_before,
    v_after,
    p_request_id
  );

  return jsonb_build_object(
    'ok', true,
    'balance', v_after,
    'movement_id', v_mov_id,
    'is_low', (v_bal.min_threshold is not null and v_bal.qty_on_hand <= v_bal.min_threshold)
  );
end;
$$;

