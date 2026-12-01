import { Actor, log } from 'apify';
import { buildEndpoint, parseAtsResponse, filterJobs, applyDelta, jobCompositeId } from './parsers.js';

await Actor.init();

let isAborting = false;
Actor.on('aborting', async () => {
    log.warning('Actor aborting gracefully; stopping further fetches.');
    isAborting = true;
});

let stateStore = null;
let seenIds = new Set();
let seenChanged = false;

try {
    const input = (await Actor.getInput()) ?? {};
    const {
        targets = [{ ats: 'greenhouse', slug: 'stripe' }],
        titleKeywords = [],
        locationKeywords = [],
        remoteOnly = false,
        onlyNewJobs = false,
        stateStoreName = 'ats-hiring-intent-state',
        maxItems = 50,
    } = input;

    if (!Array.isArray(targets) || targets.length === 0) {
        throw new Error('Input "targets" must be a non-empty array of { ats, slug } objects.');
    }

    if (onlyNewJobs) {
        stateStore = await Actor.openKeyValueStore(stateStoreName);
        const saved = await stateStore.getValue('SEEN_JOB_IDS');
        if (Array.isArray(saved)) {
            seenIds = new Set(saved);
        }
    }

    let pushedCount = 0;
    let chargeLimitReached = false;

    for (const target of targets) {
        if (isAborting || chargeLimitReached || pushedCount >= maxItems) break;

        const { ats, slug } = target;
        const url = buildEndpoint(ats, slug);
        log.info(`Fetching ${ats} board for "${slug}"`, { url });

        const response = await fetch(url, {
            headers: {
                'Accept': 'application/json',
                'User-Agent': 'ATS-Hiring-Intent-Monitor/1.0 (+https://apify.com)',
            },
        });

        if (!response.ok) {
            log.warning(`Board fetch failed with HTTP ${response.status}`, { ats, slug });
            continue;
        }

        const payload = await response.json();
        const parsed = parseAtsResponse(ats, slug, payload);

        if (ats === 'smartrecruiters' && parsed.length === 0) {
            log.warning('SmartRecruiters returned HTTP 200 with 0 postings — verify company slug.', { slug });
        }

        const filtered = filterJobs(parsed, { titleKeywords, locationKeywords, remoteOnly });
        const results = applyDelta(filtered, seenIds, onlyNewJobs);

        for (const item of results) {
            if (isAborting || pushedCount >= maxItems) break;

            const compositeId = jobCompositeId(item);
            if (onlyNewJobs && seenIds.has(compositeId)) continue;

            const chargeResult = await Actor.pushData(item, 'job-result');
            // A zero-charge budget rejection writes nothing; a free write may also
            // report zero charged events, but does not report a reached limit.
            if (!chargeResult?.eventChargeLimitReached || chargeResult.chargedCount > 0) {
                pushedCount += 1;
                if (!seenIds.has(compositeId)) {
                    seenIds.add(compositeId);
                    seenChanged = true;
                }
            }

            if (chargeResult?.eventChargeLimitReached) {
                log.info('User maxTotalChargeUsd reached; stopping cleanly.');
                chargeLimitReached = true;
                break;
            }
        }
    }

    log.info('Run completed.', { pushedCount, chargeLimitReached });
} catch (err) {
    log.error('Actor failed with error', { message: err.message });
    throw err;
} finally {
    try {
        if (stateStore && seenChanged) {
            await stateStore.setValue('SEEN_JOB_IDS', Array.from(seenIds).slice(-50000));
        }
    } finally {
        await Actor.exit();
    }
}
