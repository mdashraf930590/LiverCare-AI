import type {
  AgentChatResponse,
  AgentExecutionSummary,
  AuditEventItem,
  DashboardOverviewResponse,
  DemoAccount,
  DocumentChunkItem,
  DocumentSummary,
  HealthResponse,
  NotificationItem,
  PaginatedResponse,
  Patient360Response,
  PatientSummary,
  RagQueryResponse,
  RoleSummary,
  TokenResponse,
  TraceStep,
  ToolInvocationItem,
  UserProfile,
} from '../types';

const API_BASE = '/api/v1';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = 'api_error') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let unauthorizedHandler: (() => void) | null = null;
export function setUnauthorizedHandler(fn: () => void) {
  unauthorizedHandler = fn;
}

function getStoredToken(): string | null {
  return localStorage.getItem('livercare_token');
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (res.status === 401 && !path.startsWith('/auth/login')) {
    unauthorizedHandler?.();
  }

  const text = await res.text();
  const data = text ? JSON.parse(text) : null;

  if (!res.ok) {
    const message =
      data?.error?.message || data?.detail || `Request failed (${res.status})`;
    const code = data?.error?.code || 'http_error';
    throw new ApiError(message, res.status, code);
  }
  return data as T;
}

export const authApi = {
  login: (email: string, password: string) =>
    apiRequest<TokenResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  logout: () => apiRequest<{ status: string; message: string }>('/auth/logout', { method: 'POST' }),
  me: () => apiRequest<UserProfile>('/auth/me'),
  demoAccounts: () =>
    apiRequest<{ enabled: boolean; synthetic_notice?: string; accounts: DemoAccount[] }>(
      '/auth/demo-accounts'
    ),
};

export const dashboardApi = {
  overview: (department = 'all') =>
    apiRequest<DashboardOverviewResponse>(
      `/dashboard/overview?department=${encodeURIComponent(department)}`
    ),
  health: () => apiRequest<HealthResponse>('/health'),
};

export const patientsApi = {
  list: (params: {
    search?: string;
    department?: string;
    care_status?: string;
    page?: number;
    page_size?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.department && params.department !== 'all') qs.set('department', params.department);
    if (params.care_status && params.care_status !== 'all') qs.set('care_status', params.care_status);
    qs.set('page', String(params.page || 1));
    qs.set('page_size', String(params.page_size || 12));
    return apiRequest<PaginatedResponse<PatientSummary>>(`/patients?${qs.toString()}`);
  },
  get: (id: string) => apiRequest<PatientSummary>(`/patients/${id}`),
  get360: (id: string) => apiRequest<Patient360Response>(`/patients/${id}/360`),
  addLab: (id: string, payload: { parameter_code: string; value_numeric: number }) =>
    apiRequest(`/patients/${id}/labs`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  create: (payload: Record<string, unknown>) =>
    apiRequest<PatientSummary>('/patients', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export const notificationsApi = {
  list: () => apiRequest<NotificationItem[]>('/notifications'),
  markRead: (id: string) =>
    apiRequest<{ status: string }>(`/notifications/${id}/read`, { method: 'POST' }),
  markAllRead: () =>
    apiRequest<{ status: string; message: string }>('/notifications/read-all', { method: 'POST' }),
};

export const usersApi = {
  list: () => apiRequest<UserProfile[]>('/users'),
  roles: () => apiRequest<RoleSummary[]>('/roles'),
  create: (payload: Record<string, unknown>) =>
    apiRequest<UserProfile>('/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  update: (id: string, payload: Record<string, unknown>) =>
    apiRequest<UserProfile>(`/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};

export const auditApi = {
  list: (params: { search?: string; status?: string; page?: number; page_size?: number }) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.status && params.status !== 'all') qs.set('status', params.status);
    qs.set('page', String(params.page || 1));
    qs.set('page_size', String(params.page_size || 20));
    return apiRequest<PaginatedResponse<AuditEventItem>>(`/audit/events?${qs.toString()}`);
  },
  verify: () =>
    apiRequest<{ valid: boolean; checked_count: number; broken_at_sequence: number | null; reason?: string }>(
      '/audit/verify'
    ),
};

export const documentsApi = {
  list: (params: { search?: string; category?: string; department?: string; page?: number }) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.category && params.category !== 'all') qs.set('category', params.category);
    if (params.department && params.department !== 'all') qs.set('department', params.department);
    qs.set('page', String(params.page || 1));
    return apiRequest<PaginatedResponse<DocumentSummary>>(`/documents?${qs.toString()}`);
  },
  upload: (formData: FormData) =>
    apiRequest<DocumentSummary>('/documents/upload', {
      method: 'POST',
      body: formData,
    }),
  chunks: (documentId: string) =>
    apiRequest<DocumentChunkItem[]>(`/documents/${documentId}/chunks`),
};

export const knowledgeApi = {
  query: (payload: { query: string; department?: string; category?: string; top_k?: number }) =>
    apiRequest<RagQueryResponse>('/knowledge/query', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export const agentsApi = {
  executions: (limit = 25) =>
    apiRequest<AgentExecutionSummary[]>(`/agents/executions?limit=${limit}`),
  chatStream: async (
    payload: {
      message: string;
      patient_id?: string | null;
      conversation_id?: string | null;
      department?: string;
    },
    handlers: {
      onTrace?: (step: TraceStep) => void;
      onTool?: (tool: ToolInvocationItem) => void;
    }
  ): Promise<AgentChatResponse> => {
    const token = getStoredToken();
    const res = await fetch(`${API_BASE}/agents/chat/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errText = await res.text();
      let msg = `Agent request failed (${res.status})`;
      try {
        msg = JSON.parse(errText)?.error?.message || msg;
      } catch {
        // ignore
      }
      throw new ApiError(msg, res.status);
    }
    const reader = res.body?.getReader();
    if (!reader) {
      throw new ApiError('Streaming not supported by response.', 500);
    }
    const decoder = new TextDecoder();
    let buffer = '';
    let finalPayload: AgentChatResponse | null = null;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() || '';
      for (const block of blocks) {
        const lines = block.split('\n');
        const evt = lines.find((l) => l.startsWith('event:'))?.slice(6).trim();
        const dataLine = lines.find((l) => l.startsWith('data:'))?.slice(5).trim();
        if (!evt || !dataLine) continue;
        const parsed = JSON.parse(dataLine);
        if (evt === 'trace') handlers.onTrace?.(parsed);
        else if (evt === 'tool') handlers.onTool?.(parsed);
        else if (evt === 'final') finalPayload = parsed;
      }
    }
    if (!finalPayload) {
      throw new ApiError('Stream ended without final response.', 500);
    }
    return finalPayload;
  },
};

export const workflowsApi = {
  transplantList: (phase = 'all') =>
    apiRequest<{ guardrail_notice: string; items: any[] }>(
      `/transplant/evaluations?phase=${encodeURIComponent(phase)}`
    ),
  transplantUpdate: (id: string, payload: Record<string, unknown>) =>
    apiRequest(`/transplant/evaluations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  biopsyList: (status = 'all') =>
    apiRequest<{ items: any[] }>(`/biopsy/reports?status=${encodeURIComponent(status)}`),
  biopsyIngest: (formData: FormData) =>
    apiRequest('/biopsy/ingest', { method: 'POST', body: formData }),
  biopsyUpdate: (id: string, payload: Record<string, unknown>) =>
    apiRequest(`/biopsy/reports/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  endoscopyList: (status = 'all') =>
    apiRequest<{ items: any[] }>(`/endoscopy/procedures?status=${encodeURIComponent(status)}`),
  endoscopyCreate: (payload: Record<string, unknown>) =>
    apiRequest('/endoscopy/procedures', { method: 'POST', body: JSON.stringify(payload) }),
  endoscopyUpdate: (id: string, payload: Record<string, unknown>) =>
    apiRequest(`/endoscopy/procedures/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  opdList: (department = 'all', status = 'all') =>
    apiRequest<{ analytics: { total: number; by_department: Record<string, number>; by_status: Record<string, number> }; items: any[] }>(
      `/opd/appointments?department=${encodeURIComponent(department)}&status=${encodeURIComponent(status)}`
    ),
  opdCreate: (payload: Record<string, unknown>) =>
    apiRequest('/opd/appointments', { method: 'POST', body: JSON.stringify(payload) }),
  opdUpdate: (id: string, payload: Record<string, unknown>) =>
    apiRequest(`/opd/appointments/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  followupList: (status = 'all') =>
    apiRequest<{ guardrail_notice: string; items: any[] }>(
      `/followups/tasks?status=${encodeURIComponent(status)}`
    ),
  followupCreate: (payload: Record<string, unknown>) =>
    apiRequest('/followups/tasks', { method: 'POST', body: JSON.stringify(payload) }),
  followupEscalate: (id: string, payload: Record<string, unknown>) =>
    apiRequest(`/followups/tasks/${id}/escalate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export const approvalsApi = {
  list: (status = 'all') =>
    apiRequest<{ items: any[] }>(`/approvals?status=${encodeURIComponent(status)}`),
  decide: (
    id: string,
    payload: { decision: 'approve' | 'reject'; modified_output?: Record<string, unknown>; reviewer_notes?: string }
  ) =>
    apiRequest(`/approvals/${id}/decide`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export const integrationsApi = {
  adapters: () => apiRequest<{ integration_mode: string; notice: string; adapters: any[] }>('/integrations/adapters'),
  fhirBundle: (patientId: string) => apiRequest<any>(`/integrations/fhir/Patient/${patientId}`),
};
