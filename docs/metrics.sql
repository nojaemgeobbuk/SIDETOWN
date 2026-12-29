-- v2.0 성공 지표. Supabase SQL Editor에서 하나씩 실행한다. 시각은 서울 기준

-- 첫 착공까지 시간(중앙값, 분) · 착공 비율
select percentile_cont(0.5) within group (order by extract(epoch from f.first_at - p.created_at) / 60) as median_minutes,
       round(100.0 * count(f.first_at) / nullif(count(*), 0)) as built_percent
from profiles p left join (select owner_id, min(created_at) as first_at from projects group by owner_id) f on f.owner_id = p.user_id;

-- 7일 뒤 재방문(D7): 가입 7일째에 다시 연 비율(포켓 열기만 센다)
select round(100.0 * count(distinct e.user_id) / nullif(count(distinct p.user_id), 0)) as d7_percent
from profiles p left join app_events e on e.user_id = p.user_id and e.name = 'open'
  and (e.created_at at time zone 'Asia/Seoul')::date = (p.created_at at time zone 'Asia/Seoul')::date + 7
where p.created_at < now() - interval '8 days';

-- 주간 활동일: 최근 7일에 퀘스트를 끝낸 날 수(사람별)
select actor_id, count(distinct (created_at at time zone 'Asia/Seoul')::date) as days
from completion_events where entity_type = 'quest' and action = 'complete' and created_at > now() - interval '7 days' group by actor_id;

-- 포켓 비중: 퀘스트 완료·빠른 추가 중 포켓에서 일어난 비율
select name, round(100.0 * count(*) filter (where surface = 'pocket') / count(*)) as pocket_percent
from app_events where name in ('quest_done', 'quick_add') and created_at > now() - interval '14 days' group by name;

-- 알림 누름률(종류별)
select kind, count(*) as sent, round(100.0 * count(clicked_at) / count(*)) as clicked_percent
from notification_log where sent_at > now() - interval '30 days' group by kind order by kind;

-- 초안 수정량(착공한 초안에서 사람이 고친 항목 수)
select percentile_cont(0.5) within group (order by (props->>'edits')::int) as median_edits, count(*)
from app_events where name = 'draft_accepted';
