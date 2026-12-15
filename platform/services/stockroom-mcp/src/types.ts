
export type Role = "owner" | "admin" | "member";
export type PlanId = "free" | "pro" | "team";

export interface Identity {
  userId: string;
  companyId: string;
  role: Role;
  scopes: string[];
  clientId: string;
  expiresAt?: number;
  email?: string;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterMs: number;
}

export interface Subscription {
  id: string;
  type: string;
  url: string;
  mode: "webhook" | "poll" | "push";
  secret?: string;
}

export interface UsageResult {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
}

export interface UserStateApi {
  getDraft(): Promise<Draft | null>;
  saveDraft(draft: Draft): Promise<Draft>;
  clearDraft(): Promise<void>;
  checkRateLimit(input: {
    tool: string;
    limit: number;
    windowMs: number;
  }): Promise<RateLimitResult>;
  addSubscription(subscription: Subscription): Promise<Subscription[]>;
  removeSubscription(id: string): Promise<Subscription[]>;
  listSubscriptions(): Promise<Subscription[]>;
}

export interface CompanyMeterApi {
  consume(input: {
    month: string;
    limit: number;
    units?: number;
  }): Promise<UsageResult>;
  getUsage(month: string): Promise<number>;
  registerSubscriber(userId: string): Promise<void>;
  unregisterSubscriber(userId: string): Promise<void>;
  listSubscribers(): Promise<string[]>;
  reset(): Promise<void>;
}

export interface ObjectIdLike {
  toString(): string;
}

export interface ObjectNamespace<T> {
  idFromName(name: string): ObjectIdLike;
  idFromString(id: string): ObjectIdLike;
  get(id: ObjectIdLike): T;
  getByName(name: string): T;
}

export interface AppEnv {
  DB: D1Database;
  CACHE: KVNamespace;
  USER_STATE?: ObjectNamespace<UserStateApi>;
  COMPANY_METER?: ObjectNamespace<CompanyMeterApi>;
  IMPORTS?: Queue<ImportMessage>;
  EVENTS?: Queue<EventMessage>;
  REPORTS?: Workflow<ReportParams>;
  NEON?: Hyperdrive;
  DEV_TOKEN?: string;
  SERVICE_TOKEN?: string;
  AUTH_IDENTITY_URL?: string;
  AUTH?: Fetcher;
  AUTH_AUDIENCE?: string;
  OAUTH_ISSUER?: string;
  OAUTH_AUDIENCE?: string;
  OAUTH_JWKS_URL?: string;
  OAUTH_INTROSPECTION_URL?: string;
  ALLOWED_ORIGINS?: string;
  INTERNAL_TOKEN?: string;
  INTERNAL_COMPANY_ID?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_SECRET?: string;
  STRIPE_PUBLISHABLE_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_PRICE_PRO?: string;
  STRIPE_PRICE_TEAM?: string;
  CHECKOUT_BASE_URL?: string;
  KNOWLEDGE_ROOT?: string;
  EMBEDDING_DIMENSIONS?: string;
}

export interface ReportParams {
  runId: string;
  companyId: string;
  userId: string;
  role: Role;
  year: number;
  months: number;
}

export interface ImportMessage {
  importId: string;
  companyId: string;
  userId: string;
  role: Role;
  rows: ImportRow[];
  totalRows: number;
  createdAt: string;
}

export interface EventMessage {
  companyId: string;
  event: BusinessEvent;
}

export interface ImportRow {
  rowNumber: number;
  customer: string;
  totalCents: number;
  currency: string;
  note: string;
  createdAt: string;
  error?: string;
}

export interface DraftLine {
  product: string;
  quantity: number;
  unitCents: number;
}

export interface Draft {
  companyId: string;
  userId: string;
  customer: string;
  currency: string;
  lines: DraftLine[];
  updatedAt: string;
}

export interface SalesSummary {
  year: number;
  months: number;
  totalCents: number;
  orderCount: number;
  byMonth: Array<{ month: string; totalCents: number; orderCount: number }>;
  byCustomer: Array<{ customer: string; totalCents: number; orderCount: number }>;
  targetCents?: number;
  hitTarget?: boolean;
  approvedBy?: string;
}

export interface ReportRecord {
  runId: string;
  companyId: string;
  userId: string;
  status: "working" | "input_required" | "completed" | "failed" | "cancelled";
  step: string | null;
  summary: SalesSummary | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessEvent {
  id: string;
  companyId: string;
  type: "order.created" | "sales.threshold_reached" | "orders.imported";
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface AuditEntry {
  tool: string;
  ok: boolean;
  durationMs: number;
  errorType?: string;
}

export type WidgetName =
  | "kpi"
  | "table"
  | "chart"
  | "form"
  | "report"
  | "plan"
  | "dashboard";

export interface Note {
  id: string;
  companyId: string;
  userId: string;
  customer: string;
  title: string;
  body: string;
  tag: "sales" | "support" | "billing" | "other";
  createdAt: string;
}
