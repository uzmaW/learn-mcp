#!/usr/bin/env python3
"""Create one branch per bootcamp step and commit that step's implementation."""

import json
import shutil
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
SOURCE = Path("/tmp/mcp-learn-done-build/steps")

TITLES = {
    "04": "authorization with D1, companies and roles",
    "05": "relational sales schema and read tools",
    "06": "transactional order writes and pagination",
    "07": "multi-tenancy and role enforcement",
    "08": "semantic search with citations and abstention",
    "09": "generative UI with MCP Apps widgets",
    "10": "skills over MCP",
    "11": "per-user state with Durable Objects",
    "12": "background imports with Queues",
    "13": "durable reports with Cloudflare Workflows",
    "14": "long-running work with Tasks",
    "15": "events, subscriptions and signed webhooks",
    "16": "security hardening with audit log and headers",
    "17": "metrics, evals and observability",
    "18": "deployable configuration and migration scripts",
    "19": "intent-driven dashboard",
    "20": "billing, usage limits and upgrades",
    "21": "capstone with a REST surface",
}

TOOLS = {
    "04": ["whoami", "list_companies", "list_company_members", "list_notes", "get_note", "create_note", "delete_note"],
    "05": ["whoami", "list_companies", "list_company_members", "list_notes", "create_note", "delete_note", "get_sales_summary", "list_orders", "list_customers", "list_products"],
    "06": ["whoami", "list_companies", "list_company_members", "list_notes", "create_note", "delete_note", "get_sales_summary", "list_orders", "list_customers", "list_products", "create_order", "get_order"],
    "07": ["whoami", "list_companies", "list_company_members", "list_notes", "create_note", "delete_note", "get_sales_summary", "list_orders", "list_customers", "list_products", "create_order", "get_order"],
    "08": ["whoami", "list_notes", "create_note", "delete_note", "get_sales_summary", "list_orders", "list_customers", "list_products", "create_order", "get_order", "ingest_documents", "semantic_search", "list_knowledge_documents"],
    "09": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search"],
    "10": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "update_company_playbook"],
    "11": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "get_draft_order", "clear_draft_order", "finalize_draft_order"],
    "12": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "get_draft_order", "import_orders", "get_import_status"],
    "13": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "import_orders", "get_import_status", "start_sales_report", "get_report_status", "approve_sales_report", "list_reports", "generate_sales_report"],
    "14": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "import_orders", "get_import_status", "start_sales_report", "get_report_status", "approve_sales_report", "list_reports", "generate_sales_report"],
    "15": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "import_orders", "get_import_status", "start_sales_report", "get_report_status", "list_reports", "subscribe_events", "unsubscribe_events", "list_subscriptions", "list_recent_events"],
    "16": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "import_orders", "get_import_status", "start_sales_report", "get_report_status", "list_reports", "subscribe_events", "list_recent_events", "list_audit_log"],
    "17": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "import_orders", "get_import_status", "start_sales_report", "get_report_status", "list_reports", "subscribe_events", "list_recent_events", "list_audit_log", "server_metrics"],
    "18": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "import_orders", "get_import_status", "start_sales_report", "get_report_status", "list_reports", "subscribe_events", "list_recent_events", "list_audit_log", "server_metrics"],
    "19": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "import_orders", "get_import_status", "start_sales_report", "get_report_status", "list_reports", "subscribe_events", "list_recent_events", "list_audit_log", "server_metrics", "get_dashboard"],
    "20": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "import_orders", "get_import_status", "start_sales_report", "get_report_status", "list_reports", "subscribe_events", "list_recent_events", "list_audit_log", "server_metrics", "get_dashboard", "get_plan_usage", "upgrade_plan"],
    "21": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "import_orders", "get_import_status", "start_sales_report", "get_report_status", "list_reports", "subscribe_events", "list_recent_events", "list_audit_log", "server_metrics", "get_dashboard", "get_plan_usage", "upgrade_plan"],
}

STEP_DIRS = {
    "04": "step-04-auth",
    "05": "step-05-relational-databases",
    "06": "step-06-neon-production",
    "07": "step-07-multi-tenancy",
    "08": "step-08-semantic-search-pgvector",
    "09": "step-09-generative-ui-mcp-apps",
    "10": "step-10-skills-over-mcp",
    "11": "step-11-durable-objects",
    "12": "step-12-queues",
    "13": "step-13-cloudflare-workflows",
    "14": "step-14-tasks",
    "15": "step-15-events",
    "16": "step-16-security-hardening",
    "17": "step-17-testing-and-observability",
    "18": "step-18-deploy-and-test",
    "19": "step-19-generative-ui-dashboard",
    "20": "step-20-billing-and-distribution",
    "21": "step-21-capstone-mcp-app",
}


def git(*args):
    result = subprocess.run(
        ["git", *args], cwd=REPO, capture_output=True, text=True
    )
    if result.returncode != 0:
        raise SystemExit(f"git {' '.join(args)} failed:\n{result.stdout}\n{result.stderr}")
    return result.stdout.strip()


def clean_later_steps(current):
    """Later steps keep only their README; drop any untracked leftovers."""
    for step, directory in STEP_DIRS.items():
        if step <= current:
            continue
        path = REPO / directory
        for entry in path.iterdir():
            if entry.name in {"README.md", "node_modules", ".wrangler"}:
                continue
            if entry.is_dir():
                shutil.rmtree(entry)
            else:
                entry.unlink()


def copy_step(step):
    source = SOURCE / STEP_DIRS[step]
    target = REPO / STEP_DIRS[step]
    for entry in source.iterdir():
        if entry.name in {"node_modules", ".wrangler", "README.md"}:
            continue
        destination = target / entry.name
        if entry.is_dir():
            shutil.copytree(entry, destination, dirs_exist_ok=True)
        else:
            shutil.copy2(entry, destination)


def write_manifest(upto):
    path = REPO / "scripts" / "steps.json"
    manifest = json.loads(path.read_text())
    entries = [step for step in manifest["steps"] if step["id"] <= "step-03"]
    for step in sorted(STEP_DIRS):
        if step > upto:
            continue
        entries.append(
            {
                "id": f"step-{step}",
                "dir": STEP_DIRS[step],
                "branch": STEP_DIRS[step],
                "unit": "npm test",
                "e2e": "npm run test:e2e",
                "tools": TOOLS[step],
            }
        )
    manifest["steps"] = entries
    path.write_text(json.dumps(manifest, indent=2) + "\n")


def main():
    previous = "step-03-resources-and-prompts"
    for step in sorted(STEP_DIRS):
        branch = STEP_DIRS[step]
        git("checkout", "-B", branch, previous)
        clean_later_steps(step)
        copy_step(step)
        write_manifest(step)
        git("add", "-A")
        message = f"step-{step}: {TITLES[step]} with unit and e2e tests"
        git("commit", "-m", message)
        print(f"committed {branch}: {git('rev-parse', '--short', 'HEAD')}")
        previous = branch


if __name__ == "__main__":
    main()
