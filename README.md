# AquaAgent 2.0 — AI-Powered Smart Water Management System
### Built for Code Relay 5.0 – AI for Bharat

**AquaAgent 2.0** helps rural communities, Gram Panchayat water operators, farmers, and municipal engineers monitor water distribution pipelines, inspect pipeline photos for surface defects, detect abnormal pressure/flow patterns, prevent water wastage, and maintain human-verified control even in low-connectivity regions.

---

## 1. Honest Scope: Implemented Software vs. Future Hardware / External Services

| Capability | Status in Current Release | Notes |
| :--- | :--- | :--- |
| **Live Operations Dashboard & Digital Twin** | **Implemented (Software)** | React 18 + Vite + Tailwind + Recharts UI synced with FastAPI + SQLite. |
| **Synthetic Sensor Stream & Demo Mode** | **Implemented (Demo Mode)** | Clearly labeled `DEMO_SIMULATED`; supports normal, leak, pressure surge, depletion, and manual slider injection. |
| **AI Pipeline Defect Detection (CV)** | **Implemented (Local CV Prototype)** | Pillow + NumPy spatial feature extractor (Sobel gradient cracks, oxidized rust hue, moisture contrast) with SVG bounding boxes, EXIF stripping, and SQLite verification history. *Not a custom-trained YOLO/deep learning model.* |
| **Intelligent Anomaly Detection** | **Implemented (Deterministic + Stats)** | Rule-based thresholds + rolling Z-score and rate-of-change ($\Delta P$, $\Delta F$) with explicit `rules_triggered` explanations. |
| **Operator Approval & Audit Gate** | **Implemented (Software)** | Consequential valve shutdowns require human confirmation or pass through the SQLite Pending Approval Queue. |
| **AI for Bharat (Hindi, Low-Bandwidth, Offline Sync)** | **Implemented (Software)** | Bilingual English / हिन्दी UI, 10s low-bandwidth polling mode, `localStorage` offline buffering, and idempotent `POST /api/sync/batch`. |
| **Analytics & CSV Export** | **Implemented (Software)** | Daily/weekly/monthly usage charts (baseline estimates clearly labeled), wastage estimates, and sanitized CSV downloads. |
| **Physical ESP32 + Flow/Pressure Sensors** | **Hardware-Ready (`iot/esp32_sensor.ino` + `/api/telemetry`)** | Backend ingests live hardware JSON and monitors heartbeat timeouts, but physical sensors are not attached in this software environment. |
| **Motorized Smart Solenoid Valves** | **Phase 2 Hardware** | Valve commands actuate the software Digital Twin and log operator approvals; physical relays require Phase 2 field wiring. |
| **Optional Gemini Vision Augmentation** | **Optional External Service** | Works 100% offline locally; only calls Gemini Vision if `GEMINI_API_KEY` is configured in `.env`. |

---

## 2. Technology Stack

- **Frontend:** React 18, Vite 6, Tailwind CSS, Recharts, Lucide Icons (`frontend/`)
- **Backend:** Python 3.12, FastAPI, Uvicorn, Pydantic v2, Pillow, NumPy (`backend/`)
- **Persistence:** SQLite (`backend/aquaagent.db`) with tables for `water_readings`, `alerts`, `defect_detections`, `operator_actions`, `iot_nodes`, `usage_rollups`, and `sync_receipts`
- **IoT Sketch:** Arduino/ESP32 telemetry firmware (`iot/esp32_sensor.ino`)

---

## 3. Key Features

1. **Modern Operations Dashboard**: Real-time KPIs (Total Flow, Pressure, Pipeline Health, Detected Defects, Daily Usage, Active Alerts, Sensor Connection Status, Reservoir Level), interactive Digital Twin, and live Recharts telemetry.
2. **AI Pipeline Defect Detection (`Defect AI` tab)**:
   - Upload JPEG/PNG/WEBP images (EXIF/GPS metadata automatically stripped before storage) or test immediately with 3 built-in sample pipeline images (`crack`, `corrosion`, `healthy`).
   - Renders bounding-box overlays, confidence scores, pixel evidence metrics, human Confirm/Dismiss workflow, and persistent SQLite history.
3. **Smart Pressure, Flow & Anomaly Monitoring (`Pressure & Flow` tab)**:
   - Displays transparent triggered rules (`FLOW_GT_75_LPM`, `CROSS_CORRELATION_SURGE_DROP`, `PRESSURE_GT_4_8_BAR`, `ROLLING_Z_SCORE_FLOW`, `IOT_HEARTBEAT_TIMEOUT_EXCEEDED`), possible causes, and recommended inspection actions.
4. **Human-Verified Flow Control (`Flow & Approvals` tab)**:
   - Valve shutdowns (`V1`–`V4`) trigger a safety confirmation dialog or stage a request in the **Pending Operator Approvals** queue with full audit logging.
5. **Alert & Notification Centre (`Alert Centre` tab)**:
   - Filterable by severity (`HIGH`, `MEDIUM`, `LOW`) and status (`ACTIVE`, `RESOLVED`), covering leaks, pressure surges, unusual flow, sensor disconnection, and CV defects.
6. **AI for Bharat (`AI for Bharat` tab)**:
   - Full English / हिन्दी toggle, Low-Bandwidth mode (`10s` polling + compact visuals), and Offline Buffer Queue with batch sync upon reconnection.
7. **Analytics & Reports (`Analytics & Reports` tab)**:
   - Daily (7d), Weekly (4w), and Monthly (6m) usage & wastage estimates (explicitly labeled as estimates) + sanitized CSV exports.

---

## 4. Local Installation & Execution

### Prerequisites
- Python 3.10+ (tested on Python 3.12)
- Node.js 18+

### Step 1: Configure Environment (Optional)
```bash
cp .env.example .env
cp frontend/.env.example frontend/.env.local
```
*Note: No API keys are required to run AquaAgent 2.0 locally.*

### Step 2: Install & Run Backend (Port 8000)
```bash
cd backend
pip install -r requirements.txt
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```
Swagger API Docs: `http://127.0.0.1:8000/docs`

### Step 3: Install & Run Frontend (Port 5173)
```bash
cd frontend
npm install
npm run dev
```
Dashboard URL: `http://localhost:5173`

---

## 5. Running Automated Tests & Build Verification

### Backend Automated Test Suite (`pytest`)
```bash
cd backend
python -m pytest test_api.py -v
```

### Frontend Production Build Check
```bash
cd frontend
npm run build
```

---

## 6. Key API Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Backend, database, and CV engine health check |
| `GET` | `/api/system-status` | Live telemetry KPIs, anomaly diagnosis, and sensor status |
| `GET` / `POST` | `/api/water-data` | Retrieve telemetry history or ingest validated reading |
| `POST` | `/api/telemetry` | ESP32 hardware-compatible telemetry ingestion (`flow_in`, `flow_out`, `pressure`, `zone`) |
| `GET` | `/api/sensors/status` | Registered simulation & ESP32 hardware nodes + heartbeat state |
| `POST` | `/api/defects/analyze` | Upload pipeline image for CV defect detection + bounding boxes |
| `GET` | `/api/defects` | List stored defect detections from SQLite |
| `POST` | `/api/defects/{id}/verify` | Operator verification (`CONFIRMED` / `DISMISSED`) |
| `GET` | `/api/defects/samples/{kind}` | Generate sample `crack`, `corrosion`, or `healthy` test PNG |
| `GET` / `POST` | `/api/approvals` / `/api/approvals/request` | Operator approval queue for consequential valve commands |
| `POST` | `/api/approvals/{id}/approve` | Approve & execute staged valve command |
| `GET` | `/api/alerts` | List active & resolved alerts |
| `POST` | `/api/alerts/{id}/resolve` | Mark alert resolved |
| `GET` | `/api/analytics/summary` | Daily/weekly/monthly usage, trends, alerts & defects breakdown |
| `GET` | `/api/reports/export?scope=all` | Download CSV report (formula-injection sanitized) |
| `POST` | `/api/sync/batch` | Sync buffered offline rural records with `client_id` deduplication |

---

## 7. Security & Privacy Practices
- Strict Pydantic range validation on all telemetry, manual readings, and approval requests.
- EXIF/GPS metadata stripped from every uploaded pipeline image via Pillow before storage.
- Secrets (`GEMINI_API_KEY`, `IOT_INGEST_KEY`) loaded only from environment variables, never exposed in frontend code or responses, and `.env` is ignored via `.gitignore`.
- CSV exports sanitize formula-leading characters (`=`, `+`, `-`, `@`).

---

## 8. Deployment Instructions (Vercel + Render + Docker)

### Option A: Render Blueprint (Full Stack)
1. Push repository to GitHub.
2. In Render Dashboard, choose **New -> Blueprint** and select `render.yaml`.
3. `aquaagent-backend` deploys `backend/` as a Python 3.12 web service (`uvicorn main:app --host 0.0.0.0 --port $PORT`, health check `/api/health`).
4. *(Optional)* Mount a persistent disk on Render and set `DB_PATH=/var/data/aquaagent.db` so SQLite telemetry survives redeploys.
5. Set `VITE_API_URL` on `aquaagent-frontend` to the live `aquaagent-backend` URL (e.g., `https://aquaagent-backend.onrender.com`), and restrict `CORS_ORIGINS` on the backend to your frontend origin.

### Option B: Vercel (Frontend) + Render/Docker (Backend)
1. Deploy `backend/` on Render (Option A) or via `backend/Dockerfile`:
   ```bash
   docker build -t aquaagent-backend ./backend
   docker run -p 8000:8000 -e CORS_ORIGINS="https://your-frontend.vercel.app" aquaagent-backend
   ```
2. Import the repository into Vercel (`vercel.json` automatically configures `cd frontend && npm install`, `cd frontend && npm run build`, output `frontend/dist`, and SPA rewrites).
3. In Vercel Project Settings -> Environment Variables, set:
   - `VITE_API_URL=https://your-backend-url.onrender.com`
4. Redeploy the Vercel frontend so Vite embeds `VITE_API_URL`.

---

## 9. Live Demo Verification Steps (Hackathon Checklist)
1. **Verify Health & Baseline**: Open dashboard -> confirm `API ONLINE` and `DEMO MODE • SYNTHETIC TELEMETRY` in header, Flow ~48 L/min, Pressure ~3.8 bar, Health `NORMAL`.
2. **Test Pipeline Defect Detection**: Open **Defect AI** tab -> click **Sample: Pipe Crack** (or upload a pipeline photo) -> verify bounding box highlight, confidence %, pixel evidence, and click **Confirm Defect**.
3. **Test Pressure/Flow & Anomaly Rules**: Open **Pressure & Flow** tab -> click **Simulate Zone B Leak** -> verify Flow surges to 95 L/min, Pressure drops to 2.0 bar, $\Delta P$/$\Delta F$ diagnostics update, and `rules_triggered` displays `FLOW_GT_75_LPM` + `CROSS_CORRELATION_SURGE_DROP`.
4. **Test Operator Authorization Gate**: Open **Flow & Approvals** tab -> switch role to `Read-Only Viewer` (controls lock) -> switch back to `Authorized Operator`, click **Approve & Execute** on staged `V3 -> CLOSED` -> verify Zone B isolates and Pressure recovers.
5. **Test Alert Centre & Analytics Export**: Open **Alert Centre** (filter & resolve active alert) -> open **Analytics & Reports** -> switch Daily/Weekly/Monthly charts and click **Export Full CSV**.
6. **Test AI for Bharat (Hindi + Low-Bandwidth + Offline Sync)**: Switch `EN | हिं` in header -> open **AI for Bharat** tab -> enable **Simulate Offline**, log a field reading, disable **Simulate Offline**, and observe automatic sync to SQLite.

