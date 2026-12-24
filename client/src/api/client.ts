import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';

export interface BackendErrorResponse {
  message?: string;
  errors?: Array<{ field?: string; message?: string }>;
}

export interface NormalizedApiError {
  status?: number;
  message: string;
  fieldErrors: Record<string, string>;
  isNetworkError: boolean;
}

const DEFAULT_API_BASE_URL = 'http://localhost:5001/api';

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL
).replace(/\/+$/, '');

let inMemoryToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token && token.trim() ? token.trim() : null;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function clearAuthToken(): void {
  inMemoryToken = null;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 65000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (inMemoryToken) {
    config.headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<BackendErrorResponse>) => {
    const status = error.response?.status;
    const requestUrl = error.config?.url || '';
    const isAuthCredentialEndpoint =
      requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register');

    if (status === 401 && !isAuthCredentialEndpoint && inMemoryToken) {
      clearAuthToken();
      unauthorizedHandler?.();
    }

    return Promise.reject(error);
  }
);

export function extractApiError(
  error: unknown,
  fallbackMessage = 'Something went wrong. Please try again.'
): NormalizedApiError {
  if (axios.isAxiosError<BackendErrorResponse>(error)) {
    if (!error.response) {
      const isTimeout = error.code === 'ECONNABORTED';
      return {
        message: isTimeout
          ? 'The server is still waking up or took too long to respond. Please wait a moment and try again.'
          : 'Unable to reach the StockSaathi server. Check that your backend is running.',
        fieldErrors: {},
        isNetworkError: true,
      };
    }

    const { status, data } = error.response;
    const fieldErrors: Record<string, string> = {};

    if (Array.isArray(data?.errors)) {
      for (const item of data.errors) {
        if (item?.field && item?.message && !fieldErrors[item.field]) {
          fieldErrors[item.field] = item.message;
        }
      }
    }

    return {
      status,
      message: data?.message || fallbackMessage,
      fieldErrors,
      isNetworkError: false,
    };
  }

  if (error instanceof Error && error.message) {
    return {
      message: error.message,
      fieldErrors: {},
      isNetworkError: false,
    };
  }

  return {
    message: fallbackMessage,
    fieldErrors: {},
    isNetworkError: false,
  };
}
