import type { AppEnv, BusinessEvent, Identity } from "../types";
import { monthKey } from "./time";

async function insertEventRow(
  env: AppEnv,
  input: {
    companyId: string;
    type: BusinessEvent["type"];
    payload: Record<string, unknown>;
    dedupeKey: string;
  },
): Promise<{ event: BusinessEvent; created: boolean }> {
  const existing = await env.DB.prepare(
    "SELECT id FROM events WHERE company_id = ? AND dedupe_key = ?",
  )
    .bind(input.companyId, input.dedupeKey)
    .first<{ id: string }>();
  if (existing) {
    return {
      event: {
        id: existing.id,
        companyId: input.companyId,
        type: input.type,
        payload: input.payload,
        createdAt: new Date().toISOString(),
      },
      created: false,
    };
  }

  const event: BusinessEvent = {
    id: crypto.randomUUID(),
    companyId: input.companyId,
    type: input.type,
    payload: input.payload,
    createdAt: new Date().toISOString(),
  };

  await env.DB.prepare(
    `INSERT INTO events (id, company_id, type, payload_json, dedupe_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      event.id,
      event.companyId,
      event.type,
      JSON.stringify(event.payload),
      input.dedupeKey,
      event.createdAt,
    )
    .run();

  return { event, created: true };
}

export { monthKey };

export async function emitEvent(
  env: AppEnv,
  input: {
    companyId: string;
    type: BusinessEvent["type"];
    payload: Record<string, unknown>;
    dedupeKey: string;
  },
): Promise<{ event: BusinessEvent; created: boolean }> {
  const result = await insertEventRow(env, input);
  if (result.created && env.EVENTS) {
    await env.EVENTS.send({ companyId: input.companyId, event: result.event });
  }
  return result;
}

export async function emitOrderEvents(
  env: AppEnv,
  identity: Identity,
  order: { id: string; customer: string; totalCents: number; currency: string },
): Promise<void> {
  await emitEvent(env, {
    companyId: identity.companyId,
    type: "order.created",
    dedupeKey: `order.created:${order.id}`,
    payload: {
      orderId: order.id,
      customer: order.customer,
      totalCents: order.totalCents,
      currency: order.currency,
    },
  });

  const month = monthKey();
  const summary = await env.DB.prepare(
    `SELECT COALESCE(SUM(total_cents), 0) AS total
     FROM orders WHERE company_id = ? AND substr(created_at, 1, 7) = ?`,
  )
    .bind(identity.companyId, month)
    .first<{ total: number }>();
  const settings = await env.DB.prepare(
    "SELECT monthly_threshold_cents FROM company_settings WHERE company_id = ?",
  )
    .bind(identity.companyId)
    .first<{ monthly_threshold_cents: number }>();
  const threshold = settings?.monthly_threshold_cents ?? 0;
  if (threshold > 0 && (summary?.total ?? 0) >= threshold) {
    await emitEvent(env, {
      companyId: identity.companyId,
      type: "sales.threshold_reached",
      dedupeKey: `sales.threshold_reached:${month}`,
      payload: { month, totalCents: summary?.total ?? 0, thresholdCents: threshold },
    });
  }
}

export async function emitImportEvent(
  env: AppEnv,
  companyId: string,
  importId: string,
  done: number,
  failed: number,
): Promise<void> {
  await emitEvent(env, {
    companyId,
    type: "orders.imported",
    dedupeKey: `orders.imported:${importId}`,
    payload: { importId, done, failed },
  });
}

export async function listEventRows(
  env: AppEnv,
  companyId: string,
  limit = 20,
): Promise<BusinessEvent[]> {
  const rows = await env.DB.prepare(
    "SELECT id, type, payload_json, created_at FROM events WHERE company_id = ? ORDER BY created_at DESC, id DESC LIMIT ?",
  )
    .bind(companyId, limit)
    .all<{ id: string; type: string; payload_json: string; created_at: string }>();
  return rows.results.map((row) => ({
    id: row.id,
    companyId,
    type: row.type as BusinessEvent["type"],
    payload: JSON.parse(row.payload_json) as Record<string, unknown>,
    createdAt: row.created_at,
  }));
}
