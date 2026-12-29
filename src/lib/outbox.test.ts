import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { enqueue, flushOutbox, isTransient, pendingOps, readSnapshot, saveSnapshot } from './outbox';

const op = (user: string, n: number) => ({ user, fn: 'complete_quest', args: { n } });

describe('보낼 함', () => {
  it('연결이 끊기면 순서대로 남겨 두고, 돌아오면 보낸다', async () => {
    await enqueue(op('a', 1));
    await enqueue(op('a', 2));
    const sent: unknown[] = [];
    let online = false;
    const send = async (o: { args: Record<string, unknown> }) => {
      if (!online) throw new Error('Failed to fetch');
      sent.push(o.args.n);
    };
    expect(await flushOutbox('a', send, () => undefined)).toBe(2);
    online = true;
    expect(await flushOutbox('a', send, () => undefined)).toBe(0);
    expect(sent).toEqual([1, 2]);
  });
  it('서버가 거절한 것은 빼고 다음 것을 보낸다', async () => {
    await enqueue(op('a', 3));
    await enqueue(op('a', 4));
    const sent: unknown[] = [];
    const rejected: unknown[] = [];
    await flushOutbox('a', async (o) => {
      if (o.args.n === 3) throw new Error('forbidden');
      sent.push(o.args.n);
    }, (o) => rejected.push(o.args.n));
    expect([sent, rejected]).toEqual([[4], [3]]);
    expect(await pendingOps('a')).toEqual([]);
  });
  it('다른 계정의 것은 보내지 않는다', async () => {
    await enqueue(op('b', 9));
    const sent: unknown[] = [];
    await flushOutbox('a', async (o) => void sent.push(o), () => undefined);
    expect(sent).toEqual([]);
    expect((await pendingOps('b')).length).toBe(1);
  });
  it('동시에 불러도 한 번씩만 보낸다', async () => {
    await enqueue(op('c', 1));
    let n = 0;
    const send = async () => void n++;
    await Promise.all([flushOutbox('c', send, () => undefined), flushOutbox('c', send, () => undefined)]);
    expect(n).toBe(1);
  });
  it('연결 오류와 거절을 가른다', () => {
    expect(isTransient(new Error('TypeError: Load failed'))).toBe(true);
    expect(isTransient(new Error('JWT expired'))).toBe(true);
    expect(isTransient(new Error('quest done'))).toBe(false);
  });
  it('마지막 상태를 계정별로 기억한다', async () => {
    await saveSnapshot('a', { xp: 5 });
    expect(await readSnapshot('a')).toEqual({ xp: 5 });
    expect(await readSnapshot('z')).toBeNull();
  });
});
