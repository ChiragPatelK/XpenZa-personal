# XpenZa Build Progress (Viva Notes)

## Phase 1: Setup and Design System
- **What we built:** A fresh React Native + Expo (TypeScript) Android development build using `expo-router`.
- **Design system:** All colours, borders, shadows, typography (`Space Grotesk` + `Noto Sans Devanagari`), and 56dp minimum touch targets live in one file (`src/theme/theme.ts`) with a `ThemeProvider` supporting Light (`#FFF8E7`) and Dark (`#141414`) modes.
- **Reusable components:** Built `Button` (presses into its 4px hard shadow), `Card`, `Input`, `Chip`, `Amount` (Indian Rupee `en-IN` formatting), `EmptyState`, `Toast` (with Undo), `BottomSheet`, `TabBar` (4 tabs + central `+` button), and `QuickCaptureSheet` (5 capture shortcuts).
- **Why this matters for the viva:** Keeping all design tokens in one theme file and building reusable components once ensures every screen in Phases 2–15 stays visually consistent, accessible (56dp+ touch targets), and easy to maintain.
