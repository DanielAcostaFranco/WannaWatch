import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

// Plays a YouTube trailer inside the app (privacy-enhanced youtube-nocookie embed) instead of
// sending people out to YouTube. The page is given an https origin because YouTube refuses
// embeds that arrive without one (player error 153).
const ORIGIN = 'https://wannawatch.app';

export function TrailerPlayer({ videoId }: { videoId: string }) {
  const src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&playsinline=1&rel=0&modestbranding=1&origin=${encodeURIComponent(ORIGIN)}`;
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}iframe{position:absolute;inset:0;width:100%;height:100%;border:0}</style></head>
<body><iframe src="${src}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></body></html>`;
  return (
    <WebView
      style={StyleSheet.absoluteFill}
      source={{ html, baseUrl: ORIGIN }}
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      allowsFullscreenVideo
      allowsPictureInPictureMediaPlayback
      javaScriptEnabled
      scrollEnabled={false}
      bounces={false}
      originWhitelist={['*']}
      setSupportMultipleWindows={false}
    />
  );
}
