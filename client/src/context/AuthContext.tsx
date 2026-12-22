import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  fetchCurrentSession,
  loginAccount,
  registerAccount,
  type LoginPayload,
  type RegisterPayload,
} from '../api/authApi';
import {
  clearAuthToken,
  extractApiError,
  setAuthToken,
  setUnauthorizedHandler,
  type NormalizedApiError,
} from '../api/client';
import type { Shop, User } from '../types';

export interface AuthActionResult {
  ok: boolean;
  error?: NormalizedApiError;
}

interface AuthContextValue {
  token: string | null;
  user: User | null;
  shop: Shop | null;
  shopId: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  sessionNotice: string;
  clearSessionNotice: () => void;
  login: (payload: LoginPayload) => Promise<AuthActionResult>;
  register: (payload: RegisterPayload) => Promise<AuthActionResult>;
  logout: () => void;
  refreshSession: () => Promise<boolean>;
  setShopState: (shop: Shop) => void;
  setUserState: (user: User) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [shopId, setShopId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [sessionNotice, setSessionNotice] = useState('');

  const clearSession = useCallback((notice = '') => {
    clearAuthToken();
    setToken(null);
    setUser(null);
    setShop(null);
    setShopId(null);
    setSessionNotice(notice);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession('Your session has expired. Please sign in again.');
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  const clearSessionNotice = useCallback(() => {
    setSessionNotice('');
  }, []);

  const login = useCallback(async (payload: LoginPayload): Promise<AuthActionResult> => {
    setIsLoading(true);
    setSessionNotice('');
    try {
      const result = await loginAccount(payload);
      setAuthToken(result.token);
      setToken(result.token);
      setUser(result.user);
      setShop(result.shop);
      setShopId(result.shopId);
      return { ok: true };
    } catch (error) {
      clearAuthToken();
      return {
        ok: false,
        error: extractApiError(error, 'Invalid email or password.'),
      };
    } finally {
      setIsLoading(false);
    }
  }, []);

  const register = useCallback(async (payload: RegisterPayload): Promise<AuthActionResult> => {
    setIsLoading(true);
    setSessionNotice('');
    try {
      const result = await registerAccount(payload);
      setAuthToken(result.token);
      setToken(result.token);
      setUser(result.user);
      setShop(result.shop);
      setShopId(result.shopId);
      return { ok: true };
    } catch (error) {
      clearAuthToken();
      return {
        ok: false,
        error: extractApiError(error, 'Could not create your account.'),
      };
    } finally {
      setIsLoading(false);
    }
  }, []);

  const logout = useCallback(() => {
    clearSession('');
  }, [clearSession]);

  const refreshSession = useCallback(async (): Promise<boolean> => {
    if (!token) return false;
    setIsLoading(true);
    try {
      const result = await fetchCurrentSession();
      setUser(result.user);
      setShop(result.shop);
      setShopId(result.shopId);
      return true;
    } catch {
      clearSession('Your session has expired. Please sign in again.');
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [token, clearSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      token,
      user,
      shop,
      shopId,
      isAuthenticated: Boolean(token && user && shopId),
      isLoading,
      sessionNotice,
      clearSessionNotice,
      login,
      register,
      logout,
      refreshSession,
      setShopState: setShop,
      setUserState: setUser,
    }),
    [
      token,
      user,
      shop,
      shopId,
      isLoading,
      sessionNotice,
      clearSessionNotice,
      login,
      register,
      logout,
      refreshSession,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
