-- 01/12/2026: Quỹ ← biến động số dư ngân hàng (Techcombank báo qua Zalo OA).
-- Ghi bởi bộ nghe Zalo của Văn phòng AI (ai-office/runner/zalo.mjs + bankmsg.mjs) trên máy Windows.
-- App QWS (trang Quỹ → "Giao dịch ngân hàng chờ xếp") đọc + đánh dấu đã xếp. CHỈ chủ tài khoản đọc/ghi (RLS owner_id).
-- Không lưu số tài khoản đầy đủ: chỉ 4 số cuối (account_tail). Chỉ TẠO bảng mới, không đụng bảng cũ.

create table if not exists public.qws_bank_tx (
  id bigint generated always as identity primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  msg_id text not null,                       -- id tin Zalo (chống ghi trùng)
  bank text not null default 'TCB',
  account_tail text,                          -- 4 số cuối tài khoản
  amount bigint,                              -- đồng: + tiền vào, − tiền ra (null = chưa đọc được, xem raw)
  balance bigint,                             -- số dư sau giao dịch
  content text,                               -- nội dung chuyển khoản
  sender_name text,
  sent_at timestamptz not null,
  raw jsonb,                                  -- bản gốc tin (đã che số TK) để sửa cách đọc khi ngân hàng đổi mẫu
  status text not null default 'new' check (status in ('new', 'done', 'skip')),
  fund_tx_id text,                            -- giao dịch quỹ đã tạo / gắn
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  unique (owner_id, msg_id)
);
create index if not exists qws_bank_tx_owner_time on public.qws_bank_tx(owner_id, sent_at desc);

alter table public.qws_bank_tx enable row level security;
drop policy if exists qws_bank_tx_own on public.qws_bank_tx;
create policy qws_bank_tx_own on public.qws_bank_tx for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
grant select, insert, update, delete on public.qws_bank_tx to authenticated;

-- Danh mục tài khoản / quỹ nhóm ngân hàng (tên hiển thị, loại, số dư ban đầu khi chưa có tin báo). Dữ liệu điền trên Supabase, KHÔNG để trong repo.
create table if not exists public.qws_bank_accounts (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tail text not null,                         -- 4 số cuối
  bank text not null default 'TCB',
  name text,
  kind text not null default 'main' check (kind in ('main', 'group', 'member')), -- TK thanh toán / quỹ nhóm sếp quản lý / quỹ nhóm sếp là thành viên (không nhận biến động)
  opening_balance bigint,
  opening_at timestamptz,
  sort int not null default 0,
  hidden boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (owner_id, tail)
);
alter table public.qws_bank_accounts enable row level security;
drop policy if exists qws_bank_accounts_own on public.qws_bank_accounts;
create policy qws_bank_accounts_own on public.qws_bank_accounts for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
grant select, insert, update, delete on public.qws_bank_accounts to authenticated;

-- Danh mục chi / ghi chú sếp gắn cho từng giao dịch
alter table public.qws_bank_tx add column if not exists cat text;
alter table public.qws_bank_tx add column if not exists note text;
