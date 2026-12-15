"""Generate the seed SQL for the two demo companies.

The passwords are hashed the same way the server hashes them:
pbkdf2$100000$<salt>$<hex>. Run this script only when the seed has to change;
the generated SQL is checked in as scripts/seed-companies.sql.
"""

import hashlib
import uuid
from pathlib import Path

OUT = Path(__file__).with_name("seed-companies.sql")


def password_hash(password: str, salt: str) -> str:
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 100_000, 32)
    return f"pbkdf2$100000${salt}${digest.hex()}"


COMPANIES = [
    {
        "id": "northwind-labs",
        "name": "Northwind Labs",
        "created": "-11 months",
        "settings": {
            "target": 4_800_000,
            "threshold": 900_000,
            "terms": "Net 45, two percent discount over $50,000",
            "signoff": "Finance signs off above $25,000; the owner signs off above $100,000",
        },
        "plan": ("team", 100_000),
        "staff": [
            ("amara.osei@northwind.test", "Amara Osei", "owner", "northwind-2026"),
            ("priya.raman@northwind.test", "Priya Raman", "admin", "northwind-2026"),
            ("jonas.berg@northwind.test", "Jonas Berg", "admin", "northwind-2026"),
            ("leila.haddad@northwind.test", "Leila Haddad", "admin", "northwind-2026"),
            ("diego.marquez@northwind.test", "Diego Marquez", "member", "northwind-2026"),
            ("sara.novak@northwind.test", "Sara Novak", "member", "northwind-2026"),
            ("kenji.tanaka@northwind.test", "Kenji Tanaka", "member", "northwind-2026"),
            ("nina.petrov@northwind.test", "Nina Petrov", "member", "northwind-2026"),
            ("omar.farouk@northwind.test", "Omar Farouk", "member", "northwind-2026"),
        ],
        "customers": [
            ("cus-nw-helio", "Helio Grid", "buyer@helio.test"),
            ("cus-nw-borealis", "Borealis Foods", "buyer@borealis.test"),
            ("cus-nw-cirrus", "Cirrus Health", "buyer@cirrus.test"),
            ("cus-nw-marlin", "Marlin Freight", "buyer@marlin.test"),
        ],
        "products": [
            ("prd-nw-rack", "RACK-100", "Rack Mount Chassis", 349_00),
            ("prd-nw-sensor", "SENSOR-200", "Edge Sensor", 89_500),
            ("prd-nw-fleet", "FLEET-300", "Fleet Manager License", 1_200_00),
            ("prd-nw-support", "SUPPORT-400", "Priority Support", 2_400_00),
            ("prd-nw-kit", "KIT-500", "Deployment Kit", 575_00),
        ],
        "orders": [
            ("ord-nw-01", "cus-nw-helio", "amara.osei@northwind.test", "completed", [("Rack Mount Chassis", 4, 349_00)], "-9 months", "Grid expansion"),
            ("ord-nw-02", "cus-nw-borealis", "priya.raman@northwind.test", "completed", [("Edge Sensor", 20, 89_500)], "-8 months", "Cold store rollout"),
            ("ord-nw-03", "cus-nw-cirrus", "jonas.berg@northwind.test", "completed", [("Fleet Manager License", 2, 1_200_00)], "-7 months", "Clinic licences"),
            ("ord-nw-04", "cus-nw-marlin", "leila.haddad@northwind.test", "completed", [("Deployment Kit", 3, 575_00), ("Edge Sensor", 6, 89_500)], "-6 months", "Depot upgrade"),
            ("ord-nw-05", "cus-nw-helio", "diego.marquez@northwind.test", "completed", [("Priority Support", 1, 2_400_00)], "-5 months", "Year two support"),
            ("ord-nw-06", "cus-nw-cirrus", "sara.novak@northwind.test", "completed", [("Rack Mount Chassis", 6, 349_00), ("Deployment Kit", 2, 575_00)], "-4 months", "Lab refresh"),
            ("ord-nw-07", "cus-nw-borealis", "kenji.tanaka@northwind.test", "completed", [("Fleet Manager License", 3, 1_200_00)], "-3 months", "Fleet growth"),
            ("ord-nw-08", "cus-nw-marlin", "nina.petrov@northwind.test", "pending", [("Edge Sensor", 30, 89_500)], "-1 month", "Awaiting sign-off"),
        ],
        "events": [
            ("order.created", "ord-nw-07", 1),
            ("order.created", "ord-nw-08", 1),
            ("orders.imported", "ord-nw-08", 1),
        ],
    },
    {
        "id": "atlas-goods",
        "name": "Atlas Goods",
        "created": "-5 months",
        "settings": {
            "target": 1_200_000,
            "threshold": 300_000,
            "terms": "Net 15, prepaid deposits on large orders",
            "signoff": "The owner signs off every order above $10,000",
        },
        "plan": ("free", 1_000),
        "staff": [
            ("hana.sato@atlas.test", "Hana Sato", "owner", "atlas-2026"),
            ("felix.baumann@atlas.test", "Felix Baumann", "admin", "atlas-2026"),
            ("yuki.tanaka@atlas.test", "Yuki Tanaka", "member", "atlas-2026"),
            ("rosa.mendez@atlas.test", "Rosa Mendez", "member", "atlas-2026"),
        ],
        "customers": [
            ("cus-at-pine", "Pine & Co", "buyer@pine.test"),
            ("cus-at-harbor", "Harbor Goods", "buyer@harbor.test"),
        ],
        "products": [
            ("prd-at-mug", "MUG-01", "Enamel Mug", 1_800),
            ("prd-at-bag", "BAG-02", "Canvas Tote", 3_400),
            ("prd-at-set", "SET-03", "Desk Set", 7_900),
        ],
        "orders": [
            ("ord-at-01", "cus-at-pine", "hana.sato@atlas.test", "completed", [("Enamel Mug", 40, 1_800)], "-4 months", "Shop order"),
            ("ord-at-02", "cus-at-harbor", "felix.baumann@atlas.test", "completed", [("Canvas Tote", 25, 3_400)], "-3 months", "Market order"),
            ("ord-at-03", "cus-at-pine", "yuki.tanaka@atlas.test", "completed", [("Desk Set", 12, 7_900)], "-2 months", "Office order"),
            ("ord-at-04", "cus-at-harbor", "rosa.mendez@atlas.test", "pending", [("Enamel Mug", 60, 1_800)], "-1 month", "Deposit paid"),
        ],
        "events": [
            ("order.created", "ord-at-03", 1),
            ("order.created", "ord-at-04", 1),
        ],
    },
]

# One person works in both companies, so the membership list shows two
# companies for one account. The older membership is the primary one.
SHARED = ("omar.farouk@northwind.test", "atlas-goods", "member", "-2 months")


def quote(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def money(cents: int) -> int:
    return cents


def main() -> None:
    lines = [
        "-- Two more demo companies with a staff hierarchy.",
        "--",
        "-- Every staff member can sign in at /api/auth/sign-in with the password",
        "-- in the staff list. The sign-in picks the oldest membership as the",
        "-- company, and list_companies shows every company of the account.",
        "--",
        "-- Generated by scripts/generate-company-seed.py.",
        "",
    ]

    for company in COMPANIES:
        company_id = company["id"]
        lines.append(f"-- {company['name']} ({company_id})")
        lines.append(
            "INSERT OR IGNORE INTO companies (id, name, created_at) VALUES "
            f"({quote(company_id)}, {quote(company['name'])}, datetime('now', {quote(company['created'])}));"
        )
        settings = company["settings"]
        lines.append(
            "INSERT OR IGNORE INTO company_settings (company_id, sales_target_cents, monthly_threshold_cents, product_terms, signoff_steps, version, updated_at) VALUES "
            f"({quote(company_id)}, {settings['target']}, {settings['threshold']}, {quote(settings['terms'])}, {quote(settings['signoff'])}, 1, datetime('now'));"
        )
        plan_id, plan_limit = company["plan"]
        lines.append(
            "INSERT OR IGNORE INTO plans (company_id, plan_id, monthly_limit, updated_at) VALUES "
            f"({quote(company_id)}, {quote(plan_id)}, {plan_limit}, datetime('now'));"
        )

        for email, name, role, password in company["staff"]:
            user_id = f"usr-{email.split('@')[0].replace('.', '-')}"
            salt = str(uuid.uuid5(uuid.NAMESPACE_URL, f"stockroom-demo:{email}"))
            lines.append(
                "INSERT OR IGNORE INTO users (id, email, name, password_hash, created_at) VALUES "
                f"({quote(user_id)}, {quote(email)}, {quote(name)}, {quote(password_hash(password, salt))}, datetime('now', {quote(company['created'])}));"
            )
            lines.append(
                "INSERT OR IGNORE INTO members (user_id, company_id, role, created_at) VALUES "
                f"({quote(user_id)}, {quote(company_id)}, {quote(role)}, datetime('now', {quote(company['created'])}));"
            )

        for customer_id, name, email in company["customers"]:
            lines.append(
                "INSERT OR IGNORE INTO customers (id, company_id, name, email, created_at) VALUES "
                f"({quote(customer_id)}, {quote(company_id)}, {quote(name)}, {quote(email)}, datetime('now', {quote(company['created'])}));"
            )

        for product_id, sku, name, unit_cents in company["products"]:
            lines.append(
                "INSERT OR IGNORE INTO products (id, company_id, sku, name, unit_cents, active, created_at) VALUES "
                f"({quote(product_id)}, {quote(company_id)}, {quote(sku)}, {quote(name)}, {unit_cents}, 1, datetime('now', {quote(company['created'])}));"
            )

        for order_id, customer_id, staff_email, status, items, when, note in company["orders"]:
            total = sum(quantity * unit_cents for _, quantity, unit_cents in items)
            user_id = f"usr-{staff_email.split('@')[0].replace('.', '-')}"
            lines.append(
                "INSERT OR IGNORE INTO orders (id, company_id, customer_id, user_id, status, total_cents, currency, note, created_at) VALUES "
                f"({quote(order_id)}, {quote(company_id)}, {quote(customer_id)}, {quote(user_id)}, {quote(status)}, {total}, 'USD', {quote(note)}, strftime('%Y-%m-15 10:00:00', date('now', {quote(when)})));"
            )
            for index, (product_name, quantity, unit_cents) in enumerate(items, start=1):
                lines.append(
                    "INSERT OR IGNORE INTO order_items (id, order_id, company_id, product_name, quantity, unit_cents, line_cents) VALUES "
                    f"({quote(f'{order_id}-{index}')}, {quote(order_id)}, {quote(company_id)}, {quote(product_name)}, {quantity}, {unit_cents}, {quantity * unit_cents});"
                )

        for index, (event_type, order_id, count) in enumerate(company["events"], start=1):
            payload = '{"orderId":"' + order_id + '","count":' + str(count) + "}"
            event_id = f"evt-{company_id}-{index}"
            dedupe_key = f"{company_id}-seed-{index}"
            lines.append(
                "INSERT OR IGNORE INTO events (id, company_id, type, payload_json, dedupe_key, created_at) VALUES "
                f"({quote(event_id)}, {quote(company_id)}, {quote(event_type)}, "
                f"{quote(payload)}, {quote(dedupe_key)}, datetime('now', {quote(company['created'])}));"
            )
        lines.append("")

    email, company_id, role, when = SHARED
    user_id = f"usr-{email.split('@')[0].replace('.', '-')}"
    lines.append("-- One account that belongs to both companies.")
    lines.append(
        "INSERT OR IGNORE INTO members (user_id, company_id, role, created_at) VALUES "
        f"({quote(user_id)}, {quote(company_id)}, {quote(role)}, datetime('now', {quote(when)}));"
    )
    lines.append("")

    OUT.write_text("\n".join(lines), encoding="utf8")
    print(f"wrote {OUT} with {len(lines)} lines")


if __name__ == "__main__":
    main()
