export interface DrillObjective {
  code: string;
  title: string;
}

export interface Drill {
  id: string;
  objective: DrillObjective;
  title: string;
  fault: string;
  symptom: string;
  diagnose: string[];
  verify: string[];
}

export const DRILLS: Drill[] = [
  {
    id: "tenant-check-removed",
    objective: { code: "7.2", title: "Deterministic Guardrails and Least Privilege" },
    title: "A tool that forgets the company",
    fault:
      "Remove the tenant scope from one read tool, so it queries the table without the company filter.",
    symptom:
      "A member of company A reads a row that belongs to company B, and the tool reports it as their own.",
    diagnose: [
      "Which module resolves the company for the request, and does the tool still call it?",
      "Does the query carry the company, or does the caller filter the rows afterwards?",
      "What happens when the tenant context is missing: an empty result or everything?",
    ],
    verify: [
      "A cross-tenant test fails before the fix and passes after it.",
      "The tool still answers with an empty result when the company has no rows.",
    ],
  },
  {
    id: "scope-check-removed",
    objective: { code: "7.2", title: "Deterministic Guardrails and Least Privilege" },
    title: "A tool that answers the wrong caller",
    fault: "Drop the role check from one administrative tool.",
    symptom:
      "A member without the admin role reads the audit log and the plan of their own company.",
    diagnose: [
      "Where is the role resolved: in the tool, in the route, or in the handler?",
      "Does the refusal happen before the data is read, or after it is formatted?",
    ],
    verify: [
      "The old role check returns the same error it returned before.",
      "The refusal is a clear, recoverable message, not an empty result.",
    ],
  },
  {
    id: "schema-loosened",
    objective: { code: "8.1", title: "Tool Design and Response Shaping" },
    title: "A tool whose input schema accepts anything",
    fault: "Widen one tool's input schema so that every field is optional and free-form.",
    symptom:
      "The model calls the tool with the wrong shape and the server answers with an opaque error.",
    diagnose: [
      "What does the schema say about the required fields, and what does the description say?",
      "Does the error name the field and say what to send instead?",
    ],
    verify: [
      "The schema is tight again: required fields, enums and length limits.",
      "The error message repeats the expected format.",
    ],
  },
  {
    id: "pagination-dropped",
    objective: { code: "2.4", title: "Integration Resilience" },
    title: "A list tool that returns everything",
    fault: "Remove the page size from one list tool and return every row.",
    symptom:
      "The response grows until it no longer fits in the model's context, and the tool times out.",
    diagnose: [
      "What does the tool return when the company has a million rows?",
      "Does the description tell the model that the list is one page of many?",
    ],
    verify: [
      "The tool takes a page size and a cursor again.",
      "The response stays small for a company with many rows.",
    ],
  },
  {
    id: "secret-in-payload",
    objective: { code: "7.3", title: "API Key and Credential Handling" },
    title: "A key that travels to the client",
    fault: "Put an API key into the structured content of a tool result.",
    symptom:
      "The key reaches the browser and the model's context, and a screenshot of the chat leaks it.",
    diagnose: [
      "Which part of the result carries the secret, and who can read that part?",
      "Does the client need the key, or does it need the thing the key unlocks?",
    ],
    verify: [
      "The key never leaves the server; the client calls a server tool instead.",
      "The result carries the data, not the credential.",
    ],
  },
  {
    id: "session-state-in-memory",
    objective: { code: "8.2", title: "MCP Server Development and Integration" },
    title: "State kept in the isolate",
    fault: "Move the per-request server object to module scope.",
    symptom:
      "Under load, one user's response carries another user's data.",
    diagnose: [
      "What lives at module level, and how long does it live?",
      "Does the factory build a fresh object for every request?",
    ],
    verify: [
      "The server object is built inside the request handler again.",
      "A concurrency test passes with many simultaneous requests.",
    ],
  },
];

export function drillsForObjective(code: string): Drill[] {
  return DRILLS.filter((drill) => drill.objective.code === code);
}

export function drillById(id: string): Drill | null {
  return DRILLS.find((drill) => drill.id === id) ?? null;
}

export function renderDrill(drill: Drill): string {
  const lines: string[] = [];
  lines.push(`# Drill: ${drill.title}`);
  lines.push("");
  lines.push(
    `Objective: **${drill.objective.code} ${drill.objective.title}**.`,
  );
  lines.push("");
  lines.push("## Plant the fault");
  lines.push("");
  lines.push(drill.fault);
  lines.push("");
  lines.push("## What you will see");
  lines.push("");
  lines.push(drill.symptom);
  lines.push("");
  lines.push("## Diagnose it yourself, with the AI closed");
  lines.push("");
  for (const question of drill.diagnose) lines.push(`- ${question}`);
  lines.push("");
  lines.push("## Prove the fix");
  lines.push("");
  for (const check of drill.verify) lines.push(`- ${check}`);
  lines.push("");
  return lines.join("\n");
}
