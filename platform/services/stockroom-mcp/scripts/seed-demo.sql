-- Demo data for the deployed Stockroom.
--
-- The company is "internal-service", the company the service token signs in as.
-- The dates are relative to today, so the data always sits in the last months.
INSERT OR IGNORE INTO companies (id, name, created_at)
VALUES ('internal-service', 'Stockroom Demo', datetime('now', '-8 months'));

INSERT OR IGNORE INTO members (user_id, company_id, role, created_at)
VALUES ('service:dashboard', 'internal-service', 'owner', datetime('now', '-8 months'));

INSERT OR IGNORE INTO company_settings (
  company_id, sales_target_cents, monthly_threshold_cents, product_terms, signoff_steps, version, updated_at
)
VALUES (
  'internal-service', 1200000, 500000,
  'Net 30, standard warranty', 'Finance review for orders over $10,000',
  1, datetime('now')
);

INSERT OR IGNORE INTO plans (company_id, plan_id, monthly_limit, updated_at)
VALUES ('internal-service', 'free', 1000, datetime('now'));

INSERT OR IGNORE INTO customers (id, company_id, name, email, created_at)
VALUES
  ('cus-northwind', 'internal-service', 'Northwind Traders', 'buyer@northwind.test', datetime('now', '-8 months')),
  ('cus-contoso', 'internal-service', 'Contoso Ltd', 'buyer@contoso.test', datetime('now', '-8 months')),
  ('cus-fabrikam', 'internal-service', 'Fabrikam Supply', 'buyer@fabrikam.test', datetime('now', '-8 months'));

INSERT OR IGNORE INTO products (id, company_id, sku, name, unit_cents, active, created_at)
VALUES
  ('prd-widget', 'internal-service', 'WIDGET-01', 'Standard Widget', 12900, 1, datetime('now', '-8 months')),
  ('prd-gadget', 'internal-service', 'GADGET-02', 'Advanced Gadget', 49900, 1, datetime('now', '-8 months')),
  ('prd-service', 'internal-service', 'SERVICE-03', 'Onboarding Service', 250000, 1, datetime('now', '-8 months'));

INSERT OR IGNORE INTO orders (id, company_id, customer_id, user_id, status, total_cents, currency, note, created_at)
VALUES
  ('ord-0001', 'internal-service', 'cus-northwind', 'service:dashboard', 'completed', 158700, 'USD', 'Quarterly restock', strftime('%Y-%m-15 10:00:00', date('now', '-5 months'))),
  ('ord-0002', 'internal-service', 'cus-contoso', 'service:dashboard', 'completed', 250000, 'USD', 'Onboarding', strftime('%Y-%m-08 09:30:00', date('now', '-4 months'))),
  ('ord-0003', 'internal-service', 'cus-fabrikam', 'service:dashboard', 'completed', 498700, 'USD', 'Annual order', strftime('%Y-%m-21 14:15:00', date('now', '-3 months'))),
  ('ord-0004', 'internal-service', 'cus-northwind', 'service:dashboard', 'completed', 397800, 'USD', 'Repeat order', strftime('%Y-%m-11 11:45:00', date('now', '-2 months'))),
  ('ord-0005', 'internal-service', 'cus-contoso', 'service:dashboard', 'completed', 628000, 'USD', 'Expansion', strftime('%Y-%m-03 16:20:00', date('now', '-1 months'))),
  ('ord-0006', 'internal-service', 'cus-fabrikam', 'service:dashboard', 'completed', 129000, 'USD', 'Single unit', strftime('%Y-%m-19 08:55:00', date('now')));

INSERT OR IGNORE INTO order_items (id, order_id, company_id, product_name, quantity, unit_cents, line_cents)
VALUES
  ('itm-0001-a', 'ord-0001', 'internal-service', 'Standard Widget', 10, 12900, 129000),
  ('itm-0001-b', 'ord-0001', 'internal-service', 'Advanced Gadget', 1, 29700, 29700),
  ('itm-0002-a', 'ord-0002', 'internal-service', 'Onboarding Service', 1, 250000, 250000),
  ('itm-0003-a', 'ord-0003', 'internal-service', 'Advanced Gadget', 10, 49870, 498700),
  ('itm-0004-a', 'ord-0004', 'internal-service', 'Standard Widget', 30, 12900, 387000),
  ('itm-0004-b', 'ord-0004', 'internal-service', 'Advanced Gadget', 1, 10800, 10800),
  ('itm-0005-a', 'ord-0005', 'internal-service', 'Onboarding Service', 2, 250000, 500000),
  ('itm-0005-b', 'ord-0005', 'internal-service', 'Advanced Gadget', 1, 128000, 128000),
  ('itm-0006-a', 'ord-0006', 'internal-service', 'Standard Widget', 10, 12900, 129000);

INSERT OR IGNORE INTO events (id, company_id, type, payload_json, dedupe_key, created_at)
VALUES
  ('evt-0001', 'internal-service', 'order.created', '{"orderId":"ord-0005","totalCents":628000}', 'seed-0001', strftime('%Y-%m-03 16:20:00', date('now', '-1 months'))),
  ('evt-0002', 'internal-service', 'order.created', '{"orderId":"ord-0006","totalCents":129000}', 'seed-0002', strftime('%Y-%m-19 08:55:00', date('now'))),
  ('evt-0003', 'internal-service', 'plan.usage.updated', '{"monthlyLimit":1000}', 'seed-0003', datetime('now'));
