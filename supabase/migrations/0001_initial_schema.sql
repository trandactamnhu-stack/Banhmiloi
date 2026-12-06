-- Lõi Operations MVP — 0001 Initial Schema
-- PostgreSQL / Supabase migration

create extension if not exists pgcrypto;

-- 1. Employees
create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  display_name text not null,
  active boolean not null default true,
  employee_code text null,
  is_coordinator boolean not null default false,
  created_at timestamptz not null default now()
);

-- 2. Locations (KITCHEN / BRANCH)
create table if not exists public.locations (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  type text not null check (type in ('KITCHEN', 'BRANCH')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. Employee-Location mapping (many-to-many)
create table if not exists public.employee_locations (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  location_id uuid not null references public.locations(id) on delete cascade,
  role_label text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (employee_id, location_id)
);

-- 4. Shift schedules (configurable)
create table if not exists public.shift_schedules (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  location_id uuid null references public.locations(id) on delete set null,
  start_local time not null,
  end_local time not null,
  active boolean not null default true,
  weekdays smallint[] null,
  timezone text not null default 'Asia/Ho_Chi_Minh',
  remind_before_minutes integer null check (remind_before_minutes is null or remind_before_minutes >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- 5. Catalog items (no user-facing item code)
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text null,
  unit text null,
  source text not null check (source in ('KITCHEN', 'SUPPLIER')),
  supplier_name text null,
  supplier_phone text null,
  supplier_location text null,
  note text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_items_active_name
  on public.items (lower(trim(name)))
  where active = true;

-- 6. Checklists (per date + branch + shift + direction)
create table if not exists public.checklists (
  id uuid primary key default gen_random_uuid(),
  business_date date not null,
  shift_id uuid not null references public.shift_schedules(id),
  branch_id uuid not null references public.locations(id),
  direction text not null check (direction in ('OUTBOUND', 'RETURN')),
  copied_from_id uuid null references public.checklists(id) on delete set null,
  created_at timestamptz not null default now(),
  created_by uuid null references public.employees(id) on delete set null,
  unique (business_date, branch_id, shift_id, direction)
);

create index if not exists idx_checklists_date_branch_shift
  on public.checklists (business_date desc, branch_id, shift_id, direction);

-- 7. Checklist items (with carry-forward payload & optimistic version)
create table if not exists public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  checklist_id uuid not null references public.checklists(id) on delete cascade,
  item_id uuid not null references public.items(id),
  name_snapshot text not null,
  unit_snapshot text null,
  source_snapshot text not null check (source_snapshot in ('KITCHEN', 'SUPPLIER')),
  requested_qty numeric(12,3) null check (requested_qty is null or requested_qty >= 0),
  quantity_mode text not null default 'CHECK_ONLY' check (quantity_mode in ('EXACT', 'CHECK_ONLY', 'REMAINDER')),
  note text not null default '',
  sort_order integer not null default 0,
  carry_forward boolean not null default true,
  carry_forward_payload jsonb null,
  needs_recheck boolean not null default false,
  removed_at timestamptz null,
  removed_by uuid null references public.employees(id) on delete set null,
  remove_reason text null,
  version integer not null default 1,
  created_by uuid null references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_exact_requires_qty check (quantity_mode <> 'EXACT' or requested_qty is not null)
);

create unique index if not exists uq_checklist_items_active_item
  on public.checklist_items (checklist_id, item_id)
  where removed_at is null;

create index if not exists idx_checklist_items_checklist_sort
  on public.checklist_items (checklist_id, sort_order, created_at);

-- 8. Checklist steps (PREPARE / PICKUP / RETURN)
create table if not exists public.checklist_steps (
  id uuid primary key default gen_random_uuid(),
  checklist_item_id uuid not null references public.checklist_items(id) on delete cascade,
  step text not null check (step in ('PREPARE', 'PICKUP', 'RETURN')),
  state text not null default 'PENDING' check (state in ('PENDING', 'DONE', 'SHORT', 'N/A')),
  actual_qty numeric(12,3) null check (actual_qty is null or actual_qty >= 0),
  location_note text null,
  note text not null default '',
  exception_flag text null,
  confirmed_by uuid null references public.employees(id) on delete set null,
  confirmed_at timestamptz null,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  unique (checklist_item_id, step)
);

create index if not exists idx_checklist_steps_item
  on public.checklist_steps (checklist_item_id);

-- 9. Position memory (per item + branch + context)
create table if not exists public.position_memory (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  branch_id uuid not null references public.locations(id) on delete cascade,
  context text not null check (context in ('PREPARE', 'RETURN')),
  location_note text not null,
  observed_by uuid null references public.employees(id) on delete set null,
  observed_at timestamptz not null default now(),
  source_step_id uuid null references public.checklist_steps(id) on delete set null,
  unique (item_id, branch_id, context)
);

create index if not exists idx_position_memory_lookup
  on public.position_memory (branch_id, context, item_id);

-- 10. Tasks (REQUEST / INCIDENT)
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('REQUEST', 'INCIDENT')),
  incident_kind text null check (incident_kind is null or incident_kind in ('SHORTAGE', 'MISSING', 'DELAY', 'OTHER')),
  title text not null,
  description text not null default '',
  location_id uuid not null references public.locations(id),
  checklist_item_id uuid null references public.checklist_items(id) on delete set null,
  first_step text null check (first_step is null or first_step in ('PREPARE', 'PICKUP', 'RETURN')),
  item_id uuid null references public.items(id) on delete set null,
  quantity numeric(12,3) null check (quantity is null or quantity >= 0),
  unit text null,
  business_date date null,
  shift_id uuid null references public.shift_schedules(id) on delete set null,
  priority text not null check (priority in ('URGENT', 'HIGH', 'MEDIUM')),
  status text not null default 'OPEN' check (status in ('OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED')),
  created_by uuid not null references public.employees(id),
  assignee_id uuid null references public.employees(id) on delete set null,
  action_plan text not null default '',
  created_at timestamptz not null default now(),
  policy_deadline_at timestamptz null,
  eta_at timestamptz null,
  eta_override_reason text null,
  resolution_note text null,
  resolved_by uuid null references public.employees(id) on delete set null,
  resolved_at timestamptz null,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_tasks_open_shortage_per_checklist_item
  on public.tasks (checklist_item_id)
  where type = 'INCIDENT'
    and incident_kind = 'SHORTAGE'
    and checklist_item_id is not null
    and status in ('OPEN', 'IN_PROGRESS');

create index if not exists idx_tasks_status_priority_deadline
  on public.tasks (status, priority, policy_deadline_at, eta_at);

create index if not exists idx_tasks_assignee
  on public.tasks (assignee_id, status);

create index if not exists idx_tasks_location_date
  on public.tasks (location_id, business_date);

-- 11. Task events
create table if not exists public.task_events (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  actor_id uuid not null references public.employees(id),
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_task_events_task_time
  on public.task_events (task_id, created_at desc);

-- 12. Notifications (per recipient + dedup event_key)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.employees(id) on delete cascade,
  event_key text not null,
  kind text not null,
  title text not null,
  body text not null default '',
  target_type text not null,
  target_id uuid null,
  target_url text not null default '/',
  created_at timestamptz not null default now(),
  read_at timestamptz null,
  unique (recipient_id, event_key)
);

create index if not exists idx_notifications_recipient_unread
  on public.notifications (recipient_id, read_at, created_at desc);

-- 13. Activity logs (append-only audit trail)
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid null references public.employees(id) on delete set null,
  entity_type text not null,
  entity_id uuid not null,
  action text not null,
  before jsonb null,
  after jsonb null,
  created_at timestamptz not null default now(),
  request_id text null
);

create index if not exists idx_activity_logs_entity_time
  on public.activity_logs (entity_type, entity_id, created_at desc);

create index if not exists idx_activity_logs_time
  on public.activity_logs (created_at desc);

-- 14. Mutation receipts (idempotency guard)
create table if not exists public.mutation_receipts (
  request_id text primary key,
  actor_id uuid not null references public.employees(id),
  operation text not null,
  payload_hash text not null,
  result jsonb not null,
  created_at timestamptz not null default now()
);

-- Enable RLS on all business tables (default deny for anon/authenticated)
-- Server accesses DB via service_role key or privileged backend connection.
alter table public.employees enable row level security;
alter table public.locations enable row level security;
alter table public.employee_locations enable row level security;
alter table public.shift_schedules enable row level security;
alter table public.items enable row level security;
alter table public.checklists enable row level security;
alter table public.checklist_items enable row level security;
alter table public.checklist_steps enable row level security;
alter table public.position_memory enable row level security;
alter table public.tasks enable row level security;
alter table public.task_events enable row level security;
alter table public.notifications enable row level security;
alter table public.activity_logs enable row level security;
alter table public.mutation_receipts enable row level security;

-- Revoke direct table privileges from anon/authenticated roles as defense in depth
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on all tables in schema public from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on all tables in schema public from authenticated;
  end if;
end $$;

