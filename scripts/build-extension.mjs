import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

/**
 * Bundles the standalone Manifest V3 Chrome Extension into extension-dist/
 * while reusing the exact shared Phase 2 masking engine from src/engine/.
 */
const ROOT = process.cwd();
const EXT_DIR = path.join(ROOT, 'extension');
const OUT_DIR = path.join(ROOT, 'extension-dist');

// Ensure icons exist before copying
const sampleIcon = path.join(EXT_DIR, 'icons/aegismask-active-32.png');
if (!fs.existsSync(sampleIcon)) {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/generate-extension-icons.mjs')], {
    stdio: 'inherit',
  });
}

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

// Bundle TypeScript extension entry points reusing src/engine/*
await Promise.all([
  build({
    entryPoints: [path.join(EXT_DIR, 'src/background.ts')],
    outfile: path.join(OUT_DIR, 'background.js'),
    bundle: true,
    format: 'esm',
    target: 'chrome120',
    platform: 'browser',
    minify: false,
  }),
  build({
    entryPoints: [path.join(EXT_DIR, 'src/content-script.ts')],
    outfile: path.join(OUT_DIR, 'content-script.js'),
    bundle: true,
    format: 'iife',
    target: 'chrome120',
    platform: 'browser',
    minify: false,
  }),
  build({
    entryPoints: [path.join(EXT_DIR, 'src/popup.ts')],
    outfile: path.join(OUT_DIR, 'popup.js'),
    bundle: true,
    format: 'iife',
    target: 'chrome120',
    platform: 'browser',
    minify: false,
  }),
]);

// Copy static extension assets
const staticFiles = ['manifest.json', 'popup.html', 'popup.css', 'README.md'];
for (const file of staticFiles) {
  fs.copyFileSync(path.join(EXT_DIR, file), path.join(OUT_DIR, file));
}

fs.cpSync(path.join(EXT_DIR, 'icons'), path.join(OUT_DIR, 'icons'), {
  recursive: true,
});

// Copy local test AI page for convenient offline inspection
const testPageSrc = path.join(ROOT, 'public/extension-test-ai.html');
if (fs.existsSync(testPageSrc)) {
  fs.mkdirSync(path.join(OUT_DIR, 'test-page'), { recursive: true });
  fs.copyFileSync(testPageSrc, path.join(OUT_DIR, 'test-page/extension-test-ai.html'));
}

console.log('Built AegisMask Chrome Extension (MV3) into extension-dist/');
