export type Slots = Record<string, string>;

export interface Meta {
  slots: Record<string, string[]>;
  temperature: number;
  /** Lowest slot confidence at which a "match" may be reported. */
  matchFloor: number;
  /** Lowest confidence, on both sides, at which a difference is reported as certain. */
  mismatchFloor: number;
  /** Lowest "this is a direction I understand" score. */
  scopeFloor: number;
  languages: Record<string, string>;
}

/** What the model took from one text, without seeing the other. */
export interface Reading {
  text: string;
  slots: Slots;
  confidence: Record<string, number>;
  scope: number;
}

export type Severity = "critical" | "serious" | "note";

export interface Finding {
  id: string;
  severity: Severity;
  label: string;
  prescribed: string;
  patient: string;
  /** Lower of the two confidences for the facts involved. Rule-based findings are 1. */
  confidence: number;
  slots: string[];
  /** Words in the translation that carry the changed fact. */
  words?: string[];
  /** What was left out, when the translation lost something. Any marked word is then what remains, not a wrong word. */
  gap?: string;
}

export type Verdict = "match" | "mismatch" | "unsure";

export interface Report {
  verdict: Verdict;
  headline: string;
  reason: string;
  findings: Finding[];
  source: Reading;
  target: Reading;
  /** Numbers or words on either side that the form has no line for. When there are any, the readings are incomplete. */
  unread: string[];
  /** One side is not a dosing direction Readback can read, so its slots mean nothing and must not be shown as a dose. */
  declined: boolean;
  /** Weakest confidence over every fact in both readings. */
  floor: number;
}
