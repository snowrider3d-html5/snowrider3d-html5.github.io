import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, 'dist');
const wasmPath = path.join(__dirname, 'target/wasm32-unknown-unknown/release/snowrider3d_engine.wasm');
const serveMode = process.argv.includes('--serve');

function sanitizeTag(raw) {
  const trimmed = String(raw || '').trim();
  return /^[a-zA-Z0-9_-]{1,64}$/.test(trimmed) ? trimmed : '';
}

async function copyDirIfExists(from, to) {
  try {
    const stat = await fs.stat(from);
    if (!stat.isDirectory()) return;
  } catch {
    return;
  }
  await fs.mkdir(to, { recursive: true });
  const entries = await fs.readdir(from, { withFileTypes: true });
  for (const entry of entries) {
    const s = path.join(from, entry.name);
    const d = path.join(to, entry.name);
    if (entry.isDirectory()) {
      await copyDirIfExists(s, d);
    } else {
      await fs.copyFile(s, d);
    }
  }
}

async function copyStatic(siteUrl) {
  await fs.mkdir(distDir, { recursive: true });
  await fs.copyFile(wasmPath, path.join(distDir, 'snowrider3d_engine.wasm'));

  let html = await fs.readFile(path.join(__dirname, 'src/index.html'), 'utf8');
  html = html.replaceAll('https://snowrider3d-html5.github.io', siteUrl);
  await fs.writeFile(path.join(distDir, 'index.html'), html, 'utf8');
  await fs.copyFile(path.join(__dirname, 'src/styles.css'), path.join(distDir, 'styles.css'));
  await fs.copyFile(path.join(__dirname, 'src/favicon.svg'), path.join(distDir, 'favicon.svg'));
  await fs.copyFile(path.join(__dirname, 'src/og-card.svg'), path.join(distDir, 'og-card.svg'));
  await copyDirIfExists(path.join(__dirname, 'src/images'), path.join(distDir, 'images'));

  await fs.writeFile(
    path.join(distDir, 'robots.txt'),
    `User-agent: *\nAllow: /\nSitemap: ${siteUrl}/sitemap.xml\n`,
    'utf8'
  );
  const lastmod = new Date().toISOString().slice(0, 10);
  await fs.writeFile(
    path.join(distDir, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${siteUrl}/</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n  </url>\n</urlset>\n`,
    'utf8'
  );
}

async function run() {
  await fs.access(wasmPath);
  const tag = sanitizeTag(process.env.AMAZON_AFFILIATE_TAG || '');
  const siteUrl = (process.env.SITE_URL || 'https://snowrider3d-html5.github.io').replace(/\/+$/, '');

  await fs.rm(distDir, { recursive: true, force: true });
  await copyStatic(siteUrl);

  const buildOptions = {
    entryPoints: [path.join(__dirname, 'src/main.ts')],
    bundle: true,
    minify: !serveMode,
    format: 'esm',
    outfile: path.join(distDir, 'app.js'),
    define: {
      __AMAZON_AFFILIATE_TAG__: JSON.stringify(tag),
    },
  };

  if (serveMode) {
    const ctx = await esbuild.context(buildOptions);
    const { host, port } = await ctx.serve({ servedir: distDir, port: 4176 });
    console.log(`snowrider3d-html5 preview at http://${host}:${port}`);
  } else {
    await esbuild.build(buildOptions);
    console.log(
      `[snowrider3d-html5] Built dist/ with snowrider3d_engine.wasm (AMAZON_AFFILIATE_TAG=${tag ? JSON.stringify(tag) : '""'})`
    );
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
