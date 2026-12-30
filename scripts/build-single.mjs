// Builds the game and inlines it into one self-contained file: LootLoop.html.
// Open it directly in a browser, host it anywhere, or publish it as the shared link.
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

execSync('npx vite build', { stdio: 'inherit' });
const assets = readdirSync('dist/assets');
const js = readFileSync(`dist/assets/${assets.find((f) => f.endsWith('.js'))}`, 'utf8').replace(/<\/script/gi, '<\\/script');
const css = readFileSync(`dist/assets/${assets.find((f) => f.endsWith('.css'))}`, 'utf8');
const html = readFileSync('dist/index.html', 'utf8'); // the built page: development-only markup already stripped
const body = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>')).replace(/<script[^>]*src=[^>]*><\/script>/g, '').trim();

const out = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<title>LootLoop</title>
<meta name="description" content="A one-thumb phone arcade heist: steal museum treasure, watch each stolen spot turn into a gate, pay your way through, and escape through the portal before the guard catches you.">
<meta name="claude:search" content="A one-thumb mobile arcade game: a top-down museum heist where every treasure you steal turns its spot into a locked gate. Swipe to run, double-tap to dash, pay through gates and escape through the portal before the guard catches you. Unlock outfits for your thief with Tokens earned from escapes. Every room flips over to reveal a new procedurally built museum. Dark museum rooms with simple glowing shapes. A browser maze-chase game with risk-versus-reward banking.">
<meta name="theme-color" content="#0c0b0a">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="LootLoop">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon-192.png">
<link rel="apple-touch-icon" href="icon-180.png">
<style>
:root { color-scheme: dark; }
${css}
</style>
</head>
<body>
${body}
<script type="module">
${js}
</script>
</body>
</html>
`;
writeFileSync('LootLoop.html', out);
console.log(`LootLoop.html ${(out.length / 1024).toFixed(1)} KB`);
