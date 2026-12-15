import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  Circle,
  Compass,
  Flame,
  FolderKanban,
  Globe2,
  Heart,
  Lock,
  PenLine,
  Plus,
  Sparkles,
  Users,
} from 'lucide-react';
import type { DocPage, Post, Profile, ProjectEntry, Visibility } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { KnowledgeSphereCanvas } from '@/components/PublicHome';
import { AuthorBadge, VisibilityBadge } from '@/components/ProtectedPages';
import { supabase, supabaseReady } from '@/lib/supabase';
import {
  getLocalExploreDocs,
  getLocalExplorePosts,
  getLocalExploreProjects,
  getLocalMyDocs,
  getLocalMyPosts,
  getLocalMyProjects,
} from '@/lib/localStore';

type RecentDraftItem = {
  id: string;
  type: 'doc' | 'project' | 'post';
  title: string;
  visibility: Visibility;
  updatedAt: string;
  path: string;
};

type CommunityItem = {
  id: string;
  type: 'doc' | 'project' | 'post';
  title: string;
  subtitle: string;
  author?: Pick<Profile, 'id' | 'display_name' | 'avatar_url' | 'bio'>;
  likes: number | null;
  updatedAt: string;
  path: string;
};

function getTimeGreeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function toLocalDateKey(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatEditedAgo(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 'edited recently';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'edited just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `edited ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `edited ${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `edited ${diffDays}d ago`;
  return `edited ${new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

function formatShortDate(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '';
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function isWithinDays(iso: string, days: number): boolean {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts <= days * 24 * 60 * 60 * 1000;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function SignedInHomePage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user } = useAuth();
  const [myDocs, setMyDocs] = useState<DocPage[]>([]);
  const [myProjects, setMyProjects] = useState<ProjectEntry[]>([]);
  const [myPosts, setMyPosts] = useState<Post[]>([]);
  const [communityDocs, setCommunityDocs] = useState<DocPage[]>([]);
  const [communityProjects, setCommunityProjects] = useState<ProjectEntry[]>([]);
  const [communityPosts, setCommunityPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [hoveredDayInfo, setHoveredDayInfo] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function loadDashboard() {
      if (!user) return;

      if (!supabaseReady) {
        const ownDocs = getLocalMyDocs();
        const ownProjects = getLocalMyProjects();
        const ownPosts = getLocalMyPosts();

        // Strictly Public items from other members only
        const pubDocs = getLocalExploreDocs().filter(
          (d) => d.visibility === 'public' && d.author_id !== user.id,
        );
        const pubProjects = getLocalExploreProjects().filter(
          (p) => p.visibility === 'public' && p.author_id !== user.id,
        );
        const pubPosts = getLocalExplorePosts().filter(
          (p) => p.visibility === 'public' && p.author_id !== user.id,
        );

        if (!cancelled) {
          setMyDocs(ownDocs);
          setMyProjects(ownProjects);
          setMyPosts(ownPosts);
          setCommunityDocs(pubDocs);
          setCommunityProjects(pubProjects);
          setCommunityPosts(pubPosts);
          setLoading(false);
        }
        return;
      }

      const [
        ownDocsRes,
        ownProjRes,
        ownPostsRes,
        pubDocsRes,
        pubProjRes,
        pubPostsRes,
      ] = await Promise.all([
        supabase
          .from('docs')
          .select('id, author_id, title, slug, description, icon_name, color, visibility, created_at, updated_at')
          .eq('author_id', user.id)
          .order('updated_at', { ascending: false }),
        supabase
          .from('projects')
          .select('id, author_id, slug, title, description, category, icon_name, color, visibility, created_at, updated_at')
          .eq('author_id', user.id)
          .order('updated_at', { ascending: false }),
        supabase
          .from('posts')
          .select('id, author_id, title, content, category, image_url, likes, visibility, created_at, updated_at')
          .eq('author_id', user.id)
          .order('updated_at', { ascending: false }),
        supabase
          .from('docs')
          .select('id, author_id, title, slug, description, icon_name, color, visibility, created_at, updated_at')
          .eq('visibility', 'public')
          .neq('author_id', user.id)
          .order('updated_at', { ascending: false })
          .limit(8),
        supabase
          .from('projects')
          .select('id, author_id, slug, title, description, category, icon_name, color, visibility, created_at, updated_at')
          .eq('visibility', 'public')
          .neq('author_id', user.id)
          .order('updated_at', { ascending: false })
          .limit(8),
        supabase
          .from('posts')
          .select('id, author_id, title, content, category, image_url, likes, visibility, created_at, updated_at')
          .eq('visibility', 'public')
          .neq('author_id', user.id)
          .order('created_at', { ascending: false })
          .limit(8),
      ]);

      const rawPubDocs = ((pubDocsRes.data as DocPage[]) ?? []).filter(
        (d) => d.visibility === 'public' && d.author_id !== user.id,
      );
      const rawPubProjs = ((pubProjRes.data as ProjectEntry[]) ?? []).filter(
        (p) => p.visibility === 'public' && p.author_id !== user.id,
      );
      const rawPubPosts = ((pubPostsRes.data as Post[]) ?? []).filter(
        (p) => p.visibility === 'public' && p.author_id !== user.id,
      );

      const authorIds = Array.from(
        new Set([
          ...rawPubDocs.map((d) => d.author_id),
          ...rawPubProjs.map((p) => p.author_id),
          ...rawPubPosts.map((p) => p.author_id),
        ]),
      ).filter(Boolean);

      const profMap = new Map<string, Profile>();
      if (authorIds.length > 0) {
        const { data: profData } = await supabase
          .from('profiles')
          .select('id, display_name, avatar_url, bio, created_at')
          .in('id', authorIds);
        for (const row of (profData as Profile[]) ?? []) {
          profMap.set(row.id, row);
        }
      }

      if (!cancelled) {
        setMyDocs((ownDocsRes.data as DocPage[]) ?? []);
        setMyProjects((ownProjRes.data as ProjectEntry[]) ?? []);
        setMyPosts((ownPostsRes.data as Post[]) ?? []);
        setCommunityDocs(rawPubDocs.map((d) => ({ ...d, author: profMap.get(d.author_id) })));
        setCommunityProjects(rawPubProjs.map((p) => ({ ...p, author: profMap.get(p.author_id) })));
        setCommunityPosts(rawPubPosts.map((p) => ({ ...p, author: profMap.get(p.author_id) })));
        setLoading(false);
      }
    }

    void loadDashboard();

    return () => {
      cancelled = true;
    };
  }, [user]);

  const stats = useMemo(() => {
    const docsWeek = myDocs.filter((d) => isWithinDays(d.updated_at || d.created_at, 7)).length;
    const projectsWeek = myProjects.filter((p) =>
      isWithinDays(p.updated_at || p.created_at, 7),
    ).length;
    const postsWeek = myPosts.filter((p) => isWithinDays(p.updated_at || p.created_at, 7)).length;

    const allOwn = [...myDocs, ...myProjects, ...myPosts];
    const publicCount = allOwn.filter((item) => item.visibility === 'public').length;
    const communityCount = allOwn.filter((item) => item.visibility === 'community').length;
    const privateCount = allOwn.length - publicCount - communityCount;
    const publicPct = allOwn.length > 0 ? Math.round((publicCount / allOwn.length) * 100) : 0;

    return {
      docsCount: myDocs.length,
      docsWeek,
      projectsCount: myProjects.length,
      projectsWeek,
      postsCount: myPosts.length,
      postsWeek,
      publicCount,
      communityCount,
      privateCount,
      publicPct,
      totalCount: allOwn.length,
    };
  }, [myDocs, myProjects, myPosts]);

  const recentDrafts = useMemo<RecentDraftItem[]>(() => {
    const combined: RecentDraftItem[] = [
      ...myDocs.map((d) => ({
        id: `doc-${d.id}`,
        type: 'doc' as const,
        title: d.title || 'Untitled Doc',
        visibility: d.visibility,
        updatedAt: d.updated_at || d.created_at,
        path: `/docs/${d.slug}/edit`,
      })),
      ...myProjects.map((p) => ({
        id: `proj-${p.id}`,
        type: 'project' as const,
        title: p.title || 'Untitled Project',
        visibility: p.visibility,
        updatedAt: p.updated_at || p.created_at,
        path: `/projects/${p.slug}/edit`,
      })),
      ...myPosts.map((p) => ({
        id: `post-${p.id}`,
        type: 'post' as const,
        title: p.title?.trim() || p.content.slice(0, 52) || 'Work Update',
        visibility: p.visibility,
        updatedAt: p.updated_at || p.created_at,
        path: '/feed',
      })),
    ];

    combined.sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );
    return combined.slice(0, 3);
  }, [myDocs, myProjects, myPosts]);

  const activity = useMemo(() => {
    const countsByDay = new Map<string, number>();

    const recordDay = (iso: string) => {
      const key = toLocalDateKey(iso);
      if (!key) return;
      countsByDay.set(key, (countsByDay.get(key) ?? 0) + 1);
    };

    for (const item of [...myDocs, ...myProjects, ...myPosts]) {
      const createdKey = toLocalDateKey(item.created_at);
      const updatedKey = toLocalDateKey(item.updated_at);
      if (createdKey) recordDay(item.created_at);
      if (updatedKey && updatedKey !== createdKey) recordDay(item.updated_at);
    }

    // Calculate current daily streak (continuous days ending today or yesterday)
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const dayKeyOffset = (offset: number) => {
      const d = new Date(today);
      d.setDate(d.getDate() - offset);
      return toLocalDateKey(d);
    };

    let streak = 0;
    const todayHasActivity = (countsByDay.get(dayKeyOffset(0)) ?? 0) > 0;
    const yesterdayHasActivity = (countsByDay.get(dayKeyOffset(1)) ?? 0) > 0;

    if (todayHasActivity || yesterdayHasActivity) {
      let cursor = todayHasActivity ? 0 : 1;
      while ((countsByDay.get(dayKeyOffset(cursor)) ?? 0) > 0) {
        streak += 1;
        cursor += 1;
      }
    }

    // Build 16-week Sunday-Saturday grid ending in current week
    const weeksCount = 16;
    const todayDow = today.getDay(); // 0 (Sun) .. 6 (Sat)
    const gridStart = new Date(today);
    gridStart.setDate(today.getDate() - ((weeksCount - 1) * 7 + todayDow));
    gridStart.setHours(0, 0, 0, 0);

    type HeatmapCell = {
      key: string;
      count: number;
      level: 0 | 1 | 2 | 3;
      isFuture: boolean;
      label: string;
    };

    const weeks: { monthLabel: string; days: HeatmapCell[] }[] = [];
    let lastMonth = -1;
    let activeDaysInWindow = 0;

    for (let w = 0; w < weeksCount; w++) {
      const days: HeatmapCell[] = [];
      let monthLabel = '';

      for (let d = 0; d < 7; d++) {
        const cellDate = new Date(gridStart);
        cellDate.setDate(gridStart.getDate() + w * 7 + d);
        cellDate.setHours(0, 0, 0, 0);

        const key = toLocalDateKey(cellDate);
        const isFuture = cellDate.getTime() > today.getTime();
        const count = isFuture ? 0 : countsByDay.get(key) ?? 0;
        if (count > 0) activeDaysInWindow += 1;

        const level: 0 | 1 | 2 | 3 =
          count === 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : 3;

        if (d === 0 && cellDate.getMonth() !== lastMonth && !isFuture) {
          monthLabel = MONTH_NAMES[cellDate.getMonth()];
          lastMonth = cellDate.getMonth();
        }

        const formattedDate = cellDate.toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
        });
        const label = isFuture
          ? formattedDate
          : count === 0
            ? `No entries on ${formattedDate}`
            : `${count} ${count === 1 ? 'entry' : 'entries'} on ${formattedDate}`;

        days.push({ key, count, level, isFuture, label });
      }

      weeks.push({ monthLabel, days });
    }

    return { weeks, streak, activeDaysInWindow };
  }, [myDocs, myProjects, myPosts]);

  const communityFeed = useMemo<CommunityItem[]>(() => {
    if (!user) return [];
    const items: CommunityItem[] = [
      ...communityDocs
        .filter((d) => d.visibility === 'public' && d.author_id !== user.id)
        .map((d) => ({
          id: `c-doc-${d.id}`,
          type: 'doc' as const,
          title: d.title,
          subtitle: d.description || 'Public doc',
          author: d.author,
          likes: null,
          updatedAt: d.updated_at || d.created_at,
          path: `/docs/${d.slug}`,
        })),
      ...communityProjects
        .filter((p) => p.visibility === 'public' && p.author_id !== user.id)
        .map((p) => ({
          id: `c-proj-${p.id}`,
          type: 'project' as const,
          title: p.title,
          subtitle: p.category || 'Project',
          author: p.author,
          likes: null,
          updatedAt: p.updated_at || p.created_at,
          path: `/projects/${p.slug}`,
        })),
      ...communityPosts
        .filter((p) => p.visibility === 'public' && p.author_id !== user.id)
        .map((p) => ({
          id: `c-post-${p.id}`,
          type: 'post' as const,
          title: p.title?.trim() || p.content.slice(0, 64) || 'Community update',
          subtitle: p.category || 'Post',
          author: p.author,
          likes: p.likes ?? 0,
          updatedAt: p.created_at || p.updated_at,
          path: '/explore?type=posts',
        })),
    ];

    items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    return items.slice(0, 8);
  }, [communityDocs, communityProjects, communityPosts, user]);

  const checklist = useMemo(() => {
    const hasAvatar = Boolean(user?.avatarUrl);
    const hasDoc = myDocs.length > 0;
    const hasPost = myPosts.length > 0;
    const hasPublic = stats.publicCount > 0;

    const firstPrivatePath =
      myDocs.length > 0 ? '/docs' : myProjects.length > 0 ? '/projects' : myPosts.length > 0 ? '/feed' : '/docs/new';

    const steps = [
      {
        id: 'avatar',
        label: 'Add avatar',
        hint: 'Personalize your public author chip',
        done: hasAvatar,
        path: '/profile',
      },
      {
        id: 'doc',
        label: 'Write first doc',
        hint: 'Capture learning notes, guides, or research',
        done: hasDoc,
        path: '/docs/new',
      },
      {
        id: 'post',
        label: 'Post first update',
        hint: 'Log a quick project milestone or reflection',
        done: hasPost,
        path: '/feed?compose=1',
      },
      {
        id: 'public',
        label: 'Share an item',
        hint: 'Share a project, doc, or post with a Community or Explore',
        done: hasPublic || stats.communityCount > 0,
        path: firstPrivatePath,
      },
    ];

    const completed = steps.filter((s) => s.done).length;
    const allDone = completed === steps.length;
    const pct = Math.round((completed / steps.length) * 100);

    return { steps, completed, total: steps.length, allDone, pct };
  }, [user?.avatarUrl, myDocs.length, myProjects.length, myPosts.length, stats.publicCount, stats.communityCount]);

  if (!user) return null;

  const greeting = getTimeGreeting();

  return (
    <div className="signedin-home">
      {/* 1. Greeting Header Bento */}
      <section className="bento-hero bento-fade" style={{ '--stagger': 0 } as React.CSSProperties}>
        <div className="bento-hero-copy">
          <p className="eyebrow">
            <span className="eyebrow-dot" />
            WORKSPACE HOME / PROJECTS &amp; LEARNING
          </p>
          <h1>
            {greeting}, <em>{user.displayName}</em>
          </h1>
          <p className="bento-hero-sub">
            Document your projects and learning — solo or with a community.
          </p>
          <div className="bento-quick-actions">
            <button
              type="button"
              className="dark-button"
              onClick={() => onNavigate('/projects/new')}
            >
              <Plus size={15} /> New Project
            </button>
            <button
              type="button"
              className="light-button"
              onClick={() => onNavigate('/docs/new')}
            >
              <PenLine size={15} /> Write a Doc
            </button>
            <button
              type="button"
              className="outline-button"
              onClick={() => onNavigate('/feed?compose=1')}
            >
              <Sparkles size={15} /> Post Update
            </button>
            <button
              type="button"
              className="outline-button"
              onClick={() => onNavigate('/communities')}
            >
              <Users size={15} /> Communities
            </button>
          </div>
        </div>

        <div className="bento-hero-orb" aria-hidden="true">
          <div className="bento-orb-frame">
            <KnowledgeSphereCanvas />
          </div>
        </div>
      </section>

      {/* 2. Stats Row (4 cards) */}
      <section className="bento-stats-grid" aria-label="Workspace overview statistics">
        <button
          type="button"
          className="bento-card bento-stat-card bento-fade"
          style={{ '--stagger': 1 } as React.CSSProperties}
          onClick={() => onNavigate('/docs')}
        >
          <div className="bento-stat-top">
            <span className="bento-stat-label">My Docs</span>
            <span className="icon-disc mint bento-stat-icon">
              <BookOpen size={17} />
            </span>
          </div>
          <strong className="bento-stat-value">{loading ? '—' : stats.docsCount}</strong>
          <span className="bento-stat-meta">
            {stats.docsWeek > 0 ? `+${stats.docsWeek} this week` : '0 updated this week'}
          </span>
        </button>

        <button
          type="button"
          className="bento-card bento-stat-card bento-fade"
          style={{ '--stagger': 2 } as React.CSSProperties}
          onClick={() => onNavigate('/projects')}
        >
          <div className="bento-stat-top">
            <span className="bento-stat-label">My Projects</span>
            <span className="icon-disc blue bento-stat-icon">
              <FolderKanban size={17} />
            </span>
          </div>
          <strong className="bento-stat-value">{loading ? '—' : stats.projectsCount}</strong>
          <span className="bento-stat-meta">
            {stats.projectsWeek > 0 ? `+${stats.projectsWeek} this week` : '0 updated this week'}
          </span>
        </button>

        <button
          type="button"
          className="bento-card bento-stat-card bento-fade"
          style={{ '--stagger': 3 } as React.CSSProperties}
          onClick={() => onNavigate('/feed')}
        >
          <div className="bento-stat-top">
            <span className="bento-stat-label">My Posts</span>
            <span className="icon-disc gold bento-stat-icon">
              <Sparkles size={17} />
            </span>
          </div>
          <strong className="bento-stat-value">{loading ? '—' : stats.postsCount}</strong>
          <span className="bento-stat-meta">
            {stats.postsWeek > 0 ? `+${stats.postsWeek} this week` : '0 posted this week'}
          </span>
        </button>

        <div
          className="bento-card bento-stat-card bento-stat-split bento-fade"
          style={{ '--stagger': 4 } as React.CSSProperties}
        >
          <div className="bento-stat-top">
            <span className="bento-stat-label">Public vs Private</span>
            <span className="icon-disc forest bento-stat-icon">
              {stats.publicCount > 0 ? <Globe2 size={17} /> : <Lock size={17} />}
            </span>
          </div>
          <strong className="bento-stat-value">
            {loading ? '—' : `${stats.publicCount} / ${stats.privateCount}`}
          </strong>
          <div className="bento-split-bar" aria-hidden="true">
            <span
              className="bento-split-fill"
              style={{ width: `${stats.publicPct}%` }}
            />
          </div>
          <span className="bento-stat-meta">
            {stats.totalCount > 0
              ? `${stats.publicPct}% public · ${stats.communityCount} community · ${stats.privateCount} private`
              : 'Private by default'}
          </span>
        </div>
      </section>

      {/* 3 & 4. Middle Bento Pair: Continue where you left off + Activity Heatmap */}
      <section className="bento-main-pair">
        {/* 3. Continue where you left off */}
        <div
          className="bento-card bento-recent-panel bento-fade"
          style={{ '--stagger': 5 } as React.CSSProperties}
        >
          <div className="bento-panel-head">
            <div>
              <p className="panel-label">RESUME DRAFTING</p>
              <h2>Continue where you left off</h2>
            </div>
            {recentDrafts.length > 0 && (
              <button
                type="button"
                className="bento-text-link"
                onClick={() => onNavigate('/docs')}
              >
                All docs <ArrowRight size={14} />
              </button>
            )}
          </div>

          {recentDrafts.length > 0 ? (
            <div className="bento-draft-list">
              {recentDrafts.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className="bento-draft-card"
                  onClick={() => onNavigate(item.path)}
                >
                  <div className="bento-draft-top">
                    <span className={`bento-type-pill ${item.type}`}>
                      {item.type === 'doc' ? 'Doc' : item.type === 'project' ? 'Project' : 'Post'}
                    </span>
                    <VisibilityBadge visibility={item.visibility} />
                  </div>
                  <strong className="bento-draft-title">{item.title}</strong>
                  <div className="bento-draft-foot">
                    <span>{formatEditedAgo(item.updatedAt)}</span>
                    <ArrowUpRight size={15} className="bento-draft-arrow" />
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="bento-empty-state">
              <span className="icon-disc mint">
                <PenLine size={20} />
              </span>
              <p>No drafts yet — start documenting your projects and learning in seconds.</p>
              <button
                type="button"
                className="dark-button compact"
                onClick={() => onNavigate('/projects/new')}
              >
                New Project <ArrowUpRight size={15} />
              </button>
            </div>
          )}
        </div>

        {/* 4. Activity Heatmap + Daily Streak */}
        <div
          className="bento-card bento-activity-panel bento-fade"
          style={{ '--stagger': 6 } as React.CSSProperties}
        >
          <div className="bento-panel-head">
            <div>
              <p className="panel-label">ACTIVITY</p>
              <h2>Writing rhythm</h2>
            </div>
            <div className="bento-streak-pill" aria-label={`Current streak: ${activity.streak} days`}>
              <Flame size={15} />
              <div className="bento-streak-text">
                <strong>
                  {activity.streak} {activity.streak === 1 ? 'day' : 'days'}
                </strong>
                <span>Continuity is strength</span>
              </div>
            </div>
          </div>

          <div className="heatmap-wrap">
            <div className="heatmap-months" aria-hidden="true">
              <span className="heatmap-day-spacer" />
              <div className="heatmap-months-row">
                {activity.weeks.map((wk, idx) => (
                  <span key={idx} className="heatmap-month-label">
                    {wk.monthLabel}
                  </span>
                ))}
              </div>
            </div>

            <div className="heatmap-body">
              <div className="heatmap-day-labels" aria-hidden="true">
                <span />
                <span>Mon</span>
                <span />
                <span>Wed</span>
                <span />
                <span>Fri</span>
                <span />
              </div>

              <div className="heatmap-grid" role="grid" aria-label="Writing activity over the last 16 weeks">
                {activity.weeks.map((wk, wIdx) => (
                  <div className="heatmap-col" role="row" key={wIdx}>
                    {wk.days.map((cell) => (
                      <button
                        type="button"
                        key={cell.key}
                        disabled={cell.isFuture}
                        className={`heatmap-cell level-${cell.level}${cell.isFuture ? ' is-future' : ''}`}
                        title={cell.label}
                        aria-label={cell.label}
                        onMouseEnter={() => setHoveredDayInfo(cell.label)}
                        onMouseLeave={() => setHoveredDayInfo(null)}
                        onFocus={() => setHoveredDayInfo(cell.label)}
                        onBlur={() => setHoveredDayInfo(null)}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="heatmap-footer">
            <span className="heatmap-status">
              {hoveredDayInfo ??
                (activity.activeDaysInWindow > 0
                  ? `${activity.activeDaysInWindow} active ${activity.activeDaysInWindow === 1 ? 'day' : 'days'} in the last 16 weeks`
                  : 'Document a project or learning note today to light up your first square')}
            </span>
            <div className="heatmap-legend" aria-hidden="true">
              <span>Less</span>
              <i className="heatmap-cell level-0" />
              <i className="heatmap-cell level-1" />
              <i className="heatmap-cell level-2" />
              <i className="heatmap-cell level-3" />
              <span>More</span>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Public Showcase (Horizontal strip of other members' Public projects and learning) */}
      <section
        className="bento-card bento-community-panel bento-fade"
        style={{ '--stagger': 7 } as React.CSSProperties}
      >
        <div className="bento-panel-head">
          <div>
            <p className="panel-label">PUBLIC SHOWCASE</p>
            <h2>Projects &amp; learning across Druk Lab</h2>
          </div>
          <button
            type="button"
            className="bento-text-link"
            onClick={() => onNavigate('/explore')}
          >
            View all in Explore <ArrowRight size={15} />
          </button>
        </div>

        {communityFeed.length > 0 ? (
          <div className="community-strip" role="region" aria-label="Latest public work from other members">
            {communityFeed.map((item) => (
              <button
                type="button"
                key={item.id}
                className="community-strip-card"
                onClick={() => onNavigate(item.path)}
              >
                <div className="community-card-top">
                  <AuthorBadge author={item.author} fallbackName="Member" />
                  <span className={`bento-type-pill ${item.type}`}>
                    {item.type === 'doc' ? 'Doc' : item.type === 'project' ? 'Project' : 'Post'}
                  </span>
                </div>
                <strong className="community-card-title">{item.title}</strong>
                <div className="community-card-foot">
                  <span className="community-card-sub">{item.subtitle}</span>
                  {item.likes !== null ? (
                    <span className="community-likes" aria-label={`${item.likes} likes`}>
                      <Heart size={13} /> {item.likes}
                    </span>
                  ) : (
                    <span className="community-date">{formatShortDate(item.updatedAt)}</span>
                  )}
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="bento-empty-state">
            <span className="icon-disc forest">
              <Compass size={20} />
            </span>
            <p>No public projects or learning notes from other members yet — check back or browse Explore.</p>
            <button
              type="button"
              className="outline-button"
              onClick={() => onNavigate('/explore')}
            >
              View Explore <ArrowRight size={15} />
            </button>
          </div>
        )}
      </section>

      {/* 6. Getting started checklist (only shown until completed) */}
      {!loading && !checklist.allDone && (
        <section
          className="bento-card bento-checklist-panel bento-fade"
          style={{ '--stagger': 8 } as React.CSSProperties}
          aria-label="Getting started checklist"
        >
          <div className="bento-checklist-head">
            <div>
              <p className="panel-label">GETTING STARTED</p>
              <h2>Set up your workspace</h2>
            </div>
            <div className="bento-progress-meta">
              <strong>
                {checklist.completed} of {checklist.total} complete
              </strong>
              <span>{checklist.pct}%</span>
            </div>
          </div>

          <div
            className="bento-progress-track"
            role="progressbar"
            aria-valuenow={checklist.pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Getting started progress"
          >
            <div className="bento-progress-fill" style={{ width: `${checklist.pct}%` }} />
          </div>

          <div className="bento-checklist-grid">
            {checklist.steps.map((step) => (
              <button
                type="button"
                key={step.id}
                className={`bento-check-item${step.done ? ' is-done' : ''}`}
                onClick={() => onNavigate(step.path)}
              >
                <span className="bento-check-icon" aria-hidden="true">
                  {step.done ? <Check size={14} /> : <Circle size={14} />}
                </span>
                <div className="bento-check-copy">
                  <strong>{step.label}</strong>
                  <span>{step.hint}</span>
                </div>
                {!step.done && <ArrowUpRight size={15} className="bento-check-arrow" />}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
