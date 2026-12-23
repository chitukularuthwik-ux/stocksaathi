import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const buildUrl = (path) => `${env.mlServiceUrl.replace(/\/+$/, '')}${path}`;

const callMlService = async (path, options = {}) => {
  const url = buildUrl(path);
  let response;

  try {
    response = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(env.mlApiKey ? { 'X-ML-API-Key': env.mlApiKey } : {}),
        ...(options.headers || {}),
      },
      signal: AbortSignal.timeout(env.mlTimeoutMs),
    });
  } catch (err) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      throw new ApiError(503, 'ML forecasting service timed out. Please try again.');
    }
    throw new ApiError(
      503,
      'ML forecasting service is currently unavailable. Please try again later.'
    );
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    throw new ApiError(502, 'ML forecasting service returned an invalid response.');
  }

  if (!response.ok) {
    if (response.status >= 400 && response.status < 500) {
      const safeMessage =
        data?.message || data?.detail || `Forecast request rejected (${response.status}).`;
      throw new ApiError(response.status, safeMessage);
    }
    throw new ApiError(502, 'ML forecasting service encountered an error. Please try again later.');
  }

  return data;
};

export const checkMlHealth = () => callMlService('/health', { method: 'GET' });

export const predictDemand = (records, productIds = null) => {
  const payload = { records };
  if (Array.isArray(productIds) && productIds.length > 0) {
    payload.product_ids = productIds;
  }
  return callMlService('/predict', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
};

export const getReorderRecommendations = (items) =>
  callMlService('/recommend-reorder', {
    method: 'POST',
    body: JSON.stringify({ items }),
  });
