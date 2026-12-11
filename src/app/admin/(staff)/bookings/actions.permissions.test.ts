// เรียก Server Action ตรง ๆ (ข้ามหน้าจอ) ในฐานะพนักงานทั่วไป vs แอดมิน
// เปลี่ยนเฉพาะส่วน "ใครล็อกอิน" และ "ฐานข้อมูล" เป็นของจำลอง — ไม่แตะฐานข้อมูลจริง
// รัน: npm run test:unit
import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

type Role = "staff" | "admin";
let currentRole: Role = "staff";
let canViewIdentity = false;
let signedOut = false;
const STAFF_ID = "a0000000-0000-0000-0000-000000000001";
const BOOKING = "b0000000-0000-0000-0000-000000000001";
const rpcCalls: string[] = [];
const rpcArgs: Record<string, unknown>[] = [];
const deliveryNotifications: string[] = [];
let deliverySent = true;
let adminClientCreated = 0;
let migrationApplied = true; // false = ฐานข้อมูลจริงยังไม่มีฟังก์ชันคืนเงินชุดใหม่
let replay = false;
const downloadedPaths: string[] = [];
const uploadedPaths: string[] = [];
const PAYMENT = "d0000000-0000-0000-0000-000000000002";
const TEST_SLIP_OBJECT = `${BOOKING}/${PAYMENT}.jpg`;
let slipReference: string | null = null;
const TEST_DOCUMENT_PATH = "c0000000-0000-0000-0000-000000000001/test.jpg";
const REFUND_FNS = new Set(["record_refund", "refund_deposit", "apply_deposit_to_charge", "release_deposit_hold", "booking_money_summary"]);

// ฐานข้อมูลจำลอง: ใบจองค้างชำระ ฿1,490 ยังไม่มีการรับเงิน
function fakeDb() {
  const result = (table: string) => {
    if (table === "bookings") {
      return {
        data: {
          id: BOOKING,
          booking_number: "VELA-2610-001",
          customer_id: "c0000000-0000-0000-0000-000000000001",
          status: "pending_payment",
          payment_status: "unpaid",
          payment_deadline: new Date(Date.now() + 3600e3).toISOString(),
          total_due: 1490,
        },
        error: null,
      };
    }
    return { data: [], error: null };
  };
  const chain = (table: string): Record<string, unknown> => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "neq", "in", "or", "order", "limit", "gte"]) q[m] = () => q;
    q.maybeSingle = async () => table === "payments"
      ? { data: { id: PAYMENT, booking_id: BOOKING, slip_image_path: slipReference }, error: null }
      : result(table);
    q.single = async () => result(table);
    q.then = (resolve: (v: unknown) => unknown) => resolve(result(table));
    return q;
  };
  return {
    from: (table: string) => chain(table),
    storage: { from: (bucket: string) => ({
      download: async (path: string) => {
        assert.equal(bucket, path === TEST_DOCUMENT_PATH ? "identity-documents" : "admin-payment-slips");
        downloadedPaths.push(path);
        return { data: new Blob(["mock JPEG"], { type: "image/jpeg" }), error: null };
      },
      upload: async (path: string, bytes: Buffer) => {
        assert.equal(bucket, "admin-payment-slips");
        assert.equal(bytes.subarray(0, 2).toString("hex"), "ffd8");
        uploadedPaths.push(path);
        return { error: null };
      },
    }) },
    rpc: async (fn: string, args: Record<string, unknown> = {}) => {
      rpcCalls.push(fn);
      rpcArgs.push(args);
      if (!migrationApplied && REFUND_FNS.has(fn)) {
        return { data: null, error: { code: "PGRST202", message: `Could not find the function public.${fn}` } };
      }
      if (fn === "record_refund" || fn === "refund_deposit") {
        return { data: { payment_id: "p1", amount: args.p_amount, replayed: replay }, error: null };
      }
      if (fn === "apply_deposit_to_charge") {
        return { data: { transaction_id: "t1", amount: args.p_amount, replayed: replay }, error: null };
      }
      if (fn === "get_verified_identity_attachment") return { data: TEST_DOCUMENT_PATH, error: null };
      return { data: fn === "record_staff_booking_payment" || fn === "quote_delivery_request_and_notify" ? PAYMENT : null, error: null };
    },
  };
}

mock.module("@/lib/auth/staff", {
  namedExports: {
    getStaffSession: async () => signedOut ? { status: "signed_out" } : {
      status: "staff", staff: { userId: STAFF_ID, role: currentRole, canViewIdentityDocuments: canViewIdentity },
    },
    requireStaff: async () => ({
      userId: STAFF_ID,
      email: "x@example.com",
      displayName: currentRole,
      role: currentRole,
      canViewIdentityDocuments: canViewIdentity,
      canAdjustMembershipTier: false,
    }),
  },
});
mock.module("@/lib/supabase/admin", {
  namedExports: {
    createSupabaseAdminClient: () => {
      adminClientCreated++;
      return fakeDb();
    },
  },
});
mock.module("@/lib/supabase/server", { namedExports: { createSupabaseServerClient: async () => fakeDb() } });
mock.module("next/cache", { namedExports: { refresh: () => {} } });
mock.module("next/navigation", { namedExports: { redirect: (destination: string) => { throw new Error(destination); } } });
mock.module("@/lib/line/delivery-quote-notification", { namedExports: {
  sendDeliveryQuoteNotification: async (_db: unknown, id: string) => { deliveryNotifications.push(id); return deliverySent; },
} });

const actions = await import("./actions.ts");
const identityDocumentRoute = await import("../../../api/admin/customers/[id]/identity-document/route.ts");
const paymentSlipRoute = await import("../../../api/admin/payments/[id]/slip/route.ts");

beforeEach(() => {
  rpcCalls.length = 0;
  rpcArgs.length = 0;
  deliveryNotifications.length = 0;
  deliverySent = true;
  adminClientCreated = 0;
  migrationApplied = true;
  replay = false;
  canViewIdentity = false;
  signedOut = false;
  downloadedPaths.length = 0;
  uploadedPaths.length = 0;
  slipReference = null;
});

test("LINE ID review requires an authorized admin and explicit review confirmation", async () => {
  const customer = "c0000000-0000-0000-0000-000000000001";
  currentRole = "staff";
  assert.equal((await actions.recordLineIdentityReviewAction(customer, true)).ok, false);
  currentRole = "admin";
  assert.equal((await actions.recordLineIdentityReviewAction(customer, true)).ok, false);
  canViewIdentity = true;
  assert.equal((await actions.recordLineIdentityReviewAction(customer, false)).ok, false);
  assert.equal(adminClientCreated, 0);
  assert.equal((await actions.recordLineIdentityReviewAction(customer, true)).ok, true);
  assert.deepEqual(rpcCalls, ["record_line_identity_review"]);
});

test("ID upload and attachment status are restricted before storage or database access", async () => {
  const customer = "c0000000-0000-0000-0000-000000000001";
  const attachment = new FormData();
  attachment.append("document", new File(["synthetic"], "sample.jpg", { type: "image/jpeg" }));
  currentRole = "admin";
  assert.equal((await actions.recordLineIdentityReviewAction(customer, true, attachment)).ok, false);
  assert.equal((await actions.identityAttachmentStateAction(customer)).ok, false);
  currentRole = "staff";
  canViewIdentity = true;
  assert.equal((await actions.recordLineIdentityReviewAction(customer, true, attachment)).ok, false);
  assert.equal((await actions.identityAttachmentStateAction(customer)).ok, false);
  assert.equal(adminClientCreated, 0);
  assert.deepEqual(rpcCalls, []);
});

test("ID view checks permissions before resolving a private file and serves it without caching", async () => {
  const ctx = { params: Promise.resolve({ id: "c0000000-0000-0000-0000-000000000001" }) };
  const view = () => identityDocumentRoute.GET(new Request("https://example.com"), ctx);
  signedOut = true;
  assert.equal((await view()).status, 401);
  signedOut = false;
  currentRole = "admin";
  assert.equal((await view()).status, 403);
  assert.equal(adminClientCreated, 0);
  canViewIdentity = true;
  const response = await view();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control") ?? "", /private.*no-store/);
  assert.equal(response.headers.get("content-type"), "image/jpeg");
  assert.deepEqual(rpcCalls, ["get_verified_identity_attachment"]);
  assert.deepEqual(downloadedPaths, [TEST_DOCUMENT_PATH]);
});

test("staff calling recordPayment / extend / cancel directly is refused before touching the database", async () => {
  currentRole = "staff";
  const pay = await actions.recordPaymentAction(BOOKING, "1490", true);
  const ext = await actions.extendDeadlineAction(BOOKING, new Date(Date.now() + 3 * 3600e3).toISOString());
  const cancel = await actions.cancelBookingAction(BOOKING, "test");
  for (const r of [pay, ext, cancel]) {
    assert.equal(r.ok, false);
    assert.match(r.message, /เฉพาะแอดมิน/);
  }
  assert.equal(adminClientCreated, 0, "no privileged database client was created");
  assert.deepEqual(rpcCalls, [], "no database function was called");
});

test("staff cannot quote delivery; an admin must enter an explicit amount, including zero", async () => {
  const form = new FormData();
  form.set("requestId", BOOKING);
  currentRole = "staff";
  await assert.rejects(actions.quoteDeliveryRequestAction(form), /shipping=forbidden/);
  currentRole = "admin";
  await assert.rejects(actions.quoteDeliveryRequestAction(form), /shipping=invalid/);
  assert.equal(adminClientCreated, 0);
  assert.deepEqual(deliveryNotifications, []);
  form.set("fee", "0");
  await assert.rejects(actions.quoteDeliveryRequestAction(form), /shipping=sent/);
  assert.deepEqual(rpcCalls, ["quote_delivery_request_and_notify"]);
  assert.deepEqual(deliveryNotifications, [PAYMENT]);
  assert.deepEqual(rpcArgs[0], { p_request_id: BOOKING, p_staff_id: STAFF_ID, p_fee: 0 });
  deliverySent = false;
  await assert.rejects(actions.quoteDeliveryRequestAction(form), /shipping=saved/);
});

test("admin can record payment without an attachment, extend and cancel", async () => {
  currentRole = "admin";
  const pay = await actions.recordPaymentAction(BOOKING, "1490", true);
  assert.equal(pay.ok, true, pay.message);
  assert.deepEqual(rpcCalls, ["record_staff_booking_payment"]);
  assert.equal(rpcArgs[0].p_slip_id, undefined);
  assert.deepEqual(uploadedPaths, []);

  rpcCalls.length = 0;
  const ext = await actions.extendDeadlineAction(BOOKING, new Date(Date.now() + 3 * 3600e3).toISOString());
  assert.equal(ext.ok, true, ext.message);
  assert.deepEqual(rpcCalls, ["extend_payment_deadline"]);

  rpcCalls.length = 0;
  const cancel = await actions.cancelBookingAction(BOOKING, "customer changed plans");
  assert.equal(cancel.ok, true, cancel.message);
  assert.deepEqual(rpcCalls, ["cancel_booking"]);
});

test("authorized admin can attach a valid image and invalid images never change a payment", async () => {
  currentRole = "admin";
  const invalid = new FormData();
  invalid.append("slip", new File(["fake PNG"], "fake.png", { type: "image/png" }));
  assert.equal((await actions.recordPaymentAction(BOOKING, "1490", true, invalid, 0)).ok, false);
  assert.deepEqual(rpcCalls, []);
  assert.deepEqual(uploadedPaths, []);

  const sharp = (await import("sharp")).default;
  const png = await sharp({ create: { width: 500, height: 700, channels: 3, background: "white" } }).png().toBuffer();
  const form = new FormData();
  form.append("slip", new File([new Uint8Array(png)], "test.png", { type: "image/png" }));
  const result = await actions.recordPaymentAction(BOOKING, "100", true, form, 0);
  assert.equal(result.ok, true, result.message);
  assert.deepEqual(rpcCalls, ["record_staff_booking_payment"]);
  assert.deepEqual(uploadedPaths, [`${BOOKING}/${rpcArgs[0].p_slip_id}.jpg`]);
});

test("payment slips require an admin and the correct booking reference", async () => {
  const view = () => paymentSlipRoute.GET(new Request("https://example.com"), { params: Promise.resolve({ id: PAYMENT }) });
  slipReference = `admin-payment-slips/${TEST_SLIP_OBJECT}`;
  signedOut = true;
  assert.equal((await view()).status, 401);
  signedOut = false;
  currentRole = "staff";
  assert.equal((await view()).status, 403);
  assert.equal(adminClientCreated, 0);
  currentRole = "admin";
  assert.equal((await view()).status, 200);
  assert.match((await view()).headers.get("cache-control") ?? "", /private.*no-store/);
  slipReference = `admin-payment-slips/${STAFF_ID}/${PAYMENT}.jpg`;
  assert.equal((await view()).status, 404);
  assert.deepEqual(downloadedPaths, [TEST_SLIP_OBJECT, TEST_SLIP_OBJECT]);
});

test("admin still cannot record without bank verification or with an overpayment", async () => {
  currentRole = "admin";
  const noCheck = await actions.recordPaymentAction(BOOKING, "1490", false);
  assert.equal(noCheck.ok, false);
  assert.match(noCheck.message, /ตรวจเงินเข้าบัญชี/);
  const over = await actions.recordPaymentAction(BOOKING, "1500", true);
  assert.equal(over.ok, false);
  assert.match(over.message, /เกิน/);
  assert.deepEqual(rpcCalls, [], "nothing written for refused payments");
});

test("staff can still create bookings: the create action is not admin-gated", async () => {
  currentRole = "staff";
  // ข้อมูลไม่ครบ → ถูกปฏิเสธด้วยเหตุผลข้อมูล ไม่ใช่เหตุผลสิทธิ์
  const r = await actions.createBookingAction({ customerId: "x" });
  assert.equal(r.ok, false);
  assert.doesNotMatch(r.ok ? "" : r.message, /เฉพาะแอดมิน/);
});

// ---------------------------------------------------------------------
// Refunds
// ---------------------------------------------------------------------
const KEY = "d0000000-0000-4000-8000-000000000001";
const refund = { amount: "400", reference: "KBANK-111", idempotencyKey: KEY, note: "", transferred: true };
const deduct = { amount: "150", chargeType: "damage", reason: "stain", idempotencyKey: KEY };

test("staff calling any refund / deposit action directly is refused before touching the database", async () => {
  currentRole = "staff";
  const results = [
    await actions.recordRentRefundAction(BOOKING, refund),
    await actions.refundDepositAction(BOOKING, refund),
    await actions.applyDepositAction(BOOKING, deduct),
    await actions.holdDepositAction(BOOKING, "checking damage"),
    await actions.releaseDepositHoldAction(BOOKING, "checked"),
  ];
  for (const r of results) {
    assert.equal(r.ok, false);
    assert.match(r.message, /เฉพาะแอดมิน/);
  }
  assert.equal(adminClientCreated, 0, "no privileged database client was created");
  assert.deepEqual(rpcCalls, []);
});

test("admin refund calls the duplicate-safe database functions with reference + key, and says LINE was not sent", async () => {
  currentRole = "admin";
  const b = await actions.recordRentRefundAction(BOOKING, refund);
  assert.equal(b.ok, true, b.message);
  assert.match(b.message, /KBANK-111/);
  assert.match(b.message, /LINE ยังไม่ได้ส่งจริง/);
  const a = await actions.refundDepositAction(BOOKING, refund);
  assert.equal(a.ok, true, a.message);
  const d = await actions.applyDepositAction(BOOKING, deduct);
  assert.equal(d.ok, true, d.message);
  assert.deepEqual(rpcCalls, ["record_refund", "refund_deposit", "apply_deposit_to_charge"]);
});

test("replayed request (same key) is reported as already recorded, not as a new refund", async () => {
  currentRole = "admin";
  replay = true;
  const r = await actions.recordRentRefundAction(BOOKING, refund);
  assert.equal(r.ok, true);
  assert.match(r.message, /บันทึกไว้แล้วก่อนหน้า — ไม่ได้บันทึกซ้ำ/);
  assert.doesNotMatch(r.message, /LINE/);
});

test("admin refund without confirming the transfer, without reference, or with a bad key writes nothing", async () => {
  currentRole = "admin";
  for (const input of [
    { ...refund, transferred: false },
    { ...refund, reference: "" },
    { ...refund, idempotencyKey: "abc" },
    { ...refund, amount: "0" },
  ]) {
    const r = await actions.recordRentRefundAction(BOOKING, input);
    assert.equal(r.ok, false);
  }
  assert.deepEqual(rpcCalls, []);
});

test("database not migrated yet → refund refused clearly, nothing claimed as saved, hold not touched", async () => {
  currentRole = "admin";
  migrationApplied = false;
  for (const r of [
    await actions.recordRentRefundAction(BOOKING, refund),
    await actions.refundDepositAction(BOOKING, refund),
    await actions.applyDepositAction(BOOKING, deduct),
    await actions.releaseDepositHoldAction(BOOKING, "checked"),
    await actions.holdDepositAction(BOOKING, "checking"),
  ]) {
    assert.equal(r.ok, false);
    assert.match(r.message, /รออนุมัติ/);
  }
  assert.ok(!rpcCalls.includes("hold_deposit"), "old hold function not called while the new set is missing");
});
