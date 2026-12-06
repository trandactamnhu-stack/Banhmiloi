-- Lõi Operations MVP — Demo Seed Data (DEMO ONLY)
-- Không chạy tự động trên production. Không chứa số điện thoại thật hay mã nhân viên bảo mật.

-- 1. Locations
insert into public.locations (id, name, type, active) values
  ('11111111-1111-4111-8111-111111111101', 'Bếp', 'KITCHEN', true),
  ('11111111-1111-4111-8111-111111111102', 'Phước Hải', 'BRANCH', true),
  ('11111111-1111-4111-8111-111111111103', 'Đất Đỏ', 'BRANCH', true)
on conflict (id) do update set
  name = excluded.name,
  type = excluded.type,
  active = excluded.active;

-- 2. Employees (Sang: 01, Như: 02, Hoàng: 06)
insert into public.employees (id, display_name, active, employee_code, is_coordinator) values
  ('22222222-2222-4222-8222-222222222201', 'Như', true, '02', true),
  ('22222222-2222-4222-8222-222222222202', 'Sang', true, '01', false),
  ('22222222-2222-4222-8222-222222222203', 'Hoàng', true, '06', false),
  ('22222222-2222-4222-8222-222222222204', 'Nhân viên A', false, null, false)
on conflict (id) do update set
  display_name = excluded.display_name,
  active = excluded.active,
  employee_code = coalesce(public.employees.employee_code, excluded.employee_code),
  is_coordinator = excluded.is_coordinator;

-- 3. Employee locations (Sang phụ trách cả Bếp và Đất Đỏ — không tạo 2 tài khoản Sang)
insert into public.employee_locations (employee_id, location_id, role_label, active) values
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111101', 'Điều phối từ xa', true),
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111102', 'Giám sát từ xa', true),
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111103', 'Giám sát từ xa', true),
  ('22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111101', 'Làm hàng & soạn hàng', true),
  ('22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111103', 'Phụ trách chi nhánh', true),
  ('22222222-2222-4222-8222-222222222203', '11111111-1111-4111-8111-111111111102', 'Lấy hàng, bán hàng & đem về', true)
on conflict (employee_id, location_id) do update set
  role_label = excluded.role_label,
  active = excluded.active;

-- 4. Shift schedules (Ca sáng & Ca chiều)
insert into public.shift_schedules (id, name, location_id, start_local, end_local, active, timezone, remind_before_minutes, sort_order) values
  ('33333333-3333-4333-8333-333333333301', 'Ca sáng', null, '05:30', '11:00', true, 'Asia/Ho_Chi_Minh', 30, 1),
  ('33333333-3333-4333-8333-333333333302', 'Ca chiều', null, '14:30', '20:30', true, 'Asia/Ho_Chi_Minh', 30, 2)
on conflict (id) do update set
  name = excluded.name,
  start_local = excluded.start_local,
  end_local = excluded.end_local,
  active = excluded.active,
  remind_before_minutes = excluded.remind_before_minutes,
  sort_order = excluded.sort_order;

-- 5. Catalog items — 3 nhóm: Bánh mì, Nước, Dụng cụ - Bao bì
insert into public.items (id, name, category, unit, source, supplier_name, supplier_phone, supplier_location, note, active) values
  -- Nhóm: Bánh mì (thực phẩm từ Bếp + Bánh mì NCC)
  ('44444444-4444-4444-8444-444444444401', 'Thịt nướng', 'Bánh mì', 'bịch', 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444439', 'Thịt gà', 'Bánh mì', 'bịch', 'KITCHEN', null, null, null, 'Chỉ bán tại Phước Hải', true),
  ('44444444-4444-4444-8444-444444444402', 'Nước mắm', 'Bánh mì', 'chai', 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444403', 'Sốt thịt', 'Bánh mì', 'chai', 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444404', 'Bơ', 'Bánh mì', 'cont', 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444405', 'Ớt rim', 'Bánh mì', 'cont', 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444406', 'Đồ chua', 'Bánh mì', 'kg', 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444407', 'Dưa leo', 'Bánh mì', 'trái', 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444408', 'Rau răm', 'Bánh mì', 'bịch', 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444409', 'Rau ngò', 'Bánh mì', 'bịch', 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444410', 'Ớt tươi', 'Bánh mì', null, 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444424', 'Bánh mì', 'Bánh mì', 'ổ', 'SUPPLIER', 'Lò bánh mì (chưa cập nhật)', null, 'Lấy trên đường ra chi nhánh', 'Cập nhật SĐT nhà cung cấp thực tế trong Danh mục', true),

  -- Nhóm: Nước (đồ uống từ Bếp + Nước đá NCC)
  ('44444444-4444-4444-8444-444444444411', 'Trà', 'Nước', 'bình', 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444412', 'Sốt thơm', 'Nước', 'chai', 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444413', 'Sốt tắc', 'Nước', 'bình', 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444414', 'Nước đường', 'Nước', 'bình', 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444415', 'Cà phê', 'Nước', 'bình', 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444416', 'Sữa đặc', 'Nước', 'bình', 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444417', 'Sữa tươi', 'Nước', 'hộp', 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444425', 'Nước đá', 'Nước', 'bịch', 'SUPPLIER', 'Đại lý nước đá (chưa cập nhật)', null, 'Giao tại điểm bán', 'Cập nhật SĐT nhà cung cấp thực tế trong Danh mục', true),

  -- Nhóm: Dụng cụ - Bao bì (phần Bao bì & Than: thường ở điểm bán, hết mới đem lên — không đưa vào checklist mặc định)
  ('44444444-4444-4444-8444-444444444418', 'Bao giấy', 'Dụng cụ - Bao bì', 'kg', 'KITCHEN', null, null, null, 'Thường ở điểm bán, khi nào hết mới đem lên', true),
  ('44444444-4444-4444-8444-444444444419', 'Bao nilong', 'Dụng cụ - Bao bì', 'kg', 'KITCHEN', null, null, null, 'Thường ở điểm bán, khi nào hết mới đem lên', true),
  ('44444444-4444-4444-8444-444444444420', 'Ly lớn', 'Dụng cụ - Bao bì', 'bịch', 'KITCHEN', null, null, null, 'Thường ở điểm bán, khi nào hết mới đem lên', true),
  ('44444444-4444-4444-8444-444444444421', 'Nắp ly lớn', 'Dụng cụ - Bao bì', 'bịch', 'KITCHEN', null, null, null, 'Thường ở điểm bán, khi nào hết mới đem lên', true),
  ('44444444-4444-4444-8444-444444444422', 'Ly nhỏ', 'Dụng cụ - Bao bì', 'bịch', 'KITCHEN', null, null, null, 'Thường ở điểm bán, khi nào hết mới đem lên', true),
  ('44444444-4444-4444-8444-444444444423', 'Nắp ly nhỏ', 'Dụng cụ - Bao bì', 'bịch', 'KITCHEN', null, null, null, 'Thường ở điểm bán, khi nào hết mới đem lên', true),
  ('44444444-4444-4444-8444-444444444426', 'Than', 'Dụng cụ - Bao bì', null, 'KITCHEN', null, null, null, 'Thường ở điểm bán, khi nào hết mới đem lên', true),

  -- Nhóm: Dụng cụ - Bao bì (phần Dụng cụ đem đi & đem về hằng ngày)
  ('44444444-4444-4444-8444-444444444427', 'Khay thịt', 'Dụng cụ - Bao bì', null, 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444428', 'Khay rau', 'Dụng cụ - Bao bì', null, 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444429', 'Khay đồ chua - dưa leo', 'Dụng cụ - Bao bì', null, 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444430', 'Thao', 'Dụng cụ - Bao bì', null, 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444431', 'Dao', 'Dụng cụ - Bao bì', null, 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444432', 'Thớt', 'Dụng cụ - Bao bì', null, 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444433', 'Muỗng sốt ớt', 'Dụng cụ - Bao bì', null, 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444434', 'Muỗng sốt chan', 'Dụng cụ - Bao bì', null, 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444435', 'Spatula', 'Dụng cụ - Bao bì', null, 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444436', 'Muỗng lấy thịt', 'Dụng cụ - Bao bì', null, 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444438', 'Muỗng bơ', 'Dụng cụ - Bao bì', null, 'KITCHEN', null, null, null, '', true),
  ('44444444-4444-4444-8444-444444444437', 'Kẹp gắp', 'Dụng cụ - Bao bì', 'cái', 'KITCHEN', null, null, null, '', true)
on conflict (id) do update set
  name = excluded.name,
  category = excluded.category,
  unit = excluded.unit,
  source = excluded.source,
  supplier_name = excluded.supplier_name,
  supplier_location = excluded.supplier_location,
  note = excluded.note,
  active = excluded.active;

-- 6. Seed yesterday checklists cho cả PHƯỚC HẢI & ĐẤT ĐỎ (Ca sáng & Ca chiều, OUTBOUND & RETURN)
-- - Phước Hải: Thịt nướng 1 bịch, Dưa leo 7 trái, Kẹp gắp 1 cái, có Spatula & Muỗng lấy thịt (không có Muỗng bơ)
-- - Đất Đỏ: Thịt nướng 3 bịch, Sốt thịt 2 chai, Dưa leo 15 trái, Trà 2 bình, Kẹp gắp 2 cái, có Muỗng bơ (không có Spatula & Muỗng lấy thịt)
-- - Bao bì & Than: KHÔNG đưa vào danh sách thường xuyên (thêm khi hết từ Danh mục)
do $$
declare
  v_yesterday date := (now() at time zone 'Asia/Ho_Chi_Minh')::date - 1;
  v_phuoc_hai uuid := '11111111-1111-4111-8111-111111111102';
  v_dat_do uuid := '11111111-1111-4111-8111-111111111103';
  v_branch_id uuid;
  v_shift_id uuid;
  v_direction text;
  v_cl_id uuid;
  v_ci_id uuid;
  v_item record;
  v_order integer;
  v_req_qty numeric(12,3);
  v_qty_mode text;
  v_actor uuid;
begin
  for v_branch_id in
    select unnest(array[v_phuoc_hai, v_dat_do])
  loop
    v_actor := case
      when v_branch_id = v_phuoc_hai then '22222222-2222-4222-8222-222222222203'::uuid
      else '22222222-2222-4222-8222-222222222202'::uuid
    end;

    for v_shift_id in
      select unnest(array[
        '33333333-3333-4333-8333-333333333301'::uuid,
        '33333333-3333-4333-8333-333333333302'::uuid
      ])
    loop
      for v_direction in select unnest(array['OUTBOUND', 'RETURN'])
      loop
        insert into public.checklists (business_date, shift_id, branch_id, direction, created_by)
        values (v_yesterday, v_shift_id, v_branch_id, v_direction, v_actor)
        on conflict (business_date, branch_id, shift_id, direction) do nothing;

        select id into v_cl_id
        from public.checklists
        where business_date = v_yesterday
          and branch_id = v_branch_id
          and shift_id = v_shift_id
          and direction = v_direction;

        if v_cl_id is not null and not exists (
          select 1 from public.checklist_items where checklist_id = v_cl_id
        ) then
          v_order := 0;
          for v_item in
            select id, name, category, unit, source
            from public.items
            where active = true
              -- Loại bỏ bao bì & than khỏi danh sách thường xuyên
              and id not in (
                '44444444-4444-4444-8444-444444444418',
                '44444444-4444-4444-8444-444444444419',
                '44444444-4444-4444-8444-444444444420',
                '44444444-4444-4444-8444-444444444421',
                '44444444-4444-4444-8444-444444444422',
                '44444444-4444-4444-8444-444444444423',
                '44444444-4444-4444-8444-444444444426'
              )
              -- Khác biệt dụng cụ giữa 2 chi nhánh:
              -- Phước Hải: không có Muỗng bơ
              and (v_branch_id <> v_phuoc_hai or id <> '44444444-4444-4444-8444-444444444438')
              -- Đất Đỏ: không có Thịt gà, Spatula và Muỗng lấy thịt
              and (
                v_branch_id <> v_dat_do
                or id not in (
                  '44444444-4444-4444-8444-444444444435',
                  '44444444-4444-4444-8444-444444444436',
                  '44444444-4444-4444-8444-444444444439'
                )
              )
              -- Đem về không bao gồm hàng NCC (Bánh mì, Nước đá)
              and (v_direction = 'OUTBOUND' or source = 'KITCHEN')
            order by
              case category
                when 'Bánh mì' then 1
                when 'Nước' then 2
                else 3
              end,
              case
                -- Đảm bảo Muỗng bơ nằm số 9, Kẹp gắp nằm cuối cùng nhóm dụng cụ
                when id = '44444444-4444-4444-8444-444444444438' then 35
                when id = '44444444-4444-4444-8444-444444444437' then 99
                else 10
              end,
              id asc
          loop
            v_order := v_order + 1;

            if v_direction = 'OUTBOUND' then
              if v_item.source = 'KITCHEN' and v_item.category in ('Bánh mì', 'Nước') then
                v_qty_mode := 'EXACT';
                if v_branch_id = v_phuoc_hai then
                  if v_item.id = '44444444-4444-4444-8444-444444444407' then
                    v_req_qty := 7;  -- Dưa leo Phước Hải: 7 trái
                  else
                    v_req_qty := 1;
                  end if;
                else
                  -- Đất Đỏ
                  if v_item.id = '44444444-4444-4444-8444-444444444401' then
                    v_req_qty := 3;  -- Thịt nướng Đất Đỏ: 3 bịch
                  elsif v_item.id = '44444444-4444-4444-8444-444444444403' then
                    v_req_qty := 2;  -- Sốt thịt Đất Đỏ: 2 chai
                  elsif v_item.id = '44444444-4444-4444-8444-444444444407' then
                    v_req_qty := 15; -- Dưa leo Đất Đỏ: 15 trái
                  elsif v_item.id = '44444444-4444-4444-8444-444444444411' then
                    v_req_qty := 2;  -- Trà Đất Đỏ: 2 bình
                  else
                    v_req_qty := 1;
                  end if;
                end if;
              elsif v_item.id = '44444444-4444-4444-8444-444444444437' then
                -- Kẹp gắp: Phước Hải 1 cái, Đất Đỏ 2 cái
                v_qty_mode := 'EXACT';
                v_req_qty := case when v_branch_id = v_phuoc_hai then 1 else 2 end;
              else
                v_req_qty := null;
                v_qty_mode := 'CHECK_ONLY';
              end if;
            else
              -- RETURN
              if v_item.category in ('Bánh mì', 'Nước') then
                v_req_qty := null;
                v_qty_mode := 'REMAINDER';
              elsif v_item.id = '44444444-4444-4444-8444-444444444437' then
                v_qty_mode := 'EXACT';
                v_req_qty := case when v_branch_id = v_phuoc_hai then 1 else 2 end;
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
              v_cl_id,
              v_item.id,
              v_item.name,
              v_item.unit,
              v_item.source,
              v_req_qty,
              v_qty_mode,
              '',
              v_order,
              true,
              jsonb_build_object(
                'item_id', v_item.id,
                'requested_qty', v_req_qty,
                'quantity_mode', v_qty_mode,
                'note', '',
                'sort_order', v_order
              ),
              v_actor
            )
            returning id into v_ci_id;

            if v_direction = 'OUTBOUND' then
              if v_item.source = 'KITCHEN' then
                insert into public.checklist_steps (checklist_item_id, step, state) values
                  (v_ci_id, 'PREPARE', 'PENDING'),
                  (v_ci_id, 'PICKUP', 'PENDING');
              else
                insert into public.checklist_steps (checklist_item_id, step, state) values
                  (v_ci_id, 'PICKUP', 'PENDING');
              end if;
            else
              insert into public.checklist_steps (checklist_item_id, step, state) values
                (v_ci_id, 'RETURN', 'PENDING');
            end if;
          end loop;
        end if;
      end loop;
    end loop;
  end loop;
end $$;

