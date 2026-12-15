import { useRef, useState } from 'react';
import {
  Box,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  File,
  Image as ImageIcon,
  Loader2,
  Lock,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_PROJECT_SECTIONS,
  type ProjectFileAttachment,
  type ProjectSection,
  type ProjectSectionKey,
  type ProjectStatus,
  type ReviewStatus,
} from '@/types';
import { resolveStorageUrl, uploadImage } from '@/lib/supabase';
import { REVIEW_STATUS_META, STATUS_META } from '@/lib/projectMeta';
import { StorageImage } from '@/components/StorageImage';
import { ModelViewer3D } from '@/components/ModelViewer3D';

export function ProjectStatusBadge({ status }: { status?: ProjectStatus }) {
  const s: ProjectStatus = status ?? 'in_progress';
  const meta = STATUS_META[s] ?? STATUS_META.in_progress;
  return (
    <span className={`status-badge ${meta.tone}`}>
      {s === 'completed' ? (
        <CheckCircle2 size={11} />
      ) : s === 'idea' ? (
        <Sparkles size={11} />
      ) : (
        <Clock size={11} />
      )}
      {meta.label}
    </span>
  );
}

export function ReviewStatusBadge({ status }: { status: ReviewStatus }) {
  const meta = REVIEW_STATUS_META[status] ?? REVIEW_STATUS_META.submitted;
  return <span className={`status-badge ${meta.tone}`}>{meta.label}</span>;
}

export function TagInput({
  tags,
  onChange,
  placeholder = 'Add tags (press Enter or comma)...',
}: {
  tags: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState('');

  const addTag = (raw: string) => {
    const clean = raw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (clean.length === 0) return;
    const next = Array.from(new Set([...tags, ...clean]));
    onChange(next);
    setDraft('');
  };

  return (
    <div className="tag-input-wrap">
      {tags.length > 0 && (
        <div className="tag-chips-row">
          {tags.map((tag) => (
            <span className="tag-chip" key={tag}>
              #{tag}
              <button
                type="button"
                onClick={() => onChange(tags.filter((t) => t !== tag))}
                aria-label={`Remove tag ${tag}`}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="tag-input-row">
        <input
          type="text"
          value={draft}
          onChange={(e) => {
            const val = e.target.value;
            if (val.includes(',')) {
              addTag(val);
            } else {
              setDraft(val);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addTag(draft);
            }
          }}
          onBlur={() => {
            if (draft.trim()) addTag(draft);
          }}
          placeholder={placeholder}
        />
        <button
          type="button"
          className="outline-button compact"
          onClick={() => addTag(draft)}
          disabled={!draft.trim()}
        >
          <Plus size={14} /> Add
        </button>
      </div>
    </div>
  );
}

export function ProjectSectionsEditor({
  sections,
  onChange,
  requiredKeys = [],
}: {
  sections: ProjectSection[];
  onChange: (next: ProjectSection[]) => void;
  requiredKeys?: ProjectSectionKey[];
}) {
  const reqSet = new Set<string>(requiredKeys);

  const toggleSection = (id: string) => {
    onChange(
      sections.map((s) => {
        if (s.id !== id) return s;
        if (s.key !== 'custom' && reqSet.has(s.key)) return s;
        return { ...s, enabled: !s.enabled };
      }),
    );
  };

  const updateSection = (id: string, patch: Partial<ProjectSection>) => {
    onChange(sections.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const moveSection = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= sections.length) return;
    const next = [...sections];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  const addCustomSection = () => {
    const id = `sec-custom-${Date.now().toString(36)}`;
    onChange([
      ...sections,
      {
        id,
        key: 'custom',
        title: 'Custom Section',
        content: '',
        enabled: true,
      },
    ]);
  };

  const removeCustomSection = (id: string) => {
    onChange(sections.filter((s) => s.id !== id));
  };

  return (
    <div className="sections-editor">
      <div className="sections-toggle-bar">
        <span className="sections-toggle-label">CUSTOMIZE SECTIONS</span>
        <div className="sections-pills">
          {sections.map((sec) => {
            const isRequired = sec.key !== 'custom' && reqSet.has(sec.key);
            return (
              <button
                type="button"
                key={sec.id}
                className={`section-toggle-pill${sec.enabled ? ' active' : ''}${isRequired ? ' required' : ''}`}
                onClick={() => toggleSection(sec.id)}
                title={
                  isRequired
                    ? 'Required by the linked assignment'
                    : sec.enabled
                      ? 'Click to hide this section'
                      : 'Click to include this section'
                }
              >
                {isRequired && <Lock size={11} />}
                {sec.title}
              </button>
            );
          })}
          <button type="button" className="section-toggle-pill add-custom" onClick={addCustomSection}>
            <Plus size={12} /> Custom Section
          </button>
        </div>
      </div>

      <div className="sections-list">
        {sections.map((sec, idx) => {
          if (!sec.enabled) return null;
          const isRequired = sec.key !== 'custom' && reqSet.has(sec.key);
          const def = DEFAULT_PROJECT_SECTIONS.find((d) => d.key === sec.key);
          return (
            <div className="section-editor-card" key={sec.id}>
              <div className="section-editor-head">
                <div className="section-editor-title-wrap">
                  <input
                    className="section-title-input"
                    value={sec.title}
                    onChange={(e) => updateSection(sec.id, { title: e.target.value })}
                    placeholder="Section heading..."
                  />
                  {isRequired && (
                    <span className="required-pill">
                      <Lock size={10} /> Required
                    </span>
                  )}
                </div>
                <div className="block-buttons">
                  <button
                    type="button"
                    onClick={() => moveSection(idx, -1)}
                    disabled={idx === 0}
                    title="Move up"
                  >
                    <ChevronDown size={14} className="rotate-180" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveSection(idx, 1)}
                    disabled={idx === sections.length - 1}
                    title="Move down"
                  >
                    <ChevronDown size={14} />
                  </button>
                  {sec.key === 'custom' ? (
                    <button
                      type="button"
                      className="block-remove"
                      onClick={() => removeCustomSection(sec.id)}
                      title="Delete custom section"
                    >
                      <Trash2 size={14} />
                    </button>
                  ) : !isRequired ? (
                    <button
                      type="button"
                      className="block-remove"
                      onClick={() => toggleSection(sec.id)}
                      title="Hide section"
                    >
                      <X size={14} />
                    </button>
                  ) : null}
                </div>
              </div>
              <textarea
                value={sec.content}
                onChange={(e) => updateSection(sec.id, { content: e.target.value })}
                rows={3}
                placeholder={def?.placeholder ?? 'Write notes for this section...'}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

const THREE_D_EXTS = new Set(['stl', 'obj', 'glb', 'gltf']);
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg']);

function detectFileKind(file: File): ProjectFileAttachment['kind'] {
  const ext = (file.name.split('.').pop() ?? '').toLowerCase();
  if (THREE_D_EXTS.has(ext)) return '3d';
  if (IMAGE_EXTS.has(ext) || file.type.startsWith('image/')) return 'image';
  return 'file';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ProjectFilesManager({
  files,
  onChange,
  projectId,
  userId,
  readOnly = false,
}: {
  files: ProjectFileAttachment[];
  onChange?: (next: ProjectFileAttachment[]) => void;
  projectId: string;
  userId: string;
  readOnly?: boolean;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(() => {
    const first3d = files.find((f) => f.kind === '3d');
    return first3d ? first3d.id : null;
  });

  const handleUpload = async (fileList: FileList | null) => {
    if (!fileList || !onChange) return;
    setUploading(true);
    const added: ProjectFileAttachment[] = [];
    for (const file of Array.from(fileList)) {
      const url = await uploadImage(file, { scope: 'projects', itemId: projectId, userId });
      if (url) {
        added.push({
          id: `file-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          url,
          mime_type: file.type || 'application/octet-stream',
          size_bytes: file.size,
          kind: detectFileKind(file),
        });
      }
    }
    setUploading(false);
    if (added.length > 0) {
      const next = [...files, ...added];
      onChange(next);
      const first3d = added.find((f) => f.kind === '3d');
      if (first3d) setPreviewId(first3d.id);
    }
  };

  const handleDownload = async (file: ProjectFileAttachment) => {
    const url = await resolveStorageUrl(file.url);
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  return (
    <div className="project-files-panel">
      {!readOnly && (
        <div className="project-files-upload-row">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".stl,.obj,.glb,.gltf,image/*,.pdf,.zip,.csv,.txt,.md,.json,.py,.ino,.c,.cpp"
            style={{ display: 'none' }}
            onChange={(e) => {
              void handleUpload(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            className="outline-button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
          >
            {uploading ? (
              <>
                <Loader2 size={15} className="spin" /> Uploading...
              </>
            ) : (
              <>
                <Upload size={15} /> Attach 3D Models, Images, or Files
              </>
            )}
          </button>
          <span className="files-hint">
            Supports interactive 3D preview for <code>.stl</code>, <code>.obj</code>, <code>.glb</code>, <code>.gltf</code>
          </span>
        </div>
      )}

      {files.length > 0 && (
        <div className="attached-files-list">
          {files.map((f) => (
            <div className="attached-file-item" key={f.id}>
              <div className="attached-file-row">
                <div className="attached-file-meta">
                  {f.kind === '3d' ? (
                    <Box size={16} />
                  ) : f.kind === 'image' ? (
                    <ImageIcon size={16} />
                  ) : (
                    <File size={16} />
                  )}
                  <strong>{f.name}</strong>
                  <span className="file-kind-pill">
                    {f.kind === '3d' ? '3D Model' : f.kind === 'image' ? 'Image' : 'File'}
                  </span>
                  <small>{formatBytes(f.size_bytes)}</small>
                </div>
                <div className="attached-file-actions">
                  {f.kind === '3d' && (
                    <button
                      type="button"
                      className="outline-button compact"
                      onClick={() => setPreviewId(previewId === f.id ? null : f.id)}
                    >
                      <Box size={13} /> {previewId === f.id ? 'Hide 3D' : 'View 3D'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="outline-button compact"
                    onClick={() => void handleDownload(f)}
                  >
                    <Download size={13} /> Download
                  </button>
                  {!readOnly && onChange && (
                    <button
                      type="button"
                      className="doc-delete-btn"
                      onClick={() => onChange(files.filter((x) => x.id !== f.id))}
                      aria-label={`Remove ${f.name}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>

              {f.kind === 'image' && (
                <StorageImage src={f.url} alt={f.name} className="attached-image-preview" loading="lazy" />
              )}

              {f.kind === '3d' && previewId === f.id && (
                <ModelViewer3D src={f.url} fileName={f.name} />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
