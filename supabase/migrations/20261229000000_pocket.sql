-- SideTown v2.0 1단계 · 포켓: 빠른 추가, 받은함, 사용 기록
-- 원칙은 그대로: 쓰기는 RPC로만, 읽기는 RLS. 여러 번 실행해도 안전하다.

-- ───────────────────────── 표 ─────────────────────────

-- 아무 프로젝트에도 안 넣은 메모·할 일·링크. 본인만 읽는다
create table if not exists public.inbox_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  source text not null default 'pocket' check (source in ('pocket', 'web', 'share', 'mcp')),
  status text not null default 'open' check (status in ('open', 'done', 'dismissed')),
  -- 퀘스트로 옮겼으면 그 퀘스트
  quest_id uuid references public.quests (id) on delete set null,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists inbox_items_user_idx on public.inbox_items (user_id, status, created_at desc);

-- 오프라인 보낼 함이 같은 요청을 두 번 보내도 한 번만 처리하기 위한 기록
create table if not exists public.client_ops (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null check (char_length(key) between 8 and 100),
  result jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- 성공 지표용 사용 기록. 내용(제목·메모)은 담지 않는다
create table if not exists public.app_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  surface text not null default 'web' check (surface in ('web', 'pocket', 'mcp')),
  props jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists app_events_user_idx on public.app_events (user_id, name, created_at);

alter table public.inbox_items enable row level security;
alter table public.client_ops enable row level security;
alter table public.app_events enable row level security;

drop policy if exists inbox_items_read on public.inbox_items;
create policy inbox_items_read on public.inbox_items for select to authenticated using (user_id = auth.uid());
drop policy if exists app_events_read on public.app_events;
create policy app_events_read on public.app_events for select to authenticated using (user_id = auth.uid());

-- Supabase는 새 표에 쓰기 권한까지 기본으로 준다 → 읽기만 남긴다(client_ops는 읽기도 막음)
revoke all on public.inbox_items, public.client_ops, public.app_events from anon, authenticated;
grant select on public.inbox_items, public.app_events to authenticated;

-- ───────────────────────── 함수 ─────────────────────────

-- 빠른 추가. 프로젝트가 확실하면 퀘스트로, 아니면 받은함으로. 입력을 막지 않는 것이 원칙이라
-- 그 사이 프로젝트가 끝났거나 사라졌어도 오류 대신 받은함에 넣는다.
-- p: {id?, text, source, project_id?, title?, estimated_minutes?, scheduled_start?, due_date?}
-- id는 기기에서 만든 uuid. 오프라인에서 추가한 퀘스트를 보내기 전에 완료해도 뒤이은 요청이 같은 id로 이어진다
create or replace function public.quick_add(p jsonb, p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_user(); pr public.projects; mid uuid; new_id uuid; res jsonb;
  want uuid := nullif(p->>'id', '')::uuid;
  body text := left(trim(coalesce(p->>'text', '')), 500);
  title text := left(trim(coalesce(nullif(trim(p->>'title'), ''), p->>'text', '')), 80);
begin
  insert into public.client_ops (user_id, key) values (uid, p_key) on conflict do nothing;
  if not found then
    select result into res from public.client_ops where user_id = uid and key = p_key;
    return coalesce(res, '{}'::jsonb) || '{"replayed": true}'::jsonb;
  end if;
  if title = '' then raise exception 'empty' using errcode = '22023'; end if;
  if body = '' then body := title; end if;

  if nullif(p->>'project_id', '') is not null then
    select * into pr from public.projects
     where id = (p->>'project_id')::uuid and owner_id = uid and status in ('active', 'paused');
    if pr.id is not null and (select count(*) from public.quests where project_id = pr.id) < 300 then
      select id into mid from public.milestones
       where project_id = pr.id and status <> 'completed'
       order by (status = 'active') desc, position limit 1;
    end if;
  end if;

  if mid is not null then
    new_id := public.add_quest(mid, jsonb_build_object(
      'title', title,
      'estimated_minutes', least(600, greatest(1, coalesce((p->>'estimated_minutes')::int, 30))),
      'scheduled_start', p->>'scheduled_start', 'due_date', p->>'due_date'));
    if want is not null then
      update public.quests set id = want where id = new_id;
      new_id := want;
    end if;
    res := jsonb_build_object('kind', 'quest', 'id', new_id);
  else
    if (select count(*) from public.inbox_items where user_id = uid and status = 'open') >= 300 then
      raise exception 'inbox full' using errcode = '53400';
    end if;
    insert into public.inbox_items (id, user_id, body, source)
    values (coalesce(want, gen_random_uuid()), uid, body, case when p->>'source' in ('pocket', 'web', 'share', 'mcp') then p->>'source' else 'pocket' end)
    returning id into new_id;
    res := jsonb_build_object('kind', 'inbox', 'id', new_id);
  end if;
  update public.client_ops set result = res where user_id = uid and key = p_key;
  return res;
end $$;

-- 받은함 → 퀘스트. 이미 옮긴 항목이면 그 퀘스트를 그대로 돌려준다.
-- 기기에서 정한 id를 사용해 보낼 함의 뒤이은 퀘스트 요청을 이어 준다.
create or replace function public.triage_inbox(p_item uuid, p_project uuid, p_quest jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_user(); it public.inbox_items; mid uuid; qid uuid;
  want uuid := nullif(p_quest->>'id', '')::uuid;
begin
  select * into it from public.inbox_items where id = p_item for update;
  if it.id is null or it.user_id <> uid then raise exception 'forbidden' using errcode = '42501'; end if;
  if it.status = 'done' then return it.quest_id; end if;
  if not public.owns_project(p_project) then raise exception 'forbidden' using errcode = '42501'; end if;
  select m.id into mid from public.milestones m join public.projects pr on pr.id = m.project_id
   where pr.id = p_project and pr.status in ('active', 'paused') and m.status <> 'completed'
   order by (m.status = 'active') desc, m.position limit 1;
  if mid is null then raise exception 'project not editable' using errcode = '22023'; end if;
  qid := public.add_quest(mid, p_quest || jsonb_build_object('title', left(coalesce(nullif(trim(p_quest->>'title'), ''), it.body), 80)));
  if want is not null then
    update public.quests set id = want where id = qid;
    qid := want;
  end if;
  update public.inbox_items set status = 'done', quest_id = qid, closed_at = now() where id = it.id;
  return qid;
end $$;

create or replace function public.dismiss_inbox(p_item uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := public.require_user();
begin
  update public.inbox_items set status = 'dismissed', closed_at = now()
   where id = p_item and user_id = uid and status = 'open';
end $$;

-- 사용 기록. 정해진 이름만, 하루 500건까지 조용히 받는다
create or replace function public.log_event(p_name text, p_surface text, p_props jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := public.require_user();
begin
  if p_name not in ('open', 'installed', 'quick_add', 'quest_done', 'project_created', 'draft_accepted',
    'weekly_report_view', 'onboarding_hidden', 'cheer') then return; end if;
  if pg_column_size(coalesce(p_props, '{}'::jsonb)) > 500 then return; end if;
  if (select count(*) from public.app_events where user_id = uid and created_at > now() - interval '1 day') >= 500 then return; end if;
  insert into public.app_events (user_id, name, surface, props)
  values (uid, p_name, case when p_surface in ('web', 'pocket', 'mcp') then p_surface else 'web' end, coalesce(p_props, '{}'::jsonb));
end $$;

-- 퀘스트를 끝내거나 취소하면 프로젝트의 갱신 시각도 바꾼다. 웹·친구 화면은 projects 표의 변화를 듣고 있으므로
-- 포켓에서 체크한 것이 다른 화면에 바로 보이려면 이 신호가 필요하다
create or replace function public.touch_project_on_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.entity_type = 'quest' then
    update public.projects set updated_at = now()
     where id = (select project_id from public.quests where id = new.entity_id);
  end if;
  return new;
end $$;
drop trigger if exists completion_events_touch on public.completion_events;
create trigger completion_events_touch after insert on public.completion_events
  for each row execute function public.touch_project_on_event();

-- ───────────────────────── 실행 권한 ─────────────────────────

revoke execute on function public.quick_add(jsonb, text), public.triage_inbox(uuid, uuid, jsonb), public.dismiss_inbox(uuid),
  public.log_event(text, text, jsonb), public.touch_project_on_event() from public, anon, authenticated;
grant execute on function public.quick_add(jsonb, text), public.triage_inbox(uuid, uuid, jsonb), public.dismiss_inbox(uuid),
  public.log_event(text, text, jsonb) to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'inbox_items') then
    alter publication supabase_realtime add table public.inbox_items;
  end if;
end $$;
