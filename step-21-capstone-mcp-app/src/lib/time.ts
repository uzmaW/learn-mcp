export function nowIso(): string {
  return new Date().toISOString();
}

export function monthKey(date = new Date()): string {
  return date.toISOString().slice(0, 7);
}
