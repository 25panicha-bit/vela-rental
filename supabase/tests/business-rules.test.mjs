// Runs every migration in an in-memory Postgres (PGlite) with a small Supabase stand-in
// (roles + auth schema) and checks the approved Vela date, pricing, payment, verification,
// security-deposit, membership and RLS rules.
// Usage: npm run test:db

import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from "node:url";
import { rangeProblem } from '../../src/lib/availability/rules.ts';
import { addDays as addIsoDays } from '../../src/lib/calendar/dates.ts';

const MIG = process.argv[2] ?? fileURLToPath(new URL("../migrations", import.meta.url));
const db = new PGlite({ extensions: { btree_gist } });

// --- Supabase stand-in: roles, auth schema, default grants ---
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema extensions;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth, extensions to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`);

for (const f of fs.readdirSync(MIG).sort()) {
  try { await db.exec(fs.readFileSync(path.join(MIG, f), 'utf8')); console.log('applied', f); }
  catch (e) { console.error('FAILED', f, e.message); process.exit(1); }
}

// test clock: freeze "today" (now() stays real; expiry is simulated by moving timestamps)
await db.exec(`create or replace function public.vela_today() returns date language sql stable set search_path = ''
  as $$ select current_setting('test.today')::date $$;`);
const setToday = (d) => db.exec(`set test.today = '${d}'`);
await setToday('2026-10-11');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  ✓', msg); } else { fail++; console.log('  ✗', msg); } };
const q = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];
const expectErr = async (sql, params, code, msg) => {
  try { await db.query(sql, params); ok(false, msg + ' (no error)'); }
  catch (e) { ok(e.message.includes(code), `${msg} → ${e.message.split('\n')[0]}`); }
};
const range = async (itemId) =>
  (await one(`select during::text d from availability_blocks where booking_item_id = $1`, [itemId]))?.d ?? null;

// --- seed ---
await db.exec(`
  insert into products (id, product_code, brand_country, category, product_name, rental_1_day, rental_3_day, rental_5_day)
  values ('00000000-0000-0000-0000-000000000001','TH-DR-001','TH','DR','Dress 1',500,1200,1800),
         ('00000000-0000-0000-0000-000000000002','TH-DR-002','TH','DR','Dress 2',500,1200,1800),
         ('00000000-0000-0000-0000-000000000003','TH-TP-001','TH','TP','Top 1',300,700,1000),
         ('00000000-0000-0000-0000-000000000004','CN-SK-001','CN','SK','Skirt 1',300,700,1000),
         ('00000000-0000-0000-0000-000000000005','KR-TP-001','KR','TP','Top K',300,700,1000);
  insert into customers (id, line_user_id, name) values
    ('c0000000-0000-0000-0000-00000000000a','Uaaa','A'),
    ('c0000000-0000-0000-0000-00000000000b','Ubbb','B');
  -- sections 1–10 use verified customers (no deposit); deposit rules are tested from section 11
  update customers set identity_verification_status = 'verified', verified_at = now();
`);
const P1 = '00000000-0000-0000-0000-000000000001', P2 = '00000000-0000-0000-0000-000000000002',
      P3 = '00000000-0000-0000-0000-000000000003', P4 = '00000000-0000-0000-0000-000000000004',
      P5 = '00000000-0000-0000-0000-000000000005';
const CA = 'c0000000-0000-0000-0000-00000000000a', CB = 'c0000000-0000-0000-0000-00000000000b';
const book = async (cust, method, items, source = 'line') =>
  (await one(`select create_booking($1, $2, $3::jsonb, 0, 0, '', $4) r`, [cust, method, JSON.stringify(items), source])).r;
const itemOf = async (bookingId) => (await one(`select id from booking_items where booking_id=$1`, [bookingId])).id;

console.log('\n1. Product code rules');
await expectErr(`insert into products (product_code, brand_country, category, product_name, rental_1_day, rental_3_day, rental_5_day)
  values ('TH-DR-001','TH','DR','dup',1,1,1)`, [], 'duplicate key', 'duplicate product code rejected');
await expectErr(`insert into products (product_code, brand_country, category, product_name, rental_1_day, rental_3_day, rental_5_day)
  values ('TH-TP-009','TH','DR','mismatch',1,1,1)`, [], 'product_code_matches', 'code/category mismatch rejected');

console.log('\n2. Pricing');
for (const [x, want] of [[173, 179], [181, 189], [179, 179], [2100, 2109]])
  ok(Number((await one(`select round_up_to_9($1) v`, [x])).v) === want, `round_up_to_9(${x}) = ${want}`);
const prices = [];
for (let d = 1; d <= 7; d++) prices.push(Number((await one(`select calculate_rental_price($1,$2) v`, [P1, d])).v));
ok(JSON.stringify(prices) === JSON.stringify([500, 1200, 1200, 1800, 1800, 1959, 2109]), `1–7 days → ${prices.join(', ')}`);

console.log('\n3. Date blocking examples (18–20 Oct)');
const bPickup = await book(CA, 'pickup', [{ product_id: P1, rental_start: '2026-10-18', rental_end: '2026-10-20' }]);
const iPickup = await itemOf(bPickup.booking_id);
ok(await range(iPickup) === '[2026-10-18,2026-10-22)', `self pickup blocks ${await range(iPickup)} (paid 18–20, cleaning 21, free 22)`);
ok(/^VELA-\d{4}-001$/.test(bPickup.booking_number), `booking number ${bPickup.booking_number}`);
ok(Number(bPickup.total_due) === 1200 && Number(bPickup.deposit_amount) === 0, `verified customer: total due = 1200 rent, deposit 0 (${bPickup.total_due})`);
const bMsg = await book(CA, 'messenger', [{ product_id: P2, rental_start: '2026-10-18', rental_end: '2026-10-20' }]);
const iMsg = await itemOf(bMsg.booking_id);
ok(await range(iMsg) === '[2026-10-18,2026-10-22)', `messenger default blocks ${await range(iMsg)}`);
await q(`select update_item_transit_days($1, 1::smallint, 1::smallint, null)`, [iMsg]);
ok(await range(iMsg) === '[2026-10-17,2026-10-23)', `messenger +1/+1 blocks ${await range(iMsg)} (free 23)`);
await expectErr(`select update_item_transit_days($1, 2::smallint, 0::smallint, null)`, [iMsg], 'VELA_INVALID_INPUT', 'messenger 2 days refused');
const bParcel = await book(CB, 'parcel', [{ product_id: P3, rental_start: '2026-10-18', rental_end: '2026-10-20' }]);
const iParcel = await itemOf(bParcel.booking_id);
ok(await range(iParcel) === '[2026-10-16,2026-10-24)', `parcel blocks ${await range(iParcel)} (out 16–17, back 21–22, cleaning 23, free 24)`);
const pi = await one(`select rental_days, ship_by_date::text s, expected_back_date::text e, available_again_date::text a from booking_items where id=$1`, [iParcel]);
ok(pi.rental_days === 3 && pi.s === '2026-10-16' && pi.e === '2026-10-22' && pi.a === '2026-10-24',
   `parcel item: ${pi.rental_days} paid days, ship by ${pi.s}, back ${pi.e}, free ${pi.a}`);

console.log('\n4. Double-booking protection');
await expectErr(`select create_booking($1,'pickup',$2::jsonb)`, [CB, JSON.stringify([{ product_id: P1, rental_start: '2026-10-21', rental_end: '2026-10-22' }])],
  'VELA_UNAVAILABLE', 'pickup 21–22 on TH-DR-001 rejected (21 is cleaning day)');
const bNext = await book(CB, 'pickup', [{ product_id: P1, rental_start: '2026-10-22', rental_end: '2026-10-23' }]);
ok(!!bNext.booking_id, 'pickup 22–23 on TH-DR-001 accepted');
await expectErr(`select create_booking($1,'parcel',$2::jsonb)`, [CA, JSON.stringify([{ product_id: P3, rental_start: '2026-10-25', rental_end: '2026-10-26' }])],
  'VELA_UNAVAILABLE', 'parcel 25–26 on TH-TP-001 rejected (outbound 23–24 overlaps)');
await expectErr(`insert into availability_blocks (product_id, block_type, during) values ($1,'manual','[2026-10-19,2026-10-20)')`, [P1],
  'no_overlapping_blocks', 'raw insert that overlaps is refused by the database itself');
const before = Number((await one(`select count(*) c from bookings`)).c);
await expectErr(`select create_booking($1,'pickup',$2::jsonb)`, [CA, JSON.stringify([
  { product_id: P4, rental_start: '2026-11-01', rental_end: '2026-11-02' },
  { product_id: P1, rental_start: '2026-10-19', rental_end: '2026-10-19' }])], 'VELA_UNAVAILABLE', 'multi-item booking with one conflict fails');
ok(Number((await one(`select count(*) c from bookings`)).c) === before
   && !(await one(`select 1 x from availability_blocks where product_id=$1`, [P4])), '…and nothing was saved (skirt not blocked)');
await expectErr(`select create_booking($1,'parcel',$2::jsonb)`, [CA, JSON.stringify([{ product_id: P4, rental_start: '2026-10-12', rental_end: '2026-10-13' }])],
  'VELA_TOO_SOON', 'parcel starting tomorrow refused (no time to ship)');

console.log('\n5. Find by date');
const avail = async (s, e, m = 'pickup') => (await q(`select product_code from get_available_products($1,$2,$3) order by 1`, [s, e, m])).map(r => r.product_code).join(',');
ok(await avail('2026-10-18', '2026-10-20') === 'CN-SK-001,KR-TP-001', `18–20 pickup → ${await avail('2026-10-18', '2026-10-20')}`);
ok(await avail('2026-10-24', '2026-10-25') === 'CN-SK-001,KR-TP-001,TH-DR-002,TH-TP-001', `24–25 pickup → ${await avail('2026-10-24', '2026-10-25')} (TH-DR-001 booked 22–23 + cleaning 24)`);
ok((await avail('2026-10-25', '2026-10-26')).includes('TH-DR-001'), 'TH-DR-001 free again from 25');
ok(!(await avail('2026-10-25', '2026-10-26', 'parcel')).includes('TH-TP-001'), 'parcel 25–26 excludes TH-TP-001');
ok((await avail('2026-10-26', '2026-10-27', 'parcel')).includes('TH-TP-001'), 'parcel 26–27 includes TH-TP-001');
const ap = await one(`select rental_price from get_available_products('2026-11-01','2026-11-07','pickup') where product_code='TH-DR-001'`);
ok(Number(ap.rental_price) === 2109, `7-day price in search = ${ap.rental_price}`);
ok((await one(`select product_unavailable_reason($1,'2026-10-19','2026-10-19') r`, [P1])).r === 'booked', 'reason for booked product = booked');

console.log('\n6. Checkout hold (15 min)');
const h = (await one(`select create_hold($1,$2,'2026-11-10','2026-11-12','pickup') r`, [CA, P5])).r;
ok(!!h.hold_id, 'customer A holds KR-TP-001 10–12 Nov');
await expectErr(`select create_hold($1,$2,'2026-11-11','2026-11-11','pickup')`, [CB, P5], 'VELA_UNAVAILABLE', 'customer B cannot hold overlapping dates');
ok(!(await avail('2026-11-10', '2026-11-12')).includes('KR-TP-001'), 'held product hidden from search');
await q(`update booking_holds set expires_at = now() - interval '1 second' where id=$1`, [h.hold_id]);
await q(`update availability_blocks set expires_at = now() - interval '1 second' where hold_id=$1`, [h.hold_id]);
ok((await avail('2026-11-10', '2026-11-12')).includes('KR-TP-001'), 'expired hold no longer hides product');
const h2 = (await one(`select create_hold($1,$2,'2026-11-11','2026-11-11','pickup') r`, [CB, P5])).r;
ok(!!h2.hold_id, 'customer B can hold after A’s hold expired');
const fromHold = await book(CB, 'pickup', [{ product_id: P5, rental_start: '2026-11-11', rental_end: '2026-11-11' }]);
ok(!!fromHold.booking_id && !(await one(`select 1 x from booking_holds where id=$1`, [h2.hold_id])), 'B books from own hold; hold consumed');

console.log('\n7. Payment window, slip, reject, approve');
const deadlinePast = async (bid) => {
  await q(`update bookings set payment_deadline = now() - interval '1 second' where id=$1`, [bid]);
  await q(`update availability_blocks set expires_at = now() - interval '1 second'
           where expires_at is not null and booking_item_id in (select id from booking_items where booking_id=$1)`, [bid]);
};
const bx = await book(CA, 'pickup', [{ product_id: P4, rental_start: '2026-11-01', rental_end: '2026-11-02' }]);
ok(Math.abs(new Date(bx.payment_deadline) - Date.now() - 2 * 3600e3) < 60e3, 'payment deadline = now + 2h');
await deadlinePast(bx.booking_id);
const r1 = (await one(`select run_expiry_jobs() r`)).r;
const sx = await one(`select status, cancel_reason from bookings where id=$1`, [bx.booking_id]);
ok(sx.status === 'cancelled' && sx.cancel_reason === 'payment_timeout' && r1.bookings_cancelled >= 1, 'unpaid after 2h → auto-cancelled');
ok(!(await one(`select 1 x from availability_blocks where product_id=$1`, [P4])), '…and dates released');

const by = await book(CA, 'pickup', [{ product_id: P4, rental_start: '2026-11-01', rental_end: '2026-11-02' }]);
const iy = await itemOf(by.booking_id);
const pay1 = (await one(`select submit_payment_slip($1,$2,$3,'slips/x.jpg') r`, [CA, by.booking_id, by.total_due])).r;
await expectErr(`select submit_payment_slip($1,$2,100,'x')`, [CB, by.booking_id], 'VELA_NOT_FOUND', 'other customer cannot submit slip to A’s booking');
await deadlinePast(by.booking_id);
await q(`select run_expiry_jobs()`);
const sy = await one(`select status, payment_status from bookings where id=$1`, [by.booking_id]);
const blk = await one(`select block_type, expires_at from availability_blocks where booking_item_id=$1`, [iy]);
ok(sy.status === 'pending_payment' && sy.payment_status === 'waiting_verification' && blk.expires_at === null,
   'slip uploaded → not cancelled after deadline, dates blocked with no expiry');
await q(`select reject_payment($1, null, 'blurry')`, [pay1]);
const ry = await one(`select payment_status, payment_deadline from bookings where id=$1`, [by.booking_id]);
const rblk = await one(`select expires_at from availability_blocks where booking_item_id=$1`, [iy]);
ok(ry.payment_status === 'unpaid' && Math.abs(new Date(ry.payment_deadline) - Date.now() - 2 * 3600e3) < 60e3
   && +new Date(rblk.expires_at) === +new Date(ry.payment_deadline), 'reject → unpaid, new 2h deadline from now, dates still blocked until then');
ok(!!(await one(`select 1 x from notifications where booking_id=$1 and notification_type='payment_rejected'`, [by.booking_id])), '…LINE "send new slip" queued');
const newDeadline = new Date(Date.now() + 5 * 3600e3).toISOString();
await q(`select extend_payment_deadline($1, $2, null)`, [by.booking_id, newDeadline]);
const ey = await one(`select b.payment_deadline d, ab.expires_at e from bookings b join booking_items bi on bi.booking_id=b.id
  join availability_blocks ab on ab.booking_item_id=bi.id where b.id=$1`, [by.booking_id]);
ok(+new Date(ey.d) === +new Date(newDeadline) && +new Date(ey.e) === +new Date(newDeadline), 'admin extends deadline → booking and block updated');
const pay2 = (await one(`select submit_payment_slip($1,$2,$3,'slips/y.jpg') r`, [CA, by.booking_id, by.total_due])).r;
await q(`select approve_payment($1, null)`, [pay2]);
const ay = await one(`select b.status, b.payment_status, ab.block_type, ab.expires_at from bookings b join booking_items bi on bi.booking_id=b.id
  join availability_blocks ab on ab.booking_item_id=bi.id where b.id=$1`, [by.booking_id]);
ok(ay.status === 'confirmed' && ay.payment_status === 'paid' && ay.block_type === 'booking' && ay.expires_at === null, 'approve → confirmed, permanent block');

const bz = await book(CB, 'pickup', [{ product_id: P4, rental_start: '2026-11-20', rental_end: '2026-11-20' }]);
const payz = (await one(`select submit_payment_slip($1,$2,100,'z') r`, [CB, bz.booking_id])).r;
await q(`select reject_payment($1, null, 'fake', true)`, [payz]);
ok((await one(`select status from bookings where id=$1`, [bz.booking_id])).status === 'cancelled'
   && !(await one(`select 1 x from availability_blocks ab join booking_items bi on bi.id=ab.booking_item_id where bi.booking_id=$1`, [bz.booking_id])),
   'Reject & Cancel → cancelled immediately, dates released');

console.log('\n8. Returns: actual date replaces estimate');
await q(`select confirm_booking($1, null)`, [bParcel.booking_id]);
await q(`select update_item_status($1,'rented',null)`, [iParcel]);
await setToday('2026-10-21');
await q(`select receive_return($1, null)`, [bParcel.booking_id]);
ok(await range(iParcel) === '[2026-10-16,2026-10-23)', `parcel back early on 21 → blocks ${await range(iParcel)} (free 23)`);
await q(`select record_inspection($1, null, 'normal', 'laundry')`, [iParcel]);
const lj = await one(`select id, status from laundry_jobs where booking_item_id=$1`, [iParcel]);
ok((await one(`select status from bookings where id=$1`, [bParcel.booking_id])).status === 'completed' && lj.status === 'waiting',
   'booking completed right after inspection, while laundry is still waiting');
ok(await range(iParcel) === '[2026-10-16,2026-10-23)', '…and the garment stays blocked through the cleaning day');
await q(`select update_laundry_job($1,'ready',null)`, [lj.id]);

console.log('\n9. Overdue: unavailable until physically received');
await setToday('2026-10-11');
const bLate = await book(CA, 'pickup', [{ product_id: P2, rental_start: '2026-10-25', rental_end: '2026-10-26' }]);
const iLate = await itemOf(bLate.booking_id);
await book(CB, 'pickup', [{ product_id: P2, rental_start: '2026-10-30', rental_end: '2026-10-31' }]);
await q(`select confirm_booking($1,null)`, [bLate.booking_id]);
await q(`select update_item_status($1,'rented',null)`, [iLate]);
await setToday('2026-10-27');
await q(`select mark_overdue_items()`);
ok((await one(`select status from booking_items where id=$1`, [iLate])).status === 'overdue', 'not back by 26 → overdue on 27');
ok(await range(iLate) === '[2026-10-25,2026-10-29)', `block extended to cover today + cleaning: ${await range(iLate)}`);
ok(!(await avail('2026-12-01', '2026-12-02')).includes('TH-DR-002'), 'overdue item hidden even for December');
ok((await one(`select product_unavailable_reason($1,'2026-12-01','2026-12-02') r`, [P2])).r === 'not_returned', 'reason = not_returned');
await setToday('2026-10-29');
await q(`select mark_overdue_items()`);
ok(await range(iLate) === '[2026-10-25,2026-10-30)', `extension stops before next booking (30 Oct): ${await range(iLate)}`);
ok(!!(await one(`select 1 x from booking_events where booking_id=$1 and event_type='next_booking_at_risk'`, [bLate.booking_id])), '…and next booking flagged at risk');
await q(`select receive_return($1, null)`, [bLate.booking_id]);
ok((await avail('2026-12-01', '2026-12-02')).includes('TH-DR-002'), 'received → available again');

console.log('\n10. Permissions (RLS)');
await db.exec(`set role anon`);
ok(Number((await one(`select count(*) c from bookings`)).c) === 0, 'anon sees 0 bookings');
ok(Number((await one(`select count(*) c from customers`)).c) === 0, 'anon sees 0 customers');
ok(Number((await one(`select count(*) c from availability_blocks`)).c) > 0, 'anon sees availability calendar');
ok(Number((await one(`select count(*) c from products`)).c) === 5, 'anon sees catalog');
await db.exec(`reset role`); await db.exec(`insert into product_costs values ('${P1}', 800)`); await db.exec(`set role anon`);
ok(Number((await one(`select count(*) c from product_costs`)).c) === 0, 'anon cannot read cost prices (0 rows)');
ok((await avail('2026-12-18', '2026-12-20')).length > 0, 'anon can search availability (and the private overdue/laundry checks still apply)');
await expectErr(`select create_booking($1,'pickup','[]'::jsonb)`, [CA], 'permission denied', 'anon cannot call create_booking');
await expectErr(`insert into availability_blocks (product_id, block_type, during) values ($1,'manual','[2027-01-01,2027-01-02)')`, [P1], 'row-level security', 'anon cannot write calendar');
await db.exec(`reset role`);
await db.exec(`insert into auth.users values ('a0000000-0000-0000-0000-000000000001'), ('a0000000-0000-0000-0000-000000000002');
  insert into staff_profiles values ('a0000000-0000-0000-0000-000000000001','staff','Staff'), ('a0000000-0000-0000-0000-000000000002','admin','Admin');`);
await db.exec(`set role authenticated; set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000001'`);
ok(Number((await one(`select count(*) c from bookings`)).c) > 0, 'staff sees bookings');
ok((await db.query(`update products set rental_1_day = 1 where id = '${P1}'`)).affectedRows === 0, 'staff cannot edit products (0 rows changed)');
await expectErr(`select approve_payment('${P1}', null)`, [], 'permission denied', 'staff browser session cannot call approve_payment directly (server only)');
await db.exec(`set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000002'`);
ok(Number((await one(`select count(*) c from product_costs`)).c) >= 1, 'admin can read product costs');
await db.exec(`reset role`);


// =====================================================================
// Step 5c: first-time verification + security deposit
// Step 5d: membership, points, rewards
// =====================================================================
await setToday('2026-10-11');
const ADMIN_ID = 'a0000000-0000-0000-0000-000000000003';   // admin + ID permission + tier permission
const STAFF = 'a0000000-0000-0000-0000-000000000001', ADMIN = 'a0000000-0000-0000-0000-000000000002';
await db.exec(`insert into auth.users values ('${ADMIN_ID}');
  insert into staff_profiles (user_id, role, display_name, can_view_identity_documents, can_adjust_membership_tier)
  values ('${ADMIN_ID}', 'admin', 'Owner', true, true);`);

let pn = 100;
const product = async (code, r1, r3, r5, cost = null, security = null) => {
  const id = `00000000-0000-0000-0000-000000000${pn++}`;
  const [country, cat] = code.split('-');
  await q(`insert into products (id, product_code, brand_country, category, product_name, rental_1_day, rental_3_day, rental_5_day)
           values ($1,$2,$3,$4,$2,$5,$6,$7)`, [id, code, country, cat, r1, r3, r5]);
  if (cost !== null || security !== null) await q(`insert into product_costs (product_id, cost_price, security_value) values ($1,$2,$3)`, [id, cost, security]);
  return id;
};
let cn = 100;
const customer = async (verified = false) => {
  const id = `c0000000-0000-0000-0000-000000000${cn++}`;
  await q(`insert into customers (id, line_user_id, name) values ($1, $2, 'test')`, [id, 'U' + id]);
  if (verified) await q(`update customers set identity_verification_status='verified', verified_at=now() where id=$1`, [id]);
  return id;
};
const book2 = async (cust, method, items, o = {}) =>
  (await one(`select create_booking($1,$2,$3::jsonb,$4,$5,'','line',null,$6,$7) r`,
    [cust, method, JSON.stringify(items), o.fee ?? 0, o.discount ?? 0, o.choice ?? null, o.reward ?? null])).r;
const it = (product_id, rental_start, rental_end) => ({ product_id, rental_start, rental_end });
const payFull = async (cust, b) => {
  const due = (await one(`select total_due - coalesce((select sum(amount) from payments where booking_id=$1 and status='approved' and payment_type='customer_payment'),0) d from bookings where id=$1`, [b])).d;
  const pid = (await one(`select submit_payment_slip($1,$2,$3,'slips/s.jpg') r`, [cust, b, due])).r;
  await q(`select approve_payment($1,$2)`, [pid, STAFF]);
};
const items = async (b) => (await q(`select id from booking_items where booking_id=$1`, [b])).map(r => r.id);
// rent → return on rental_end (on time) → inspect (normal, laundry)
const finish = async (b, returnedOn, condition = 'normal', damage = 0) => {
  for (const i of await items(b)) await q(`select update_item_status($1,'rented',$2)`, [i, STAFF]);
  await q(`select receive_return($1,$2,null,$3)`, [b, STAFF, returnedOn]);
  for (const i of await items(b)) await q(`select record_inspection($1,$2,$3,'laundry',$4)`, [i, STAFF, condition, damage]);
};
const bk = async (b) => one(`select * from bookings where id=$1`, [b]);
const mem = async (c) => one(`select m.points_balance, m.lifetime_eligible_spend::numeric s, t.code tier
  from customer_memberships m join membership_tiers t on t.id=m.membership_tier_id where m.customer_id=$1`, [c]);
const summary = async (c) => (await one(`select get_member_summary($1) r`, [c])).r;

console.log('\n11. Security deposit (Examples A, B, C)');
const P_SV2000 = await product('TH-DR-101', 500, 1200, 1800, 900, 2000);
const P_DRESS = await product('TH-DR-102', 500, 1200, 1800, 1500);
const P_TOP = await product('TH-TP-102', 300, 700, 1000, 800);
const P_BAG = await product('TH-BG-101', 200, 500, 700, 1200);
const P_NOCOST = await product('TH-BG-102', 200, 500, 700);
const CV = await customer(true), CU = await customer(false);
const exA = await book2(CV, 'pickup', [it(P_SV2000, '2026-11-02', '2026-11-03')]);
ok(Number(exA.deposit_amount) === 0 && exA.verification_method === 'verified', `Example A (verified, ฿2,000 value) → deposit ฿${exA.deposit_amount}`);
await expectErr(`select create_booking($1,'pickup',$2::jsonb)`, [CU, JSON.stringify([it(P_SV2000, '2026-11-10', '2026-11-11')])],
  'VELA_VERIFICATION_CHOICE_REQUIRED', 'unverified customer must choose ID or deposit');
const exB = await book2(CU, 'pickup', [it(P_SV2000, '2026-11-10', '2026-11-11')], { choice: 'security_deposit' });
ok(Number(exB.deposit_amount) === 400 && Number(exB.total_due) === 1600, `Example B (declines ID, ฿2,000) → deposit ฿${exB.deposit_amount}, total ฿${exB.total_due} (not rounded to 9)`);
ok((await bk(exB.booking_id)).deposit_status === 'required', '…deposit status REQUIRED');
const exC = await book2(CU, 'pickup', [it(P_DRESS, '2026-11-02', '2026-11-03'), it(P_TOP, '2026-11-02', '2026-11-03'), it(P_BAG, '2026-11-02', '2026-11-03')], { choice: 'security_deposit' });
const exCb = await bk(exC.booking_id);
ok(Number(exCb.security_value_total) === 3500 && Number(exC.deposit_amount) === 700, `Example C (1,500 + 800 + 1,200 = ${exCb.security_value_total}) → deposit ฿${exC.deposit_amount}`);
ok(Number((await one(`select get_deposit_preview($1) v`, [P_SV2000])).v) === 400, 'product page deposit preview = ฿400');
await expectErr(`select create_booking($1,'pickup',$2::jsonb,0,0,'','line',null,'security_deposit')`, [CU, JSON.stringify([it(P_NOCOST, '2026-11-02', '2026-11-03')])],
  'VELA_SECURITY_VALUE_MISSING', 'no security value → cannot silently charge ฿0');
await expectErr(`select create_booking($1,'pickup',$2::jsonb,0,0,'','line',null,'national_id')`, [CU, JSON.stringify([it(P_NOCOST, '2026-11-02', '2026-11-03')])],
  'VELA_VERIFICATION_REQUIRED', 'ID option needs an uploaded document first');
await q(`update settings set security_deposit_alternative_enabled = false`);
await expectErr(`select create_booking($1,'pickup',$2::jsonb,0,0,'','line',null,'security_deposit')`, [CU, JSON.stringify([it(P_NOCOST, '2026-11-20', '2026-11-21')])],
  'VELA_DEPOSIT_OPTION_DISABLED', 'deposit alternative switched off → must verify');
await q(`update settings set security_deposit_alternative_enabled = true, require_first_time_verification = false`);
const offB = await book2(CU, 'pickup', [it(P_NOCOST, '2026-11-20', '2026-11-21')]);
ok(offB.verification_method === 'not_required' && Number(offB.deposit_amount) === 0, 'verification switched off → nobody pays a deposit');
await q(`update settings set require_first_time_verification = true`);

console.log('\n12. ID verification flow');
const CN = await customer(false);
const V1 = 'e0000000-0000-0000-0000-000000000001';
await expectErr(`select submit_identity_verification($1,$2,$3,'v0')`, [V1, CN, `${CN}/${V1}.jpg`], 'VELA_CONSENT_REQUIRED', 'consent must be the current version');
await expectErr(`select submit_identity_verification($1,$2,$3,'v1')`, [V1, CN, `someone-else/${V1}.jpg`], 'VELA_INVALID_INPUT', 'file must sit in the customer’s own folder');
await q(`select submit_identity_verification($1,$2,$3,'v1')`, [V1, CN, `${CN}/${V1}.jpg`]);
ok((await one(`select identity_verification_status s from customers where id=$1`, [CN])).s === 'pending', 'upload → PENDING');
const P_ID1 = await product('TH-DR-103', 500, 1200, 1800, 1500);
const bN = await book2(CN, 'pickup', [it(P_ID1, '2026-11-05', '2026-11-06')], { choice: 'national_id' });
ok(bN.verification_method === 'national_id_pending' && Number(bN.deposit_amount) === 0, 'booking with pending ID: deposit ฿0 (provisional)');
await payFull(CN, bN.booking_id);
let bNrow = await bk(bN.booking_id);
const bNblk = await one(`select block_type, expires_at from availability_blocks ab join booking_items bi on bi.id=ab.booking_item_id where bi.booking_id=$1`, [bN.booking_id]);
ok(bNrow.status === 'pending_payment' && bNrow.payment_status === 'paid' && bNrow.payment_deadline === null && bNblk.expires_at === null,
   'paid but ID pending → NOT confirmed, clock paused, dates protected');
await expectErr(`select approve_identity_verification($1,$2)`, [V1, ADMIN], 'VELA_FORBIDDEN', 'admin without ID permission cannot approve');
await expectErr(`select get_identity_document_for_review($1,$2)`, [V1, STAFF], 'VELA_FORBIDDEN', 'staff cannot open the ID document');
const path1 = (await one(`select get_identity_document_for_review($1,$2) p`, [V1, ADMIN_ID])).p;
ok(path1 === `${CN}/${V1}.jpg`, 'authorised admin gets the storage path (server turns it into a 60-second signed URL)');
await q(`select approve_identity_verification($1,$2)`, [V1, ADMIN_ID]);
bNrow = await bk(bN.booking_id);
ok(bNrow.status === 'confirmed' && bNrow.verification_method_at_booking === 'verified', 'ID approved → booking confirmed automatically');
const logs = (await q(`select action from identity_access_log where verification_id=$1 order by id`, [V1])).map(r => r.action).join(',');
ok(logs === 'view_document,approve', `access log: ${logs}`);
const bN2 = await book2(CN, 'pickup', [it(P_ID1, '2026-11-20', '2026-11-21')]);
ok(bN2.verification_method === 'verified' && Number(bN2.deposit_amount) === 0, 'next booking: no verification page, no deposit');

// rejection → switch to deposit
const CR = await customer(false);
const V2 = 'e0000000-0000-0000-0000-000000000002';
await q(`select submit_identity_verification($1,$2,$3,'v1')`, [V2, CR, `${CR}/${V2}.jpg`]);
const P_ID2 = await product('TH-DR-104', 500, 1200, 1800, 2000);
const bR = await book2(CR, 'pickup', [it(P_ID2, '2026-11-05', '2026-11-06')], { choice: 'national_id' });
await payFull(CR, bR.booking_id);
await q(`select reject_identity_verification($1,$2,'blurry photo')`, [V2, ADMIN_ID]);
let bRrow = await bk(bR.booking_id);
ok((await one(`select identity_verification_status s from customers where id=$1`, [CR])).s === 'rejected'
   && Math.abs(new Date(bRrow.payment_deadline) - Date.now() - 2 * 3600e3) < 60e3, 'ID rejected → new 2-hour deadline, dates still held');
const sw = (await one(`select switch_booking_to_deposit($1,$2) r`, [CR, bR.booking_id])).r;
bRrow = await bk(bR.booking_id);
ok(Number(sw.deposit_amount) === 400 && bRrow.payment_status === 'partially_paid' && bRrow.verification_method_at_booking === 'security_deposit',
   `switch to deposit → ฿${sw.deposit_amount} top-up due (rent already paid)`);
await payFull(CR, bR.booking_id);
bRrow = await bk(bR.booking_id);
ok(bRrow.status === 'confirmed' && bRrow.deposit_status === 'paid'
   && Number((await one(`select deposit_balance($1) v`, [bR.booking_id])).v) === 400, 'deposit paid → confirmed, ledger balance ฿400');

// revoke
await q(`select revoke_identity_verification($1,$2,'shared account')`, [CN, ADMIN_ID]);
await expectErr(`select create_booking($1,'pickup',$2::jsonb)`, [CN, JSON.stringify([it(P_ID1, '2026-12-01', '2026-12-02')])],
  'VELA_VERIFICATION_CHOICE_REQUIRED', 'revoked → must verify again or pay deposit');

console.log('\n13. Deposit refund ledger (Example C)');
await payFull(CU, exC.booking_id);
ok((await bk(exC.booking_id)).deposit_status === 'paid', 'deposit ฿700 collected → PAID');
await expectErr(`select refund_deposit($1,$2,700,'REF-1','key-exc-early-0001')`, [exC.booking_id, ADMIN_ID], 'VELA_INVALID_STATE', 'cannot refund before items are back and inspected');
await setToday('2026-11-03');
for (const i of await items(exC.booking_id)) await q(`select update_item_status($1,'rented',$2)`, [i, STAFF]);
await q(`select receive_return($1,$2,null,'2026-11-03')`, [exC.booking_id, STAFF]);
const exCitems = await items(exC.booking_id);
await q(`select record_inspection($1,$2,'minor_damage','laundry',200)`, [exCitems[0], STAFF]);
await q(`select record_inspection($1,$2,'normal','laundry')`, [exCitems[1], STAFF]);
await q(`select record_inspection($1,$2,'normal','laundry')`, [exCitems[2], STAFF]);
ok((await bk(exC.booking_id)).status === 'completed', 'all returned + inspected → COMPLETED (laundry still pending)');
await expectErr(`select apply_deposit_to_charge($1,$2,200,'damage','stain','key-exc-staff-0001')`, [exC.booking_id, STAFF], 'VELA_FORBIDDEN', 'staff cannot touch the deposit');
await expectErr(`select apply_deposit_to_charge($1,$2,800,'damage','x','key-exc-over-00001')`, [exC.booking_id, ADMIN_ID], 'VELA_INVALID_INPUT', 'cannot apply more than the balance');
await q(`select apply_deposit_to_charge($1,$2,200,'damage','stain on hem','key-exc-apply-0001')`, [exC.booking_id, ADMIN_ID]);
await q(`select refund_deposit($1,$2,500,'REF-EXC','key-exc-refund-001')`, [exC.booking_id, ADMIN_ID]);
const ledger = (await q(`select entry_type||':'||amount::int e from deposit_transactions where booking_id=$1 order by created_at`, [exC.booking_id])).map(r => r.e).join(' ');
const exCfinal = await bk(exC.booking_id);
ok(ledger === 'collected:700 applied_to_charge:200 refunded:500' && exCfinal.deposit_status === 'partially_refunded',
   `ledger: ${ledger} → ${exCfinal.deposit_status}`);
ok(!!(await one(`select 1 x from payments where booking_id=$1 and payment_type='deposit_refund' and amount=500`, [exC.booking_id])), '…refund transfer recorded in payments');
const exCm = await mem(CU);
ok(exCm.points_balance === Math.floor(Number(exCfinal.rental_fee) / 50) && Number(exCm.s) === Number(exCfinal.rental_fee),
   `points from rental only: ฿${exCfinal.rental_fee} rent → ${exCm.points_balance} pts; deposit adds 0`);

console.log('\n14. Completion, eligible spend, idempotency');
await setToday('2026-10-11');
const P_1000 = await product('TH-DR-105', 400, 1000, 1500, 1500);
const CU2 = await customer(false);
const b20 = await book2(CU2, 'pickup', [it(P_1000, '2026-11-12', '2026-11-14')], { choice: 'security_deposit' });
ok(Number(b20.deposit_amount) === 300, 'unverified: rental ฿1,000 + deposit ฿300');
await payFull(CU2, b20.booking_id);
await setToday('2026-11-14'); await finish(b20.booking_id, '2026-11-14');
let m2 = await mem(CU2);
ok(m2.points_balance === 20 && Number(m2.s) === 1000, `→ 20 points (not 26), lifetime +฿1,000 (got ${m2.points_balance}, ฿${m2.s})`);
ok((await one(`select award_booking_loyalty($1) r`, [b20.booking_id])).r === null && (await mem(CU2)).points_balance === 20, 'running completion again awards nothing');
ok((await one(`select run_daily_membership_jobs() r`)).r.bookings_awarded === 0, 'nightly safety net finds nothing to award');
await setToday('2026-10-11');
const CM = await customer(true);
const P_DISC = await product('TH-DR-106', 400, 1000, 1500, 1500);
const bD = await book2(CM, 'pickup', [it(P_DISC, '2026-11-12', '2026-11-14')], { discount: 100 });
await payFull(CM, bD.booking_id);
await setToday('2026-11-14'); await finish(bD.booking_id, '2026-11-14');
const mD = await mem(CM);
ok(mD.points_balance === 18 && Number(mD.s) === 900, `rental ฿1,000 − discount ฿100 → 18 points, +฿900 (got ${mD.points_balance}, ฿${mD.s})`);
await setToday('2026-10-11');
const P_LATE = await product('TH-DR-107', 400, 1000, 1500, 1500);
const bL = await book2(CM, 'pickup', [it(P_LATE, '2026-11-12', '2026-11-14')]);
await payFull(CM, bL.booking_id);
await setToday('2026-11-16');
for (const i of await items(bL.booking_id)) await q(`select update_item_status($1,'rented',$2)`, [i, STAFF]);
await q(`select receive_return($1,$2,null,'2026-11-16')`, [bL.booking_id, STAFF]);
for (const i of await items(bL.booking_id)) await q(`select record_inspection($1,$2,'normal','laundry')`, [i, STAFF]);
ok((await bk(bL.booking_id)).status === 'active', 'returned late → waits for late-fee decision');
await q(`select record_late_fee_decision($1,$2,200,'2 days late')`, [bL.booking_id, ADMIN_ID]);
const bLrow = await bk(bL.booking_id);
ok(bLrow.status === 'completed' && Number(bLrow.late_fee) === 200 && (await mem(CM)).points_balance === 38, 'late fee decided → completed; late fee earns 0 points (18 + 20 = 38)');

console.log('\n15. Pending points + Customer B');
await setToday('2026-10-11');
const CBm = await customer(true);
await q(`update customer_memberships set lifetime_eligible_spend = 3850, points_balance = 77 where customer_id=$1`, [CBm]);
const P_600 = await product('TH-DR-108', 300, 600, 900, 1000);
const P_400 = await product('TH-DR-109', 200, 400, 600, 1000);
const bActive = await book2(CBm, 'pickup', [it(P_600, '2026-11-12', '2026-11-14')]);
await payFull(CBm, bActive.booking_id);
await book2(CBm, 'pickup', [it(P_400, '2026-11-20', '2026-11-22')]);   // unpaid → no pending points
let sB = await summary(CBm);
ok(sB.available_points === 77 && sB.pending_points === 12, `77 Points + ${sB.pending_points} pending (unpaid booking not counted)`);
ok(sB.reward.points_needed === 23, `${sB.reward.points_needed} Points to Free Messenger`);
ok(sB.tier.code === 'MEMBER' && Number(sB.next_tier.amount_remaining) === 1150 && Number(sB.pending_spend) === 600,
   `VELA MEMBER · ฿${sB.next_tier.amount_remaining} to VELA MUSE · +฿${sB.pending_spend} pending`);
ok(Number(sB.next_tier.amount_remaining_after_pending) === 550 && sB.reward.points_needed_after_pending === 11,
   'after the current rental: ฿550 from MUSE, 11 Points from Free Messenger');
await setToday('2026-11-14'); await finish(bActive.booking_id, '2026-11-14');
sB = await summary(CBm);
ok(sB.available_points === 89 && Number(sB.lifetime_eligible_spend) === 4450 && sB.pending_points === 0, 'completed → 89 available, ฿4,450 lifetime');
const notes = (await q(`select notification_type t, payload p from notifications where booking_id=$1 order by created_at`, [bActive.booking_id]));
const earned = notes.find(n => n.t === 'points_earned'), nearby = notes.find(n => n.t === 'tier_nearby');
ok(earned?.p.points === 12 && earned?.p.points_to_reward === 11 && Number(nearby?.p.amount_remaining) === 550,
   'LINE queued: "You earned 12 Vela Points ♡ Only 11 more…" + "only ฿550 away from VELA MUSE ♡"');

console.log('\n16. Tier upgrade, redemption, Customer C');
await setToday('2026-10-11');
const CCm = await customer(false);
await q(`update customer_memberships set lifetime_eligible_spend = 8400, points_balance = 135 where customer_id=$1`, [CCm]);
await q(`select upgrade_tier_if_qualified($1)`, [CCm]);
let sC = await summary(CCm);
ok(sC.tier.code === 'MUSE' && Number(sC.next_tier.amount_remaining) === 6600 && sC.reward.can_redeem, `Customer C: VELA MUSE, ฿6,600 to ICON, reward ready (135 pts)`);
const FREE = (await one(`select id from rewards where code='FREE_MESSENGER'`)).id;
const cr1 = (await one(`select redeem_reward($1,$2,'tap-1') r`, [CCm, FREE])).r;
const cr1again = (await one(`select redeem_reward($1,$2,'tap-1') r`, [CCm, FREE])).r;
ok(cr1 === cr1again && (await mem(CCm)).points_balance === 35, 'redeem 100 → 35 left; double-tap returns the same reward');
await expectErr(`select redeem_reward($1,$2,'tap-2')`, [CCm, FREE], 'VELA_NOT_ENOUGH_POINTS', 'cannot redeem again with 35 points');
ok((await mem(CCm)).tier === 'MUSE', 'redeeming never lowers tier (still MUSE)');
await expectErr(`select create_booking($1,'messenger',$2::jsonb,120)`, [CCm, JSON.stringify([it(P_400, '2026-12-01', '2026-12-02')])],
  'VELA_VERIFICATION_CHOICE_REQUIRED', 'MUSE but unverified → deposit/ID still required (separate systems)');
const CUP = await customer(true);
await q(`update customer_memberships set lifetime_eligible_spend = 4800 where customer_id=$1`, [CUP]);
const P_UP = await product('TH-DR-110', 300, 600, 900, 1000);
const bUp = await book2(CUP, 'pickup', [it(P_UP, '2026-11-12', '2026-11-14')]);
await payFull(CUP, bUp.booking_id);
await setToday('2026-11-14'); await finish(bUp.booking_id, '2026-11-14');
const hist = await one(`select t.code, h.reason, h.lifetime_spend_at_change::numeric s from membership_tier_history h join membership_tiers t on t.id=h.new_tier_id
  where h.customer_id=$1 order by h.id desc limit 1`, [CUP]);
ok(hist.code === 'MUSE' && hist.reason === 'auto_upgrade' && Number(hist.s) === 5400, `฿4,800 + ฿600 → auto-upgrade to MUSE at ฿${hist.s}, history logged`);
ok(!!(await one(`select 1 x from notifications where booking_id=$1 and notification_type='tier_upgraded'`, [bUp.booking_id])), 'LINE queued: "You\'re officially a VELA MUSE ♡"');

console.log('\n17. Free Messenger reward on a booking');
await setToday('2026-10-11');
const P_M = await product('TH-TP-110', 300, 600, 900, 1000);
await expectErr(`select create_booking($1,'pickup',$2::jsonb,0,0,'','line',null,'security_deposit',$3)`, [CCm, JSON.stringify([it(P_M, '2026-11-12', '2026-11-13')]), cr1],
  'VELA_REWARD_NOT_APPLICABLE', 'reward cannot be used with self pickup');
const bM1 = await book2(CCm, 'messenger', [it(P_M, '2026-11-12', '2026-11-13')], { fee: 220, choice: 'security_deposit', reward: cr1 });
ok(Number(bM1.reward_coverage) === 150, `messenger ฿220 → reward covers ฿${bM1.reward_coverage}, customer pays ฿70`);
ok((await one(`select status from customer_rewards where id=$1`, [cr1])).status === 'applied', 'reward APPLIED (customer turned it on)');
await q(`select cancel_booking($1,$2,'changed plans')`, [bM1.booking_id, STAFF]);
ok((await one(`select status, booking_id from customer_rewards where id=$1`, [cr1])).status === 'available', 'booking cancelled → reward back to AVAILABLE');
const bM2 = await book2(CCm, 'messenger', [it(P_M, '2026-11-12', '2026-11-13')], { fee: 120, choice: 'security_deposit', reward: cr1 });
ok(Number(bM2.reward_coverage) === 120, 'messenger ฿120 → fully covered');
await payFull(CCm, bM2.booking_id);
for (const i of await items(bM2.booking_id)) await q(`select update_item_status($1,'rented',$2)`, [i, STAFF]);
ok((await one(`select status from customer_rewards where id=$1`, [cr1])).status === 'used', 'handed to messenger → reward USED');
const before17 = (await mem(CCm)).points_balance;
await setToday('2026-11-13');
await q(`select receive_return($1,$2,null,'2026-11-13')`, [bM2.booking_id, STAFF]);
for (const i of await items(bM2.booking_id)) await q(`select record_inspection($1,$2,'normal','laundry')`, [i, STAFF]);
ok((await mem(CCm)).points_balance - before17 === 12, 'points on ฿600 rent only (delivery & deposit excluded) = 12');

console.log('\n18. Reversal and points deficit');
await setToday('2026-10-11');
const CE = await customer(true);
await q(`select adjust_points($1,$2,80,'welcome bonus',true)`, [CE, ADMIN]);
const P_E1 = await product('TH-DR-111', 400, 1000, 1500, 1500);
const P_E2 = await product('TH-DR-112', 600, 1500, 2000, 1500);
const bE1 = await book2(CE, 'pickup', [it(P_E1, '2026-11-12', '2026-11-14')]);
await payFull(CE, bE1.booking_id);
await setToday('2026-11-14'); await finish(bE1.booking_id, '2026-11-14');
await q(`select redeem_reward($1,$2,'e-1')`, [CE, FREE]);
ok((await mem(CE)).points_balance === 0, '80 bonus + 20 earned − 100 redeemed = 0');
await q(`select reverse_booking_loyalty($1,$2,'refunded after completion')`, [bE1.booking_id, ADMIN]);
let sE = await summary(CE);
ok((await mem(CE)).points_balance === -20 && sE.available_points === 0 && sE.points_deficit === 20 && !sE.reward.can_redeem,
   'reversal → ledger −20, customer sees 0 Available, deficit 20, redeem disabled');
ok(!!(await one(`select 1 x from loyalty_transactions where booking_id=$1 and type='earn'`, [bE1.booking_id])), 'original EARN row kept');
await setToday('2026-10-11');
const bE2 = await book2(CE, 'pickup', [it(P_E2, '2026-11-20', '2026-11-22')]);
await payFull(CE, bE2.booking_id);
await setToday('2026-11-22'); await finish(bE2.booking_id, '2026-11-22');
sE = await summary(CE);
ok(sE.available_points === 10 && sE.points_deficit === 0, '+30 earned → clears the 20 deficit → 10 Available');
const CDm = await customer(true);
const P_BIG = await product('TH-DR-113', 1000, 3000, 5000, 1500);
await setToday('2026-10-11');
const bBig = await book2(CDm, 'pickup', [it(P_BIG, '2026-11-12', '2026-11-16')]);
await payFull(CDm, bBig.booking_id);
await setToday('2026-11-16'); await finish(bBig.booking_id, '2026-11-16');
ok((await mem(CDm)).tier === 'MUSE', '฿5,000 rental → MUSE');
await q(`select reverse_booking_loyalty($1,$2,'chargeback')`, [bBig.booking_id, ADMIN]);
const mBig = await mem(CDm);
ok(mBig.tier === 'MUSE' && Number(mBig.s) === 0, 'reversal drops lifetime spend to ฿0 but tier stays MUSE (no auto-downgrade)');
await expectErr(`select adjust_membership_tier($1,$2,'MEMBER','correction')`, [CDm, ADMIN], 'VELA_FORBIDDEN', 'admin without tier permission cannot change tier');
await q(`select adjust_membership_tier($1,$2,'MEMBER','fraud correction')`, [CDm, ADMIN_ID]);
ok((await one(`select reason, note from membership_tier_history where customer_id=$1 order by id desc limit 1`, [CDm])).reason === 'manual_adjustment', 'authorised manual correction → audited in tier history');
await expectErr(`select adjust_points($1,$2,10,'x')`, [CDm, STAFF], 'VELA_FORBIDDEN', 'staff cannot add points');
await q(`select reconcile_membership_cache($1)`, [CE]);
ok((await mem(CE)).points_balance === 10, 'cache rebuilt from ledger matches');

console.log('\n19. Permissions for verification + membership');
await db.exec(`set role anon`);
ok(Number((await one(`select count(*) c from customer_verifications`)).c) === 0, 'anon: 0 verification rows');
await expectErr(`select * from customer_verification_overview`, [], 'permission denied', 'anon cannot read verification overview');
ok(Number((await one(`select count(*) c from loyalty_transactions`)).c) === 0 && Number((await one(`select count(*) c from customer_memberships`)).c) === 0, 'anon: 0 ledger / membership rows');
ok(Number((await one(`select count(*) c from membership_tiers`)).c) === 3 && Number((await one(`select count(*) c from rewards`)).c) === 1, 'anon can read tiers and rewards catalogue');
ok(Number((await one(`select get_deposit_preview($1) v`, [P_SV2000])).v) === 400, 'anon can see deposit preview');
await expectErr(`select product_security_value($1)`, [P_SV2000], 'permission denied', 'anon cannot read security value (reveals cost)');
await expectErr(`select redeem_reward($1,$2,'x')`, [CCm, FREE], 'permission denied', 'anon cannot redeem');
await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub = '${STAFF}'`);
ok(Number((await one(`select count(*) c from customer_verifications`)).c) === 0, 'staff: 0 rows from the full verification table');
const ov = await one(`select * from customer_verification_overview limit 1`);
ok(!!ov && !('document_storage_path' in ov), 'staff: overview shows status only, no document path');
await expectErr(`update customer_verification_overview set status='verified'`, [], 'permission denied', 'overview is read-only');
ok(Number((await one(`select count(*) c from identity_access_log`)).c) === 0, 'staff: cannot read ID access log');
ok(Number((await one(`select count(*) c from loyalty_transactions`)).c) > 0, 'staff: can read points ledger');
await db.exec(`set request.jwt.claim.sub = '${ADMIN}'`);
ok(Number((await one(`select count(*) c from customer_verifications`)).c) === 0, 'admin without ID permission: 0 rows');
await db.exec(`set request.jwt.claim.sub = '${ADMIN_ID}'`);
ok(Number((await one(`select count(*) c from customer_verifications`)).c) > 0 && Number((await one(`select count(*) c from identity_access_log`)).c) > 0,
   'admin with ID permission: can read verifications and access log');
await db.exec(`reset role`);


console.log('\n20. Inventory writes through RLS (the admin app path)');
await db.exec(`set role authenticated; set request.jwt.claim.sub = '${ADMIN}'`);
const inv = (await one(`insert into products (product_code, brand_country, category, product_name, rental_1_day, rental_3_day, rental_5_day)
  values ('TH-TP-201','TH','TP','Admin Top',300,700,1000) returning id`)).id;
ok(!!inv, 'admin (no special flags) can add a product');
await q(`insert into product_costs (product_id, cost_price) values ($1, 900)
         on conflict (product_id) do update set cost_price = excluded.cost_price`, [inv]);
await q(`insert into product_costs (product_id, cost_price, security_value) values ($1, 950, 1200)
         on conflict (product_id) do update set cost_price = excluded.cost_price, security_value = excluded.security_value`, [inv]);
ok(Number((await one(`select security_value v from product_costs where product_id=$1`, [inv])).v) === 1200, 'admin can upsert cost price / security value');
ok((await db.query(`update products set size='M', rental_1_day=350 where id=$1`, [inv])).affectedRows === 1, 'admin can edit details and prices');
try {
  const r = await db.query(`update products set status='repair' where id=$1`, [inv]);
  ok(r.affectedRows === 1, 'admin can change status');
} catch (e) { ok(false, `admin can change status → ${e.message.split('\n')[0]}`); }
await db.exec(`reset role`);
const statusHist = await one(`select old_status, new_status, changed_by from product_status_history where product_id=$1 order by id desc limit 1`, [inv]);
ok(statusHist?.old_status === 'active' && statusHist?.new_status === 'repair' && statusHist?.changed_by === ADMIN, 'status change logged in history with the admin as changed_by');
await db.exec(`set role authenticated; set request.jwt.claim.sub = '${ADMIN}'`);
await expectErr(`insert into product_status_history (product_id, new_status) values ($1, 'x')`, [inv], 'row-level security', 'nobody can write status history directly');
await expectErr(`insert into products (product_code, brand_country, category, product_name, rental_1_day, rental_3_day, rental_5_day)
  values ('TH-TP-201','TH','TP','dup',1,1,1)`, [], 'duplicate key', 'duplicate code → unique violation (app shows "รหัสชุดนี้มีอยู่แล้ว")').catch(()=>{});
await db.exec(`set request.jwt.claim.sub = '${STAFF}'`);
await expectErr(`insert into products (product_code, brand_country, category, product_name, rental_1_day, rental_3_day, rental_5_day)
  values ('TH-TP-202','TH','TP','Staff Top',1,1,1)`, [], 'row-level security', 'staff (non-admin) cannot add products');
ok((await db.query(`update products set size='XL' where id=$1`, [inv])).affectedRows === 0, 'staff cannot edit products (0 rows)');
ok(Number((await one(`select count(*) c from product_costs`)).c) === 0, 'staff cannot read cost prices');
await db.exec(`reset role`);


console.log('\n21. Date picker rules = database rules (every start/end pair)');
await setToday('2026-10-11');
// ชุดทดสอบ 3 ตัว: ทำความสะอาด 1 วัน (ค่าเริ่มต้น), 0 วัน, 2 วัน
const PK1 = await product('TH-DR-301', 300, 600, 900, 1000);
const PK0 = await product('TH-DR-302', 300, 600, 900, 1000);
const PK2 = await product('TH-DR-303', 300, 600, 900, 1000);
await q(`update products set buffer_days = 0 where id=$1`, [PK0]);
await q(`update products set buffer_days = 2 where id=$1`, [PK2]);
const CQ = await customer(true);
// PK1: รับเอง 18–20 (ทำความสะอาด 21), พัสดุ 28–29 (ส่งออก 26–27, ขากลับ 30–31, ทำความสะอาด 1 พ.ย.), ซ่อม 5–6 พ.ย.
await book2(CQ, 'pickup', [it(PK1, '2026-10-18', '2026-10-20')]);
await book2(CQ, 'parcel', [it(PK1, '2026-10-28', '2026-10-29')]);
await q(`select create_manual_block($1,'2026-11-05','2026-11-06',$2,'repair','ส่งซ่อม')`, [PK1, ADMIN_ID]);
// PK0 / PK2: รับเอง 18–20 เหมือนกัน แต่วันทำความสะอาดต่างกัน
await book2(CQ, 'pickup', [it(PK0, '2026-10-18', '2026-10-20')]);
await book2(CQ, 'pickup', [it(PK2, '2026-10-18', '2026-10-20')]);
// hold ที่ยังไม่หมดอายุ (ลูกค้าอีกคนกำลังกรอกจอง) ต้องกันคิวด้วย
const CH = await customer(true);
await q(`select create_hold($1,$2,'2026-11-12','2026-11-13','pickup')`, [CH, PK0]);

const transitOf = async (m) => (await one(`select * from default_transit_days($1)`, [m]));
let compared = 0; const mismatches = [];
for (const [pid, label] of [[PK1, 'buffer1'], [PK0, 'buffer0'], [PK2, 'buffer2']]) {
  const cal = await q(`select day::text d, state from get_product_calendar($1,'2026-10-11','2026-11-30')`, [pid]);
  const unavailable = new Set(cal.filter((r) => r.state !== 'available').map((r) => r.d));
  const buffer = Number((await one(`select product_buffer_days($1) b`, [pid])).b);
  for (const method of ['pickup', 'parcel']) {
    const t = await transitOf(method);
    const rules = { today: '2026-10-11', outboundDays: t.outbound_days, returnTransitDays: t.return_transit_days, bufferDays: buffer };
    for (let s = '2026-10-11'; s <= '2026-11-20'; s = addIsoDays(s, 1)) {
      for (let len = 0; len <= 6; len++) {
        const e = addIsoDays(s, len);
        const ui = rangeProblem(s, e, rules, unavailable);
        const db = (await one(`select product_unavailable_reason($1,$2,$3,$4) r`, [pid, s, e, method])).r;
        compared++;
        if ((ui === null) !== (db === null)) mismatches.push(`${label}/${method} ${s}..${e}: ui=${ui} db=${db}`);
      }
    }
  }
}
ok(mismatches.length === 0, `picker rules agree with the database on ${compared} start/end/method combinations${mismatches.length ? ' — ' + mismatches.slice(0, 3).join('; ') : ''}`);

const reason = async (pid, s, e, m = 'pickup') => (await one(`select product_unavailable_reason($1,$2,$3,$4) r`, [pid, s, e, m])).r;
ok(await reason(PK1, '2026-10-14', '2026-10-16') === null, 'free range → available');
ok(await reason(PK1, '2026-10-19', '2026-10-22') === 'booked', 'range touching booked days → not available');
ok(await reason(PK1, '2026-10-21', '2026-10-21') === 'booked', 'cleaning day after a return → not available');
ok(await reason(PK1, '2026-10-22', '2026-10-23') === null, 'back-to-back: next pickup can start right after the cleaning day');
ok(await reason(PK1, '2026-10-14', '2026-10-17') === 'booked', 'back-to-back: our own cleaning day may not hit the next booking');
ok(await reason(PK0, '2026-10-14', '2026-10-17') === null && await reason(PK0, '2026-10-21', '2026-10-21') === null, '0-day cleaning: return the day before / start the day after');
ok(await reason(PK2, '2026-10-22', '2026-10-22') === 'booked' && await reason(PK2, '2026-10-23', '2026-10-23') === null, '2-day cleaning blocks 21–22');
ok(await reason(PK1, '2026-10-24', '2026-10-24', 'parcel') === 'booked', 'parcel return transit (30–31) / outbound (26–27) respected');
ok(await reason(PK1, '2026-11-05', '2026-11-05') === 'booked', 'repair block is unavailable');
ok(await reason(PK0, '2026-11-12', '2026-11-12') === 'booked', 'an unexpired hold (someone at checkout) blocks the dates');
const calDays = (await q(`select state from get_product_calendar($1,'2026-10-18','2026-10-21')`, [PK1])).map((r) => r.state);
ok(JSON.stringify(Object.keys((await one(`select * from get_product_calendar($1,'2026-10-18','2026-10-18')`, [PK1])))) === '["day","state"]'
   && calDays.every((st) => st !== 'available'), 'public calendar returns only day + state (no customer, booking or names)');
const found = (await q(`select product_code from get_available_products('2026-10-19','2026-10-19','pickup') where product_code like 'TH-DR-30%'`)).map((r) => r.product_code);
ok(found.length === 0, 'find-by-date excludes all three test products on a booked day');
const found2 = (await q(`select product_code from get_available_products('2026-10-22','2026-10-23','pickup') where product_code like 'TH-DR-30%' order by 1`)).map((r) => r.product_code);
ok(JSON.stringify(found2) === '["TH-DR-301","TH-DR-302"]', `find-by-date 22–23 Oct: ${found2.join(', ')} (TH-DR-303 still cleaning on 22)`);
const found3 = (await q(`select product_code from get_available_products('2026-10-23','2026-10-24','pickup') where product_code like 'TH-DR-30%' order by 1`)).map((r) => r.product_code);
ok(found3.length === 3, 'find-by-date 23–24 Oct: all three free once cleaning is over');

console.log('\n22. Two customers racing for the same dates');
const CR1 = await customer(true), CR2 = await customer(true);
const PRACE = await product('TH-DR-304', 300, 600, 900, 1000);
// both saw the dates as free on their screens
ok(await reason(PRACE, '2026-11-20', '2026-11-22') === null, 'both customers see 20–22 Nov as free');
const first = await book2(CR1, 'pickup', [it(PRACE, '2026-11-20', '2026-11-22')]);
ok(!!first.booking_id, 'customer 1 books first');
await expectErr(`select create_booking($1,'pickup',$2::jsonb)`, [CR2, JSON.stringify([it(PRACE, '2026-11-21', '2026-11-23')])],
  'VELA_UNAVAILABLE', 'customer 2 (stale screen) is refused by the server');
await expectErr(`insert into availability_blocks (product_id, block_type, during) values ($1,'manual','[2026-11-21,2026-11-22)')`, [PRACE],
  'no_overlapping_blocks', 'even a direct insert cannot overlap (database exclusion constraint)');


console.log('\n23. Admin booking flow (same calls the admin screens make)');
await setToday('2026-10-11');
const PA1 = await product('TH-DR-401', 300, 600, 900, 1500);   // security value = cost 1500
const PA2 = await product('TH-SK-401', 200, 400, 600, 800);
const PA3 = await product('TH-TP-401', 150, 300, 450, 500);
// 1) staff adds a new customer through their own session (RLS "staff insert customers")
await db.exec(`set role authenticated; set request.jwt.claim.sub = '${STAFF}'`);
const newCust = (await one(`insert into customers (name, phone, instagram) values ('Mint', '0812345678', 'mint.ig') returning id, identity_verification_status s`));
ok(!!newCust.id && newCust.s === 'not_started', 'staff can add a customer (starts unverified)');
const dupes = await q(`select id from customers where phone = '0812345678' or instagram ilike 'MINT.IG'`);
ok(dupes.length === 1, 'duplicate check finds the same phone / IG');
await db.exec(`reset role`);

// 2) create via service role exactly like createBookingAsStaff (source admin, created_by staff, deposit choice)
const createAdmin = (items, opts = {}) => one(`select create_booking($1,$2,$3::jsonb,$4,$5,'from chat','admin',$6,$7) r`,
  [newCust.id, opts.method ?? 'pickup', JSON.stringify(items), opts.fee ?? 0, opts.discount ?? 0, STAFF, 'security_deposit']).then((x) => x.r);
const adm = await createAdmin([it(PA1, '2026-11-02', '2026-11-04'), it(PA2, '2026-11-02', '2026-11-04')], { fee: 80, discount: 50 });
const admRow = await bk(adm.booking_id);
const expectedDeposit = Number((await one(`select calculate_security_deposit(product_security_value($1) + product_security_value($2), 20) d`, [PA1, PA2])).d);
ok(/^VELA-\d{4}-\d{3}$/.test(adm.booking_number) && admRow.source === 'admin' && admRow.created_by === STAFF, `booking ${adm.booking_number} saved as admin booking by the staff member`);
ok(Number(adm.deposit_amount) === expectedDeposit && expectedDeposit === 460, `deposit = 20% × (1,500 + 800) = ฿${adm.deposit_amount} (same as the preview formula)`);
ok(Number(adm.total_due) === 600 + 400 - 50 + 80 + 460, `total due = rent 1,000 − discount 50 + delivery 80 + deposit 460 = ฿${adm.total_due}`);
const listed = await q(`select b.booking_number from bookings b join booking_items bi on bi.booking_id=b.id
  where bi.ship_by_date <= '2026-11-30' and bi.available_again_date > '2026-11-01' and b.status <> 'cancelled' and b.id=$1`, [adm.booking_id]);
ok(listed.length === 2, 'both outfits appear in the data the Calendar reads');

// 3) overlaps are refused: rental days, cleaning day, and transit days
await expectErr(`select create_booking($1,'pickup',$2::jsonb,0,0,'','admin',$3,'security_deposit')`, [newCust.id, JSON.stringify([it(PA1, '2026-11-04', '2026-11-04')]), STAFF], 'VELA_UNAVAILABLE', 'overlapping rental day refused');
await expectErr(`select create_booking($1,'pickup',$2::jsonb,0,0,'','admin',$3,'security_deposit')`, [newCust.id, JSON.stringify([it(PA1, '2026-11-05', '2026-11-05')]), STAFF], 'VELA_UNAVAILABLE', 'cleaning day (5 Nov) refused');
await expectErr(`select create_booking($1,'parcel',$2::jsonb,0,0,'','admin',$3,'security_deposit')`, [newCust.id, JSON.stringify([it(PA1, '2026-11-07', '2026-11-08')]), STAFF], 'VELA_UNAVAILABLE', 'parcel outbound days (5–6 Nov) refused');
ok(!!(await createAdmin([it(PA1, '2026-11-06', '2026-11-06')])).booking_id, 'next free day after cleaning (6 Nov) accepted');

// 4) messenger +1 day out / +1 day back widens the block
const msg = await createAdmin([{ ...it(PA3, '2026-11-10', '2026-11-11'), outbound_days: 1, return_transit_days: 1 }], { method: 'messenger', fee: 120 });
const msgItem = (await items(msg.booking_id))[0];
ok(await range(msgItem) === '[2026-11-09,2026-11-14)', `messenger +1/+1: blocked ${await range(msgItem)} (out 9, rent 10–11, back 12, cleaning 13)`);
await expectErr(`select create_booking($1,'pickup',$2::jsonb,0,0,'','admin',$3,'security_deposit')`, [newCust.id, JSON.stringify([it(PA3, '2026-11-08', '2026-11-08')]), STAFF], 'VELA_UNAVAILABLE', 'day before the messenger outbound day collides (its cleaning)');
await expectErr(`select create_booking($1,'messenger',$2::jsonb,0,0,'','admin',$3,'security_deposit')`, [newCust.id, JSON.stringify([{ ...it(PA3, '2026-12-01', '2026-12-01'), outbound_days: 2 }]), STAFF], 'VELA_INVALID_INPUT', 'messenger transit above 1 day refused');

// 5) double submit / lost response: the second identical save is refused, and the first is found
const before23 = Number((await one(`select count(*) c from bookings`)).c);
await expectErr(`select create_booking($1,'pickup',$2::jsonb,80,50,'from chat','admin',$3,'security_deposit')`,
  [newCust.id, JSON.stringify([it(PA1, '2026-11-02', '2026-11-04'), it(PA2, '2026-11-02', '2026-11-04')]), STAFF], 'VELA_UNAVAILABLE', 'pressing save again does not create a second booking');
ok(Number((await one(`select count(*) c from bookings`)).c) === before23, '…booking count unchanged');
const recent = await q(`select b.booking_number from bookings b where b.customer_id=$1 and b.created_by=$2 and b.source='admin' and b.status<>'cancelled'
  and b.created_at >= now() - interval '30 minutes'
  and (select string_agg(bi.product_id::text, ',' order by bi.product_id) from booking_items bi where bi.booking_id=b.id) = $3
  and not exists (select 1 from booking_items bi where bi.booking_id=b.id and (bi.rental_start <> '2026-11-02' or bi.rental_end <> '2026-11-04'))`,
  [newCust.id, STAFF, [PA1, PA2].sort().join(',')]);
ok(recent.length === 1 && recent[0].booking_number === adm.booking_number, `recent-booking lookup finds ${adm.booking_number} for the retry warning`);

// 6) multi-item with one unavailable → nothing saved
const cnt = Number((await one(`select count(*) c from booking_items`)).c);
await expectErr(`select create_booking($1,'pickup',$2::jsonb,0,0,'','admin',$3,'security_deposit')`, [newCust.id, JSON.stringify([it(PA2, '2026-12-10', '2026-12-11'), it(PA1, '2026-11-03', '2026-11-03')]), STAFF], 'VELA_UNAVAILABLE', 'multi-outfit booking with one busy outfit fails');
ok(Number((await one(`select count(*) c from booking_items`)).c) === cnt, '…and saves nothing');

// 7) record payment with and without a private slip, including legacy pending payments
const outstanding = async (bid) => Number((await one(`select b.total_due - coalesce((select sum(amount) from payments where booking_id=b.id and payment_type='customer_payment' and status='approved'),0) o from bookings b where id=$1`, [bid])).o);
const recordPay = async (bid, amount, paid = 0, slip = null) =>
  (await one(`select record_staff_booking_payment($1,$2,$3,$4,$5) r`, [bid, ADMIN_ID, amount, paid, slip])).r;
const slipId = 'd0000000-0000-4000-8000-000000000001';
await expectErr(`select record_staff_booking_payment($1,$2,1000,0,$3)`, [adm.booking_id, STAFF, slipId], 'VELA_FORBIDDEN', 'staff cannot record a payment with a slip');
const partialPay = await recordPay(adm.booking_id, 1000, 0, slipId);
const partialSlip = await one(`select slip_image_path, status from payments where id=$1`, [partialPay]);
ok(partialSlip.slip_image_path === `admin-payment-slips/${adm.booking_id}/${slipId}.jpg` && partialSlip.status === 'approved', 'payment approval and private slip reference saved together');
await expectErr(`select record_staff_booking_payment($1,$2,100,0)`, [adm.booking_id, ADMIN_ID], 'VELA_PAYMENT_CHANGED', 'a stale payment form cannot record another payment');
let a1 = await bk(adm.booking_id);
ok(a1.status === 'pending_payment' && a1.payment_status === 'partially_paid' && await outstanding(adm.booking_id) === 490
   && Math.abs(new Date(a1.payment_deadline) - Date.now() - 2 * 3600e3) < 60e3, 'partial ฿1,000 of ฿1,490 → partially paid, ฿490 left, new 2-hour deadline (existing rule)');
const existingPay = (await one(`select submit_payment_slip(customer_id, id, 490, null) r from bookings where id=$1`, [adm.booking_id])).r;
ok(await recordPay(adm.booking_id, 490, 1000) === existingPay, 'an existing payment awaiting approval can be approved without an attachment');
ok((await one(`select slip_image_path from payments where id=$1`, [existingPay])).slip_image_path === null, 'recording without a slip leaves the attachment empty');
a1 = await bk(adm.booking_id);
const blk1 = await q(`select distinct ab.block_type t, ab.expires_at e from availability_blocks ab join booking_items bi on bi.id=ab.booking_item_id where bi.booking_id=$1`, [adm.booking_id]);
ok(a1.status === 'confirmed' && a1.payment_status === 'paid' && a1.deposit_status === 'paid'
   && blk1.length === 1 && blk1[0].t === 'booking' && blk1[0].e === null, 'paid in full → confirmed, deposit collected, dates permanently blocked');
ok(Number((await one(`select deposit_balance($1) v`, [adm.booking_id])).v) === 460, 'deposit ledger holds ฿460 (separate from revenue)');

// 8) extend deadline, then let one time out (automatic cancellation keeps history and frees the outfit)
const late = await createAdmin([it(PA2, '2026-12-01', '2026-12-02')]);
const newDl = new Date(Date.now() + 5 * 3600e3).toISOString();
await q(`select extend_payment_deadline($1,$2,$3)`, [late.booking_id, newDl, STAFF]);
const ext = await one(`select b.payment_deadline d, ab.expires_at e from bookings b join booking_items bi on bi.booking_id=b.id join availability_blocks ab on ab.booking_item_id=bi.id where b.id=$1`, [late.booking_id]);
ok(+new Date(ext.d) === +new Date(newDl) && +new Date(ext.e) === +new Date(newDl), 'extend deadline moves both the booking and the calendar hold');
await q(`update bookings set payment_deadline = now() - interval '1 minute' where id=$1`, [late.booking_id]);
await q(`update availability_blocks set expires_at = now() - interval '1 minute' where booking_item_id in (select id from booking_items where booking_id=$1)`, [late.booking_id]);
const jobs = (await one(`select run_expiry_jobs() r`)).r;
const lr = await bk(late.booking_id);
const lateEvents = (await q(`select event_type from booking_events where booking_id=$1 order by id`, [late.booking_id])).map((e) => e.event_type).join(',');
ok(jobs.bookings_cancelled >= 1 && lr.status === 'cancelled' && lr.cancel_reason === 'payment_timeout' && !!lr.cancelled_at,
   'payment timeout → automatic cancel (reason payment_timeout, time recorded)');
ok(lateEvents.includes('created') && lateEvents.includes('payment_deadline_extended') && lateEvents.endsWith('cancelled'), `history kept: ${lateEvents}`);
ok((await q(`select 1 from availability_blocks ab join booking_items bi on bi.id=ab.booking_item_id where bi.booking_id=$1`, [late.booking_id])).length === 0
   && (await q(`select status from booking_items where booking_id=$1`, [late.booking_id]))[0].status === 'cancelled'
   && (await q(`select 1 from get_available_products('2026-12-01','2026-12-02','pickup') where id=$1`, [PA2])).length === 1,
   'outfit released: no block left and it shows as available again');

// 9) cancel a paid booking → refund flagged in history
await q(`select cancel_booking($1,$2,'customer changed plans')`, [adm.booking_id, STAFF]);
const cEvents = (await q(`select event_type, detail from booking_events where booking_id=$1 and event_type='refund_required'`, [adm.booking_id]));
ok((await bk(adm.booking_id)).status === 'cancelled' && cEvents.length === 1 && Number(cEvents[0].detail.amount_paid) === 1490,
   'cancel after payment → cancelled, refund of ฿1,490 flagged in the timeline');

// 10) staff session can read the bookings list and detail data (RLS), anon cannot
await db.exec(`set role authenticated; set request.jwt.claim.sub = '${STAFF}'`);
ok((await q(`select id from bookings where id=$1`, [adm.booking_id])).length === 1, 'staff can read the booking (Bookings page)');
await db.exec(`reset role; set role anon`);
ok((await q(`select id from bookings`)).length === 0, 'anonymous visitors see no bookings');
await expectErr(`select create_booking($1,'pickup','[]'::jsonb)`, [newCust.id], 'permission denied', 'anonymous visitors cannot create bookings');
await db.exec(`reset role`);


console.log('\n24. Cancel after a partial payment: refund is owed, history kept, nothing marked refunded');
await setToday('2026-10-11');
const PP = await product('TH-DR-501', 300, 600, 900, 1500);
const CP = await customer(false);
const bp = (await one(`select create_booking($1,'pickup',$2::jsonb,0,0,'','admin',$3,'security_deposit') r`,
  [CP, JSON.stringify([it(PP, '2026-11-15', '2026-11-16')]), STAFF])).r;   // rent 600 + deposit 300 = 900
const pid1 = (await one(`select submit_payment_slip($1,$2,400,null) r`, [CP, bp.booking_id])).r;
await q(`select approve_payment($1,$2)`, [pid1, STAFF]);
ok((await bk(bp.booking_id)).payment_status === 'partially_paid', 'received ฿400 of ฿900 → partially paid');
await q(`select cancel_booking($1,$2,'customer cancelled')`, [bp.booking_id, STAFF]);
const cb = await bk(bp.booking_id);
const pays = await q(`select payment_type, amount::int a, status from payments where booking_id=$1 order by created_at`, [bp.booking_id]);
const refundEvt = await one(`select detail from booking_events where booking_id=$1 and event_type='refund_required'`, [bp.booking_id]);
ok(cb.status === 'cancelled', 'booking cancelled');
ok(pays.length === 1 && pays[0].payment_type === 'customer_payment' && pays[0].a === 400 && pays[0].status === 'approved',
   'the ฿400 payment record is kept (not deleted, not changed)');
ok(Number(refundEvt?.detail.amount_paid) === 400, 'timeline flags a refund of ฿400');
ok(cb.payment_status === 'partially_paid' && cb.payment_status !== 'refunded', 'payment status is NOT marked refunded');
ok((await q(`select 1 from payments where booking_id=$1 and payment_type in ('refund','deposit_refund')`, [bp.booking_id])).length === 0,
   'no refund record exists until a real refund is recorded');
ok(Number((await one(`select deposit_balance($1) v`, [bp.booking_id])).v) === 0, 'deposit was never collected (only collected on full payment)');
const owed = Number((await one(`select coalesce(sum(amount) filter (where payment_type='customer_payment' and status='approved'),0)
  - coalesce(sum(amount) filter (where payment_type<>'customer_payment' and status='approved'),0) v from payments where booking_id=$1`, [bp.booking_id])).v);
ok(owed === 400, `refund owed shown on the booking page = received − refunded = ฿${owed}`);
ok((await q(`select 1 from get_available_products('2026-11-15','2026-11-16','pickup') where id=$1`, [PP])).length === 1, 'outfit is free again');


console.log('\n25. Refunds: deposit (A) + rent/delivery (B) — no double refund, duplicate-safe, admin only');
{
await setToday('2026-10-11');
const money = async (b) => one(`select received::int r, deposit_collected::int dc, deposit_balance::int db, deposit_on_hold h,
  other_refunded::int nr, refundable_other::int ro, owed_to_customer::int o from booking_money_summary($1)`, [b]);
const evCount = async (b, t) => Number((await one(`select count(*) c from booking_events where booking_id=$1 and event_type=$2`, [b, t])).c);
const nCount = async (b, t) => Number((await one(`select count(*) c from notifications where booking_id=$1 and notification_type=$2 and status='queued'`, [b, t])).c);

// (a) paid in full (rent 600 + deposit 300), then cancelled → owed 900 = B 600 + A 300
const RP = await product('TH-DR-601', 300, 600, 900, 1500);
const CR = await customer(false);
const rb = (await one(`select create_booking($1,'pickup',$2::jsonb,0,0,'','admin',$3,'security_deposit') r`,
  [CR, JSON.stringify([it(RP, '2026-11-20', '2026-11-21')]), STAFF])).r;
await payFull(CR, rb.booking_id);
await expectErr(`select record_refund($1,$2,100,'R1','key-rb-notcancel-01')`, [rb.booking_id, ADMIN_ID], 'VELA_INVALID_STATE', 'B: cannot refund rent on a booking that is not cancelled');
await q(`select cancel_booking($1,$2,'customer cancelled')`, [rb.booking_id, STAFF]);
let m = await money(rb.booking_id);
ok(m.r === 900 && m.dc === 300 && m.db === 300 && m.ro === 600 && m.o === 900, `summary: received ${m.r}, deposit ${m.dc}, rent/delivery refundable ${m.ro}, owed ${m.o}`);

// permissions
await expectErr(`select record_refund($1,$2,100,'R1','key-rb-staff-00001')`, [rb.booking_id, STAFF], 'VELA_FORBIDDEN', 'staff cannot record a rent refund (checked in the database)');
await expectErr(`select refund_deposit($1,$2,100,'R1','key-rb-staff-00002')`, [rb.booking_id, STAFF], 'VELA_FORBIDDEN', 'staff cannot record a deposit refund');
await expectErr(`select release_deposit_hold($1,$2,'x')`, [rb.booking_id, STAFF], 'VELA_FORBIDDEN', 'staff cannot release a hold');
await db.exec(`set role authenticated; set request.jwt.claim.sub = '${ADMIN_ID}'`);
for (const fn of [`record_refund($1,$2,1,'R','key-rls-auth-00001')`, `refund_deposit($1,$2,1,'R','key-rls-auth-00002')`, `booking_money_summary($1)`]) {
  await expectErr(`select ${fn.includes('$2') ? fn : fn}`, fn.includes('$2') ? [rb.booking_id, ADMIN_ID] : [rb.booking_id], 'permission denied',
    `signed-in browser session (even an admin) cannot call ${fn.split('(')[0]} directly — server only`);
}
await db.exec(`reset role`);

// input checks
await expectErr(`select record_refund($1,$2,601,'R1','key-rb-over-000001')`, [rb.booking_id, ADMIN_ID], 'VELA_INVALID_INPUT', 'B: cannot refund more than rent/delivery (600) — deposit part is excluded');
await expectErr(`select record_refund($1,$2,100,'  ','key-rb-noref-00001')`, [rb.booking_id, ADMIN_ID], 'VELA_INVALID_INPUT', 'transfer reference is required');
await expectErr(`select record_refund($1,$2,100,'R1','short')`, [rb.booking_id, ADMIN_ID], 'VELA_INVALID_INPUT', 'duplicate-protection key is required');
await expectErr(`select record_refund($1,$2,0,'R1','key-rb-zero-000001')`, [rb.booking_id, ADMIN_ID], 'VELA_INVALID_INPUT', 'zero refund refused');

// B partial, then same key again (lost response / double click)
const r1 = (await one(`select record_refund($1,$2,400,'KBANK-111','key-rb-part-000001','ส่วนแรก') r`, [rb.booking_id, ADMIN_ID])).r;
const r1again = (await one(`select record_refund($1,$2,400,'KBANK-111','key-rb-part-000001','ส่วนแรก') r`, [rb.booking_id, ADMIN_ID])).r;
ok(r1.replayed === false && r1again.replayed === true && r1again.payment_id === r1.payment_id, 'same key + same data → original result returned, nothing new written');
ok(Number((await one(`select count(*) c from payments where booking_id=$1 and payment_type='refund'`, [rb.booking_id])).c) === 1
   && await evCount(rb.booking_id, 'payment_refunded') === 1 && await nCount(rb.booking_id, 'payment_refunded') === 1,
   '…exactly one refund row, one timeline event, one queued LINE message');
await expectErr(`select record_refund($1,$2,401,'KBANK-111','key-rb-part-000001')`, [rb.booking_id, ADMIN_ID], 'VELA_IDEMPOTENCY_MISMATCH', 'same key + different amount → refused');
await expectErr(`select record_refund($1,$2,400,'KBANK-999','key-rb-part-000001')`, [rb.booking_id, ADMIN_ID], 'VELA_IDEMPOTENCY_MISMATCH', 'same key + different reference → refused');
await expectErr(`select refund_deposit($1,$2,400,'KBANK-111','key-rb-part-000001')`, [rb.booking_id, ADMIN_ID], 'VELA_IDEMPOTENCY_MISMATCH', 'same key used for a deposit refund → refused');
const pay = await one(`select reference, verified_by, verified_at is not null t, amount::int a, status from payments where id=$1`, [r1.payment_id]);
ok(pay.reference === 'KBANK-111' && pay.verified_by === ADMIN_ID && pay.t && pay.a === 400 && pay.status === 'approved', 'refund row keeps reference, amount, time and the admin who recorded it');
m = await money(rb.booking_id);
ok(m.nr === 400 && m.ro === 200 && m.o === 500, `after ฿400: rent/delivery left ${m.ro}, still owed ${m.o} (shown as-is, not closed)`);
ok((await bk(rb.booking_id)).payment_status !== 'refunded', 'not marked refunded while money is still owed');
await expectErr(`select record_refund($1,$2,201,'R2','key-rb-over-000002')`, [rb.booking_id, ADMIN_ID], 'VELA_INVALID_INPUT', 'B: cannot exceed what is left (200)');

// A: hold blocks refund; release needs a reason; release does not refund anything
await q(`select hold_deposit($1,$2,'รอตรวจสอบสลิปลูกค้า')`, [rb.booking_id, ADMIN_ID]);
ok((await bk(rb.booking_id)).deposit_status === 'held' && (await money(rb.booking_id)).h === true, 'deposit on hold → HELD');
await expectErr(`select refund_deposit($1,$2,300,'R3','key-rb-dep-0000001')`, [rb.booking_id, ADMIN_ID], 'VELA_DEPOSIT_ON_HOLD', 'A: refund refused while on hold');
await expectErr(`select release_deposit_hold($1,$2,' ')`, [rb.booking_id, ADMIN_ID], 'VELA_INVALID_INPUT', 'release needs a reason');
await q(`select release_deposit_hold($1,$2,'ตรวจแล้ว')`, [rb.booking_id, ADMIN_ID]);
ok((await bk(rb.booking_id)).deposit_status === 'paid' && (await evCount(rb.booking_id, 'deposit_hold_released')) === 1, 'hold released (logged) → PAID, balance untouched');
await expectErr(`select release_deposit_hold($1,$2,'again')`, [rb.booking_id, ADMIN_ID], 'VELA_INVALID_STATE', 'cannot release when not on hold');
await expectErr(`select refund_deposit($1,$2,301,'R3','key-rb-dep-0000001')`, [rb.booking_id, ADMIN_ID], 'VELA_INVALID_INPUT', 'A: cannot refund more than the deposit balance (300)');
const d1 = (await one(`select refund_deposit($1,$2,300,'SCB-222','key-rb-dep-0000001') r`, [rb.booking_id, ADMIN_ID])).r;
const d1again = (await one(`select refund_deposit($1,$2,300,'SCB-222','key-rb-dep-0000001') r`, [rb.booking_id, ADMIN_ID])).r;
ok(d1again.replayed && d1again.payment_id === d1.payment_id
   && Number((await one(`select count(*) c from deposit_transactions where booking_id=$1 and entry_type='refunded'`, [rb.booking_id])).c) === 1
   && await nCount(rb.booking_id, 'deposit_returned') === 1, 'A: duplicate deposit refund → one ledger row, one LINE message');
await expectErr(`select refund_deposit($1,$2,1,'SCB-333','key-rb-dep-0000002')`, [rb.booking_id, ADMIN_ID], 'VELA_INVALID_INPUT', 'A: nothing left → a second deposit refund (new key) is refused');
await expectErr(`select record_refund($1,$2,201,'R4','key-rb-over-000003')`, [rb.booking_id, ADMIN_ID], 'VELA_INVALID_INPUT', 'B still capped at 200 after the deposit refund (deposit never counted twice)');
await q(`select record_refund($1,$2,200,'KBANK-444','key-rb-last-000001')`, [rb.booking_id, ADMIN_ID]);
m = await money(rb.booking_id);
const rbFinal = await bk(rb.booking_id);
ok(m.o === 0 && rbFinal.payment_status === 'refunded' && rbFinal.deposit_status === 'refunded',
   `all ฿900 returned (B 600 + A 300) → payment REFUNDED, deposit REFUNDED`);
ok((await q(`select 1 from payments where booking_id=$1 and payment_type='customer_payment' and status='approved'`, [rb.booking_id])).length >= 1,
   'original customer payment rows are kept unchanged');

// (b) deposit partly applied to damage, then refund the rest — completed booking
const RD = await product('TH-DR-602', 300, 600, 900, 2000);   // deposit 400
const CD = await customer(false);
const db2 = (await one(`select create_booking($1,'pickup',$2::jsonb,0,0,'','admin',$3,'security_deposit') r`,
  [CD, JSON.stringify([it(RD, '2026-10-12', '2026-10-13')]), STAFF])).r;
await payFull(CD, db2.booking_id);
await setToday('2026-10-13');
await finish(db2.booking_id, '2026-10-13', 'minor_damage', 150);
await expectErr(`select record_refund($1,$2,100,'R','key-db2-rent-00001')`, [db2.booking_id, ADMIN_ID], 'VELA_INVALID_STATE', 'completed booking: no rent refund (B is for cancellations only)');
const a1 = (await one(`select apply_deposit_to_charge($1,$2,150,'damage','ขอบกระโปรงขาด','key-db2-apply-0001') r`, [db2.booking_id, ADMIN_ID])).r;
const a1again = (await one(`select apply_deposit_to_charge($1,$2,150,'damage','ขอบกระโปรงขาด','key-db2-apply-0001') r`, [db2.booking_id, ADMIN_ID])).r;
ok(a1again.replayed && a1again.transaction_id === a1.transaction_id, 'damage deduction duplicate-safe');
await expectErr(`select apply_deposit_to_charge($1,$2,150,'lost','x','key-db2-apply-0001')`, [db2.booking_id, ADMIN_ID], 'VELA_IDEMPOTENCY_MISMATCH', 'same key, different charge type → refused');
await expectErr(`select apply_deposit_to_charge($1,$2,100,'damage',' ','key-db2-apply-0002')`, [db2.booking_id, ADMIN_ID], 'VELA_INVALID_INPUT', 'deduction needs a reason');
m = await money(db2.booking_id);
ok(m.db === 250 && m.o === 250, `after ฿150 damage: deposit balance ${m.db}, owed ${m.o}`);
await expectErr(`select refund_deposit($1,$2,251,'R','key-db2-ref-000001')`, [db2.booking_id, ADMIN_ID], 'VELA_INVALID_INPUT', 'cannot refund the deducted part');
await q(`select refund_deposit($1,$2,250,'BBL-555','key-db2-ref-000001')`, [db2.booking_id, ADMIN_ID]);
const db2b = await bk(db2.booking_id);
ok(db2b.deposit_status === 'partially_refunded' && (await money(db2.booking_id)).o === 0 && db2b.payment_status === 'paid',
   'deducted 150 + refunded 250 → PARTIALLY_REFUNDED; booking payment stays PAID (not a cancellation)');

// (c) partial payment then cancel (deposit never collected) → whole amount goes through B
const RC = await product('TH-DR-603', 300, 600, 900, 1500);
const CC = await customer(false);
const pb = (await one(`select create_booking($1,'pickup',$2::jsonb,0,0,'','admin',$3,'security_deposit') r`,
  [CC, JSON.stringify([it(RC, '2026-11-25', '2026-11-26')]), STAFF])).r;
const pp = (await one(`select submit_payment_slip($1,$2,400,null) r`, [CC, pb.booking_id])).r;
await q(`select approve_payment($1,$2)`, [pp, STAFF]);
await q(`select cancel_booking($1,$2,'customer cancelled')`, [pb.booking_id, STAFF]);
m = await money(pb.booking_id);
ok(m.r === 400 && m.dc === 0 && m.ro === 400 && m.o === 400, 'partial ฿400, deposit never collected → B refundable 400, deposit 0');
await expectErr(`select refund_deposit($1,$2,100,'R','key-pb-dep-0000001')`, [pb.booking_id, ADMIN_ID], 'VELA_INVALID_INPUT', 'A: no deposit to refund on a partial payment');
await q(`select record_refund($1,$2,400,'KTB-666','key-pb-ref-0000001')`, [pb.booking_id, ADMIN_ID]);
const pbFinal = await bk(pb.booking_id);
ok(pbFinal.payment_status === 'refunded' && pbFinal.deposit_status !== 'refunded'
   && (await q(`select 1 from deposit_transactions where booking_id=$1`, [pb.booking_id])).length === 0,
   'refunded via B → payment REFUNDED; deposit ledger untouched (never shown as collected)');

// (d) same key on a different booking → refused
await expectErr(`select record_refund($1,$2,400,'KTB-666','key-pb-ref-0000001')`, [rb.booking_id, ADMIN_ID], 'VELA_IDEMPOTENCY_MISMATCH', 'same key on a different booking → refused');
}


console.log('\n26. Rollback script for the refunds migration keeps every money record and history row');
{
  // stand-in for the Supabase CLI history table
  await db.exec(`create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (version text primary key);
    insert into supabase_migrations.schema_migrations values ('20261013000001') on conflict do nothing;`);
  const snap = async () => ({
    pays: (await q(`select id, payment_type, amount::text, status, reference, idempotency_key, verified_by from payments order by id`)),
    ledger: (await q(`select id, entry_type, amount::text, idempotency_key from deposit_transactions order by id`)),
    events: Number((await one(`select count(*) c from booking_events`)).c),
    notes: Number((await one(`select count(*) c from notifications`)).c),
  });
  const before = await snap();
  ok(before.pays.some((p) => p.reference === 'KBANK-111'), 'there are recorded refunds with references before rollback');
  const rollbackFile = fileURLToPath(new URL('../rollback/20261013000001_refunds_down.sql', import.meta.url));
  await db.exec(fs.readFileSync(rollbackFile, 'utf8'));
  const after = await snap();
  ok(JSON.stringify(after) === JSON.stringify(before), `rollback: payments (${after.pays.length}), deposit ledger (${after.ledger.length}), events (${after.events}), notifications (${after.notes}) identical`);
  const fns = (await q(`select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' f from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in ('refund_deposit','apply_deposit_to_charge','record_refund','release_deposit_hold','booking_money_summary','refresh_refund_status','require_idempotency_key')`)).map((r) => r.f);
  ok(fns.length === 2 && fns.some((f) => f.startsWith('refund_deposit(') && !f.includes('p_idempotency_key'))
     && fns.some((f) => f.startsWith('apply_deposit_to_charge(') && !f.includes('p_idempotency_key')), `only the original two functions remain: ${fns.join(', ')}`);
  ok((await q(`select 1 from supabase_migrations.schema_migrations where version='20261013000001'`)).length === 0, 'migration history row removed so it can be re-pushed');
  await db.exec(`set role authenticated`);
  await expectErr(`select refund_deposit($1,$2)`, ['00000000-0000-0000-0000-000000000000', ADMIN_ID], 'permission denied', 'restored refund_deposit is still server-only');
  await db.exec(`reset role`);
  // re-apply the migration on top: works again (rollback → forward is clean)
  await db.exec(fs.readFileSync(path.join(MIG, '20261013000001_refunds.sql'), 'utf8'));
  ok(Number((await one(`select owed_to_customer::int o from booking_money_summary((select booking_id from payments where reference='KBANK-111'))`)).o) === 0,
     're-applying the migration after rollback works and sees the same money');
}


console.log('\n27. One-time LINE link: expiry, single use, owner check, no automatic merge');
{
  const LU1 = 'U' + '1'.repeat(32), LU2 = 'U' + '2'.repeat(32), LU3 = 'U' + '3'.repeat(32);
  const mk = async (name, phone) =>
    (await one(`insert into customers (name, phone) values ($1, $2) returning id`, [name, phone])).id;
  const create = async (cid, staff = STAFF, ttl = 1440) =>
    (await one(`select create_customer_link_token($1,$2,$3) r`, [cid, staff, ttl])).r;
  const redeem = async (token, lu, last4 = null) =>
    (await one(`select redeem_customer_link_token($1,$2,'LINE name',null,$3) r`, [token, lu, last4])).r;
  const preview = async (token) => (await one(`select preview_customer_link_token($1) r`, [token])).r;

  const cA = await mk('Mint Admin-made', '081-234-5678');
  const linkA = await create(cA);
  ok(/^[0-9a-f]{64}$/.test(linkA.token), 'staff can create a link; token is 64 random hex chars');
  ok((await q(`select 1 from customer_link_tokens where token_hash=$1`, [linkA.token])).length === 0
     && (await q(`select 1 from customer_link_tokens where token_hash=link_token_hash($1)`, [linkA.token])).length === 1,
     'only the hash is stored, never the token itself');
  await expectErr(`select create_customer_link_token($1,$2)`, [cA, 'a0000000-0000-0000-0000-0000000000ff'], 'VELA_FORBIDDEN', 'non-staff cannot create links');
  await expectErr(`select create_customer_link_token($1,$2,5)`, [cA, STAFF], 'VELA_INVALID_INPUT', 'lifetime under 15 minutes refused');
  await expectErr(`select create_customer_link_token($1,$2,99999)`, [cA, STAFF], 'VELA_INVALID_INPUT', 'lifetime over 3 days refused');

  const pv = await preview(linkA.token);
  ok(pv.status === 'valid' && pv.masked_name === 'M***' && pv.needs_phone_check === true, `preview shows only a masked name (${pv.masked_name}) and asks for phone digits`);
  ok((await preview('f'.repeat(64))).status === 'invalid', 'unknown token → invalid');

  // wrong phone digits → counted, not linked; 5 wrong = locked
  let r = await redeem(linkA.token, LU1, '0000');
  ok(r.ok === false && r.reason === 'phone_mismatch' && r.attempts_left === 4, 'wrong last-4 digits → refused, attempt counted (4 left)');
  ok((await one(`select line_user_id from customers where id=$1`, [cA])).line_user_id === null, '…customer NOT linked');
  r = await redeem(linkA.token, LU1, null);
  ok(r.ok === false && r.reason === 'phone_mismatch', 'missing digits also refused when the shop has a phone number');
  r = await redeem(linkA.token, LU1, '5678');
  ok(r.ok === true && r.customer_id === cA, 'correct digits → linked to this verified LINE user');
  const linkedA = await one(`select line_user_id, line_display_name, name from customers where id=$1`, [cA]);
  ok(linkedA.line_user_id === LU1 && linkedA.name === 'Mint Admin-made', 'customer name kept; LINE id + display name stored');
  r = await redeem(linkA.token, LU1, '5678');
  ok(r.ok === false && r.reason === 'used', 'same link cannot be used twice (even by the same person)');
  r = await redeem(linkA.token, LU2, '5678');
  ok(r.ok === false && r.reason === 'used', 'a forwarded link cannot be used by someone else after it was used');
  ok((await preview(linkA.token)).status === 'used', 'preview reports used');
  await expectErr(`select create_customer_link_token($1,$2)`, [cA, STAFF], 'VELA_INVALID_STATE', 'cannot create a link for an already-linked customer');

  // lockout after 5 wrong attempts
  const cB = await mk('Bow', '0899999999');
  const linkB = await create(cB);
  for (let i = 0; i < 4; i++) await redeem(linkB.token, LU2, '1111');
  r = await redeem(linkB.token, LU2, '1111');
  ok(r.ok === false && r.reason === 'locked', '5th wrong attempt → link locked');
  r = await redeem(linkB.token, LU2, '9999');
  ok(r.ok === false && r.reason === 'invalid', 'locked link refuses even the right digits');

  // expiry
  const linkB2 = await create(cB);
  await q(`update customer_link_tokens set created_at = now() - interval '2 days', expires_at = now() - interval '1 minute' where token_hash = link_token_hash($1)`, [linkB2.token]);
  ok((await preview(linkB2.token)).status === 'expired' && (await redeem(linkB2.token, LU2, '9999')).reason === 'expired', 'expired link refused');

  // new link replaces the old one
  const linkB3 = await create(cB), linkB4 = await create(cB);
  ok((await redeem(linkB3.token, LU2, '9999')).reason === 'invalid', 'creating a new link cancels the previous unused link');
  ok((await redeem(linkB4.token, LU2, '9999')).ok === true, '…the newest link works');

  // no automatic merge: LINE account already belongs to another customer
  const cC = await mk('Mint Admin-made', '081-234-5678'); // same name AND phone as cA on purpose
  const linkC = await create(cC);
  r = await redeem(linkC.token, LU1, '5678');
  ok(r.ok === false && r.reason === 'line_account_in_use', 'LINE account already linked to another customer → refused, no merge');
  ok((await one(`select line_user_id from customers where id=$1`, [cC])).line_user_id === null
     && Number((await one(`select count(*) n from customers where name='Mint Admin-made'`)).n) === 2,
     'same name + same phone are NOT merged; both customers still exist separately');

  // first-time LINE login (no link) creates a NEW customer, never matched by name/phone
  const newId = (await one(`select upsert_line_customer($1,'Mint Admin-made',null) id`, [LU3])).id;
  ok(newId !== cA && newId !== cC, 'first login with a new LINE account creates a new customer even if the name matches');
  ok((await one(`select upsert_line_customer($1,'renamed',null) id`, [LU3])).id === newId, '…logging in again returns the same customer (by verified user id)');

  // customer without phone: no digit question
  const cD = await mk('', '');
  const linkD = await create(cD);
  ok((await preview(linkD.token)).needs_phone_check === false && (await preview(linkD.token)).masked_name === '', 'no phone on file → no digit question, nothing to reveal');
  await expectErr(`select redeem_customer_link_token($1,'Mint',null,null,null)`, [linkD.token], 'VELA_INVALID_INPUT', 'a display name is never accepted as a LINE identity');
  ok((await redeem(linkD.token, 'U' + 'd'.repeat(32))).ok === true, 'verified user id links');

  // unlink: admin only
  await expectErr(`select unlink_customer_line($1,$2,'mistake')`, [cA, STAFF], 'VELA_FORBIDDEN', 'staff cannot unlink');
  await q(`select unlink_customer_line($1,$2,'linked by mistake')`, [cA, ADMIN_ID]);
  ok((await one(`select line_user_id from customers where id=$1`, [cA])).line_user_id === null, 'admin can unlink (bookings untouched)');

  // browser sessions cannot call any of these
  await db.exec(`set role authenticated; set request.jwt.claim.sub = '${ADMIN_ID}'`);
  for (const fn of [`create_customer_link_token('${cB}','${ADMIN_ID}')`, `preview_customer_link_token('x')`, `redeem_customer_link_token('x','${LU2}','n')`]) {
    await expectErr(`select ${fn}`, [], 'permission denied', `browser session cannot call ${fn.split('(')[0]}`);
  }
  await expectErr(`select * from customer_link_tokens`, [], 'permission denied', 'browser session cannot read link tokens');
  await db.exec(`reset role`);
}


console.log('\n28. Rollback script for the customer-link migration keeps customers, bookings and completed links');
{
  const before = {
    customers: Number((await one(`select count(*) n from customers`)).n),
    linked: (await q(`select id, line_user_id from customers where line_user_id is not null order by id`)).map((r) => `${r.id}:${r.line_user_id}`).join(','),
    bookings: Number((await one(`select count(*) n from bookings`)).n),
    payments: Number((await one(`select count(*) n from payments`)).n),
  };
  await db.exec(`insert into supabase_migrations.schema_migrations values ('20261014000001') on conflict do nothing`);
  await db.exec(fs.readFileSync(fileURLToPath(new URL('../rollback/20261014000001_customer_line_links_down.sql', import.meta.url)), 'utf8'));
  const after = {
    customers: Number((await one(`select count(*) n from customers`)).n),
    linked: (await q(`select id, line_user_id from customers where line_user_id is not null order by id`)).map((r) => `${r.id}:${r.line_user_id}`).join(','),
    bookings: Number((await one(`select count(*) n from bookings`)).n),
    payments: Number((await one(`select count(*) n from payments`)).n),
  };
  ok(JSON.stringify(before) === JSON.stringify(after), `rollback keeps customers (${after.customers}), completed LINE links, bookings (${after.bookings}), payments (${after.payments})`);
  ok((await one(`select to_regclass('public.customer_link_tokens') t`)).t === null
     && (await q(`select 1 from pg_proc where proname in ('create_customer_link_token','redeem_customer_link_token','preview_customer_link_token','unlink_customer_line','link_token_hash')`)).length === 0,
     'link table and its 5 functions removed');
  ok((await q(`select 1 from supabase_migrations.schema_migrations where version='20261014000001'`)).length === 0, 'migration history row removed so it can be re-pushed');
  await db.exec(fs.readFileSync(path.join(MIG, '20261014000001_customer_line_links.sql'), 'utf8'));
  const cid = (await one(`insert into customers (name, phone) values ('Re-apply test','') returning id`)).id;
  ok(/^[0-9a-f]{64}$/.test((await one(`select create_customer_link_token($1,$2) r`, [cid, STAFF])).r.token), 're-applying the migration after rollback works');
}

console.log('\n29. Stripe Checkout: exact amount, ownership and webhook replay protection');
{
  await setToday('2026-10-11');
  const customer = (await one(`insert into customers (name, identity_verification_status, verified_at)
    values ('Stripe test customer', 'verified', now()) returning id`)).id;
  const booking = (await one(`select create_booking($1,'pickup',$2::jsonb) r`, [customer, JSON.stringify([
    { product_id: P4, rental_start: '2027-03-01', rental_end: '2027-03-03' }
  ])])).r;
  const amountMinor = Math.round(Number(booking.total_due) * 100);
  const checkout = 'cs_test_vela_db_001';
  await q(`insert into stripe_checkout_sessions
    (booking_id, customer_id, stripe_checkout_session_id, amount_minor, currency)
    values ($1,$2,$3,$4,'thb')`, [booking.booking_id, customer, checkout, amountMinor]);

  await expectErr(`select finalize_stripe_checkout('evt_wrong','checkout.session.completed',$1,'pi_wrong',$2,$3,$4,'thb')`,
    [checkout, booking.booking_id, customer, amountMinor + 100], 'VELA_PAYMENT_MISMATCH', 'wrong Stripe amount is refused');
  ok(Number((await one(`select count(*) n from stripe_webhook_events where event_id='evt_wrong'`)).n) === 0,
    'failed amount check rolls back the event receipt so Stripe may retry');

  const first = (await one(`select finalize_stripe_checkout('evt_paid','checkout.session.completed',$1,'pi_paid',$2,$3,$4,'thb') r`,
    [checkout, booking.booking_id, customer, amountMinor])).r;
  const state = await one(`select b.status, b.payment_status, s.status stripe_status
    from bookings b join stripe_checkout_sessions s on s.booking_id=b.id where b.id=$1`, [booking.booking_id]);
  ok(first.ok === true && first.replayed === false && state.status === 'confirmed'
     && state.payment_status === 'paid' && state.stripe_status === 'paid',
    'valid paid event atomically records payment and confirms booking');

  const replay = (await one(`select finalize_stripe_checkout('evt_paid','checkout.session.completed',$1,'pi_paid',$2,$3,$4,'thb') r`,
    [checkout, booking.booking_id, customer, amountMinor])).r;
  ok(replay.replayed === true
     && Number((await one(`select count(*) n from payments where idempotency_key='stripe-checkout:' || $1`, [checkout])).n) === 1,
    'same Stripe event is replay-safe and creates exactly one payment');
  ok(Number((await one(`select count(*) n from notifications where booking_id=$1 and notification_type='payment_confirmed'`, [booking.booking_id])).n) === 1,
    'payment confirmation queues exactly one LINE message');

  await db.exec(`set role anon`);
  await expectErr(`select * from stripe_checkout_sessions`, [], 'permission denied', 'browser cannot read Stripe session records');
  await expectErr(`select finalize_stripe_checkout('evt_browser','x','x','x','${booking.booking_id}','${customer}',1,'thb')`, [], 'permission denied', 'browser cannot finalize Stripe payments');
  await db.exec(`reset role`);
}

console.log('\n30. ID reviewed in LINE: staff permission, audit, and no deposit');
{
  const cid = await customer();
  const statement = `select record_line_identity_review($1,$2)`;
  await expectErr(statement, [cid, STAFF], 'VELA_FORBIDDEN', 'ordinary staff cannot record the review');
  await expectErr(statement, [cid, ADMIN], 'VELA_FORBIDDEN', 'admin without ID-review permission cannot record it');
  await db.exec(`set role authenticated; set request.jwt.claim.sub = '${STAFF}'`);
  await expectErr(statement, [cid, ADMIN_ID], 'permission denied', 'browser cannot call approval function directly');
  await expectErr(`update customers set identity_verification_status = 'verified' where id=$1`,
    [cid], 'VELA_FORBIDDEN', 'staff browser cannot change verification status when editing a customer');
  await expectErr(`insert into customers (name, identity_verification_status) values ('test', 'verified')`,
    [], 'VELA_FORBIDDEN', 'staff browser cannot create a customer with unreviewed verification status');
  const customerProfile = await one(`insert into customers (name, phone) values ('LINE customer', '0812345678') returning identity_verification_status`);
  ok(customerProfile.identity_verification_status === 'not_started', 'staff browser can still create customer profiles');
  await db.exec(`reset request.jwt.claim.sub`);
  await db.exec(`reset role`);
  await q(statement, [cid, ADMIN_ID]);
  await q(statement, [cid, ADMIN_ID]);
  const review = await q(`select v.document_source, v.document_storage_path, v.verified_by, v.status, l.action
    from customer_verifications v join identity_access_log l on v.id=l.verification_id
    where v.customer_id=$1`, [cid]);
  ok(review.length === 1 && review[0].document_source === 'line_review' &&
    review[0].document_storage_path === null && review[0].verified_by === ADMIN_ID &&
    review[0].status === 'verified' && review[0].action === 'approve', 'records one audited approval with no stored ID');
  const booking = (await one(`select create_booking($1,'pickup',$2::jsonb,0,0,'','admin',$3) r`,
    [cid, JSON.stringify([it(P4, '2027-03-10', '2027-03-10')]), ADMIN_ID])).r;
  ok(booking.verification_method === 'verified' && Number(booking.deposit_amount) === 0, 'staff booking after review has no deposit');
  await q(`select revoke_identity_verification($1,$2,'review revoked')`, [cid, ADMIN_ID]);
  ok((await one(`select identity_verification_status s from customers where id=$1`, [cid])).s === 'revoked',
    'LINE review can be revoked with the existing function');
}

console.log('\n31. Optional private identity attachment');
{
  const cid = await customer();
  const cidWithoutPhoto = await customer();
  const docId = 'ab000000-0000-0000-0000-000000000001';
  const laterDocId = 'ab000000-0000-0000-0000-000000000002';
  const record = `select record_line_identity_attachment($1,$2,$3)`;
  const read = `select get_verified_identity_attachment($1,$2) path`;
  await expectErr(record, [cid, docId, STAFF], 'VELA_FORBIDDEN', 'staff cannot attach an identity image');
  await expectErr(read, [cid, ADMIN], 'VELA_FORBIDDEN', 'admin without document permission cannot view an identity image');
  await db.exec('set role authenticated');
  await expectErr(read, [cid, ADMIN_ID], 'permission denied', 'the browser cannot resolve a storage path directly');
  await db.exec('reset role');
  await q(record, [cid, docId, ADMIN_ID]);
  const path = (await one(read, [cid, ADMIN_ID])).path;
  ok(path === `${cid}/${docId}.jpg`, 'authorized view resolves the private JPEG for this customer only');
  const history = await q(`select action::text from identity_access_log where customer_id=$1 order by created_at, id`, [cid]);
  ok(history.map((row) => row.action).join(',') === 'attach_document,approve,view_document', 'attachment, approval and view each create audit events');
  await expectErr(record, [cid, laterDocId, ADMIN_ID], 'VELA_DOCUMENT_EXISTS', 'a repeat upload cannot replace an existing document');
  await q(`select record_line_identity_review($1,$2)`, [cidWithoutPhoto, ADMIN_ID]);
  ok((await one(read, [cidWithoutPhoto, ADMIN_ID])).path === null, 'the existing no-photo approval flow still works');
  await q(record, [cidWithoutPhoto, laterDocId, ADMIN_ID]);
  ok((await one(read, [cidWithoutPhoto, ADMIN_ID])).path === `${cidWithoutPhoto}/${laterDocId}.jpg`, 'an authorized admin can attach an image to an existing reviewed customer');
  await q(`select revoke_identity_verification($1,$2,'revoked test')`, [cid, ADMIN_ID]);
  ok((await one(read, [cid, ADMIN_ID])).path === null, 'a revoked document is no longer shown in the booking form');
}

console.log('\n32. Delivery request and admin quote');
{
  await setToday('2027-04-01');
  const cid = await customer();
  await q(`select record_line_identity_review($1,$2)`, [cid, ADMIN_ID]);
  const savedQuote = `select quote_delivery_request_and_notify($1,$2,$3) id`;
  const checkout = `select create_booking_from_delivery_request($1,$2,$3,$4,$5,$6,$7) r`;
  for (const [method, start, end, fee] of [
    ['messenger', '2027-04-08', '2027-04-09', 85.50], ['parcel', '2027-04-18', '2027-04-19', 0],
  ]) {
    const request = (await one(`insert into delivery_booking_requests (customer_id, product_id, delivery_method, rental_start, rental_end, area)
      values ($1,$2,$3,$4,$5,'Bangkok') returning id, booking_id`, [cid, P2, method, start, end]));
    const params = [request.id, cid, P2, method, start, end, fee];
    ok(request.booking_id === null, `${method}: sending a request does not create or hold a booking`);
    await expectErr(checkout, params, 'VELA_DELIVERY_QUOTE_REQUIRED', `${method}: checkout blocked before the admin enters the fee`);
    await expectErr(savedQuote, [request.id, STAFF, fee], 'VELA_FORBIDDEN', `${method}: only an admin can enter a fee`);
    const old = await one(savedQuote, [request.id, ADMIN_ID, fee + 1]);
    const current = await one(savedQuote, [request.id, ADMIN_ID, fee]);
    ok(old.id !== current.id && (await one(`select status from notifications where id=$1`, [old.id])).status === 'skipped', `${method}: changing the fee supersedes the unsent notification`);
    ok((await one(savedQuote, [request.id, ADMIN_ID, fee])).id === current.id, `${method}: saving the same quote reuses the LINE retry key`);
    const queued = await one(`select customer_id, booking_id, notification_type, payload from notifications where id=$1`, [current.id]);
    ok(queued.customer_id === cid && queued.booking_id === null && queued.notification_type === 'delivery_quote_ready' &&
      queued.payload.delivery_fee === fee && queued.payload.product_code === 'TH-DR-002' && queued.payload.delivery_method === method &&
      queued.payload.rental_start === start && queued.payload.rental_end === end, `${method}: queue is addressed to the requester and contains the exact amount and selection`);
    await expectErr(checkout, [request.id, CB, P2, method, start, end, fee], 'VELA_DELIVERY_QUOTE_REQUIRED', `${method}: the quote cannot be used by another customer`);
    await expectErr(checkout, [...params.slice(0, 6), fee + 1], 'VELA_DELIVERY_QUOTE_REQUIRED', `${method}: checkout rejects stale or changed fees`);
    const result = (await one(checkout, params)).r;
    const made = await one(`select delivery_fee, deposit_amount, total_due, rental_fee from bookings where id=$1`, [result.booking_id]);
    ok(Number(made.delivery_fee) === fee && Number(made.deposit_amount) === 0 && Number(made.total_due) === Number(made.rental_fee) + fee,
      `${method}: the real fee is charged, including free delivery, without a deposit after ID approval`);
    ok((await one(checkout, params)).r.existing_booking_id === result.booking_id, `${method}: returning to checkout reuses the booking`);
    await expectErr(savedQuote, [request.id, ADMIN_ID, fee + 1], 'VELA_INVALID_STATE', `${method}: fee cannot change after checkout starts`);
  }
  await db.exec('set role authenticated');
  await expectErr('select * from delivery_booking_requests', [], 'permission denied', 'customer requests are not directly readable by the browser');
  await db.exec('reset role');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
