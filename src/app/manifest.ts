import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'The Morning Edition',
    short_name: 'Morning',
    description:
      'A calm personal morning front page combining local weather, daily tasks, schedule, electricity prices, markets, and curated dispatches.',
    start_url: '/',
    display: 'standalone',
    background_color: '#121315',
    theme_color: '#121315',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
