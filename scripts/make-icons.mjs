// 앱 아이콘 만들기: 마을의 완성된 공방 그림 + 밤하늘. 다시 만들 때만 실행 → node scripts/make-icons.mjs
import sharp from 'sharp';

const SRC = 'public/assets/town/workshop-s3.png';
const bg = (s) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2236"/><stop offset="1" stop-color="#0e111b"/></linearGradient>
  <radialGradient id="h" cx=".5" cy=".62" r=".5"><stop offset="0" stop-color="#f4b03e" stop-opacity=".42"/><stop offset="1" stop-color="#f4b03e" stop-opacity="0"/></radialGradient></defs>
  <rect width="100%" height="100%" fill="url(#g)"/><rect width="100%" height="100%" fill="url(#h)"/></svg>`);

async function icon(size, scale, out) {
  const w = Math.round(size * scale);
  const art = await sharp(SRC).trim().resize(w, w, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  await sharp(bg(size)).composite([{ input: art, gravity: 'center' }]).png({ palette: true }).toFile(`public/icons/${out}`);
}
await icon(192, 0.84, 'icon-192.png');
await icon(512, 0.84, 'icon-512.png');
await icon(512, 0.62, 'maskable-512.png'); // 원·물방울로 잘려도 안전한 여백
await icon(180, 0.8, 'apple-touch-icon.png');
// 안드로이드 상태 표시줄용 흰색 실루엣
await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24"><path fill="#fff" d="M12 3 2.5 9.4V21H9v-6h6v6h6.500V9.4z"/></svg>')).png().toFile('public/icons/badge-96.png');
