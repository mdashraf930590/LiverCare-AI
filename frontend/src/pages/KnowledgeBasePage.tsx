import React, { useState } from 'react';
import { AlertCircle, BookOpen, CheckCircle2, FileSearch, Sparkles } from 'lucide-react';
import { ApiError, knowledgeApi } from '../api/client';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { ErrorBanner, SyntheticBanner } from '../components/ui/FeedbackStates';
import { HOSPITAL_DEPARTMENTS } from '../context/DepartmentContext';
import type { RagQueryResponse } from '../types';

const SUGGESTED_QUERIES = [
  'What are the pre-liver transplant MDT workup checklist requirements?',
  'What are the post-EVL variceal banding follow-up and red-flag escalation rules?',
  'What are the Metavir portal tract adequacy criteria for liver biopsy?',
  'What tacrolimus and food safety instructions are in the post-transplant guide?',
];

export function KnowledgeBasePage() {
  const [query, setQuery] = useState(SUGGESTED_QUERIES[0]);
  const [department, setDepartment] = useState('all');
  const [category, setCategory] = useState('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<RagQueryResponse | null>(null);

  const handleQuery = async (e?: React.FormEvent, customQuery?: string) => {
    e?.preventDefault();
    const q = (customQuery ?? query).trim();
    if (!q) return;
    setLoading(true);
    setError('');
    try {
      const res = await knowledgeApi.query({ query: q, department, category, top_k: 5 });
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'RAG retrieval failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Medical Knowledge Base (Qdrant RAG)</h1>
        <p className="mt-1 text-sm text-slate-500">
          Access-controlled hybrid retrieval across hospital SOPs, hepatology protocols, and bilingual education.
        </p>
      </div>

      <SyntheticBanner />

      <Card className="p-5 space-y-4">
        <form onSubmit={handleQuery} className="space-y-3">
          <div className="flex flex-wrap gap-3">
            <div className="flex-1 min-w-64">
              <label htmlFor="rag-query-input" className="sr-only">
                Ask clinical SOP or guideline query
              </label>
              <input
                id="rag-query-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ask about institutional SOPs, biopsy adequacy, EVL protocols, post-transplant care..."
                className="h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter knowledge by department"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm"
            >
              {HOSPITAL_DEPARTMENTS.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter knowledge by category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm"
            >
              <option value="all">All Categories</option>
              <option value="sop">Hospital SOP</option>
              <option value="guideline">Clinical Protocol</option>
              <option value="education">Patient Education</option>
              <option value="research">Research Paper</option>
            </select>
            <Button type="submit" loading={loading}>
              <FileSearch className="h-4 w-4" />
              Retrieve &amp; Verify
            </Button>
          </div>
        </form>

        <div className="flex flex-wrap gap-2">
          {SUGGESTED_QUERIES.map((sq) => (
            <button
              key={sq}
              type="button"
              onClick={() => {
                setQuery(sq);
                handleQuery(undefined, sq);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50/70 px-3 py-1 text-xs font-medium text-blue-800 hover:bg-blue-100"
            >
              <Sparkles className="h-3 w-3" />
              {sq}
            </button>
          ))}
        </div>
      </Card>

      {error && <ErrorBanner message={error} />}

      {result && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader
              title="Grounded Clinical Knowledge Response"
              subtitle={`Engine: ${result.model_used} · Retrieved passages: ${result.retrieval_count}`}
              action={
                <Badge tone={result.insufficient_evidence ? 'warning' : 'success'}>
                  {result.insufficient_evidence ? 'Insufficient Evidence' : 'Source-Verified'}
                </Badge>
              }
            />
            <div className="p-5">
              {result.insufficient_evidence ? (
                <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
                  <AlertCircle className="h-5 w-5 shrink-0 text-amber-700 mt-0.5" />
                  <p>{result.answer}</p>
                </div>
              ) : (
                <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                  {result.answer}
                </div>
              )}
            </div>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader
              title="Page-Level Verified Citations"
              subtitle="Every citation verified against Qdrant payload & document registry"
            />
            <div className="divide-y divide-slate-100 p-5 pt-2">
              {result.citations.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  No verified passages matched above threshold.
                </p>
              ) : (
                result.citations.map((cit, i) => (
                  <div key={`${cit.document_id}-${i}`} className="py-3.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                        <BookOpen className="h-3.5 w-3.5 text-blue-700 shrink-0" />
                        [{i + 1}] {cit.document_title}
                      </span>
                      <Badge tone={cit.verified ? 'success' : 'warning'}>
                        {cit.verified ? (
                          <span className="inline-flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3" /> p.{cit.page_number}
                          </span>
                        ) : (
                          `p.${cit.page_number}`
                        )}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-600 bg-slate-50 rounded-lg p-2.5">
                      “{cit.excerpt}”
                    </p>
                    <p className="font-mono-clinical text-[11px] text-slate-500">
                      v{cit.version} · {cit.department} · Hybrid score {(cit.relevance_score * 100).toFixed(1)}%
                    </p>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
