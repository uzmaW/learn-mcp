
import { HttpError } from "./auth";
import type {
  AppEnv,
  CompanyMeterApi,
  Identity,
  UserStateApi,
  WidgetName,
} from "./types";
import { widgetMeta } from "./widgets";

export interface ToolOutput {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  _meta?: Record<string, unknown>;
  isError?: boolean;
}

export const RATE_LIMIT = 30;
export const RATE_WINDOW_MS = 60_000;

export function text(
  value: string,
  structured?: Record<string, unknown>,
  widget?: WidgetName,
): ToolOutput {
  return {
    content: [{ type: "text", text: value }],
    ...(structured ? { structuredContent: structured } : {}),
    ...(widget ? { _meta: widgetMeta(widget) } : {}),
  };
}

export function failure(error: unknown): ToolOutput {
  const message =
    error instanceof HttpError
      ? error.message
      : error instanceof Error
        ? error.message
        : "The tool call failed.";
  return {
    content: [{ type: "text", text: message }],
    isError: true,
  };
}

export function userState(env: AppEnv, identity: Identity): UserStateApi {
  if (!env.USER_STATE) {
    throw new HttpError(503, "Per-user state is not configured on this server.");
  }
  return env.USER_STATE.get(
    env.USER_STATE.idFromName(`${identity.companyId}:${identity.userId}`),
  );
}

export function companyMeter(env: AppEnv, companyId: string): CompanyMeterApi {
  if (!env.COMPANY_METER) {
    throw new HttpError(503, "Usage metering is not configured on this server.");
  }
  return env.COMPANY_METER.get(env.COMPANY_METER.idFromName(companyId));
}

async function audit(
  env: AppEnv,
  identity: Identity,
  tool: string,
  ok: boolean,
  durationMs: number,
  errorType?: string,
): Promise<void> {
  if (!env.DB) return;
  try {
    await env.DB.prepare(
      `INSERT INTO audit_log (id, company_id, user_id, tool, ok, duration_ms, error_type, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        crypto.randomUUID(),
        identity.companyId,
        identity.userId,
        tool,
        ok ? 1 : 0,
        durationMs,
        errorType ?? null,
        new Date().toISOString(),
      )
      .run();
  } catch {
    // The audit table only exists from the security-hardening step onwards.
  }
}

export async function guardedTool(
  name: string,
  env: AppEnv,
  identity: Identity,
  units: number,
  fn: () => Promise<ToolOutput>,
): Promise<ToolOutput> {
  const started = Date.now();
  const traceId = crypto.randomUUID();

  try {
    if (env.USER_STATE) {
      const rate = await userState(env, identity).checkRateLimit({
        tool: name,
        limit: RATE_LIMIT,
        windowMs: RATE_WINDOW_MS,
      });
      if (!rate.allowed) {
        throw new HttpError(
          429,
          `Rate limit reached for ${name}; retry in ${Math.ceil(rate.retryAfterMs / 1000)}s.`,
        );
      }
    }

    if (env.COMPANY_METER) {
      const plan = await getPlanSafely(env, identity.companyId);
      if (plan) {
        const usage = await companyMeter(env, identity.companyId).consume({
          month: currentMonthKey(),
          limit: plan.limit,
          units,
        });
        if (!usage.allowed) {
          throw new HttpError(
            402,
            `The ${plan.plan} plan allows ${plan.limit} units per month. Upgrade or wait until next month.`,
          );
        }
      }
    }

    const result = await fn();
    await audit(env, identity, name, !result.isError, Date.now() - started);
    console.log(
      JSON.stringify({
        traceId,
        tool: name,
        companyId: identity.companyId,
        userId: identity.userId,
        ok: !result.isError,
        durationMs: Date.now() - started,
      }),
    );
    return result;
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    const errorType = error instanceof Error ? error.name : "Error";
    await audit(env, identity, name, false, Date.now() - started, errorType);
    console.log(
      JSON.stringify({
        traceId,
        tool: name,
        companyId: identity.companyId,
        userId: identity.userId,
        ok: false,
        status,
        durationMs: Date.now() - started,
        errorType,
      }),
    );
    return failure(error);
  }
}

function currentMonthKey(): string {
  return new Date().toISOString().slice(0, 7);
}

async function getPlanSafely(
  env: AppEnv,
  companyId: string,
): Promise<{ plan: string; limit: number } | null> {
  try {
    const row = await env.DB.prepare(
      "SELECT plan_id, monthly_limit FROM plans WHERE company_id = ?",
    )
      .bind(companyId)
      .first<{ plan_id: string; monthly_limit: number }>();
    if (!row) return null;
    return { plan: row.plan_id, limit: row.monthly_limit };
  } catch {
    // Billing arrives in a later step; until then every tool call is unmetered.
    return null;
  }
}
