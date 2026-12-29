// v2.0 3단계: 알림 고르기·등불·소식·응원·캘린더
import { beforeAll, describe, expect, it } from 'vitest';
import { makeDb, uid } from './harness';

const A = uid(1);
const B = uid(2);
const C = uid(3);
let t: Awaited<ReturnType<typeof makeDb>>;
let pa: string;
let pb: string;
type N = { id: string; user_id: string; kind: string; data: Record<string, unknown>; subs: unknown[]; badge: number };
const claim = async (at: string) => (await t.db.query<{ v: N[] }>('select public.claim_notifications($1::timestamptz) as v', [at])).rows[0].v;
const kinds = async (at: string, u = A) => (await claim(at)).filter((n) => n.user_id === u).map((n) => n.kind);
const clear = () => t.db.exec('delete from public.notification_log');
const project = (plot: string, x: object = {}) => JSON.stringify({ title: '첫 에세이집', building: 'bookstore', plot_id: plot, start_date: '2027-01-01', target_date: '2027-03-31', milestones: [{ title: '초고', start_date: '2027-01-01', target_date: '2027-02-15' }, { title: '인쇄', start_date: '2027-02-16', target_date: '2027-03-31' }], ...x });
const mids = async (u: string, p: string) => (await t.rows<{ id: string }>(u, 'select id from public.milestones where project_id = $1 order by position', [p])).map((r) => r.id);
const sub = (u: string, n: number) => t.rpc(u, 'public.save_push_subscription($1, $2, $3)', [`https://push.example/${n}`, 'p'.repeat(87), 'a'.repeat(22)]);

beforeAll(async () => {
  t = await makeDb([A, B, C]);
  await t.rpc(A, `public.create_town('마을', '재민')`);
  const inv = await t.rpc<string>(A, 'public.create_invite()');
  await t.rpc(B, `public.accept_invite($1, '지우')`, [inv]);
  await t.rpc(C, `public.create_town('다른 마을', '세오')`);
  pa = await t.rpc<string>(A, 'public.create_project($1::jsonb)', [project('plot-a')]);
  pb = await t.rpc<string>(B, 'public.create_project($1::jsonb)', [project('plot-b', { title: '필기 합격' })]);
  await t.rpc(A, 'public.add_quest($1, $2::jsonb)', [(await mids(A, pa))[0], JSON.stringify({ title: '3장 초고', estimated_minutes: 30, scheduled_start: '2027-01-05' })]);
  await sub(A, 1);
}, 60_000);

// 2027-01-05는 화요일. 08:30 KST = 전날 23:30 UTC
describe('알림 고르기', () => {
  it('아침은 정한 시각부터 한 시간 안에 한 번, 할 퀘스트가 있을 때만', async () => {
    expect(await kinds('2027-01-05T08:15:00+09:00')).toEqual([]);
    const [n] = await claim('2027-01-05T08:30:00+09:00');
    expect(n).toMatchObject({ user_id: A, kind: 'morning', data: { quest: '3장 초고', minutes: 30, count: 1 }, badge: 1 });
    expect(n.subs).toHaveLength(1);
    expect(await kinds('2027-01-05T08:45:00+09:00')).toEqual([]);
    // 할 것이 없는 날(퀘스트는 1월 5일부터)
    expect(await kinds('2027-01-04T08:30:00+09:00')).toEqual([]);
  });

  it('저녁은 그날 끝낸 것이 없을 때만', async () => {
    await clear();
    expect(await kinds('2027-01-05T21:30:00+09:00')).toEqual(['evening']);
    await clear();
    const [{ id }] = await t.rows<{ id: string }>(A, `select id from public.quests where title = '3장 초고'`);
    await t.rpc(A, `public.complete_quest($1, 'sig-done-1')`, [id]);
    await t.db.exec(`update public.completion_events set created_at = '2027-01-05T12:00:00+09:00' where idempotency_key = 'sig-done-1'`);
    await t.rpc(A, 'public.add_quest($1, $2::jsonb)', [(await mids(A, pa))[0], JSON.stringify({ title: '4장 초고', scheduled_start: '2027-01-05' })]);
    expect(await kinds('2027-01-05T21:30:00+09:00')).toEqual([]);
    expect(await kinds('2027-01-06T21:30:00+09:00')).toEqual(['evening']);
  });

  it('세 번 연달아 안 누르면 저녁 알림이 사흘에 한 번으로 줄고, 누르면 돌아온다', async () => {
    await clear();
    for (const d of ['06', '07', '08']) expect(await kinds(`2027-01-${d}T21:30:00+09:00`)).toEqual(['evening']);
    expect(await kinds('2027-01-09T21:30:00+09:00')).toEqual([]);
    expect(await kinds('2027-01-11T21:30:00+09:00')).toEqual(['evening']);
    const { rows } = await t.db.query<{ id: string }>('select id from public.notification_log order by sent_at desc limit 1');
    await t.rpc(B, 'public.mark_notification_clicked($1)', [rows[0].id]); // 남의 것은 못 누른다
    expect(await kinds('2027-01-12T21:30:00+09:00')).toEqual([]);
    await t.rpc(A, 'public.mark_notification_clicked($1)', [rows[0].id]);
    expect(await kinds('2027-01-12T21:30:00+09:00')).toEqual(['evening']);
  });

  it('일요일 저녁 주간 리포트, 하루 최대 2번', async () => {
    await clear();
    expect(await kinds('2027-01-10T08:30:00+09:00')).toEqual(['morning']);
    expect(await kinds('2027-01-10T19:00:00+09:00')).toEqual(['weekly']);
    expect(await kinds('2027-01-10T21:30:00+09:00')).toEqual([]);
  });

  it('낡기 닷새 전에 프로젝트당 한 번', async () => {
    await clear();
    // 목표 3월 31일 → 25일 지연은 4월 25일
    expect(await kinds('2027-04-24T12:00:00+09:00')).toEqual([]);
    const [n] = await claim('2027-04-25T12:00:00+09:00');
    expect(n).toMatchObject({ kind: 'decay', data: { days: 5 } });
    expect(await kinds('2027-04-26T12:00:00+09:00')).toEqual([]);
  });

  it('끈 종류는 보내지 않고, 시각을 바꿀 수 있다', async () => {
    await clear();
    await t.rpc(A, `public.save_notification_prefs('{"morning": false, "evening_at": "20:00"}'::jsonb)`);
    expect(await kinds('2027-01-13T08:30:00+09:00')).toEqual([]);
    expect(await kinds('2027-01-13T20:00:00+09:00')).toEqual(['evening']);
    await t.rpc(A, `public.save_notification_prefs('{"morning": true, "evening_at": "21:30"}'::jsonb)`);
  });

  it('못 보낸 알림은 다시 고르고, 사라진 기기는 지운다', async () => {
    await clear();
    const [n] = await claim('2027-01-14T08:30:00+09:00');
    await t.db.query('select public.finish_notifications($1, $2)', [[], [n.id]]);
    expect(await kinds('2027-01-14T08:45:00+09:00')).toEqual(['morning']);
    await sub(B, 2);
    const { rows } = await t.db.query<{ id: string }>('select id from public.push_subscriptions where user_id = $1', [B]);
    await t.db.query('select public.finish_notifications($1, $2)', [[rows[0].id], []]);
    expect((await t.db.query('select 1 from public.push_subscriptions where user_id = $1', [B])).rows).toHaveLength(0);
  });

  it('사용자는 보내기 함수를 부르거나 구독·기록을 읽을 수 없다', async () => {
    await expect(t.rpc(A, 'public.claim_notifications(now())')).rejects.toThrow(/permission denied/);
    await expect(t.rows(A, 'select * from public.push_subscriptions')).rejects.toThrow(/permission denied/);
    await expect(t.rpc(A, 'public.active_days($1)', [B])).rejects.toThrow(/permission denied/);
  });
});

describe('소식·응원·등불', () => {
  it('친구의 완료가 공개 범위에 맞게 보이고, 다른 마을에는 보이지 않는다', async () => {
    const q = await t.rpc<string>(B, `public.add_quest($1, '{"title":"기출 1회"}'::jsonb)`, [(await mids(B, pb))[0]]);
    await t.rpc(B, `public.complete_quest($1, 'sig-feed-1')`, [q]);
    await t.rpc(B, `public.complete_milestone($1, '70점', 'sig-feed-2')`, [(await mids(B, pb))[0]]);
    const feed = () => t.rpc<{ kind: string; title: string | null }[]>(A, 'public.town_feed(30)');
    expect((await feed()).map((f) => [f.kind, f.title]).sort()).toEqual([['milestone', '초고'], ['quest', '기출 1회']]);
    expect(await t.rpc(C, 'public.town_feed(30)')).toEqual([]);
    await t.rpc(B, `public.update_project($1, '{"visibility":"exterior"}'::jsonb)`, [pb]);
    expect((await feed()).map((f) => [f.kind, f.title])).toEqual([['milestone', null]]);
    await t.rpc(B, `public.update_project($1, '{"visibility":"private"}'::jsonb)`, [pb]);
    expect(await feed()).toEqual([]);
    await expect(t.rpc(A, 'public.cheer($1)', [pb])).rejects.toThrow(/forbidden/);
    await t.rpc(B, `public.update_project($1, '{"visibility":"town"}'::jsonb)`, [pb]);
  });

  it('응원은 하루 한 번, 내 건물에는 못 한다', async () => {
    expect(await t.rpc(A, 'public.cheer($1)', [pb])).toBe(true);
    expect(await t.rpc(A, 'public.cheer($1)', [pb])).toBe(false);
    await expect(t.rpc(A, 'public.cheer($1)', [pa])).rejects.toThrow(/forbidden/);
    await expect(t.rpc(C, 'public.cheer($1)', [pb])).rejects.toThrow(/forbidden/);
  });

  it('응원과 친구의 중간 목표 완료가 알림이 된다', async () => {
    await clear();
    await sub(B, 3);
    const noon = '2027-01-20T12:00:00+09:00';
    await t.db.exec(`update public.cheers set created_at = '2027-01-20T11:00:00+09:00'; update public.completion_events set created_at = '2027-01-20T10:00:00+09:00' where idempotency_key = 'sig-feed-2'`);
    const out = await claim(noon);
    expect(out.find((n) => n.user_id === B)).toMatchObject({ kind: 'cheer', data: { name: '재민', count: 1 } });
    expect(out.find((n) => n.user_id === A)).toMatchObject({ kind: 'friend', data: { name: '지우', kind: 'milestone', title: '초고' } });
  });

  it('등불: 취소한 완료는 세지 않는다', async () => {
    const q = await t.rpc<string>(C, `public.create_project($1::jsonb)`, [project('plot-a')]).then(async (p) => t.rpc<string>(C, `public.add_quest($1, '{"title":"x"}'::jsonb)`, [(await mids(C, p))[0]]));
    await t.rpc(C, `public.complete_quest($1, 'sig-lamp-1')`, [q]);
    expect(await t.rpc<unknown[]>(C, 'public.my_active_days()')).toHaveLength(1);
    expect(await t.rpc(C, 'public.town_lanterns()')).toEqual({ [C]: true });
    await t.rpc(C, `public.reopen_quest($1, 'sig-lamp-2')`, [q]);
    expect(await t.rpc<unknown[]>(C, 'public.my_active_days()')).toHaveLength(0);
  });

  it('첫 7일 퀘스트 진행을 기록에서 읽는다', async () => {
    expect(await t.rpc(A, 'public.my_onboarding()')).toMatchObject({ push: true, project: true, invite: true, installed: false, report: false });
  });
});

describe('캘린더 구독', () => {
  it('토큰으로만 읽히고, 새로 만들면 옛 주소는 막힌다', async () => {
    const tok = await t.rpc<string>(A, 'public.calendar_token(false)');
    expect(await t.rpc(A, 'public.calendar_token(false)')).toBe(tok);
    const read = async (x: string) => {
      await t.db.exec('set role anon');
      try {
        return (await t.db.query<{ v: { kind: string }[] | null }>('select public.calendar_events($1) as v', [x])).rows[0].v;
      } finally {
        await t.db.exec('reset role');
      }
    };
    expect(new Set((await read(tok))!.map((e) => e.kind))).toEqual(new Set(['quest', 'milestone', 'project']));
    expect(await read('x'.repeat(64))).toBeNull();
    await t.rpc(A, 'public.calendar_token(true)');
    expect(await read(tok)).toBeNull();
    await expect(t.rows(B, 'select * from public.calendar_feeds')).rejects.toThrow(/permission denied/);
  });
});
