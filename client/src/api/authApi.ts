import type { Shop, User, UserRole } from '../types';
import { apiClient } from './client';

export interface BackendUser {
  _id?: string;
  id?: string;
  shopId?: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  isActive?: boolean;
  lastLoginAt?: string;
}

export interface BackendShop {
  _id?: string;
  id?: string;
  ownerId?: string;
  name: string;
  phone?: string;
  businessType?: string;
  address?: {
    line?: string;
    city?: string;
    state?: string;
    pincode?: string;
  };
  settings?: {
    expiryAlertDays?: number;
    reorderCoverDays?: number;
  };
  isActive?: boolean;
}

export interface AuthResponse {
  token: string;
  user: User;
  shop: Shop;
  shopId: string;
}

export interface MeResponse {
  user: User;
  shop: Shop;
  shopId: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  shopName: string;
}

export interface UpdateShopPayload {
  name?: string | null;
  phone?: string | null;
  businessType?: string | null;
  address?: {
    line?: string | null;
    city?: string | null;
    state?: string | null;
    pincode?: string | null;
  };
  owner?: {
    name?: string | null;
    phone?: string | null;
  };
}

export function normalizeUser(raw: BackendUser): User {
  return {
    id: raw._id ?? raw.id ?? '',
    name: raw.name,
    email: raw.email,
    phone: raw.phone ?? '',
    role: raw.role,
    avatarUrl: '',
  };
}

export function normalizeShop(raw: BackendShop | null | undefined, ownerEmail = ''): Shop {
  return {
    id: raw?._id ?? raw?.id ?? '',
    name: raw?.name ?? 'My Shop',
    phone: raw?.phone ?? '',
    email: ownerEmail,
    address: {
      line: raw?.address?.line ?? '',
      city: raw?.address?.city ?? '',
      state: raw?.address?.state ?? '',
      pincode: raw?.address?.pincode ?? '',
    },
    currency: 'INR',
    timezone: 'Asia/Kolkata',
  };
}

export async function loginAccount(payload: LoginPayload): Promise<AuthResponse> {
  const { data } = await apiClient.post<{
    token: string;
    user: BackendUser;
    shop: BackendShop;
  }>('/auth/login', {
    email: payload.email.trim().toLowerCase(),
    password: payload.password,
  });

  const user = normalizeUser(data.user);
  const shop = normalizeShop(data.shop, user.email);
  return {
    token: data.token,
    user,
    shop,
    shopId: data.user.shopId ?? shop.id,
  };
}

export async function registerAccount(payload: RegisterPayload): Promise<AuthResponse> {
  const { data } = await apiClient.post<{
    token: string;
    user: BackendUser;
    shop: BackendShop;
  }>('/auth/register', {
    name: payload.name.trim(),
    email: payload.email.trim().toLowerCase(),
    password: payload.password,
    shopName: payload.shopName.trim(),
  });

  const user = normalizeUser(data.user);
  const shop = normalizeShop(data.shop, user.email);
  return {
    token: data.token,
    user,
    shop,
    shopId: data.user.shopId ?? shop.id,
  };
}

export async function fetchCurrentSession(): Promise<MeResponse> {
  const { data } = await apiClient.get<{
    user: BackendUser;
    shop: BackendShop;
  }>('/auth/me');

  const user = normalizeUser(data.user);
  const shop = normalizeShop(data.shop, user.email);
  return {
    user,
    shop,
    shopId: data.user.shopId ?? shop.id,
  };
}

export async function fetchMyShop(): Promise<{ shop: Shop; owner: BackendUser | null }> {
  const { data } = await apiClient.get<{
    shop: BackendShop;
    owner: BackendUser | null;
  }>('/shop');

  return {
    shop: normalizeShop(data.shop, data.owner?.email ?? ''),
    owner: data.owner,
  };
}

export async function updateMyShop(
  payload: UpdateShopPayload
): Promise<{ shop: Shop; owner: BackendUser | null }> {
  const { data } = await apiClient.patch<{
    shop: BackendShop;
    owner: BackendUser | null;
  }>('/shop', payload);

  return {
    shop: normalizeShop(data.shop, data.owner?.email ?? ''),
    owner: data.owner,
  };
}
