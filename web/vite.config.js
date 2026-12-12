import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
const roomServer = `http://localhost:${process.env.PORT || 3001}`;
/** A room link needs the game view and the board at once; start both downloads beside the entry script. */
const preloadGame = {
  name: 'preload-game',
  transformIndexHtml: { order: 'post', handler(html, { bundle }) {
    const files = Object.values(bundle || {});
    const app = files.find(file => file.type === 'chunk' && Object.keys(file.modules).some(id => id.endsWith('/src/App.svelte')));
    const board = files.find(file => file.type === 'asset' && /^assets\/board-[\w-]+\.webp$/.test(file.fileName));
    if (!app || !board) return html;
    const links = [['modulepreload', app.fileName], ...[...(app.viteMetadata?.importedCss || [])].map(file => ['preload', file, 'style']), ['preload', board.fileName, 'image']];
    const script = `if(/[?&]room=/.test(location.search))for(const[r,h,a]of ${JSON.stringify(links)}){const l=document.createElement('link');l.rel=r;l.href='/'+h;if(a)l.as=a;if(a!=='image')l.crossOrigin='';document.head.append(l)}`;
    return { html, tags: [{ tag: 'script', children: script, injectTo: 'head-prepend' }] };
  } },
};
// Room files contain private seat tokens. Never serve them as Vite source files.
const state = resolve((process.env.STORMY_STATE || 'rooms').replace(/\.json$/, ''));
const deny = ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/rooms/**', '**/scenarios/**', state + '/**'];
export default defineConfig({ plugins: [svelte(), preloadGame], server: { fs: { deny }, warmup: { clientFiles: ['./src/App.svelte'] }, proxy: { '/api/state': roomServer, '/api/sessions': roomServer, '/api/dev': roomServer, '/api/bot-policies': roomServer, '/resume': roomServer, '/room': roomServer, '/join': roomServer, '/ws': { target: roomServer, ws: true } } } });
