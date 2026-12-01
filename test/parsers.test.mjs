import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEndpoint, parseAtsResponse, filterJobs, applyDelta } from '../src/parsers.js';

test('buildEndpoint builds valid public JSON URLs for all 4 ATS providers', () => {
    assert.equal(new URL(buildEndpoint('greenhouse', 'stripe')).searchParams.get('content'), 'true');
    assert.match(buildEndpoint('greenhouse', 'stripe'), /boards-api\.greenhouse\.io\/v1\/boards\/stripe\/jobs/);
    assert.match(buildEndpoint('lever', 'netflix'), /api\.lever\.co\/v0\/postings\/netflix/);
    assert.match(buildEndpoint('ashby', 'linear'), /api\.ashbyhq\.com\/posting-api\/job-board\/linear/);
    assert.match(buildEndpoint('smartrecruiters', 'visa'), /api\.smartrecruiters\.com\/v1\/companies\/visa\/postings/);
});

test('parseAtsResponse normalizes Greenhouse & tags hiring intent signals', () => {
    const sample = {
        jobs: [
            {
                id: 101,
                title: 'Staff AI Platform Engineer',
                location: { name: 'Remote - US' },
                departments: [{ name: 'Engineering' }],
                absolute_url: 'https://boards.greenhouse.io/stripe/jobs/101',
                updated_at: '2026-11-30T10:00:00Z',
            },
            {
                id: 102,
                title: 'Enterprise Account Executive',
                location: { name: 'New York, NY' },
                departments: [{ name: 'Sales' }],
                absolute_url: 'https://boards.greenhouse.io/stripe/jobs/102',
                updated_at: '2026-11-29T10:00:00Z',
            },
        ],
    };

    const parsed = parseAtsResponse('greenhouse', 'stripe', sample);
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].isRemote, true);
    assert.ok(parsed[0].intentSignals.includes('ai-expansion'));
    assert.ok(parsed[0].intentSignals.includes('leadership-hire'));
    assert.ok(parsed[1].intentSignals.includes('go-to-market'));
});

test('filterJobs applies title, location, and remoteOnly filters before charging', () => {
    const jobs = [
        { ats: 'ashby', companySlug: 'linear', jobId: '1', title: 'Senior AI Engineer', location: 'Remote', isRemote: true, jobUrl: 'https://a', intentSignals: ['ai-expansion'] },
        { ats: 'ashby', companySlug: 'linear', jobId: '2', title: 'Office Manager', location: 'San Francisco', isRemote: false, jobUrl: 'https://b', intentSignals: ['general-hiring'] },
    ];
    const filtered = filterJobs(jobs, { titleKeywords: ['ai'], remoteOnly: true });
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].jobId, '1');
});

test('applyDelta emits only unseen jobs when onlyNewJobs is true', () => {
    const jobs = [
        { ats: 'lever', companySlug: 'acme', jobId: 'old-1', title: 'Old Role', location: 'Remote', isRemote: true, jobUrl: 'https://1', intentSignals: ['general-hiring'] },
        { ats: 'lever', companySlug: 'acme', jobId: 'new-2', title: 'New RevOps Lead', location: 'Remote', isRemote: true, jobUrl: 'https://2', intentSignals: ['go-to-market'] },
    ];
    const seen = new Set(['lever:acme:old-1']);
    const results = applyDelta(jobs, seen, true);
    assert.equal(results.length, 1);
    assert.equal(results[0].jobId, 'new-2');
    assert.equal(results[0].isNew, true);
    assert.deepEqual([...seen], ['lever:acme:old-1']);
});

test('Greenhouse reads the first named department and does not infer one from offices or metadata', () => {
    const parsed = parseAtsResponse('greenhouse', 'stripe', {
        jobs: [
            { id: 8172510, title: 'Abuse Investigator', departments: [null, { name: '  ' }, { name: ' 8611 Security Analytics ' }, { name: 'Another team' }], offices: [{ name: 'US' }], metadata: null },
            { id: 2, departments: [], offices: [{ name: 'US' }], metadata: [{ name: 'Office', value: 'US' }] },
            { id: 3 },
            { id: 4, departments: { name: 'Unexpected shape' } },
        ],
    });
    assert.equal(parsed[0].department, '8611 Security Analytics');
    assert.ok(parsed[0].intentSignals.includes('security-compliance'));
    assert.deepEqual(parsed.slice(1).map((job) => job.department), ['', '', '']);
});
