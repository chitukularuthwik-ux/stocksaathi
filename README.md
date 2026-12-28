# StockSaathi

Multi-tenant inventory, batch-expiry, and 7-day demand forecasting web app for Indian grocery and retail stores (IST `UTC+5:30`, INR).

**Live demo:** https://stocksaathi-psi.vercel.app

## Screenshots

### Dashboard
![Dashboard overview](docs/screenshots/dashboard.png)

### Products
![Products catalog](docs/screenshots/products.png)

### Sales (FEFO / FIFO)
![Sales billing](docs/screenshots/sales.png)

### AI Insights
![AI Insights 7-day demand forecast](docs/screenshots/ai-insights.png)

### Reports
![Daily sales and profit report](docs/screenshots/reports.png)

## Features

- **Authentication and roles:** JWT-based sign-up and login with `bcryptjs` password hashing and rate limiting on auth routes. Supports `owner` and `staff` roles; deleting/restoring products or suppliers, cancelling sales/purchases, updating shop settings, and generating forecasts are restricted to `owner`.
- **Shop-scoped multi-tenancy:** Every API route derives the active shop from the authenticated user (`req.shopId`), not from a URL parameter. Shop settings cover currency, timezone, and expiry alert windows.
- **Products and categories:** Create, search, list, update, soft-delete, and restore products with category listings and manual reorder levels.
- **Suppliers:** Create, update, soft-delete, and restore suppliers, set supplier lead times, and link or unlink products to suppliers.
- **Batch-tracked purchases and sales:** Purchases create inventory batches with optional expiry dates and purchase costs (cancelling a purchase is blocked if any batch stock has already been used). Sales deduct stock automatically using **FEFO** (earliest expiry first), then **FIFO** (oldest received first), and owners can cancel sales.
- **Expiry alerts and notifications:** A background job (`expiryAlertJob.js`) periodically sweeps for expiring stock (default interval: 1 hour, configurable via `EXPIRY_CHECK_INTERVAL_MS`), paired with on-demand notification sync, filtering, and mark-read / mark-all-read endpoints.
- **Reports and CSV exports:** Daily and monthly sales summaries (including FEFO cost of goods sold), plus client-side CSV downloads on the Reports and AI Insights pages.
- **AI Insights:** Triggers the FastAPI ML service to generate 7-day demand forecasts and reorder recommendations, compares historical completed sales against predicted 7-day daily averages, and shows plain-English reorder explanations and stockout risk status.

## Tech Stack

| Layer | Technologies |
| --- | --- |
| Frontend (`client/`) | React 19, TypeScript, Vite 8, React Router 7, Tailwind CSS 4, Axios, Recharts, Lucide React, oxlint |
| Backend API (`server/`) | Node.js (ES modules), Express 5, Mongoose 9, Zod 4, JWT, bcryptjs, Helmet, CORS, express-rate-limit, Morgan |
| Database | MongoDB (Mongoose models: `Shop`, `User`, `Product`, `Supplier`, `Batch`, `Purchase`, `Sale`, `Forecast`, `Notification`; `StockAdjustment` schema exists without active writers) |
| ML Service (`ml/`) | Python, FastAPI, Uvicorn, Pydantic, scikit-learn `1.10.0` (`RandomForestRegressor`), pandas, NumPy, joblib |

### Architecture

```mermaid
flowchart LR
    React["React Client (client/)<br/>Vite + TypeScript + Recharts"]
    Express["Express API (server/)<br/>JWT Auth, FEFO/FIFO, Jobs"]
    Mongo[("MongoDB<br/>Shops, Batches, Sales, Forecasts")]
    ML["FastAPI ML Service (ml/)<br/>RandomForest 7d + Reorder Logic"]

    React -- "REST /api/* (Bearer JWT)" --> Express
    Express -- "Mongoose ODM" --> Mongo
    Express -- "HTTP POST /predict & /recommend-reorder<br/>(optional X-ML-API-Key)" --> ML
    Express -- "GET /health" --> ML
```

## How Forecasting Works

1. **Completed-day IST history window (`server/src/controllers/forecastController.js`):**
   - Uses a 90-day lookback (`DEFAULT_LOOKBACK_DAYS = 90`) ending at the last completed calendar day in IST (`UTC+5:30`), excluding the partial current day (`soldAt < today 00:00+05:30`).
   - Reconstructs end-of-day usable stock per product from `Batch` receipts, inclusive `expiryDate` values, and completed `Sale` allocations (`buildEndOfDayStockMap`), excluding cancelled sales and expired stock.

2. **Stockout handling:**
   - On the server, a day is marked as a stockout only when `endStock <= 0 && qtySold <= 0` (`isStockoutDay`). Sold-out days with positive sales are kept in the recent sales list, though actual demand on those days may have been higher.
   - For the recent demand window (`RECENT_WINDOW_DAYS = 28`), stockout days are excluded. If every day in the recent 28-day window is a stockout, it falls back to the latest 28 non-stockout days within the 90-day lookback window.
   - During model feature engineering (`ml/train_and_predict_rf.py`), `is_stockout` days are masked to `NaN` for rolling means/stds and zero-ratio calculations (and forward-filled for `slope_14d`), while `sales_t` and `lag_1`..`lag_14` retain raw `daily_quantity_sold`. Training and evaluation rows whose 7-day target window contains any stockout (`target_has_stockout`) are dropped.
   - During inference (`ml/app.py`), products with fewer than `MIN_HISTORY_DAYS` (default `15`) daily records or too few in-stock days to build valid features are returned in `skipped_products` rather than failing the whole `/predict` request.

3. **Scale-invariant model features (`ml/train_and_predict_rf.py`):**
   - The `RandomForestRegressor` (`n_estimators=300`, `max_depth=12`) uses **19 numeric features** and omits `product_id`, `category`, and raw `roll_mean_28` so it can generalize to unseen products.
   - **12 features scaled by `max(roll_mean_28, 0.1)` (`MIN_SCALE = 0.1`):** `sales_t`, `lag_1`, `lag_2`, `lag_3`, `lag_7`, `lag_14`, `roll_mean_7`, `roll_mean_14`, `roll_std_7`, `roll_std_14`, `trend_7_vs_28`, `slope_14d`.
   - **7 unscaled / dimensionless features:** `zero_ratio_14`, `stockout_count_7`, `ratio_7_vs_28`, `day_of_week_num`, `is_weekend`, `next_7d_early_month_days`, `price_ratio`.
   - The training target is normalized as `target_next_7d / (max(roll_mean_28, 0.1) * 7)` and multiplied back at inference (`unscale_predictions`). When `roll_mean_28 <= 0`, the prediction is returned as `0`.

4. **Reorder logic (`ml/reorder_recommender.py`):**
   - `inventory_position = on_hand_stock + on_order_qty` (expired stock is excluded from `on_hand_stock`).
   - `safety_stock`:
     - `0` if `lead_time_days == 0`.
     - `service_z * stdev(recent_daily_sales) * sqrt(lead_time_days)` when at least 7 days of sales history are available (default `service_z = 1.65`).
     - `avg_daily * 0.5 * sqrt(lead_time_days)` when fewer than 7 days are available.
   - `reorder_point = avg_daily * lead_time_days + safety_stock`
   - `target_stock_level = reorder_point + avg_daily * cover_days` (default `cover_days = 7`, default `lead_time_days = 2` if not set on the supplier).
   - If `inventory_position <= reorder_point`, the recommended quantity is `target_stock_level - inventory_position`, rounded up to whole units for discrete units (`pcs`, `pack`, `dozen`, `box`) or 2 decimals otherwise.

5. **Fallbacks:**
   - **Demand source priority:** `ml_forecast_7d` (requires a valid 7-day ML prediction and `history_days >= 14` in the recommender; `server` and `ml/app.py` enforce `15` daily records before sending to/running the model) → `historical_mean` (mean of non-stockout recent daily sales) → `product_reorder_fallback` (uses the saved manual `reorderLevel`, targeting `2 * reorderLevel`) → `insufficient_data` (no sales history and no manual reorder level) or `no_demand` (average daily demand is `0`).
   - If a product is skipped by `/predict`, the server still requests reorder recommendations using the fallback path above.

## Results (Synthetic Data Only)

> **Important:** The saved model (`ml/models/stocksaathi_rf_7d.joblib`) was trained and evaluated **solely on synthetic data** (`stocksaathi_synthetic_sales_clean.csv`, 2,100 rows across 10 simulated products; `trained_on: synthetic_data_only`). These numbers do **not** represent accuracy on real shop data.

Saved model metadata (`train_range`: `2026-05-19` to `2026-10-12`, `test_range`: `2026-10-20` to `2026-11-23`, with a chronological split ensuring training targets end before the test start date):

### Leave-one-product-out (unseen products, 10 products, 315 test rows)

| Model | WAPE | MAE (units / 7d) | RMSE (units / 7d) |
| --- | --- | --- | --- |
| 7-day moving average baseline | 20.0% (19.99%) | 15.85 | 22.33 |
| Random Forest (`stocksaathi_rf_7d.joblib`) | **15.1% (15.12%)** | **11.99** | **16.70** |

Compared with the 7-day moving average baseline on leave-one-product-out evaluation, the Random Forest reduces WAPE by **4.9 percentage points** (20.0% → 15.1%) and MAE by **3.86 units** (15.85 → 11.99).

### Chronological split (seen products, same date window)

| Model | WAPE | MAE (units / 7d) | RMSE (units / 7d) |
| --- | --- | --- | --- |
| 7-day moving average baseline | 20.0% (19.99%) | 15.85 | 22.33 |
| Random Forest (`stocksaathi_rf_7d.joblib`) | 15.1% (15.06%) | 11.95 | 16.71 |

## Local Setup

Run the three services in separate terminals. Never commit `.env` files or real credentials.

### 1. Backend API (`server/`)

```bash
cd server
cp .env.example .env
npm install
npm run dev
```

Environment variables (`server/.env.example` and `server/src/config/env.js`):

| Variable | Required | Default / Notes |
| --- | --- | --- |
| `PORT` | No | `5001` |
| `NODE_ENV` | No | `development` (`production` requires explicit `https://` `CLIENT_URL`) |
| `CLIENT_URL` | No | `http://localhost:5173` (comma-separated origins supported) |
| `MONGODB_URI` | Yes | MongoDB connection string (placeholder in `.env.example`) |
| `JWT_SECRET` | Yes | At least 32 random characters; must not start with `replace-with` |
| `JWT_EXPIRES_IN` | No | `7d` in development, `1d` in production |
| `ML_SERVICE_URL` | No | `http://127.0.0.1:8000` |
| `ML_TIMEOUT_MS` | No | `15000` |
| `ML_API_KEY` | No | Optional shared secret sent in `X-ML-API-Key` header; leave blank locally if unset in `ml/` |
| `EXPIRY_CHECK_INTERVAL_MS` | No | Optional override for expiry alert sweep (default `3600000` ms, min `10000` ms) |

### 2. ML Service (`ml/`)

```bash
cd ml
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --reload --host 127.0.0.1 --port 8000
```

For production-only installs (without `matplotlib`), use `pip install -r requirements-prod.txt`.

Environment variables (`ml/app.py`):

| Variable | Default | Notes |
| --- | --- | --- |
| `MODEL_PATH` | `models/stocksaathi_rf_7d.joblib` | Path to the trained joblib model artifact |
| `MIN_HISTORY_DAYS` | `15` | Minimum daily records required per product in `/predict` |
| `ML_API_KEY` | `""` | When set, all endpoints except `/health`, `/docs`, and `/openapi.json` require matching `X-ML-API-Key` |
| `LOG_LEVEL` | `INFO` | Python logging level |

To regenerate synthetic data and retrain the model:

```bash
cd ml
python3 generate_synthetic_sales.py
python3 inspect_and_clean.py
python3 train_and_predict_rf.py
```

### 3. Frontend (`client/`)

```bash
cd client
cp .env.example .env
npm install
npm run dev
```

Environment variables (`client/.env.example`):

| Variable | Default / Notes |
| --- | --- |
| `VITE_API_BASE_URL` | `http://localhost:5001/api` (must include the `/api` prefix) |

### Test and Check Commands

```bash
# Server forecast unit tests
cd server && npm test

# ML unit tests (inside ml/.venv)
cd ml && python3 -m unittest discover -s . -p "test_*.py" -v

# Client build and lint
cd client && npm run build && npm run lint

# Client utility unit tests (no npm test script in client/package.json; requires tsx)
cd client && npx tsx --test src/utils/*.test.ts
```

## Limitations

- **Not validated on real shop data:** Both training and evaluation use synthetic sales data only; real kirana/retail demand patterns, promotions, and seasonality have not been validated.
- **Sold-out days may understate demand:** Days where usable stock hit zero with positive sales are retained in history, and observed sales are capped by available stock, so true demand on those days may have been higher.
- **Pending orders are not tracked:** `forecastController.js` currently sends `on_order_qty: 0` when requesting reorder recommendations, so open purchase orders not yet received are not subtracted from suggested order quantities.
- **Manual stock adjustments are not wired up:** A `StockAdjustment` Mongoose schema exists in `server/src/models/StockAdjustment.js`, but there are no routes or controllers writing to it yet.

## Author

Solo project built end-to-end by Ruthwik (frontend, backend API, MongoDB schema, ML forecasting service, and deployment).
