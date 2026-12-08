import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { FileText, Search, Upload } from 'lucide-react';
import { ApiError, documentsApi } from '../api/client';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';
import { EmptyState, ErrorBanner, SkeletonGrid } from '../components/ui/FeedbackStates';
import { useAuth } from '../context/AuthContext';
import { HOSPITAL_DEPARTMENTS } from '../context/DepartmentContext';
import { useToast } from '../context/ToastContext';
import type { DocumentChunkItem, DocumentSummary } from '../types';

export function DocumentManagementPage() {
  const { hasPermission } = useAuth();
  const { addToast } = useToast();

  const [docs, setDocs] = useState<DocumentSummary[]>([]);
  const [meta, setMeta] = useState({ page: 1, total_pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Upload dialog state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState('');
  const [upCategory, setUpCategory] = useState('sop');
  const [upDept, setUpDept] = useState('hepatology');
  const [file, setFile] = useState<File | null>(null);
  const uploadDialogRef = useRef<HTMLDialogElement>(null);
  const uploadTitleId = useId();

  // Chunk viewer dialog
  const [selectedDoc, setSelectedDoc] = useState<DocumentSummary | null>(null);
  const [chunks, setChunks] = useState<DocumentChunkItem[]>([]);
  const chunkDialogRef = useRef<HTMLDialogElement>(null);
  const chunkTitleId = useId();

  useEffect(() => {
    const el = uploadDialogRef.current;
    if (!el) return;
    if (uploadOpen && !el.open) el.showModal();
    else if (!uploadOpen && el.open) el.close();
  }, [uploadOpen]);

  useEffect(() => {
    const el = chunkDialogRef.current;
    if (!el) return;
    if (selectedDoc && !el.open) el.showModal();
    else if (!selectedDoc && el.open) el.close();
  }, [selectedDoc]);

  const loadDocs = useCallback(() => {
    setLoading(true);
    setError('');
    documentsApi
      .list({ search, category, page })
      .then((res) => {
        setDocs(res.items);
        setMeta(res.meta);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load documents.'))
      .finally(() => setLoading(false));
  }, [search, category, page]);

  useEffect(() => {
    loadDocs();
  }, [loadDocs]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', title);
      fd.append('category', upCategory);
      fd.append('department', upDept);
      fd.append('is_deidentified', 'true');
      const created = await documentsApi.upload(fd);
      addToast(
        `Document ingested (${created.page_count} page${created.page_count > 1 ? 's' : ''})`,
        'success',
        created.ocr_applied ? 'Tesseract OCR applied automatically' : 'Indexed into Qdrant'
      );
      setUploadOpen(false);
      setTitle('');
      setFile(null);
      loadDocs();
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : 'Document ingestion failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const openChunks = async (doc: DocumentSummary) => {
    setSelectedDoc(doc);
    try {
      const list = await documentsApi.chunks(doc.id);
      setChunks(list);
    } catch {
      setChunks([]);
    }
  };

  const columns: ColumnDef<DocumentSummary>[] = [
    {
      key: 'title',
      header: 'Document Title',
      render: (d) => (
        <div>
          <p className="font-semibold text-slate-900">{d.title}</p>
          <p className="font-mono-clinical text-[11px] text-slate-500">
            {d.filename} · v{d.version} · {d.page_count}p
          </p>
        </div>
      ),
    },
    {
      key: 'cat',
      header: 'Category',
      render: (d) => <Badge tone="info">{d.category}</Badge>,
    },
    {
      key: 'dept',
      header: 'Department',
      render: (d) => <span className="text-xs capitalize">{d.department.replaceAll('_', ' ')}</span>,
    },
    {
      key: 'ocr',
      header: 'Extraction / Index',
      render: (d) => (
        <div className="flex items-center gap-1.5">
          <Badge tone={d.ingestion_status === 'indexed' ? 'success' : 'warning'}>
            {d.ingestion_status}
          </Badge>
          {d.ocr_applied && <Badge tone="info">OCR</Badge>}
        </div>
      ),
    },
    {
      key: 'hash',
      header: 'SHA-256',
      render: (d) => (
        <span className="font-mono-clinical text-[11px] text-slate-500">
          {d.sha256_hash.slice(0, 12)}…
        </span>
      ),
    },
    {
      key: 'action',
      header: 'Chunks',
      align: 'right',
      render: (d) => (
        <Button size="sm" variant="secondary" onClick={() => openChunks(d)}>
          <FileText className="h-3.5 w-3.5" />
          Inspect
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Document Management &amp; OCR Ingestion</h1>
          <p className="mt-1 text-sm text-slate-500">
            PyMuPDF PDF extraction, Tesseract OCR, SHA-256 deduplication, and Qdrant vector indexing.
          </p>
        </div>
        {hasPermission('documents:write') && (
          <Button onClick={() => setUploadOpen(true)}>
            <Upload className="h-4 w-4" />
            Upload &amp; Index Document
          </Button>
        )}
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <search className="flex-1 min-w-60">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setPage(1);
                loadDocs();
              }}
              className="relative"
            >
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search title, filename, or summary..."
                aria-label="Filter documents"
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-4 text-sm focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </form>
          </search>
          <select
            aria-label="Filter documents by category"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700"
          >
            <option value="all">All Categories</option>
            <option value="sop">Hospital SOP</option>
            <option value="guideline">Clinical Guideline</option>
            <option value="biopsy_pdf">Biopsy PDF</option>
            <option value="endoscopy_pdf">Endoscopy Report</option>
            <option value="education">Patient Education</option>
          </select>
        </div>
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadDocs} />}

      {loading ? (
        <SkeletonGrid count={4} />
      ) : docs.length === 0 ? (
        <EmptyState title="No documents found" description="Upload a PDF, image, or markdown protocol to index." />
      ) : (
        <Card>
          <DataTable
            caption="Hospital documents and clinical protocols"
            columns={columns}
            rows={docs}
            rowKey={(d) => d.id}
            page={meta.page}
            totalPages={meta.total_pages}
            totalItems={meta.total}
            onPageChange={setPage}
          />
        </Card>
      )}

      {/* Upload Dialog */}
      <dialog
        ref={uploadDialogRef}
        aria-labelledby={uploadTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setUploadOpen(false);
        }}
      >
        <form onSubmit={handleUpload} className="p-6 space-y-4">
          <h1 id={uploadTitleId} className="text-lg font-bold text-slate-900">
            Ingest Clinical Document or SOP
          </h1>
          <div className="space-y-3">
            <div>
              <label htmlFor="doc-title" className="block text-xs font-medium text-slate-700">
                Document Title
              </label>
              <input
                id="doc-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Hepatology ICU Albumin Infusion Protocol"
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="doc-cat" className="block text-xs font-medium text-slate-700">
                  Category
                </label>
                <select
                  id="doc-cat"
                  value={upCategory}
                  onChange={(e) => setUpCategory(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                >
                  <option value="sop">Hospital SOP</option>
                  <option value="guideline">Clinical Protocol</option>
                  <option value="biopsy_pdf">Biopsy Report</option>
                  <option value="endoscopy_pdf">Endoscopy Report</option>
                  <option value="education">Patient Education</option>
                </select>
              </div>
              <div>
                <label htmlFor="doc-dept" className="block text-xs font-medium text-slate-700">
                  Department
                </label>
                <select
                  id="doc-dept"
                  value={upDept}
                  onChange={(e) => setUpDept(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                >
                  {HOSPITAL_DEPARTMENTS.filter((d) => d.value !== 'all').map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="doc-file" className="block text-xs font-medium text-slate-700">
                File (.pdf, .png, .jpg, .txt, .md · Max 20 MB)
              </label>
              <input
                id="doc-file"
                type="file"
                required
                accept=".pdf,.png,.jpg,.jpeg,.txt,.md"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="mt-1 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:font-semibold file:text-blue-700"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setUploadOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={uploading}>
              Ingest &amp; Vector Index
            </Button>
          </div>
        </form>
      </dialog>

      {/* Chunk Inspector Dialog */}
      <dialog
        ref={chunkDialogRef}
        aria-labelledby={chunkTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setSelectedDoc(null);
        }}
      >
        <div className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 id={chunkTitleId} className="text-lg font-bold text-slate-900">
                {selectedDoc?.title}
              </h1>
              <p className="text-xs text-slate-500">
                {chunks.length} indexed chunk(s) · SHA-256: {selectedDoc?.sha256_hash.slice(0, 16)}…
              </p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setSelectedDoc(null)}>
              Close
            </Button>
          </div>
          <div className="max-h-96 space-y-3 overflow-y-auto pr-1">
            {chunks.map((c) => (
              <div key={c.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="flex justify-between font-semibold text-blue-700 mb-1">
                  <span>Chunk #{c.chunk_index + 1}</span>
                  <span>Page {c.page_number}</span>
                </div>
                <p className="text-slate-700 whitespace-pre-wrap">{c.content}</p>
              </div>
            ))}
          </div>
        </div>
      </dialog>
    </div>
  );
}
