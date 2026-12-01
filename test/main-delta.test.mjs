import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

async function fixture(t) {
    const root = await mkdtemp(join(tmpdir(), 'ats-delta-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const fakeSdk = join(root, 'node_modules', 'apify');
    await mkdir(fakeSdk, { recursive: true });
    await Promise.all([
        copyFile(new URL('../src/main.js', import.meta.url), join(root, 'main.js')),
        copyFile(new URL('../src/parsers.js', import.meta.url), join(root, 'parsers.js')),
        writeFile(join(root, 'package.json'), '{"type":"module"}'),
        writeFile(join(fakeSdk, 'package.json'), '{"type":"module","exports":"./index.js"}'),
        writeFile(join(fakeSdk, 'index.js'), 'export const Actor = globalThis.__atsTestActor; export const log = { info() {}, warning() {}, error() {} };'),
    ]);

    const previousFetch = globalThis.fetch;
    t.after(() => {
        globalThis.fetch = previousFetch;
        delete globalThis.__atsTestActor;
    });
    globalThis.fetch = async () => ({
        ok: true,
        json: async () => ({ jobs: [{ id: 1, title: 'Engineer' }, { id: 2, title: 'Designer' }] }),
    });

    let seen = [];
    let runNumber = 0;
    let input;
    let writes;
    let responses;
    globalThis.__atsTestActor = {
        init: async () => {},
        on() {},
        getInput: async () => input,
        openKeyValueStore: async () => ({
            getValue: async () => [...seen],
            setValue: async (_, ids) => { seen = [...ids]; },
        }),
        pushData: async (item, eventName) => {
            assert.equal(eventName, 'job-result');
            const result = responses.shift() ?? { chargedCount: 0, eventChargeLimitReached: false };
            if (!result.eventChargeLimitReached || result.chargedCount > 0) writes.push(item.jobId);
            return result;
        },
        exit: async () => {},
    };
    const entry = pathToFileURL(join(root, 'main.js')).href;
    return async (maxItems, charges = []) => {
        input = { onlyNewJobs: true, maxItems };
        writes = [];
        responses = [...charges];
        await import(entry + '?run=' + ++runNumber);
        return { writes, seen: [...seen] };
    };
}

test('maxItems leaves unpushed jobs available for the next Actor run', async (t) => {
    const run = await fixture(t);
    assert.deepEqual(await run(1), { writes: ['1'], seen: ['greenhouse:stripe:1'] });
    assert.deepEqual(await run(2), { writes: ['2'], seen: ['greenhouse:stripe:1', 'greenhouse:stripe:2'] });
    assert.deepEqual((await run(2)).writes, []);
});

test('zero-write budget rejection does not mark a job seen', async (t) => {
    const run = await fixture(t);
    assert.deepEqual(await run(2, [
        { chargedCount: 1, eventChargeLimitReached: false },
        { chargedCount: 0, eventChargeLimitReached: true },
    ]), { writes: ['1'], seen: ['greenhouse:stripe:1'] });
    assert.deepEqual((await run(2)).writes, ['2']);
});

test('the last paid write counts even when it reaches the budget limit', async (t) => {
    const run = await fixture(t);
    assert.deepEqual(await run(2, [{ chargedCount: 1, eventChargeLimitReached: true }]),
        { writes: ['1'], seen: ['greenhouse:stripe:1'] });
    assert.deepEqual((await run(2)).writes, ['2']);
});
