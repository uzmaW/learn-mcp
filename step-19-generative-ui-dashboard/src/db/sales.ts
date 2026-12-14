import type { AppEnv, SalesSummary } from "../types";

export interface SalesOrder {
  id: string;
  customer: string;
  customerId: string;
  totalCents: number;
  currency: string;
  status: string;
  note: string;
  createdAt: string;
  itemCount: number;
}

export interface OrderLine {
  product: string;
  quantity: number;
  unitCents: number;
}

export interface CreateOrderInput {
  customer: string;
  lines?: OrderLine[];
  totalCents?: number;
  currency?: string;
  note?: string;
}

export async function ensureCompany(
  env: AppEnv,
  companyId: string,
  name?: string,
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO companies (id, name, created_at) VALUES (?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = COALESCE(excluded.name, companies.name)`,
  )
    .bind(companyId, name ?? companyId, new Date().toISOString())
    .run();
}

export async function ensureMember(
  env: AppEnv,
  companyId: string,
  userId: string,
  role = "owner",
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO members (user_id, company_id, role, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, company_id) DO NOTHING`,
  )
    .bind(userId, companyId, role, new Date().toISOString())
    .run();
}

export async function getSettings(
  env: AppEnv,
  companyId: string,
): Promise<{
  salesTargetCents: number;
  monthlyThresholdCents: number;
  productTerms: string;
  signoffSteps: string;
  version: number;
  updatedAt: string;
}> {
  const row = await env.DB.prepare(
    "SELECT sales_target_cents, monthly_threshold_cents, product_terms, signoff_steps, version, updated_at FROM company_settings WHERE company_id = ?",
  )
    .bind(companyId)
    .first<{
      sales_target_cents: number;
      monthly_threshold_cents: number;
      product_terms: string;
      signoff_steps: string;
      version: number;
      updated_at: string;
    }>();
  return {
    salesTargetCents: row?.sales_target_cents ?? 0,
    monthlyThresholdCents: row?.monthly_threshold_cents ?? 0,
    productTerms: row?.product_terms ?? "",
    signoffSteps: row?.signoff_steps ?? "",
    version: row?.version ?? 1,
    updatedAt: row?.updated_at ?? new Date(0).toISOString(),
  };
}

export async function updateSettings(
  env: AppEnv,
  companyId: string,
  input: {
    salesTargetCents?: number;
    monthlyThresholdCents?: number;
    productTerms?: string;
    signoffSteps?: string;
  },
): Promise<{ version: number }> {
  const current = await getSettings(env, companyId);
  const next = {
    salesTargetCents: input.salesTargetCents ?? current.salesTargetCents,
    monthlyThresholdCents:
      input.monthlyThresholdCents ?? current.monthlyThresholdCents,
    productTerms: input.productTerms ?? current.productTerms,
    signoffSteps: input.signoffSteps ?? current.signoffSteps,
    version: current.version + 1,
  };
  await env.DB.prepare(
    `INSERT INTO company_settings
       (company_id, sales_target_cents, monthly_threshold_cents, product_terms, signoff_steps, version, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(company_id) DO UPDATE SET
       sales_target_cents = excluded.sales_target_cents,
       monthly_threshold_cents = excluded.monthly_threshold_cents,
       product_terms = excluded.product_terms,
       signoff_steps = excluded.signoff_steps,
       version = excluded.version,
       updated_at = excluded.updated_at`,
  )
    .bind(
      companyId,
      next.salesTargetCents,
      next.monthlyThresholdCents,
      next.productTerms,
      next.signoffSteps,
      next.version,
      new Date().toISOString(),
    )
    .run();
  return { version: next.version };
}

async function resolveCustomer(
  env: AppEnv,
  companyId: string,
  customer: string,
): Promise<string> {
  const existing = await env.DB.prepare(
    "SELECT id FROM customers WHERE company_id = ? AND name = ?",
  )
    .bind(companyId, customer)
    .first<{ id: string }>();
  if (existing) return existing.id;
  const id = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO customers (id, company_id, name, email, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(id, companyId, customer, null, new Date().toISOString())
    .run();
  return id;
}

export async function createOrder(
  env: AppEnv,
  input: {
    companyId: string;
    userId: string;
    customer: string;
    lines?: OrderLine[];
    totalCents?: number;
    currency?: string;
    note?: string;
  },
): Promise<SalesOrder> {
  const currency = (input.currency ?? "USD").toUpperCase();
  const lines = input.lines ?? [];
  const totalCents =
    input.totalCents ??
    lines.reduce((sum, line) => sum + line.quantity * line.unitCents, 0);
  const customerId = await resolveCustomer(env, input.companyId, input.customer);
  const orderId = crypto.randomUUID();
  const now = new Date().toISOString();

  const statements = [
    env.DB.prepare(
      `INSERT INTO orders (id, company_id, customer_id, user_id, status, total_cents, currency, note, created_at)
       VALUES (?, ?, ?, ?, 'completed', ?, ?, ?, ?)`,
    ).bind(
      orderId,
      input.companyId,
      customerId,
      input.userId,
      totalCents,
      currency,
      input.note ?? "",
      now,
    ),
  ];

  for (const line of lines) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO order_items (id, order_id, company_id, product_name, quantity, unit_cents, line_cents)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        crypto.randomUUID(),
        orderId,
        input.companyId,
        line.product,
        line.quantity,
        line.unitCents,
        line.quantity * line.unitCents,
      ),
    );
  }

  await env.DB.batch(statements);

  return {
    id: orderId,
    customer: input.customer,
    customerId,
    totalCents,
    currency,
    status: "completed",
    note: input.note ?? "",
    createdAt: now,
    itemCount: lines.length,
  };
}

export async function getOrder(
  env: AppEnv,
  companyId: string,
  orderId: string,
): Promise<SalesOrder | null> {
  const row = await env.DB.prepare(
    `SELECT o.id, o.total_cents, o.currency, o.status, o.note, o.created_at, c.name AS customer,
            (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id) AS item_count
     FROM orders o JOIN customers c ON c.id = o.customer_id
     WHERE o.id = ? AND o.company_id = ?`,
  )
    .bind(orderId, companyId)
    .first<{
      id: string;
      total_cents: number;
      currency: string;
      status: string;
      note: string;
      created_at: string;
      customer: string;
      item_count: number;
    }>();
  if (!row) return null;
  return {
    id: row.id,
    customer: row.customer,
    customerId: "",
    totalCents: row.total_cents,
    currency: row.currency,
    status: row.status,
    note: row.note,
    createdAt: row.created_at,
    itemCount: row.item_count,
  };
}

export async function listOrders(
  env: AppEnv,
  companyId: string,
  limit = 20,
  cursor?: string,
): Promise<{ orders: SalesOrder[]; nextCursor: string | null }> {
  const rows = await env.DB.prepare(
    `SELECT o.id, o.total_cents, o.currency, o.status, o.note, o.created_at, c.name AS customer,
            (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id) AS item_count
     FROM orders o JOIN customers c ON c.id = o.customer_id
     WHERE o.company_id = ? AND (? IS NULL OR o.created_at < ?)
     ORDER BY o.created_at DESC, o.id DESC
     LIMIT ?`,
  )
    .bind(companyId, cursor ?? null, cursor ?? null, limit + 1)
    .all<{
      id: string;
      total_cents: number;
      currency: string;
      status: string;
      note: string;
      created_at: string;
      customer: string;
      item_count: number;
    }>();

  const page = rows.results.slice(0, limit);
  const orders = page.map((row) => ({
    id: row.id,
    customer: row.customer,
    customerId: "",
    totalCents: row.total_cents,
    currency: row.currency,
    status: row.status,
    note: row.note,
    createdAt: row.created_at,
    itemCount: row.item_count,
  }));
  const last = page.at(-1);
  return {
    orders,
    nextCursor: rows.results.length > limit && last ? last.created_at : null,
  };
}

export async function getSalesSummary(
  env: AppEnv,
  companyId: string,
  year: number,
  months: number,
): Promise<SalesSummary> {
  const from = `${year}-${String(1).padStart(2, "0")}-01`;
  const monthRows = await env.DB.prepare(
    `SELECT substr(created_at, 1, 7) AS month, SUM(total_cents) AS total_cents, COUNT(*) AS order_count
     FROM orders
     WHERE company_id = ? AND created_at >= ?
     GROUP BY month ORDER BY month`,
  )
    .bind(companyId, from)
    .all<{ month: string; total_cents: number; order_count: number }>();

  const customerRows = await env.DB.prepare(
    `SELECT c.name AS customer, SUM(o.total_cents) AS total_cents, COUNT(*) AS order_count
     FROM orders o JOIN customers c ON c.id = o.customer_id
     WHERE o.company_id = ? AND o.created_at >= ?
     GROUP BY c.name ORDER BY total_cents DESC`,
  )
    .bind(companyId, from)
    .all<{ customer: string; total_cents: number; order_count: number }>();

  const byMonth = monthRows.results.slice(0, months).map((row) => ({
    month: row.month,
    totalCents: row.total_cents,
    orderCount: row.order_count,
  }));

  return {
    year,
    months,
    totalCents: byMonth.reduce((sum, month) => sum + month.totalCents, 0),
    orderCount: byMonth.reduce((sum, month) => sum + month.orderCount, 0),
    byMonth,
    byCustomer: customerRows.results.map((row) => ({
      customer: row.customer,
      totalCents: row.total_cents,
      orderCount: row.order_count,
    })),
  };
}

export async function listCustomers(
  env: AppEnv,
  companyId: string,
  limit = 20,
): Promise<Array<{ id: string; name: string; orderCount: number; totalCents: number }>> {
  const rows = await env.DB.prepare(
    `SELECT c.id, c.name, COUNT(o.id) AS order_count, COALESCE(SUM(o.total_cents), 0) AS total_cents
     FROM customers c LEFT JOIN orders o ON o.customer_id = c.id AND o.company_id = c.company_id
     WHERE c.company_id = ?
     GROUP BY c.id ORDER BY total_cents DESC LIMIT ?`,
  )
    .bind(companyId, limit)
    .all<{ id: string; name: string; order_count: number; total_cents: number }>();
  return rows.results.map((row) => ({
    id: row.id,
    name: row.name,
    orderCount: row.order_count,
    totalCents: row.total_cents,
  }));
}

export async function listProducts(
  env: AppEnv,
  companyId: string,
  limit = 20,
): Promise<Array<{ id: string; sku: string; name: string; unitCents: number }>> {
  const rows = await env.DB.prepare(
    "SELECT id, sku, name, unit_cents FROM products WHERE company_id = ? ORDER BY name LIMIT ?",
  )
    .bind(companyId, limit)
    .all<{ id: string; sku: string; name: string; unit_cents: number }>();
  return rows.results.map((row) => ({
    id: row.id,
    sku: row.sku,
    name: row.name,
    unitCents: row.unit_cents,
  }));
}

export async function seedDemoData(
  env: AppEnv,
  companyId: string,
  year = new Date().getUTCFullYear(),
): Promise<void> {
  await ensureCompany(env, companyId, "Acme Distribution");
  await ensureMember(env, companyId, "alice");
  await env.DB.prepare(
    `INSERT INTO products (id, company_id, sku, name, unit_cents, active, created_at)
     VALUES (?, ?, ?, ?, ?, 1, ?)
     ON CONFLICT(id) DO NOTHING`,
  )
    .bind(
      "product-crate",
      companyId,
      "CRATE-01",
      "Crate",
      1250,
      new Date().toISOString(),
    )
    .run();

  const existing = await env.DB.prepare(
    "SELECT COUNT(*) AS count FROM orders WHERE company_id = ?",
  )
    .bind(companyId)
    .first<{ count: number }>();
  if ((existing?.count ?? 0) > 0) return;

  const samples = [
    { customer: "Karachi Foods", totalCents: 45_000, month: "01" },
    { customer: "Lahore Retail", totalCents: 31_500, month: "02" },
    { customer: "Karachi Foods", totalCents: 22_000, month: "03" },
  ];
  for (const sample of samples) {
    await createOrder(env, {
      companyId,
      userId: "alice",
      customer: sample.customer,
      totalCents: sample.totalCents,
      currency: "USD",
      note: "Seeded demo order",
    });
  }
}
