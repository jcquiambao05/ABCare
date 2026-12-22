-- ============================================================
-- ABCare OmniFlow — Demo Activity Data
-- Fictional patients, visits, appointments and records that fill the
-- dashboard, queue, calendar and audit log.
--
-- Run after full_schema.sql and seed_demo_data.sql:
--   psql -U postgres -d postgres -f database/seed_demo_activity.sql
--
-- Dates are counted from the day the file is run. Run it again to refresh them.
-- It only removes and adds rows whose id starts with "demo-".
-- For demo databases only. Do not run it on a database with real patients.
-- ============================================================

BEGIN;
SET LOCAL timezone = 'Asia/Manila';

-- Same input always gives the same number from 0 to 99
CREATE FUNCTION pg_temp.pct(key text) RETURNS int LANGUAGE sql IMMUTABLE AS
  $$ SELECT ((hashtext(key)::bigint + 2147483648) % 100)::int $$;

-- ── Remove the previous demo activity ──────────────────────────────────────
DELETE FROM appointment_status_log WHERE appointment_id LIKE 'demo-%';
DELETE FROM appointment_tokens WHERE appointment_id LIKE 'demo-%';
DELETE FROM appointments WHERE id LIKE 'demo-%';
DELETE FROM audit_logs WHERE id LIKE 'demo-%';
DELETE FROM schedule_blocks WHERE id LIKE 'demo-%';
DELETE FROM queue WHERE id LIKE 'demo-%';
DELETE FROM consultation_records WHERE id LIKE 'demo-%';
DELETE FROM prescriptions WHERE id LIKE 'demo-%';
DELETE FROM procedures WHERE id LIKE 'demo-%';

-- ── Patients ───────────────────────────────────────────────────────────────
CREATE TEMP TABLE demo_patient (n int, full_name text, gender text, dob date, civil_status text, occupation text, condition text, verified boolean) ON COMMIT DROP;
INSERT INTO demo_patient VALUES
  (11, 'Bautista, Carmela Ignacio',   'Female', '1979-04-12', 'Married', 'Accountant',        'hypertension', true),
  (12, 'Cruz, Miguel Antonio',        'Male',   '1988-09-03', 'Single',  'Software Developer','allergies',    true),
  (13, 'Domingo, Rosalinda Perez',    'Female', '1958-02-27', 'Widowed', 'Retired Teacher',   'diabetes',     true),
  (14, 'Espinosa, Gabriel Luis',      'Male',   '2001-12-09', 'Single',  'College Student',   'asthma',       true),
  (15, 'Fernandez, Patricia Anne',    'Female', '1992-07-18', 'Married', 'Bank Teller',       'thyroid',      true),
  (16, 'Gonzales, Ricardo Manuel',    'Male',   '1966-10-30', 'Married', 'Farmer',            'hypertension', true),
  (17, 'Hernandez, Isabel Corazon',   'Female', '1973-05-21', 'Married', 'Market Vendor',     'diabetes',     true),
  (18, 'Ignacio, Paulo Vicente',      'Male',   '1995-01-15', 'Single',  'Delivery Rider',    'back_pain',    false),
  (19, 'Javier, Lorna Magsaysay',     'Female', '1961-08-06', 'Married', 'Seamstress',        'hypertension', true),
  (20, 'Lopez, Christian Dale',       'Male',   '1984-03-25', 'Married', 'Electrician',       'back_pain',    true),
  (21, 'Manalo, Beatriz Soledad',     'Female', '1949-11-11', 'Widowed', 'Homemaker',         'diabetes',     true),
  (22, 'Navarro, Jerome Alexis',      'Male',   '1998-06-02', 'Single',  'Barista',           'allergies',    false),
  (23, 'Ocampo, Marites Delfin',      'Female', '1981-09-14', 'Married', 'Public School Teacher', 'thyroid',  true),
  (24, 'Pascual, Ernesto Valdez',     'Male',   '1955-04-04', 'Married', 'Retired Driver',    'hypertension', true),
  (25, 'Quinto, Katrina Joy',         'Female', '2003-02-19', 'Single',  'College Student',   'asthma',       true),
  (26, 'Rivera, Leonardo Simon',      'Male',   '1976-12-28', 'Married', 'Security Guard',    'hypertension', true),
  (27, 'Salazar, Vivian Therese',     'Female', '1990-10-07', 'Single',  'Graphic Designer',  'back_pain',    false),
  (28, 'Tolentino, Arnel Felipe',     'Male',   '1969-07-23', 'Married', 'Carpenter',         'diabetes',     true),
  (29, 'Uy, Stephanie Claire',        'Female', '1987-05-05', 'Married', 'Pharmacist',        'allergies',    true),
  (30, 'Valencia, Rodrigo Emilio',    'Male',   '1963-01-31', 'Married', 'Store Owner',       'hypertension', true);

-- Contact numbers are placeholders, not real numbers
INSERT INTO patients (id, full_name, age, gender, date_of_birth, civil_status, address, contact_number, occupation, verified_by_doctor, verified_at, verified_by, created_at)
SELECT 'pat-0' || n, full_name, date_part('year', age(dob))::int, gender, dob, civil_status, 'Cabanatuan City, Nueva Ecija',
       '090000000' || n, occupation, verified, CASE WHEN verified THEN now() - (130 - n) * interval '1 day' END,
       CASE WHEN verified THEN 'doctor-001' END, now() - (131 - n) * interval '1 day'
FROM demo_patient
ON CONFLICT (id) DO NOTHING;

INSERT INTO patient_medical_history (patient_id, past_medical, maintenance_medications_text, personal_social_history, family_history)
SELECT 'pat-0' || n,
  CASE condition
    WHEN 'hypertension' THEN '{"hypertension":{"checked":true,"notes":"On medication"}}'
    WHEN 'diabetes'     THEN '{"diabetes_mellitus":{"checked":true,"notes":"Type 2"}}'
    WHEN 'asthma'       THEN '{"bronchial_asthma":{"checked":true,"notes":"Triggered by dust"}}'
    WHEN 'thyroid'      THEN '{"thyroid_disease":{"checked":true,"notes":"Hypothyroidism"}}'
    WHEN 'allergies'    THEN '{"allergies":{"checked":true,"notes":"Shellfish"}}'
    ELSE '{}' END::jsonb,
  CASE condition WHEN 'hypertension' THEN 'Losartan 50mg OD' WHEN 'diabetes' THEN 'Metformin 500mg BID' WHEN 'thyroid' THEN 'Levothyroxine 50mcg OD' END,
  '{}'::jsonb, '{}'::jsonb
FROM demo_patient
ON CONFLICT (patient_id) DO NOTHING;

-- ── Doctor schedule ────────────────────────────────────────────────────────
INSERT INTO doctor_schedules (doctor_id, day_of_week, start_time, end_time, slot_duration_minutes, max_patients_per_slot, is_active)
SELECT 'doctor-001', d, '09:00', CASE WHEN d = 6 THEN '12:00' ELSE '17:00' END::time, 30, 1, true
FROM generate_series(1, 6) d
ON CONFLICT (doctor_id, day_of_week) DO NOTHING;

INSERT INTO schedule_blocks (id, doctor_id, block_date, reason)
SELECT 'demo-block', 'doctor-001', CURRENT_DATE + 7 + (10 - extract(dow FROM CURRENT_DATE)::int) % 7, 'Medical conference';

-- Clinic days: Monday to Saturday, 200 days back and 28 days ahead
CREATE TEMP TABLE demo_day ON COMMIT DROP AS
SELECT d::date AS day, extract(dow FROM d)::int AS dow, CURRENT_DATE - d::date AS ago
FROM generate_series(CURRENT_DATE - 200, CURRENT_DATE + 28, interval '1 day') d
WHERE extract(dow FROM d) <> 0
  AND to_char(d, 'MM-DD') NOT IN ('12-25', '12-30', '01-01', '11-01')
  AND d::date NOT IN (SELECT block_date FROM schedule_blocks WHERE id = 'demo-block');

-- ── Past queue visits: busier on Mondays, slowly growing ───────────────────
INSERT INTO queue (id, patient_id, position, status, queued_date, archived, archived_at, created_at)
SELECT 'demo-q-' || day || '-' || k,
       'pat-0' || lpad((1 + (ago * 7 + k * 11) % 30)::text, 2, '0'),
       k, 'done', day, true, day + time '17:30', day + time '08:30' + k * interval '20 min'
FROM demo_day, generate_series(1, 24) k
WHERE ago > 0
  AND k <= CASE dow WHEN 1 THEN 15 WHEN 6 THEN 7 ELSE 11 END + (200 - ago) / 40 + pg_temp.pct('visits' || day) % 5 - 2;

-- ── Queue of today: 6 done, 1 in consultation, 5 waiting ───────────────────
INSERT INTO queue (id, patient_id, position, status, remarks, queued_date, created_at)
SELECT 'demo-q-today-' || k, patient_id, (SELECT COALESCE(MAX(position), 0) FROM queue WHERE queued_date = CURRENT_DATE AND archived = false) + k,
       status, remarks, CURRENT_DATE, now()::timestamp - minutes * interval '1 min'
FROM (VALUES
  (1,  'pat-016', 'done', NULL, 190), (2,  'pat-013', 'done', NULL, 174), (3, 'pat-029', 'done', NULL, 151),
  (4,  'pat-004', 'done', NULL, 133), (5,  'pat-023', 'done', NULL, 112), (6, 'pat-010', 'done', NULL, 95),
  (7,  'pat-011', 'in_consultation', 'BP check first', 64),
  (8,  'pat-017', 'waiting', 'Brought lab results', 47), (9, 'pat-014', 'waiting', NULL, 35), (10, 'pat-002', 'waiting', 'Prescription refill', 22),
  (11, 'pat-027', 'waiting', NULL, 13), (12, 'pat-024', 'waiting', NULL, 4)
) t(k, patient_id, status, remarks, minutes);

-- ── Appointments: past, today and the next 4 weeks ─────────────────────────
INSERT INTO appointments (id, patient_id, created_by, doctor_id, title, appointment_date, appointment_time, status, frequency, created_at)
SELECT 'demo-a-' || day || '-' || k,
       'pat-0' || lpad((1 + (((ago % 30) + 30) * 13 + k * 7) % 30)::text, 2, '0'),
       'doctor-001', 'doctor-001',
       (ARRAY['Follow-up Consultation', 'Check-up', 'Blood pressure check', 'Lab results review', 'Prescription refill'])[1 + pg_temp.pct('title' || day || k) % 5],
       day, slot,
       CASE
         WHEN ago > 0 OR (ago = 0 AND slot < LOCALTIME) THEN
           CASE WHEN pg_temp.pct('status' || day || k) < 5 THEN 'cancelled'
                WHEN pg_temp.pct('status' || day || k) < 8 THEN 'no_show' ELSE 'attended' END
         WHEN pg_temp.pct('status' || day || k) < 25 THEN 'pending' ELSE 'confirmed' END,
       CASE WHEN pg_temp.pct('repeat' || day || k) < 15 THEN 'monthly' ELSE 'once' END,
       LEAST(day - 6 + time '10:00', now()::timestamp - interval '1 hour')
FROM demo_day, generate_series(1, 7) k, LATERAL (SELECT time '09:00' + (k - 1) * CASE WHEN dow = 6 THEN interval '30 min' ELSE interval '1 hour' END AS slot) s
WHERE k <= CASE WHEN dow = 6 THEN 2 WHEN ago < 0 THEN 3 ELSE 4 END + (200 - GREATEST(ago, 0)) / 100 + pg_temp.pct('booked' || day) % 2;

-- A few patients who miss visits often, for the "at risk" list
WITH missed(patient_id, days) AS (VALUES
  ('pat-005', ARRAY[9, 27, 44, 61]), ('pat-018', ARRAY[13, 38, 55]), ('pat-021', ARRAY[31, 48, 70]), ('pat-026', ARRAY[24, 52]), ('pat-008', ARRAY[40, 66])
), target AS (
  SELECT m.patient_id, (SELECT a.id FROM appointments a WHERE a.id LIKE 'demo-a-%-2' AND a.appointment_date <= CURRENT_DATE - d ORDER BY a.appointment_date DESC LIMIT 1) AS id
  FROM missed m, unnest(m.days) d
)
UPDATE appointments a SET status = 'no_show', patient_id = t.patient_id FROM target t WHERE a.id = t.id;

UPDATE appointments SET
  confirmed_at = CASE WHEN status IN ('confirmed', 'attended', 'no_show') THEN created_at + interval '2 hours' END,
  attended_at  = CASE WHEN status = 'attended' THEN appointment_date + appointment_time + interval '5 min' END,
  no_show_at   = CASE WHEN status = 'no_show' THEN appointment_date + appointment_time + interval '1 hour' END
WHERE id LIKE 'demo-a-%';

INSERT INTO appointment_status_log (appointment_id, old_status, new_status, changed_by, changed_at)
SELECT id, 'confirmed', status, 'doctor-001', COALESCE(attended_at, no_show_at)
FROM appointments
WHERE id LIKE 'demo-a-%' AND status IN ('attended', 'no_show') AND appointment_date >= CURRENT_DATE - 14;

-- ── Consultations: 4 visits per new patient, vitals getting better ─────────
WITH note(condition, visit, finding, plan) AS (VALUES
  ('hypertension', 1, 'Headache in the morning. Home BP readings are high.', 'Hypertension. Start Losartan 50mg once daily. Low-salt diet.'),
  ('hypertension', 2, 'Headache less often. Taking the medicine daily.', 'Hypertension, improving. Continue Losartan.'),
  ('hypertension', 3, 'No headache. Walks 30 minutes a day.', 'Hypertension, improving. Continue Losartan and exercise.'),
  ('hypertension', 4, 'No new complaints. Home BP readings are normal.', 'Hypertension, controlled. Follow up in 1 month.'),
  ('diabetes', 1, 'Often thirsty and tired for 1 month.', 'Type 2 diabetes. Start Metformin 500mg twice daily. Order HbA1c.'),
  ('diabetes', 2, 'Less tired. Brought HbA1c result.', 'Type 2 diabetes. Continue Metformin. Diet counseling given.'),
  ('diabetes', 3, 'No thirst. Follows the meal plan.', 'Type 2 diabetes, improving. Continue Metformin.'),
  ('diabetes', 4, 'No new complaints. Fasting sugar at home is lower.', 'Type 2 diabetes, stable. Repeat HbA1c in 3 months.'),
  ('asthma', 1, 'Wheezing at night for 3 days.', 'Bronchial asthma. Salbutamol inhaler as needed. Avoid dust.'),
  ('asthma', 2, 'Wheezing only once this week.', 'Bronchial asthma, improving. Continue inhaler as needed.'),
  ('asthma', 3, 'No wheezing. Sleeps well.', 'Bronchial asthma, controlled.'),
  ('asthma', 4, 'No new complaints.', 'Bronchial asthma, controlled. Follow up in 3 months.'),
  ('thyroid', 1, 'Tired and gaining weight for 2 months.', 'Hypothyroidism. Start Levothyroxine 50mcg once daily.'),
  ('thyroid', 2, 'More energy than last visit.', 'Hypothyroidism, improving. Order TSH.'),
  ('thyroid', 3, 'Brought TSH result. No new complaints.', 'Hypothyroidism, stable. Continue Levothyroxine.'),
  ('thyroid', 4, 'No new complaints. Weight is stable.', 'Hypothyroidism, stable. Repeat TSH in 6 months.'),
  ('allergies', 1, 'Itchy rash on both arms after eating shellfish.', 'Food allergy. Cetirizine 10mg once daily. Avoid shellfish.'),
  ('allergies', 2, 'Rash is gone.', 'Food allergy, resolved. Stop Cetirizine.'),
  ('allergies', 3, 'Sneezing in the morning.', 'Allergic rhinitis. Cetirizine 10mg as needed.'),
  ('allergies', 4, 'Sneezing less often.', 'Allergic rhinitis, improving.'),
  ('back_pain', 1, 'Low back pain after lifting at work.', 'Muscle strain. Rest and warm compress. Paracetamol as needed.'),
  ('back_pain', 2, 'Pain is less. Can bend forward.', 'Muscle strain, improving. Stretching exercises.'),
  ('back_pain', 3, 'Pain only after long sitting.', 'Muscle strain, improving. Posture advice given.'),
  ('back_pain', 4, 'No pain this week.', 'Muscle strain, resolved.')
), visit AS (
  SELECT p.n, p.condition, note.visit, note.finding, note.plan,
         -- The last visit falls in the past 3 weeks, the others about 4 weeks apart
         CURRENT_DATE - ((4 - note.visit) * 28 + 1 + (p.n * 5) % 20) AS raw_day
  FROM demo_patient p JOIN note USING (condition)
), dated AS (
  SELECT *, raw_day - CASE WHEN extract(dow FROM raw_day) = 0 THEN 1 ELSE 0 END AS day FROM visit
)
INSERT INTO consultation_records (id, patient_id, date, subjective_clinical_findings, assessment_plan, reviewed, marked_at, vitals, created_at, updated_at)
SELECT 'demo-c-' || n || '-' || visit, 'pat-0' || n, day, finding, plan, NOT pending,
       CASE WHEN NOT pending THEN day + time '15:00' END,
       jsonb_build_object(
         'bp_systolic',  CASE condition WHEN 'hypertension' THEN 165 - visit * 13 ELSE 116 - visit END + n % 4,
         'bp_diastolic', CASE condition WHEN 'hypertension' THEN 102 - visit * 7 ELSE 76 - visit % 2 END,
         'temp_celsius', 36.6 + (n + visit) % 4 * 0.1, 'heart_rate', 84 - visit * 2 + n % 5, 'spo2', 97 + (n + visit) % 3,
         'weight_kg', 58 + n - CASE WHEN condition IN ('diabetes', 'thyroid') THEN visit ELSE 0 END, 'height_cm', 150 + n % 22),
       day + time '10:00', day + time '15:00'
FROM (SELECT *, visit = 4 AND n % 3 = 0 AS pending FROM dated) d;

-- ── Prescriptions and procedures ───────────────────────────────────────────
INSERT INTO prescriptions (id, patient_id, type, medication_name, dosage, frequency, duration, instructions, created_at)
SELECT 'demo-rx-' || p.n, 'pat-0' || p.n, 'typed', m.name, m.dosage, m.frequency, m.duration, m.instructions, now() - (85 + (p.n * 5) % 20) * interval '1 day'
FROM demo_patient p JOIN (VALUES
  ('hypertension', 'Losartan', '50mg', 'Once daily', '30 days', 'Take in the morning.'),
  ('diabetes', 'Metformin', '500mg', 'Twice daily', '30 days', 'Take with meals.'),
  ('asthma', 'Salbutamol inhaler', '100mcg/puff', 'As needed', '30 days', '2 puffs when wheezing.'),
  ('thyroid', 'Levothyroxine', '50mcg', 'Once daily', '30 days', 'Take before breakfast.'),
  ('allergies', 'Cetirizine', '10mg', 'Once daily', '7 days', 'Take at night.'),
  ('back_pain', 'Paracetamol', '500mg', 'As needed', '5 days', 'Take after meals.')
) m(condition, name, dosage, frequency, duration, instructions) USING (condition);

INSERT INTO procedures (id, patient_id, procedure_type, description, created_at)
SELECT 'demo-p-' || n, 'pat-0' || n, (ARRAY['checkup', 'counseling', 'immunization', 'eye_exam', 'xray'])[1 + n % 5],
       (ARRAY['Yearly check-up', 'Diet and exercise counseling', 'Flu vaccine', 'Vision screening', 'Chest X-ray'])[1 + n % 5],
       CURRENT_DATE - (n * 3) % 60 - 1 + time '11:00'
FROM demo_patient WHERE n % 2 = 1;

-- ── Audit log of the past 14 days ──────────────────────────────────────────
INSERT INTO audit_logs (id, user_id, user_email, action, entity_type, description, created_at)
SELECT 'demo-l-in-' || day || u.id, u.id, u.email, 'LOGIN', 'session', u.text, day + u.at
FROM demo_day, (VALUES
  ('staff-001', 'staff@abcclinic.com', 'Clinic Staff signed in as staff', time '08:12'),
  ('doctor-001', 'doctor@abcclinic.com', 'Clinic Doctor signed in as admin', time '08:47')) u(id, email, text, at)
WHERE ago BETWEEN 1 AND 14
UNION ALL
SELECT 'demo-l-' || q.id, 'staff-001', 'staff@abcclinic.com', 'QUEUE_ADD', 'queue', 'Added patient "' || p.full_name || '" to queue', q.created_at
FROM queue q JOIN patients p ON p.id = q.patient_id
WHERE q.id LIKE 'demo-q-%' AND q.queued_date >= CURRENT_DATE - 14 AND (q.position % 3 = 1 OR q.queued_date = CURRENT_DATE)
UNION ALL
SELECT 'demo-l-' || a.id, 'doctor-001', 'doctor@abcclinic.com', 'APPOINTMENT_ATTENDED', 'appointment', 'Marked ' || p.full_name || ' as attended', a.attended_at
FROM appointments a JOIN patients p ON p.id = a.patient_id
WHERE a.id LIKE 'demo-a-%' AND a.status = 'attended' AND a.appointment_date >= CURRENT_DATE - 14
UNION ALL
SELECT 'demo-l-' || id, 'doctor-001', 'doctor@abcclinic.com', 'MARK_REVIEWED', 'consultation_record', 'Marked consultation record as reviewed', marked_at
FROM consultation_records WHERE id LIKE 'demo-c-%' AND marked_at >= CURRENT_DATE - 14;

COMMIT;
