// 앱이 부르는 RPC의 이름·인자가 실제 DB 함수와 맞고, 로그인 사용자에게 실행 권한이 있는지 대조한다
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { makeDb } from './harness';

const SRC = path.resolve(import.meta.dirname, '../../src');
const files = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(path.join(d, f)).isDirectory() ? files(path.join(d, f)) : /\.tsx?$/.test(f) && !/\.test\./.test(f) ? [path.join(d, f)] : []));

it('RPC 이름·인자·권한', async () => {
  const { db } = await makeDb([]);
  const { rows } = await db.query<{ name: string; args: string[] | null; optional: number; ok: boolean }>(
    `select proname as name, proargnames as args, pronargdefaults as optional, has_function_privilege('authenticated', oid, 'execute') as ok from pg_proc where pronamespace = 'public'::regnamespace`);
  const fns = new Map(rows.map((r) => [r.name, r]));
  const service = ['claim_notifications', 'finish_notifications'];
  const calls: { fn: string; args: string[]; file: string }[] = [];
  for (const file of files(SRC)) {
    const s = readFileSync(file, 'utf8');
    for (const m of s.matchAll(/(?:\brpc(?:<[^(]*>)?|queued)\(\s*'(\w+)'/g)) {
      // 여는 괄호부터 짝이 맞는 곳까지가 이 호출이다
      let depth = 1;
      let i = m.index + m[0].length;
      while (i < s.length && depth) depth += '({['.includes(s[i]) ? 1 : ')}]'.includes(s[i]) ? -1 : 0, i++;
      calls.push({ fn: m[1], args: [...new Set([...s.slice(m.index, i).matchAll(/[{,]\s*(p(?:_\w+)?)\s*(?=[:,}])/g)].map((x) => x[1]))], file: path.basename(file) });
    }
  }
  expect(calls.length).toBeGreaterThan(40);
  for (const c of calls) {
    const f = fns.get(c.fn);
    expect(f, `${c.file}: ${c.fn} 없음`).toBeTruthy();
    if (!service.includes(c.fn)) expect(f!.ok, `${c.fn} 실행 권한`).toBe(true);
    const want = f!.args ?? [];
    expect(c.args.filter((a) => a !== 'p' || want.includes('p')).filter((a) => !want.includes(a)), `${c.fn}에 없는 인자`).toEqual([]);
    expect(want.slice(0, want.length - f!.optional).filter((a) => !c.args.includes(a)), `${c.fn}에 빠진 인자`).toEqual([]);
  }
}, 60_000);
