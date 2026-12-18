export const SCRIPT_KINDS = ["script", "email"] as const;
export type ScriptKind = (typeof SCRIPT_KINDS)[number];
export const SCRIPT_HEADING_LIMIT = 250;
export const SCRIPT_BODY_LIMIT = 30_000;
