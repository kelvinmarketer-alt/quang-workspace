# Bật module Quảng cáo (Meta Ads) cho Quang Workspace

Frontend (`/quang-cao`, `src/pages/Ads.jsx`) đã có sẵn. Cần làm 3 bước trên **Supabase dashboard**
(project `dbfffwtnxhytcoczhxhf`) vì MCP chỉ đọc.

## 1. Deploy function `qws-meta-ads`

Edge Functions → **Deploy a new function** → tên `qws-meta-ads` → dán code `supabase/functions/qws-meta-ads/index.ts` → Deploy.
Sau khi deploy: vào function → **Details / Settings** → **TẮT "Verify JWT"** (function tự kiểm tra đăng nhập chủ + cron key).

## 2. (Tuỳ chọn) Secrets — Edge Functions → Secrets

| Tên | Giá trị |
|---|---|
| `TELEGRAM_TOKEN`, `TELEGRAM_CHAT_ID` | *(tuỳ chọn)* muốn nhận cảnh báo qua Telegram |

`OWNER_EMAIL` đã có từ module Coin. Cảnh báo luôn đẩy **Web Push** về app; Telegram chỉ gửi khi có 2 secret trên.

## 3. Bảng tài khoản/token + chống trùng cảnh báo + lịch chạy — SQL Editor → Run

```sql
-- TKQC + token (thêm/sửa trong app: Cài đặt → Quảng cáo). Không policy = chỉ service role (edge fn) đọc được token.
create table if not exists public.qws_ads_accounts (
  id text primary key,                 -- ID tài khoản QC (không có act_)
  name text not null,
  brand text,
  grp text not null default 'conv' check (grp in ('conv', 'brand')),
  services boolean not null default false,
  token text not null,
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.qws_ads_accounts enable row level security;

-- Bảng nhớ cảnh báo đã gửi (mỗi loại 1 lần/ngày). Không policy = chỉ service role đọc/ghi.
create table if not exists public.qws_ads_alerts (
  key text primary key,
  sent_at timestamptz not null default now()
);
alter table public.qws_ads_alerts enable row level security;

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Khoá bí mật cho cron (tự sinh ngẫu nhiên, cất trong Vault)
select vault.create_secret(encode(gen_random_bytes(24), 'hex'), 'qws_ads_cron_key')
where not exists (select 1 from vault.secrets where name = 'qws_ads_cron_key');

-- Soát số HÔM NAY 15 phút/lần, 7h00–22h45 giờ VN (00–15 UTC)
select cron.schedule('qws-ads-watch', '*/15 0-15 * * *', $$
  select net.http_post(
    url := 'https://dbfffwtnxhytcoczhxhf.supabase.co/functions/v1/qws-meta-ads',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-key', (select decrypted_secret from vault.decrypted_secrets where name = 'qws_ads_cron_key')),
    body := '{"mode":"watch"}'::jsonb,
    timeout_milliseconds := 60000);
$$);

-- Tóm tắt HÔM QUA lúc 6h00 sáng VN (23 UTC)
select cron.schedule('qws-ads-daily', '0 23 * * *', $$
  select net.http_post(
    url := 'https://dbfffwtnxhytcoczhxhf.supabase.co/functions/v1/qws-meta-ads',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-key', (select decrypted_secret from vault.decrypted_secrets where name = 'qws_ads_cron_key')),
    body := '{"mode":"daily"}'::jsonb,
    timeout_milliseconds := 60000);
$$);

-- Function so khớp khoá cron với Vault (chỉ service role gọi được) → không cần secret CRON_KEY
create or replace function public.qws_ads_check_cron_key(k text) returns boolean
language sql security definer set search_path = public, vault as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'qws_ads_cron_key' and decrypted_secret = k);
$$;
revoke all on function public.qws_ads_check_cron_key(text) from public, anon, authenticated;
grant execute on function public.qws_ads_check_cron_key(text) to service_role;
```

## Cảnh báo tự động

(Sếp chốt 21/11/2026: chỉ báo biến động chi phí cho 1 kết quả — KHÔNG báo CPM, CPC, tần suất.)
- **Facebook — chi phí / tin nhắn** và **chi phí / lead**: hôm nay cao hơn 30% so với TB 7 ngày và đã có ≥5 kết quả hoặc đã chi ≥5 lần giá TB (tiền tách theo chiến dịch: chiến dịch ra tin nhắn chỉ chia cho tin nhắn, ra lead chỉ chia cho lead) · hoặc đã chi ≥100k mà chưa có tin nhắn / lead nào.
- **Facebook — chi phí / SĐT**: hôm qua cao hơn 30% so với TB các ngày trước đó trong 7 ngày (SĐT khách để lại do Pancake gắn theo quảng cáo, máy chính đồng bộ về) · soát mỗi giờ, cần nền ≥ 3 SĐT.
- **Google — chi phí / chuyển đổi**: HÔM QUA cao hơn 30% so với 7 ngày trước đó, có ≥3 chuyển đổi hoặc chi ≥3 lần giá TB (Google ghi chuyển đổi trễ nhiều giờ nên không chấm giá trong ngày) · hoặc hôm nay tiêu ≥100k và ≥5 lần giá TB mà 0 chuyển đổi.
- **Mọi tài khoản**: tài khoản bị khoá / Google không ở trạng thái ENABLED · quảng cáo bị từ chối/hạn chế · đã tiêu >90% giới hạn chi tiêu
  · **số dư còn < 2 ngày chạy** hoặc **hết tiền** · Facebook: giới hạn chi tiêu còn < 3 ngày chạy · Google: ngân sách tài khoản còn < 10% và < 7 ngày chạy, script ngừng đẩy >3 giờ.
- Từ 21/11/2026 sếp CHỈ nhận cảnh báo QC từ QWS (văn phòng AI đã tắt chuông/push cảnh báo QC).
- Số dư: Google có "ngân sách tài khoản" thì tự đọc; TK nạp trước (Google/Meta) thì nhập **Số dư hiện tại** + **Vừa nạp thêm** trong thẻ tài khoản (mục Quảng cáo) — app tự trừ chi phí.

## 3b. Bảng Google Ads — SQL Editor → Run

```sql
-- GOOGLE ADS: số liệu do Google Ads Script đẩy về mỗi giờ. Không policy = chỉ service role (edge fn).
create table if not exists public.qws_ads_kv (
  k text primary key,
  v text not null,
  updated_at timestamptz not null default now()
);
alter table public.qws_ads_kv enable row level security;

create table if not exists public.qws_gads_accounts (
  customer_id text primary key,          -- 10 số, không gạch
  name text not null,                    -- tên hiển thị (sửa trong app)
  name_meta text,                        -- tên trên Google Ads
  currency text default 'VND',
  grp text not null default 'conv' check (grp in ('conv', 'brand')),
  active boolean not null default true,
  policy_issues int not null default 0,
  last_sync timestamptz,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.qws_gads_accounts enable row level security;

create table if not exists public.qws_gads_daily (
  customer_id text not null,
  date date not null,
  campaign_id text not null,
  campaign_name text,
  campaign_status text,
  channel text,
  cost numeric not null default 0,
  impressions bigint not null default 0,
  clicks bigint not null default 0,
  conversions numeric not null default 0,
  conv_value numeric not null default 0,
  search_is numeric,
  budget_lost_is numeric,
  updated_at timestamptz not null default now(),
  primary key (customer_id, date, campaign_id)
);
alter table public.qws_gads_daily enable row level security;

create table if not exists public.qws_gads_kw_daily (
  customer_id text not null,
  date date not null,
  ad_group_id text not null,
  criterion_id text not null,
  keyword text,
  match_type text,
  campaign_name text,
  cost numeric not null default 0,
  impressions bigint not null default 0,
  clicks bigint not null default 0,
  conversions numeric not null default 0,
  primary key (customer_id, date, ad_group_id, criterion_id)
);
alter table public.qws_gads_kw_daily enable row level security;

-- Ngày sớm nhất đã có của từng tài khoản (script dùng để quyết định nạp lùi 120 ngày lần đầu)
create or replace function public.qws_gads_earliest() returns table (customer_id text, earliest date)
language sql security definer set search_path = public as $$
  select customer_id, min(date) from public.qws_gads_daily group by customer_id;
$$;
revoke all on function public.qws_gads_earliest() from public, anon, authenticated;
grant execute on function public.qws_gads_earliest() to service_role;
```

## 3c. v2 — chuyển đổi theo loại, số dư, nội dung cảnh báo — SQL Editor → Run

```sql
-- v2: chuyển đổi theo loại + trạng thái/ngân sách TK Google + sổ nạp tiền + nội dung cảnh báo
alter table public.qws_gads_accounts
  add column if not exists status text,
  add column if not exists budget_remaining numeric,
  add column if not exists budget_limit numeric,
  add column if not exists conv_actions jsonb;

create table if not exists public.qws_gads_conv_daily (
  customer_id text not null,
  date date not null,
  campaign_id text not null,
  action_name text not null,
  category text,
  conversions numeric not null default 0,
  conv_value numeric not null default 0,
  all_conversions numeric not null default 0,
  primary key (customer_id, date, campaign_id, action_name)
);
alter table public.qws_gads_conv_daily enable row level security;

-- Sổ nạp tiền: anchor = số dư đang thấy trên nền tảng lúc nhập · topup = nạp thêm. account_id = 'g'+cid (Google) hoặc id TKQC Meta
create table if not exists public.qws_ads_balance (
  id bigserial primary key,
  account_id text not null,
  kind text not null check (kind in ('anchor', 'topup')),
  amount numeric not null,
  cost_at numeric not null default 0,
  note text,
  at timestamptz not null default now()
);
create index if not exists qws_ads_balance_acc_idx on public.qws_ads_balance(account_id, at);
alter table public.qws_ads_balance enable row level security;

alter table public.qws_ads_alerts
  add column if not exists text text,
  add column if not exists account_id text;
```

## 4. Thêm tài khoản — trong app

**Cài đặt → Quảng cáo — tài khoản & token Meta** → dán token System User của 1 BM → **Lấy danh sách TKQC** →
tick tài khoản, đặt tên + nhóm (Chuyển đổi / Thương hiệu) → **Lưu**. BM mới sau này làm y hệt, không cần deploy lại.

**Google Ads**: Cài đặt → **Lấy script Google Ads** → Copy → dán vào Google Ads **MCC 2BKIN** (Công cụ → Hành động hàng loạt → Tập lệnh)
và trong tài khoản lẻ **VUADONGGOI** → Uỷ quyền → Lưu → Tần suất **Hằng giờ**. Lần chạy đầu tự nạp lùi 120 ngày.
Tài khoản loại trừ sửa ở mảng `EXCLUDE` đầu script (đang loại FPT-HPG).
