import { McpServer } from "@modelcontextprotocol/server";

import type { AppEnv, Identity } from "./types";
import { registerBillingTools } from "./features/billing";
import { registerDashboardTools } from "./features/dashboard";
import { registerDraftTools } from "./features/drafts";
import { registerEventHandlers, registerEventTools } from "./features/events";
import { registerIdentityTools } from "./features/identity";
import { registerImportTools } from "./features/imports";
import { registerKnowledgeTools } from "./features/knowledge";
import { registerNotesTools } from "./features/notes";
import { registerObservabilityTools } from "./features/observability";
import { registerReportTools } from "./features/reports";
import { registerSalesReadTools } from "./features/sales";
import { registerSalesWriteTools } from "./features/sales";
import { registerSecurityTools } from "./features/security";
import { registerSkills, registerSkillTools } from "./features/skills";
import { registerTaskHandlers } from "./features/reports";
import { registerWidgets } from "./widgets";

export function createStockroomServer(env: AppEnv, identity: Identity): McpServer {
  const mcp = new McpServer(
    { name: "stockroom-sales", version: "0.1.0" },
    {
      instructions:
        "Stockroom is a multi-tenant sales service. Every tool acts inside the signed-in company; never mix companies and never guess data you did not retrieve.",
    },
  );

  registerIdentityTools(mcp, env, identity);
  registerNotesTools(mcp, env, identity);
  registerSalesReadTools(mcp, env, identity);
  registerSalesWriteTools(mcp, env, identity);
  registerKnowledgeTools(mcp, env, identity);
  registerWidgets(mcp);
  registerSkills(mcp, env, identity);
  registerSkillTools(mcp, env, identity);
  registerDraftTools(mcp, env, identity);
  registerImportTools(mcp, env, identity);
  registerReportTools(mcp, env, identity);
  registerTaskHandlers(mcp, env, identity);
  registerEventTools(mcp, env, identity);
  registerEventHandlers(mcp, env, identity);
  registerSecurityTools(mcp, env, identity);
  registerObservabilityTools(mcp, env, identity);
  registerDashboardTools(mcp, env, identity);
  registerBillingTools(mcp, env, identity);

  return mcp;
}
