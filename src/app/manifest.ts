import type { MetadataRoute } from 'next';

/** 홈 화면 앱(포켓). iOS는 공유 → ‘홈 화면에 추가’ 뒤에만 푸시를 받을 수 있다 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/pocket',
    name: 'SideTown 포켓',
    short_name: 'SideTown',
    description: '오늘의 퀘스트를 기록하고 끝내면 마을이 자라요',
    lang: 'ko',
    start_url: '/pocket',
    scope: '/',
    display: 'standalone',
    background_color: '#0e111b',
    theme_color: '#0e111b',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [{ name: '빠른 추가', url: '/pocket?add=1', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] }],
    // 안드로이드: 다른 앱의 ‘공유 → SideTown’이 빠른 추가로 들어온다(iOS는 지원하지 않음)
    share_target: { action: '/pocket', method: 'GET', params: { title: 'share_title', text: 'share_text', url: 'share_url' } },
  } as MetadataRoute.Manifest;
}
