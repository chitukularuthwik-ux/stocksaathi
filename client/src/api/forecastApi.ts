import { apiClient } from './client';

export type ForecastStatus =
  | 'out_of_stock'
  | 'reorder_now'
  | 'covered_by_order'
  | 'healthy'
  | 'insufficient_data'
  | string;

export type DemandSource =
  | 'ml_forecast_7d'
  | 'historical_mean'
  | 'product_reorder_fallback'
  | 'insufficient_data'
  | string;

export interface ForecastMetricSet {
  mae: number;
  rmse: number;
  wape_pct?: number;
}

export interface MlModelMetrics {
  moving_average_7d?: ForecastMetricSet;
  random_forest?: ForecastMetricSet;
}

export interface MlHealthInfo {
  status: string;
  modelLoaded: boolean;
  featureCount: number | null;
  horizonDays: number;
  trainedOn: string | null;
  trainRange: [string, string] | null;
  testRange: [string, string] | null;
  metrics: MlModelMetrics | null;
}

export interface ForecastHealthResponse {
  status: string;
  mlServiceOnline: boolean;
  ml?: MlHealthInfo;
  message?: string;
}

export interface ForecastRecommendation {
  productId: string;
  productName: string;
  category: string;
  supplierName: string | null;
  unit: string;
  status: ForecastStatus;
  demandSource: DemandSource;
  method: 'random_forest' | 'moving_average' | 'linear_regression' | string;
  avgDailyDemand: number;
  predictedDemand: number;
  horizonDays: number;
  historyDays: number;
  leadTimeDays: number;
  safetyStock: number;
  reorderPoint: number;
  onHandStock: number;
  expiredStockQty: number;
  onOrderQty: number;
  inventoryPosition: number;
  targetStockLevel: number;
  daysOfCoverOnHand: number | null;
  recommendedQty: number;
  shouldReorder: boolean;
  explanation: string;
  generatedAt: string;
  isSavedFallback?: boolean;
}

export interface LiveForecastResponse {
  status: string;
  count: number;
  summary: Record<string, number>;
  mlPredictionsUsed: number;
  trainedOn: string | null;
  disclaimer: string | null;
  recommendations: ForecastRecommendation[];
}

export interface GenerateForecastPayload {
  productIds?: string[];
  coverDays?: number;
  lookbackDays?: number;
  serviceZ?: number;
}

interface RawBackendRecommendation {
  product_id?: string;
  productId?: string;
  product_name?: string;
  productName?: string;
  category?: string;
  supplierName?: string | null;
  unit?: string;
  status?: string;
  demand_source?: string;
  demandSource?: string;
  method?: string;
  avg_daily_demand?: number;
  avgDailyDemand?: number;
  predictedDemand?: number;
  horizonDays?: number;
  historyDays?: number;
  lead_time_days?: number;
  leadTimeDays?: number;
  safety_stock?: number;
  safetyStock?: number;
  reorder_point?: number;
  reorderPoint?: number;
  on_hand_stock?: number;
  onHandStock?: number;
  expiredStockQty?: number;
  on_order_qty?: number;
  onOrderQty?: number;
  inventory_position?: number;
  inventoryPosition?: number;
  target_stock_level?: number;
  targetStockLevel?: number;
  days_of_cover_on_hand?: number | null;
  daysOfCoverOnHand?: number | null;
  recommended_qty?: number;
  recommendedQty?: number;
  should_reorder?: boolean;
  shouldReorder?: boolean;
  explanation?: string;
  generatedAt?: string;
}

interface RawSavedForecast {
  _id?: string;
  productId?:
    | string
    | {
        _id?: string;
        name?: string;
        category?: string;
        unit?: string;
        stockQuantity?: number;
        reorderLevel?: number;
        supplierId?: { name?: string; leadTimeDays?: number } | null;
      };
  horizonDays?: number;
  predictedDemand?: number;
  stockAtForecast?: number;
  suggestedReorderQuantity?: number;
  method?: string;
  historyDays?: number;
  reason?: string;
  generatedAt?: string;
}

function normalizeRecommendation(raw: RawBackendRecommendation): ForecastRecommendation {
  const horizonDays = Number(raw.horizonDays ?? 7) || 7;
  const avgDailyDemand = Number(raw.avg_daily_demand ?? raw.avgDailyDemand ?? 0);
  const predictedDemand = Number(
    raw.predictedDemand ?? Math.round(avgDailyDemand * horizonDays * 100) / 100
  );
  const recommendedQty = Number(raw.recommended_qty ?? raw.recommendedQty ?? 0);
  const onHandStock = Number(raw.on_hand_stock ?? raw.onHandStock ?? 0);
  const onOrderQty = Number(raw.on_order_qty ?? raw.onOrderQty ?? 0);
  const expiredStockQty = Number(raw.expiredStockQty ?? 0);

  return {
    productId: String(raw.productId ?? raw.product_id ?? ''),
    productName: String(raw.productName ?? raw.product_name ?? 'Product'),
    category: String(raw.category ?? 'General'),
    supplierName: raw.supplierName ?? null,
    unit: String(raw.unit ?? 'pcs'),
    status: String(raw.status ?? (recommendedQty > 0 ? 'reorder_now' : 'healthy')),
    demandSource: String(raw.demand_source ?? raw.demandSource ?? 'insufficient_data'),
    method: String(raw.method ?? 'moving_average'),
    avgDailyDemand,
    predictedDemand,
    horizonDays,
    historyDays: Number(raw.historyDays ?? 0),
    leadTimeDays: Number(raw.lead_time_days ?? raw.leadTimeDays ?? 2),
    safetyStock: Number(raw.safety_stock ?? raw.safetyStock ?? 0),
    reorderPoint: Number(raw.reorder_point ?? raw.reorderPoint ?? 0),
    onHandStock,
    expiredStockQty,
    onOrderQty,
    inventoryPosition: Number(raw.inventory_position ?? raw.inventoryPosition ?? onHandStock + onOrderQty),
    targetStockLevel: Number(raw.target_stock_level ?? raw.targetStockLevel ?? 0),
    daysOfCoverOnHand:
      raw.days_of_cover_on_hand !== undefined
        ? raw.days_of_cover_on_hand
        : raw.daysOfCoverOnHand !== undefined
          ? raw.daysOfCoverOnHand
          : null,
    recommendedQty,
    shouldReorder: Boolean(raw.should_reorder ?? raw.shouldReorder ?? recommendedQty > 0),
    explanation: String(raw.explanation ?? ''),
    generatedAt: String(raw.generatedAt ?? new Date().toISOString()),
  };
}

function normalizeSavedForecast(raw: RawSavedForecast): ForecastRecommendation {
  const product = typeof raw.productId === 'object' && raw.productId !== null ? raw.productId : null;
  const horizonDays = Number(raw.horizonDays ?? 7) || 7;
  const predictedDemand = Number(raw.predictedDemand ?? 0);
  const avgDailyDemand = horizonDays > 0 ? Math.round((predictedDemand / horizonDays) * 100) / 100 : 0;
  const stock = Number(product?.stockQuantity ?? raw.stockAtForecast ?? 0);
  const suggestedQty = Number(raw.suggestedReorderQuantity ?? 0);
  const historyDays = Number(raw.historyDays ?? 0);
  const method = String(raw.method ?? 'moving_average');

  let status: ForecastStatus = 'healthy';
  if (stock <= 0 && avgDailyDemand > 0) status = 'out_of_stock';
  else if (suggestedQty > 0) status = 'reorder_now';
  else if (historyDays < 7 && avgDailyDemand === 0) status = 'insufficient_data';

  let demandSource: DemandSource = 'historical_mean';
  if (method === 'random_forest') demandSource = 'ml_forecast_7d';
  else if (avgDailyDemand === 0 && historyDays < 7) demandSource = 'insufficient_data';

  return {
    productId: String(product?._id ?? (typeof raw.productId === 'string' ? raw.productId : raw._id ?? '')),
    productName: String(product?.name ?? 'Product'),
    category: String(product?.category ?? 'General'),
    supplierName: product?.supplierId?.name ?? null,
    unit: String(product?.unit ?? 'pcs'),
    status,
    demandSource,
    method,
    avgDailyDemand,
    predictedDemand,
    horizonDays,
    historyDays,
    leadTimeDays: Number(product?.supplierId?.leadTimeDays ?? 2),
    safetyStock: 0,
    reorderPoint: Number(product?.reorderLevel ?? 0),
    onHandStock: stock,
    expiredStockQty: 0,
    onOrderQty: 0,
    inventoryPosition: stock,
    targetStockLevel: 0,
    daysOfCoverOnHand: avgDailyDemand > 0 ? Math.round((stock / avgDailyDemand) * 10) / 10 : null,
    recommendedQty: suggestedQty,
    shouldReorder: suggestedQty > 0,
    explanation: String(raw.reason ?? 'Saved forecast snapshot from MongoDB.'),
    generatedAt: String(raw.generatedAt ?? ''),
    isSavedFallback: true,
  };
}

export async function getForecastHealth(): Promise<ForecastHealthResponse> {
  const { data } = await apiClient.get<ForecastHealthResponse>('/forecasts/health');
  return data;
}

export async function getLiveForecasts(): Promise<LiveForecastResponse> {
  const { data } = await apiClient.get<{
    status: string;
    count: number;
    summary?: Record<string, number>;
    mlPredictionsUsed?: number;
    trainedOn?: string | null;
    disclaimer?: string | null;
    recommendations?: RawBackendRecommendation[];
  }>('/forecast');

  return {
    status: data.status,
    count: data.count ?? 0,
    summary: data.summary ?? {},
    mlPredictionsUsed: data.mlPredictionsUsed ?? 0,
    trainedOn: data.trainedOn ?? null,
    disclaimer: data.disclaimer ?? null,
    recommendations: (data.recommendations ?? []).map(normalizeRecommendation),
  };
}

export async function generateForecasts(
  payload: GenerateForecastPayload = {}
): Promise<LiveForecastResponse> {
  const { data } = await apiClient.post<{
    status: string;
    count: number;
    summary?: Record<string, number>;
    mlPredictionsUsed?: number;
    trainedOn?: string | null;
    disclaimer?: string | null;
    recommendations?: RawBackendRecommendation[];
  }>('/forecasts/generate', payload);

  return {
    status: data.status,
    count: data.count ?? 0,
    summary: data.summary ?? {},
    mlPredictionsUsed: data.mlPredictionsUsed ?? 0,
    trainedOn: data.trainedOn ?? null,
    disclaimer: data.disclaimer ?? null,
    recommendations: (data.recommendations ?? []).map(normalizeRecommendation),
  };
}

export async function listSavedForecasts(): Promise<ForecastRecommendation[]> {
  const { data } = await apiClient.get<{
    forecasts?: RawSavedForecast[];
  }>('/forecasts');
  return (data.forecasts ?? []).map(normalizeSavedForecast);
}

export async function getProductForecast(productId: string): Promise<{
  forecast: ForecastRecommendation | null;
  trainedOn: string | null;
  disclaimer: string | null;
}> {
  const { data } = await apiClient.get<{
    forecast?: RawBackendRecommendation | null;
    trainedOn?: string | null;
    disclaimer?: string | null;
  }>(`/forecast/${productId}`);

  return {
    forecast: data.forecast ? normalizeRecommendation(data.forecast) : null,
    trainedOn: data.trainedOn ?? null,
    disclaimer: data.disclaimer ?? null,
  };
}
