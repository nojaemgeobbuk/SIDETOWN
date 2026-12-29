-- SideTown v2.0 2단계 · 자동 프로젝트 초안
-- AI가 만든 것은 어떤 길로 와도 초안으로만 들어오고, 착공(accept_draft)은 사람이 누른다. 여러 번 실행해도 안전하다.

create table if not exists public.project_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- 검증을 통과한 가져오기 JSON(sidetown-plan/1). 프로젝트가 여러 개일 수 있다
  plan jsonb not null,
  source text not null check (source in ('questions', 'upload', 'my_ai', 'mcp')),
  status text not null default 'open' check (status in ('open', 'accepted', 'discarded')),
  -- 착공한 것: {"0": "프로젝트 id"}
  accepted jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
create index if not exists project_drafts_user_idx on public.project_drafts (user_id, status, created_at desc);

alter table public.project_drafts enable row level security;
drop policy if exists project_drafts_read on public.project_drafts;
create policy project_drafts_read on public.project_drafts for select to authenticated
  using (user_id = auth.uid() and expires_at > now());
revoke all on public.project_drafts from anon, authenticated;
grant select on public.project_drafts to authenticated;

create or replace function public.save_draft(p_plan jsonb, p_source text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := public.require_user(); did uuid; n int;
begin
  if p_plan->>'format' is distinct from 'sidetown-plan/1' or jsonb_typeof(p_plan->'projects') is distinct from 'array' then
    raise exception 'bad draft' using errcode = '22023';
  end if;
  n := jsonb_array_length(p_plan->'projects');
  if n not between 1 and 5 or octet_length(p_plan::text) > 100000 then raise exception 'bad draft' using errcode = '22023'; end if;
  delete from public.project_drafts where user_id = uid and (expires_at <= now() or status <> 'open');
  if (select count(*) from public.project_drafts where user_id = uid) >= 20 then
    raise exception 'too many drafts' using errcode = '53400';
  end if;
  insert into public.project_drafts (user_id, plan, source) values (uid, p_plan, p_source) returning id into did;
  return did;
end $$;

create or replace function public.discard_draft(p_draft uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := public.require_user();
begin
  update public.project_drafts set status = 'discarded' where id = p_draft and user_id = uid and status = 'open';
end $$;

-- 초안의 p_index번째 프로젝트를 착공한다. p는 사용자가 고친 최종본:
--   create_project와 같은 모양 + quests:[{title, estimated_minutes, milestone(번호), scheduled_start, due_date}]
-- 프로젝트·중간 목표는 기존 create_project가 만들고, 퀘스트까지 한 번에(중간에 실패하면 모두 취소) 넣는다.
create or replace function public.accept_draft(p_draft uuid, p_index int, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := public.require_user(); d public.project_drafts; pid uuid; q jsonb; mids uuid[]; i int;
begin
  select * into d from public.project_drafts where id = p_draft for update;
  if d.id is null or d.user_id <> uid then raise exception 'forbidden' using errcode = '42501'; end if;
  -- 두 번 눌러도 한 채만 짓는다
  if d.accepted ? p_index::text then return (d.accepted->>p_index::text)::uuid; end if;
  if d.status <> 'open' or d.expires_at <= now() then raise exception 'draft closed' using errcode = '22023'; end if;
  if p_index not between 0 and jsonb_array_length(d.plan->'projects') - 1 then raise exception 'bad draft' using errcode = '22023'; end if;
  if (p->>'target_date')::date < (p->>'start_date')::date
     or exists (select 1 from jsonb_array_elements(p->'milestones') m where (m->>'target_date')::date < (m->>'start_date')::date) then
    raise exception 'invalid dates' using errcode = '22023';
  end if;
  if jsonb_array_length(coalesce(p->'quests', '[]'::jsonb)) > 60 then raise exception 'too many quests' using errcode = '53400'; end if;

  pid := public.create_project(p - 'first_quest' - 'quests');
  select array_agg(id order by position) into mids from public.milestones where project_id = pid;
  for q in select * from jsonb_array_elements(coalesce(p->'quests', '[]'::jsonb)) loop
    i := least(array_length(mids, 1), greatest(1, coalesce((q->>'milestone')::int, 0) + 1));
    perform public.add_quest(mids[i], jsonb_build_object('title', left(trim(q->>'title'), 80),
      'estimated_minutes', least(600, greatest(1, coalesce((q->>'estimated_minutes')::int, 30))),
      'scheduled_start', q->>'scheduled_start', 'due_date', q->>'due_date'));
  end loop;

  update public.project_drafts set
    accepted = accepted || jsonb_build_object(p_index::text, pid),
    status = case when (select count(*) from jsonb_object_keys(accepted)) + 1 >= jsonb_array_length(plan->'projects') then 'accepted' else status end
   where id = d.id;
  return pid;
end $$;

revoke execute on function public.save_draft(jsonb, text), public.discard_draft(uuid), public.accept_draft(uuid, int, jsonb) from public, anon, authenticated;
grant execute on function public.save_draft(jsonb, text), public.discard_draft(uuid), public.accept_draft(uuid, int, jsonb) to authenticated;
