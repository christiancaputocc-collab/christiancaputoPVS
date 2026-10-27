-- PVS-011 optional seed: TEST DATA ONLY. Adds a third test clinic with its own accounts, locations,
-- items and lots by loading data alone, with no program change (BRIEF-008 check 2).
-- Load after `supabase db reset` (which loads seed.sql):
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/seeds/clinic-c.sql
--   (or, without psql on the host: docker exec -i supabase_db_pvs psql -U postgres < supabase/seeds/clinic-c.sql)
-- Test passwords (obviously fake): pvs-test-password

do $$
declare
  pw text := extensions.crypt('pvs-test-password', extensions.gen_salt('bf', 10));
  owner_id uuid := (select id from public.accounts where email = 'owner@pvs.test');
  clinic_c uuid := 'c0000000-0000-4000-8000-00000000000c';
  today_c date := (now() at time zone 'America/New_York')::date;
  c_im uuid; c_tech uuid; c_loc uuid; c1 uuid; c2 uuid; c3 uuid; cl1 uuid; cl2 uuid; cl3 uuid;
begin
  insert into public.clinics (id, owner_id, name, address, dea_number, warning_window_days, time_zone,
                              notify_low_stock, notify_expiring)
  values (clinic_c, owner_id, 'Test Clinic C', E'300 Example Avenue\nExampleton, OH 43001', 'CT2468139', 30,
          'America/New_York', true, true);

  c_im := private.create_auth_user('im@clinic-c.pvs.test', pw);
  c_tech := private.create_auth_user('tech@clinic-c.pvs.test', pw);
  insert into public.accounts (id, name, email, role, clinic_id, is_vet, count_permission, status) values
    (c_im, 'Test C Inventory Manager', 'im@clinic-c.pvs.test', 'inventory_manager', clinic_c, false, false, 'active'),
    (c_tech, 'Test C Tech', 'tech@clinic-c.pvs.test', 'technician', clinic_c, null, false, 'active');

  insert into public.locations (clinic_id, name) values (clinic_c, 'Test C Cabinet') returning id into c_loc;
  insert into public.items (clinic_id, name, unit, product_group, reorder_point)
    values (clinic_c, 'Test C Syringes 3 mL', 'box', 'not_medication', 4) returning id into c1;
  insert into public.items (clinic_id, name, unit, product_group, reorder_point)
    values (clinic_c, 'Test C Cefazolin 1 g', 'vial', 'non_controlled_drug', 6) returning id into c2;
  insert into public.items (clinic_id, name, unit, product_group, reorder_point)
    values (clinic_c, 'Test C Puppy Food Can', 'can', 'perishables', 3) returning id into c3;  -- PVS-024
  insert into public.stock_lots (clinic_id, item_id, location_id, lot_number, expires_on) values
    (clinic_c, c1, c_loc, 'C-01', today_c + 500) returning id into cl1;
  insert into public.stock_lots (clinic_id, item_id, location_id, lot_number, expires_on) values
    (clinic_c, c2, c_loc, 'C-02', today_c + 20) returning id into cl2;
  insert into public.stock_lots (clinic_id, item_id, location_id, lot_number, expires_on) values
    (clinic_c, c3, c_loc, 'C-03', today_c + 120) returning id into cl3;
  insert into public.stock_movements (clinic_id, stock_lot_id, change, reason, recorded_by) values
    (clinic_c, cl1, 10, 'received', c_im),
    (clinic_c, cl2, 3, 'received', c_im),
    (clinic_c, cl3, 6, 'received', c_im);
  -- PVS-028a sample data: default location, and a made-up manufacturer for the Drug item.
  update public.items set default_location_id = c_loc where id in (c1, c2, c3);
  update public.items set manufacturer = 'Calder Animal Health', strength = '1 g', dosage_form = 'powder for injection' where id = c2;
  insert into public.audit_log (clinic_id, category, action, actor_id, field, old_value, new_value) values
    (clinic_c, 'settings', 'clinic_added', owner_id, 'name', null, 'Test Clinic C'),
    (clinic_c, 'settings', 'clinic_added', owner_id, 'time_zone', null, 'America/New_York');
end;
$$;
