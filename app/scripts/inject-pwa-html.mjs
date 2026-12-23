import fs from 'node:fs';
import path from 'node:path';

const htmlPath = path.resolve(process.cwd(), 'dist', 'index.html');
if (!fs.existsSync(htmlPath)) {
  console.error('dist/index.html not found at', htmlPath);
  process.exit(1);
}

let html = fs.readFileSync(htmlPath, 'utf8');

// Ensure viewport-fit=cover so iOS PWA fills edge-to-edge under the notch/home bar
html = html.replace(
  /<meta name="viewport" content="[^"]*"\s*\/?>/i,
  '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, shrink-to-fit=no, viewport-fit=cover" />'
);

const pwaHead = [
  '<link rel="manifest" href="/manifest.json" />',
  '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />',
  '<link rel="icon" type="image/png" href="/favicon.png" />',
  '<meta name="apple-mobile-web-app-capable" content="yes" />',
  '<meta name="mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />',
  '<meta name="apple-mobile-web-app-title" content="ROOM RUSH" />',
  '<meta name="theme-color" content="#0E1624" />',
  `<style id="rr-pwa-shell">
      html, body, #root {
        height: 100%;
        height: 100dvh;
        width: 100%;
        margin: 0;
        padding: 0;
        overflow: hidden;
        overscroll-behavior: none;
        background-color: #0E1624;
        -webkit-tap-highlight-color: transparent;
      }
    </style>`,
].join('\n    ');

if (!html.includes('rr-pwa-shell')) {
  html = html.replace('</head>', `    ${pwaHead}\n  </head>`);
}

fs.writeFileSync(htmlPath, html, 'utf8');
console.log('Injected PWA fullscreen tags into dist/index.html');
