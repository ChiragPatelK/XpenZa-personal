# XpenZa

**XpenZa** is a family-only expense management Android application built with React Native (Expo SDK 58), TypeScript, and Supabase.

## Key Principles
- **Family-only**: Every user belongs to one active family (`primary_head`, `co_head`, or `member`).
- **6 Capture Methods**: Manual, Natural-Language Text (EN/HI/Hinglish), Bill Scan, Payment Screenshot, Bank SMS, and CSV/PDF Bank Statement.
- **Privacy First**: Private expenses hide category, vendor, note, and receipts from other family members while keeping family totals accurate.

## Quick Start
```powershell
npm ci
npm run typecheck
npm run lint
npm test -- --runInBand --watchAll=false
npx expo start --dev-client
```

## Documentation
- [Architecture](file:///d:/XpenZa/ARCHITECTURE.md)
- [Database Migration Guide](file:///d:/XpenZa/DATABASE_MIGRATION_GUIDE.md)
- [Testing Guide](file:///d:/XpenZa/TESTING.md)
- [Backup and Recovery](file:///d:/XpenZa/BACKUP_AND_RECOVERY.md)
- [Release Checklist](file:///d:/XpenZa/RELEASE_CHECKLIST.md)
- [V2 Feature Inventory](file:///d:/XpenZa/V2_FEATURE_INVENTORY.md)
- [V2 Progress](file:///d:/XpenZa/V2_PROGRESS.md)
