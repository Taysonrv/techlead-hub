export type QualityRecord = {
  id: number;
  source: "AZURE" | "MOVIDESK";
  title: string;
  state: string;
  client: string | null;
  assignedToName: string | null;
  workItemType: string;
  movideskTicket: number | null;
  taskNumber: number | null;
  registeredVersion: string | null;
  deliveredVersion: string | null;
  module: string | null;
  createdByName?: string | null;
  taskAssignedToName?: string | null;
  taskState?: string;
  taskTitle?: string;
  taskClient?: string | null;
  participantClients?: string | null;
  participantMovideskTickets?: string | null;
  category?: string | null;
  cause?: string | null;
  reason?: string | null;
  servicePath?: string | null;
  lastMovement?: string | null;
  firstResponseDueAt?: string;
  reopenCount?: number;
  ownerHandoffs?: number;
  satisfactionScore?: number | null;
  satisfactionComment?: string | null;
  classificationReview?: { suggestedCategory: string; confidence: string; evidence: string[]; reason: string } | null;
  serviceSuggestion?: { path: string; evidence: string[]; reasons: string[] } | null;
  issues: string[];
  evidence: Record<string, string>;
};

export type QualityTrendPoint = { date: string; total: number; critical: number };

export type QualityData = {
  completion?: { name: string; tickets: number; filled: number; total: number }[];
  summary: Record<string, number>;
  samples: QualityRecord[];
  samplesTotal: number;
  page: number;
  totalPages: number;
  filters: { clients: string[]; users: string[]; types: string[] };
  trend: QualityTrendPoint[];
  criticalIssues: string[];
};

export type QualityScope = { type?: string; client?: string; user?: string; search?: string };
