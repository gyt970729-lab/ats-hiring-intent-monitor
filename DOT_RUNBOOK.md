# dot 长期自动维护与自愈手册

## 1. 协作分工
- **GitHub Actions**：每日 UTC 06:00 自动执行单元测试与 Apify 云端冒烟测试（单次严格熔断 `maxTotalChargeUsd=0.05`）。
- **dot（本地代理）**：定时轮询本仓库带 `dot-auto-fix` 标签的 GitHub Issue；一旦冒烟测试失败，自动拉取代码、复现报错、修复 `src/parsers.js`、跑通 `npm test` 并提交 PR。
- **人工介入底线**：仅需在首次上线时完成 Apify KYC、设置 PPE 事件定价、填入 GitHub Secrets (`APIFY_TOKEN`) 与 Variables (`APIFY_ACTOR_ID`)。

## 2. 硬性风控规则
- 单次冒烟测试费用上限：`maxTotalChargeUsd=0.05`。
- 禁止在未跑通 `npm test` 的情况下向 `main` 分支直接 push。
- 若连续 2 次自愈 PR 仍失败，停止重试并通知人工介入。
