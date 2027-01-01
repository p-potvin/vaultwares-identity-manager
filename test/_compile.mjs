/** Compiles one TypeScript entry (and what it imports) to plain ES modules for a Node test. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, rmSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function compile(entries, outName) {
    const outDir = join(ROOT, outName);
    rmSync(outDir, { recursive: true, force: true });
    mkdirSync(outDir, { recursive: true });
    execFileSync(process.execPath, [
        join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc'),
        ...entries.map(e => join(ROOT, e)),
        '--outDir', outDir, '--rootDir', join(ROOT, 'src'),
        '--module', 'ES2020', '--target', 'ES2020',
        '--moduleResolution', 'bundler', '--lib', 'ES2020,DOM',
        '--strict', '--skipLibCheck', '--esModuleInterop', '--types', 'chrome',
    ], { stdio: 'inherit' });

    // tsc leaves extensionless relative imports, which Node will not resolve.
    const rewrite = dir => {
        for (const name of readdirSync(dir)) {
            const full = join(dir, name);
            if (statSync(full).isDirectory()) { rewrite(full); continue; }
            if (!name.endsWith('.js')) continue;
            writeFileSync(full, readFileSync(full, 'utf8').replace(
                /((?:from|import)\s*\(?)'(\.{1,2}\/[^']+)'/g,
                (whole, lead, spec) => {
                    if (spec.endsWith('.js')) return whole;
                    const target = join(dirname(full), spec);
                    return `${lead}'${spec}${existsSync(`${target}.js`) ? '.js' : '/index.js'}'`;
                },
            ));
        }
    };
    rewrite(outDir);
    return { outDir, clean: () => rmSync(outDir, { recursive: true, force: true }) };
}

export function checker() {
    const results = [];
    return {
        check(name, ok, detail = '') {
            results.push({ name, ok: !!ok });
            console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
        },
        finish() {
            const failed = results.filter(r => !r.ok);
            console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
            if (failed.length) process.exitCode = 1;
        },
    };
}
