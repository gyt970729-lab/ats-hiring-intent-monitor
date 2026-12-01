/**
 * Pure HTTP/JSON endpoint builders, parsers, filters, intent taggers, and delta helpers
 * for Greenhouse, Lever, Ashby, and SmartRecruiters public job boards.
 */

export function buildEndpoint(ats, slug) {
    const cleanSlug = String(slug || '').trim();
    if (!cleanSlug) throw new Error('Company slug is required');

    switch (ats) {
        case 'greenhouse':
            return `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(cleanSlug)}/jobs?content=true`;
        case 'lever':
            return `https://api.lever.co/v0/postings/${encodeURIComponent(cleanSlug)}?mode=json`;
        case 'ashby':
            return `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(cleanSlug)}`;
        case 'smartrecruiters':
            return `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(cleanSlug)}/postings?limit=100`;
        default:
            throw new Error(`Unsupported ATS provider: ${ats}`);
    }
}

export function detectRemote(locationText = '', explicitFlag = false) {
    if (explicitFlag === true) return true;
    return /\b(remote|anywhere|work from home|wfh|distributed)\b/i.test(String(locationText || ''));
}

export function deriveIntentSignals(title = '', department = '') {
    const text = `${title} ${department}`.toLowerCase();
    const signals = [];

    if (/\b(ai|ml|machine learning|llm|agent|data scientist|nlp)\b/.test(text)) {
        signals.push('ai-expansion');
    }
    if (/\b(account executive|sdr|bdr|sales|revenue|revops|growth|gtm|partnerships)\b/.test(text)) {
        signals.push('go-to-market');
    }
    if (/\b(vp|vice president|head of|chief|director|principal|staff)\b/.test(text)) {
        signals.push('leadership-hire');
    }
    if (/\b(security|infosec|compliance|soc2|privacy|grc|devsecops)\b/.test(text)) {
        signals.push('security-compliance');
    }
    if (/\b(engineer|developer|backend|frontend|fullstack|devops|sre|platform)\b/.test(text)) {
        signals.push('engineering-scale');
    }
    return signals.length > 0 ? signals : ['general-hiring'];
}

export function parseAtsResponse(ats, slug, payload) {
    if (ats === 'greenhouse') {
        const jobs = Array.isArray(payload?.jobs) ? payload.jobs : [];
        return jobs.map((j) => {
            const location = j?.location?.name || '';
            // The public board returns departments only with content=true. Offices are locations.
            const department = Array.isArray(j?.departments)
                ? (j.departments.map((entry) => typeof entry?.name === 'string' ? entry.name.trim() : '').find(Boolean) ?? '')
                : '';
            return {
                ats,
                companySlug: slug,
                jobId: String(j.id),
                title: j.title || '',
                department,
                location,
                isRemote: detectRemote(location),
                jobUrl: j.absolute_url || '',
                publishedAt: j.updated_at || j.first_published || '',
                intentSignals: deriveIntentSignals(j.title, department),
            };
        });
    }

    if (ats === 'lever') {
        const jobs = Array.isArray(payload) ? payload : [];
        return jobs.map((j) => {
            const location = j?.categories?.location || '';
            const department = j?.categories?.department || j?.categories?.team || '';
            const isRemote = detectRemote(location, j?.workplaceType === 'remote');
            return {
                ats,
                companySlug: slug,
                jobId: String(j.id),
                title: j.text || '',
                department,
                location,
                isRemote,
                jobUrl: j.hostedUrl || j.applyUrl || '',
                publishedAt: j.createdAt ? new Date(j.createdAt).toISOString() : '',
                intentSignals: deriveIntentSignals(j.text, department),
            };
        });
    }

    if (ats === 'ashby') {
        const jobs = Array.isArray(payload?.jobs) ? payload.jobs : [];
        return jobs.map((j) => {
            const location = j?.location || '';
            const department = j?.department || j?.team || '';
            return {
                ats,
                companySlug: slug,
                jobId: String(j.id),
                title: j.title || '',
                department,
                location,
                isRemote: detectRemote(location, Boolean(j.isRemote)),
                jobUrl: j.jobUrl || j.applyUrl || '',
                publishedAt: j.publishedAt || '',
                intentSignals: deriveIntentSignals(j.title, department),
            };
        });
    }

    if (ats === 'smartrecruiters') {
        const jobs = Array.isArray(payload?.content) ? payload.content : [];
        return jobs.map((j) => {
            const locParts = [j?.location?.city, j?.location?.region, j?.location?.country].filter(Boolean);
            const location = locParts.join(', ');
            const department = j?.department?.label || '';
            return {
                ats,
                companySlug: slug,
                jobId: String(j.id),
                title: j.name || '',
                department,
                location,
                isRemote: detectRemote(location, Boolean(j?.location?.remote)),
                jobUrl: j.ref || `https://jobs.smartrecruiters.com/${encodeURIComponent(slug)}/${j.id}`,
                publishedAt: j.releasedDate || '',
                intentSignals: deriveIntentSignals(j.name, department),
            };
        });
    }

    throw new Error(`Unsupported ATS provider: ${ats}`);
}

export function filterJobs(jobs, { titleKeywords = [], locationKeywords = [], remoteOnly = false } = {}) {
    const normTitle = titleKeywords.map((k) => String(k).toLowerCase().trim()).filter(Boolean);
    const normLoc = locationKeywords.map((k) => String(k).toLowerCase().trim()).filter(Boolean);

    return jobs.filter((job) => {
        if (remoteOnly && !job.isRemote) return false;
        if (normTitle.length > 0) {
            const t = (job.title || '').toLowerCase();
            if (!normTitle.some((k) => t.includes(k))) return false;
        }
        if (normLoc.length > 0) {
            const l = (job.location || '').toLowerCase();
            if (!normLoc.some((k) => l.includes(k))) return false;
        }
        return true;
    });
}

export function jobCompositeId(job) {
    return `${job.ats}:${job.companySlug}:${job.jobId}`;
}

export function applyDelta(jobs, seenIds = new Set(), onlyNewJobs = false) {
    const results = [];

    for (const job of jobs) {
        const isNew = !seenIds.has(jobCompositeId(job));

        if (!onlyNewJobs || isNew) {
            results.push({ ...job, isNew });
        }
    }

    return results;
}
