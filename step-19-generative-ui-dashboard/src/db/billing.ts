import type { AppEnv, PlanId } from "../types";

export interface CompanyPlan {
  plan: PlanId;
  limit: number;
}

const PLAN_LIMITS: Record<PlanId, number> = {
  free: 1_000,
  pro: 10_000,
  team: 100_000,
};

export async function getCompanyPlan(
  env: AppEnv,
  companyId: string,
): Promise<CompanyPlan> {
  try {
    const row = await env.DB.prepare(
      "SELECT plan_id, monthly_limit FROM plans WHERE company_id = ?",
    )
      .bind(companyId)
      .first<{ plan_id: PlanId; monthly_limit: number }>();
    if (!row) return { plan: "free", limit: PLAN_LIMITS.free };
    return { plan: row.plan_id, limit: row.monthly_limit };
  } catch {
    // Billing arrives in a later step; until then every company is on the free plan.
    return { plan: "free", limit: PLAN_LIMITS.free };
  }
}

export async function setCompanyPlan(
  env: AppEnv,
  companyId: string,
  plan: PlanId,
): Promise<CompanyPlan> {
  const limit = PLAN_LIMITS[plan];
  await env.DB.prepare(
    `INSERT INTO plans (company_id, plan_id, monthly_limit, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(company_id) DO UPDATE SET plan_id = excluded.plan_id, monthly_limit = excluded.monthly_limit, updated_at = excluded.updated_at`,
  )
    .bind(companyId, plan, limit, new Date().toISOString())
    .run();
  return { plan, limit };
}

export async function recordCheckout(
  env: AppEnv,
  companyId: string,
  sessionId: string,
  plan: PlanId,
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO checkout_sessions (id, company_id, plan_id, status, created_at)
     VALUES (?, ?, ?, 'open', ?)`,
  )
    .bind(sessionId, companyId, plan, new Date().toISOString())
    .run();
}

export async function checkoutCompany(env: AppEnv, sessionId: string): Promise<string | null> {
  const row = await env.DB.prepare(
    "SELECT company_id FROM checkout_sessions WHERE id = ?",
  )
    .bind(sessionId)
    .first<{ company_id: string }>();
  return row?.company_id ?? null;
}

export async function markCheckoutPaid(env: AppEnv, sessionId: string): Promise<string | null> {
  const row = await env.DB.prepare(
    "SELECT company_id, plan_id FROM checkout_sessions WHERE id = ?",
  )
    .bind(sessionId)
    .first<{ company_id: string; plan_id: PlanId }>();
  if (!row) return null;
  await env.DB.prepare(
    "UPDATE checkout_sessions SET status = 'paid' WHERE id = ?",
  )
    .bind(sessionId)
    .run();
  await setCompanyPlan(env, row.company_id, row.plan_id);
  return row.company_id;
}

export async function stripeEventSeen(env: AppEnv, eventId: string): Promise<boolean> {
  const row = await env.DB.prepare(
    "SELECT id FROM stripe_events WHERE id = ?",
  )
    .bind(eventId)
    .first<{ id: string }>();
  return Boolean(row);
}

export async function recordStripeEvent(env: AppEnv, eventId: string): Promise<void> {
  await env.DB.prepare(
    "INSERT INTO stripe_events (id, received_at) VALUES (?, ?)",
  )
    .bind(eventId, new Date().toISOString())
    .run();
}
