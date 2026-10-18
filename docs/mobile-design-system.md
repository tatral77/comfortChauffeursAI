# Comfort Chauffeurs — Mobile Design System & Tokens

**Source Standards:** Section 4 of `Comfort_Chauffeurs_Mobile_App_Development_Prompt.txt`  
**Brand Foundation:** Gold `#D7B65D` • Charcoal `#192026` • Card `#222B32` • Surface `#2B353D`

---

## 1. Color Tokens (`src/theme/tokens.ts`)

- **Primary Accent:** `#D7B65D` (Gold)
- **Primary Surface / Dark Base:** `#192026` (Charcoal, eliminates white flashes)
- **Card Surface:** `#222B32` (Dark charcoal container)
- **Inner Element Surface:** `#2B353D` (Inputs, toggles, badges)
- **Text Primary:** `#FFFFFF` (White)
- **Text Secondary:** `#A0AEC0` (Muted silver)
- **Button Text:** `#192026` (High-contrast charcoal on gold buttons)
- **Semantic Statuses:**
  - Success: `#2E7D32` (Confirmed, Operational, Approved)
  - Warning: `#ED6C02` (Pending, In Progress)
  - Danger: `#D32F2F` (Cancelled, Maintenance, Defect)
  - Info: `#0288D1` (Planned, Scheduled)

---

## 2. Layout & Touch Ergonomics

- **Minimum Touch Target:** `48dp` (Android) / `48pt` (iOS) across all interactive elements (`PrimaryButton`, `SecondaryButton`, tab items, quick nav buttons).
- **Square Button Character:** Retains the luxury website aesthetic with square buttons and minimal `4px` corner rounding (`layout.buttonBorderRadius`).
- **Fleet Cards:** White cards (`#FFFFFF`) with charcoal typography matching the web fleet catalogue.
- **Accessible Status Chips:** Text label + semantic icon indicator (`✓`, `⏳`, `▶`, `✕`) ensuring status is never conveyed by color alone.
