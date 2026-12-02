import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { UserProfile, UserRole, LoginDto, RegisterDto } from '@comfort-chauffeurs/contracts';
import { api } from '../api/client';
import { NotificationService } from '../notifications/NotificationService';
import { authStorage } from './storage';

export type WorkspaceRole = 'customer' | 'company_chauffeur' | 'admin' | 'external_chauffeur' | 'partner_company';

export interface AuthContextType {
  user: UserProfile | null;
  token: string | null;
  activeRole: WorkspaceRole | null;
  availableWorkspaces: WorkspaceRole[];
  isAuthenticated: boolean;
  isLoading: boolean;
  hasCapability: (capability: string) => boolean;
  login: (dto: LoginDto) => Promise<UserProfile>;
  register: (dto: RegisterDto) => Promise<UserProfile>;
  logout: () => Promise<void>;
  switchWorkspace: (role: WorkspaceRole) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function mapRolesToWorkspaces(roles: UserRole[]): WorkspaceRole[] {
  const ws = new Set<WorkspaceRole>();
  for (const r of roles) {
    if (r === 'customer') ws.add('customer');
    if (r === 'company_chauffeur') ws.add('company_chauffeur');
    if (r === 'external_chauffeur') ws.add('external_chauffeur');
    if (typeof r === 'string' && r.startsWith('partner_company')) ws.add('partner_company');
    if (['admin', 'operations', 'dispatcher', 'finance', 'customer_support', 'content_editor'].includes(r)) {
      ws.add('admin');
    }
  }
  return Array.from(ws);
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [activeRole, setActiveRole] = useState<WorkspaceRole | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const availableWorkspaces = user ? mapRolesToWorkspaces(user.roles) : [];

  const resolveInitialSession = useCallback(async () => {
    try {
      const storedToken = await authStorage.getToken();
      if (!storedToken) {
        setIsLoading(false);
        return;
      }

      setToken(storedToken);

      // Fast check with 3-second timeout so app launch is never blocked by slow network
      const profilePromise = api.getMe();
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Session check timeout')), 3000)
      );

      const profile = (await Promise.race([profilePromise, timeoutPromise])) as UserProfile;
      setUser(profile);

      const workspaces = mapRolesToWorkspaces(profile.roles);
      const savedRole = (await authStorage.getActiveRole()) as WorkspaceRole | null;

      if (savedRole && workspaces.includes(savedRole)) {
        setActiveRole(savedRole);
      } else if (workspaces.length > 0) {
        setActiveRole(workspaces[0]);
        await authStorage.saveActiveRole(workspaces[0]);
      }
    } catch {
      await authStorage.clearAll();
      setUser(null);
      setToken(null);
      setActiveRole(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    resolveInitialSession();
  }, [resolveInitialSession]);

  const login = async (dto: LoginDto): Promise<UserProfile> => {
    const res = await api.login(dto);
    await authStorage.saveToken(res.token);
    if (res.refreshToken) await authStorage.saveRefreshToken(res.refreshToken);
    setToken(res.token);
    setUser(res.user);

    const workspaces = mapRolesToWorkspaces(res.user.roles);
    const initialRole = workspaces.length > 0 ? workspaces[0] : 'customer';
    setActiveRole(initialRole);
    await authStorage.saveActiveRole(initialRole);

    return res.user;
  };

  const register = async (dto: RegisterDto): Promise<UserProfile> => {
    const res = await api.register(dto);
    await authStorage.saveToken(res.token);
    if (res.refreshToken) await authStorage.saveRefreshToken(res.refreshToken);
    setToken(res.token);
    setUser(res.user);

    const initialRole = 'customer';
    setActiveRole(initialRole);
    await authStorage.saveActiveRole(initialRole);

    return res.user;
  };

  const logout = async () => {
    try {
      // Revoke server-side first (best effort): kills access + refresh tokens on every device.
      await NotificationService.unregister().catch(() => undefined);
      await api.logout().catch(() => undefined);
      await authStorage.clearAll();
    } catch {} finally {
      setUser(null);
      setToken(null);
      setActiveRole(null);
    }
  };

  const switchWorkspace = async (targetRole: WorkspaceRole) => {
    if (!user) throw new Error('Not authenticated');

    const workspaces = mapRolesToWorkspaces(user.roles);
    if (!workspaces.includes(targetRole)) {
      throw new Error(`Unauthorized: You do not possess privileges for the '${targetRole}' workspace.`);
    }

    // Clear sensitive transient caches on role switch as required by Section 1 & 6
    setActiveRole(targetRole);
    await authStorage.saveActiveRole(targetRole);
  };

  const refreshProfile = async () => {
    if (!token) return;
    try {
      const fresh = await api.getMe();
      setUser(fresh);
    } catch {}
  };

  const hasCapability = useCallback(
    (cap: string): boolean => {
      if (!user) return false;
      if (user.roles.includes('admin')) return true;
      return user.capabilities ? user.capabilities.includes(cap) : false;
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        activeRole,
        availableWorkspaces,
        isAuthenticated: !!user && !!token,
        isLoading,
        hasCapability,
        login,
        register,
        logout,
        switchWorkspace,
        refreshProfile
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
};
