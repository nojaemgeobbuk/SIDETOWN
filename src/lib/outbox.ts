'use client';

/**
 * 기기 안 보낼 함(IndexedDB). 완료·추가처럼 한 번의 탭으로 끝나는 일은 먼저 화면에 반영하고 여기 쌓았다가,
 * 연결되면 순서대로 보낸다. 요청마다 같은 중복 방지 키를 다시 쓰므로 두 번 보내도 보상·퀘스트가 두 번 생기지 않는다.
 * 사용자별로 나눠 담아, 같은 기기에서 다른 계정으로 로그인해도 섞이지 않는다.
 */
export interface OutboxOp {
  id?: number;
  user: string;
  fn: string;
  args: Record<string, unknown>;
  at: number;
}

export type Send = (op: OutboxOp) => Promise<void>;

const DB = 'sidetown-pocket';
const STORE = 'outbox';
const SNAP = 'snapshot';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
      r.result.createObjectStore(SNAP);
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const req = fn(tx.objectStore(store));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function pendingOps(user: string): Promise<OutboxOp[]> {
  try {
    return (await run<OutboxOp[]>(STORE, 'readonly', (s) => s.getAll())).filter((o) => o.user === user);
  } catch {
    return [];
  }
}

/** 연결 문제라 나중에 다시 보내면 되는 오류인가(그 밖의 오류는 서버가 거절한 것) */
export function isTransient(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const m = e instanceof Error ? e.message : String(e);
  // 로그인 만료도 다시 로그인하면 보낼 수 있으므로 버리지 않는다
  return /Failed to fetch|NetworkError|Load failed|fetch failed|network|timeout|not authenticated|JWT|50[234]/i.test(m);
}

let flushing: Promise<number> | null = null;

/** 쌓인 것을 순서대로 보낸다. 남은 개수를 돌려준다. 연결 문제면 멈추고, 서버가 거절한 것은 빼고 알린다 */
export function flushOutbox(user: string, send: Send, onRejected: (op: OutboxOp, e: unknown) => void): Promise<number> {
  flushing ??= (async () => {
    try {
      for (;;) {
        const ops = await pendingOps(user);
        if (!ops.length) return 0;
        const op = ops[0];
        try {
          await send(op);
        } catch (e) {
          if (isTransient(e)) return ops.length;
          onRejected(op, e);
        }
        await run(STORE, 'readwrite', (s) => s.delete(op.id!));
      }
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

/** 보낼 함에 넣는다. IndexedDB를 쓸 수 없으면(사생활 보호 모드 등) false → 호출한 쪽이 바로 보낸다 */
export async function enqueue(op: Omit<OutboxOp, 'id' | 'at'>): Promise<boolean> {
  try {
    await run(STORE, 'readwrite', (s) => s.add({ ...op, at: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

/** 마지막으로 본 상태. 포켓이 빈 화면 없이 바로 열리고, 연결이 없어도 오늘 목록이 보인다 */
export async function saveSnapshot(user: string, data: unknown): Promise<void> {
  try {
    await run(SNAP, 'readwrite', (s) => s.put(data, user));
  } catch {
    /* 저장하지 못해도 동작에는 문제없다 */
  }
}
export async function readSnapshot<T>(user: string): Promise<T | null> {
  try {
    return ((await run(SNAP, 'readonly', (s) => s.get(user))) as T | undefined) ?? null;
  } catch {
    return null;
  }
}
