-- SideTown v2.0 3단계 · 신호: 푸시 알림, 마을 등불, 응원·마을 소식, 첫 7일 퀘스트, 캘린더 구독
-- 여러 번 실행해도 안전하다. 알림을 실제로 보내려면 supabase/cron-notify.sql도 설정해야 한다(README 참고).

-- ───────────────────────── 표 ─────────────────────────

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 8 and 100),
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

create table if not exists public.notification_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  morning boolean not null default true,
  morning_at time not null default '08:30',
  evening boolean not null default true,
  evening_at time not null default '21:30',
  friends boolean not null default true,
  decay boolean not null default true,
  weekly boolean not null default true
);

create table if not exists public.notification_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('morning', 'evening', 'friend', 'cheer', 'decay', 'weekly')),
  -- 같은 알림을 두 번 보내지 않기 위한 이름(예: morning:2027-01-04)
  dedupe_key text not null,
  data jsonb not null default '{}'::jsonb,
  sent_at timestamptz not null default now(),
  clicked_at timestamptz,
  unique (user_id, dedupe_key)
);
create index if not exists notification_log_user_idx on public.notification_log (user_id, sent_at desc);

-- 응원: 한 사람이 한 프로젝트에 하루 한 번
create table if not exists public.cheers (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  unique (project_id, user_id, day)
);

-- 캘린더 구독 주소의 비밀 토큰. 프로필은 마을 친구도 읽을 수 있으므로 따로 둔다
create table if not exists public.calendar_feeds (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token text not null unique,
  created_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;
alter table public.notification_prefs enable row level security;
alter table public.notification_log enable row level security;
alter table public.cheers enable row level security;
alter table public.calendar_feeds enable row level security;

drop policy if exists notification_prefs_read on public.notification_prefs;
create policy notification_prefs_read on public.notification_prefs for select to authenticated using (user_id = auth.uid());
drop policy if exists cheers_read on public.cheers;
create policy cheers_read on public.cheers for select to authenticated using (public.can_view_project(project_id));

revoke all on public.push_subscriptions, public.notification_prefs, public.notification_log, public.cheers, public.calendar_feeds from anon, authenticated;
grant select on public.notification_prefs, public.cheers to authenticated;

-- ───────────────────────── 푸시 구독·설정 ─────────────────────────

-- 같은 기기에서 계정을 바꾸면 그 기기의 구독은 새 계정으로 옮긴다
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := public.require_user();
begin
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (uid, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
  insert into public.notification_prefs (user_id) values (uid) on conflict do nothing;
  -- 오래된 기기부터 정리(한 사람 10대)
  delete from public.push_subscriptions where user_id = uid and id not in (
    select id from public.push_subscriptions where user_id = uid order by created_at desc limit 10);
end $$;

create or replace function public.delete_push_subscription(p_endpoint text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := public.require_user();
begin
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = uid;
end $$;

create or replace function public.save_notification_prefs(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := public.require_user();
begin
  insert into public.notification_prefs (user_id) values (uid) on conflict do nothing;
  update public.notification_prefs set
    morning = coalesce((p->>'morning')::boolean, morning), morning_at = coalesce((p->>'morning_at')::time, morning_at),
    evening = coalesce((p->>'evening')::boolean, evening), evening_at = coalesce((p->>'evening_at')::time, evening_at),
    friends = coalesce((p->>'friends')::boolean, friends), decay = coalesce((p->>'decay')::boolean, decay),
    weekly = coalesce((p->>'weekly')::boolean, weekly)
   where user_id = uid;
end $$;

create or replace function public.mark_notification_clicked(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := public.require_user();
begin
  update public.notification_log set clicked_at = coalesce(clicked_at, now()) where id = p_id and user_id = uid;
end $$;

-- ───────────────────────── 등불·소식·응원 ─────────────────────────

create or replace function public.user_tz(u uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select timezone from public.profiles where user_id = u), 'Asia/Seoul')
$$;

-- 퀘스트를 끝낸 날들(완료를 취소한 것은 뺀다). 연속 계산은 앱의 순수 함수(pocket.ts streak)가 한다
create or replace function public.active_days(u uuid) returns date[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct (e.created_at at time zone public.user_tz(u))::date), '{}')
    from public.completion_events e
   where e.actor_id = u and e.entity_type = 'quest' and e.action = 'complete' and e.created_at > now() - interval '400 days'
     and not exists (select 1 from public.completion_events r where r.reversal_of = e.id)
$$;
create or replace function public.my_active_days() returns date[]
language sql stable security definer set search_path = public as $$ select public.active_days(auth.uid()) $$;

-- 마을 사람마다 오늘 등불이 켜졌는지만(기록 내용은 알리지 않는다)
create or replace function public.town_lanterns() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(m.user_id, (now() at time zone public.user_tz(m.user_id))::date = any (public.active_days(m.user_id))), '{}'::jsonb)
    from public.town_members m where m.town_id = public.my_town_id() and public.is_town_member(m.town_id)
$$;

-- 친구 소식(최근 14일). 세부 일정까지 공개한 프로젝트만 제목을 싣고, 겉모습만 공개했으면 ‘건물이 자랐다’는 사실만 싣는다
create or replace function public.town_feed(p_limit int default 30) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(f) order by f.at desc), '[]'::jsonb) from (
    select e.id, e.entity_type as kind, e.actor_id as user_id, p.id as project_id, p.title as project_title,
      case when p.visibility = 'town' then coalesce(q.title, m.title) end as title, e.created_at as at,
      exists (select 1 from public.cheers c where c.project_id = p.id and c.user_id = auth.uid()
        and c.day = (now() at time zone public.user_tz(auth.uid()))::date) as cheered
      from public.completion_events e
      left join public.quests q on e.entity_type = 'quest' and q.id = e.entity_id
      left join public.milestones m on e.entity_type = 'milestone' and m.id = e.entity_id
      join public.projects p on p.id = coalesce(q.project_id, m.project_id, case when e.entity_type = 'project' then e.entity_id end)
     where p.town_id = public.my_town_id() and public.is_town_member(p.town_id) and e.actor_id <> auth.uid()
       and e.action = 'complete' and e.created_at > now() - interval '14 days' and p.status <> 'archived'
       and (p.visibility = 'town' or (p.visibility = 'exterior' and e.entity_type <> 'quest'))
       and not exists (select 1 from public.completion_events r where r.reversal_of = e.id)
     order by e.created_at desc limit least(50, greatest(1, p_limit))) f
$$;

create or replace function public.cheer(p_project uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare uid uuid := public.require_user();
begin
  if public.owns_project(p_project) or not public.can_view_project(p_project) then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.cheers (project_id, user_id, day) values (p_project, uid, (now() at time zone public.user_tz(uid))::date) on conflict do nothing;
  if found then update public.projects set updated_at = now() where id = p_project; end if;
  return found;
end $$;

-- 첫 7일 퀘스트 진행. 따로 저장하지 않고 이미 있는 기록에서 읽는다
create or replace function public.my_onboarding() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'started_at', (select created_at from public.profiles where user_id = auth.uid()),
    'installed', exists (select 1 from public.app_events where user_id = auth.uid() and name = 'installed'),
    'push', exists (select 1 from public.push_subscriptions where user_id = auth.uid()),
    'project', exists (select 1 from public.projects where owner_id = auth.uid()),
    'quick_add', exists (select 1 from public.app_events where user_id = auth.uid() and name = 'quick_add'),
    'invite', exists (select 1 from public.invites where created_by = auth.uid())
      or (select count(*) from public.town_members where town_id = public.my_town_id()) > 1,
    'report', exists (select 1 from public.app_events where user_id = auth.uid() and name = 'weekly_report_view'),
    'hidden', exists (select 1 from public.app_events where user_id = auth.uid() and name = 'onboarding_hidden'))
$$;

-- ───────────────────────── 캘린더 구독 ─────────────────────────

create or replace function public.calendar_token(p_rotate boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := public.require_user(); t text;
begin
  if not p_rotate then
    select token into t from public.calendar_feeds where user_id = uid;
    if t is not null then return t; end if;
  end if;
  t := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.calendar_feeds (user_id, token) values (uid, t)
  on conflict (user_id) do update set token = excluded.token, created_at = now();
  return t;
end $$;

-- 캘린더 앱은 로그인할 수 없으므로 토큰이 곧 열쇠다. 토큰이 틀리면 null
create or replace function public.calendar_events(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when f.user_id is null then null else (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.date), '[]'::jsonb) from (
      select 'quest' as kind, q.id, q.title, p.title as project, coalesce(q.scheduled_start, q.due_date) as date, q.estimated_minutes as minutes
        from public.quests q join public.projects p on p.id = q.project_id
       where p.owner_id = f.user_id and p.status = 'active' and q.status <> 'done' and coalesce(q.scheduled_start, q.due_date) is not null
      union all
      select 'milestone', m.id, m.title, p.title, m.target_date, null
        from public.milestones m join public.projects p on p.id = m.project_id
       where p.owner_id = f.user_id and p.status = 'active' and m.status <> 'completed'
      union all
      select 'project', p.id, p.title, p.title, p.target_date, null
        from public.projects p where p.owner_id = f.user_id and p.status = 'active') x) end
  from (select (select user_id from public.calendar_feeds where token = p_token and char_length(p_token) = 64) as user_id) f
$$;

-- ───────────────────────── 보낼 알림 고르기 ─────────────────────────

/* 15분마다 서버(service_role)가 부른다. 지금 보낼 알림을 골라 기록하고 돌려준다. 문장은 앱(notify.ts)이 만든다.
   규칙: 하루 최대 2번 · 같은 알림은 한 번 · 아침은 할 퀘스트가 있을 때만 · 저녁은 그날 완료가 없을 때만 ·
   최근 3번을 모두 안 눌렀으면 저녁 알림은 사흘에 한 번 */
create or replace function public.claim_notifications(p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  u record; loc timestamp; today date; sent int; d jsonb; lid uuid; out jsonb := '[]'::jsonb;
  k text; dedupe text; since timestamptz; done_today int; ignored boolean;
begin
  -- 동시에 두 번 불려도 하루 제한을 넘지 않게
  perform pg_advisory_xact_lock(727401);
  for u in
    select s.user_id, public.user_tz(s.user_id) as tz, n.*
      from (select distinct user_id from public.push_subscriptions) s join public.notification_prefs n on n.user_id = s.user_id
  loop
    loc := p_now at time zone u.tz;
    today := loc::date;
    select count(*) into sent from public.notification_log where user_id = u.user_id and (sent_at at time zone u.tz)::date = today;

    foreach k in array array['morning', 'weekly', 'evening', 'decay', 'cheer', 'friend'] loop
      exit when sent >= 2;
      d := null;
      dedupe := k || ':' || today;

      if k = 'morning' and u.morning and loc >= today + u.morning_at and loc < today + u.morning_at + interval '1 hour' then
        select jsonb_build_object('quest', x.title, 'minutes', x.estimated_minutes, 'project', x.project, 'count', x.n) into d from (
          select q.title, q.estimated_minutes, p.title as project, count(*) over () as n
            from public.quests q join public.projects p on p.id = q.project_id
           where p.owner_id = u.user_id and p.status = 'active' and q.status <> 'done'
             and (q.status = 'doing' or q.scheduled_start <= today or q.due_date <= today)
           order by (q.status = 'doing') desc, q.due_date nulls last, q.estimated_minutes limit 1) x;

      elsif k = 'evening' and u.evening and loc >= today + u.evening_at and loc < today + u.evening_at + interval '1 hour' then
        select count(*) into done_today from public.completion_events e
         where e.actor_id = u.user_id and e.entity_type = 'quest' and e.action = 'complete' and (e.created_at at time zone u.tz)::date = today
           and not exists (select 1 from public.completion_events r where r.reversal_of = e.id);
        select count(*) = 3 and bool_and(clicked_at is null) into ignored
          from (select clicked_at from public.notification_log where user_id = u.user_id order by sent_at desc limit 3) l;
        if done_today = 0 and not (coalesce(ignored, false) and exists (
          select 1 from public.notification_log where user_id = u.user_id and kind = 'evening' and sent_at > p_now - interval '71 hours')) then
          select jsonb_build_object('quest', q.title, 'minutes', q.estimated_minutes) into d
            from public.quests q join public.projects p on p.id = q.project_id
           where p.owner_id = u.user_id and p.status = 'active' and q.status <> 'done'
           order by q.estimated_minutes, q.due_date nulls last limit 1;
        end if;

      elsif k = 'weekly' and u.weekly and extract(isodow from loc) = 7 and loc >= today + time '19:00' and loc < today + time '20:00' then
        select jsonb_build_object(
          'done', (select count(*) from public.completion_events e where e.actor_id = u.user_id and e.entity_type = 'quest' and e.action = 'complete'
            and (e.created_at at time zone u.tz)::date > today - 7 and not exists (select 1 from public.completion_events r where r.reversal_of = e.id)),
          'overdue', (select count(*) from public.quests q join public.projects p on p.id = q.project_id
            where p.owner_id = u.user_id and p.status = 'active' and q.status <> 'done' and q.due_date < today)) into d
         where exists (select 1 from public.projects where owner_id = u.user_id and status = 'active');

      elsif k = 'decay' and u.decay and loc >= today + time '10:00' and loc < today + time '20:00' then
        -- 낡음은 누적 지연 30일(기획서 8.3). 닷새 전부터 알린다. 기준선이 바뀌기 전까지 프로젝트당 한 번
        select jsonb_build_object('project', p.title, 'project_id', p.id, 'days', 30 - public.delay_days(p, today)), 'decay:' || p.id || ':' || p.baseline_target_date
          into d, dedupe from public.projects p
         where p.owner_id = u.user_id and p.status = 'active' and p.condition = 'normal' and public.delay_days(p, today) between 25 and 29
           and not exists (select 1 from public.notification_log l where l.user_id = u.user_id and l.dedupe_key = 'decay:' || p.id || ':' || p.baseline_target_date)
         order by public.delay_days(p, today) desc limit 1;

      elsif k in ('cheer', 'friend') and u.friends and loc >= today + time '09:00' and loc < today + time '21:00' then
        select greatest(p_now - interval '24 hours', max(sent_at)) into since from public.notification_log where user_id = u.user_id and kind = k;
        since := coalesce(since, p_now - interval '24 hours');
        if k = 'cheer' then
          select case when count(*) > 0 then jsonb_build_object('count', count(*), 'name', min(pf.nickname), 'project', min(p.title), 'project_id', min(p.id::text)) end into d
            from public.cheers c join public.projects p on p.id = c.project_id left join public.profiles pf on pf.user_id = c.user_id
           where p.owner_id = u.user_id and c.created_at > since and c.created_at <= p_now;
        else
          -- 중간 목표·완공만 알린다. 퀘스트 하나하나는 포켓의 마을 소식에서 본다
          select jsonb_build_object('name', x.nickname, 'kind', x.entity_type, 'project', x.project, 'title', x.title, 'count', x.n) into d from (
            select pf.nickname, e.entity_type, p.title as project, case when p.visibility = 'town' then m.title end as title, count(*) over () as n
              from public.completion_events e
              left join public.milestones m on e.entity_type = 'milestone' and m.id = e.entity_id
              join public.projects p on p.id = case when e.entity_type = 'project' then e.entity_id else m.project_id end
              left join public.profiles pf on pf.user_id = e.actor_id
             where e.entity_type in ('milestone', 'project') and e.action = 'complete' and e.actor_id <> u.user_id
               and e.created_at > since and e.created_at <= p_now and p.visibility in ('town', 'exterior') and p.status <> 'archived'
               and exists (select 1 from public.town_members tm where tm.town_id = p.town_id and tm.user_id = u.user_id)
             order by (e.entity_type = 'project') desc, e.created_at desc limit 1) x;
        end if;
      end if;

      if d is null then continue; end if;
      lid := null;
      insert into public.notification_log (user_id, kind, dedupe_key, data, sent_at) values (u.user_id, k, dedupe, d, p_now)
      on conflict do nothing returning id into lid;
      if lid is null then continue; end if;
      sent := sent + 1;
      out := out || jsonb_build_object('id', lid, 'user_id', u.user_id, 'kind', k, 'data', d,
        'badge', (select count(*) from public.quests q join public.projects p on p.id = q.project_id
          where p.owner_id = u.user_id and p.status = 'active' and q.status <> 'done' and (q.status = 'doing' or q.scheduled_start <= today or q.due_date <= today)),
        'subs', (select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) from public.push_subscriptions s where s.user_id = u.user_id));
    end loop;
  end loop;
  return out;
end $$;

-- 보낸 결과: 사라진 기기는 지우고, 한 대에도 못 보낸 알림은 기록을 지워 다음 15분에 다시 시도한다
create or replace function public.finish_notifications(p_gone uuid[], p_failed uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.push_subscriptions where id = any (coalesce(p_gone, '{}'));
  delete from public.notification_log where id = any (coalesce(p_failed, '{}'));
end $$;

-- ───────────────────────── 실행 권한 ─────────────────────────

revoke execute on function
  public.save_push_subscription(text, text, text), public.delete_push_subscription(text), public.save_notification_prefs(jsonb),
  public.mark_notification_clicked(uuid), public.user_tz(uuid), public.active_days(uuid), public.my_active_days(), public.town_lanterns(),
  public.town_feed(int), public.cheer(uuid), public.my_onboarding(), public.calendar_token(boolean), public.calendar_events(text),
  public.claim_notifications(timestamptz), public.finish_notifications(uuid[], uuid[]) from public, anon, authenticated;
grant execute on function
  public.save_push_subscription(text, text, text), public.delete_push_subscription(text), public.save_notification_prefs(jsonb),
  public.mark_notification_clicked(uuid), public.my_active_days(), public.town_lanterns(), public.town_feed(int), public.cheer(uuid),
  public.my_onboarding(), public.calendar_token(boolean) to authenticated;
grant execute on function public.calendar_events(text) to anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.claim_notifications(timestamptz), public.finish_notifications(uuid[], uuid[]) to service_role;
  end if;
end $$;
