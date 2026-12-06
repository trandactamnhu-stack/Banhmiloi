-- Lõi Operations — 0005 Employee Code Authentication & Sessions
-- Mã nhân viên: Sang = 01, Như = 02, Hoàng = 06

create unique index if not exists uq_employees_code
  on public.employees (employee_code)
  where employee_code is not null;

create table if not exists public.employee_sessions (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz null,
  created_at timestamptz not null default now()
);

create index if not exists idx_employee_sessions_employee
  on public.employee_sessions (employee_id, revoked_at);

alter table public.employee_sessions enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on table public.employee_sessions from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table public.employee_sessions from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on table public.employee_sessions to service_role;
  end if;
end $$;

-- Gán mã nhân viên: Sang = 01, Như = 02, Hoàng = 06
update public.employees set employee_code = '01' where id = '22222222-2222-4222-8222-222222222202' or display_name = 'Sang';
update public.employees set employee_code = '02' where id = '22222222-2222-4222-8222-222222222201' or display_name = 'Như';
update public.employees set employee_code = '06' where id = '22222222-2222-4222-8222-222222222203' or display_name = 'Hoàng';
