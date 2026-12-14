import { z } from "zod";

export const badSaveNoteTool = {
  name: "save",
  inputSchema: z.object({
    data: z.any(),
  }),
};

export function badSaveNote(data: unknown): { ok: true; data: unknown } {
  return { ok: true, data };
}
