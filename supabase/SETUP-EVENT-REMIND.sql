-- 25/12/2026: thông báo đẩy cho "Nhắc việc" trên Lịch. 01:00 và 05:00 UTC = 8h và 12h giờ VN
-- (lần 12h chỉ để bù nếu 8h lỗi; đã gửi rồi thì hàm tự bỏ qua). Tạo hàm qws-event-remind TRƯỚC, tắt Verify JWT.
select cron.schedule('qws-event-remind', '0 1,5 * * *', $$
  select net.http_post(
    url := 'https://dbfffwtnxhytcoczhxhf.supabase.co/functions/v1/qws-event-remind',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-key', (select decrypted_secret from vault.decrypted_secrets where name = 'qws_ads_cron_key')),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
$$);
