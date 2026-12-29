// v2.0 1단계: 빠른 추가·받은함·사용 기록
import { beforeAll, describe, expect, it } from 'vitest';
import { makeDb, uid } from './harness';

const A = uid(1);
const B = uid(2);
let t: Awaited<ReturnType<typeof makeDb>>;
let pid: string;

const add = (user: string, p: Record<string, unknown>, key: string) =>
  t.rpc<{ kind: string; id: string; replayed?: boolean }>(user, 'public.quick_add($1::jsonb, $2)', [JSON.stringify(p), key]);

beforeAll(async () => {
  t = await makeDb([A, B]);
  await t.rpc(A, `public.create_town('마을', '재민')`);
  const inv = await t.rpc<string>(A, 'public.create_invite()');
  await t.rpc(B, `public.accept_invite($1, '지우')`, [inv]);
  pid = await t.rpc<string>(A, 'public.create_project($1::jsonb)', [JSON.stringify({
    title: '첫 에세이집', building: 'bookstore', plot_id: 'plot-a', start_date: '2027-01-01', target_date: '2027-03-31',
    milestones: [{ title: '초고', start_date: '2027-01-01', target_date: '2027-03-31' }],
  })]);
}, 60_000);

describe('빠른 추가', () => {
  it('프로젝트가 있으면 진행 중인 중간 목표의 퀘스트가 되고, 같은 키는 한 번만 처리한다', async () => {
    const p = { text: '에세이 3장 초고 30분 금요일', project_id: pid, title: '3장 초고', estimated_minutes: 30, scheduled_start: '2027-01-08' };
    const r = await add(A, p, 'key-quick-1');
    expect(r.kind).toBe('quest');
    const again = await add(A, p, 'key-quick-1');
    expect(again).toMatchObject({ id: r.id, replayed: true });
    const qs = await t.rows(A, 'select title, estimated_minutes, scheduled_start::text from public.quests where project_id = $1', [pid]);
    expect(qs).toEqual([{ title: '3장 초고', estimated_minutes: 30, scheduled_start: '2027-01-08' }]);
  });

  it('기기에서 만든 id로 추가하면 곧바로 그 id로 완료할 수 있고, 남의 퀘스트 id는 덮어쓸 수 없다', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    expect((await add(A, { id, text: '오프라인 추가', project_id: pid }, 'key-own-id')).id).toBe(id);
    await t.rpc(A, `public.complete_quest($1, 'key-own-id-done')`, [id]);
    await expect(add(A, { id, text: '겹침', project_id: pid }, 'key-own-id2')).rejects.toThrow(/duplicate key/);
    await t.rpc(A, `public.reopen_quest($1, 'key-own-id-undo')`, [id]);
    await t.rpc(A, 'public.delete_quest($1)', [id]);
  });

  it('프로젝트가 없거나 남의 것이면 막지 않고 받은함에 넣는다', async () => {
    expect((await add(A, { text: '도서전 신청 알아보기' }, 'key-inbox-1')).kind).toBe('inbox');
    expect((await add(B, { text: '몰래 넣기', project_id: pid }, 'key-inbox-2')).kind).toBe('inbox');
    expect((await t.rows(A, 'select id from public.quests where project_id = $1', [pid])).length).toBe(1);
  });

  it('빈 입력은 거절하고, 실패한 키는 다시 쓸 수 있다', async () => {
    await expect(add(A, { text: '  ' }, 'key-empty-1')).rejects.toThrow(/empty/);
    expect((await add(A, { text: '다시' }, 'key-empty-1')).kind).toBe('inbox');
  });
});

describe('받은함', () => {
  it('본인만 읽고, 퀘스트로 옮기면 닫히며 두 번 옮겨도 하나다', async () => {
    expect((await t.rows(B, `select id from public.inbox_items where body = '도서전 신청 알아보기'`)).length).toBe(0);
    const [{ id }] = await t.rows<{ id: string }>(A, `select id from public.inbox_items where body = '도서전 신청 알아보기'`);
    await expect(t.rpc(B, `public.triage_inbox($1, $2, '{}'::jsonb)`, [id, pid])).rejects.toThrow(/forbidden/);
    const q = await t.rpc<string>(A, `public.triage_inbox($1, $2, '{"estimated_minutes": 20}'::jsonb)`, [id, pid]);
    expect(await t.rpc(A, `public.triage_inbox($1, $2, '{}'::jsonb)`, [id, pid])).toBe(q);
    const [row] = await t.rows<{ title: string }>(A, 'select title from public.quests where id = $1', [q]);
    expect(row.title).toBe('도서전 신청 알아보기');
  });

  it('받은함에서 옮긴 퀘스트를 기기의 id로 바로 완료할 수 있다', async () => {
    const item = await add(A, { text: '오프라인에서 옮기기' }, 'key-inbox-offline');
    const questId = '22222222-2222-4222-8222-222222222222';
    const args = [item.id, pid, JSON.stringify({ id: questId, estimated_minutes: 20 })];
    expect(await t.rpc(A, 'public.triage_inbox($1, $2, $3::jsonb)', args)).toBe(questId);
    await t.rpc(A, "public.complete_quest($1, 'key-inbox-offline-done')", [questId]);
    expect(await t.rpc(A, 'public.triage_inbox($1, $2, $3::jsonb)', args)).toBe(questId);
    expect(await t.rows(A, 'select status from public.quests where id = $1', [questId])).toEqual([{ status: 'done' }]);
  });

  it('표에 직접 쓸 수 없다', async () => {
    await expect(t.rows(A, `insert into public.inbox_items (user_id, body) values ($1, 'x')`, [A])).rejects.toThrow(/permission denied/);
    await expect(t.rows(A, `select * from public.client_ops`)).rejects.toThrow(/permission denied/);
  });
});

describe('다른 화면으로 전파·사용 기록', () => {
  it('퀘스트 완료가 projects.updated_at을 바꾼다', async () => {
    await t.db.query(`update public.projects set updated_at = '2000-01-01' where id = $1`, [pid]);
    const [{ id }] = await t.rows<{ id: string }>(A, `select id from public.quests where title = '3장 초고'`);
    await t.rpc(A, `public.complete_quest($1, 'key-complete-1')`, [id]);
    const [r] = await t.rows<{ fresh: boolean }>(A, `select updated_at > '2020-01-01' as fresh from public.projects where id = $1`, [pid]);
    expect(r.fresh).toBe(true);
  });

  it('정해진 이름만 남기고 본인만 읽는다', async () => {
    await t.rpc(A, `public.log_event('open', 'pocket', '{}'::jsonb)`);
    await t.rpc(A, `public.log_event('아무거나', 'pocket', '{}'::jsonb)`);
    expect((await t.rows(A, 'select name from public.app_events')).length).toBe(1);
    expect((await t.rows(B, 'select name from public.app_events')).length).toBe(0);
  });
});
