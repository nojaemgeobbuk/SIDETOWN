/** 캘린더 구독(.ics, RFC 5545). 퀘스트·마감일을 종일 일정으로 내보낸다 */
import { addDays } from './schedule';

export interface CalendarEvent {
  kind: 'quest' | 'milestone' | 'project';
  id: string;
  title: string;
  project: string;
  date: string;
  minutes: number | null;
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** 한 줄은 75바이트까지. 한글이 중간에서 잘리지 않게 글자 단위로 접는다 */
export function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > 74) {
      out.push(cur);
      cur = '';
      size = 0;
    }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function toIcs(events: CalendarEvent[], origin: string, now = new Date()): string {
  const day = (d: string) => d.replace(/-/g, '');
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SideTown//Pocket//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:SideTown', 'X-WR-TIMEZONE:Asia/Seoul', 'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H'];
  for (const e of events) {
    const name = e.kind === 'quest' ? `${e.title}${e.minutes ? ` (${e.minutes}분)` : ''}` : e.kind === 'milestone' ? `[마감] ${e.title}` : `[목표일] ${e.title}`;
    lines.push(
      'BEGIN:VEVENT', `UID:${e.kind}-${e.id}@sidetown`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${day(e.date)}`, `DTEND;VALUE=DATE:${day(addDays(e.date, 1))}`,
      `SUMMARY:${esc(name)}`, `DESCRIPTION:${esc(e.project)}`, `URL:${origin}/pocket`, 'TRANSP:TRANSPARENT', 'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
