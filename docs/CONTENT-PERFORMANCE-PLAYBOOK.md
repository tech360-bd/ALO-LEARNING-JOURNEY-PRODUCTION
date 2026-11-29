# Content Performance Playbook (`src/lib/production/jobs-and-growth.ts`)

- **Real Metrics Only:** `generateGrowthControlSummary()` and `generateOrganicGrowthRecommendations()` aggregate strictly from persisted `PlatformAnalyticsRecord`, `VideoSeoRecord`, `ProductionMediaAsset`, and `PublishingQueueItem` rows with explicit `dataSource` and `collectedAt` timestamps.
- **Single-Variable Experiments:** `OrganicGrowthExperiment` tests one controlled variable at a time (`opening_hook`, `thumbnail`, `title_structure`, `video_length`, `presentation_style`, `series_format`).
- **Prohibited Tactics:** Zero fake views, bots, auto-comments, engagement pods, or unsolicited mass DMs.
