# Comfort Chauffeurs — Mobile Authentication & Session Design

**Source Standards:** Section 6 of `Comfort_Chauffeurs_Mobile_App_Development_Prompt.txt`  
**Identity Model:** Shared PBKDF2/JWT System with Trusted NestJS Validation

---

## 1. Storage & Keychain Architecture

- **Secure Persistence:** Uses `expo-secure-store` targeting the OS Keychain (iOS) and Keystore (Android) with `AFTER_FIRST_UNLOCK` accessibility flags.
- **Web & Test Fallback:** Automatic memory / session-scoped storage fallback when running unit tests or web builds.
- **Zero Plaintext Token Leaks:** Tokens are excluded from crash reports, deep link query strings, and logs.

---

## 2. Single-Flight Concurrent Refresh Mutex

When an authenticated API request receives a `401 Unauthorized`:
1. `ApiClient.isRefreshing` locks incoming calls.
2. Concurrent outgoing calls queue in `refreshSubscribers`.
3. `POST /api/v1/auth/refresh` executes exactly once.
4. On success: fresh JWT is persisted in `SecureStore`, pending calls are re-executed with the updated `Authorization: Bearer <token>` header, and the mutex unlocks.
5. On failure: stored tokens and user caches are wiped, and the session ends cleanly without infinite refresh loops.

---

## 3. Logout & Device Unlink

- `logout()` invokes `DELETE /api/v1/auth/devices/:deviceToken` on the backend.
- Clears `SecureStore` token, active workspace preference, and in-memory profile.
- Redirects to public welcome screen (`/(public)`).
