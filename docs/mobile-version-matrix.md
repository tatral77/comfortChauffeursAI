# Comfort Chauffeurs — Mobile Version & Dependency Matrix

**Audited:** 15 October 2026  
**Baseline:** Expo SDK 57 (Latest Stable) • React Native 0.86.3 • TypeScript 5.4.5

---

## 1. Resolved Core Dependencies

| Package | Version Resolved | Category | Notes |
|---|---|---|---|
| `expo` | `~57.0.30` | Core SDK | Official stable SDK |
| `react-native` | `0.86.3` | Native Framework | Official SDK 57 React Native runtime |
| `react` | `19.2.3` | View Library | Official SDK 57 React runtime |
| `expo-router` | `~57.0.28` | Routing Engine | File-based typed routing |
| `expo-splash-screen` | `^57.0.0` | Native Splash | Native launch & brand reveal |
| `expo-secure-store` | `^57.0.0` | Security | OS Keychain / Keystore token persistence |
| `expo-font` | `~57.0.4` | Typography | Google fonts integration (Taviraj / Mulish) |
| `expo-constants` | `~57.0.22` | Device Metadata | App manifest & environment variables |
| `expo-linking` | `~57.0.7` | Deep Linking | Scheme `comfortchauffeurs://` |
| `react-native-safe-area-context`| `^5.3.0` | Layout | Notch, gesture bars & dynamic insets |
| `react-native-screens` | `^4.7.0` | Native Navigation | Hardware-accelerated native screens |
| `@comfort-chauffeurs/contracts` | `1.0.0` | Workspace Contract | Shared TypeScript DTOs & Enums |

---

## 2. Environment Prerequisites

- **Node.js:** v24.14.1 (Active LTS)
- **Package Manager:** npm 11.11.0 (with `--legacy-peer-deps` resolution for monorepo peer compatibility)
- **iOS Deployment Target:** iOS 15.1+
- **Android Target SDK:** Android 14 (API 34) / Minimum SDK: Android 8.0 (API 26)
