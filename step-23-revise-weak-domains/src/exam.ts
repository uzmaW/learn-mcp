export interface BlueprintObjective {
  code: string;
  title: string;
}

export interface BlueprintDomain {
  number: number;
  name: string;
  objectives: BlueprintObjective[];
}

export const BLUEPRINT: BlueprintDomain[] = [
  {
    number: 1,
    name: "Agents and Workflows",
    objectives: [
      { code: "1.1", title: "Architecture and Runtime Selection" },
      { code: "1.3", title: "Agent Pattern Diagnosis" },
    ],
  },
  {
    number: 2,
    name: "Applications and Integration",
    objectives: [
      { code: "2.1", title: "Messages API Mechanics" },
      { code: "2.2", title: "Application Boundary and Surface Behavior" },
      { code: "2.3", title: "Configuration and SDLC Integration" },
      { code: "2.4", title: "Integration Resilience" },
    ],
  },
  {
    number: 3,
    name: "Claude Code",
    objectives: [
      { code: "3.1", title: "Claude Code Operation" },
      { code: "3.2", title: "Claude Code Customization and Extension" },
    ],
  },
  {
    number: 4,
    name: "Eval, Testing, and Debugging",
    objectives: [
      { code: "4.1", title: "Evaluation Design" },
      { code: "4.2", title: "Failure-Mode Diagnosis" },
    ],
  },
  {
    number: 5,
    name: "Model Selection and Optimization",
    objectives: [
      { code: "5.1", title: "Generation Mechanics and Model Options" },
      { code: "5.2", title: "Model Tier Selection and Release Planning" },
      { code: "5.3", title: "Cost Diagnosis and Optimization" },
    ],
  },
  {
    number: 6,
    name: "Prompt and Context Engineering",
    objectives: [
      { code: "6.1", title: "Context Management for Long-Running Sessions" },
      { code: "6.2", title: "Prompt Revision" },
      { code: "6.3", title: "Structured Output and Defensive Parsing" },
      { code: "6.4", title: "Grounding and Source Citation" },
    ],
  },
  {
    number: 7,
    name: "Security and Safety",
    objectives: [
      { code: "7.1", title: "Prompt Injection and Jailbreak Defense" },
      { code: "7.2", title: "Deterministic Guardrails and Least Privilege" },
      { code: "7.3", title: "API Key and Credential Handling" },
    ],
  },
  {
    number: 8,
    name: "Tools and MCP",
    objectives: [
      { code: "8.1", title: "Tool Design and Response Shaping" },
      { code: "8.2", title: "MCP Server Development and Integration" },
      { code: "8.3", title: "Capability Mechanism Selection" },
    ],
  },
];

export function domainName(number: number): string {
  return BLUEPRINT.find((domain) => domain.number === number)?.name ?? `Domain ${number}`;
}

export function objectiveTitle(code: string): string {
  for (const domain of BLUEPRINT) {
    const objective = domain.objectives.find((entry) => entry.code === code);
    if (objective) return objective.title;
  }
  return code;
}

export interface QuestionOption {
  letter: string;
  text: string;
}

export interface Question {
  number: number;
  text: string;
  options: QuestionOption[];
}

export interface KeyEntry {
  number: number;
  letter: string;
  domain: number;
  objectiveCode: string;
  objectiveTitle: string;
  readUrl?: string;
}

const questionPattern = /^\*\*(\d+)\.\*\*/;
const optionPattern = /^-\s*\*\*([A-D])\.\*\*\s*(.*)$/;
const keyPattern = /^\*\*(\d+)\.\s*([A-D])\.\*\*/;
const domainPattern = /Domain\s+(\d),\s*(.+?)\s*\(([0-9]+\.[0-9]+)\s*([^)]+)\)/;
const readPattern = /Read:\*\s*\[([^\]]+)\]\(([^)]+)\)/;

export function parseQuestions(markdown: string): Question[] {
  const questions: Question[] = [];
  let current: Question | null = null;
  for (const line of markdown.split("\n")) {
    const questionMatch = questionPattern.exec(line);
    if (questionMatch) {
      current = {
        number: Number(questionMatch[1]),
        text: line.slice(questionMatch[0].length).trim(),
        options: [],
      };
      questions.push(current);
      continue;
    }
    const optionMatch = optionPattern.exec(line);
    if (optionMatch && current) {
      current.options.push({ letter: optionMatch[1], text: optionMatch[2].trim() });
    }
  }
  return questions;
}

export function parseKey(markdown: string): KeyEntry[] {
  const entries: KeyEntry[] = [];
  for (const line of markdown.split("\n")) {
    const keyMatch = keyPattern.exec(line);
    if (!keyMatch) continue;
    const domainMatch = domainPattern.exec(line);
    const readMatch = readPattern.exec(line);
    const objectiveCode = domainMatch?.[3] ?? "";
    entries.push({
      number: Number(keyMatch[1]),
      letter: keyMatch[2],
      domain: domainMatch ? Number(domainMatch[1]) : 0,
      objectiveCode,
      objectiveTitle: domainMatch?.[4]?.trim() ?? objectiveTitle(objectiveCode),
      readUrl: readMatch?.[2],
    });
  }
  return entries;
}

export function parseAnswerSheet(text: string): Map<number, string> {
  const answers = new Map<number, string>();
  const pattern = /(\d+)\s*[.):\-]?\s*([A-D])\b/g;
  for (const match of text.matchAll(pattern)) {
    const number = Number(match[1]);
    if (!answers.has(number)) answers.set(number, match[2].toUpperCase());
  }
  return answers;
}

export interface DomainScore {
  domain: number;
  name: string;
  correct: number;
  total: number;
  percent: number;
}

export interface MissedQuestion {
  number: number;
  given: string | null;
  key: string;
  domain: number;
  objectiveCode: string;
  objectiveTitle: string;
  readUrl?: string;
}

export interface Scorecard {
  total: number;
  correct: number;
  percent: number;
  answered: number;
  domains: DomainScore[];
  missed: MissedQuestion[];
}

export function score(
  key: KeyEntry[],
  answers: Map<number, string>,
): Scorecard {
  const domains = new Map<number, { correct: number; total: number }>();
  const missed: MissedQuestion[] = [];
  let correct = 0;
  let answered = 0;

  for (const entry of key) {
    const bucket = domains.get(entry.domain) ?? { correct: 0, total: 0 };
    bucket.total += 1;
    const given = answers.get(entry.number) ?? null;
    if (given) answered += 1;
    if (given === entry.letter) {
      bucket.correct += 1;
      correct += 1;
    } else {
      missed.push({
        number: entry.number,
        given,
        key: entry.letter,
        domain: entry.domain,
        objectiveCode: entry.objectiveCode,
        objectiveTitle: entry.objectiveTitle,
        readUrl: entry.readUrl,
      });
    }
    domains.set(entry.domain, bucket);
  }

  const domainScores: DomainScore[] = [...domains.entries()]
    .map(([number, bucket]) => ({
      domain: number,
      name: domainName(number),
      correct: bucket.correct,
      total: bucket.total,
      percent: bucket.total === 0 ? 0 : Math.round((bucket.correct / bucket.total) * 100),
    }))
    .sort((left, right) => left.domain - right.domain);

  const total = key.length;
  return {
    total,
    correct,
    percent: total === 0 ? 0 : Math.round((correct / total) * 100),
    answered,
    domains: domainScores,
    missed,
  };
}

export function renderReport(scorecard: Scorecard, title: string): string {
  const lines: string[] = [];
  lines.push(`# ${title}`);
  lines.push("");
  lines.push(
    `**Score: ${scorecard.correct}/${scorecard.total} (${scorecard.percent}%).** Answered ${scorecard.answered} of ${scorecard.total}.`,
  );
  lines.push("");
  lines.push("| Domain | Name | Correct | Total | Percent |");
  lines.push("| --- | --- | --- | --- | --- |");
  for (const domain of scorecard.domains) {
    lines.push(
      `| ${domain.domain} | ${domain.name} | ${domain.correct} | ${domain.total} | ${domain.percent}% |`,
    );
  }
  if (scorecard.missed.length > 0) {
    lines.push("");
    lines.push("## What to revise");
    lines.push("");
    for (const miss of scorecard.missed) {
      const read = miss.readUrl ? ` Read: [${miss.objectiveCode}](${miss.readUrl}).` : "";
      lines.push(
        `- **${miss.number}.** Answered ${miss.given ?? "nothing"}, the key is ${miss.key}. Domain ${miss.domain}, ${miss.objectiveCode} ${miss.objectiveTitle}.${read}`,
      );
    }
  }
  lines.push("");
  return lines.join("\n");
}
