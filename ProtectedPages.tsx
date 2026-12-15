import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  CircleDot,
  Clock,
  Code2,
  Compass,
  FileText,
  Filter,
  FlaskConical,
  Github,
  Globe2,
  GraduationCap,
  Heart,
  Image as ImageIcon,
  Layers3,
  ListChecks,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Monitor,
  Package,
  Palette,
  PenLine,
  Plus,
  Search,
  Send,
  Settings,
  Shield,
  Sparkles,
  Terminal,
  Trash2,
  Type,
  UserCircle,
  Users,
  Video,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  PROJECT_CATEGORIES,
  type AssignmentSubmission,
  type DocBlock,
  type DocPage,
  type Post,
  type Profile,
  type ProjectEntry,
  type ProjectFileAttachment,
  type ProjectSection,
  type ProjectSectionKey,
  type ProjectStatus,
  type ReviewStatus,
  type SignInEntry,
  type UserAbout,
  type Visibility,
} from '@/types';
import { useAuth } from '@/context/AuthContext';
import { StorageImage } from '@/components/StorageImage';
import { supabase, supabaseReady, uploadImage } from '@/lib/supabase';
import { formatRemainingTime } from '@/lib/security';
import {
  fetchMyAssignments,
  fetchMyCommunities,
  fetchSubmissionsForProject,
  reviewSubmission,
  submitProjectToAssignment,
  type MyAssignment,
  type MyCommunity,
} from '@/lib/communityService';
import { STATUS_META, buildProjectSections } from '@/lib/projectMeta';
import {
  ProjectFilesManager,
  ProjectSectionsEditor,
  ProjectStatusBadge,
  ReviewStatusBadge,
  TagInput,
} from '@/components/ProjectHelpers';
import {
  SUPER_ADMIN_EMAIL,
  createLocalDoc,
  createLocalPost,
  createLocalProject,
  deleteLocalDoc,
  deleteLocalPost,
  deleteLocalProject,
  getLocalAbout,
  getLocalAllProfiles,
  getLocalDocBySlug,
  getLocalExploreDocs,
  getLocalExplorePosts,
  getLocalExploreProjects,
  getLocalLikedPostIds,
  getLocalMyDocs,
  getLocalMyPosts,
  getLocalMyProjects,
  getLocalProjectBySlug,
  getLocalReadableDocs,
  getLocalReadablePosts,
  getLocalReadableProjects,
  getLocalSuperAdminData,
  saveLocalAbout,
  toggleLocalPostLike,
  updateLocalDoc,
  updateLocalPost,
  updateLocalProfile,
  updateLocalProject,
} from '@/lib/localStore';

type Icon = typeof BookOpen;

const iconMap: Record<string, Icon> = {
  FileText,
  ListChecks,
  Settings,
  BookOpen,
  Code2,
  FlaskConical,
  Palette,
  Zap,
  GraduationCap,
  Terminal,
  Monitor,
  Layers3,
  Wrench,
  Package,
  PenLine,
};

const colorMap: Record<string, string> = {
  mint: 'mint',
  blue: 'blue',
  gold: 'gold',
  coral: 'coral',
  forest: 'forest',
};

function slugify(text: string): string {
  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'untitled';
}

function newItemId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function PageIntro({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return (
    <div className="page-intro">
      <p className="eyebrow">
        <span className="eyebrow-dot" />
        {eyebrow}
      </p>
      <h1>{title}</h1>
      <p className="lead">{description}</p>
    </div>
  );
}

// ---------- Shared Visibility & Author Components ----------

export function VisibilityBadge({ visibility }: { visibility: Visibility }) {
  const label = visibility === 'public' ? 'Public' : visibility === 'community' ? 'Community' : 'Private';
  const title =
    visibility === 'public'
      ? 'Public: visible to all logged-in members'
      : visibility === 'community'
        ? 'Community: visible to members of the selected community'
        : 'Private: visible only to you';
  return (
    <span className={`vis-badge ${visibility}`} title={title}>
      {visibility === 'public' ? (
        <Globe2 size={12} />
      ) : visibility === 'community' ? (
        <Users size={12} />
      ) : (
        <Lock size={12} />
      )}
      {label}
    </span>
  );
}

export function AuthorBadge({
  author,
  fallbackName = 'Member',
}: {
  author?: Pick<Profile, 'id' | 'display_name' | 'avatar_url'>;
  fallbackName?: string;
}) {
  const name = author?.display_name || fallbackName;
  return (
    <span className="author-chip">
      {author?.avatar_url ? (
        <StorageImage src={author.avatar_url} className="author-chip-avatar" />
      ) : (
        <span className="author-chip-initial">{name.charAt(0).toUpperCase()}</span>
      )}
      <span>{name}</span>
    </span>
  );
}

function getQueryParam(key: string): string | null {
  if (typeof window === 'undefined') return null;
  const direct = new URLSearchParams(window.location.search).get(key);
  if (direct) return direct;
  const hashQ = window.location.hash.split('?')[1];
  return hashQ ? new URLSearchParams(hashQ).get(key) : null;
}

function VisibilityToggle({
  value,
  onChange,
  communityId,
  onCommunityChange,
  onNavigate,
}: {
  value: Visibility;
  onChange: (next: Visibility) => void;
  communityId?: string | null;
  onCommunityChange?: (id: string | null) => void;
  onNavigate?: (path: string) => void;
}) {
  const { user } = useAuth();
  const [confirmingPublic, setConfirmingPublic] = useState(false);
  const [myCommunities, setMyCommunities] = useState<MyCommunity[]>([]);

  useEffect(() => {
    if (!user) return;
    void fetchMyCommunities(user.id).then((list) => {
      setMyCommunities(list);
      if (value === 'community' && !communityId && list.length > 0) {
        onCommunityChange?.(list[0].id);
      }
    });
  }, [user, value, communityId, onCommunityChange]);

  const handleSelect = (next: Visibility) => {
    if (next === value) return;
    if (next === 'public' && value !== 'public') {
      setConfirmingPublic(true);
      return;
    }
    setConfirmingPublic(false);
    onChange(next);
    if (next === 'community' && !communityId && myCommunities.length > 0) {
      onCommunityChange?.(myCommunities[0].id);
    }
  };

  return (
    <div className="vis-control">
      <div className="vis-control-header">
        <span className="vis-control-label">VISIBILITY</span>
        <div className="vis-segmented" role="group" aria-label="Content visibility">
          <button
            type="button"
            className={value === 'private' ? 'vis-seg-btn active private' : 'vis-seg-btn'}
            aria-pressed={value === 'private'}
            onClick={() => handleSelect('private')}
          >
            <Lock size={14} /> Private
          </button>
          <button
            type="button"
            className={value === 'community' ? 'vis-seg-btn active community' : 'vis-seg-btn'}
            aria-pressed={value === 'community'}
            onClick={() => handleSelect('community')}
          >
            <Users size={14} /> Community
          </button>
          <button
            type="button"
            className={value === 'public' ? 'vis-seg-btn active public' : 'vis-seg-btn'}
            aria-pressed={value === 'public'}
            onClick={() => handleSelect('public')}
          >
            <Globe2 size={14} /> Public
          </button>
        </div>
      </div>

      {value === 'community' && onCommunityChange && (
        <div className="vis-community-picker">
          {myCommunities.length > 0 ? (
            <label className="composer-label" style={{ margin: 0 }}>
              <span>Share with Community</span>
              <select
                value={communityId ?? ''}
                onChange={(e) => onCommunityChange(e.target.value || null)}
              >
                <option value="">Select a community...</option>
                {myCommunities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.category})
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="vis-no-community">
              <span>
                You aren&apos;t in any community yet. Keep this Private, publish to Public, or join/create a community first.
              </span>
              {onNavigate && (
                <button
                  type="button"
                  className="outline-button compact"
                  onClick={() => onNavigate('/communities')}
                >
                  <Users size={13} /> Browse Communities
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <p className="vis-explanation">
        {value === 'private'
          ? 'Private (default): Only you can see this item and its uploaded files.'
          : value === 'community'
            ? 'Community: Shared only with members of the selected class, club, or group.'
            : 'Public: All logged-in members can read this item, view its files, and find it in Explore and search.'}
      </p>

      {confirmingPublic && (
        <div className="vis-warning-box" role="alertdialog" aria-label="Confirm switching to Public">
          <div className="vis-warning-head">
            <AlertTriangle size={16} />
            <strong>Switch to Public?</strong>
          </div>
          <p>
            Making this Public allows every logged-in member on Druk Lab to see it (and any files attached to it) in Explore and search results.
          </p>
          <div className="vis-warning-actions">
            <button
              type="button"
              className="outline-button"
              onClick={() => setConfirmingPublic(false)}
            >
              Keep Current
            </button>
            <button
              type="button"
              className="dark-button compact"
              onClick={() => {
                setConfirmingPublic(false);
                onChange('public');
              }}
            >
              <Globe2 size={14} /> Confirm Public
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Helper to fetch profile map in Supabase mode
async function fetchProfilesMap(authorIds: string[]): Promise<Map<string, Profile>> {
  const unique = Array.from(new Set(authorIds.filter(Boolean)));
  const map = new Map<string, Profile>();
  if (unique.length === 0) return map;
  const { data } = await supabase
    .from('profiles')
    .select('id, display_name, avatar_url, bio, created_at')
    .in('id', unique);
  for (const row of (data as Profile[]) ?? []) {
    map.set(row.id, row);
  }
  return map;
}

// ---------- Explore Page (All Public Content from Everyone) ----------

type ExploreType = 'all' | 'docs' | 'projects' | 'posts';

export function ExplorePage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user, isSuperAdmin } = useAuth();
  const [docs, setDocs] = useState<DocPage[]>([]);
  const [projects, setProjects] = useState<ProjectEntry[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [authors, setAuthors] = useState<Profile[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  const initialParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const initialTypeParam = initialParams?.get('type');
  const [typeFilter, setTypeFilter] = useState<ExploreType>(
    initialTypeParam === 'docs' || initialTypeParam === 'projects' || initialTypeParam === 'posts'
      ? initialTypeParam
      : 'all',
  );
  const [authorFilter, setAuthorFilter] = useState<string>('all');
  const [query, setQuery] = useState('');

  const loadExplore = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    if (!supabaseReady) {
      const pubDocs = getLocalExploreDocs();
      const pubProjects = getLocalExploreProjects();
      const pubPosts = getLocalExplorePosts();
      setDocs(pubDocs);
      setProjects(pubProjects);
      setPosts(pubPosts);
      setLikedIds(getLocalLikedPostIds());

      const authorIds = new Set([
        ...pubDocs.map((d) => d.author_id),
        ...pubProjects.map((p) => p.author_id),
        ...pubPosts.map((p) => p.author_id),
      ]);
      setAuthors(getLocalAllProfiles().filter((p) => authorIds.has(p.id)));
      setLoading(false);
      return;
    }

    const [docsRes, projRes, postsRes, likesRes] = await Promise.all([
      supabase
        .from('docs')
        .select('id, author_id, title, slug, description, content, blocks, icon_name, color, visibility, created_at, updated_at')
        .eq('visibility', 'public')
        .order('updated_at', { ascending: false }),
      supabase
        .from('projects')
        .select('*')
        .eq('visibility', 'public')
        .order('updated_at', { ascending: false }),
      supabase
        .from('posts')
        .select('id, author_id, title, content, category, image_url, likes, visibility, created_at, updated_at')
        .eq('visibility', 'public')
        .order('created_at', { ascending: false }),
      supabase.from('post_likes').select('post_id').eq('user_id', user.id),
    ]);

    const rawDocs = (docsRes.data as DocPage[]) ?? [];
    const rawProjs = (projRes.data as ProjectEntry[]) ?? [];
    const rawPosts = (postsRes.data as Post[]) ?? [];

    const allAuthorIds = [
      ...rawDocs.map((d) => d.author_id),
      ...rawProjs.map((p) => p.author_id),
      ...rawPosts.map((p) => p.author_id),
    ];
    const profMap = await fetchProfilesMap(allAuthorIds);

    setDocs(rawDocs.map((d) => ({ ...d, author: profMap.get(d.author_id) })));
    setProjects(rawProjs.map((p) => ({ ...p, author: profMap.get(p.author_id) })));
    setPosts(rawPosts.map((p) => ({ ...p, author: profMap.get(p.author_id) })));
    setAuthors(Array.from(profMap.values()));
    setLikedIds(new Set((likesRes.data ?? []).map((r: { post_id: string }) => r.post_id)));
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void loadExplore();
  }, [loadExplore]);

  const q = query.trim().toLowerCase();

  const filteredDocs = useMemo(
    () =>
      (typeFilter === 'all' || typeFilter === 'docs' ? docs : []).filter((d) => {
        if (authorFilter !== 'all' && d.author_id !== authorFilter) return false;
        if (!q) return true;
        return (
          d.title.toLowerCase().includes(q) ||
          d.description.toLowerCase().includes(q) ||
          d.content.toLowerCase().includes(q) ||
          (d.author?.display_name ?? '').toLowerCase().includes(q)
        );
      }),
    [docs, typeFilter, authorFilter, q],
  );

  const filteredProjects = useMemo(
    () =>
      (typeFilter === 'all' || typeFilter === 'projects' ? projects : []).filter((p) => {
        if (authorFilter !== 'all' && p.author_id !== authorFilter) return false;
        if (!q) return true;
        const allTags = [...(p.tags ?? []), ...(p.tech ?? [])];
        return (
          p.title.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.content.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          allTags.some((t) => t.toLowerCase().includes(q)) ||
          (p.author?.display_name ?? '').toLowerCase().includes(q)
        );
      }),
    [projects, typeFilter, authorFilter, q],
  );

  const filteredPosts = useMemo(
    () =>
      (typeFilter === 'all' || typeFilter === 'posts' ? posts : []).filter((p) => {
        if (authorFilter !== 'all' && p.author_id !== authorFilter) return false;
        if (!q) return true;
        return (
          p.title.toLowerCase().includes(q) ||
          p.content.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.author?.display_name ?? '').toLowerCase().includes(q)
        );
      }),
    [posts, typeFilter, authorFilter, q],
  );

  if (!user) return null;

  const toggleLike = async (id: string) => {
    if (!supabaseReady) {
      const res = toggleLocalPostLike(id);
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (res.liked) next.add(id);
        else next.delete(id);
        return next;
      });
      setPosts((prev) => prev.map((p) => (p.id === id ? { ...p, likes: res.likes } : p)));
      return;
    }
    const { data, error } = await supabase.rpc('toggle_post_like', { p_post_id: id });
    if (!error && Array.isArray(data) && data[0]) {
      const row = data[0] as { liked: boolean; likes: number };
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (row.liked) next.add(id);
        else next.delete(id);
        return next;
      });
      setPosts((prev) => prev.map((p) => (p.id === id ? { ...p, likes: row.likes } : p)));
    }
  };

  const moderateRemove = async (kind: 'docs' | 'projects' | 'posts', id: string) => {
    if (!isSuperAdmin) return;
    if (!window.confirm('Remove this public item for moderation? This cannot be undone.')) return;
    if (!supabaseReady) {
      if (kind === 'docs') deleteLocalDoc(id);
      if (kind === 'projects') deleteLocalProject(id);
      if (kind === 'posts') deleteLocalPost(id);
      if (kind === 'docs') setDocs((prev) => prev.filter((x) => x.id !== id));
      if (kind === 'projects') setProjects((prev) => prev.filter((x) => x.id !== id));
      if (kind === 'posts') setPosts((prev) => prev.filter((x) => x.id !== id));
      return;
    }
    const { error } = await supabase.from(kind).delete().eq('id', id);
    if (!error) {
      if (kind === 'docs') setDocs((prev) => prev.filter((x) => x.id !== id));
      if (kind === 'projects') setProjects((prev) => prev.filter((x) => x.id !== id));
      if (kind === 'posts') setPosts((prev) => prev.filter((x) => x.id !== id));
    }
  };

  const totalCount = filteredDocs.length + filteredProjects.length + filteredPosts.length;

  return (
    <div className="page-wrap">
      <PageIntro
        eyebrow="PUBLIC EXPLORE"
        title="Explore Projects & Learning"
        description="Browse and search Public docs, projects, and learning updates shared by members across Druk Lab."
      />

      <div className="explore-toolbar">
        <div className="explore-search-box">
          <Search size={17} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search public docs, projects, posts, or authors..."
            aria-label="Search public content"
          />
        </div>

        <div className="explore-filters">
          <div className="explore-type-tabs" role="tablist" aria-label="Filter by content type">
            {(
              [
                ['all', 'All'],
                ['docs', 'Docs'],
                ['projects', 'Projects'],
                ['posts', 'Posts'],
              ] as [ExploreType, string][]
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                role="tab"
                aria-selected={typeFilter === val}
                className={typeFilter === val ? 'filter-tab active' : 'filter-tab'}
                onClick={() => setTypeFilter(val)}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="author-filter-select">
            <Filter size={14} />
            <select
              value={authorFilter}
              onChange={(e) => setAuthorFilter(e.target.value)}
              aria-label="Filter by author"
            >
              <option value="all">All authors</option>
              {authors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.display_name || 'Member'}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {loading && (
        <div className="feed-empty">
          <Loader2 size={28} className="spin" />
          <p>Loading public content...</p>
        </div>
      )}

      {!loading && totalCount === 0 && (
        <div className="feed-empty">
          <Compass size={32} />
          <p>No matching public items found. Try adjusting your search or filters.</p>
        </div>
      )}

      {!loading && filteredDocs.length > 0 && (
        <section className="explore-section">
          <div className="explore-section-head">
            <h2>Public Docs ({filteredDocs.length})</h2>
          </div>
          <div className="doc-list">
            {filteredDocs.map((doc) => {
              const IconComp = iconMap[doc.icon_name] ?? FileText;
              const canModerate = isSuperAdmin && doc.author_id !== user.id;
              return (
                <div className="doc-card-wrapper" key={doc.id}>
                  <button type="button" className="doc-card" onClick={() => onNavigate(`/docs/${doc.slug}`)}>
                    <div className={`doc-icon ${colorMap[doc.color] ?? 'gold'}`}>
                      <IconComp size={24} />
                    </div>
                    <div className="doc-card-body">
                      <div className="card-badges-row">
                        <VisibilityBadge visibility={doc.visibility} />
                        <AuthorBadge author={doc.author} />
                      </div>
                      <h2>{doc.title}</h2>
                      <p>{doc.description || doc.content.slice(0, 140) || 'No description'}</p>
                      <span className="doc-link">
                        Read doc <ArrowUpRight size={15} />
                      </span>
                    </div>
                  </button>
                  {canModerate && (
                    <div className="doc-card-actions" style={{ opacity: 1 }}>
                      <button
                        type="button"
                        className="doc-delete-btn"
                        onClick={() => moderateRemove('docs', doc.id)}
                        title="Remove abusive content (Super-Admin)"
                      >
                        <Trash2 size={14} /> Remove
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {!loading && filteredProjects.length > 0 && (
        <section className="explore-section">
          <div className="explore-section-head">
            <h2>Public Projects ({filteredProjects.length})</h2>
          </div>
          <div className="project-grid">
            {filteredProjects.map((project) => {
              const ProjectIcon = iconMap[project.icon_name] ?? Layers3;
              const canModerate = isSuperAdmin && project.author_id !== user.id;
              return (
                <div className="doc-card-wrapper" key={project.id}>
                  <button
                    type="button"
                    className="project-card"
                    onClick={() => onNavigate(`/projects/${project.slug}`)}
                  >
                    <div className={`project-art ${colorMap[project.color] ?? 'blue'}`}>
                      <ProjectIcon size={34} />
                      <span>{project.category}</span>
                      <ArrowUpRight size={19} />
                    </div>
                    <div className="project-card-body">
                      <div className="card-badges-row">
                        <VisibilityBadge visibility={project.visibility} />
                        <ProjectStatusBadge status={project.status} />
                        <AuthorBadge author={project.author} />
                      </div>
                      <div className="project-title">
                        <h3>{project.title}</h3>
                      </div>
                      <p>{project.description || project.content.slice(0, 140)}</p>
                      <div className="tech-list">
                        {Array.from(new Set([...(project.tags ?? []), ...(project.tech ?? [])])).map((tag) => (
                          <span key={tag}>{tag}</span>
                        ))}
                      </div>
                    </div>
                  </button>
                  {canModerate && (
                    <div className="doc-card-actions" style={{ opacity: 1 }}>
                      <button
                        type="button"
                        className="doc-delete-btn"
                        onClick={() => moderateRemove('projects', project.id)}
                      >
                        <Trash2 size={14} /> Remove
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {!loading && filteredPosts.length > 0 && (
        <section className="explore-section">
          <div className="explore-section-head">
            <h2>Public Feed Updates ({filteredPosts.length})</h2>
          </div>
          <div className="feed-list">
            {filteredPosts.map((post) => {
              const authorName = post.author?.display_name || 'Member';
              const canModerate = isSuperAdmin && post.author_id !== user.id;
              return (
                <article className="feed-card" key={post.id}>
                  <div className="feed-card-head">
                    {post.author?.avatar_url ? (
                      <StorageImage src={post.author.avatar_url} className="feed-avatar-img" />
                    ) : (
                      <div className="feed-avatar">{authorName.charAt(0).toUpperCase()}</div>
                    )}
                    <div className="feed-meta">
                      <strong>{authorName}</strong>
                      <span className="feed-time">
                        <CircleDot size={10} /> {timeAgo(post.created_at)}
                      </span>
                    </div>
                    <VisibilityBadge visibility={post.visibility} />
                    <span className={`feed-category ${post.category.toLowerCase()}`}>{post.category}</span>
                    {canModerate && (
                      <button
                        type="button"
                        className="feed-delete"
                        onClick={() => moderateRemove('posts', post.id)}
                        title="Remove abusive post (Super-Admin)"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                  {post.title && <h3 className="feed-post-title">{post.title}</h3>}
                  <p className="feed-content">{post.content}</p>
                  {post.image_url && <StorageImage className="feed-image" src={post.image_url} loading="lazy" />}
                  <div className="feed-actions">
                    <button
                      type="button"
                      className={likedIds.has(post.id) ? 'feed-like liked' : 'feed-like'}
                      onClick={() => toggleLike(post.id)}
                    >
                      <Heart size={16} fill={likedIds.has(post.id) ? 'currentColor' : 'none'} /> {post.likes}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

// ---------- Documentation Pages (My Docs + Owner CRUD) ----------

export function DocsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user } = useAuth();
  const [docPages, setDocPages] = useState<DocPage[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    if (!supabaseReady) {
      setDocPages(getLocalMyDocs());
      setLoading(false);
      return;
    }
    supabase
      .from('docs')
      .select('id, author_id, title, slug, description, content, blocks, icon_name, color, visibility, created_at, updated_at')
      .eq('author_id', user.id)
      .order('updated_at', { ascending: false })
      .then(({ data }) => {
        setDocPages((data as DocPage[]) ?? []);
        setLoading(false);
      });
  }, [user]);

  if (!user) return null;

  const deleteDoc = async (doc: DocPage) => {
    if (doc.author_id !== user.id) return;
    if (!window.confirm('Delete this document? This cannot be undone.')) return;
    if (!supabaseReady) {
      deleteLocalDoc(doc.id);
      setDocPages((prev) => prev.filter((d) => d.id !== doc.id));
      return;
    }
    const { error } = await supabase.from('docs').delete().eq('id', doc.id).eq('author_id', user.id);
    if (!error) setDocPages((prev) => prev.filter((d) => d.id !== doc.id));
  };

  return (
    <div className="page-wrap">
      <PageIntro
        eyebrow="MY WORKSPACE / DOCS"
        title="My Docs"
        description="Your personal notebook for learning guides, notes, and research. Docs start Private by default — share with a Community or publish to Public anytime."
      />
      <div className="docs-action-row">
        <button type="button" className="dark-button" onClick={() => onNavigate('/docs/new')}>
          <Plus size={16} /> Write a Doc
        </button>
        <button type="button" className="outline-button" onClick={() => onNavigate('/explore?type=docs')}>
          <Compass size={15} /> Explore Public Docs
        </button>
      </div>

      {loading && (
        <div className="feed-empty">
          <Loader2 size={28} className="spin" />
          <p>Loading your docs...</p>
        </div>
      )}
      {!loading && docPages.length === 0 && (
        <div className="feed-empty">
          <PenLine size={32} />
          <p>You haven&apos;t created any docs yet. Click &ldquo;Write a Doc&rdquo; to start your first private note.</p>
        </div>
      )}
      {!loading && docPages.length > 0 && (
        <div className="doc-list">
          {docPages.map((doc) => {
            const IconComp = iconMap[doc.icon_name] ?? FileText;
            const isOwner = doc.author_id === user.id;
            return (
              <div className="doc-card-wrapper" key={doc.id}>
                <button type="button" className="doc-card" onClick={() => onNavigate(`/docs/${doc.slug}`)}>
                  <div className={`doc-icon ${colorMap[doc.color] ?? 'gold'}`}>
                    <IconComp size={24} />
                  </div>
                  <div className="doc-card-body">
                    <div className="card-badges-row">
                      <VisibilityBadge visibility={doc.visibility} />
                    </div>
                    <h2>{doc.title}</h2>
                    <p>{doc.description || doc.content.slice(0, 140) || 'No description'}</p>
                    <span className="doc-link">
                      Read <ArrowUpRight size={15} />
                    </span>
                  </div>
                </button>
                {isOwner && (
                  <div className="doc-card-actions">
                    <button type="button" className="doc-edit-btn" onClick={() => onNavigate(`/docs/${doc.slug}/edit`)}>
                      <PenLine size={14} /> Edit
                    </button>
                    <button type="button" className="doc-delete-btn" onClick={() => deleteDoc(doc)}>
                      <Trash2 size={14} /> Delete
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function BlockEditor({
  blocks,
  setBlocks,
  docId,
  userId,
}: {
  blocks: DocBlock[];
  setBlocks: (b: DocBlock[]) => void;
  docId: string;
  userId: string;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const updateBlock = (index: number, value: string) =>
    setBlocks(blocks.map((b, i) => (i === index ? { ...b, value } : b)));
  const addTextBlock = () => setBlocks([...blocks, { type: 'text', value: '' }]);
  const addImageUrl = () => setBlocks([...blocks, { type: 'image', value: '' }]);
  const removeBlock = (index: number) => setBlocks(blocks.filter((_, i) => i !== index));
  const moveBlock = (index: number, dir: number) => {
    const next = [...blocks];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setBlocks(next);
  };

  const handleFileUpload = async (file: File, targetIndex?: number) => {
    setUploading(true);
    const url = await uploadImage(file, { scope: 'docs', itemId: docId, userId });
    setUploading(false);
    if (!url) return;
    if (targetIndex !== undefined) {
      updateBlock(targetIndex, url);
    } else {
      setBlocks([...blocks, { type: 'image', value: url }]);
    }
  };

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileUpload(f);
          e.target.value = '';
        }}
      />
      <div className="composer-blocks">
        {blocks.map((block, index) => (
          <div className="composer-block" key={index}>
            <div className="block-controls">
              <span className="block-type">
                {block.type === 'text' ? (
                  <>
                    <Type size={13} /> Text
                  </>
                ) : (
                  <>
                    <ImageIcon size={13} /> Image
                  </>
                )}
              </span>
              <div className="block-buttons">
                <button type="button" onClick={() => moveBlock(index, -1)} disabled={index === 0}>
                  <ChevronDown size={14} className="rotate-180" />
                </button>
                <button type="button" onClick={() => moveBlock(index, 1)} disabled={index === blocks.length - 1}>
                  <ChevronDown size={14} />
                </button>
                <button type="button" className="block-remove" onClick={() => removeBlock(index)}>
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
            {block.type === 'text' ? (
              <textarea
                placeholder="Write your text here..."
                value={block.value}
                onChange={(e) => updateBlock(index, e.target.value)}
                rows={4}
              />
            ) : (
              <>
                <input
                  placeholder="Paste an image URL (https://...) or upload below"
                  value={block.value}
                  onChange={(e) => updateBlock(index, e.target.value)}
                  type="text"
                />
                {block.value.trim() && <StorageImage className="block-preview" src={block.value} />}
                <button
                  type="button"
                  className="upload-inline-btn"
                  onClick={() => {
                    const inp = document.createElement('input');
                    inp.type = 'file';
                    inp.accept = 'image/*';
                    inp.onchange = (ev) => {
                      const f = (ev.target as HTMLInputElement).files?.[0];
                      if (f) handleFileUpload(f, index);
                    };
                    inp.click();
                  }}
                >
                  <ImageIcon size={14} /> Upload instead
                </button>
              </>
            )}
          </div>
        ))}
      </div>
      <div className="block-add-row">
        <button type="button" className="outline-button" onClick={addTextBlock}>
          <Type size={15} /> Add Text
        </button>
        <button type="button" className="outline-button" onClick={addImageUrl}>
          <ImageIcon size={15} /> Add Image URL
        </button>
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
              <ImageIcon size={15} /> Upload Image
            </>
          )}
        </button>
      </div>
    </>
  );
}

export function DocCreatePage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user } = useAuth();
  const initialCommId = getQueryParam('communityId');
  const [docId] = useState(() => newItemId());
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [blocks, setBlocks] = useState<DocBlock[]>([{ type: 'text', value: '' }]);
  const [iconName, setIconName] = useState('FileText');
  const [color, setColor] = useState('gold');
  const [visibility, setVisibility] = useState<Visibility>(initialCommId ? 'community' : 'private');
  const [communityId, setCommunityId] = useState<string | null>(initialCommId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user) return null;

  const publish = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim()) {
      setError('Please add a title.');
      return;
    }
    if (visibility === 'community' && !communityId) {
      setError('Please select a community for Community visibility.');
      return;
    }
    const cleanBlocks = blocks.filter((b) => b.value.trim());
    if (cleanBlocks.length === 0) {
      setError('Add at least one text or image block.');
      return;
    }
    setSaving(true);
    const baseSlug = slugify(title);
    const plainContent = cleanBlocks
      .filter((b) => b.type === 'text')
      .map((b) => b.value.trim())
      .join('\n\n');

    const payload = {
      id: docId,
      title: title.trim(),
      slug: baseSlug,
      description: description.trim(),
      content: plainContent,
      blocks: cleanBlocks,
      icon_name: iconName,
      color,
      visibility,
      community_id: visibility === 'community' ? communityId : communityId ?? null,
    };
    if (!supabaseReady) {
      const created = createLocalDoc(payload);
      setSaving(false);
      onNavigate(`/docs/${created.slug}`);
      return;
    }
    const uniqueSlug = `${baseSlug}-${Date.now().toString(36).slice(-4)}`;
    const { data, error: insertError } = await supabase
      .from('docs')
      .insert({ ...payload, slug: uniqueSlug, author_id: user.id })
      .select('slug')
      .single();
    setSaving(false);
    if (insertError) {
      setError('Could not create the doc. Please try again.');
      return;
    }
    if (data) onNavigate(`/docs/${data.slug}`);
  };

  return (
    <div className="doc-create-page">
      <button type="button" className="back-link" onClick={() => onNavigate('/docs')}>
        <ArrowLeft size={16} /> Back to My Docs
      </button>
      <div className="page-intro">
        <p className="eyebrow">
          <span className="eyebrow-dot" />
          WRITE A DOC
        </p>
        <h1>New Document</h1>
        <p className="lead">
          Draft privately by default, add text or uploaded images (images inherit this doc&apos;s visibility), and share with a Community or Public whenever you choose.
        </p>
      </div>
      <form className="doc-composer" onSubmit={publish}>
        <VisibilityToggle
          value={visibility}
          onChange={setVisibility}
          communityId={communityId}
          onCommunityChange={setCommunityId}
          onNavigate={onNavigate}
        />

        <label className="composer-label">
          <span>Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Give your doc a title..." required />
        </label>
        <label className="composer-label">
          <span>Short Description</span>
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="One-line summary (optional)..." />
        </label>
        <div className="composer-meta">
          <label className="composer-label">
            <span>Icon</span>
            <select value={iconName} onChange={(e) => setIconName(e.target.value)}>
              {Object.keys(iconMap).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="composer-label">
            <span>Color</span>
            <select value={color} onChange={(e) => setColor(e.target.value)}>
              {Object.keys(colorMap).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="composer-blocks-label">
          <span>CONTENT BLOCKS</span>
        </div>
        <BlockEditor blocks={blocks} setBlocks={setBlocks} docId={docId} userId={user.id} />
        {error && (
          <p className="form-error">
            <X size={15} /> {error}
          </p>
        )}
        <div className="composer-publish">
          <button className="dark-button" type="submit" disabled={saving}>
            {saving ? (
              <>
                <Loader2 size={16} className="spin" /> Saving...
              </>
            ) : (
              <>
                <Send size={16} /> Save Document
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

export function DocEditPage({ slug, onNavigate }: { slug: string; onNavigate: (path: string) => void }) {
  const { user } = useAuth();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [blocks, setBlocks] = useState<DocBlock[]>([]);
  const [iconName, setIconName] = useState('FileText');
  const [color, setColor] = useState('gold');
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [communityId, setCommunityId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [docId, setDocId] = useState('');

  useEffect(() => {
    if (!user || !slug) {
      setLoading(false);
      return;
    }
    const hydrate = (d: DocPage) => {
      if (d.author_id !== user.id) {
        setForbidden(true);
        return;
      }
      setDocId(d.id);
      setTitle(d.title);
      setDescription(d.description);
      setBlocks(d.blocks ?? []);
      setIconName(d.icon_name);
      setColor(d.color);
      setVisibility(d.visibility ?? 'private');
      setCommunityId(d.community_id ?? null);
    };
    if (!supabaseReady) {
      const localDoc = getLocalDocBySlug(slug);
      if (!localDoc) setNotFound(true);
      else hydrate(localDoc);
      setLoading(false);
      return;
    }
    supabase
      .from('docs')
      .select('id, author_id, title, slug, description, content, blocks, icon_name, color, visibility, community_id')
      .eq('slug', slug)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) setNotFound(true);
        else hydrate(data as DocPage);
        setLoading(false);
      });
  }, [user, slug]);

  if (!user) return null;
  if (loading) {
    return (
      <div className="doc-create-page">
        <Loader2 size={28} className="spin" />
      </div>
    );
  }
  if (forbidden || notFound) {
    return (
      <div className="doc-create-page">
        <button type="button" className="back-link" onClick={() => onNavigate('/docs')}>
          <ArrowLeft size={16} /> Back to My Docs
        </button>
        <div className="feed-empty">
          <Shield size={32} />
          <p>{forbidden ? 'Only the author can edit this document.' : 'Document not found.'}</p>
        </div>
      </div>
    );
  }

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim()) {
      setError('Please add a title.');
      return;
    }
    if (visibility === 'community' && !communityId) {
      setError('Please select a community for Community visibility.');
      return;
    }
    const cleanBlocks = blocks.filter((b) => b.value.trim());
    if (cleanBlocks.length === 0) {
      setError('Add at least one text or image block.');
      return;
    }
    setSaving(true);
    const plainContent = cleanBlocks
      .filter((b) => b.type === 'text')
      .map((b) => b.value.trim())
      .join('\n\n');

    if (!supabaseReady) {
      try {
        updateLocalDoc(docId, {
          title: title.trim(),
          description: description.trim(),
          content: plainContent,
          blocks: cleanBlocks,
          icon_name: iconName,
          color,
          visibility,
          community_id: visibility === 'community' ? communityId : communityId ?? null,
        });
        setSaving(false);
        onNavigate(`/docs/${slug}`);
      } catch (err) {
        setSaving(false);
        setError(err instanceof Error ? err.message : 'Unable to save.');
      }
      return;
    }
    const { error: updateError } = await supabase
      .from('docs')
      .update({
        title: title.trim(),
        description: description.trim(),
        content: plainContent,
        blocks: cleanBlocks,
        icon_name: iconName,
        color,
        visibility,
        community_id: visibility === 'community' ? communityId : communityId ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', docId)
      .eq('author_id', user.id);
    setSaving(false);
    if (updateError) {
      setError('Could not save. Please try again.');
      return;
    }
    onNavigate(`/docs/${slug}`);
  };

  return (
    <div className="doc-create-page">
      <button type="button" className="back-link" onClick={() => onNavigate(`/docs/${slug}`)}>
        <ArrowLeft size={16} /> Back to doc
      </button>
      <div className="page-intro">
        <p className="eyebrow">
          <span className="eyebrow-dot" />
          EDIT DOC
        </p>
        <h1>Edit Document</h1>
      </div>
      <form className="doc-composer" onSubmit={save}>
        <VisibilityToggle
          value={visibility}
          onChange={setVisibility}
          communityId={communityId}
          onCommunityChange={setCommunityId}
          onNavigate={onNavigate}
        />

        <label className="composer-label">
          <span>Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} required />
        </label>
        <label className="composer-label">
          <span>Short Description</span>
          <input value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <div className="composer-meta">
          <label className="composer-label">
            <span>Icon</span>
            <select value={iconName} onChange={(e) => setIconName(e.target.value)}>
              {Object.keys(iconMap).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="composer-label">
            <span>Color</span>
            <select value={color} onChange={(e) => setColor(e.target.value)}>
              {Object.keys(colorMap).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="composer-blocks-label">
          <span>CONTENT BLOCKS</span>
        </div>
        <BlockEditor blocks={blocks} setBlocks={setBlocks} docId={docId} userId={user.id} />
        {error && (
          <p className="form-error">
            <X size={15} /> {error}
          </p>
        )}
        <div className="composer-publish">
          <button className="dark-button" type="submit" disabled={saving}>
            {saving ? (
              <>
                <Loader2 size={16} className="spin" /> Saving...
              </>
            ) : (
              <>
                <Check size={16} /> Save Changes
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

export function DocDetailPage({ slug, onNavigate }: { slug: string; onNavigate: (path: string) => void }) {
  const { user, isSuperAdmin } = useAuth();
  const [doc, setDoc] = useState<DocPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!user || !slug) {
      setLoading(false);
      setNotFound(true);
      return;
    }
    if (!supabaseReady) {
      const localDoc = getLocalDocBySlug(slug);
      if (localDoc) setDoc(localDoc);
      else setNotFound(true);
      setLoading(false);
      return;
    }
    supabase
      .from('docs')
      .select('id, author_id, title, slug, description, content, blocks, icon_name, color, visibility, created_at, updated_at')
      .eq('slug', slug)
      .maybeSingle()
      .then(async ({ data }) => {
        if (data) {
          const profMap = await fetchProfilesMap([data.author_id]);
          setDoc({ ...(data as DocPage), author: profMap.get(data.author_id) });
        } else {
          setNotFound(true);
        }
        setLoading(false);
      });
  }, [user, slug]);

  if (!user) return null;
  if (loading) {
    return (
      <div className="docs-wrap">
        <Loader2 size={28} className="spin" />
      </div>
    );
  }
  if (notFound || !doc) {
    return (
      <div className="docs-wrap">
        <button type="button" className="back-link" onClick={() => onNavigate('/docs')}>
          <ArrowLeft size={16} /> Back to My Docs
        </button>
        <div className="feed-empty">
          <FileText size={32} />
          <p>This doc doesn&apos;t exist or is Private to its author.</p>
        </div>
      </div>
    );
  }

  const isOwner = doc.author_id === user.id;
  const canModerate = isSuperAdmin && !isOwner && doc.visibility === 'public';

  const handleDelete = async () => {
    if (!isOwner && !canModerate) return;
    if (!window.confirm('Delete this document? This cannot be undone.')) return;
    if (!supabaseReady) {
      deleteLocalDoc(doc.id);
      onNavigate(isOwner ? '/docs' : '/explore');
      return;
    }
    const { error } = await supabase.from('docs').delete().eq('id', doc.id);
    if (!error) onNavigate(isOwner ? '/docs' : '/explore');
  };

  return (
    <div className="docs-wrap">
      <button type="button" className="back-link" onClick={() => onNavigate(isOwner ? '/docs' : '/explore')}>
        <ArrowLeft size={16} /> {isOwner ? 'Back to My Docs' : 'Back to Explore'}
      </button>
      {(isOwner || canModerate) && (
        <div className="doc-detail-actions">
          {isOwner && (
            <button type="button" className="outline-button" onClick={() => onNavigate(`/docs/${doc.slug}/edit`)}>
              <PenLine size={14} /> Edit
            </button>
          )}
          <button type="button" className="doc-delete-btn" onClick={handleDelete}>
            <Trash2 size={14} /> {isOwner ? 'Delete' : 'Remove (Moderation)'}
          </button>
        </div>
      )}
      <div className="docs-heading">
        <div className="card-badges-row" style={{ marginBottom: 12 }}>
          <VisibilityBadge visibility={doc.visibility} />
          <AuthorBadge author={doc.author} fallbackName={isOwner ? user.displayName : 'Member'} />
        </div>
        <p className="eyebrow">DOCUMENTATION / {doc.title.toUpperCase()}</p>
        <h1>{doc.title}</h1>
        <p className="lead">{doc.description}</p>
      </div>
      <div className="docs-content">
        {(doc.blocks ?? []).length > 0 ? (
          doc.blocks.map((block, i) =>
            block.type === 'image' ? (
              <StorageImage key={i} className="docs-image" src={block.value} loading="lazy" />
            ) : (
              <div key={i}>
                <p className="body-copy">{block.value}</p>
              </div>
            ),
          )
        ) : (
          <p className="body-copy">{doc.content}</p>
        )}
      </div>
      <div className="docs-footer-meta">
        <CircleDot size={11} /> Updated {new Date(doc.updated_at).toLocaleDateString()}
      </div>
    </div>
  );
}

// ---------- Projects Pages (My Projects + Owner CRUD + Flexible Structure + 3D Files + Assignment Submission) ----------

export function ProjectsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user } = useAuth();
  const [projects, setProjects] = useState<ProjectEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    if (!supabaseReady) {
      setProjects(getLocalMyProjects());
      setLoading(false);
      return;
    }
    supabase
      .from('projects')
      .select('*')
      .eq('author_id', user.id)
      .order('updated_at', { ascending: false })
      .then(({ data }) => {
        setProjects((data as ProjectEntry[]) ?? []);
        setLoading(false);
      });
  }, [user]);

  const filtered = useMemo(
    () =>
      projects.filter((p) => {
        if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
        if (statusFilter !== 'all' && (p.status ?? 'in_progress') !== statusFilter) return false;
        return true;
      }),
    [projects, categoryFilter, statusFilter],
  );

  if (!user) return null;

  const deleteProject = async (project: ProjectEntry) => {
    if (project.author_id !== user.id) return;
    if (!window.confirm('Delete this project? This cannot be undone.')) return;
    if (!supabaseReady) {
      deleteLocalProject(project.id);
      setProjects((prev) => prev.filter((p) => p.id !== project.id));
      return;
    }
    const { error } = await supabase.from('projects').delete().eq('id', project.id).eq('author_id', user.id);
    if (!error) setProjects((prev) => prev.filter((p) => p.id !== project.id));
  };

  return (
    <div className="page-wrap">
      <PageIntro
        eyebrow="MY WORKSPACE / PROJECTS"
        title="My Projects"
        description="Document personal projects and learning on your own, customize your documentation sections, attach 3D models, or submit to a community assignment."
      />
      <div className="docs-action-row">
        <button type="button" className="dark-button" onClick={() => onNavigate('/projects/new')}>
          <Plus size={16} /> New Project
        </button>
        <button type="button" className="outline-button" onClick={() => onNavigate('/communities')}>
          <Users size={15} /> Communities &amp; Assignments
        </button>
        <button type="button" className="outline-button" onClick={() => onNavigate('/explore?type=projects')}>
          <Compass size={15} /> Explore Public Projects
        </button>
      </div>

      {!loading && projects.length > 0 && (
        <div className="projects-filter-bar">
          <label className="author-filter-select">
            <Filter size={13} />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
            >
              <option value="all">All categories</option>
              {PROJECT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </label>
          <label className="author-filter-select">
            <Clock size={13} />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
            >
              <option value="all">All statuses</option>
              {(Object.keys(STATUS_META) as ProjectStatus[]).map((st) => (
                <option key={st} value={st}>
                  {STATUS_META[st].label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {loading && (
        <div className="feed-empty">
          <Loader2 size={28} className="spin" />
          <p>Loading your projects...</p>
        </div>
      )}
      {!loading && projects.length === 0 && (
        <div className="feed-empty">
          <Package size={32} />
          <p>No projects yet — document a personal project or learning experiment anytime, even without joining a community.</p>
          <button type="button" className="dark-button compact" onClick={() => onNavigate('/projects/new')}>
            <Plus size={15} /> Start Your First Project
          </button>
        </div>
      )}
      {!loading && projects.length > 0 && filtered.length === 0 && (
        <div className="feed-empty">
          <Filter size={28} />
          <p>No projects match those filters.</p>
        </div>
      )}
      {!loading && filtered.length > 0 && (
        <div className="project-grid">
          {filtered.map((project) => {
            const ProjectIcon = iconMap[project.icon_name] ?? Layers3;
            const isOwner = project.author_id === user.id;
            const displayTags = Array.from(new Set([...(project.tags ?? []), ...(project.tech ?? [])]));
            return (
              <div className="doc-card-wrapper" key={project.id}>
                <button
                  type="button"
                  className="project-card"
                  onClick={() => onNavigate(`/projects/${project.slug}`)}
                >
                  <div className={`project-art ${colorMap[project.color] ?? 'blue'}`}>
                    <ProjectIcon size={34} />
                    <span>{project.category}</span>
                    <ArrowUpRight size={19} />
                  </div>
                  <div className="project-card-body">
                    <div className="card-badges-row">
                      <VisibilityBadge visibility={project.visibility} />
                      <ProjectStatusBadge status={project.status} />
                    </div>
                    <div className="project-title">
                      <h3>{project.title}</h3>
                    </div>
                    <p>{project.description || project.content.slice(0, 140)}</p>
                    <div className="tech-list">
                      {displayTags.map((tag) => (
                        <span key={tag}>#{tag}</span>
                      ))}
                    </div>
                  </div>
                </button>
                {isOwner && (
                  <div className="doc-card-actions">
                    <button
                      type="button"
                      className="doc-edit-btn"
                      onClick={() => onNavigate(`/projects/${project.slug}/edit`)}
                    >
                      <PenLine size={14} /> Edit
                    </button>
                    <button type="button" className="doc-delete-btn" onClick={() => deleteProject(project)}>
                      <Trash2 size={14} /> Delete
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function summarizeSectionsForLegacy(sections: ProjectSection[], description: string) {
  const byKey = new Map<string, string>();
  for (const s of sections) {
    if (s.enabled && s.content.trim()) {
      byKey.set(s.key, s.content.trim());
    }
  }
  const combined =
    sections
      .filter((s) => s.enabled && s.content.trim())
      .map((s) => `${s.title}:\n${s.content.trim()}`)
      .join('\n\n') || description.trim();

  return {
    content: combined,
    overview: byKey.get('goal') || description.trim(),
    objectives: byKey.get('goal') || '',
    implementation: byKey.get('process') || byKey.get('materials') || '',
    results: byKey.get('results') || byKey.get('reflection') || '',
  };
}

export function ProjectCreatePage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user } = useAuth();
  const initialCommId = getQueryParam('communityId');
  const initialAssignId = getQueryParam('assignmentId');

  const [projectId] = useState(() => newItemId());
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>(PROJECT_CATEGORIES[0]);
  const [status, setStatus] = useState<ProjectStatus>('in_progress');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [sections, setSections] = useState<ProjectSection[]>(() => buildProjectSections());
  const [files, setFiles] = useState<ProjectFileAttachment[]>([]);
  const [iconName, setIconName] = useState('Layers3');
  const [color, setColor] = useState('blue');
  const [githubUrl, setGithubUrl] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [demoUrl, setDemoUrl] = useState('');
  const [visibility, setVisibility] = useState<Visibility>(initialCommId ? 'community' : 'private');
  const [communityId, setCommunityId] = useState<string | null>(initialCommId);
  const [assignmentId, setAssignmentId] = useState<string | null>(initialAssignId);
  const [myAssignments, setMyAssignments] = useState<MyAssignment[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    void fetchMyAssignments(user.id).then((list) => {
      setMyAssignments(list);
      if (initialAssignId) {
        const found = list.find((a) => a.id === initialAssignId);
        if (found) {
          setCommunityId(found.community_id);
          setSections((prev) => buildProjectSections(prev, found.required_sections));
        }
      }
    });
  }, [user, initialAssignId]);

  const selectedAssignment = useMemo(
    () => myAssignments.find((a) => a.id === assignmentId) ?? null,
    [myAssignments, assignmentId],
  );
  const requiredKeys: ProjectSectionKey[] = selectedAssignment?.required_sections ?? [];

  if (!user) return null;

  const handleAssignmentSelect = (nextAssignId: string) => {
    const val = nextAssignId || null;
    setAssignmentId(val);
    const found = myAssignments.find((a) => a.id === val);
    if (found) {
      setCommunityId(found.community_id);
      setSections((prev) => buildProjectSections(prev, found.required_sections));
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please add a project title.');
      return;
    }
    if (visibility === 'community' && !communityId) {
      setError('Please select a community for Community visibility.');
      return;
    }
    for (const reqKey of requiredKeys) {
      const sec = sections.find((s) => s.key === reqKey);
      const hasFileForFilesSec = reqKey === 'files' && files.length > 0;
      if (!sec || (!sec.content.trim() && !hasFileForFilesSec)) {
        setError(`Assignment requires the "${sec?.title ?? reqKey}" section to be filled in.`);
        return;
      }
    }

    setSaving(true);
    setError(null);
    const baseSlug = slugify(title);
    const legacy = summarizeSectionsForLegacy(sections, description);

    const payload = {
      id: projectId,
      slug: baseSlug,
      title: title.trim(),
      content: legacy.content,
      category,
      status,
      description: description.trim(),
      overview: legacy.overview,
      objectives: legacy.objectives,
      implementation: legacy.implementation,
      results: legacy.results,
      tech: tags,
      tags,
      sections,
      files,
      icon_name: iconName,
      color,
      github_url: githubUrl.trim(),
      video_url: videoUrl.trim(),
      demo_url: demoUrl.trim(),
      visibility,
      community_id: communityId,
      assignment_id: assignmentId,
    };

    let createdSlug = baseSlug;
    let createdId = projectId;
    if (!supabaseReady) {
      const created = createLocalProject(payload);
      createdSlug = created.slug;
      createdId = created.id;
    } else {
      const uniqueSlug = `${baseSlug}-${Date.now().toString(36).slice(-4)}`;
      const { data, error: insErr } = await supabase
        .from('projects')
        .insert({ ...payload, slug: uniqueSlug, author_id: user.id })
        .select('id, slug')
        .single();
      if (insErr || !data) {
        setSaving(false);
        setError('Could not create the project. Please try again.');
        return;
      }
      createdSlug = (data as { id: string; slug: string }).slug;
      createdId = (data as { id: string; slug: string }).id;
    }

    if (assignmentId && selectedAssignment) {
      await submitProjectToAssignment(user.id, {
        assignment_id: assignmentId,
        community_id: selectedAssignment.community_id,
        project_id: createdId,
      }).catch(() => {});
    }

    setSaving(false);
    onNavigate(`/projects/${createdSlug}`);
  };

  return (
    <div className="doc-create-page">
      <button type="button" className="back-link" onClick={() => onNavigate('/projects')}>
        <ArrowLeft size={16} /> Back to My Projects
      </button>
      <div className="page-intro">
        <p className="eyebrow">
          <span className="eyebrow-dot" />
          NEW PROJECT
        </p>
        <h1>Document a Project</h1>
        <p className="lead">
          Customize your sections, attach 3D models or images, and document personal or community projects at your own pace.
        </p>
      </div>
      <form className="doc-composer" onSubmit={submit}>
        <VisibilityToggle
          value={visibility}
          onChange={setVisibility}
          communityId={communityId}
          onCommunityChange={setCommunityId}
          onNavigate={onNavigate}
        />

        {myAssignments.length > 0 && (
          <div className="assignment-link-box">
            <label className="composer-label" style={{ margin: 0 }}>
              <span>Submit to Community Assignment (optional)</span>
              <select
                value={assignmentId ?? ''}
                onChange={(e) => handleAssignmentSelect(e.target.value)}
              >
                <option value="">Personal project (not tied to an assignment)</option>
                {myAssignments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.communityName} — {a.title}
                  </option>
                ))}
              </select>
            </label>
            {selectedAssignment && selectedAssignment.required_sections.length > 0 && (
              <p className="muted-tag" style={{ margin: '6px 0 0' }}>
                This assignment requires:{' '}
                {selectedAssignment.required_sections.join(', ')}. Required sections are locked on below.
              </p>
            )}
          </div>
        )}

        <label className="composer-label">
          <span>Project Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Give your project a title..." required />
        </label>

        <div className="composer-meta">
          <label className="composer-label">
            <span>Category</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {PROJECT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </label>
          <label className="composer-label">
            <span>Status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)}>
              <option value="idea">Idea</option>
              <option value="in_progress">In progress</option>
              <option value="completed">Completed</option>
            </select>
          </label>
        </div>

        <div className="composer-label">
          <span>Tags (free-form)</span>
          <TagInput tags={tags} onChange={setTags} placeholder="e.g. robotics, arduino, biology, watercolor..." />
        </div>

        <div className="composer-meta">
          <label className="composer-label">
            <span>Icon</span>
            <select value={iconName} onChange={(e) => setIconName(e.target.value)}>
              {Object.keys(iconMap).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="composer-label">
            <span>Color</span>
            <select value={color} onChange={(e) => setColor(e.target.value)}>
              {Object.keys(colorMap).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="composer-label">
          <span>Short Summary</span>
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="One-line overview of this project..." />
        </label>

        <div className="composer-blocks-label">
          <span>DOCUMENTATION STRUCTURE</span>
        </div>
        <ProjectSectionsEditor
          sections={sections}
          onChange={setSections}
          requiredKeys={requiredKeys}
        />

        <div className="composer-blocks-label" style={{ marginTop: 18 }}>
          <span>3D MODELS, IMAGES &amp; FILES</span>
        </div>
        <ProjectFilesManager
          files={files}
          onChange={setFiles}
          projectId={projectId}
          userId={user.id}
        />

        <div className="composer-meta" style={{ marginTop: 16 }}>
          <label className="composer-label">
            <span>GitHub URL (optional)</span>
            <input value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} placeholder="https://github.com/..." type="url" />
          </label>
          <label className="composer-label">
            <span>Video URL (optional)</span>
            <input value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="https://youtube.com/... or Loom/Vimeo" type="url" />
          </label>
        </div>
        <label className="composer-label">
          <span>Demo URL (optional)</span>
          <input value={demoUrl} onChange={(e) => setDemoUrl(e.target.value)} placeholder="https://..." type="url" />
        </label>

        {error && (
          <p className="form-error">
            <X size={15} /> {error}
          </p>
        )}
        <div className="composer-publish">
          <button className="dark-button" type="submit" disabled={saving}>
            {saving ? (
              <>
                <Loader2 size={16} className="spin" /> Saving...
              </>
            ) : (
              <>
                <Send size={16} /> {assignmentId ? 'Save & Submit Project' : 'Save Project'}
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

export function ProjectEditPage({ slug, onNavigate }: { slug: string; onNavigate: (path: string) => void }) {
  const { user } = useAuth();
  const [projectId, setProjectId] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>(PROJECT_CATEGORIES[0]);
  const [status, setStatus] = useState<ProjectStatus>('in_progress');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [sections, setSections] = useState<ProjectSection[]>(() => buildProjectSections());
  const [files, setFiles] = useState<ProjectFileAttachment[]>([]);
  const [iconName, setIconName] = useState('Layers3');
  const [color, setColor] = useState('blue');
  const [githubUrl, setGithubUrl] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [demoUrl, setDemoUrl] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [communityId, setCommunityId] = useState<string | null>(null);
  const [assignmentId, setAssignmentId] = useState<string | null>(null);
  const [myAssignments, setMyAssignments] = useState<MyAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !slug) {
      setLoading(false);
      return;
    }
    void fetchMyAssignments(user.id).then(setMyAssignments);

    const hydrate = (p: ProjectEntry) => {
      if (p.author_id !== user.id) {
        setForbidden(true);
        return;
      }
      setProjectId(p.id);
      setTitle(p.title);
      setCategory(
        PROJECT_CATEGORIES.includes(p.category as (typeof PROJECT_CATEGORIES)[number])
          ? p.category
          : 'Other',
      );
      setStatus(p.status ?? 'in_progress');
      setDescription(p.description);
      setTags(Array.from(new Set([...(p.tags ?? []), ...(p.tech ?? [])])));
      // Hydrate flexible sections, falling back to legacy fields if project had no sections yet
      if (p.sections && p.sections.length > 0) {
        setSections(buildProjectSections(p.sections));
      } else {
        const legacySecs = buildProjectSections();
        setSections(
          legacySecs.map((s) => {
            if (s.key === 'goal') return { ...s, content: p.objectives || p.overview || '' };
            if (s.key === 'process') return { ...s, content: p.implementation || '' };
            if (s.key === 'results') return { ...s, content: p.results || '' };
            return s;
          }),
        );
      }
      setFiles(p.files ?? []);
      setIconName(p.icon_name || 'Layers3');
      setColor(p.color || 'blue');
      setGithubUrl(p.github_url || '');
      setVideoUrl(p.video_url || '');
      setDemoUrl(p.demo_url || '');
      setVisibility(p.visibility ?? 'private');
      setCommunityId(p.community_id ?? null);
      setAssignmentId(p.assignment_id ?? null);
    };

    if (!supabaseReady) {
      const localProj = getLocalProjectBySlug(slug);
      if (!localProj) setNotFound(true);
      else hydrate(localProj);
      setLoading(false);
      return;
    }
    supabase
      .from('projects')
      .select('*')
      .eq('slug', slug)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) setNotFound(true);
        else hydrate(data as ProjectEntry);
        setLoading(false);
      });
  }, [user, slug]);

  const selectedAssignment = useMemo(
    () => myAssignments.find((a) => a.id === assignmentId) ?? null,
    [myAssignments, assignmentId],
  );
  const requiredKeys: ProjectSectionKey[] = selectedAssignment?.required_sections ?? [];

  if (!user) return null;
  if (loading) {
    return (
      <div className="doc-create-page">
        <Loader2 size={28} className="spin" />
      </div>
    );
  }
  if (forbidden || notFound) {
    return (
      <div className="doc-create-page">
        <button type="button" className="back-link" onClick={() => onNavigate('/projects')}>
          <ArrowLeft size={16} /> Back to My Projects
        </button>
        <div className="feed-empty">
          <Shield size={32} />
          <p>{forbidden ? 'Only the author can edit this project.' : 'Project not found.'}</p>
        </div>
      </div>
    );
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please add a project title.');
      return;
    }
    if (visibility === 'community' && !communityId) {
      setError('Please select a community for Community visibility.');
      return;
    }
    for (const reqKey of requiredKeys) {
      const sec = sections.find((s) => s.key === reqKey);
      const hasFileForFilesSec = reqKey === 'files' && files.length > 0;
      if (!sec || (!sec.content.trim() && !hasFileForFilesSec)) {
        setError(`Assignment requires the "${sec?.title ?? reqKey}" section to be filled in.`);
        return;
      }
    }
    setSaving(true);
    setError(null);
    const legacy = summarizeSectionsForLegacy(sections, description);

    const updates = {
      title: title.trim(),
      content: legacy.content,
      category,
      status,
      description: description.trim(),
      overview: legacy.overview,
      objectives: legacy.objectives,
      implementation: legacy.implementation,
      results: legacy.results,
      tech: tags,
      tags,
      sections,
      files,
      icon_name: iconName,
      color,
      github_url: githubUrl.trim(),
      video_url: videoUrl.trim(),
      demo_url: demoUrl.trim(),
      visibility,
      community_id: communityId,
      assignment_id: assignmentId,
    };

    if (!supabaseReady) {
      try {
        updateLocalProject(projectId, updates);
        setSaving(false);
        onNavigate(`/projects/${slug}`);
      } catch (err) {
        setSaving(false);
        setError(err instanceof Error ? err.message : 'Unable to save changes.');
      }
      return;
    }
    const { error: updErr } = await supabase
      .from('projects')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', projectId)
      .eq('author_id', user.id);
    setSaving(false);
    if (updErr) {
      setError('Could not save changes.');
      return;
    }
    onNavigate(`/projects/${slug}`);
  };

  return (
    <div className="doc-create-page">
      <button type="button" className="back-link" onClick={() => onNavigate(`/projects/${slug}`)}>
        <ArrowLeft size={16} /> Back to project
      </button>
      <div className="page-intro">
        <p className="eyebrow">
          <span className="eyebrow-dot" />
          EDIT PROJECT
        </p>
        <h1>Edit Project</h1>
      </div>
      <form className="doc-composer" onSubmit={save}>
        <VisibilityToggle
          value={visibility}
          onChange={setVisibility}
          communityId={communityId}
          onCommunityChange={setCommunityId}
          onNavigate={onNavigate}
        />

        <label className="composer-label">
          <span>Project Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} required />
        </label>
        <div className="composer-meta">
          <label className="composer-label">
            <span>Category</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {PROJECT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </label>
          <label className="composer-label">
            <span>Status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)}>
              <option value="idea">Idea</option>
              <option value="in_progress">In progress</option>
              <option value="completed">Completed</option>
            </select>
          </label>
        </div>

        <div className="composer-label">
          <span>Tags (free-form)</span>
          <TagInput tags={tags} onChange={setTags} />
        </div>

        <div className="composer-meta">
          <label className="composer-label">
            <span>Icon</span>
            <select value={iconName} onChange={(e) => setIconName(e.target.value)}>
              {Object.keys(iconMap).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="composer-label">
            <span>Color</span>
            <select value={color} onChange={(e) => setColor(e.target.value)}>
              {Object.keys(colorMap).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="composer-label">
          <span>Short Summary</span>
          <input value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>

        <div className="composer-blocks-label">
          <span>DOCUMENTATION STRUCTURE</span>
        </div>
        <ProjectSectionsEditor
          sections={sections}
          onChange={setSections}
          requiredKeys={requiredKeys}
        />

        <div className="composer-blocks-label" style={{ marginTop: 18 }}>
          <span>3D MODELS, IMAGES &amp; FILES</span>
        </div>
        <ProjectFilesManager
          files={files}
          onChange={setFiles}
          projectId={projectId}
          userId={user.id}
        />

        <div className="composer-meta" style={{ marginTop: 16 }}>
          <label className="composer-label">
            <span>GitHub URL (optional)</span>
            <input value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} type="url" />
          </label>
          <label className="composer-label">
            <span>Video URL (optional)</span>
            <input value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} type="url" />
          </label>
        </div>
        <label className="composer-label">
          <span>Demo URL (optional)</span>
          <input value={demoUrl} onChange={(e) => setDemoUrl(e.target.value)} type="url" />
        </label>
        {error && (
          <p className="form-error">
            <X size={15} /> {error}
          </p>
        )}
        <div className="composer-publish">
          <button className="dark-button" type="submit" disabled={saving}>
            {saving ? (
              <>
                <Loader2 size={16} className="spin" /> Saving...
              </>
            ) : (
              <>
                <Check size={16} /> Save Changes
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

export function ProjectDetailPage({ slug, onNavigate }: { slug: string; onNavigate: (path: string) => void }) {
  const { user, isSuperAdmin } = useAuth();
  const [project, setProject] = useState<ProjectEntry | null>(null);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([]);
  const [myAssignments, setMyAssignments] = useState<MyAssignment[]>([]);
  const [myTeacherCommIds, setMyTeacherCommIds] = useState<Set<string>>(new Set());
  const [selectedAssignId, setSelectedAssignId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitMsg, setSubmitMsg] = useState<string | null>(null);
  const [submitErr, setSubmitErr] = useState<string | null>(null);
  const [reviewFeedback, setReviewFeedback] = useState<Record<string, string>>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadDetail = useCallback(async () => {
    if (!user || !slug) {
      setLoading(false);
      return;
    }
    let proj: ProjectEntry | null = null;
    if (!supabaseReady) {
      proj = getLocalProjectBySlug(slug);
    } else {
      const { data } = await supabase.from('projects').select('*').eq('slug', slug).maybeSingle();
      if (data) {
        const profMap = await fetchProfilesMap([data.author_id]);
        proj = { ...(data as ProjectEntry), author: profMap.get(data.author_id) };
      }
    }
    setProject(proj);

    if (proj) {
      const [subs, assigns, myComms] = await Promise.all([
        fetchSubmissionsForProject(proj.id),
        proj.author_id === user.id ? fetchMyAssignments(user.id) : Promise.resolve([]),
        fetchMyCommunities(user.id),
      ]);
      setSubmissions(subs);
      setMyAssignments(assigns);
      setMyTeacherCommIds(
        new Set(myComms.filter((c) => c.myRole === 'teacher').map((c) => c.id)),
      );
      const fb: Record<string, string> = {};
      for (const s of subs) fb[s.id] = s.feedback || '';
      setReviewFeedback(fb);
    }
    setLoading(false);
  }, [user, slug]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  if (!user) return null;
  if (loading) {
    return (
      <div className="detail-wrap">
        <Loader2 size={28} className="spin" />
      </div>
    );
  }
  if (!project) {
    return (
      <div className="detail-wrap">
        <button type="button" className="back-link" onClick={() => onNavigate('/projects')}>
          <ArrowLeft size={16} /> Back to My Projects
        </button>
        <div className="feed-empty">
          <Package size={32} />
          <p>This project doesn&apos;t exist or is Private to its author.</p>
        </div>
      </div>
    );
  }

  const ProjectIcon = iconMap[project.icon_name] ?? Layers3;
  const isOwner = project.author_id === user.id;
  const canModerate = isSuperAdmin && !isOwner && project.visibility === 'public';
  const enabledSections = (project.sections ?? []).filter((s) => s.enabled);
  const displayTags = Array.from(new Set([...(project.tags ?? []), ...(project.tech ?? [])]));
  const projectFiles = project.files ?? [];

  const handleDelete = async () => {
    if (!isOwner && !canModerate) return;
    if (!window.confirm('Delete this project? This cannot be undone.')) return;
    if (!supabaseReady) {
      deleteLocalProject(project.id);
      onNavigate(isOwner ? '/projects' : '/explore');
      return;
    }
    const { error } = await supabase.from('projects').delete().eq('id', project.id);
    if (!error) onNavigate(isOwner ? '/projects' : '/explore');
  };

  const handleSubmitToAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetAssign = myAssignments.find((a) => a.id === selectedAssignId);
    if (!targetAssign) return;
    setSubmitting(true);
    setSubmitErr(null);
    setSubmitMsg(null);
    try {
      await submitProjectToAssignment(user.id, {
        assignment_id: targetAssign.id,
        community_id: targetAssign.community_id,
        project_id: project.id,
      });
      setSubmitMsg(`Submitted to ${targetAssign.communityName} — ${targetAssign.title}.`);
      setSelectedAssignId('');
      await loadDetail();
    } catch (err) {
      setSubmitErr(err instanceof Error ? err.message : 'Could not submit project.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInlineReview = async (subId: string, nextStatus: ReviewStatus) => {
    setReviewingId(subId);
    try {
      await reviewSubmission(user.id, subId, nextStatus, reviewFeedback[subId] ?? '');
      await loadDetail();
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <div className="detail-wrap">
      <button type="button" className="back-link" onClick={() => onNavigate(isOwner ? '/projects' : '/explore')}>
        <ArrowLeft size={16} /> {isOwner ? 'Back to My Projects' : 'Back to Explore'}
      </button>
      {(isOwner || canModerate) && (
        <div className="doc-detail-actions">
          {isOwner && (
            <button type="button" className="outline-button" onClick={() => onNavigate(`/projects/${project.slug}/edit`)}>
              <PenLine size={14} /> Edit
            </button>
          )}
          <button type="button" className="doc-delete-btn" onClick={handleDelete}>
            <Trash2 size={14} /> {isOwner ? 'Delete' : 'Remove (Moderation)'}
          </button>
        </div>
      )}
      <div className="detail-head">
        <div>
          <div className="card-badges-row" style={{ marginBottom: 12 }}>
            <VisibilityBadge visibility={project.visibility} />
            <ProjectStatusBadge status={project.status} />
            <AuthorBadge author={project.author} fallbackName={isOwner ? user.displayName : 'Member'} />
          </div>
          <p className="eyebrow">PROJECT / {project.category.toUpperCase()}</p>
          <h1>{project.title}</h1>
          <p className="lead">{project.description}</p>
        </div>
        <div className={`detail-art ${colorMap[project.color] ?? 'blue'}`}>
          <ProjectIcon size={64} />
          <span>DRUK LAB / {project.category.toUpperCase()}</span>
        </div>
      </div>

      <div className="detail-columns">
        <div>
          {enabledSections.length > 0 ? (
            enabledSections.map((sec) => (
              <section key={sec.id} className="project-detail-section">
                <h2>{sec.title}</h2>
                {sec.content.trim() ? (
                  <p className="body-copy" style={{ whiteSpace: 'pre-wrap' }}>
                    {sec.content}
                  </p>
                ) : (
                  <p className="muted-tag">No notes added for this section yet.</p>
                )}
              </section>
            ))
          ) : (
            <>
              <h2>Overview</h2>
              <p className="body-copy">{project.overview || project.content || project.description}</p>
              {project.objectives && (
                <>
                  <h2>Objectives</h2>
                  <p className="body-copy">{project.objectives}</p>
                </>
              )}
              {project.implementation && (
                <>
                  <h2>Implementation</h2>
                  <p className="body-copy">{project.implementation}</p>
                </>
              )}
              {project.results && (
                <>
                  <h2>Results</h2>
                  <p className="body-copy">{project.results}</p>
                </>
              )}
            </>
          )}

          {projectFiles.length > 0 && (
            <section className="project-detail-section">
              <h2>Attached Files &amp; 3D Models ({projectFiles.length})</h2>
              <ProjectFilesManager
                files={projectFiles}
                projectId={project.id}
                userId={project.author_id}
                readOnly
              />
            </section>
          )}

          {submissions.length > 0 && (
            <section className="project-detail-section">
              <h2>Assignment Reviews</h2>
              <div className="review-list">
                {submissions.map((sub) => {
                  const canReviewHere = myTeacherCommIds.has(sub.community_id);
                  return (
                    <div className="review-card" key={sub.id}>
                      <div className="card-badges-row">
                        <ReviewStatusBadge status={sub.status} />
                        <span className="muted-tag">
                          Submitted {new Date(sub.submitted_at).toLocaleDateString()}
                        </span>
                      </div>
                      {sub.feedback && !canReviewHere && (
                        <p className="submission-feedback-note">
                          <strong>Teacher feedback:</strong> {sub.feedback}
                        </p>
                      )}
                      {canReviewHere && (
                        <div className="review-teacher-box">
                          <textarea
                            rows={2}
                            value={reviewFeedback[sub.id] ?? ''}
                            onChange={(e) =>
                              setReviewFeedback((prev) => ({ ...prev, [sub.id]: e.target.value }))
                            }
                            placeholder="Write review feedback for this student..."
                          />
                          <div className="button-row">
                            <button
                              type="button"
                              className="dark-button compact"
                              disabled={reviewingId === sub.id}
                              onClick={() => void handleInlineReview(sub.id, 'approved')}
                            >
                              <Check size={14} /> Approve
                            </button>
                            <button
                              type="button"
                              className="outline-button compact"
                              disabled={reviewingId === sub.id}
                              onClick={() => void handleInlineReview(sub.id, 'needs_revision')}
                            >
                              Request Revision
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {isOwner && myAssignments.length > 0 && (
            <section className="project-detail-section">
              <h2>Submit to a Community Assignment</h2>
              <form className="submit-existing-row" onSubmit={handleSubmitToAssignment}>
                <select
                  value={selectedAssignId}
                  onChange={(e) => setSelectedAssignId(e.target.value)}
                  aria-label="Choose assignment to submit this project"
                >
                  <option value="">Choose an assignment...</option>
                  {myAssignments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.communityName} — {a.title}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="dark-button compact"
                  disabled={!selectedAssignId || submitting}
                >
                  {submitting ? <Loader2 size={14} className="spin" /> : <Send size={14} />} Submit
                </button>
              </form>
              {submitMsg && (
                <p className="form-success" style={{ marginTop: 8 }}>
                  <Check size={14} /> {submitMsg}
                </p>
              )}
              {submitErr && (
                <p className="form-error" style={{ marginTop: 8 }}>
                  <X size={14} /> {submitErr}
                </p>
              )}
            </section>
          )}
        </div>

        <aside className="detail-aside">
          <div>
            <span>CATEGORY &amp; STATUS</span>
            <strong>{project.category}</strong>
            <strong>{STATUS_META[project.status ?? 'in_progress']?.label ?? 'In progress'}</strong>
          </div>
          {displayTags.length > 0 && (
            <div>
              <span>TAGS</span>
              {displayTags.map((item) => (
                <strong key={item}>#{item}</strong>
              ))}
            </div>
          )}
          <div>
            <span>SECTIONS</span>
            {enabledSections.length > 0 ? (
              enabledSections.map((sec) => <strong key={sec.id}>{sec.title}</strong>)
            ) : (
              <>
                <strong>Overview</strong>
                <strong>Objectives</strong>
                <strong>Implementation</strong>
                <strong>Results</strong>
              </>
            )}
          </div>
          {(project.github_url || project.video_url || project.demo_url) && (
            <div>
              <span>LINKS</span>
              {project.github_url && (
                <a className="inline-link" href={project.github_url} target="_blank" rel="noopener noreferrer">
                  <Github size={15} /> GitHub <ArrowUpRight size={14} />
                </a>
              )}
              {project.video_url && (
                <a className="inline-link" href={project.video_url} target="_blank" rel="noopener noreferrer">
                  <Video size={15} /> Video <ArrowUpRight size={14} />
                </a>
              )}
              {project.demo_url && (
                <a className="inline-link" href={project.demo_url} target="_blank" rel="noopener noreferrer">
                  <Globe2 size={15} /> Demo <ArrowUpRight size={14} />
                </a>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

// ---------- Feed Page (My Feed + Create/Edit/Delete + Visibility) ----------

const postCategories = ['Update', 'Project', 'Learning', 'Milestone', 'Idea'] as const;

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function FeedPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user } = useAuth();
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Compose state
  const initialCommId = getQueryParam('communityId');
  const [composing, setComposing] = useState(() => {
    if (typeof window === 'undefined') return false;
    if (new URLSearchParams(window.location.search).get('compose') === '1') return true;
    const hashQ = window.location.hash.split('?')[1];
    return hashQ ? new URLSearchParams(hashQ).get('compose') === '1' : false;
  });
  const [draftPostId, setDraftPostId] = useState(() => newItemId());
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<string>('Update');
  const [imageUrl, setImageUrl] = useState('');
  const [visibility, setVisibility] = useState<Visibility>(initialCommId ? 'community' : 'private');
  const [communityId, setCommunityId] = useState<string | null>(initialCommId);
  const [submitting, setSubmitting] = useState(false);

  // Edit post state
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editCategory, setEditCategory] = useState('Update');
  const [editImageUrl, setEditImageUrl] = useState('');
  const [editVisibility, setEditVisibility] = useState<Visibility>('private');
  const [editCommunityId, setEditCommunityId] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingImg, setUploadingImg] = useState(false);

  const loadPosts = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    if (!supabaseReady) {
      setPosts(getLocalMyPosts());
      setLikedIds(getLocalLikedPostIds());
      setLoading(false);
      return;
    }
    const [postsRes, likesRes] = await Promise.all([
      supabase
        .from('posts')
        .select('id, author_id, title, content, category, image_url, likes, visibility, community_id, created_at, updated_at')
        .eq('author_id', user.id)
        .order('created_at', { ascending: false }),
      supabase.from('post_likes').select('post_id').eq('user_id', user.id),
    ]);
    if (postsRes.error) {
      setError('Could not load posts.');
      setLoading(false);
      return;
    }
    const rows = ((postsRes.data as Post[]) ?? []).map((p) => ({
      ...p,
      author: {
        id: user.id,
        display_name: user.displayName,
        avatar_url: user.avatarUrl,
        bio: user.bio,
      },
    }));
    setPosts(rows);
    setLikedIds(new Set((likesRes.data ?? []).map((r: { post_id: string }) => r.post_id)));
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void loadPosts();
  }, [loadPosts]);

  if (!user) return null;

  const handleImageUpload = async (file: File, target: 'compose' | 'edit' = 'compose') => {
    setUploadingImg(true);
    const itemId = target === 'edit' && editingPostId ? editingPostId : draftPostId;
    const url = await uploadImage(file, { scope: 'posts', itemId, userId: user.id });
    setUploadingImg(false);
    if (url) {
      if (target === 'edit') setEditImageUrl(url);
      else setImageUrl(url);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!content.trim()) return;
    if (visibility === 'community' && !communityId) {
      setError('Please select a community for Community visibility.');
      return;
    }
    setSubmitting(true);
    const payload = {
      id: draftPostId,
      title: title.trim(),
      content: content.trim(),
      category,
      image_url: imageUrl.trim() || null,
      visibility,
      community_id: visibility === 'community' ? communityId : communityId ?? null,
    };
    if (!supabaseReady) {
      const created = createLocalPost(payload);
      setPosts((prev) => [created, ...prev]);
      setTitle('');
      setContent('');
      setImageUrl('');
      setVisibility('private');
      setCommunityId(null);
      setDraftPostId(newItemId());
      setComposing(false);
      setError(null);
      setSubmitting(false);
      return;
    }
    const { data, error: insertError } = await supabase
      .from('posts')
      .insert({ ...payload, author_id: user.id })
      .select('id, author_id, title, content, category, image_url, likes, visibility, community_id, created_at, updated_at')
      .single();
    setSubmitting(false);
    if (insertError) {
      setError('Could not create the post. Please try again.');
      return;
    }
    if (data) {
      setPosts((prev) => [
        {
          ...(data as Post),
          author: {
            id: user.id,
            display_name: user.displayName,
            avatar_url: user.avatarUrl,
            bio: user.bio,
          },
        },
        ...prev,
      ]);
    }
    setTitle('');
    setContent('');
    setImageUrl('');
    setVisibility('private');
    setCommunityId(null);
    setDraftPostId(newItemId());
    setComposing(false);
    setError(null);
  };

  const startEdit = (post: Post) => {
    setEditingPostId(post.id);
    setEditTitle(post.title);
    setEditContent(post.content);
    setEditCategory(post.category);
    setEditImageUrl(post.image_url || '');
    setEditVisibility(post.visibility);
    setEditCommunityId(post.community_id ?? null);
  };

  const savePostEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPostId || !editContent.trim()) return;
    if (editVisibility === 'community' && !editCommunityId) {
      setError('Please select a community for Community visibility.');
      return;
    }
    setSavingEdit(true);
    const updates = {
      title: editTitle.trim(),
      content: editContent.trim(),
      category: editCategory,
      image_url: editImageUrl.trim() || null,
      visibility: editVisibility,
      community_id: editVisibility === 'community' ? editCommunityId : editCommunityId ?? null,
    };
    if (!supabaseReady) {
      updateLocalPost(editingPostId, updates);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === editingPostId ? { ...p, ...updates, updated_at: new Date().toISOString() } : p,
        ),
      );
      setEditingPostId(null);
      setSavingEdit(false);
      return;
    }
    const { error: updErr } = await supabase
      .from('posts')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', editingPostId)
      .eq('author_id', user.id);
    setSavingEdit(false);
    if (!updErr) {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === editingPostId ? { ...p, ...updates, updated_at: new Date().toISOString() } : p,
        ),
      );
      setEditingPostId(null);
    }
  };

  const likePost = async (id: string) => {
    if (!supabaseReady) {
      const res = toggleLocalPostLike(id);
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (res.liked) next.add(id);
        else next.delete(id);
        return next;
      });
      setPosts((prev) => prev.map((p) => (p.id === id ? { ...p, likes: res.likes } : p)));
      return;
    }
    const { data, error: rpcErr } = await supabase.rpc('toggle_post_like', { p_post_id: id });
    if (!rpcErr && Array.isArray(data) && data[0]) {
      const row = data[0] as { liked: boolean; likes: number };
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (row.liked) next.add(id);
        else next.delete(id);
        return next;
      });
      setPosts((prev) => prev.map((p) => (p.id === id ? { ...p, likes: row.likes } : p)));
    }
  };

  const deletePost = async (post: Post) => {
    if (post.author_id !== user.id) return;
    if (!window.confirm('Delete this post?')) return;
    if (!supabaseReady) {
      deleteLocalPost(post.id);
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      return;
    }
    const { error: delErr } = await supabase.from('posts').delete().eq('id', post.id).eq('author_id', user.id);
    if (!delErr) setPosts((prev) => prev.filter((p) => p.id !== post.id));
  };

  return (
    <div className="feed-page">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImageUpload(f, 'compose');
          e.target.value = '';
        }}
      />
      <div className="feed-header">
        <div>
          <p className="eyebrow">
            <span className="eyebrow-dot" />
            MY WORKSPACE / FEED
          </p>
          <h1>My Feed</h1>
          <p className="lead">
            Log learning milestones, experiments, and daily project progress. Posts start Private by default — share with a Community or publish to Public anytime.
          </p>
        </div>
        <div className="button-row">
          <button type="button" className="outline-button" onClick={() => onNavigate('/explore?type=posts')}>
            <Compass size={15} /> Explore Public Feed
          </button>
          <button type="button" className="dark-button" onClick={() => setComposing(!composing)}>
            {composing ? (
              <>
                <X size={16} /> Cancel
              </>
            ) : (
              <>
                <Plus size={16} /> New Post
              </>
            )}
          </button>
        </div>
      </div>

      {composing && (
        <form className="feed-composer" onSubmit={submit}>
          <VisibilityToggle
            value={visibility}
            onChange={setVisibility}
            communityId={communityId}
            onCommunityChange={setCommunityId}
            onNavigate={onNavigate}
          />

          <label className="composer-label" style={{ marginBottom: 12 }}>
            <span>Title (optional)</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Short headline for this update..."
            />
          </label>

          <div className="composer-top">
            <div className="composer-avatar">
              <PenLine size={20} />
            </div>
            <textarea
              className="composer-textarea"
              placeholder="What did you work on today?"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={4}
              required
            />
          </div>
          <div className="composer-fields">
            <label>
              <span>Category</span>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                {postCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ gridColumn: 'span 2' }}>
              <span>
                Image <em>(optional)</em>
              </span>
              <div className="image-input-row">
                <input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="Image URL or upload" />
                <button
                  type="button"
                  className="upload-mini-btn"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingImg}
                >
                  {uploadingImg ? <Loader2 size={14} className="spin" /> : <ImageIcon size={14} />}
                </button>
              </div>
            </label>
          </div>
          {imageUrl.trim() && <StorageImage className="block-preview" src={imageUrl} />}
          {error && (
            <p className="form-error">
              <X size={15} /> {error}
            </p>
          )}
          <div className="composer-actions">
            <button type="button" className="outline-button" onClick={() => setImageUrl('')}>
              {imageUrl ? 'Remove image' : 'No image'}
            </button>
            <button className="dark-button" type="submit" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 size={16} className="spin" /> Posting...
                </>
              ) : (
                <>
                  <Send size={16} /> Save Post
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {loading && (
        <div className="feed-empty">
          <Loader2 size={28} className="spin" />
          <p>Loading your posts...</p>
        </div>
      )}
      {!loading && posts.length === 0 && (
        <div className="feed-empty">
          <PenLine size={32} />
          <p>No posts yet. Click &ldquo;New Post&rdquo; to log your first update!</p>
        </div>
      )}
      {!loading && posts.length > 0 && (
        <div className="feed-list">
          {posts.map((post) => {
            const isOwner = post.author_id === user.id;
            const authorName = post.author?.display_name || user.displayName;
            const isEditing = editingPostId === post.id;

            if (isEditing) {
              return (
                <form className="feed-composer" key={post.id} onSubmit={savePostEdit}>
                  <VisibilityToggle
                    value={editVisibility}
                    onChange={setEditVisibility}
                    communityId={editCommunityId}
                    onCommunityChange={setEditCommunityId}
                    onNavigate={onNavigate}
                  />
                  <label className="composer-label" style={{ marginBottom: 12 }}>
                    <span>Title (optional)</span>
                    <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
                  </label>
                  <label className="composer-label" style={{ marginBottom: 12 }}>
                    <span>Content</span>
                    <textarea
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      rows={4}
                      required
                    />
                  </label>
                  <div className="composer-fields">
                    <label>
                      <span>Category</span>
                      <select value={editCategory} onChange={(e) => setEditCategory(e.target.value)}>
                        {postCategories.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label style={{ gridColumn: 'span 2' }}>
                      <span>Image URL</span>
                      <input value={editImageUrl} onChange={(e) => setEditImageUrl(e.target.value)} />
                    </label>
                  </div>
                  <div className="composer-actions">
                    <button type="button" className="outline-button" onClick={() => setEditingPostId(null)}>
                      Cancel
                    </button>
                    <button type="submit" className="dark-button" disabled={savingEdit}>
                      {savingEdit ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                </form>
              );
            }

            return (
              <article className="feed-card" key={post.id}>
                <div className="feed-card-head">
                  {user.avatarUrl ? (
                    <StorageImage src={user.avatarUrl} className="feed-avatar-img" />
                  ) : (
                    <div className="feed-avatar">{authorName.charAt(0).toUpperCase()}</div>
                  )}
                  <div className="feed-meta">
                    <strong>{authorName}</strong>
                    <span className="feed-time">
                      <CircleDot size={10} /> {timeAgo(post.created_at)}
                    </span>
                  </div>
                  <VisibilityBadge visibility={post.visibility} />
                  <span className={`feed-category ${post.category.toLowerCase()}`}>{post.category}</span>
                  {isOwner && (
                    <div className="feed-owner-actions">
                      <button
                        type="button"
                        className="doc-edit-btn"
                        onClick={() => startEdit(post)}
                        title="Edit post"
                      >
                        <PenLine size={14} /> Edit
                      </button>
                      <button
                        type="button"
                        className="feed-delete"
                        onClick={() => deletePost(post)}
                        title="Delete post"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  )}
                </div>
                {post.title && <h3 className="feed-post-title">{post.title}</h3>}
                <p className="feed-content">{post.content}</p>
                {post.image_url && <StorageImage className="feed-image" src={post.image_url} loading="lazy" />}
                <div className="feed-actions">
                  <button
                    type="button"
                    className={likedIds.has(post.id) ? 'feed-like liked' : 'feed-like'}
                    onClick={() => likePost(post.id)}
                  >
                    <Heart size={16} fill={likedIds.has(post.id) ? 'currentColor' : 'none'} /> {post.likes}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------- Profile Page (profiles: id, display_name, avatar_url, bio) ----------

export function ProfilePage({
  onNavigate,
  onSignOut,
}: {
  onNavigate: (path: string) => void;
  onSignOut: () => void;
}) {
  const { user, isSuperAdmin, expiresAt, refreshLocalAuth } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarFileRef = useRef<HTMLInputElement>(null);

  const [remainingText, setRemainingText] = useState(() =>
    expiresAt ? formatRemainingTime(expiresAt - Date.now()) : 'Active',
  );

  useEffect(() => {
    if (user) {
      setDisplayName(user.displayName);
      setAvatarUrl(user.avatarUrl ?? '');
      setBio(user.bio ?? '');
    }
  }, [user]);

  useEffect(() => {
    if (!expiresAt) return;
    const update = () => setRemainingText(formatRemainingTime(expiresAt - Date.now()));
    update();
    const id = window.setInterval(update, 30000);
    return () => window.clearInterval(id);
  }, [expiresAt]);

  if (!user) return null;

  const handleAvatarUpload = async (file: File) => {
    setUploadingAvatar(true);
    const url = await uploadImage(file, { scope: 'avatars', userId: user.id });
    setUploadingAvatar(false);
    if (url) setAvatarUrl(url);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    setErrorMsg(null);
    if (!displayName.trim()) {
      setErrorMsg('Display name is required.');
      return;
    }
    setSaving(true);
    if (!supabaseReady) {
      updateLocalProfile({
        display_name: displayName.trim(),
        avatar_url: avatarUrl.trim() || null,
        bio: bio.trim(),
      });
      refreshLocalAuth?.();
      setSaving(false);
      setSavedMsg('Profile updated.');
      return;
    }
    const { error } = await supabase
      .from('profiles')
      .upsert({
        id: user.id,
        display_name: displayName.trim(),
        avatar_url: avatarUrl.trim() || null,
        bio: bio.trim(),
        updated_at: new Date().toISOString(),
      });
    setSaving(false);
    if (error) {
      setErrorMsg('Could not update profile. Please try again.');
      return;
    }
    refreshLocalAuth?.();
    setSavedMsg('Profile updated.');
  };

  return (
    <div className="page-wrap">
      <PageIntro
        eyebrow="MY PROFILE"
        title={user.displayName}
        description="Your member profile appears alongside your Public projects, learning notes, and updates, as well as inside any communities you join."
      />

      <div className="profile-card">
        <div className="profile-head">
          {avatarUrl ? (
            <StorageImage src={avatarUrl} className="about-avatar" />
          ) : (
            <div className="about-avatar-placeholder">{(displayName || user.displayName).charAt(0).toUpperCase()}</div>
          )}
          <div className="profile-identity">
            <div className="profile-title-row">
              <h2>{user.displayName}</h2>
              <span className={`role-badge ${isSuperAdmin ? 'admin' : 'user'}`}>
                {isSuperAdmin ? 'Super Admin' : 'Member'}
              </span>
            </div>
            <p className="profile-email">
              <Mail size={14} /> {user.email} <span className="muted-tag">(private to you)</span>
            </p>
            <p className="profile-session">
              <Clock size={14} /> Session auto-expires in {remainingText}
            </p>
          </div>
        </div>

        <form className="about-form" onSubmit={handleSaveProfile} style={{ boxShadow: 'none' }}>
          <input
            ref={avatarFileRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleAvatarUpload(f);
              e.target.value = '';
            }}
          />
          <div className="button-row">
            <button
              type="button"
              className="outline-button"
              onClick={() => avatarFileRef.current?.click()}
              disabled={uploadingAvatar}
            >
              {uploadingAvatar ? (
                <>
                  <Loader2 size={14} className="spin" /> Uploading...
                </>
              ) : (
                <>
                  <ImageIcon size={14} /> Upload Avatar
                </>
              )}
            </button>
            {avatarUrl && (
              <button type="button" className="outline-button" onClick={() => setAvatarUrl('')}>
                Remove Avatar
              </button>
            )}
          </div>

          <label className="composer-label">
            <span>Display Name</span>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
              required
            />
          </label>

          <label className="composer-label">
            <span>Avatar URL (optional)</span>
            <input
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://... or upload above"
            />
          </label>

          <label className="composer-label">
            <span>Bio</span>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="What projects, topics, or skills are you exploring?"
              rows={3}
            />
          </label>

          {errorMsg && (
            <p className="form-error">
              <X size={15} /> {errorMsg}
            </p>
          )}
          {savedMsg && (
            <p className="form-success">
              <Check size={15} /> {savedMsg}
            </p>
          )}

          <div className="button-row">
            <button type="submit" className="dark-button" disabled={saving}>
              {saving ? (
                <>
                  <Loader2 size={15} className="spin" /> Saving...
                </>
              ) : (
                <>
                  <Check size={15} /> Save Profile
                </>
              )}
            </button>
          </div>
        </form>

        <div className="profile-permissions">
          <p className="eyebrow">YOUR WORKSPACE &amp; CAPABILITIES</p>
          <ul>
            <li>
              <Check size={15} /> Document personal projects and learning on your own — no community required
            </li>
            <li>
              <Check size={15} /> Join or create Communities (classes, clubs, courses, or groups) as a Teacher or Student
            </li>
            <li>
              <Check size={15} /> Set each item to Private (only you), Community (members of a group), or Public (all logged-in members)
            </li>
            <li>
              <Check size={15} /> Customize project sections, attach 3D models (.stl, .obj, .glb, .gltf), and submit to community assignments
            </li>
            {isSuperAdmin && (
              <li>
                <Shield size={15} /> Super Admin: Can remove abusive Public content via Moderation
              </li>
            )}
          </ul>
        </div>

        <div className="button-row">
          <button type="button" className="outline-button" onClick={() => onNavigate('/communities')}>
            <Users size={15} /> Communities
          </button>
          <button type="button" className="outline-button" onClick={() => onNavigate('/docs')}>
            <BookOpen size={15} /> My Docs
          </button>
          <button type="button" className="outline-button" onClick={() => onNavigate('/projects')}>
            <Package size={15} /> My Projects
          </button>
          <button type="button" className="outline-button" onClick={() => onNavigate('/feed')}>
            <Sparkles size={15} /> My Feed
          </button>
          {isSuperAdmin && (
            <button type="button" className="light-button" onClick={() => onNavigate('/admin')}>
              <Shield size={15} /> Moderation
            </button>
          )}
          <button type="button" className="outline-button" onClick={onSignOut}>
            <LogOut size={15} /> Log out
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- Optional About & Contact Pages (Preserved for compatibility) ----------

export function AboutPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user } = useAuth();
  const [about, setAbout] = useState<UserAbout | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    if (!supabaseReady) {
      setAbout(getLocalAbout(user.id));
      setLoading(false);
      return;
    }
    setLoading(false);
  }, [user]);

  if (!user) return null;
  if (loading) {
    return (
      <div className="page-wrap">
        <Loader2 size={28} className="spin" />
      </div>
    );
  }

  if (about && about.display_name) {
    return (
      <div className="page-wrap">
        <PageIntro eyebrow="ABOUT ME" title={about.display_name} description={about.tagline || about.bio} />
        <div className="about-edit-btn">
          <button type="button" className="outline-button" onClick={() => onNavigate('/about/edit')}>
            <PenLine size={14} /> Edit My About Page
          </button>
        </div>
        <section className="about-grid">
          <div className="about-index">01</div>
          <div>
            <h2>Who I Am</h2>
            <p className="body-copy">{about.bio}</p>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="page-wrap">
      <PageIntro
        eyebrow="ABOUT ME"
        title={user.displayName}
        description={user.bio || 'Manage your bio and avatar in Profile, or add extended About details below.'}
      />
      <div className="button-row">
        <button type="button" className="dark-button" onClick={() => onNavigate('/profile')}>
          <UserCircle size={15} /> Open Profile
        </button>
        <button type="button" className="outline-button" onClick={() => onNavigate('/about/edit')}>
          <PenLine size={15} /> Extended About
        </button>
      </div>
    </div>
  );
}

export function AboutEditPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [tagline, setTagline] = useState('');
  const [bio, setBio] = useState(user?.bio ?? '');

  if (!user) return null;

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!supabaseReady) {
      saveLocalAbout({
        user_id: user.id,
        display_name: displayName.trim() || user.displayName,
        tagline: tagline.trim(),
        bio: bio.trim(),
        location: '',
        age: '',
        role_label: '',
        skills: [],
        education: [],
        interests: [],
        avatar_url: user.avatarUrl,
        updated_at: new Date().toISOString(),
      });
    }
    onNavigate('/about');
  };

  return (
    <div className="doc-create-page">
      <button type="button" className="back-link" onClick={() => onNavigate('/about')}>
        <ArrowLeft size={16} /> Back to About
      </button>
      <PageIntro eyebrow="ABOUT ME" title="Edit About" description="Add optional background notes." />
      <form className="about-form" onSubmit={save}>
        <label className="composer-label">
          <span>Display Name</span>
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
        </label>
        <label className="composer-label">
          <span>Tagline</span>
          <input value={tagline} onChange={(e) => setTagline(e.target.value)} />
        </label>
        <label className="composer-label">
          <span>Bio</span>
          <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={4} />
        </label>
        <button className="dark-button" type="submit">
          <Check size={16} /> Save
        </button>
      </form>
    </div>
  );
}

export function ContactPage() {
  const { user } = useAuth();
  const [name, setName] = useState(user?.displayName ?? '');
  const [senderEmail, setSenderEmail] = useState(user?.email ?? '');
  const [reason, setReason] = useState('Collaboration');
  const [message, setMessage] = useState('');
  const [mailtoHref, setMailtoHref] = useState<string | null>(null);

  if (!user) return null;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const subject = encodeURIComponent(`[Druk Lab - ${reason}] Message from ${name.trim()}`);
    const body = encodeURIComponent(
      `Name: ${name.trim()}\nEmail: ${senderEmail.trim()}\nReason: ${reason}\n\n${message.trim()}`,
    );
    const href = `mailto:${SUPER_ADMIN_EMAIL}?subject=${subject}&body=${body}`;
    setMailtoHref(href);
    window.location.href = href;
  };

  return (
    <div className="contact-page">
      <div className="contact-copy">
        <p className="eyebrow">
          <span className="eyebrow-dot" />
          GET IN TOUCH
        </p>
        <h1>
          Let&apos;s
          <br />
          <em>connect.</em>
        </h1>
        <p>Questions about Druk Lab or moderation requests? Reach out below.</p>
        <div className="contact-details">
          <span>Druk Lab Community</span>
          <span>Bhutan</span>
          <span>{SUPER_ADMIN_EMAIL}</span>
        </div>
      </div>
      <form className="contact-form" onSubmit={handleSubmit}>
        <div className="form-row">
          <label>
            Name
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
          </label>
          <label>
            Email
            <input
              required
              type="email"
              value={senderEmail}
              onChange={(e) => setSenderEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </label>
        </div>
        <label>
          Reason
          <select value={reason} onChange={(e) => setReason(e.target.value)}>
            <option>Collaboration</option>
            <option>Project</option>
            <option>Moderation Report</option>
            <option>Other</option>
          </select>
        </label>
        <label>
          Message
          <textarea
            required
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Write your message..."
            rows={6}
          />
        </label>
        <button className="dark-button" type="submit">
          {mailtoHref ? 'Email Draft Opened' : 'Send Message'} {mailtoHref ? <Check size={16} /> : <Send size={16} />}
        </button>
      </form>
    </div>
  );
}

// ---------- Super-Admin Moderation Page ----------

export function AdminPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user, isSuperAdmin } = useAuth();
  const [logs, setLogs] = useState<SignInEntry[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [publicDocs, setPublicDocs] = useState<DocPage[]>([]);
  const [publicProjects, setPublicProjects] = useState<ProjectEntry[]>([]);
  const [publicPosts, setPublicPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'moderation' | 'signin' | 'users'>('moderation');

  useEffect(() => {
    if (!user || !isSuperAdmin) {
      setLoading(false);
      return;
    }
    if (!supabaseReady) {
      const localData = getLocalSuperAdminData();
      setLogs(localData.logs);
      setProfiles(localData.profiles);
      setPublicDocs(localData.publicDocs);
      setPublicProjects(localData.publicProjects);
      setPublicPosts(localData.publicPosts);
      setLoading(false);
      return;
    }
    Promise.all([
      supabase.from('sign_in_log').select('id, email, signed_in_at').order('signed_in_at', { ascending: false }).limit(100),
      supabase.from('profiles').select('id, display_name, avatar_url, bio, role, created_at').order('created_at', { ascending: false }),
      supabase.from('docs').select('id, author_id, title, slug, description, content, blocks, icon_name, color, visibility, created_at, updated_at').eq('visibility', 'public'),
      supabase.from('projects').select('*').eq('visibility', 'public'),
      supabase.from('posts').select('id, author_id, title, content, category, image_url, likes, visibility, created_at, updated_at').eq('visibility', 'public'),
    ]).then(([logRes, profRes, docsRes, projRes, postsRes]) => {
      setLogs((logRes.data as SignInEntry[]) ?? []);
      setProfiles((profRes.data as Profile[]) ?? []);
      setPublicDocs((docsRes.data as DocPage[]) ?? []);
      setPublicProjects((projRes.data as ProjectEntry[]) ?? []);
      setPublicPosts((postsRes.data as Post[]) ?? []);
      setLoading(false);
    });
  }, [user, isSuperAdmin]);

  if (!user) return null;
  if (!isSuperAdmin) {
    return (
      <div className="doc-create-page">
        <button type="button" className="back-link" onClick={() => onNavigate('/')}>
          <ArrowLeft size={16} /> Back to home
        </button>
        <div className="feed-empty">
          <Shield size={32} />
          <p>This moderation area is restricted to the super-admin role.</p>
        </div>
      </div>
    );
  }

  const removePublicItem = async (kind: 'docs' | 'projects' | 'posts', id: string) => {
    if (!window.confirm('Remove this public item for moderation? This cannot be undone.')) return;
    if (!supabaseReady) {
      if (kind === 'docs') deleteLocalDoc(id);
      if (kind === 'projects') deleteLocalProject(id);
      if (kind === 'posts') deleteLocalPost(id);
    } else {
      const { error } = await supabase.from(kind).delete().eq('id', id);
      if (error) return;
    }
    if (kind === 'docs') setPublicDocs((prev) => prev.filter((d) => d.id !== id));
    if (kind === 'projects') setPublicProjects((prev) => prev.filter((p) => p.id !== id));
    if (kind === 'posts') setPublicPosts((prev) => prev.filter((p) => p.id !== id));
  };

  return (
    <div className="admin-page">
      <button type="button" className="back-link" onClick={() => onNavigate('/explore')}>
        <ArrowLeft size={16} /> Back to Explore
      </button>
      <div className="page-intro">
        <p className="eyebrow">
          <span className="eyebrow-dot" />
          SUPER-ADMIN MODERATION
        </p>
        <h1>Moderation</h1>
        <p className="lead">
          Super-admins can remove abusive Public content. Members&apos; Private items remain strictly invisible.
        </p>
      </div>

      <div className="admin-stats">
        <div className="admin-stat-card">
          <Users size={22} />
          <div>
            <strong>{profiles.length}</strong>
            <span>Members</span>
          </div>
        </div>
        <div className="admin-stat-card">
          <Globe2 size={22} />
          <div>
            <strong>{publicDocs.length + publicProjects.length + publicPosts.length}</strong>
            <span>Public Items</span>
          </div>
        </div>
        <div className="admin-stat-card">
          <Shield size={22} />
          <div>
            <strong>{logs.length}</strong>
            <span>Sign-ins Logged</span>
          </div>
        </div>
      </div>

      <div className="admin-tabs">
        <button type="button" className={tab === 'moderation' ? 'active' : ''} onClick={() => setTab('moderation')}>
          Public Content
        </button>
        <button type="button" className={tab === 'users' ? 'active' : ''} onClick={() => setTab('users')}>
          Members
        </button>
        <button type="button" className={tab === 'signin' ? 'active' : ''} onClick={() => setTab('signin')}>
          Sign-in Log
        </button>
      </div>

      {loading && (
        <div className="feed-empty">
          <Loader2 size={28} className="spin" />
        </div>
      )}

      {!loading && tab === 'moderation' && (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Title / Content</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {publicDocs.map((d) => (
                <tr key={`d-${d.id}`}>
                  <td>Doc</td>
                  <td>{d.title}</td>
                  <td>
                    <button type="button" className="doc-delete-btn" onClick={() => removePublicItem('docs', d.id)}>
                      <Trash2 size={13} /> Remove
                    </button>
                  </td>
                </tr>
              ))}
              {publicProjects.map((p) => (
                <tr key={`p-${p.id}`}>
                  <td>Project</td>
                  <td>{p.title}</td>
                  <td>
                    <button type="button" className="doc-delete-btn" onClick={() => removePublicItem('projects', p.id)}>
                      <Trash2 size={13} /> Remove
                    </button>
                  </td>
                </tr>
              ))}
              {publicPosts.map((p) => (
                <tr key={`post-${p.id}`}>
                  <td>Post</td>
                  <td>{p.title || p.content.slice(0, 80)}</td>
                  <td>
                    <button type="button" className="doc-delete-btn" onClick={() => removePublicItem('posts', p.id)}>
                      <Trash2 size={13} /> Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && tab === 'users' && (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Display Name</th>
                <th>Role</th>
                <th>Joined</th>
              </tr>
            </thead>
            <tbody>
              {profiles.map((p) => (
                <tr key={p.id}>
                  <td>{p.display_name || 'Member'}</td>
                  <td>
                    <span className={`role-badge ${p.role === 'super_admin' ? 'admin' : 'user'}`}>
                      {p.role === 'super_admin' ? 'super_admin' : 'member'}
                    </span>
                  </td>
                  <td>{new Date(p.created_at).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && tab === 'signin' && (
        <div className="admin-table-wrap">
          {logs.length === 0 ? (
            <div className="feed-empty">
              <CircleDot size={24} />
              <p>No sign-ins recorded yet.</p>
            </div>
          ) : (
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Signed In At</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((entry) => (
                  <tr key={entry.id}>
                    <td>{entry.email ?? 'Unknown'}</td>
                    <td>{new Date(entry.signed_in_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- Protected Search Overlay (Only returns content the user is allowed to see) ----------

export function SearchOverlay({
  onClose,
  onNavigate,
}: {
  onClose: () => void;
  onNavigate: (path: string) => void;
}) {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [docPages, setDocPages] = useState<DocPage[]>([]);
  const [projectItems, setProjectItems] = useState<ProjectEntry[]>([]);
  const [postItems, setPostItems] = useState<Post[]>([]);

  useEffect(() => {
    if (!user) return;
    if (!supabaseReady) {
      setDocPages(getLocalReadableDocs());
      setProjectItems(getLocalReadableProjects());
      setPostItems(getLocalReadablePosts());
      return;
    }
    // RLS on Supabase returns rows where author_id = auth.uid(), community member, or visibility = 'public'
    supabase
      .from('docs')
      .select('id, author_id, title, slug, description, content, visibility')
      .then(({ data }) => setDocPages((data as DocPage[]) ?? []));
    supabase
      .from('projects')
      .select('id, author_id, title, slug, description, content, visibility')
      .then(({ data }) => setProjectItems((data as ProjectEntry[]) ?? []));
    supabase
      .from('posts')
      .select('id, author_id, title, content, visibility')
      .then(({ data }) => setPostItems((data as Post[]) ?? []));
  }, [user]);

  const visLabel = (v: Visibility) =>
    v === 'public' ? 'Public' : v === 'community' ? 'Community' : 'Private';

  const allItems = useMemo(
    () =>
      user
        ? [
            ...docPages.map((d) => ({
              title: d.title,
              subtitle: `Doc · ${visLabel(d.visibility)} — ${d.description || d.content.slice(0, 60)}`,
              path: `/docs/${d.slug}`,
              searchable: `${d.title} ${d.description} ${d.content}`,
            })),
            ...projectItems.map((p) => ({
              title: p.title,
              subtitle: `Project · ${visLabel(p.visibility)} — ${p.description || p.content.slice(0, 60)}`,
              path: `/projects/${p.slug}`,
              searchable: `${p.title} ${p.description} ${p.content} ${p.category} ${(p.tags ?? []).join(' ')}`,
            })),
            ...postItems.map((p) => ({
              title: p.title || p.content.slice(0, 48),
              subtitle: `Post · ${visLabel(p.visibility)} — ${p.content.slice(0, 70)}`,
              path: p.author_id === user.id ? '/feed' : '/explore?type=posts',
              searchable: `${p.title} ${p.content}`,
            })),
            {
              title: 'Communities',
              subtitle: 'Classes, clubs, courses, assignments, and teacher reviews.',
              path: '/communities',
              searchable: 'communities classes clubs courses groups assignments',
            },
            {
              title: 'Explore Projects & Learning',
              subtitle: 'Browse and search Public docs, projects, and updates from members.',
              path: '/explore',
              searchable: 'explore public community browse',
            },
            {
              title: 'My Docs',
              subtitle: 'Your personal notes and learning guides.',
              path: '/docs',
              searchable: 'my docs documentation',
            },
            {
              title: 'My Projects',
              subtitle: 'Your personal and community project write-ups.',
              path: '/projects',
              searchable: 'my projects',
            },
            {
              title: 'My Feed',
              subtitle: 'Your progress logs and milestones.',
              path: '/feed',
              searchable: 'my feed posts updates',
            },
            {
              title: 'Profile',
              subtitle: 'Edit your display name, avatar, and bio.',
              path: '/profile',
              searchable: 'profile account bio avatar',
            },
          ]
        : [],
    [user, docPages, projectItems, postItems],
  );

  if (!user) return null;

  const q = query.trim().toLowerCase();
  const results = allItems.filter(
    (item) =>
      !q ||
      item.title.toLowerCase().includes(q) ||
      item.subtitle.toLowerCase().includes(q) ||
      item.searchable.toLowerCase().includes(q),
  );

  return (
    <div className="search-overlay" onMouseDown={onClose}>
      <div className="search-dialog" onMouseDown={(event) => event.stopPropagation()}>
        <div className="search-input">
          <Search size={20} />
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search your workspace and Public items..."
          />
          <kbd>ESC</kbd>
        </div>
        <div className="search-results">
          {results.map((item) => (
            <button
              type="button"
              key={`${item.path}-${item.title}`}
              onClick={() => {
                onNavigate(item.path);
                onClose();
              }}
            >
              <span>
                <strong>{item.title}</strong>
                <small>{item.subtitle}</small>
              </span>
              <ArrowUpRight size={17} />
            </button>
          ))}
        </div>
        <div className="search-hint">
          Shows your workspace, your communities, and Public member items · Press <kbd>⌘ K</kbd> anytime
        </div>
      </div>
    </div>
  );
}
