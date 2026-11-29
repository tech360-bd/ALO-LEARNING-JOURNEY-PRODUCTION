# Automated Growth Workflows (`src/lib/production/growth-workflows.ts`)

Reuses `ProductionJob` (`idempotencyKey`, lease lock, retry, dead-letter) and `PublishingQueueItem`:

- **Workflow A (`runTrendToVideoMilestone`):** Discovers/accepts topic + source -> persists `ProductionProject` & `ResearchSource` -> screens `EducationalClaim` -> generates 15 formats & Bengali script -> renders local 9:16 FFmpeg MP4 + SRT/VTT + thumbnail -> verifies FFprobe quality -> builds `VideoSeoRecord` -> queues `ChildSafetyReview` (`pending`) & `PublishingQueueItem` -> reports `blocked_missing_authorization` when OAuth is unconfigured.
- **Workflow B (`runContentRepurposingWorkflow`):** Creates a fresh platform-specific angle from an existing project without duplicate copy-pasting.
- **Workflow C (`runSearchOpportunityWorkflow`):** Converts Search Intelligence queries into verified short-form video briefs and renders.
- **Worker Dispatcher (`dispatchNextProductionJob`):** Claims queued jobs, runs publish/analytics sync handlers, retries up to `maxRetries`, and marks unrecoverable failures cleanly.
