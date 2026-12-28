# Documentation

## Development and operations

- [Local setup and verification](GETTING_STARTED.md)
- [Development instructions](AGENTS.md)
- [Architecture](ARCHITECTURE.md), [database](DATABASE.md) and [API](API.md)
- [Business rules](BUSINESS-RULES.md) and [requirements](PRD.md)
- [Security](SECURITY.md) and [authorization audit](AUTHORIZATION-AUDIT.md)
- [Testing](TESTING.md) and [implementation status](IMPLEMENTATION-STATUS.md)
- [Deployment](DEPLOYMENT.md) and [server operations](../server/README.md)
- [Database backup and recovery](reports/DATABASE_BACKUP_RECOVERY.md)
- [Simple Hostinger backup/restore procedure](reports/SIMPLE_HOSTINGER_BACKUP_RESTORE_PLAN.md)

## Reports

All former root-level assessments, implementation reports, closure verifications,
correction reports and Hostinger plans are in [reports/](reports/), retaining their
original filenames. These are dated records; consult the latest execution report
for the current deployment rather than treating an older assessment as live state.

- [Project assessment](reports/PROJECT_ASSESSMENT_REPORT.md)
- Phase 1–4 reports: `reports/PHASE_*.md`
- [Hostinger backup/restore verification](reports/HOSTINGER_BACKUP_RESTORE_VERIFICATION.md)
- [OCR activation and final deployment](reports/HOSTINGER_OCR_FINAL_DEPLOYMENT_REPORT.md)
- [Latest login layout deployment](reports/HOSTINGER_LOGIN_DEPLOYMENT_REPORT.md)

## Design and specialist documentation

- [UI/UX](UI-UX.md), [editor](EDITOR-REDESIGN.md) and [transactions](TRANSACTION-REDESIGN.md)
- [Physical letter-pad printing](reports/LETTERPAD_PRINTING_IMPLEMENTATION.md)
- [Phase 1 blueprint](phase-1-blueprint/)
- [Document Studio](smart-document-studio/)
- [OCR engine documentation](../BuildTrack_OCR_V2_4_FINAL/README.md)

Release packages and verification evidence remain in `../artifacts/`; older local
project ZIPs are in `../artifacts/archives/`. Root cleanup moved documents and
archives without deleting them; only disposable root `.tmp-phase5*.log` files were
removed. The cleanup inventory is `../artifacts/archives/root-cleanup-manifest.json`.
