# Multi-ATS Hiring Intent & Delta Monitor

Turn public job postings into structured hiring signals for recruiting research, sales intelligence, and RevOps. Read public Greenhouse, Lever, Ashby, and SmartRecruiters boards, filter jobs before the result event, and optionally return only job IDs not previously emitted.

[Open in Apify Store](https://apify.com/gytlabs/ats-hiring-intent-monitor)

## Quick start: complete input JSON

Paste this object into the Actor's **Input → JSON** view. This is a capped example, not the full default run size.

```json
{
  "targets": [
    {
      "ats": "greenhouse",
      "slug": "stripe"
    }
  ],
  "titleKeywords": [],
  "locationKeywords": [],
  "remoteOnly": false,
  "onlyNewJobs": false,
  "stateStoreName": "ats-hiring-intent-state",
  "maxItems": 5
}
```

`targets` contains an ATS identifier and public board slug, not a website domain. `titleKeywords` and `locationKeywords` are case-insensitive substring lists: a job must match at least one term in each nonempty list. `remoteOnly` then checks the provider flag or location text; check the source posting before assuming a role is fully remote.

## Real output JSON

This example is a Stripe record from the public Greenhouse response, replayed through the updated parser locally. The same job ID had an empty department in the previous Actor build.

```json
{
  "ats": "greenhouse",
  "companySlug": "stripe",
  "jobId": "8172510",
  "title": "Abuse Investigator",
  "department": "8611 Security Analytics",
  "location": "Seattle, San Francisco, New York City",
  "isRemote": false,
  "jobUrl": "https://stripe.com/jobs/search?gh_jid=8172510",
  "publishedAt": "2026-11-19T12:12:24-05:00",
  "intentSignals": [
    "security-compliance"
  ],
  "isNew": true
}
```

## Connect to Clay

1. In Apify, open this Actor, paste the input above, and run it once. Keep a low result limit and set a spending limit in Run options if needed. You can reuse an existing successful run instead of starting another one.
2. In Clay, connect Apify under **Settings → Connections**. Keep the Apify API token in the connection, not in a table cell or URL.
3. Add an Apify source to the workbook and select **Import data from Apify Actor**. Choose `gytlabs/ats-hiring-intent-monitor` and the successful run. Use one import for the dataset rather than launching the same Actor once per row.
4. Map `title`, `department`, `location`, `isRemote`, `jobUrl`, and `intentSignals`. Deduplicate by the combination of `ats`, `companySlug`, and `jobId`.

See [Clay's Apify integration guide](https://university.clay.com/docs/apify-integration-overview).

## Connect to n8n

1. Add the Apify node and select your Apify credential. Add a Manual Trigger for initial setup; add a Schedule Trigger only when you want recurring runs.
2. Choose **Run an Actor and get dataset**, select `gytlabs/ats-hiring-intent-monitor`, and provide the input JSON above. Keep the initial output limit low.
3. Pass the returned rows to **Edit Fields**, your CRM, or a spreadsheet. Upsert using the combination of `ats`, `companySlug`, and `jobId`; handle an empty dataset without creating blank records.
4. For long runs, use an asynchronous Actor run, then fetch its dataset once the run has succeeded. Avoid enabling retry on an ambiguous start request unless your workflow can prevent a duplicate run.

See [Apify's n8n integration guide](https://docs.apify.com/integrations/n8n).

## Use with Apify MCP

Connect an MCP-compatible client to the [Apify MCP server](https://docs.apify.com/mcp). Select or search for `gytlabs/ats-hiring-intent-monitor`; a discovery prompt is: “Find a hiring intent and jobs delta monitor for Greenhouse, Lever, Ashby, and SmartRecruiters.” Review the selected Actor, its input, and its spending limit before running it. Discovering a tool does not run it.

## FAQ

- **Why is a department blank?** Greenhouse is fetched with `content=true`. The Actor uses the first nonblank department name published by the board. If no department is present, it returns an empty string rather than treating an office or custom field as a department.
- **What does delta mode mean?** Set `onlyNewJobs: true` and reuse the same `stateStoreName` for the same monitoring workflow. The first run can return current openings. Later runs suppress previously emitted IDs; this is not a detector for closed jobs, title changes, or the true posting date. Use a different state name when setting up a separate set of filters.
- **Are intent tags verified company plans?** No. Tags are derived from job title and department text. For Greenhouse, `publishedAt` uses the board's update timestamp when present and may be an edit date.
- **Why are there fewer results than expected?** Check the board slug, filters, and spending cap. The current SmartRecruiters request reads up to 100 postings per board. `maxItems` limits output across all targets, not per target.
- **How is it billed?** See the live **Pricing** panel on the Actor's Store page for the current per-result fee and any startup charge. `maxItems` caps output rows, not the entire run cost. Use the platform spending limit to cap charges.

## Local tests

Run `npm test` in the repository. Unit tests do not start an Apify cloud run.
