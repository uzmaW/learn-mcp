import {
  finishImport,
  recordImportRow,
  refreshImportProgress,
} from "./db/imports";
import { createOrder } from "./db/sales";
import { emitImportEvent } from "./lib/events";
import { signWebhook } from "./lib/webhook";
import type {
  AppEnv,
  BusinessEvent,
  EventMessage,
  ImportMessage,
  ImportRow,
} from "./types";

async function processImportRow(
  env: AppEnv,
  message: ImportMessage,
  row: ImportRow,
): Promise<void> {
  if (row.error) {
    await recordImportRow(env, message.importId, row.rowNumber, "failed", row.error);
    return;
  }
  await createOrder(env, {
    companyId: message.companyId,
    userId: message.userId,
    customer: row.customer,
    totalCents: row.totalCents,
    currency: row.currency,
    note: row.note,
  });
  await recordImportRow(env, message.importId, row.rowNumber, "done");
}

export async function deliverEvent(
  env: AppEnv,
  event: BusinessEvent,
  subscription: { url: string; secret?: string },
): Promise<boolean> {
  if (!subscription.secret) return false;
  const body = JSON.stringify({
    id: event.id,
    type: event.type,
    createdAt: event.createdAt,
    data: event.payload,
  });
  const signature = await signWebhook({
    secret: subscription.secret,
    id: event.id,
    timestamp: Date.now(),
    body,
  });
  const response = await fetch(subscription.url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-stockroom-signature": signature,
    },
    body,
  });
  return response.ok;
}

export async function handleQueue(
  batch: MessageBatch<unknown>,
  env: AppEnv,
): Promise<void> {
  for (const message of batch.messages) {
    const body = message.body as { importId?: string; rows?: ImportRow[] } | undefined;
    if (!body?.importId || !Array.isArray(body.rows)) {
      message.ack();
      continue;
    }

    const importMessage = body as unknown as ImportMessage;
    try {
      await finishImport(env, importMessage.importId, "processing");
      for (const row of importMessage.rows) {
        await processImportRow(env, importMessage, row);
      }
      await refreshImportProgress(env, importMessage.importId);
      await emitImportEvent(
        env,
        importMessage.companyId,
        importMessage.importId,
        importMessage.rows.length,
        0,
      );
      message.ack();
    } catch (error) {
      console.error(
        JSON.stringify({
          component: "stockroom.queue",
          importId: importMessage.importId,
          errorType: error instanceof Error ? error.name : "Error",
        }),
      );
      message.retry();
    }
  }
}

export async function handleEventQueue(
  batch: MessageBatch<EventMessage>,
  env: AppEnv,
): Promise<void> {
  for (const message of batch.messages) {
    const event = message.body.event;
    try {
      await deliverEvent(env, event, { url: "", secret: undefined });
      message.ack();
    } catch {
      message.retry();
    }
  }
}
