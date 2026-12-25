#!/usr/bin/env node
// Zero-dependency offline bundler: compiles index.html + src/styles.css + src/**/*.js
// into a single self-contained dist/synth-aleph.html file with zero external URLs.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const srcDir = path.join(rootDir, 'src');
const outDir = path.join(rootDir, 'dist');
const outFile = path.join(outDir, 'synth-aleph.html');

function resolveModule(fromFile, spec) {
  const dir = path.dirname(fromFile);
  let target = path.resolve(dir, spec);
  if (!target.endsWith('.js')) target += '.js';
  if (!fs.existsSync(target)) {
    throw new Error(`Cannot resolve import "${spec}" from "${fromFile}" -> "${target}"`);
  }
  return target;
}

function stripExportsAndRewriteImports(code, filePath, moduleIdMap) {
  const imports = [];

  // 1. Transform import statements (including multi-line named imports, default, namespace)
  let out = code.replace(
    /^\s*import\s+([\s\S]*?)\s+from\s+['"](\.[^'"]+)['"]\s*;?/gm,
    (_, clause, spec) => {
      const target = resolveModule(filePath, spec);
      const id = moduleIdMap.get(target);
      imports.push(id);
      const trimmed = clause.trim();
      if (trimmed.startsWith('* as ')) {
        const name = trimmed.slice(5).trim();
        return `const ${name} = __require(${JSON.stringify(id)});`;
      }
      if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        const inner = trimmed
          .slice(1, -1)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((s) => s.replace(/\s+as\s+/, ': '))
          .join(', ');
        return `const { ${inner} } = __require(${JSON.stringify(id)});`;
      }
      // Handle default or mixed "def, { a, b }"
      const mixMatch = trimmed.match(/^([A-Za-z_$][\w$]*)\s*,\s*\{([\s\S]*)\}$/);
      if (mixMatch) {
        const defName = mixMatch[1];
        const inner = mixMatch[2]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((s) => s.replace(/\s+as\s+/, ': '))
          .join(', ');
        return `const __mod_${defName} = __require(${JSON.stringify(id)}); const ${defName} = __mod_${defName}.default; const { ${inner} } = __mod_${defName};`;
      }
      return `const ${trimmed} = __require(${JSON.stringify(id)}).default;`;
    }
  );

  // Side-effect imports: import './foo.js';
  out = out.replace(/^\s*import\s+['"](\.[^'"]+)['"]\s*;?/gm, (_, spec) => {
    const target = resolveModule(filePath, spec);
    const id = moduleIdMap.get(target);
    imports.push(id);
    return `__require(${JSON.stringify(id)});`;
  });

  // 2. Transform exports and collect exported names
  const exportedNames = new Set();

  out = out.replace(
    /^export\s+(async\s+)?function\s+([A-Za-z_$][\w$]*)/gm,
    (_, asyncKw, name) => {
      exportedNames.add(name);
      return `${asyncKw || ''}function ${name}`;
    }
  );

  out = out.replace(
    /^export\s+class\s+([A-Za-z_$][\w$]*)/gm,
    (_, name) => {
      exportedNames.add(name);
      return `class ${name}`;
    }
  );

  out = out.replace(
    /^export\s+(const|let|var)\s+([A-Za-z_$][\w$]*)/gm,
    (_, kind, name) => {
      exportedNames.add(name);
      return `${kind} ${name}`;
    }
  );

  out = out.replace(/^export\s+default\s+/gm, () => {
    return `__exports.default = `;
  });

  out = out.replace(/^export\s*\{([\s\S]*?)\}\s*;?/gm, (_, list) => {
    const assigns = [];
    for (const part of list.split(',')) {
      const s = part.trim();
      if (!s) continue;
      const m = s.match(/^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/);
      if (!m) throw new Error(`Unsupported export specifier "${s}" in ${filePath}`);
      const local = m[1];
      const exported = m[2] || m[1];
      assigns.push(`__exports.${exported} = ${local};`);
    }
    return assigns.join('\n');
  });

  // Append export bindings for hoisted/declared items
  if (exportedNames.size > 0) {
    const lines = [...exportedNames].map((n) => `__exports.${n} = ${n};`);
    out += `\n${lines.join('\n')}\n`;
  }

  return { code: out, imports };
}

function collectModules(entryFile) {
  const ordered = [];
  const visited = new Set();

  function visit(file) {
    if (visited.has(file)) return;
    visited.add(file);
    const code = fs.readFileSync(file, 'utf8');
    const importMatches = [
      ...code.matchAll(/^\s*import\s+(?:[\s\S]*?\s+from\s+)?['"](\.[^'"]+)['"]/gm),
    ];
    for (const m of importMatches) {
      visit(resolveModule(file, m[1]));
    }
    ordered.push(file);
  }

  visit(entryFile);
  return ordered;
}

function minifyCssLight(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*([{};:,>])\s*/g, '$1')
    .replace(/;\}/g, '}')
    .replace(/\n+/g, '\n')
    .trim();
}

const entryFile = path.join(srcDir, 'main.js');
const modules = collectModules(entryFile);
const moduleIdMap = new Map();
for (const file of modules) {
  moduleIdMap.set(file, path.relative(srcDir, file).replace(/\\/g, '/'));
}

const registryEntries = [];
for (const file of modules) {
  const id = moduleIdMap.get(file);
  const raw = fs.readFileSync(file, 'utf8');
  const { code } = stripExportsAndRewriteImports(raw, file, moduleIdMap);
  // Protect against literal closing script tags inside JS strings/templates
  const safeCode = code.replace(/<\/script>/gi, '<\\/script>');
  registryEntries.push(`${JSON.stringify(id)}: function(__require, __exports) {\n${safeCode}\n}`);
}

const runtimeJs = `(() => {
const __modules = {
${registryEntries.join(',\n')}
};
const __cache = Object.create(null);
function __require(id) {
  if (__cache[id]) return __cache[id].exports;
  if (!__modules[id]) throw new Error('Module not found: ' + id);
  const mod = { exports: {} };
  __cache[id] = mod;
  __modules[id](__require, mod.exports);
  return mod.exports;
}
__require('main.js');
})();`;

const rawHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const rawCss = fs.readFileSync(path.join(srcDir, 'styles.css'), 'utf8');
const css = minifyCssLight(rawCss);

const bundledHtml = rawHtml
  .replace(
    /<link\s+rel=["']stylesheet["']\s+href=["']\.\/src\/styles\.css["']\s*\/?>/i,
    `<style>\n${css}\n</style>`
  )
  .replace(
    /<script\s+type=["']module["']\s+src=["']\.\/src\/main\.js["']\s*><\/script>/i,
    `<script>\n${runtimeJs}\n</script>`
  );

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outFile, bundledHtml, 'utf8');
const bytes = Buffer.byteLength(bundledHtml, 'utf8');
console.log(`Bundled ${modules.length} modules -> ${outFile} (${(bytes / 1024).toFixed(1)} KB)`);
