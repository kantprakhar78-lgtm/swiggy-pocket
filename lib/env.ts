// Hostel Drop's own settings: DROP_DEMO, DROP_SECRET, DROP_TODAY, DROP_TIME,
// DROP_CLOCK, DROP_COPILOT. Deployments set up before the rename still use
// the old names for the demo switch and the secret, so those two are read as
// a fallback (LEGACY). The old date/time overrides are deliberately ignored:
// they pinned the previous demo day.

const LEGACY: Partial<Record<DropSetting, string>> = { DEMO: "POCKET_DEMO", SECRET: "POCKET_SECRET" };

export type DropSetting = "DEMO" | "SECRET" | "TODAY" | "TIME" | "CLOCK" | "COPILOT";

export function setting(name: DropSetting): string | undefined {
  const v = process.env[`DROP_${name}`];
  if (v !== undefined && v !== "") return v;
  const old = LEGACY[name];
  return old ? process.env[old] || undefined : undefined;
}
