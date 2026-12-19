/**
 * Client API adapter for PHILOVOID Intelligence & Epistemic Governance
 * (src/services/philovoidApi.ts)
 */

import type {
  ArchEvaluationRecord,
  DoctrineMutationProposal,
  InferenceFirewallAuditResult,
  PhilovoidIntelligenceOverview,
  ProcessingIntensity,
  ResearchSessionState,
} from '../../shared/philovoidTypes';

const PHILOVOID_FETCH_TIMEOUT_MS = 30000;

async function fetchPhilovoidJson<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = PHILOVOID_FETCH_TIMEOUT_MS
): Promise<T> {
  const controller = new AbortController();
  let onExternalAbort: (() => void) | null = null;
  const timer = setTimeout(() => {
    controller.abort(new DOMException(`Request timed out after ${timeoutMs}ms`, 'TimeoutError'));
  }, timeoutMs);

  if (init.signal) {
    if (init.signal.aborted) {
      controller.abort(init.signal.reason);
    } else {
      onExternalAbort = () => controller.abort(init.signal!.reason);
      init.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    if (init.signal && onExternalAbort) {
      init.signal.removeEventListener('abort', onExternalAbort);
    }
  }

  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.ok) {
    let errMsg = `Request failed (${res.status}).`;
    try {
      if (ct.includes('application/json')) {
        const errData: unknown = await res.json();
        if (errData && typeof errData === 'object' && typeof (errData as { error?: unknown }).error === 'string') {
          errMsg = (errData as { error: string }).error.trim().slice(0, 400) || errMsg;
        }
      } else {
        const text = (await res.text()).trim();
        if (text && !text.startsWith('<')) {
          errMsg = text.slice(0, 200);
        }
      }
    } catch {
      // Keep default status error message
    }
    throw new Error(errMsg);
  }

  if (!ct.includes('application/json')) {
    const text = (await res.text()).trim();
    if (text.startsWith('<')) {
      throw new Error(`Endpoint returned HTML instead of JSON (${res.status}).`);
    }
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new Error(`Failed to parse JSON response from ${url}.`);
    }
  }

  return (await res.json()) as T;
}

export async function fetchPhilovoidOverview(
  signal?: AbortSignal
): Promise<PhilovoidIntelligenceOverview> {
  return fetchPhilovoidJson<PhilovoidIntelligenceOverview>('/api/philovoid/intelligence/overview', { signal });
}

export async function auditTextWithFirewall(
  text: string,
  signal?: AbortSignal
): Promise<InferenceFirewallAuditResult> {
  return fetchPhilovoidJson<InferenceFirewallAuditResult>('/api/philovoid/intelligence/audit-text', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
    signal,
  });
}

export async function proposeDoctrineMutationApi(input: {
  target_scope: string;
  proposed_change: string;
  rationale: string;
}, signal?: AbortSignal): Promise<DoctrineMutationProposal> {
  return fetchPhilovoidJson<DoctrineMutationProposal>('/api/philovoid/intelligence/mutations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  });
}

export async function reviewDoctrineMutationApi(
  mutationId: string,
  input: {
    decision: 'approved' | 'rejected';
    authorized: boolean;
    authorized_by: string;
    decision_notes?: string;
  },
  signal?: AbortSignal
): Promise<DoctrineMutationProposal> {
  return fetchPhilovoidJson<DoctrineMutationProposal>(
    `/api/philovoid/intelligence/mutations/${encodeURIComponent(mutationId)}/review`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      signal,
    }
  );
}

export async function createResearchSessionApi(input: {
  topic: string;
  intensity?: ProcessingIntensity;
  frozen_scope?: string[];
  max_cycles?: number;
}, signal?: AbortSignal): Promise<ResearchSessionState> {
  return fetchPhilovoidJson<ResearchSessionState>('/api/philovoid/intelligence/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  });
}

export async function stepResearchSessionApi(
  sessionId: string,
  input: { novelDistinctionsAdded?: number; notes?: string } = {},
  signal?: AbortSignal
): Promise<ResearchSessionState> {
  return fetchPhilovoidJson<ResearchSessionState>(
    `/api/philovoid/intelligence/sessions/${encodeURIComponent(sessionId)}/step`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      signal,
    }
  );
}

export async function expandSessionScopeApi(
  sessionId: string,
  addedScopeItems: string[],
  reason?: string,
  signal?: AbortSignal
): Promise<ResearchSessionState> {
  return fetchPhilovoidJson<ResearchSessionState>(
    `/api/philovoid/intelligence/sessions/${encodeURIComponent(sessionId)}/expand-scope`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ addedScopeItems, reason }),
      signal,
    }
  );
}

export async function createArchRecordApi(input: {
  session_id?: string | null;
  adequacy_claim: string;
  advance_falsification_condition: string;
}, signal?: AbortSignal): Promise<ArchEvaluationRecord> {
  return fetchPhilovoidJson<ArchEvaluationRecord>('/api/philovoid/intelligence/arch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  });
}

export async function recordArchCounterexampleApi(
  archId: string,
  counterexample: string,
  signal?: AbortSignal
): Promise<{ record: ArchEvaluationRecord; invalidatedSessions: ResearchSessionState[] }> {
  return fetchPhilovoidJson<{ record: ArchEvaluationRecord; invalidatedSessions: ResearchSessionState[] }>(
    `/api/philovoid/intelligence/arch/${encodeURIComponent(archId)}/counterexample`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ counterexample }),
      signal,
    }
  );
}
