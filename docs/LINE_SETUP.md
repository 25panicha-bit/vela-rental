# LINE OA setup (Vela Wardrobe)

Status: **code prepared and simulation-tested only. LINE is NOT connected.** Nothing has been created, changed or sent on the real LINE account.

Facts confirmed by the owner (read-only check, 2026-10-13):
- LINE Official Account: **Velabkk**, Basic ID **@281srklq**.
- Messaging API: **Disabled** (the owner is getting approval to enable it).

Official docs used: [Verify webhook signature](https://developers.line.biz/en/docs/messaging-api/verify-webhook-signature/), [Retry failed API requests](https://developers.line.biz/en/docs/messaging-api/retrying-api-request/), [Receive messages (webhook)](https://developers.line.biz/en/docs/messaging-api/receiving-messages/), [Messaging API reference: push message](https://developers.line.biz/en/reference/messaging-api/#send-push-message), [Get user IDs](https://developers.line.biz/en/docs/messaging-api/getting-user-ids/), [Channel access tokens](https://developers.line.biz/en/docs/basics/channel-access-token/), [Verify ID token](https://developers.line.biz/en/docs/line-login/verify-id-token/).

## Two separate channels (same provider)

| | Messaging API channel | LINE Login channel |
|---|---|---|
| Purpose | Webhook from the OA + push notifications to customers | Customer signs in, so we learn their verified LINE user ID |
| Created by | Enabling Messaging API on the OA Velabkk (OA Manager → Settings → Messaging API) | LINE Developers Console → same provider → new LINE Login channel |
| Values the app needs | Channel secret, channel access token | Channel ID (the channel secret is only needed if we verify HS256 tokens ourselves; we use LINE's verify endpoint) |
| Env names | `LINE_MESSAGING_CHANNEL_SECRET`, `LINE_MESSAGING_CHANNEL_ACCESS_TOKEN` | `LINE_LOGIN_CHANNEL_ID` |
| URL to register | Webhook URL `https://<domain>/api/line/webhook` | Callback URL `https://<domain>/<login callback path>` (to be built) |

**Both channels must be under the same provider.** LINE user IDs are per provider, so if they differ, the ID from login won't match the ID the OA sends to.

Customers are linked only by a verified user ID: from a LINE Login ID token verified on the server (`src/lib/line/login.ts`), or from a signature-checked webhook. **Never by LINE display name.**

## What is still needed (owner's decisions and actions)

1. Enable the Messaging API on Velabkk, choosing or creating a provider. Tell me which provider; don't paste any keys.
2. Choose the access token type. A long-lived token is simplest. A v2.1 token (up to 30 days) is more secure but needs automatic reissue, which isn't built yet.
3. Put the secrets in `.env.local` locally and in the hosting provider's env settings. **Never in chat.**
4. A public **HTTPS** domain for the webhook. LINE can't reach `localhost`, so this needs a deployment, which would publish the site and needs separate approval.
5. Webhook settings in the console: Use webhook ON, Webhook redelivery (optional), then press Verify. That changes a real setting, so it needs approval.
6. Create the LINE Login channel and set its callback URL.
7. A scheduler to call `POST /api/line/dispatch` with `Authorization: Bearer $LINE_DISPATCH_SECRET`, such as Vercel Cron or pg_cron + pg_net.
8. Only after real tests pass: set `LINE_MESSAGING_SENDING_ENABLED=true`.

## Code map

- `src/lib/line/config.ts`: reads env (server-only). Sending is off unless the setting is exactly `"true"`.
- `src/lib/line/signature.ts`: HMAC-SHA256 over the raw body with the channel secret, base64, compared in constant time.
- `src/lib/line/webhook.ts` + `src/app/api/line/webhook/route.ts`: verifies the signature first and replies 2xx quickly. It takes no action on events yet. It logs event types only, never user IDs or message text.
- `src/lib/line/client.ts`: push message with `X-Line-Retry-Key`. 409 counts as already sent; 5xx/429/network errors are retried with the same key; other 4xx aren't retried.
- `src/lib/line/dispatcher.ts` + `supabase-store.ts` + `src/app/api/line/dispatch/route.ts`: drains the existing `notifications` queue. The retry key is the notification ID. Only notifications under 23 hours old are sent, because retry keys last 24 hours. Rows move queued→sent conditionally. Unlinked customers and disabled templates become `skipped` with a reason.
- `src/lib/line/messages.ts`: Thai default texts, overridable per type in `notification_templates.template` using `{key}` placeholders.
- `src/lib/line/login.ts`: LINE Login ID token verification (iss / aud / exp / nonce / sub).
- Tests: `src/lib/line/line.test.ts`, all simulated (fake fetch, fake queue).

## Known limits / possible later DB changes (need approval)

- The queue has no attempt counter or "sending" lease. Retries are safe thanks to the retry key, but a permanently failing 5xx would retry until the 23-hour cut-off. An `attempts` / `next_attempt_at` migration would improve this.
- Acting on webhook events with side effects (auto-replies, saving follows) needs a `webhookEventId` dedupe table.
- An HTTP 200 from LINE doesn't prove the customer saw the message (for example, if they blocked the OA). "sent" means LINE accepted it.
- Push messages count toward the OA's monthly message quota. A 429 stops the run.

## AI admin for incoming chats (prepared 2026-12-01)

The webhook passes direct user text, recent conversation context, and matching active catalog entries to the generative assistant. It deduplicates LINE redeliveries and pauses automation for 12 hours when a picture, payment, refund, complaint, discount, damage, or other risky case needs a human.

Safety defaults:
- Regular AI replies require `LINE_AI_REPLY_ENABLED=true`. Booking notifications have their own `LINE_MESSAGING_SENDING_ENABLED` switch.
- A test deployment can set `LINE_AI_TEST_CODE_SHA256` to the SHA-256 of a random 32-character hexadecimal code. While regular replies are off, only signed LINE messages beginning with `VELA-TEST <code> <question>` can receive a reply. The prefix is removed before saving the question or sending it to OpenAI. Remove the test setting after validation.
- The model may explain products from database facts but may not invent availability, payment status, prices, or booking confirmation.
- LINE photos and messages about ID cards or payment evidence bypass AI, and staff review them in LINE. Back-office ID attachments are held in private storage available to authorized staff.
- OpenAI requests use `store: false`; recent LINE chat text remains in the service-role-only chat tables.
- Group and standby events are ignored. Only direct user text/image events are processed.

Required before production:
1. Apply `supabase/migrations/20261201000001_line_ai_admin.sql`.
2. Add `OPENAI_API_KEY` and `LINE_AI_MODEL` to Vercel without pasting the key into chat.
3. Deploy with `LINE_AI_REPLY_ENABLED=false` and the test setting. Verify the signed webhook and run a test using synthetic data before routing the OA to the new deployment.
4. Send a test question from a test LINE account. If OpenAI returns HTTP 429, check the logged category to distinguish credits/quota from rate limits.
5. Remove the test setting before enabling regular replies, and verify overlap with the OA's built-in auto-reply rules.

## LINE Login (customer sign-in and linking): code prepared, not yet connected

Under provider **Pani**, the same provider as the Messaging API channel of Velabkk (Channel ID 2011985683).

**Flow:**
- `/auth/line/start` → LINE authorize (`openid profile`, PKCE S256, `bot_prompt=aggressive`).
- `/auth/line/callback`:
  1. Checks `state` before touching the code.
  2. Exchanges the code on the server.
  3. Verifies the ID token with LINE, checking iss, aud, exp, nonce and sub.
- **Customer session:** the signed httpOnly cookie `vela_customer` (14 days), separate from staff Supabase sessions. The login-flow and pending-link cookies last 10 minutes.
- **First login without a link:** creates a new customer via `upsert_line_customer` (matched only by user ID).
- **Existing customers:** staff create a one-time link on the booking page (`/link?token=…`).
  - Valid for 24 hours, single use, and a new link cancels the old one.
  - The customer logs in, then confirms. If the shop has their phone number, they must also enter its last 4 digits (5 wrong attempts locks the link).
  - **No automatic merge by name or phone.**
- Migration `20261014000001_customer_line_links.sql` is **not pushed**. Until it is, link pages show "ยังไม่เปิดใช้งาน".

Env: `LINE_LOGIN_CHANNEL_ID`, `LINE_LOGIN_CHANNEL_SECRET`, `LINE_LOGIN_REDIRECT_URI` (must equal the registered Callback URL), and `CUSTOMER_SESSION_SECRET` (already generated locally).
