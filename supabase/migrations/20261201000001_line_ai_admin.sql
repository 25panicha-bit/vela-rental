-- AI admin conversation memory for LINE OA.
-- Contains LINE user IDs and chat text, so access is service-role only.

create table if not exists public.line_webhook_events (
  webhook_event_id text primary key,
  event_type text not null,
  line_user_id text not null,
  status text not null default 'processing' check (status in ('processing', 'completed', 'failed', 'skipped')),
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.line_chat_sessions (
  line_user_id text primary key,
  mode text not null default 'ai' check (mode in ('ai', 'human')),
  handoff_reason text,
  paused_until timestamptz,
  last_customer_message_at timestamptz,
  last_ai_reply_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.line_chat_messages (
  id bigint generated always as identity primary key,
  line_user_id text not null references public.line_chat_sessions(line_user_id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  message_type text not null check (message_type in ('text', 'image')),
  text text not null,
  line_message_id text unique,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists line_chat_messages_user_created_idx
  on public.line_chat_messages (line_user_id, created_at desc);

alter table public.line_webhook_events enable row level security;
alter table public.line_chat_sessions enable row level security;
alter table public.line_chat_messages enable row level security;

revoke all on public.line_webhook_events from anon, authenticated;
revoke all on public.line_chat_sessions from anon, authenticated;
revoke all on public.line_chat_messages from anon, authenticated;
grant all on public.line_webhook_events to service_role;
grant all on public.line_chat_sessions to service_role;
grant all on public.line_chat_messages to service_role;
grant usage, select on sequence public.line_chat_messages_id_seq to service_role;
