// Validates the extension before packaging:
//  - manifest.json parses and its version matches package.json
//  - every file the manifest / popup references exists
//  - every .js file passes `node --check`
//  - contribution rules from README 協作規則 that a script can enforce
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { EXT_DIR, listFiles, readManifest, readPackage } from './lib.mjs';

export function check({ quiet = false } = {}) {
  const errors = [];
  const log = (...a) => { if (!quiet) console.log(...a); };

  let manifest;
  try {
    manifest = readManifest();
  } catch (e) {
    throw new Error(`manifest.json is not valid JSON: ${e.message}`);
  }
  const pkg = readPackage();

  if (manifest.manifest_version !== 3) errors.push('manifest_version must be 3');
  if (manifest.version !== pkg.version) {
    errors.push(`version mismatch: package.json ${pkg.version} vs manifest.json ${manifest.version} (run "npm run sync-version")`);
  }

  const referenced = new Set();
  const add = (p) => { if (typeof p === 'string') referenced.add(p); };
  Object.values(manifest.icons || {}).forEach(add);
  Object.values(manifest.action?.default_icon || {}).forEach(add);
  add(manifest.action?.default_popup);
  add(manifest.background?.service_worker);
  for (const cs of manifest.content_scripts || []) {
    (cs.js || []).forEach(add);
    (cs.css || []).forEach(add);
  }

  // Local scripts / styles linked from the popup page.
  if (manifest.action?.default_popup) {
    const popupPath = manifest.action.default_popup;
    const popupDir = popupPath.split('/').slice(0, -1).join('/');
    const html = readFileSync(join(EXT_DIR, popupPath), 'utf8');
    for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      const ref = m[1];
      if (/^(https?:|data:|#)/.test(ref)) continue;
      add(new URL(ref, `file:///x/${popupDir}/`).pathname.replace(/^\/x\//, ''));
    }
  }

  for (const rel of referenced) {
    if (!existsSync(join(EXT_DIR, rel))) errors.push(`missing file referenced by extension: ${rel}`);
  }

  const jsFiles = listFiles(EXT_DIR).filter((f) => f.endsWith('.js'));
  for (const rel of jsFiles) {
    const res = spawnSync(process.execPath, ['--check', join(EXT_DIR, rel)], { encoding: 'utf8' });
    if (res.status !== 0) errors.push(`syntax error in ${rel}:\n${res.stderr.trim()}`);
  }

  errors.push(...checkNoNetwork(jsFiles), ...checkNoDependencies(pkg), ...checkGmailScope(), ...checkDefaultSettings());

  if (errors.length) {
    throw new Error(`Extension check failed:\n- ${errors.join('\n- ')}`);
  }
  log(`✔ manifest v${manifest.version}, ${referenced.size} referenced files, ${jsFiles.length} scripts OK`);
  return { manifest, pkg };
}

const NETWORK_API = /\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bsendBeacon\b|\bimportScripts\b/;

function checkNoNetwork(jsFiles) {
  const errors = [];
  for (const rel of jsFiles) {
    readFileSync(join(EXT_DIR, rel), 'utf8').split('\n').forEach((line, i) => {
      const m = line.match(NETWORK_API);
      if (m) errors.push(`${rel}:${i + 1} uses ${m[0].trim()}: the extension must not make network requests; keep all processing local`);
    });
  }
  return errors;
}

function checkNoDependencies(pkg) {
  return ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']
    .filter((k) => Object.keys(pkg[k] || {}).length)
    .map((k) => `package.json has ${k}: scripts/ use Node built-ins only; drop the package or explain why in the PR`);
}

// Gmail rules live only in theme-gmail.css, each selector under html.to-theme-gmail.
// The one exception is the default (non-Gmail) hiding of .to-gm-only parts.
function checkGmailScope() {
  const errors = [];
  const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
  if (/to-theme-gmail/.test(strip(readFileSync(join(EXT_DIR, 'src/outlook.css'), 'utf8')))) {
    errors.push('src/outlook.css mentions .to-theme-gmail: put Gmail overrides in src/theme-gmail.css');
  }
  const css = strip(readFileSync(join(EXT_DIR, 'src/theme-gmail.css'), 'utf8'));
  let prelude = '';
  for (const ch of css) {
    if (ch === '{') {
      const sel = prelude.trim();
      if (sel && !sel.startsWith('@') && !/^(from|to|\d+%)\b/.test(sel)) {
        for (const s of sel.split(',').map((x) => x.trim())) {
          if (!s.startsWith('html.to-theme-gmail') && s !== '.to-gm-only') {
            errors.push(`src/theme-gmail.css selector "${s}" is not scoped: prefix it with html.to-theme-gmail`);
          }
        }
      }
      prelude = '';
    } else if (ch === '}' || ch === ';') {
      prelude = '';
    } else {
      prelude += ch;
    }
  }
  return errors;
}

const SETTINGS_FILES = ['src/background.js', 'src/content.js', 'popup/popup.js'];

function checkDefaultSettings() {
  const read = (rel) => {
    const m = readFileSync(join(EXT_DIR, rel), 'utf8').match(/DEFAULT_SETTINGS\s*=\s*\{([\s\S]*?)\};/);
    return m ? m[1].split('\n').map((l) => l.trim().replace(/,$/, '')).filter(Boolean).join('\n') : null;
  };
  const [first, ...rest] = SETTINGS_FILES;
  const base = read(first);
  if (base === null) return [`${first} has no DEFAULT_SETTINGS`];
  return rest
    .filter((rel) => read(rel) !== base)
    .map((rel) => `${rel} DEFAULT_SETTINGS differs from ${first}: keep all three copies (${SETTINGS_FILES.join(', ')}) identical`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    check();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
