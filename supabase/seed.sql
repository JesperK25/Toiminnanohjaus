-- Kotiohjaus seed data.
--
-- EVERYTHING HERE IS FICTIONAL. Names, addresses and notes are invented, and phone numbers
-- come from Ofcom's drama range (+44 7700 900xxx), which is never allocated to real people.
-- Never put real client or patient data into this project.
--
-- Demo sign-in (code 123456 for every number):
--   +44 7700 900001  Aino Virtanen     supervisor, alerts for all teams
--   +44 7700 900002  Mikael Lahtinen   supervisor, Itäinen tiimi
--   +44 7700 900003  Elina Korhonen    employee,   Itäinen tiimi
--   +44 7700 900004  Juho Mäkinen      employee,   Itäinen tiimi
--   +44 7700 900005  Sanna Nieminen    employee,   Itäinen tiimi (evening shift)
--   +44 7700 900006  Timo Heikkinen    employee,   Läntinen tiimi
--   +44 7700 900007  Laura Koskinen    employee,   Läntinen tiimi
--   +44 7700 900101  supervisor of the second organisation (tenant isolation tests)
--   +44 7700 900102  employee of the second organisation

-- ---------------------------------------------------------------------------
-- Organisations and teams
-- ---------------------------------------------------------------------------
insert into public.organizations (id, name) values
  ('10000000-0000-4000-a000-000000000001', 'Koivurannan kotihoito (demo)'),
  ('10000000-0000-4000-a000-000000000002', 'Testiorganisaatio B (demo)');

insert into public.teams (id, org_id, name) values
  ('20000000-0000-4000-a000-000000000001', '10000000-0000-4000-a000-000000000001', 'Itäinen tiimi'),
  ('20000000-0000-4000-a000-000000000002', '10000000-0000-4000-a000-000000000001', 'Läntinen tiimi'),
  ('20000000-0000-4000-a000-000000000003', '10000000-0000-4000-a000-000000000002', 'B-tiimi');

-- ---------------------------------------------------------------------------
-- Auth users (phone OTP). Phones are stored without the + prefix.
-- ---------------------------------------------------------------------------
insert into auth.users (
  instance_id, id, aud, role, phone, phone_confirmed_at, encrypted_password,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       u.phone, now(), '',
       '{"provider":"phone","providers":["phone"]}'::jsonb, '{}'::jsonb, now(), now(),
       '', '', '', ''
  from (values
    ('30000000-0000-4000-a000-000000000001'::uuid, '447700900001'),
    ('30000000-0000-4000-a000-000000000002'::uuid, '447700900002'),
    ('30000000-0000-4000-a000-000000000003'::uuid, '447700900003'),
    ('30000000-0000-4000-a000-000000000004'::uuid, '447700900004'),
    ('30000000-0000-4000-a000-000000000005'::uuid, '447700900005'),
    ('30000000-0000-4000-a000-000000000006'::uuid, '447700900006'),
    ('30000000-0000-4000-a000-000000000007'::uuid, '447700900007'),
    ('30000000-0000-4000-a000-000000000101'::uuid, '447700900101'),
    ('30000000-0000-4000-a000-000000000102'::uuid, '447700900102')
  ) as u(id, phone);

insert into auth.identities (
  id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text,
       jsonb_build_object('sub', u.id::text, 'phone', u.phone,
                          'phone_verified', true, 'email_verified', false),
       'phone', now(), now(), now()
  from auth.users u
 where u.phone like '4477009%';

-- ---------------------------------------------------------------------------
-- Staff and qualifications
-- ---------------------------------------------------------------------------
insert into public.staff (user_id, org_id, team_id, role, full_name, title) values
  ('30000000-0000-4000-a000-000000000001', '10000000-0000-4000-a000-000000000001', null,
   'supervisor', 'Aino Virtanen', 'Kotihoidon esihenkilö'),
  ('30000000-0000-4000-a000-000000000002', '10000000-0000-4000-a000-000000000001',
   '20000000-0000-4000-a000-000000000001', 'supervisor', 'Mikael Lahtinen', 'Tiiminvetäjä'),
  ('30000000-0000-4000-a000-000000000003', '10000000-0000-4000-a000-000000000001',
   '20000000-0000-4000-a000-000000000001', 'employee', 'Elina Korhonen', 'Lähihoitaja'),
  ('30000000-0000-4000-a000-000000000004', '10000000-0000-4000-a000-000000000001',
   '20000000-0000-4000-a000-000000000001', 'employee', 'Juho Mäkinen', 'Lähihoitaja'),
  ('30000000-0000-4000-a000-000000000005', '10000000-0000-4000-a000-000000000001',
   '20000000-0000-4000-a000-000000000001', 'employee', 'Sanna Nieminen', 'Sairaanhoitaja'),
  ('30000000-0000-4000-a000-000000000006', '10000000-0000-4000-a000-000000000001',
   '20000000-0000-4000-a000-000000000002', 'employee', 'Timo Heikkinen', 'Lähihoitaja'),
  ('30000000-0000-4000-a000-000000000007', '10000000-0000-4000-a000-000000000001',
   '20000000-0000-4000-a000-000000000002', 'employee', 'Laura Koskinen', 'Lähihoitaja'),
  ('30000000-0000-4000-a000-000000000101', '10000000-0000-4000-a000-000000000002', null,
   'supervisor', 'Birgitta Testaaja', 'Esihenkilö'),
  ('30000000-0000-4000-a000-000000000102', '10000000-0000-4000-a000-000000000002',
   '20000000-0000-4000-a000-000000000003', 'employee', 'Benjamin Testaaja', 'Lähihoitaja');

insert into public.qualifications (id, org_id, name) values
  ('40000000-0000-4000-a000-000000000001', '10000000-0000-4000-a000-000000000001', 'Lääkehoitolupa'),
  ('40000000-0000-4000-a000-000000000002', '10000000-0000-4000-a000-000000000001', 'Insuliinin pistäminen'),
  ('40000000-0000-4000-a000-000000000003', '10000000-0000-4000-a000-000000000001', 'Haavanhoito'),
  ('40000000-0000-4000-a000-000000000004', '10000000-0000-4000-a000-000000000002', 'Lääkehoitolupa');

insert into public.staff_qualifications (org_id, user_id, qualification_id) values
  ('10000000-0000-4000-a000-000000000001', '30000000-0000-4000-a000-000000000003', '40000000-0000-4000-a000-000000000001'),
  ('10000000-0000-4000-a000-000000000001', '30000000-0000-4000-a000-000000000003', '40000000-0000-4000-a000-000000000002'),
  ('10000000-0000-4000-a000-000000000001', '30000000-0000-4000-a000-000000000004', '40000000-0000-4000-a000-000000000001'),
  ('10000000-0000-4000-a000-000000000001', '30000000-0000-4000-a000-000000000005', '40000000-0000-4000-a000-000000000001'),
  ('10000000-0000-4000-a000-000000000001', '30000000-0000-4000-a000-000000000005', '40000000-0000-4000-a000-000000000002'),
  ('10000000-0000-4000-a000-000000000001', '30000000-0000-4000-a000-000000000005', '40000000-0000-4000-a000-000000000003'),
  ('10000000-0000-4000-a000-000000000001', '30000000-0000-4000-a000-000000000006', '40000000-0000-4000-a000-000000000001'),
  ('10000000-0000-4000-a000-000000000001', '30000000-0000-4000-a000-000000000007', '40000000-0000-4000-a000-000000000001'),
  ('10000000-0000-4000-a000-000000000001', '30000000-0000-4000-a000-000000000007', '40000000-0000-4000-a000-000000000002'),
  ('10000000-0000-4000-a000-000000000002', '30000000-0000-4000-a000-000000000102', '40000000-0000-4000-a000-000000000004');

-- ---------------------------------------------------------------------------
-- Clients (fictional) and their sensitive details
-- ---------------------------------------------------------------------------
insert into public.clients (id, org_id, team_id, full_name, street_address, postal_code, city) values
  ('50000000-0000-4000-a000-000000000001', '10000000-0000-4000-a000-000000000001', '20000000-0000-4000-a000-000000000001', 'Helmi Saarinen', 'Koivukuja 3 A 4', '01230', 'Mallila'),
  ('50000000-0000-4000-a000-000000000002', '10000000-0000-4000-a000-000000000001', '20000000-0000-4000-a000-000000000001', 'Veikko Rantanen', 'Mäntytie 12', '01230', 'Mallila'),
  ('50000000-0000-4000-a000-000000000003', '10000000-0000-4000-a000-000000000001', '20000000-0000-4000-a000-000000000001', 'Aune Lehtonen', 'Pihlajapolku 5 B 12', '01230', 'Mallila'),
  ('50000000-0000-4000-a000-000000000004', '10000000-0000-4000-a000-000000000001', '20000000-0000-4000-a000-000000000001', 'Eino Salminen', 'Kuusikatu 8 as. 2', '01230', 'Mallila'),
  ('50000000-0000-4000-a000-000000000005', '10000000-0000-4000-a000-000000000001', '20000000-0000-4000-a000-000000000001', 'Martta Heinonen', 'Vaahterakuja 1 C 21', '01230', 'Mallila'),
  ('50000000-0000-4000-a000-000000000006', '10000000-0000-4000-a000-000000000001', '20000000-0000-4000-a000-000000000001', 'Tauno Laine', 'Lehmustie 14', '01230', 'Mallila'),
  ('50000000-0000-4000-a000-000000000007', '10000000-0000-4000-a000-000000000001', '20000000-0000-4000-a000-000000000001', 'Kerttu Jokinen', 'Tammipolku 7 A 3', '01230', 'Mallila'),
  ('50000000-0000-4000-a000-000000000008', '10000000-0000-4000-a000-000000000001', '20000000-0000-4000-a000-000000000001', 'Olavi Turunen', 'Haapakatu 22', '01230', 'Mallila'),
  ('50000000-0000-4000-a000-000000000009', '10000000-0000-4000-a000-000000000001', '20000000-0000-4000-a000-000000000002', 'Sirkka Karjalainen', 'Rantatie 4', '01240', 'Mallila'),
  ('50000000-0000-4000-a000-000000000010', '10000000-0000-4000-a000-000000000001', '20000000-0000-4000-a000-000000000002', 'Reino Ahonen', 'Satamakatu 9 B 6', '01240', 'Mallila'),
  ('50000000-0000-4000-a000-000000000011', '10000000-0000-4000-a000-000000000001', '20000000-0000-4000-a000-000000000002', 'Elsa Väisänen', 'Lokkipolku 2', '01240', 'Mallila'),
  ('50000000-0000-4000-a000-000000000012', '10000000-0000-4000-a000-000000000001', '20000000-0000-4000-a000-000000000002', 'Paavo Hiltunen', 'Majakkatie 11', '01240', 'Mallila'),
  ('50000000-0000-4000-a000-000000000101', '10000000-0000-4000-a000-000000000002', '20000000-0000-4000-a000-000000000003', 'Bertta Esimerkki', 'Testikatu 1', '09990', 'Testilä');

insert into public.client_details (client_id, org_id, phone, access_instructions, important_notes) values
  ('50000000-0000-4000-a000-000000000001', '10000000-0000-4000-a000-000000000001', '+44 7700 900201', 'Ovikoodi 2468 (fiktiivinen). A-rappu, 2. kerros.', 'Tyypin 1 diabetes. Tarkista verensokeri ennen insuliinia.'),
  ('50000000-0000-4000-a000-000000000002', '10000000-0000-4000-a000-000000000001', '+44 7700 900202', 'Omakotitalo. Avain avainsäilössä oven vieressä.', 'Kuulo heikentynyt, puhu selkeästi ja kasvotusten.'),
  ('50000000-0000-4000-a000-000000000003', '10000000-0000-4000-a000-000000000001', '+44 7700 900203', 'Soita ovikelloa kahdesti, avaa itse.', 'Liikkuu rollaattorilla. Kaatumisriski.'),
  ('50000000-0000-4000-a000-000000000004', '10000000-0000-4000-a000-000000000001', '+44 7700 900204', 'Ovi on yleensä auki päivisin.', 'Muistisairaus, voi olla aamuisin sekava.'),
  ('50000000-0000-4000-a000-000000000005', '10000000-0000-4000-a000-000000000001', '+44 7700 900205', 'Ovikoodi 1357 (fiktiivinen). Hissi käytössä.', 'Säärihaava vasemmassa jalassa. Lateksiallergia.'),
  ('50000000-0000-4000-a000-000000000006', '10000000-0000-4000-a000-000000000001', '+44 7700 900206', 'Koira pihalla, kiltti. Kulje sivuovesta.', null),
  ('50000000-0000-4000-a000-000000000007', '10000000-0000-4000-a000-000000000001', '+44 7700 900207', 'Avain avainsäilössä, koodi toimistolta.', 'Pitää ulkoilusta, muista lämpimät vaatteet.'),
  ('50000000-0000-4000-a000-000000000008', '10000000-0000-4000-a000-000000000001', '+44 7700 900208', 'Omakotitalo, etuovi.', 'Silmätipat jääkaapissa.'),
  ('50000000-0000-4000-a000-000000000009', '10000000-0000-4000-a000-000000000001', '+44 7700 900209', 'Ovikoodi 9753 (fiktiivinen).', 'Tyypin 2 diabetes, insuliinihoito.'),
  ('50000000-0000-4000-a000-000000000010', '10000000-0000-4000-a000-000000000001', '+44 7700 900210', 'B-rappu, 3. kerros, ei hissiä.', null),
  ('50000000-0000-4000-a000-000000000011', '10000000-0000-4000-a000-000000000001', '+44 7700 900211', 'Avain avainsäilössä.', 'Näkö heikentynyt.'),
  ('50000000-0000-4000-a000-000000000012', '10000000-0000-4000-a000-000000000001', '+44 7700 900212', 'Soita ennen tuloa.', null),
  ('50000000-0000-4000-a000-000000000101', '10000000-0000-4000-a000-000000000002', '+44 7700 900299', 'Testiovi.', 'Organisaation B salainen huomio.');

-- ---------------------------------------------------------------------------
-- Visit plans. The window is local Helsinki time.
-- ---------------------------------------------------------------------------
insert into public.client_visit_plans (
  id, org_id, client_id, weekdays, window_start, window_end, duration_min,
  required_qualification_id, default_instructions, tasks, valid_from)
values
  ('60000000-0000-4000-a000-000000000001', '10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000001', '{1,2,3,4,5,6,7}', '07:30', '08:15', 30, '40000000-0000-4000-a000-000000000002',
   'Mittaa verensokeri ja pistä aamuinsuliini ohjeen mukaan. Varmista, että aamupala tulee syödyksi.',
   '[{"id":"t1","label":"Verensokerin mittaus"},{"id":"t2","label":"Insuliinin pistäminen"},{"id":"t3","label":"Aamupala"}]', current_date - 60),
  ('60000000-0000-4000-a000-000000000002', '10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000001', '{1,2,3,4,5,6,7}', '17:00', '17:45', 20, '40000000-0000-4000-a000-000000000002',
   'Iltainsuliini ja verensokerin mittaus.',
   '[{"id":"t1","label":"Verensokerin mittaus"},{"id":"t2","label":"Insuliinin pistäminen"}]', current_date - 60),
  ('60000000-0000-4000-a000-000000000003', '10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000002', '{1,2,3,4,5,6,7}', '08:00', '08:45', 30, '40000000-0000-4000-a000-000000000001',
   'Anna aamulääkkeet dosetista ja auta tukisukat jalkaan.',
   '[{"id":"t1","label":"Aamulääkkeet"},{"id":"t2","label":"Tukisukat"}]', current_date - 60),
  ('60000000-0000-4000-a000-000000000004', '10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000003', '{1,2,3,4,5,6,7}', '08:30', '09:30', 45, null,
   'Avusta aamupesuissa ja pukeutumisessa. Laita aamupala.',
   '[{"id":"t1","label":"Aamupesut"},{"id":"t2","label":"Pukeutuminen"},{"id":"t3","label":"Aamupala"}]', current_date - 60),
  ('60000000-0000-4000-a000-000000000005', '10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000004', '{1,2,3,4,5,6,7}', '09:00', '09:45', 20, '40000000-0000-4000-a000-000000000001',
   'Anna lääkkeet ja seuraa vointia. Kirjaa poikkeamat.',
   '[{"id":"t1","label":"Lääkkeet"},{"id":"t2","label":"Voinnin seuranta"}]', current_date - 60),
  ('60000000-0000-4000-a000-000000000006', '10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000005', '{1,3,5}', '09:30', '10:30', 45, '40000000-0000-4000-a000-000000000003',
   'Säärihaavan hoito ja sidosten vaihto. Käytä lateksittomia käsineitä.',
   '[{"id":"t1","label":"Haavan puhdistus"},{"id":"t2","label":"Sidosten vaihto"}]', current_date - 60),
  ('60000000-0000-4000-a000-000000000007', '10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000005', '{1,2,3,4,5,6,7}', '12:00', '12:45', 20, null,
   'Lämmitä lounas ja seuraa ruokailua.',
   '[{"id":"t1","label":"Lounas"}]', current_date - 60),
  ('60000000-0000-4000-a000-000000000008', '10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000006', '{2,5}', '10:00', '10:45', 30, null,
   'Suihkuapu ja ihon rasvaus.',
   '[{"id":"t1","label":"Suihku"},{"id":"t2","label":"Ihon rasvaus"}]', current_date - 60),
  ('60000000-0000-4000-a000-000000000009', '10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000006', '{1,2,3,4,5,6,7}', '13:00', '13:45', 20, '40000000-0000-4000-a000-000000000001',
   'Anna päivälääkkeet.',
   '[{"id":"t1","label":"Päivälääkkeet"}]', current_date - 60),
  ('60000000-0000-4000-a000-000000000010', '10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000007', '{1,2,3,4,5,6,7}', '11:00', '11:45', 30, null,
   'Lounas ja lyhyt ulkoilu, jos sää sallii.',
   '[{"id":"t1","label":"Lounas"},{"id":"t2","label":"Ulkoilu"}]', current_date - 60),
  ('60000000-0000-4000-a000-000000000011', '10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000008', '{1,2,3,4,5,6,7}', '07:45', '08:30', 20, '40000000-0000-4000-a000-000000000001',
   'Aamulääkkeet ja silmätipat.',
   '[{"id":"t1","label":"Aamulääkkeet"},{"id":"t2","label":"Silmätipat"}]', current_date - 60),
  ('60000000-0000-4000-a000-000000000012', '10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000008', '{1,2,3,4,5,6,7}', '18:00', '18:45', 20, '40000000-0000-4000-a000-000000000001',
   'Iltalääkkeet ja silmätipat.',
   '[{"id":"t1","label":"Iltalääkkeet"},{"id":"t2","label":"Silmätipat"}]', current_date - 60),
  ('60000000-0000-4000-a000-000000000013', '10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000009', '{1,2,3,4,5,6,7}', '08:00', '08:45', 30, '40000000-0000-4000-a000-000000000002',
   'Verensokerin mittaus ja insuliini. Aamupala.',
   '[{"id":"t1","label":"Verensokerin mittaus"},{"id":"t2","label":"Insuliinin pistäminen"}]', current_date - 60),
  ('60000000-0000-4000-a000-000000000014', '10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000010', '{1,2,3,4,5,6,7}', '09:00', '09:45', 30, '40000000-0000-4000-a000-000000000001',
   'Aamulääkkeet ja aamutoimet.',
   '[{"id":"t1","label":"Aamulääkkeet"},{"id":"t2","label":"Aamutoimet"}]', current_date - 60),
  -- No instructions on purpose: the board shows a "missing instructions" warning.
  ('60000000-0000-4000-a000-000000000015', '10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000011', '{1,2,3,4,5,6,7}', '10:00', '11:00', 45, null,
   null, '[]', current_date - 60),
  ('60000000-0000-4000-a000-000000000016', '10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000012', '{1,2,3,4,5,6,7}', '11:30', '12:15', 20, '40000000-0000-4000-a000-000000000001',
   'Päivälääkkeet ja lounas.',
   '[{"id":"t1","label":"Päivälääkkeet"},{"id":"t2","label":"Lounas"}]', current_date - 60),
  ('60000000-0000-4000-a000-000000000101', '10000000-0000-4000-a000-000000000002', '50000000-0000-4000-a000-000000000101', '{1,2,3,4,5,6,7}', '09:00', '10:00', 30, null,
   'Organisaation B ohje.',
   '[{"id":"t1","label":"Testitehtävä"}]', current_date - 60);

-- ---------------------------------------------------------------------------
-- Shifts for the last 8 days and the next 14. Morning 07-15, Sanna evening 12-20.
-- Juho is off on Sundays and Sanna on Saturdays, so the board has "not on shift" cases.
-- ---------------------------------------------------------------------------
insert into public.shifts (org_id, user_id, starts_at, ends_at)
select s.org_id, s.user_id,
       (d.day + s.starts) at time zone 'Europe/Helsinki',
       (d.day + s.ends) at time zone 'Europe/Helsinki'
  from (values
    ('10000000-0000-4000-a000-000000000001'::uuid, '30000000-0000-4000-a000-000000000003'::uuid, time '07:00', time '15:00', 0),
    ('10000000-0000-4000-a000-000000000001'::uuid, '30000000-0000-4000-a000-000000000004'::uuid, time '07:00', time '15:00', 7),
    ('10000000-0000-4000-a000-000000000001'::uuid, '30000000-0000-4000-a000-000000000005'::uuid, time '12:00', time '20:00', 6),
    ('10000000-0000-4000-a000-000000000001'::uuid, '30000000-0000-4000-a000-000000000006'::uuid, time '07:00', time '15:00', 0),
    ('10000000-0000-4000-a000-000000000001'::uuid, '30000000-0000-4000-a000-000000000007'::uuid, time '07:00', time '15:00', 0),
    ('10000000-0000-4000-a000-000000000002'::uuid, '30000000-0000-4000-a000-000000000102'::uuid, time '07:00', time '15:00', 0)
  ) as s(org_id, user_id, starts, ends, day_off)
 cross join lateral (
   select private.today() + n as day from generate_series(-8, 14) as n
 ) d
 where extract(isodow from d.day)::integer <> s.day_off;

-- ---------------------------------------------------------------------------
-- Visits from the plans, then a realistic history:
--   * past days and today: assigned to a qualified employee on shift, published
--   * visits whose window has already ended: done, with documentation
--   * today's evening visits: left unassigned (drag them on the board)
--   * tomorrow onwards: unassigned and unpublished ("copy previous week" has data to copy)
-- ---------------------------------------------------------------------------
-- A month ahead, like the nightly job, so the client calendar has something to show.
select private.generate_visits_for_org('10000000-0000-4000-a000-000000000001', private.today() - 8, private.today() + 31, null);
select private.generate_visits_for_org('10000000-0000-4000-a000-000000000002', private.today() - 8, private.today() + 31, null);

do $seed$
declare
  v record;
  v_emp uuid;
  v_today date := private.today();
  v_started timestamptz;
  v_notes text[] := array[
    'Käynti toteutui suunnitellusti. Vointi ennallaan, mieliala hyvä.',
    'Asiakas oli hyvävointinen. Tehtävät tehty ohjeen mukaan.',
    'Ruokahalu tavallista heikompi, muuten vointi ennallaan. Seurataan.',
    'Käynti sujui hyvin. Asiakas kertoi nukkuneensa hyvin.',
    'Tehtävät tehty. Asiakas toivoi, että seuraavalla kerralla ulkoillaan.'];
  i integer := 0;
begin
  for v in
    select x.*
      from public.visits x
     where x.visit_date <= v_today
     order by x.visit_date, x.team_id, x.window_start, x.id
  loop
    -- Today's evening visits stay unassigned for the demo.
    continue when v.visit_date = v_today
              and v.org_id = '10000000-0000-4000-a000-000000000001'
              and (v.window_start at time zone 'Europe/Helsinki')::time >= time '16:00';

    select s.user_id into v_emp
      from public.shifts s
      join public.staff st on st.user_id = s.user_id and st.role = 'employee' and st.team_id = v.team_id
     where s.shift_date = v.visit_date
       and s.starts_at <= v.window_start and s.ends_at >= v.window_end
       and (v.required_qualification_id is null or exists (
             select 1 from public.staff_qualifications q
              where q.user_id = s.user_id and q.qualification_id = v.required_qualification_id))
     order by (select coalesce(sum(y.duration_min), 0) from public.visits y
                where y.assigned_to = s.user_id and y.visit_date = v.visit_date),
              s.user_id
     limit 1;

    continue when v_emp is null;

    update public.visits
       set assigned_to = v_emp,
           sort_order = (select count(*) from public.visits y
                          where y.assigned_to = v_emp and y.visit_date = v.visit_date and y.id <> v.id)
     where id = v.id;

    if v.window_end < now() then
      v_started := v.window_start + interval '5 minutes';
      update public.visits
         set status = 'done',
             started_at = v_started,
             ended_at = v_started + make_interval(mins => v.duration_min)
       where id = v.id;

      i := i + 1;
      insert into public.documentation (org_id, client_id, visit_id, author_id, body, completed_tasks, created_at)
      values (
        v.org_id, v.client_id, v.id, v_emp, v_notes[1 + (i % 5)],
        coalesce((select jsonb_agg(t ->> 'id') from jsonb_array_elements(v.tasks) t), '[]'::jsonb),
        v_started + make_interval(mins => v.duration_min));
    end if;
  end loop;

  -- Publish every day up to today for all teams that have visits.
  insert into public.list_publications (org_id, team_id, visit_date, published_at, published_by)
  select distinct x.org_id, x.team_id, x.visit_date,
         (x.visit_date - 1 + time '15:00') at time zone 'Europe/Helsinki',
         case x.org_id
           when '10000000-0000-4000-a000-000000000001'::uuid then '30000000-0000-4000-a000-000000000002'::uuid
           else '30000000-0000-4000-a000-000000000101'::uuid
         end
    from public.visits x
   where x.visit_date <= v_today;
end;
$seed$;

-- ---------------------------------------------------------------------------
-- An open incident and two announcements
-- ---------------------------------------------------------------------------
insert into public.incidents (org_id, visit_id, reported_by, type, message)
select v.org_id, v.id, v.assigned_to, 'no_answer', 'Asiakas ei avaa ovea, puhelimeen ei vastata.'
  from public.visits v
 where v.org_id = '10000000-0000-4000-a000-000000000001'
   and v.visit_date = private.today()
   and v.assigned_to is not null
 order by v.window_start
 limit 1;

-- An older, resolved incident for Helmi Saarinen, so the client menu has a history.
insert into public.incidents (
  org_id, visit_id, reported_by, type, message, created_at, resolved_at, resolved_by)
select v.org_id, v.id, v.assigned_to, 'need_help',
       'Asiakas huimasi aamulla, istutettu ja verensokeri mitattu (5,8). Omainen tietää.',
       v.window_start + interval '20 minutes',
       v.window_start + interval '2 hours',
       '30000000-0000-4000-a000-000000000002'
  from public.visits v
 where v.client_id = '50000000-0000-4000-a000-000000000001'
   and v.plan_id = '60000000-0000-4000-a000-000000000001'
   and v.visit_date = private.today() - 5
   and v.assigned_to is not null;

-- ---------------------------------------------------------------------------
-- Muistilaput: short notes about clients (fictional)
-- ---------------------------------------------------------------------------
insert into public.client_notes (org_id, client_id, author_id, body, created_at) values
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000001', '30000000-0000-4000-a000-000000000003',
   'Palovaroitin ja turvaranneke testattu, molemmat toimivat.', now() - interval '2 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000001', '30000000-0000-4000-a000-000000000004',
   'Insuliinikynän neulat vähissä. Apteekkitilaus tehty, toimitus torstaina.', now() - interval '6 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000001', '30000000-0000-4000-a000-000000000002',
   'Tytär hoitaa lääkärikäynnit ja on tavoitettavissa iltaisin.', now() - interval '30 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000002', '30000000-0000-4000-a000-000000000004',
   'Kuulolaitteen paristot vaihdettu. Varaparistot keittiön laatikossa.', now() - interval '3 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000003', '30000000-0000-4000-a000-000000000005',
   'Rollaattorin jarru jäykkä, asiasta kerrottu omaiselle.', now() - interval '1 day'),
  ('10000000-0000-4000-a000-000000000002', '50000000-0000-4000-a000-000000000101', '30000000-0000-4000-a000-000000000102',
   'Organisaation B muistilappu.', now() - interval '1 day');

-- An archived note: out of date, so it is no longer shown.
insert into public.client_notes (
  org_id, client_id, author_id, body, created_at, archived_at, archived_by) values
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000001', '30000000-0000-4000-a000-000000000005',
   'Vesikatko maanantaina klo 8-12, tuo pullovettä mukana.', now() - interval '20 days',
   now() - interval '18 days', '30000000-0000-4000-a000-000000000002');

-- ---------------------------------------------------------------------------
-- Hoitosuunnitelmat (fictional). Helmi has two versions, so the history shows.
-- ---------------------------------------------------------------------------
insert into public.care_plans (org_id, client_id, version, goals, sections, review_date, created_by, created_at) values
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000001', 1,
   'Helmi asuu kotona turvallisesti ja hoitaa diabetestaan ohjatusti.',
   '[{"area": "medication", "need": "Tyypin 1 diabetes, insuliinihoito.", "actions": "Verensokeri mitataan ennen insuliinia."},
     {"area": "nutrition", "need": "Syö säännöllisesti.", "actions": "Varmistetaan aamupala."}]',
   null, '30000000-0000-4000-a000-000000000002', now() - interval '70 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000001', 2,
   'Helmi asuu kotona turvallisesti. Verensokeri pysyy tavoitealueella, ja hän ulkoilee päivittäin.',
   '[{"area": "daily_living", "need": "Tarvitsee apua sukkien pukemisessa ja suihkussa.", "actions": "Avustetaan aamulla pukeutumisessa. Suihku keskiviikkoisin iltakäynnillä."},
     {"area": "nutrition", "need": "Ruokahalu vaihtelee, paino laskenut 2 kg kolmessa kuukaudessa.", "actions": "Varmistetaan, että aamupala syödään. Punnitus maanantaisin, tulos kirjaukseen."},
     {"area": "mobility", "need": "Liikkuu sisällä itsenäisesti, ulkona kepin kanssa.", "actions": "Lyhyt ulkoilu kuivalla säällä iltapäiväkäynnillä."},
     {"area": "medication", "need": "Tyypin 1 diabetes, insuliinihoito. Tabletit annosjakelussa.", "actions": "Verensokeri mitataan ennen insuliinia ja arvo kirjataan. Insuliini lääkelistan mukaan."},
     {"area": "health", "need": "Huimausta aamuisin.", "actions": "Noustaan rauhassa istumaan ennen seisomista. Verenpaine mitataan maanantaisin."},
     {"area": "social", "need": "Tytär käy viikonloppuisin ja hoitaa lääkärikäynnit.", "actions": "Muutoksista kerrotaan tyttärelle Helmin luvalla."}]',
   private.today() + 45, '30000000-0000-4000-a000-000000000002', now() - interval '12 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000002', 1,
   'Veikko pärjää kotona ja saa ohjeet selvästi, vaikka kuulo on heikentynyt.',
   '[{"area": "daily_living", "need": "Peseytyy itse, tarvitsee apua selän pesussa.", "actions": "Suihkuapu perjantaisin."},
     {"area": "medication", "need": "Verenohennus- ja nesteenpoistolääkitys.", "actions": "Lääkkeet annosjakelusta aamulla ja illalla. Nilkkojen turvotus seurataan."},
     {"area": "social", "need": "Kuulo heikentynyt, kuulolaite käytössä.", "actions": "Puhutaan kasvotusten ja selkeästi. Kuulolaitteen paristot tarkistetaan maanantaisin."}]',
   private.today() + 60, '30000000-0000-4000-a000-000000000001', now() - interval '30 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000003', 1,
   'Aune liikkuu kotona turvallisesti kaatumatta.',
   '[{"area": "mobility", "need": "Liikkuu rollaattorilla, kaatumisriski.", "actions": "Rollaattori aina käden ulottuvilla. Kulkureitit pidetään vapaina."},
     {"area": "daily_living", "need": "Tarvitsee apua kylvyssä.", "actions": "Kylpyapu tiistaisin, liukuesteet käytössä."}]',
   private.today() + 20, '30000000-0000-4000-a000-000000000002', now() - interval '25 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000009', 1,
   'Sirkan diabetes pysyy hoitotasapainossa.',
   '[{"area": "medication", "need": "Tyypin 2 diabetes, insuliini ja tabletit.", "actions": "Verensokeri mitataan aamulla, insuliini lääkelistan mukaan."}]',
   null, '30000000-0000-4000-a000-000000000001', now() - interval '40 days'),
  ('10000000-0000-4000-a000-000000000002', '50000000-0000-4000-a000-000000000101', 1,
   'Organisaation B hoitosuunnitelma.',
   '[{"area": "health", "need": "Organisaation B salainen tarve.", "actions": "Organisaation B toimet."}]',
   null, '30000000-0000-4000-a000-000000000101', now() - interval '5 days');

-- ---------------------------------------------------------------------------
-- Lääkkeet. FICTIONAL demo data for fictional clients, not medical guidance.
-- ---------------------------------------------------------------------------
insert into public.medications (
  org_id, client_id, name, strength, dose, times, as_needed, purpose, instructions,
  started_on, created_by, created_at) values
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000001',
   'Insuliini glargiini', '100 yks/ml', '18 yksikköä ihon alle', '{evening}', false,
   'Diabetes (perusinsuliini)', 'Mittaa verensokeri ennen pistosta.',
   private.today() - 200, '30000000-0000-4000-a000-000000000002', now() - interval '200 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000001',
   'Insuliini aspart', '100 yks/ml', 'Aterian yhteydessä annostaulukon mukaan', '{morning,noon,evening}', false,
   'Diabetes (ateriainsuliini)', 'Annostaulukko on jääkaapin ovessa.',
   private.today() - 200, '30000000-0000-4000-a000-000000000002', now() - interval '200 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000001',
   'Levotyroksiini', '50 mikrog', '1 tabletti', '{morning}', false,
   'Kilpirauhasen vajaatoiminta', 'Tyhjään vatsaan, puoli tuntia ennen aamupalaa.',
   private.today() - 400, '30000000-0000-4000-a000-000000000002', now() - interval '400 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000001',
   'Parasetamoli', '500 mg', '1–2 tablettia, enintään 6 tablettia vuorokaudessa', '{}', true,
   'Kipu', 'Kirjaa annettu määrä ja kellonaika.',
   private.today() - 90, '30000000-0000-4000-a000-000000000002', now() - interval '90 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000002',
   'Apiksabaani', '5 mg', '1 tabletti', '{morning,evening}', false,
   'Eteisvärinä (verenohennus)', 'Ei saa jäädä väliin. Kaatuessa yhteys esihenkilöön.',
   private.today() - 300, '30000000-0000-4000-a000-000000000001', now() - interval '300 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000002',
   'Furosemidi', '40 mg', '1 tabletti', '{morning}', false,
   'Turvotus', 'Seuraa nilkkojen turvotusta.',
   private.today() - 120, '30000000-0000-4000-a000-000000000001', now() - interval '120 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000003',
   'D-vitamiini', '20 mikrog', '1 tabletti', '{morning}', false,
   'Luuston terveys', null,
   private.today() - 365, '30000000-0000-4000-a000-000000000002', now() - interval '365 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000003',
   'Parasetamoli', '500 mg', '1 tabletti, enintään 4 tablettia vuorokaudessa', '{}', true,
   'Kipu', 'Kirjaa annettu määrä ja kellonaika.',
   private.today() - 60, '30000000-0000-4000-a000-000000000002', now() - interval '60 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000009',
   'Metformiini', '500 mg', '1 tabletti', '{morning,evening}', false,
   'Tyypin 2 diabetes', 'Ruoan kanssa.',
   private.today() - 500, '30000000-0000-4000-a000-000000000001', now() - interval '500 days'),
  ('10000000-0000-4000-a000-000000000002', '50000000-0000-4000-a000-000000000101',
   'Organisaation B lääke', '1 mg', '1 tabletti', '{morning}', false,
   null, null,
   private.today() - 10, '30000000-0000-4000-a000-000000000101', now() - interval '10 days');

-- An ended course: no longer on the list, kept for the record.
insert into public.medications (
  org_id, client_id, name, strength, dose, times, as_needed, purpose, started_on,
  created_by, created_at, ended_at, ended_by, end_reason) values
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000001',
   'Kefaleksiini', '500 mg', '1 kapseli', '{morning,noon,evening}', false,
   'Virtsatieinfektio', private.today() - 20, '30000000-0000-4000-a000-000000000002',
   now() - interval '20 days', now() - interval '13 days',
   '30000000-0000-4000-a000-000000000002', 'Kuuri päättyi.');

-- ---------------------------------------------------------------------------
-- Riskien arvioinnit (fictional). Helmi has two, so the history shows.
-- ---------------------------------------------------------------------------
insert into public.risk_assessments (org_id, client_id, version, items, summary, next_review, assessed_by, created_at) values
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000001', 1,
   '[{"category": "medication", "level": "high", "measures": "Verensokeri ennen jokaista insuliinia."},
     {"category": "falls", "level": "low", "measures": ""}]',
   null, null, '30000000-0000-4000-a000-000000000002', now() - interval '60 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000001', 2,
   '[{"category": "medication", "level": "high", "measures": "Insuliinihoito: verensokeri ennen jokaista pistosta. Matalan sokerin ensiapu (mehu) jääkaapissa."},
     {"category": "falls", "level": "medium", "measures": "Aamuhuimaus. Noustaan istumaan ennen seisomista, kynnysmatot poistettu."},
     {"category": "nutrition", "level": "medium", "measures": "Paino laskussa. Punnitus viikoittain, välipala iltakäynnillä."},
     {"category": "home_safety", "level": "low", "measures": "Liesivahti asennettu, palovaroitin testattu."}]',
   'Suurin riski on matala verensokeri aamuisin. Arvioidaan uudelleen, kun paino on vakaa.',
   private.today() + 30, '30000000-0000-4000-a000-000000000002', now() - interval '12 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000002', 1,
   '[{"category": "falls", "level": "high", "measures": "Verenohennuslääkitys: kaatuessa aina yhteys esihenkilöön. Turvaranneke käytössä."},
     {"category": "medication", "level": "medium", "measures": "Lääkkeet annosjakelusta, otto varmistetaan."}]',
   null, private.today() + 60, '30000000-0000-4000-a000-000000000001', now() - interval '30 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000003', 1,
   '[{"category": "falls", "level": "high", "measures": "Rollaattori aina käden ulottuvilla, yövalo päällä, liukuesteet kylpyhuoneessa."}]',
   'Kaatumisriski on suuri.', private.today() + 20, '30000000-0000-4000-a000-000000000002', now() - interval '25 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000004', 1,
   '[{"category": "cognition", "level": "high", "measures": "Muistisairaus. Lääkkeet lukitussa kaapissa, ulko-ovessa hälytin."}]',
   null, private.today() + 14, '30000000-0000-4000-a000-000000000002', now() - interval '8 days'),
  ('10000000-0000-4000-a000-000000000001', '50000000-0000-4000-a000-000000000006', 1,
   '[{"category": "staff_safety", "level": "medium", "measures": "Koira pihalla. Kulje sivuovesta ja pyydä pitämään koira sisällä käynnin ajan."}]',
   null, null, '30000000-0000-4000-a000-000000000002', now() - interval '50 days'),
  ('10000000-0000-4000-a000-000000000002', '50000000-0000-4000-a000-000000000101', 1,
   '[{"category": "infection", "level": "high", "measures": "Organisaation B salainen toimenpide."}]',
   null, null, '30000000-0000-4000-a000-000000000101', now() - interval '5 days');

insert into public.announcements (org_id, team_id, created_by, body, created_at) values
  ('10000000-0000-4000-a000-000000000001', '20000000-0000-4000-a000-000000000001', '30000000-0000-4000-a000-000000000002',
   'Muistutus: tiimipalaveri perjantaina klo 13 toimistolla.', now() - interval '1 day'),
  ('10000000-0000-4000-a000-000000000001', null, '30000000-0000-4000-a000-000000000001',
   'Uudet suojakäsineet ovat saapuneet varastoon. Hae omasi toimistolta.', now() - interval '3 hours'),
  ('10000000-0000-4000-a000-000000000002', null, '30000000-0000-4000-a000-000000000101',
   'Organisaation B sisäinen tiedote.', now() - interval '2 hours');
