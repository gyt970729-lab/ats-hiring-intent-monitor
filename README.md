# Multi-ATS Hiring-Intent & Delta Monitor (Greenhouse, Lever, Ashby, SmartRecruiters)

Extract clean, structured job postings and **real-time hiring-intent deltas (`onlyNewJobs`)** across Greenhouse, Lever, Ashby, and SmartRecruiters—built for **Clay / n8n / Make outbound workflows** and **AI agents via Apify MCP (`mcp.apify.com`)**.

## Why This Actor?
- **Filter Before You Pay:** Apply `titleKeywords`, `locationKeywords`, and `remoteOnly` server-side so Pay-Per-Event (`job-result`) only charges for qualified leads.
- **Delta Mode (`onlyNewJobs`):** Persist seen job IDs in a named Key-Value Store so daily scheduled runs only emit newly opened roles.
- **Hiring-Intent Tags:** Automatically classifies roles into `ai-expansion`, `go-to-market`, `leadership-hire`, `security-compliance`, and `engineering-scale`.
- **Zero Proxies, 256 MB RAM:** Pure HTTP JSON APIs—fast, reliable, and low compute cost.

## Recommended Pay-Per-Event (PPE) Pricing in Apify Console
- Synthetic `apify-actor-start`: Apify default (`$0.00005` / GB)
- Primary event `job-result`: **$0.0015 / job** ($1.50 per 1,000 qualified jobs)

## Sample Output
```json
{
  "ats": "greenhouse",
  "companySlug": "stripe",
  "jobId": "6123456",
  "title": "Staff AI Platform Engineer",
  "department": "Engineering",
  "location": "Remote - US",
  "isRemote": true,
  "jobUrl": "https://boards.greenhouse.io/stripe/jobs/6123456",
  "publishedAt": "2026-11-30T10:00:00Z",
  "intentSignals": ["ai-expansion", "leadership-hire", "engineering-scale"],
  "isNew": true
}
```
