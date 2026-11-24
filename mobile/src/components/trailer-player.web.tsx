import { createElement } from 'react';

// Web preview: a plain YouTube iframe (WebView isn't available on web).
export function TrailerPlayer({ videoId }: { videoId: string }) {
  return createElement('iframe', {
    src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&playsinline=1&rel=0&modestbranding=1`,
    title: 'Trailer',
    allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
    allowFullScreen: true,
    style: { position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 },
  });
}
