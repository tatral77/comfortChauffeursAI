import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const TOKEN_KEY = 'cc_auth_token';
const REFRESH_TOKEN_KEY = 'cc_refresh_token';
const ACTIVE_ROLE_KEY = 'cc_active_role';
const USER_CACHE_KEY = 'cc_user_cache';

// In-memory fallback for web and tests where SecureStore may not be available
const memoryStorage = new Map<string, string>();

async function isSecureStoreAvailable(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

export const authStorage = {
  async saveToken(token: string): Promise<void> {
    if (await isSecureStoreAvailable()) {
      await SecureStore.setItemAsync(TOKEN_KEY, token, {
        keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK
      });
    } else {
      memoryStorage.set(TOKEN_KEY, token);
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(TOKEN_KEY, token);
      }
    }
  },

  async getToken(): Promise<string | null> {
    if (await isSecureStoreAvailable()) {
      try {
        return await SecureStore.getItemAsync(TOKEN_KEY);
      } catch {
        return null;
      }
    } else {
      if (memoryStorage.has(TOKEN_KEY)) {
        return memoryStorage.get(TOKEN_KEY)!;
      }
      if (typeof window !== 'undefined' && window.sessionStorage) {
        return window.sessionStorage.getItem(TOKEN_KEY);
      }
      return null;
    }
  },

  async saveRefreshToken(token: string): Promise<void> {
    if (await isSecureStoreAvailable()) {
      await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token, {
        keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK
      });
    } else {
      memoryStorage.set(REFRESH_TOKEN_KEY, token);
    }
  },

  async getRefreshToken(): Promise<string | null> {
    if (await isSecureStoreAvailable()) {
      try {
        return await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
      } catch {
        return null;
      }
    }
    return memoryStorage.get(REFRESH_TOKEN_KEY) ?? null;
  },

  async clearToken(): Promise<void> {
    if (await isSecureStoreAvailable()) {
      try {
        await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
      } catch {}
    }
    memoryStorage.delete(REFRESH_TOKEN_KEY);
    if (await isSecureStoreAvailable()) {
      try {
        await SecureStore.deleteItemAsync(TOKEN_KEY);
      } catch {}
    }
    memoryStorage.delete(TOKEN_KEY);
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(TOKEN_KEY);
    }
  },

  async saveActiveRole(role: string): Promise<void> {
    if (await isSecureStoreAvailable()) {
      await SecureStore.setItemAsync(ACTIVE_ROLE_KEY, role);
    } else {
      memoryStorage.set(ACTIVE_ROLE_KEY, role);
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(ACTIVE_ROLE_KEY, role);
      }
    }
  },

  async getActiveRole(): Promise<string | null> {
    if (await isSecureStoreAvailable()) {
      try {
        return await SecureStore.getItemAsync(ACTIVE_ROLE_KEY);
      } catch {
        return null;
      }
    } else {
      if (memoryStorage.has(ACTIVE_ROLE_KEY)) {
        return memoryStorage.get(ACTIVE_ROLE_KEY)!;
      }
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(ACTIVE_ROLE_KEY);
      }
      return null;
    }
  },

  async clearAll(): Promise<void> {
    await this.clearToken();
    if (await isSecureStoreAvailable()) {
      try {
        await SecureStore.deleteItemAsync(ACTIVE_ROLE_KEY);
        await SecureStore.deleteItemAsync(USER_CACHE_KEY);
      } catch {}
    }
    memoryStorage.clear();
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(ACTIVE_ROLE_KEY);
      window.localStorage.removeItem(USER_CACHE_KEY);
    }
  }
};
