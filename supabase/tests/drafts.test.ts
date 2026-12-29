// v2.0 2단계: 초안 저장·착공
import { beforeAll, describe, expect, it } from 'vitest';
import { makeDb, uid } from './harness';

const A = uid(1);
const B = uid(2);
let t: Awaited<ReturnType<typeof makeDb>>;
const plan = (n = 1) => JSON.stringify({ format: 'sidetown-plan/1', projects: Array.from({ length: n }, (_, i) => ({ title: `책 ${i}` })) });
const final = (plot: string, extra: object = {}) => JSON.stringify({
  title: '첫 에세이집', building: 'bookstore', plot_id: plot, start_date: '2027-01-04', target_date: '2027-04-30',
  milestones: [{ title: '초고', start_date: '2027-01-04', target_date: '2027-02-15' }, { title: '디자인', start_date: '2027-02-16', target_date: '2027-04-30' }],
  quests: [{ title: '목차', estimated_minutes: 30, milestone: 0, scheduled_start: '2027-01-04', due_date: '2027-01-05' }, { title: '표지 시안', estimated_minutes: 45, milestone: 1 }],
  ...extra,
});
const count = async (u: string) => (await t.rows(u, 'select id from public.projects where owner_id = auth.uid()')).length;

beforeAll(async () => {
  t = await makeDb([A, B]);
  await t.rpc(A, `public.create_town('마을', '재민')`);
  await t.rpc(B, `public.create_town('옆 마을', '지우')`);
}, 60_000);

describe('초안', () => {
  it('저장만으로는 프로젝트가 생기지 않고, 본인만 읽는다', async () => {
    const d = await t.rpc<string>(A, `public.save_draft($1::jsonb, 'my_ai')`, [plan()]);
    expect(await count(A)).toBe(0);
    expect((await t.rows(B, 'select id from public.project_drafts')).length).toBe(0);
    await expect(t.rpc(B, 'public.accept_draft($1, 0, $2::jsonb)', [d, final('plot-a')])).rejects.toThrow(/forbidden/);
    await t.rpc(A, 'public.discard_draft($1)', [d]);
    await expect(t.rpc(A, 'public.accept_draft($1, 0, $2::jsonb)', [d, final('plot-a')])).rejects.toThrow(/draft closed/);
  });

  it('착공하면 퀘스트까지 제 중간 목표에 들어가고, 두 번 눌러도 한 채다', async () => {
    const d = await t.rpc<string>(A, `public.save_draft($1::jsonb, 'my_ai')`, [plan(2)]);
    const pid = await t.rpc<string>(A, 'public.accept_draft($1, 0, $2::jsonb)', [d, final('plot-a')]);
    expect(await t.rpc(A, 'public.accept_draft($1, 0, $2::jsonb)', [d, final('plot-b')])).toBe(pid);
    expect(await count(A)).toBe(1);
    const qs = await t.rows(A, 'select q.title, m.position from public.quests q join public.milestones m on m.id = q.milestone_id where q.project_id = $1 order by m.position', [pid]);
    expect(qs).toEqual([{ title: '목차', position: 0 }, { title: '표지 시안', position: 1 }]);
    const status = async () => (await t.rows<{ status: string }>(A, 'select status from public.project_drafts where id = $1', [d]))[0].status;
    expect(await status()).toBe('open');
    await t.rpc(A, 'public.accept_draft($1, 1, $2::jsonb)', [d, final('plot-b')]);
    expect(await status()).toBe('accepted');
  });

  it('중간에 실패하면 아무것도 남지 않는다', async () => {
    const d = await t.rpc<string>(A, `public.save_draft($1::jsonb, 'questions')`, [plan()]);
    const before = await count(A);
    await expect(t.rpc(A, 'public.accept_draft($1, 0, $2::jsonb)', [d, final('plot-c', { quests: [{ title: '' }] })])).rejects.toThrow();
    await expect(t.rpc(A, 'public.accept_draft($1, 0, $2::jsonb)', [d, final('plot-a')])).rejects.toThrow(/duplicate key/);
    await expect(t.rpc(A, 'public.accept_draft($1, 0, $2::jsonb)', [d, final('plot-c', { target_date: '2026-01-01' })])).rejects.toThrow(/invalid dates/);
    expect(await count(A)).toBe(before);
  });

  it('형식이 다르거나 기한이 지난 초안은 받지 않는다', async () => {
    await expect(t.rpc(A, `public.save_draft('{"projects":[]}'::jsonb, 'my_ai')`)).rejects.toThrow(/bad draft/);
    const d = await t.rpc<string>(A, `public.save_draft($1::jsonb, 'my_ai')`, [plan()]);
    await t.db.query(`update public.project_drafts set expires_at = now() - interval '1 day' where id = $1`, [d]);
    expect((await t.rows(A, 'select id from public.project_drafts where id = $1', [d])).length).toBe(0);
  });
});
