-- PVS-011 seed data: TEST DATA ONLY, for local preview and testing. Never load into production.
-- No real clinic, person, drug record or DEA number. Every clinic, account, item, location and
-- setting shown by the apps comes from here (BRIEF-008 section 4); nothing is hard-coded in the UI.
--
-- One Owner with two clinics:
--   Clinic A (US Central): one account for each optional role, plus three extra test accounts
--     (a deactivated vet with history, one on a fresh temporary password, one on an expired one).
--   Clinic B (US Mountain - Arizona): only the Owner, whose veterinarian flag is on.
-- Expiry dates are set relative to each clinic's own "today" so the tags in LAYOUT-009 G4.8's
-- worked examples show whenever the seed is loaded.
--
-- Test passwords (obviously fake):  pvs-test-password   (temporary ones are listed per account)

do $$
declare
  pw text := extensions.crypt('pvs-test-password', extensions.gen_salt('bf', 10));
  owner_id uuid; a_im uuid; a_vet uuid; a_tplus uuid; a_tminus uuid; a_staff uuid;
  a_former uuid; a_newtech uuid; a_expired uuid;
  clinic_a uuid := 'a0000000-0000-4000-8000-00000000000a';
  clinic_b uuid := 'b0000000-0000-4000-8000-00000000000b';
  today_a date := (now() at time zone 'America/Chicago')::date;
  today_b date := (now() at time zone 'America/Phoenix')::date;
  la uuid; lb uuid; lc uuid; b_truck uuid; b_shelf uuid;
  i1 uuid; i2 uuid; i3 uuid; i4 uuid; i5 uuid; i6 uuid; i7 uuid;
  b1 uuid; b2 uuid; b3 uuid;
  l01 uuid; l02 uuid; l03 uuid; l07 uuid; l11 uuid; l20 uuid; l31 uuid; l32 uuid; l40 uuid; l41 uuid;
  bl1 uuid; bl2 uuid; bl3 uuid;
  temp1 text := extensions.crypt('pvs-temp-password-1', extensions.gen_salt('bf', 10));
  temp2 text := extensions.crypt('pvs-temp-password-2', extensions.gen_salt('bf', 10));
  d_c uuid;
begin
  -- Owner (no clinic of their own row; owns clinics A and B). Veterinarian flag on.
  owner_id := private.create_auth_user('owner@pvs.test', pw);
  insert into public.accounts (id, name, email, role, clinic_id, is_vet)
    values (owner_id, 'Test Owner', 'owner@pvs.test', 'owner', null, true);

  insert into public.clinics (id, owner_id, name, address, dea_number, warning_window_days, time_zone,
                              notify_low_stock, notify_expiring, created_at)
  values
    (clinic_a, owner_id, 'Test Clinic A', E'100 Test Street\nTestville, TX 75001', 'AT1234563', 30,
     'America/Chicago', true, false, now() - interval '60 days'),
    (clinic_b, owner_id, 'Test Clinic B', E'200 Sample Road\nSampletown, AZ 85001', 'BT7654321', 45,
     'America/Phoenix', false, true, now() - interval '50 days');

  -- Clinic A accounts.
  a_im := private.create_auth_user('im@clinic-a.pvs.test', pw);
  a_vet := private.create_auth_user('vet@clinic-a.pvs.test', pw);
  a_tplus := private.create_auth_user('tech-plus@clinic-a.pvs.test', pw);
  a_tminus := private.create_auth_user('tech@clinic-a.pvs.test', pw);
  a_staff := private.create_auth_user('staff@clinic-a.pvs.test', pw);
  a_former := private.create_auth_user('former-vet@clinic-a.pvs.test', pw);
  a_newtech := private.create_auth_user('new-tech@clinic-a.pvs.test', temp1);
  a_expired := private.create_auth_user('expired-temp@clinic-a.pvs.test', temp2);

  insert into public.accounts (id, name, email, role, clinic_id, is_vet, count_permission, status,
                               must_change_password, temp_password_set_at, created_at) values
    (a_im, 'Test Inventory Manager', 'im@clinic-a.pvs.test', 'inventory_manager', clinic_a, false, false, 'active', false, null, now() - interval '59 days'),
    (a_vet, 'Test Veterinarian', 'vet@clinic-a.pvs.test', 'veterinarian', clinic_a, true, true, 'active', false, null, now() - interval '58 days'),
    (a_tplus, 'Test Tech Controlled', 'tech-plus@clinic-a.pvs.test', 'technician_controlled', clinic_a, null, false, 'active', false, null, now() - interval '58 days'),
    (a_tminus, 'Test Tech', 'tech@clinic-a.pvs.test', 'technician', clinic_a, null, false, 'active', false, null, now() - interval '57 days'),
    (a_staff, 'Test Staff Member', 'staff@clinic-a.pvs.test', 'staff_member', clinic_a, null, false, 'active', false, null, now() - interval '57 days'),
    (a_former, 'Test Former Vet', 'former-vet@clinic-a.pvs.test', 'veterinarian', clinic_a, true, false, 'deactivated', false, null, now() - interval '56 days'),
    (a_newtech, 'Test New Tech', 'new-tech@clinic-a.pvs.test', 'technician', clinic_a, null, false, 'active', true, now() - interval '1 hour', now() - interval '1 hour'),
    (a_expired, 'Test Expired Temp', 'expired-temp@clinic-a.pvs.test', 'staff_member', clinic_a, null, false, 'active', true, now() - interval '8 days', now() - interval '8 days');
  insert into private.account_secrets (account_id, temp_password_hash) values (a_newtech, temp1), (a_expired, temp2);

  -- Clinic A locations, items, lots (LAYOUT-009 G4.8 worked examples).
  insert into public.locations (clinic_id, name) values (clinic_a, 'Test Loc A Pharmacy') returning id into la;
  insert into public.locations (clinic_id, name) values (clinic_a, 'Test Loc B Treatment') returning id into lb;
  insert into public.locations (clinic_id, name) values (clinic_a, 'Test Loc C Truck') returning id into lc;

  insert into public.items (clinic_id, name, unit, product_group, schedule, finished_form, units_per_container, reorder_point, warning_window_days)
    values (clinic_a, 'Test Butorphanol 10 mg/mL', 'mL', 'controlled_drug', 'IV', 'Injectable solution', 10, 5, null) returning id into i1;
  insert into public.items (clinic_id, name, unit, product_group, reorder_point)
    values (clinic_a, 'Test Carprofen 75 mg', 'tablet', 'non_controlled_drug', 10) returning id into i2;
  insert into public.items (clinic_id, name, unit, product_group, reorder_point)
    values (clinic_a, 'Test Exam Gloves M', 'box', 'not_medication', 50) returning id into i3;
  insert into public.items (clinic_id, name, unit, product_group, schedule, finished_form, units_per_container, reorder_point)
    values (clinic_a, 'Test Hydromorphone 2 mg/mL', 'mL', 'controlled_drug', 'II', 'Injectable solution', 1, 2) returning id into i4;
  insert into public.items (clinic_id, name, unit, product_group, reorder_point, warning_window_days)
    values (clinic_a, 'Test Maropitant 16 mg', 'tablet', 'non_controlled_drug', 4, 60) returning id into i5;
  -- Edge cases for check 45: on hand equal to the reorder point; reorder point 0 with 0 on hand.
  insert into public.items (clinic_id, name, unit, product_group, reorder_point)
    values (clinic_a, 'Test Gauze Sponges', 'pack', 'not_medication', 5) returning id into i6;
  insert into public.items (clinic_id, name, unit, product_group, reorder_point)
    values (clinic_a, 'Test Suture Kit', 'kit', 'not_medication', 0) returning id into i7;

  insert into public.stock_lots (clinic_id, item_id, location_id, lot_number, expires_on) values
    (clinic_a, i1, la, 'L-01', today_a + 150) returning id into l01;
  insert into public.stock_lots (clinic_id, item_id, location_id, lot_number, expires_on) values
    (clinic_a, i1, lb, 'L-02', today_a + 1) returning id into l02;           -- tomorrow: Expiring
  insert into public.stock_lots (clinic_id, item_id, location_id, lot_number, expires_on) values
    (clinic_a, i1, lc, 'L-03', today_a) returning id into l03;               -- today: Expired (decision 34)
  insert into public.stock_lots (clinic_id, item_id, location_id, lot_number, expires_on) values
    (clinic_a, i2, la, 'L-07', today_a - 30) returning id into l07;          -- last month: Expired
  insert into public.stock_lots (clinic_id, item_id, location_id, lot_number, expires_on) values
    (clinic_a, i3, lc, 'L-11', today_a + 400) returning id into l11;
  insert into public.stock_lots (clinic_id, item_id, location_id, lot_number, expires_on) values
    (clinic_a, i4, la, 'L-20', today_a + 200) returning id into l20;
  insert into public.stock_lots (clinic_id, item_id, location_id, lot_number, expires_on) values
    (clinic_a, i5, lb, 'L-31', today_a + 18) returning id into l31;          -- 0 on hand: no tag
  insert into public.stock_lots (clinic_id, item_id, location_id, lot_number, expires_on) values
    (clinic_a, i5, la, 'L-32', today_a + 44) returning id into l32;          -- 44 days, 60-day window
  insert into public.stock_lots (clinic_id, item_id, location_id, lot_number, expires_on) values
    (clinic_a, i6, lb, 'L-40', today_a + 30) returning id into l40;          -- exactly the window: Expiring
  insert into public.stock_lots (clinic_id, item_id, location_id, lot_number, expires_on) values
    (clinic_a, i7, lc, 'L-41', today_a + 31) returning id into l41;          -- one day past the window

  -- Count-change history (seed only; this slice records no movements).
  insert into public.stock_movements (clinic_id, stock_lot_id, change, reason, recorded_by, recorded_at) values
    (clinic_a, l01, 14, 'received', a_im, now() - interval '40 days'),
    (clinic_a, l01, -2, 'dispensed', a_former, now() - interval '20 days'),
    (clinic_a, l02, 3, 'received', a_im, now() - interval '40 days'),
    (clinic_a, l03, 2, 'received', a_im, now() - interval '40 days'),
    (clinic_a, l07, 20, 'received', a_im, now() - interval '45 days'),
    (clinic_a, l07, 20, 'count_correction', a_former, now() - interval '30 days'),
    (clinic_a, l11, 200, 'received', a_im, now() - interval '44 days'),
    (clinic_a, l20, 6, 'received', a_im, now() - interval '43 days'),
    (clinic_a, l31, 3, 'received', a_im, now() - interval '42 days'),
    (clinic_a, l31, -3, 'dispensed', a_vet, now() - interval '10 days'),
    (clinic_a, l32, 2, 'received', a_im, now() - interval '42 days'),
    (clinic_a, l40, 5, 'received', a_im, now() - interval '41 days');

  insert into public.item_changes (clinic_id, item_id, changed_by, changed_at, field, old_value, new_value, reason) values
    (clinic_a, i1, a_im, now() - interval '39 days', 'schedule', 'III', 'IV', 'Test reason: label shows Schedule IV');

  -- Clinic A controlled list: one active drug; one added, removed and re-added (F13).
  insert into public.clinic_controlled_drugs (clinic_id, drug_name, schedule, added_by, added_by_name, added_at, add_reason)
    values (clinic_a, 'Test State Drug A', 'V', a_im, 'Test Inventory Manager', now() - interval '35 days', 'Test reason: state schedule');
  insert into public.clinic_controlled_drugs (clinic_id, drug_name, schedule, added_by, added_by_name, added_at, add_reason,
                                              removed_by, removed_by_name, removed_at, remove_reason)
    values (clinic_a, 'Test State Drug C', 'IV', a_im, 'Test Inventory Manager', now() - interval '34 days', 'Test reason: state schedule',
            owner_id, 'Test Owner', now() - interval '20 days', 'Test reason: added by mistake')
    returning id into d_c;
  insert into public.clinic_controlled_drugs (clinic_id, drug_name, schedule, added_by, added_by_name, added_at, add_reason)
    values (clinic_a, 'Test State Drug C', 'IV', owner_id, 'Test Owner', now() - interval '15 days', 'Test reason: re-added after state notice');

  -- Clinic A audit history (a few lines; who and when as recorded).
  insert into public.audit_log (clinic_id, category, action, actor_id, recorded_at, target_account_id, target_name, field, old_value, new_value, reason) values
    (clinic_a, 'settings', 'clinic_added', owner_id, now() - interval '60 days', null, null, 'name', null, 'Test Clinic A', null),
    (clinic_a, 'settings', 'clinic_added', owner_id, now() - interval '60 days', null, null, 'time_zone', null, 'America/Phoenix', null),
    (clinic_a, 'settings', 'setting_changed', owner_id, now() - interval '59 days', null, null, 'time_zone', 'America/Phoenix', 'America/Chicago', null),
    (clinic_a, 'settings', 'controlled_drug_added', a_im, now() - interval '35 days', null, 'Test State Drug A', 'schedule', null, 'V', 'Test reason: state schedule'),
    (clinic_a, 'settings', 'controlled_drug_added', a_im, now() - interval '34 days', null, 'Test State Drug C', 'schedule', null, 'IV', 'Test reason: state schedule'),
    (clinic_a, 'settings', 'controlled_drug_removed', owner_id, now() - interval '20 days', null, 'Test State Drug C', 'schedule', 'IV', null, 'Test reason: added by mistake'),
    (clinic_a, 'settings', 'controlled_drug_added', owner_id, now() - interval '15 days', null, 'Test State Drug C', 'schedule', null, 'IV', 'Test reason: re-added after state notice'),
    (clinic_a, 'settings', 'notification_toggled', owner_id, now() - interval '14 days', null, null, 'notify_expiring', 'on', 'off', null),
    (clinic_a, 'account', 'account_added', owner_id, now() - interval '59 days', a_im, 'Test Inventory Manager', 'role', null, 'inventory_manager', null),
    (clinic_a, 'account', 'account_added', a_im, now() - interval '58 days', a_vet, 'Test Veterinarian', 'role', null, 'veterinarian', null),
    (clinic_a, 'account', 'account_added', a_im, now() - interval '58 days', a_tplus, 'Test Tech Controlled', 'role', null, 'technician_controlled', null),
    (clinic_a, 'account', 'account_added', a_im, now() - interval '57 days', a_tminus, 'Test Tech', 'role', null, 'technician', null),
    (clinic_a, 'account', 'account_added', a_im, now() - interval '57 days', a_staff, 'Test Staff Member', 'role', null, 'staff_member', null),
    (clinic_a, 'account', 'account_added', a_im, now() - interval '56 days', a_former, 'Test Former Vet', 'role', null, 'veterinarian', null),
    (clinic_a, 'account', 'count_permission_changed', a_im, now() - interval '50 days', a_vet, 'Test Veterinarian', 'count_permission', 'off', 'on', null),
    (clinic_a, 'account', 'deactivated', a_im, now() - interval '12 days', a_former, 'Test Former Vet', 'status', 'active', 'deactivated', null),
    (clinic_a, 'account', 'account_added', a_im, now() - interval '8 days', a_expired, 'Test Expired Temp', 'role', null, 'staff_member', null),
    (clinic_a, 'account', 'account_added', a_im, now() - interval '1 hour', a_newtech, 'Test New Tech', 'role', null, 'technician', null);

  -- Clinic B: only the Owner. Different items, locations and settings.
  insert into public.locations (clinic_id, name) values (clinic_b, 'Test B Truck') returning id into b_truck;
  insert into public.locations (clinic_id, name) values (clinic_b, 'Test B Shelf') returning id into b_shelf;
  insert into public.items (clinic_id, name, unit, product_group, schedule, finished_form, units_per_container, reorder_point)
    values (clinic_b, 'Test B Pentobarbital Solution', 'mL', 'controlled_drug', 'II', 'Injectable solution', 250, 1) returning id into b1;
  insert into public.items (clinic_id, name, unit, product_group, reorder_point)
    values (clinic_b, 'Test B Bandage Roll', 'roll', 'not_medication', 10) returning id into b2;
  insert into public.items (clinic_id, name, unit, product_group, reorder_point, warning_window_days)
    values (clinic_b, 'Test B Meloxicam 1.5 mg/mL', 'mL', 'non_controlled_drug', 2, 90) returning id into b3;
  insert into public.stock_lots (clinic_id, item_id, location_id, lot_number, expires_on) values
    (clinic_b, b1, b_truck, 'B-100', today_b + 300) returning id into bl1;
  insert into public.stock_lots (clinic_id, item_id, location_id, lot_number, expires_on) values
    (clinic_b, b2, b_shelf, 'B-200', today_b + 700) returning id into bl2;
  insert into public.stock_lots (clinic_id, item_id, location_id, lot_number, expires_on) values
    (clinic_b, b3, b_truck, 'B-300', today_b + 1) returning id into bl3;      -- tomorrow in Arizona
  insert into public.stock_movements (clinic_id, stock_lot_id, change, reason, recorded_by, recorded_at) values
    (clinic_b, bl1, 250, 'received', owner_id, now() - interval '30 days'),
    (clinic_b, bl1, -5, 'dispensed', owner_id, now() - interval '3 days'),
    (clinic_b, bl2, 3, 'received', owner_id, now() - interval '30 days'),
    (clinic_b, bl3, 20, 'received', owner_id, now() - interval '30 days');
  insert into public.item_changes (clinic_id, item_id, changed_by, changed_at, field, old_value, new_value, reason) values
    (clinic_b, b1, owner_id, now() - interval '29 days', 'units_per_container', '100', '250', 'Test reason: new bottle size');
  insert into public.audit_log (clinic_id, category, action, actor_id, recorded_at, field, old_value, new_value) values
    (clinic_b, 'settings', 'clinic_added', owner_id, now() - interval '50 days', 'name', null, 'Test Clinic B'),
    (clinic_b, 'settings', 'clinic_added', owner_id, now() - interval '50 days', 'time_zone', null, 'America/Phoenix'),
    (clinic_b, 'settings', 'notification_toggled', owner_id, now() - interval '40 days', 'notify_low_stock', 'on', 'off');
end;
$$;
