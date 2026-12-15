import { HttpError, requireInternal } from "./auth";
import { createOrder, getSalesSummary, listOrders } from "./db/sales";
import type { AppEnv } from "./types";

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

export async function handleRest(request: Request, env: AppEnv): Promise<Response> {
  const url = new URL(request.url);

  try {
    const identity = requireInternal(request, env);
    if (url.pathname === "/api/orders" && request.method === "GET") {
      const limit = Number(url.searchParams.get("limit") ?? 20);
      const page = await listOrders(env, identity.companyId, Math.min(Math.max(limit, 1), 50));
      return json({ orders: page.orders, nextCursor: page.nextCursor });
    }

    if (url.pathname === "/api/orders" && request.method === "POST") {
      const body = (await request.json()) as {
        customer?: string;
        totalCents?: number;
        currency?: string;
        note?: string;
      };
      if (!body.customer) {
        throw new HttpError(400, "A customer is required.");
      }
      const order = await createOrder(env, {
        companyId: identity.companyId,
        userId: identity.userId,
        customer: body.customer,
        totalCents: body.totalCents ?? 0,
        currency: body.currency ?? "USD",
        note: body.note ?? "",
      });
      return json({ order }, 201);
    }

    if (url.pathname === "/api/summary" && request.method === "GET") {
      const year = Number(url.searchParams.get("year") ?? new Date().getUTCFullYear());
      const months = Number(url.searchParams.get("months") ?? 12);
      const summary = await getSalesSummary(env, identity.companyId, year, months);
      return json({ summary });
    }

    return json({ error: "not_found" }, 404);
  } catch (error) {
    if (error instanceof HttpError) {
      return json({ error: "request_error", message: error.message }, error.status);
    }
    return json({ error: "internal_error" }, 500);
  }
}
