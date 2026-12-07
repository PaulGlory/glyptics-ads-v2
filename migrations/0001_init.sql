-- Glyptics Ads V2: core schema (Cloudflare D1 / SQLite). Every business table carries workspace_id.
PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, display_name TEXT, auth_provider TEXT NOT NULL DEFAULT 'password',
  status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE workspaces (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL CHECK (type IN ('personal','agency')),
  owner_user_id TEXT NOT NULL REFERENCES users(id), timezone TEXT NOT NULL DEFAULT 'Africa/Lagos', default_currency TEXT NOT NULL DEFAULT 'NGN',
  automation_mode TEXT NOT NULL DEFAULT 'monitoring' CHECK (automation_mode IN ('monitoring','assisted','full')),
  emergency_stop INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE memberships (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id), user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN ('owner','admin','media_buyer','analyst','client_viewer')),
  status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (workspace_id, user_id));

CREATE TABLE meta_connections (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), provider TEXT NOT NULL DEFAULT 'meta',
  encrypted_token_ref TEXT NOT NULL, token_expiry TEXT, scopes TEXT, status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE ad_accounts (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), connection_id TEXT NOT NULL REFERENCES meta_connections(id),
  meta_account_id TEXT NOT NULL, name TEXT, currency TEXT, timezone TEXT, status TEXT, automation_mode TEXT NOT NULL DEFAULT 'monitoring',
  last_synced_at TEXT, UNIQUE (workspace_id, meta_account_id));

CREATE TABLE products (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), sku TEXT NOT NULL, name TEXT NOT NULL,
  selling_price REAL, unit_cost REAL, fulfilment_cost REAL, currency TEXT DEFAULT 'NGN', status TEXT NOT NULL DEFAULT 'active', UNIQUE (workspace_id, sku));

CREATE TABLE campaigns (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), ad_account_id TEXT NOT NULL REFERENCES ad_accounts(id),
  meta_campaign_id TEXT NOT NULL, name TEXT, objective TEXT, kind TEXT CHECK (kind IN ('sales','messages','traffic','other')), status TEXT,
  budget_type TEXT, budget_amount REAL, product_id TEXT REFERENCES products(id), protected INTEGER NOT NULL DEFAULT 0, paused_by_user INTEGER NOT NULL DEFAULT 0,
  UNIQUE (workspace_id, meta_campaign_id));

CREATE TABLE ad_sets (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), campaign_id TEXT NOT NULL REFERENCES campaigns(id),
  meta_adset_id TEXT NOT NULL, name TEXT, status TEXT, budget_amount REAL, targeting_summary TEXT, UNIQUE (workspace_id, meta_adset_id));

CREATE TABLE ads (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), ad_set_id TEXT NOT NULL REFERENCES ad_sets(id),
  meta_ad_id TEXT NOT NULL, name TEXT, status TEXT, creative_id TEXT, creative_label TEXT, UNIQUE (workspace_id, meta_ad_id));

CREATE TABLE insight_facts (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id), object_type TEXT NOT NULL CHECK (object_type IN ('account','campaign','ad_set','ad')),
  object_id TEXT NOT NULL, date TEXT NOT NULL, metric_payload TEXT NOT NULL, fetched_at TEXT NOT NULL, attribution_setting TEXT,
  PRIMARY KEY (workspace_id, object_type, object_id, date));

CREATE TABLE rules (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), name TEXT NOT NULL, scope TEXT NOT NULL DEFAULT '{}',
  condition_json TEXT NOT NULL, evidence_json TEXT NOT NULL, action_json TEXT NOT NULL, priority INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','paused','archived')), UNIQUE (workspace_id, name));

CREATE TABLE recommendations (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), object_id TEXT NOT NULL, diagnosis TEXT, evidence_json TEXT,
  confidence TEXT CHECK (confidence IN ('High','Medium','Low')), suggested_action TEXT, status TEXT NOT NULL DEFAULT 'open',
  expires_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE action_proposals (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), object_id TEXT NOT NULL, action_type TEXT NOT NULL,
  before_state TEXT, proposed_state TEXT, reason TEXT, approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending','approved','rejected','expired','executed')),
  expires_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE action_logs (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), actor_id TEXT, object_id TEXT NOT NULL, action_type TEXT NOT NULL,
  request_payload TEXT, result_payload TEXT, status TEXT NOT NULL CHECK (status IN ('pending','success','failed','uncertain')),
  idempotency_key TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (workspace_id, idempotency_key));

CREATE TABLE inventory_snapshots (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), product_id TEXT NOT NULL REFERENCES products(id),
  available_qty REAL, source TEXT, observed_at TEXT NOT NULL);

CREATE TABLE orders (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), external_order_id TEXT NOT NULL, product_id TEXT REFERENCES products(id),
  quantity REAL, status TEXT, revenue REAL, order_date TEXT, attribution_data TEXT, UNIQUE (workspace_id, external_order_id));

CREATE TABLE notifications (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), channel TEXT NOT NULL, event_type TEXT NOT NULL,
  payload TEXT, delivery_status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE job_runs (
  id TEXT PRIMARY KEY, workspace_id TEXT REFERENCES workspaces(id), job_type TEXT NOT NULL, started_at TEXT NOT NULL, completed_at TEXT,
  status TEXT NOT NULL DEFAULT 'running', error_code TEXT, records_processed INTEGER DEFAULT 0);

CREATE TABLE audit_events (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), actor_id TEXT, event_type TEXT NOT NULL,
  target_type TEXT, target_id TEXT, details_json TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE INDEX idx_accounts_ws ON ad_accounts (workspace_id);
CREATE INDEX idx_campaigns_ws_acc ON campaigns (workspace_id, ad_account_id, status);
CREATE INDEX idx_adsets_campaign ON ad_sets (workspace_id, campaign_id);
CREATE INDEX idx_ads_adset ON ads (workspace_id, ad_set_id);
CREATE INDEX idx_facts_date ON insight_facts (workspace_id, object_id, date);
CREATE INDEX idx_reco_ws ON recommendations (workspace_id, status, created_at);
CREATE INDEX idx_proposals_ws ON action_proposals (workspace_id, approval_status, created_at);
CREATE INDEX idx_actions_obj ON action_logs (workspace_id, object_id, created_at);
CREATE INDEX idx_orders_product ON orders (workspace_id, product_id, order_date);
CREATE INDEX idx_inventory_product ON inventory_snapshots (workspace_id, product_id, observed_at);
CREATE INDEX idx_audit_ws ON audit_events (workspace_id, created_at);
CREATE INDEX idx_jobs_type ON job_runs (job_type, started_at);
