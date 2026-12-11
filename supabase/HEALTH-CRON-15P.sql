-- 12/12: giảm lịch nhắc Sức khoẻ 5 phút → 15 phút (sếp duyệt). Dán vào Supabase → SQL Editor → Run.
select cron.alter_job((select jobid from cron.job where jobname = 'qws-health-remind'), schedule := '*/15 23,0-16 * * *');
-- Kiểm: phải thấy */15 23,0-16 * * *
select jobname, schedule, active from cron.job where jobname = 'qws-health-remind';
