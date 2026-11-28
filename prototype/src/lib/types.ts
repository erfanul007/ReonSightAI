import type { ChecklistItem } from "./checklist.types";

export type Role = "consultant" | "homeowner";

export type Segment = { i: number; t: number; speaker: string; text: string };

export type Evidence =
  | { kind: "photo"; photoId: string; note?: string }
  | { kind: "transcript"; segment: number; t: number; speaker: string; role: Role; quote: string }
  | { kind: "user"; note: string }
  | { kind: "rule"; note: string };

export type Source = "photo" | "transcript" | "user";

/** A proposed answer for one item, from one source. Many candidates per item are reconciled later. */
export type Candidate = {
  itemId: string;
  partIds?: string[];
  text?: string;
  source: Source;
  role?: Role;
  confidence: number;
  why: string;
  tag?: "not_applicable" | "pending";
  evidence: Evidence[];
};

export type Status = "filled" | "missing" | "conflict" | "needs_human" | "human_only" | "not_applicable";

export type ItemResult = {
  itemId: string;
  type: ChecklistItem["type"];
  title: string;
  block: string;
  blockIndex: number;
  segment: string;
  required: boolean;
  status: Status;
  value: { partIds?: string[]; text?: string; photos?: Record<string, string[]> };
  evidence: Evidence[];
  confidence: number;
  note?: string;
  candidates: Candidate[];
  options?: { id: string; text: string }[];
  slots?: { id: string; title: string; required: boolean; max: number }[];
  zone: Zone;
};

export type Zone = "roof" | "meter" | "heating" | "outdoor" | "customer" | "grid";

export type PhotoAnalysis = {
  photoId: string;
  description: string;
  slots: { itemId: string; partId: string; confidence: number }[];
  observations: string[];
  answers: { itemId: string; partIds?: string[]; text?: string; confidence: number; why: string }[];
  readings: { reading180?: string; meterNumber?: string; mainFuse?: string };
  issues: string[];
};

export type PhotoView = {
  id: string;
  url: string;
  t?: number;
  analysis?: PhotoAnalysis;
  quality: { issues: string[]; metrics: Record<string, number | string> };
  placedIn?: { itemId: string; partId: string; title: string }[];
  rejected?: string;
  added?: boolean;
};

export type PhotoPromise = {
  id: string;
  segment: number;
  t: number;
  quote: string;
  subject: string;
  status: "kept" | "broken" | "retaken";
  photoIds: string[];
  lateBy?: "homeowner";
};

export type FlagLevel = "storm" | "cloud";

export type Flag = {
  id: string;
  level: FlagLevel;
  kind: "overlooked" | "missing" | "conflict" | "quality" | "promise" | "risk";
  zone: Zone;
  title: string;
  detail: string;
  consequence?: string;
  evidence: Evidence[];
  itemIds: string[];
  fix?: { action: "ask_homeowner" | "retake" | "confirm" | "resolve"; label: string; slot?: { itemId: string; partId: string } };
  blocksOffer: boolean;
};

export type StageLog = { id: string; name: string; kind: "deterministic" | "ai" | "replay"; ms: number; summary: string };

export type Overrides = {
  items?: Record<string, { partIds?: string[]; text?: string; status?: Status; note?: string }>;
  addedPhotos?: { id: string; t?: number }[];
  removedPhotos?: string[];
  acknowledged?: string[]; // flag ids the planner accepted as known
};

export type Run = {
  visit: { id: string; title: string; note: string; meetingName: string; durationS: number };
  mode: "gemini" | "replay";
  stages: StageLog[];
  roles: Record<string, Role>;
  segments: (Segment & { role: Role; relevant: boolean })[];
  items: ItemResult[];
  photos: PhotoView[];
  promises: PhotoPromise[];
  spokenNumbers: { segment: number; t: number; kind: "meter_number" | "reading"; raw: string; value: string }[];
  flags: Flag[];
  forecast: { storms: number; clouds: number; ready: boolean; blockers: string[] };
  stats: { fillable: number; filled: number; missing: number; conflict: number; needsHuman: number; evidenceRejected: number };
};
