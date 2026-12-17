import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderArchive,
  FolderPlus,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import type { UploadDocumentInput, UploadProgressInfo } from '../../hooks/useErpStore';
import type {
  BrandName,
  DocumentCategory,
  DocumentRecord,
  EmployeeRecord,
  ExpenseRecord,
  SaleRecord,
  ServiceTask,
} from '../../types/erp';
import { DEFAULT_DOCUMENT_GROUPS, DOCUMENT_CATEGORIES } from '../../types/erp';

interface DocumentsViewProps {
  documents: DocumentRecord[];
  r2Configured: boolean;
  allowedBrands: BrandName[];
  sales: SaleRecord[];
  expenses: ExpenseRecord[];
  tasks: ServiceTask[];
  employees: EmployeeRecord[];
  onUploadDocument: (input: UploadDocumentInput) => Promise<DocumentRecord | null>;
  onUpdateDocumentMeta: (
    id: string,
    patch: { groupName?: string; title?: string; notes?: string }
  ) => Promise<void>;
  onDeleteDocument: (id: string) => void;
}

const BLOCKED_CLIENT_EXTENSIONS = new Set([
  'exe',
  'bat',
  'cmd',
  'com',
  'msi',
  'scr',
  'pif',
  'sh',
  'ps1',
  'vbs',
  'js',
  'mjs',
  'html',
  'htm',
  'svg',
  'php',
  'hta',
  'dll',
]);

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function getFileVisualKind(mimeType: string, fileName: string) {
  const lower = `${mimeType} ${fileName}`.toLowerCase();
  if (lower.includes('image/') || /\.(png|jpg|jpeg|webp|gif|bmp|tif|tiff)$/.test(lower)) {
    return { kind: 'image', label: 'Photo / Image', icon: ImageIcon, previewable: true };
  }
  if (lower.includes('pdf') || lower.endsWith('.pdf')) {
    return { kind: 'pdf', label: 'PDF Document', icon: FileText, previewable: true };
  }
  if (
    lower.includes('sheet') ||
    lower.includes('excel') ||
    lower.includes('csv') ||
    /\.(xlsx|xls|csv)$/.test(lower)
  ) {
    return { kind: 'excel', label: 'Excel / Sheet', icon: FileSpreadsheet, previewable: false };
  }
  if (lower.includes('video/') || /\.(mp4|mov|webm|mkv|avi)$/.test(lower)) {
    return { kind: 'video', label: 'Video / Media', icon: FileText, previewable: /\.(mp4|webm)$/.test(lower) };
  }
  if (/\.(zip|rar|7z|tar|gz)$/.test(lower)) {
    return { kind: 'archive', label: 'Archive Package', icon: FolderArchive, previewable: false };
  }
  return { kind: 'doc', label: 'Document', icon: FileText, previewable: false };
}

export function DocumentsView({
  documents,
  r2Configured,
  allowedBrands,
  sales,
  expenses,
  tasks,
  employees,
  onUploadDocument,
  onUpdateDocumentMeta,
  onDeleteDocument,
}: DocumentsViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [groupName, setGroupName] = useState<string>(DEFAULT_DOCUMENT_GROUPS[0]);
  const [brand, setBrand] = useState<string>(allowedBrands[0] || 'All Brands');
  const [category, setCategory] = useState<DocumentCategory>('General Document');
  const [linkedEntityType, setLinkedEntityType] = useState<
    'general' | 'sale' | 'expense' | 'task' | 'employee'
  >('general');
  const [linkedEntityId, setLinkedEntityId] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressInfo | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [filterGroup, setFilterGroup] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<'grouped' | 'flat'>('grouped');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [movingDocId, setMovingDocId] = useState<string | null>(null);

  const CUSTOM_GROUPS_KEY = 'erp_custom_doc_groups_v1';
  const [customGroups, setCustomGroups] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(CUSTOM_GROUPS_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed)
        ? parsed.map((x) => String(x || '').trim()).filter(Boolean)
        : [];
    } catch {
      return [];
    }
  });
  const [showNewGroupForm, setShowNewGroupForm] = useState(false);
  const [newGroupDraft, setNewGroupDraft] = useState('');
  const [groupFeedback, setGroupFeedback] = useState('');

  const persistCustomGroups = (next: string[]) => {
    setCustomGroups(next);
    try {
      window.localStorage.setItem(CUSTOM_GROUPS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const allGroups = useMemo(() => {
    const set = new Set<string>(DEFAULT_DOCUMENT_GROUPS);
    for (const g of customGroups) {
      if (g.trim()) set.add(g.trim());
    }
    for (const d of documents) {
      const g = (d.groupName || '').trim();
      if (g) set.add(g);
    }
    return Array.from(set);
  }, [customGroups, documents]);

  const handleCreateCustomGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newGroupDraft.trim().slice(0, 80);
    if (!cleaned) return;
    if (!allGroups.some((g) => g.toLowerCase() === cleaned.toLowerCase())) {
      persistCustomGroups([...customGroups, cleaned]);
    }
    setGroupName(cleaned);
    setFilterGroup('ALL');
    setViewMode('grouped');
    setCollapsedGroups((prev) => ({ ...prev, [cleaned]: false }));
    setNewGroupDraft('');
    setShowNewGroupForm(false);
    setGroupFeedback(`Folder "${cleaned}" ready. Upload or move files into it.`);
  };

  const handleRemoveEmptyCustomGroup = (targetName: string) => {
    const next = customGroups.filter((g) => g !== targetName);
    persistCustomGroups(next);
    if (groupName === targetName) {
      setGroupName(DEFAULT_DOCUMENT_GROUPS[0]);
    }
    if (filterGroup === targetName) {
      setFilterGroup('ALL');
    }
  };

  const handleUploadIntoGroup = (targetGroup: string) => {
    setGroupName(targetGroup);
    setGroupFeedback(`Upload destination set to "${targetGroup}". Choose a file to upload.`);
    fileInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    fileInputRef.current?.focus();
  };

  const handleFilePicked = (file: File | undefined) => {
    setFormError('');
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size <= 0) {
      setFormError('Selected file is empty (0 bytes).');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    const ext = file.name.includes('.') ? (file.name.split('.').pop() || '').toLowerCase() : '';
    if (ext && BLOCKED_CLIENT_EXTENSIONS.has(ext)) {
      setFormError(`Executable or active script files (".${ext}") are blocked for security.`);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setSelectedFile(file);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^.]+$/, ''));
    }
    const lower = file.name.toLowerCase();
    if (/\.(xlsx|xls|csv)$/.test(lower)) {
      setCategory('Spreadsheet / Excel');
    } else if (/\.(png|jpg|jpeg|webp|gif|bmp|tif|tiff)$/.test(lower)) {
      setCategory('Photo / Site Proof');
    }
  };

  const linkChoices = useMemo(() => {
    if (linkedEntityType === 'sale') {
      return sales.slice(0, 60).map((s) => ({
        id: s.id,
        label: `${s.id} · ${s.client} (${s.date})`,
      }));
    }
    if (linkedEntityType === 'expense') {
      return expenses.slice(0, 60).map((e) => ({
        id: e.id,
        label: `${e.id} · ${e.title} (${e.date})`,
      }));
    }
    if (linkedEntityType === 'task') {
      return tasks.slice(0, 60).map((t) => ({
        id: t.id,
        label: `${t.id} · ${t.title}`,
      }));
    }
    if (linkedEntityType === 'employee') {
      return employees.slice(0, 120).map((emp) => ({
        id: emp.id,
        label: `${emp.empNo} · ${emp.name}`,
      }));
    }
    return [];
  }, [employees, expenses, linkedEntityType, sales, tasks]);

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!selectedFile) {
      setFormError('Please select or drop a file to upload.');
      return;
    }
    if (!r2Configured) {
      setFormError('Document storage service is currently unavailable. Please contact your administrator.');
      return;
    }

    setUploading(true);
    setUploadProgress({ loaded: 0, total: selectedFile.size, percent: 0 });
    try {
      const resolvedGroup = groupName.trim() || 'General Company Vault';
      const saved = await onUploadDocument({
        title: title.trim() || selectedFile.name,
        brand,
        category,
        groupName: resolvedGroup,
        file: selectedFile,
        linkedEntityType,
        linkedEntityId: linkedEntityType === 'general' ? '' : linkedEntityId,
        notes,
        onProgress: (info) => setUploadProgress(info),
      });

      if (saved) {
        setSelectedFile(null);
        setTitle('');
        setLinkedEntityType('general');
        setLinkedEntityId('');
        setNotes('');
        setCollapsedGroups((prev) => ({ ...prev, [resolvedGroup]: false }));
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  };

  const filteredDocuments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((d) => {
      const docGroup = (d.groupName || 'General Company Vault').trim();
      if (filterCategory !== 'ALL' && d.category !== filterCategory) return false;
      if (filterGroup !== 'ALL' && docGroup !== filterGroup) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.fileName.toLowerCase().includes(q) ||
        docGroup.toLowerCase().includes(q) ||
        d.brand.toLowerCase().includes(q) ||
        (d.linkedEntityId || '').toLowerCase().includes(q)
      );
    });
  }, [documents, filterCategory, filterGroup, search]);

  const groupedSections = useMemo(() => {
    const map = new Map<string, DocumentRecord[]>();
    // Include any user-created custom groups (even if currently empty) so folders appear right away
    const q = search.trim().toLowerCase();
    for (const cg of customGroups) {
      const trimmed = cg.trim();
      if (!trimmed) continue;
      if (filterGroup !== 'ALL' && filterGroup !== trimmed) continue;
      if (q && !trimmed.toLowerCase().includes(q)) continue;
      if (!map.has(trimmed)) map.set(trimmed, []);
    }
    for (const d of filteredDocuments) {
      const g = (d.groupName || 'General Company Vault').trim() || 'General Company Vault';
      const list = map.get(g) || [];
      list.push(d);
      map.set(g, list);
    }
    return Array.from(map.entries()).map(([name, items]) => ({
      name,
      items,
      totalSize: items.reduce((s, x) => s + (Number(x.sizeBytes) || 0), 0),
      isCustom: customGroups.includes(name) && !DEFAULT_DOCUMENT_GROUPS.includes(name as typeof DEFAULT_DOCUMENT_GROUPS[number]),
    }));
  }, [customGroups, filterGroup, filteredDocuments, search]);

  const totalBytes = useMemo(
    () => documents.reduce((sum, d) => sum + (Number(d.sizeBytes) || 0), 0),
    [documents]
  );

  const handleGroupMove = async (doc: DocumentRecord, nextGroupRaw: string) => {
    const nextGroup = nextGroupRaw.trim();
    if (!nextGroup || nextGroup === (doc.groupName || 'General Company Vault')) return;
    setMovingDocId(doc.id);
    try {
      await onUpdateDocumentMeta(doc.id, { groupName: nextGroup });
    } finally {
      setMovingDocId(null);
    }
  };

  const renderDocumentActions = (doc: DocumentRecord, visual: ReturnType<typeof getFileVisualKind>) => {
    const downloadHref = `/api/documents/download?id=${encodeURIComponent(doc.id)}`;
    const previewHref = `${downloadHref}&inline=1`;
    return (
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        {visual.previewable && (
          <a
            href={previewHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-brand-300 hover:text-brand-700 text-slate-700 text-xs font-semibold"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Preview</span>
          </a>
        )}
        <a
          href={downloadHref}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 hover:bg-brand-600 hover:text-white text-brand-700 text-xs font-semibold transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download</span>
        </a>
        <button
          type="button"
          onClick={() => onDeleteDocument(doc.id)}
          aria-label={`Delete document ${doc.title}`}
          className="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 hover:bg-red-50 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Document Vault Status Header Card (No storage provider branding exposed) */}
      <div
        className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          r2Configured ? 'bg-white border-red-100' : 'bg-red-50 border-red-200'
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
              r2Configured ? 'bg-red-50 text-brand-600' : 'bg-white text-brand-600 border border-red-200'
            }`}
          >
            {r2Configured ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-brand-600" />
            )}
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {r2Configured
                ? 'Enterprise Document Vault Active'
                : 'Document Storage Service Standby'}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {r2Configured
                ? 'Store, group into folders (e.g. Our Company Registration Documents), and download Photos, PDFs, Excel workbooks, Tax filings, and Vouchers.'
                : 'Cloud file storage is not yet active for this workspace. Contact your system administrator.'}
            </p>
          </div>
        </div>
        <div className="sm:text-right shrink-0 flex sm:block items-center justify-between border-t sm:border-t-0 border-slate-100 pt-2 sm:pt-0">
          <div className="text-xs text-slate-500">Stored Files · Groups</div>
          <div className="text-sm font-mono font-bold tabular-nums text-slate-900">
            {documents.length} files · {formatBytes(totalBytes)}
          </div>
        </div>
      </div>

      {/* Upload Form Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-100 pb-3">
          <div className="flex items-center gap-2">
            <UploadCloud className="w-4 h-4 text-brand-600 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900">
              Upload Documents, Media, Archives, or Financial Files
            </h3>
          </div>
          <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md">
            No file size limit · Direct streaming upload
          </span>
        </div>

        {formError && (
          <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-brand-700 font-medium">
            {formError}
          </div>
        )}

        <form onSubmit={handleUploadSubmit} className="space-y-4">
          {/* Drag-and-drop + File Picker */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) handleFilePicked(dropped);
            }}
            className={`rounded-xl border-2 border-dashed p-3.5 transition-colors ${
              isDragging
                ? 'border-brand-600 bg-red-50/70'
                : 'border-slate-200 bg-slate-50/60 hover:border-brand-300'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 text-brand-600 flex items-center justify-center shrink-0">
                  <UploadCloud className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <label htmlFor="docFile" className="block text-xs font-semibold text-slate-800">
                    Drag &amp; drop any file here, or choose from device (Any size)
                  </label>
                  <p className="text-[11px] text-slate-500">
                    Supports PDF, Photos, Excel, Word, PowerPoint, ZIP/RAR, Videos, Audio, CAD &amp; more.
                  </p>
                </div>
              </div>
              <input
                ref={fileInputRef}
                id="docFile"
                type="file"
                onChange={(e) => handleFilePicked(e.target.files?.[0])}
                className="text-xs text-slate-700 file:mr-2.5 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-brand-600 file:text-white hover:file:bg-brand-700 cursor-pointer max-w-full sm:max-w-[260px]"
              />
            </div>
            {selectedFile && (
              <div className="mt-2.5 pt-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono font-semibold text-slate-800 truncate">
                  Selected: {selectedFile.name}
                </span>
                <span className="font-mono text-emerald-700 font-semibold shrink-0">
                  {formatBytes(selectedFile.size)}
                </span>
              </div>
            )}
            {uploading && uploadProgress && (
              <div className="mt-3 space-y-1.5" role="progressbar" aria-valuenow={uploadProgress.percent} aria-valuemin={0} aria-valuemax={100}>
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-700">
                  <span>
                    Uploading {formatBytes(uploadProgress.loaded)} / {formatBytes(uploadProgress.total)}
                  </span>
                  <span className="font-bold text-brand-700">{uploadProgress.percent}%</span>
                </div>
                <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-brand-600 transition-all duration-150"
                    style={{ width: `${Math.max(4, uploadProgress.percent)}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">

            <div>
              <label htmlFor="docTitle" className="block text-xs font-semibold text-slate-700 mb-1">
                Document Title
              </label>
              <input
                id="docTitle"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Certificate of Incorporation / BR"
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="docGroup" className="block text-xs font-semibold text-slate-700">
                  Document Group / Folder
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setShowNewGroupForm((v) => !v);
                    setGroupFeedback('');
                  }}
                  className="text-[11px] font-semibold text-brand-600 hover:text-brand-700 cursor-pointer"
                >
                  + New Group
                </button>
              </div>
              <div className="relative">
                <FolderPlus className="w-3.5 h-3.5 text-brand-600 absolute left-2.5 top-2.5 pointer-events-none" aria-hidden="true" />
                <select
                  id="docGroup"
                  value={allGroups.includes(groupName) ? groupName : '__custom__'}
                  onChange={(e) => {
                    if (e.target.value === '__custom__') {
                      setShowNewGroupForm(true);
                    } else {
                      setGroupName(e.target.value);
                    }
                  }}
                  className="w-full bg-white border border-slate-300 rounded-lg pl-8 pr-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                >
                  {allGroups.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                  <option value="__custom__">+ Add Custom Document Group...</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="docBrand" className="block text-xs font-semibold text-slate-700 mb-1">
                  Brand / Division
                </label>
                <select
                  id="docBrand"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                >
                  <option value="All Brands">All Brands</option>
                  {allowedBrands.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="docCategory" className="block text-xs font-semibold text-slate-700 mb-1">
                  Category
                </label>
                <select
                  id="docCategory"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                >
                  {DOCUMENT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 items-end">
            <div>
              <label htmlFor="docLinkType" className="block text-xs font-semibold text-slate-700 mb-1">
                Link to Accounting Record (Optional)
              </label>
              <select
                id="docLinkType"
                value={linkedEntityType}
                onChange={(e) => {
                  setLinkedEntityType(
                    e.target.value as 'general' | 'sale' | 'expense' | 'task' | 'employee'
                  );
                  setLinkedEntityId('');
                }}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
              >
                <option value="general">General Company Archive</option>
                <option value="sale">Invoice / Sale / Client Advance</option>
                <option value="expense">Expense / Vendor Bill</option>
                <option value="task">Service Task / Deliverable</option>
                <option value="employee">Employee Record</option>
              </select>
            </div>

            <div>
              <label htmlFor="docLinkId" className="block text-xs font-semibold text-slate-700 mb-1">
                Linked Reference ID
              </label>
              {linkedEntityType === 'general' ? (
                <input
                  id="docLinkId"
                  type="text"
                  disabled
                  value="General Archive"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-400"
                />
              ) : (
                <select
                  id="docLinkId"
                  value={linkedEntityId}
                  onChange={(e) => setLinkedEntityId(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                >
                  <option value="">-- Optional reference --</option>
                  {linkChoices.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end gap-2">
              <div className="flex-1">
                <label htmlFor="docNotes" className="block text-xs font-semibold text-slate-700 mb-1">
                  Notes (Optional)
                </label>
                <input
                  id="docNotes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Voucher ref, remarks..."
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                />
              </div>
              <button
                type="submit"
                disabled={uploading || !selectedFile}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UploadCloud className="w-4 h-4" />
                <span>{uploading ? 'Uploading...' : 'Upload Document'}</span>
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Search, Group Filter & Document Registry */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 shrink-0">
              <FolderArchive className="w-4 h-4 text-brand-600 shrink-0" />
              <h3 className="text-sm font-bold text-slate-900 whitespace-nowrap">
                Document Vault ({filteredDocuments.length})
              </h3>
            </div>
            <div className="flex items-center rounded-lg border border-slate-200 p-0.5 bg-slate-50 lg:hidden">
              <button
                type="button"
                onClick={() => setViewMode('grouped')}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                  viewMode === 'grouped' ? 'bg-brand-600 text-white' : 'text-slate-600'
                }`}
              >
                Folders
              </button>
              <button
                type="button"
                onClick={() => setViewMode('flat')}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                  viewMode === 'flat' ? 'bg-brand-600 text-white' : 'text-slate-600'
                }`}
              >
                All Files
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, group, filename..."
                className="w-full sm:w-52 bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
              />
            </div>

            <select
              aria-label="Filter by document group"
              value={filterGroup}
              onChange={(e) => setFilterGroup(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 font-semibold focus:outline-none focus:border-brand-600 max-w-full"
            >
              <option value="ALL">All Document Groups</option>
              {allGroups.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by document category"
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 font-semibold focus:outline-none focus:border-brand-600"
            >
              <option value="ALL">All Categories</option>
              {DOCUMENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                setShowNewGroupForm((v) => !v);
                setGroupFeedback('');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 hover:bg-brand-600 hover:text-white text-brand-700 text-xs font-semibold transition-colors cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>New Group</span>
            </button>

            <div className="hidden lg:flex items-center rounded-lg border border-slate-200 p-0.5 bg-slate-50">
              <button
                type="button"
                onClick={() => setViewMode('grouped')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                  viewMode === 'grouped' ? 'bg-brand-600 text-white' : 'text-slate-600 hover:text-brand-700'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Grouped</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('flat')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                  viewMode === 'flat' ? 'bg-brand-600 text-white' : 'text-slate-600 hover:text-brand-700'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>Flat List</span>
              </button>
            </div>
          </div>
        </div>

        {(showNewGroupForm || groupFeedback) && (
          <div className="px-4 py-3 bg-red-50/40 border-b border-red-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            {showNewGroupForm ? (
              <form onSubmit={handleCreateCustomGroup} className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1">
                <label htmlFor="newCustomGroupName" className="text-xs font-semibold text-slate-800 shrink-0">
                  Create Document Group:
                </label>
                <input
                  id="newCustomGroupName"
                  type="text"
                  required
                  value={newGroupDraft}
                  onChange={(e) => setNewGroupDraft(e.target.value)}
                  placeholder="e.g. Board Resolutions & Tax Compliance"
                  className="flex-1 max-w-md bg-white border border-red-200 rounded-lg px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Create Folder
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewGroupForm(false)}
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div className="text-xs font-medium text-brand-700">{groupFeedback}</div>
            )}
          </div>
        )}

        {(viewMode === 'grouped' ? groupedSections.length === 0 : filteredDocuments.length === 0) ? (
          <div className="py-12 px-4 text-center text-xs text-slate-400">
            No files found. Create a custom group folder or upload photos, PDFs, Excel workbooks, or company registration documents above.
          </div>
        ) : viewMode === 'grouped' ? (
          <div className="p-4 space-y-4 bg-slate-50/40">
            {groupedSections.map((group) => {
              const collapsed = Boolean(collapsedGroups[group.name]);
              return (
                <div
                  key={group.name}
                  className="bg-white border border-red-100 rounded-xl overflow-hidden shadow-xs"
                >
                  <div className="px-4 py-3 bg-red-50/40 border-b border-red-100 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedGroups((prev) => ({
                          ...prev,
                          [group.name]: !prev[group.name],
                        }))
                      }
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer hover:opacity-85"
                    >
                      {collapsed ? (
                        <ChevronRight className="w-4 h-4 text-brand-600 shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-brand-600 shrink-0" />
                      )}
                      <div className="w-8 h-8 rounded-lg bg-brand-600 text-white flex items-center justify-center shrink-0">
                        <Folder className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                          {group.name}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500">
                          {group.items.length} file{group.items.length === 1 ? '' : 's'} ·{' '}
                          {formatBytes(group.totalSize)}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleUploadIntoGroup(group.name)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-red-200 hover:bg-brand-600 hover:text-white text-brand-700 text-[11px] font-semibold transition-colors cursor-pointer"
                      >
                        <UploadCloud className="w-3 h-3" />
                        <span>Upload Here</span>
                      </button>
                      {group.items.length === 0 && group.isCustom && (
                        <button
                          type="button"
                          onClick={() => handleRemoveEmptyCustomGroup(group.name)}
                          aria-label={`Remove empty group ${group.name}`}
                          className="p-1.5 rounded-md text-slate-400 hover:text-brand-600 hover:bg-white cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <span className="px-2 py-0.5 rounded-md bg-white border border-red-200 text-brand-700 font-mono tabular-nums text-[11px] font-bold">
                        {group.items.length}
                      </span>
                    </div>
                  </div>

                  {!collapsed && group.items.length === 0 && (
                    <div className="px-4 py-5 text-xs text-slate-500 flex items-center justify-between gap-3 bg-white">
                      <span>No documents uploaded to "{group.name}" yet.</span>
                      <button
                        type="button"
                        onClick={() => handleUploadIntoGroup(group.name)}
                        className="text-xs font-semibold text-brand-600 hover:underline cursor-pointer shrink-0"
                      >
                        Select file to upload
                      </button>
                    </div>
                  )}

                  {!collapsed && group.items.length > 0 && (
                    <div className="divide-y divide-slate-100">
                      {group.items.map((doc) => {
                        const visual = getFileVisualKind(doc.mimeType, doc.fileName);
                        const Icon = visual.icon;
                        const currentGroup = (doc.groupName || 'General Company Vault').trim();
                        return (
                          <div
                            key={doc.id}
                            className="p-3.5 sm:px-4 hover:bg-red-50/15 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-lg bg-red-50 border border-red-100 text-brand-600 flex items-center justify-center shrink-0">
                                <Icon className="w-4 h-4" />
                              </div>
                              <div className="min-w-0 space-y-0.5">
                                <div className="font-semibold text-xs sm:text-sm text-slate-900 break-words">
                                  {doc.title}
                                </div>
                                <div className="text-[11px] font-mono text-slate-500 break-all">
                                  {doc.fileName} · {visual.label} · {formatBytes(doc.sizeBytes)}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 pt-0.5">
                                  <span className="font-semibold text-slate-700">{doc.brand}</span>
                                  <span className="text-brand-700 font-medium">{doc.category}</span>
                                  {doc.linkedEntityId && (
                                    <span className="font-mono text-slate-600">
                                      Ref: {doc.linkedEntityId}
                                    </span>
                                  )}
                                  <span className="font-mono text-slate-400">
                                    {doc.uploadedBy} · {doc.uploadedAt.slice(0, 10)}
                                  </span>
                                </div>
                                {doc.notes && (
                                  <div className="text-[11px] text-slate-500 italic">{doc.notes}</div>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
                              <div className="flex items-center gap-1.5">
                                <label htmlFor={`move-group-${doc.id}`} className="sr-only">
                                  Move to folder group
                                </label>
                                <select
                                  id={`move-group-${doc.id}`}
                                  disabled={movingDocId === doc.id}
                                  value={currentGroup}
                                  onChange={(e) => void handleGroupMove(doc, e.target.value)}
                                  className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 focus:outline-none focus:border-brand-600 max-w-full"
                                >
                                  {allGroups.map((g) => (
                                    <option key={g} value={g}>
                                      Folder: {g}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              {renderDocumentActions(doc, visual)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[780px]">
              <thead className="bg-red-50/40 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 font-semibold">Document / File</th>
                  <th className="py-3 px-4 font-semibold">Folder Group</th>
                  <th className="py-3 px-4 font-semibold">Brand &amp; Category</th>
                  <th className="py-3 px-4 font-semibold text-right">Size</th>
                  <th className="py-3 px-4 font-semibold">Uploaded</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDocuments.map((doc) => {
                  const visual = getFileVisualKind(doc.mimeType, doc.fileName);
                  const Icon = visual.icon;
                  const currentGroup = (doc.groupName || 'General Company Vault').trim();

                  return (
                    <tr key={doc.id} className="hover:bg-red-50/20">
                      <td className="py-3 px-4">
                        <div className="flex items-start gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-red-50 border border-red-100 text-brand-600 flex items-center justify-center shrink-0">
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate max-w-[220px]">
                              {doc.title}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 truncate max-w-[220px]">
                              {doc.fileName} · {visual.label}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Folder group for ${doc.title}`}
                          disabled={movingDocId === doc.id}
                          value={currentGroup}
                          onChange={(e) => void handleGroupMove(doc, e.target.value)}
                          className="bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-[11px] font-semibold text-slate-800 max-w-[210px]"
                        >
                          {allGroups.map((g) => (
                            <option key={g} value={g}>
                              {g}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{doc.brand}</div>
                        <div className="text-[11px] text-brand-700">{doc.category}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatBytes(doc.sizeBytes)}
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-500">
                        <div>{doc.uploadedBy}</div>
                        <div className="font-mono text-slate-400">
                          {doc.uploadedAt.slice(0, 16).replace('T', ' ')}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {renderDocumentActions(doc, visual)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
