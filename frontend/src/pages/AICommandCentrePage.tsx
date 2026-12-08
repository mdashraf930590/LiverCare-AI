import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bot,
  CheckCircle2,
  CheckSquare,
  Cpu,
  FileUp,
  Send,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { agentsApi, ApiError, documentsApi, patientsApi } from '../api/client';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { SyntheticBanner } from '../components/ui/FeedbackStates';
import { useDepartment } from '../context/DepartmentContext';
import { useToast } from '../context/ToastContext';
import type { AgentChatResponse, PatientSummary, ToolInvocationItem, TraceStep } from '../types';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  response?: AgentChatResponse;
}

const SUGGESTED_PROMPTS = [
  'Summarise longitudinal bilirubin, INR, and sodium trends and check missing transplant MDT documents.',
  'Review pending liver biopsy reports and scheduled endoscopy consent status.',
  'Draft a bilingual English and Hindi follow-up summary for clinician approval based on recent labs and escalated symptoms.',
  'Check OPD appointments across hepatology and post-transplant clinics.',
];

export function AICommandCentrePage() {
  const [searchParams] = useSearchParams();
  const { department } = useDepartment();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string>(
    searchParams.get('patientId') || ''
  );
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [liveTraces, setLiveTraces] = useState<TraceStep[]>([]);
  const [liveTools, setLiveTools] = useState<ToolInvocationItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    patientsApi
      .list({ page: 1, page_size: 50 })
      .then((res) => {
        setPatients(res.items);
        if (!selectedPatientId && res.items.length > 0) {
          setSelectedPatientId(res.items[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const sendQuery = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || streaming) return;

    setInput('');
    setLiveTraces([]);
    setLiveTools([]);
    setStreaming(true);

    const userTurn: ChatTurn = { id: `u-${Date.now()}`, role: 'user', text };
    setTurns((prev) => [...prev, userTurn]);

    try {
      const res = await agentsApi.chatStream(
        {
          message: text,
          patient_id: selectedPatientId || null,
          conversation_id: conversationId,
          department,
        },
        {
          onTrace: (step) => setLiveTraces((prev) => [...prev, step]),
          onTool: (tool) => setLiveTools((prev) => [...prev, tool]),
        }
      );
      setConversationId(res.conversation_id);
      setTurns((prev) => [
        ...prev,
        { id: `a-${res.execution_id}`, role: 'assistant', text: res.answer, response: res },
      ]);
      if (res.structured_output.approval_request_id) {
        addToast(
          'Pending Human Approval Created',
          'warning',
          'Review and approve the drafted output in the Approval Centre.'
        );
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Agent orchestration failed.';
      addToast(msg, 'error');
      setTurns((prev) => [
        ...prev,
        { id: `err-${Date.now()}`, role: 'assistant', text: `Blocked / Error: ${msg}` },
      ]);
    } finally {
      setStreaming(false);
    }
  };

  const handleQuickUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', `Command Centre Upload: ${file.name}`);
      fd.append('category', 'patient_report');
      fd.append('department', department === 'all' ? 'hepatology' : department);
      if (selectedPatientId) fd.append('patient_id', selectedPatientId);
      fd.append('is_deidentified', 'true');
      const doc = await documentsApi.upload(fd);
      addToast(`Uploaded & indexed '${doc.filename}'`, 'success');
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : 'Upload failed', 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const latestResponse = [...turns].reverse().find((t) => t.response)?.response;
  const activeTraces = streaming ? liveTraces : latestResponse?.trace_steps || [];
  const activeTools = streaming ? liveTools : latestResponse?.tool_invocations || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">AI Command Centre</h1>
          <p className="mt-1 text-sm text-slate-500">
            LangGraph multi-agent clinical orchestrator with RBAC-scoped tools, RAG citations, and HITL approvals.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor="cmd-patient-ctx" className="text-xs font-semibold text-slate-600">
            Patient Context:
          </label>
          <select
            id="cmd-patient-ctx"
            value={selectedPatientId}
            onChange={(e) => setSelectedPatientId(e.target.value)}
            className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800"
          >
            <option value="">General Hospital Scope (No Patient)</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.mrn} — {p.full_name}
              </option>
            ))}
          </select>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.txt,.md"
            onChange={handleQuickUpload}
            className="hidden"
          />
          <Button
            size="sm"
            variant="secondary"
            loading={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            <FileUp className="h-4 w-4" />
            Attach Report
          </Button>
        </div>
      </div>

      <SyntheticBanner />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Main Conversational Workspace */}
        <Card className="lg:col-span-8 flex flex-col min-h-[600px]">
          <CardHeader
            title="Multi-Agent Clinical Conversation"
            subtitle="Orchestrator routes requests across Clinical Assistant, Transplant, Biopsy, Endoscopy, OPD & Follow-up"
            action={
              latestResponse ? (
                <Badge tone="info">
                  {latestResponse.llm_provider} · {latestResponse.latency_ms} ms
                </Badge>
              ) : null
            }
          />

          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {turns.length === 0 && (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-6 space-y-4">
                <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-800">
                  <Bot className="h-5 w-5 text-blue-700" />
                  <span>Select a suggested clinical prompt or ask a multi-department question:</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {SUGGESTED_PROMPTS.map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => sendQuery(sp)}
                      className="rounded-xl border border-blue-200 bg-white p-3 text-left text-xs font-medium text-slate-700 hover:border-blue-400 hover:bg-blue-50/50 transition-colors"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-blue-700 mb-1" />
                      {sp}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {turns.map((turn) => (
              <div
                key={turn.id}
                className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[92%] rounded-2xl p-4 text-sm ${
                    turn.role === 'user'
                      ? 'bg-blue-700 text-white'
                      : 'border border-slate-200 bg-white text-slate-800 shadow-2xs space-y-3'
                  }`}
                >
                  {turn.role === 'assistant' && turn.response && (
                    <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 pb-2.5">
                      <span className="font-mono-clinical text-[11px] font-semibold text-blue-700">
                        {turn.response.detected_intent}
                      </span>
                      {turn.response.routed_agents.map((ag) => (
                        <Badge key={ag} tone="info">
                          {ag}
                        </Badge>
                      ))}
                      <Badge tone="success">{turn.response.structured_output.confidence_indicator}</Badge>
                    </div>
                  )}

                  <p className="whitespace-pre-wrap leading-relaxed">{turn.text}</p>

                  {turn.response && (
                    <div className="space-y-3 pt-2">
                      {/* Agent Highlights */}
                      {turn.response.structured_output.agent_cards.length > 0 && (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {turn.response.structured_output.agent_cards.map((c) => (
                            <div
                              key={c.agent}
                              className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                            >
                              <p className="font-semibold text-slate-900 capitalize">
                                {c.agent.replaceAll('_', ' ')}
                              </p>
                              <ul className="mt-1 space-y-0.5 text-slate-600">
                                {c.highlights.map((h, i) => (
                                  <li key={i}>• {h}</li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Citations */}
                      {turn.response.structured_output.citations.length > 0 && (
                        <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-3 text-xs space-y-1.5">
                          <p className="font-semibold text-blue-900">Verified SOP Citations:</p>
                          {turn.response.structured_output.citations.map((cit, idx) => (
                            <p key={idx} className="text-slate-700">
                              [{idx + 1}] <strong>{cit.document_title}</strong> (p.{cit.page_number}) — “
                              {cit.excerpt.slice(0, 140)}…”
                            </p>
                          ))}
                        </div>
                      )}

                      {/* Clinician Approval Action */}
                      {turn.response.structured_output.approval_request_id && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                          <span className="flex items-center gap-1.5 font-medium">
                            <ShieldAlert className="h-4 w-4 text-amber-700" />
                            Draft queued for mandatory clinician review before execution.
                          </span>
                          <Button size="sm" onClick={() => navigate('/approvals')}>
                            <CheckSquare className="h-3.5 w-3.5" />
                            Open Approval Centre
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuery();
            }}
            className="border-t border-slate-100 p-4 flex items-end gap-2.5"
          >
            <div className="flex-1">
              <label htmlFor="ai-command-input" className="sr-only">
                Clinical request for LangGraph orchestrator
              </label>
              <textarea
                id="ai-command-input"
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    sendQuery();
                  }
                }}
                placeholder="Ask across hepatology labs, transplant MDT, biopsy, endoscopy, OPD or bilingual follow-up..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <Button type="submit" loading={streaming} disabled={!input.trim()}>
              <Send className="h-4 w-4" />
              Run
            </Button>
          </form>
        </Card>

        {/* Right Execution Timeline & Tool Status Panel */}
        <div className="lg:col-span-4 space-y-5">
          <Card>
            <CardHeader
              title="LangGraph Execution Timeline"
              subtitle="Live bounded state-machine trace"
            />
            <div className="p-4 space-y-2.5">
              {activeTraces.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  Submit a query to inspect LangGraph routing steps.
                </p>
              ) : (
                activeTraces.map((step, i) => (
                  <div
                    key={`${step.step}-${i}`}
                    className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
                  >
                    <Cpu className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">{step.agent}</span>
                        <Badge tone="success">{step.status}</Badge>
                      </div>
                      <p className="mt-1 text-slate-600">{step.detail}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Least-Privilege Tool Invocations"
              subtitle="Per-tool RBAC authorization & latency"
            />
            <div className="p-4 space-y-2.5">
              {activeTools.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  No tool calls recorded in current turn.
                </p>
              ) : (
                activeTools.map((tool, i) => (
                  <div
                    key={`${tool.tool_name}-${i}`}
                    className="rounded-xl border border-slate-200 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-mono-clinical font-semibold text-slate-900">
                        <Wrench className="h-3.5 w-3.5 text-blue-700" />
                        {tool.tool_name}
                      </span>
                      <Badge tone={tool.rbac_authorized ? 'success' : 'critical'}>
                        <CheckCircle2 className="h-3 w-3" />
                        {tool.rbac_authorized ? 'RBAC OK' : 'Denied'}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Agent: {tool.agent_name} · {tool.duration_ms} ms
                    </p>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
