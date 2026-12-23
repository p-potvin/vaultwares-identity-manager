/**
 * Sync batching and manifest permission regression tests.
 * Run with: node test/sync-batching.mjs
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, rmSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(ROOT, '.vw-sync-test-build');
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

function build() {
    const tsc = join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
    execFileSync(process.execPath, [
        tsc,
        join(ROOT, 'src/api/sync-queue.ts'),
        '--outDir', outDir,
        '--module', 'ES2020', '--target', 'ES2020',
        '--moduleResolution', 'bundler', '--lib', 'ES2020,DOM',
        '--strict', '--skipLibCheck', '--esModuleInterop',
    ], { stdio: 'inherit' });

    function rewriteDir(dir) {
        for (const name of readdirSync(dir)) {
            const full = join(dir, name);
            if (statSync(full).isDirectory()) {
                rewriteDir(full);
            } else if (name.endsWith('.js')) {
                writeFileSync(
                    full,
                    readFileSync(full, 'utf8')
                        .replace(/from '\.\.\/types'/g, "from '../types/index.js'")
                        .replace(/from '\.\/([\w-]+)'/g, "from './$1.js'")
                        .replace(/from '\.\.\/([\w/-]+)'/g, "from '../$1.js'"),
                );
            }
        }
    }
    rewriteDir(outDir);
}

const results = [];
function check(name, ok, detail = '') {
    results.push({ name, ok: !!ok });
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}

async function main() {
    build();
    const base = pathToFileURL(join(outDir, 'api')).href;
    const syncQueue = await import(`${base}/sync-queue.js`);

    check('SYNC_PUSH_BATCH_SIZE is 200', syncQueue.SYNC_PUSH_BATCH_SIZE === 200);
    check('chunkEntries([]) -> []', syncQueue.chunkEntries([]).length === 0);

    const small = Array.from({ length: 42 }, (_, i) => i);
    const smallBatches = syncQueue.chunkEntries(small);
    check('chunkEntries(42) -> 1 batch of 42', smallBatches.length === 1 && smallBatches[0].length === 42);

    const large = Array.from({ length: 1400 }, (_, i) => i);
    const largeBatches = syncQueue.chunkEntries(large);
    check(
        'chunkEntries(1400) -> 7 batches of 200',
        largeBatches.length === 7 && largeBatches.every(b => b.length === 200),
        `batches=${largeBatches.length}`,
    );

    const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
    check(
        'manifest.json includes https://warden.vaultwares.ca/* in host_permissions',
        Array.isArray(manifest.host_permissions) && manifest.host_permissions.includes('https://warden.vaultwares.ca/*'),
    );

    const failed = results.filter(r => !r.ok);
    console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
    if (failed.length) {
        console.log(`FAILED: ${failed.map(f => f.name).join(', ')}`);
        process.exitCode = 1;
    }
}

try {
    await main();
} finally {
    rmSync(outDir, { recursive: true, force: true });
}
