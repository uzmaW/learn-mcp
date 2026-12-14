import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import { requireRole } from "../auth";
import { guardedTool, text, type ToolOutput } from "../core";
import { updateSettings } from "../db/sales";
import { listSkills, skillsFor } from "../skills";
import type { AppEnv, Identity } from "../types";

export function registerSkills(
  mcp: McpServer,
  env: AppEnv,
  identity: Identity,
): void {
  const extension = skillsFor(env, identity);
  extension.attach(mcp);
}

export function registerSkillTools(
  mcp: McpServer,
  env: AppEnv,
  identity: Identity,
): void {
  const tool = <S extends z.ZodType>(
    name: string,
    config: {
      title?: string;
      description?: string;
      inputSchema: S;
    },
    handler: (input: z.infer<S>) => Promise<ToolOutput>,
  ) => {
    mcp.registerTool(
      name,
      config as never,
      (async (input: z.infer<S>) =>
        guardedTool(name, env, identity, 1, () => handler(input))) as never,
    );
  };

  tool(
    "list_skills",
    {
      title: "List skills",
      description:
        "List the skills this server shares and the skills built for your company, with their URIs.",
      inputSchema: z.object({}),
    },
    async () => {
      const skills = await listSkills(env, identity);
      return text(`Returned ${skills.length} skills.`, {
        skills: skills.map((skill) => ({
          uri: skill.uri,
          name: skill.name,
          description: skill.description,
        })),
      });
    },
  );

  tool(
    "update_company_playbook",
    {
      title: "Update company playbook",
      description:
        "Admin-only update of the company skill's target, terms and sign-off steps. The playbook is served to the model as a skill.",
      inputSchema: z.object({
        salesTargetCents: z.number().int().min(0).max(1_000_000_000).optional(),
        monthlyThresholdCents: z.number().int().min(0).max(1_000_000_000).optional(),
        productTerms: z.string().max(4000).optional(),
        signoffSteps: z.string().max(4000).optional(),
      }),
    },
    async (input) => {
      requireRole(identity, ["owner", "admin"]);
      const settings = await updateSettings(env, identity.companyId, input);
      return text(
        `Company playbook updated to version ${settings.version}.`,
        { settings },
        "report",
      );
    },
  );
}
