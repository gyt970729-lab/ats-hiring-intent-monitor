import { Actor, log } from 'apify';
import { buildEndpoint, parseAtsResponse, filterJobs, applyDelta } from './parsers.js';

await Actor.init();

let isAborting = false;
Actor.on('aborting', async () => {
    log.warning('Actor aborting gracefully; stopping further fetches.');
    isAborting = true;
});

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

    let stateStore = null;
    let seenIds = new Set();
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
        const { results, nextSeen } = applyDelta(filtered, seenIds, onlyNewJobs);
        seenIds = nextSeen;

        for (const item of results) {
            if (isAborting || pushedCount >= maxItems) break;

            const chargeResult = await Actor.pushData(item, 'job-result');
            pushedCount += 1;

            if (chargeResult?.eventChargeLimitReached) {
                log.info('User maxTotalChargeUsd reached; stopping cleanly.');
                chargeLimitReached = true;
                break;
            }
        }
    }

    if (onlyNewJobs && stateStore) {
        await stateStore.setValue('SEEN_JOB_IDS', Array.from(seenIds).slice(-50000));
    }

    log.info('Run completed.', { pushedCount, chargeLimitReached });
} catch (err) {
    log.error('Actor failed with error', { message: err.message });
    throw err;
} finally {
    await Actor.exit();
}
