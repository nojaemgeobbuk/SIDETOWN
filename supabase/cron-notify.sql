-- 푸시 알림 스케줄(15분마다). 마이그레이션과 달리 내 주소·비밀값을 채워 Supabase SQL Editor에서 한 번 실행한다.
-- Vercel 무료 요금제의 Cron은 하루 한 번만 돌 수 있어 Supabase의 pg_cron을 쓴다.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ① 아래 두 값을 바꾼다. 비밀값은 Vercel 환경 변수 CRON_SECRET과 같아야 한다. 채운 파일은 저장소에 올리지 않는다
select vault.create_secret('https://내-주소.vercel.app/api/cron/notify', 'sidetown_notify_url');
select vault.create_secret('CRON_SECRET과 같은 값', 'sidetown_cron_secret');

-- ② 15분마다 부른다. 같은 이름으로 다시 실행하면 덮어쓴다
select cron.schedule('sidetown-notify', '*/15 * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'sidetown_notify_url'),
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'sidetown_cron_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 60000)
$$);

-- 확인: select status_code, content from net._http_response order by created desc limit 5;
-- 멈추기: select cron.unschedule('sidetown-notify');
