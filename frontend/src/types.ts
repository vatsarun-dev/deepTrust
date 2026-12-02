export interface Evidence {
  id: string;
  url: string;
  title: string;
  sourceName: string;
  publishedAt?: string | null;
  text?: string;
}

export interface AnalysisResult {
  claimText: string;
  hasImage: boolean;
  hasMedia: boolean;
  answer?: string;
  claimVerification: {
    summary: string;
    explanation?: { simple?: string; technical?: string; advice?: string } | null;
    verdict: string;
    mode?: string;
    confidence?: number | null;
    evidence: Evidence[];
    uncertainties?: string[];
    claimBreakdown?: { claim: string; verdict: string; reason?: string }[];
  };
  mediaVerification?: {
    explanation: string;
    syntheticMedia: { status: string; confidence?: number | null };
    visualScan: {
      status: string;
      variables?: string[];
      score?: number | null;
      scope?: "sampled_frames";
      framesScanned?: number;
      framesSampled?: number;
      failures?: string[];
    };
    url?: string;
    uploadError?: string;
    provenance?: {
      metadata: { status: string; reader: string; tags: Record<string, string | number> };
      c2pa: { status: string; signer?: string; declaration?: "AI_GENERATED" | "AI_EDITED" | null; source?: string };
      browserFallback?: boolean;
    };
  };
  claimMediaConsistency?: { status: string; reason: string };
  explanation?: { text: string | null };
  nextSteps?: string[];
}

export interface ComplaintDraft {
  complaintType?: string;
  aiComplaint?: { title?: string; body?: string; severity?: string };
  recommendedActions?: string[];
}

export interface ReputationReport {
  riskLevel: string;
  summary: string;
  matchedName: boolean;
  impactScore: number;
  emotionalRisk: string;
}

export interface DefenseKit {
  evidenceSummary: string;
  complaintText: string;
  actions: string[];
}

export interface User {
  id: string;
  name: string;
  email: string;
}
