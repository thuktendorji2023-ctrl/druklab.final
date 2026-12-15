import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Calendar,
  Check,
  ClipboardCheck,
  Copy,
  FileText,
  FolderKanban,
  KeyRound,
  Layers3,
  Loader2,
  LogOut,
  Plus,
  Send,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  COMMUNITY_CATEGORIES,
  DEFAULT_PROJECT_SECTIONS,
  type Assignment,
  type AssignmentSubmission,
  type Community,
  type CommunityMember,
  type CommunityRole,
  type DocPage,
  type Post,
  type ProjectEntry,
  type ProjectSectionKey,
  type ReviewStatus,
} from '@/types';
import { useAuth } from '@/context/AuthContext';
import { supabase, supabaseReady } from '@/lib/supabase';
import { getLocalMyProjects } from '@/lib/localStore';
import {
  createAssignment,
  createCommunity,
  deleteAssignment,
  fetchAllCommunities,
  fetchCommunityAssignments,
  fetchCommunityBySlug,
  fetchCommunityContent,
  fetchCommunityMembers,
  fetchSubmissionsForCommunity,
  joinCommunityByCode,
  joinCommunityById,
  leaveCommunity,
  reviewSubmission,
  submitProjectToAssignment,
  updateMemberRole,
  type CommunityWithMeta,
} from '@/lib/communityService';
import { StorageImage } from '@/components/StorageImage';
import { ProjectStatusBadge, ReviewStatusBadge } from '@/components/ProjectHelpers';

export function CommunitiesPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user } = useAuth();
  const [communities, setCommunities] = useState<CommunityWithMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [joinCode, setJoinCode] = useState('');
  const [joiningCode, setJoiningCode] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>(COMMUNITY_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    const list = await fetchAllCommunities(user.id);
    setCommunities(list);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!user) return null;

  const myCommunities = communities.filter((c) => c.myRole !== null);
  const otherCommunities = communities.filter((c) => c.myRole === null);

  const handleJoinCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setError(null);
    setNotice(null);
    setJoiningCode(true);
    try {
      const joined = await joinCommunityByCode(user.id, joinCode);
      setJoinCode('');
      await load();
      onNavigate(`/communities/${joined.slug}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join with that code.');
    } finally {
      setJoiningCode(false);
    }
  };

  const handleJoinDirect = async (comm: CommunityWithMeta) => {
    setError(null);
    setNotice(null);
    try {
      await joinCommunityById(user.id, comm.id);
      await load();
      setNotice(`Joined ${comm.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join community.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Community name is required.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const created = await createCommunity(user.id, {
        name,
        category,
        description,
      });
      setName('');
      setCategory(COMMUNITY_CATEGORIES[0]);
      setDescription('');
      setCreating(false);
      await load();
      onNavigate(`/communities/${created.slug}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create community.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page-wrap">
      <div className="page-intro">
        <p className="eyebrow">
          <span className="eyebrow-dot" />
          COMMUNITIES
        </p>
        <h1>Classes, Clubs &amp; Groups</h1>
        <p className="lead">
          Join or create any class, club, course, or learning group—such as Grade 10 Science, Robotics Club, or Fab Lab Batch 2026. You can also document personal projects on your own without joining a community.
        </p>
      </div>

      <div className="community-top-actions">
        <form className="join-code-form" onSubmit={handleJoinCode}>
          <KeyRound size={16} />
          <input
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            placeholder="Enter join code (e.g. SCI10, ROBO26)"
            aria-label="Community join code"
          />
          <button type="submit" className="outline-button compact" disabled={joiningCode || !joinCode.trim()}>
            {joiningCode ? <Loader2 size={14} className="spin" /> : 'Join'}
          </button>
        </form>

        <button
          type="button"
          className="dark-button"
          onClick={() => {
            setError(null);
            setCreating((v) => !v);
          }}
        >
          {creating ? (
            <>
              <X size={16} /> Cancel
            </>
          ) : (
            <>
              <Plus size={16} /> Create Community
            </>
          )}
        </button>
      </div>

      {error && (
        <p className="form-error" style={{ marginBottom: 16 }}>
          <X size={15} /> {error}
        </p>
      )}
      {notice && (
        <p className="form-success" style={{ marginBottom: 16 }}>
          <Check size={15} /> {notice}
        </p>
      )}

      {creating && (
        <form className="feed-composer" onSubmit={handleCreate} style={{ marginBottom: 28 }}>
          <p className="eyebrow" style={{ marginBottom: 10 }}>
            <span className="eyebrow-dot" /> NEW COMMUNITY
          </p>
          <div className="composer-meta">
            <label className="composer-label">
              <span>Community Name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Grade 10 Science, Robotics Club, Fab Lab Batch 2026"
                required
              />
            </label>
            <label className="composer-label">
              <span>Category</span>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                {COMMUNITY_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="composer-label">
            <span>Description</span>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="What projects, experiments, or learning goals does this community share?"
            />
          </label>
          <div className="composer-actions">
            <button type="button" className="outline-button" onClick={() => setCreating(false)}>
              Cancel
            </button>
            <button type="submit" className="dark-button" disabled={saving}>
              {saving ? (
                <>
                  <Loader2 size={15} className="spin" /> Creating...
                </>
              ) : (
                <>
                  <Check size={15} /> Create as Teacher
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="feed-empty">
          <Loader2 size={28} className="spin" />
          <p>Loading communities...</p>
        </div>
      ) : (
        <>
          <section className="explore-section">
            <div className="explore-section-head">
              <h2>My Communities ({myCommunities.length})</h2>
            </div>
            {myCommunities.length === 0 ? (
              <div className="feed-empty">
                <Users size={30} />
                <p>
                  You haven&apos;t joined any community yet. Join one below, enter a code, create your own, or keep documenting personal projects in My Projects.
                </p>
                <button type="button" className="outline-button" onClick={() => onNavigate('/projects/new')}>
                  <Plus size={15} /> Start a Personal Project
                </button>
              </div>
            ) : (
              <div className="community-grid">
                {myCommunities.map((comm) => (
                  <button
                    type="button"
                    key={comm.id}
                    className="community-card"
                    onClick={() => onNavigate(`/communities/${comm.slug}`)}
                  >
                    <div className="community-card-badges">
                      <span className="community-cat-pill">{comm.category}</span>
                      <span className={`role-badge ${comm.myRole === 'teacher' ? 'admin' : 'user'}`}>
                        {comm.myRole === 'teacher' ? 'Teacher' : 'Student'}
                      </span>
                    </div>
                    <h3>{comm.name}</h3>
                    <p>{comm.description || 'Shared projects, docs, and learning updates.'}</p>
                    <div className="community-card-meta">
                      <span>
                        <Users size={13} /> {comm.memberCount} {comm.memberCount === 1 ? 'member' : 'members'}
                      </span>
                      <span className="doc-link">
                        Open <ArrowUpRight size={14} />
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {otherCommunities.length > 0 && (
            <section className="explore-section">
              <div className="explore-section-head">
                <h2>Discover Communities ({otherCommunities.length})</h2>
              </div>
              <div className="community-grid">
                {otherCommunities.map((comm) => (
                  <div key={comm.id} className="community-card static">
                    <div className="community-card-badges">
                      <span className="community-cat-pill">{comm.category}</span>
                      <span className="muted-tag">
                        {comm.memberCount} {comm.memberCount === 1 ? 'member' : 'members'}
                      </span>
                    </div>
                    <h3>{comm.name}</h3>
                    <p>{comm.description || 'Open community for projects and learning.'}</p>
                    <div className="community-card-meta">
                      <code className="join-code-chip">Code: {comm.join_code}</code>
                      <button
                        type="button"
                        className="dark-button compact"
                        onClick={() => void handleJoinDirect(comm)}
                      >
                        Join as Student
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

export function CommunityDetailPage({
  slug,
  onNavigate,
}: {
  slug: string;
  onNavigate: (path: string) => void;
}) {
  const { user } = useAuth();
  const [community, setCommunity] = useState<Community | null>(null);
  const [members, setMembers] = useState<CommunityMember[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([]);
  const [content, setContent] = useState<{ docs: DocPage[]; projects: ProjectEntry[]; posts: Post[] }>({
    docs: [],
    projects: [],
    posts: [],
  });
  const [myProjects, setMyProjects] = useState<ProjectEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'assignments' | 'work' | 'reviews' | 'members'>('assignments');

  // New assignment state (teachers)
  const [creatingAssign, setCreatingAssign] = useState(false);
  const [assignTitle, setAssignTitle] = useState('');
  const [assignDesc, setAssignDesc] = useState('');
  const [assignDue, setAssignDue] = useState('');
  const [requiredSections, setRequiredSections] = useState<ProjectSectionKey[]>([]);
  const [savingAssign, setSavingAssign] = useState(false);

  // Submit existing project state (students)
  const [selectedProjByAssign, setSelectedProjByAssign] = useState<Record<string, string>>({});
  const [submittingAssignId, setSubmittingAssignId] = useState<string | null>(null);

  // Teacher review state
  const [feedbackDraft, setFeedbackDraft] = useState<Record<string, string>>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!user || !slug) {
      setLoading(false);
      return;
    }
    const comm = await fetchCommunityBySlug(slug);
    if (!comm) {
      setCommunity(null);
      setLoading(false);
      return;
    }
    setCommunity(comm);

    const memList = await fetchCommunityMembers(comm.id);
    setMembers(memList);

    const mine = memList.find((m) => m.user_id === user.id);
    if (mine) {
      const [assignList, commContent, subList, ownProjs] = await Promise.all([
        fetchCommunityAssignments(comm.id),
        fetchCommunityContent(comm.id),
        fetchSubmissionsForCommunity(comm.id),
        supabaseReady
          ? supabase
              .from('projects')
              .select('*')
              .eq('author_id', user.id)
              .order('updated_at', { ascending: false })
              .then((r) => (r.data as ProjectEntry[]) ?? [])
          : Promise.resolve(getLocalMyProjects()),
      ]);
      setAssignments(assignList);
      setContent(commContent);
      setSubmissions(subList);
      setMyProjects(ownProjs);
      const drafts: Record<string, string> = {};
      for (const s of subList) {
        drafts[s.id] = s.feedback || '';
      }
      setFeedbackDraft(drafts);
    }
    setLoading(false);
  }, [user, slug]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const myMembership = useMemo(
    () => members.find((m) => m.user_id === user?.id) ?? null,
    [members, user?.id],
  );
  const isTeacher = myMembership?.role === 'teacher';

  if (!user) return null;

  if (loading) {
    return (
      <div className="page-wrap">
        <Loader2 size={28} className="spin" />
      </div>
    );
  }

  if (!community) {
    return (
      <div className="page-wrap">
        <button type="button" className="back-link" onClick={() => onNavigate('/communities')}>
          <ArrowLeft size={16} /> Back to Communities
        </button>
        <div className="feed-empty">
          <Users size={32} />
          <p>Community not found.</p>
        </div>
      </div>
    );
  }

  const handleJoin = async () => {
    setActionError(null);
    try {
      await joinCommunityById(user.id, community.id);
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not join community.');
    }
  };

  const handleLeave = async () => {
    if (!window.confirm(`Leave ${community.name}?`)) return;
    setActionError(null);
    try {
      await leaveCommunity(user.id, community.id);
      onNavigate('/communities');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not leave community.');
    }
  };

  const toggleRequiredSection = (key: ProjectSectionKey) => {
    setRequiredSections((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTitle.trim()) return;
    setSavingAssign(true);
    setActionError(null);
    try {
      await createAssignment(user.id, {
        community_id: community.id,
        title: assignTitle,
        description: assignDesc,
        due_date: assignDue ? new Date(assignDue).toISOString() : null,
        required_sections: requiredSections,
      });
      setAssignTitle('');
      setAssignDesc('');
      setAssignDue('');
      setRequiredSections([]);
      setCreatingAssign(false);
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not create assignment.');
    } finally {
      setSavingAssign(false);
    }
  };

  const handleDeleteAssignment = async (id: string) => {
    if (!window.confirm('Delete this assignment and its submission records?')) return;
    try {
      await deleteAssignment(id);
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete assignment.');
    }
  };

  const handleSubmitExisting = async (assignmentId: string) => {
    const projectId = selectedProjByAssign[assignmentId];
    if (!projectId) return;
    setSubmittingAssignId(assignmentId);
    setActionError(null);
    setActionNotice(null);
    try {
      await submitProjectToAssignment(user.id, {
        assignment_id: assignmentId,
        community_id: community.id,
        project_id: projectId,
      });
      setActionNotice('Project submitted to assignment for review.');
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not submit project.');
    } finally {
      setSubmittingAssignId(null);
    }
  };

  const handleReview = async (subId: string, status: ReviewStatus) => {
    setReviewingId(subId);
    setActionError(null);
    try {
      await reviewSubmission(user.id, subId, status, feedbackDraft[subId] ?? '');
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not save review.');
    } finally {
      setReviewingId(null);
    }
  };

  const handleRoleToggle = async (member: CommunityMember) => {
    const nextRole: CommunityRole = member.role === 'teacher' ? 'student' : 'teacher';
    try {
      await updateMemberRole(community.id, member.user_id, nextRole);
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update role.');
    }
  };

  const copyJoinCode = () => {
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(community.join_code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    }
  };

  const totalShared = content.docs.length + content.projects.length + content.posts.length;

  return (
    <div className="page-wrap">
      <button type="button" className="back-link" onClick={() => onNavigate('/communities')}>
        <ArrowLeft size={16} /> Back to Communities
      </button>

      <div className="community-detail-head">
        <div>
          <div className="card-badges-row" style={{ marginBottom: 10 }}>
            <span className="community-cat-pill">{community.category}</span>
            {myMembership && (
              <span className={`role-badge ${isTeacher ? 'admin' : 'user'}`}>
                {isTeacher ? 'Teacher' : 'Student'}
              </span>
            )}
            <span className="muted-tag">
              {members.length} {members.length === 1 ? 'member' : 'members'}
            </span>
          </div>
          <h1>{community.name}</h1>
          <p className="lead">{community.description || 'Collaborative space for projects and learning.'}</p>
        </div>

        <div className="community-detail-actions">
          {myMembership ? (
            <>
              <button type="button" className="outline-button compact" onClick={copyJoinCode}>
                {copiedCode ? <Check size={14} /> : <Copy size={14} />}
                Code: <strong>{community.join_code}</strong>
              </button>
              <button type="button" className="outline-button compact" onClick={handleLeave}>
                <LogOut size={14} /> Leave
              </button>
            </>
          ) : (
            <button type="button" className="dark-button" onClick={() => void handleJoin()}>
              <Plus size={16} /> Join Community
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <p className="form-error" style={{ marginBottom: 14 }}>
          <X size={15} /> {actionError}
        </p>
      )}
      {actionNotice && (
        <p className="form-success" style={{ marginBottom: 14 }}>
          <Check size={15} /> {actionNotice}
        </p>
      )}

      {!myMembership ? (
        <div className="feed-empty">
          <Users size={32} />
          <p>Join this community to view assignments, shared projects, and member discussions.</p>
          <button type="button" className="dark-button" onClick={() => void handleJoin()}>
            <Plus size={16} /> Join {community.name}
          </button>
        </div>
      ) : (
        <>
          <div className="admin-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'assignments'}
              className={tab === 'assignments' ? 'active' : ''}
              onClick={() => setTab('assignments')}
            >
              Assignments ({assignments.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'work'}
              className={tab === 'work' ? 'active' : ''}
              onClick={() => setTab('work')}
            >
              Shared Work ({totalShared})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'reviews'}
              className={tab === 'reviews' ? 'active' : ''}
              onClick={() => setTab('reviews')}
            >
              Reviews ({submissions.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'members'}
              className={tab === 'members' ? 'active' : ''}
              onClick={() => setTab('members')}
            >
              Members ({members.length})
            </button>
          </div>

          {tab === 'assignments' && (
            <div className="community-tab-body">
              {isTeacher && (
                <div style={{ marginBottom: 18 }}>
                  <button
                    type="button"
                    className="dark-button"
                    onClick={() => setCreatingAssign((v) => !v)}
                  >
                    {creatingAssign ? (
                      <>
                        <X size={15} /> Cancel
                      </>
                    ) : (
                      <>
                        <Plus size={15} /> Create Assignment
                      </>
                    )}
                  </button>
                </div>
              )}

              {isTeacher && creatingAssign && (
                <form className="feed-composer" onSubmit={handleCreateAssignment} style={{ marginBottom: 24 }}>
                  <p className="eyebrow" style={{ marginBottom: 10 }}>
                    <span className="eyebrow-dot" /> NEW ASSIGNMENT
                  </p>
                  <div className="composer-meta">
                    <label className="composer-label">
                      <span>Assignment Title</span>
                      <input
                        value={assignTitle}
                        onChange={(e) => setAssignTitle(e.target.value)}
                        placeholder="e.g. Sensor Prototype & Reflection"
                        required
                      />
                    </label>
                    <label className="composer-label">
                      <span>Due Date (optional)</span>
                      <input
                        type="date"
                        value={assignDue}
                        onChange={(e) => setAssignDue(e.target.value)}
                      />
                    </label>
                  </div>
                  <label className="composer-label">
                    <span>Instructions</span>
                    <textarea
                      value={assignDesc}
                      onChange={(e) => setAssignDesc(e.target.value)}
                      rows={3}
                      placeholder="Describe the learning goal, expectations, or deliverables..."
                    />
                  </label>
                  <div className="composer-label" style={{ marginBottom: 14 }}>
                    <span>Optional Required Project Sections Template</span>
                    <div className="sections-pills" style={{ marginTop: 6 }}>
                      {DEFAULT_PROJECT_SECTIONS.map((sec) => {
                        const checked = requiredSections.includes(sec.key);
                        return (
                          <button
                            type="button"
                            key={sec.key}
                            className={`section-toggle-pill${checked ? ' active' : ''}`}
                            onClick={() => toggleRequiredSection(sec.key)}
                          >
                            {checked && <Check size={12} />} {sec.title}
                          </button>
                        );
                      })}
                    </div>
                    <small className="muted-tag">
                      Leave unselected to let students choose any structure, or pick sections every submission must include.
                    </small>
                  </div>
                  <div className="composer-actions">
                    <button type="button" className="outline-button" onClick={() => setCreatingAssign(false)}>
                      Cancel
                    </button>
                    <button type="submit" className="dark-button" disabled={savingAssign}>
                      {savingAssign ? 'Creating...' : 'Publish Assignment'}
                    </button>
                  </div>
                </form>
              )}

              {assignments.length === 0 ? (
                <div className="feed-empty">
                  <ClipboardCheck size={30} />
                  <p>
                    {isTeacher
                      ? 'No assignments yet. Create one above to set an optional documentation template and collect student projects.'
                      : 'No assignments posted yet. You can still share projects and docs with this community anytime.'}
                  </p>
                </div>
              ) : (
                <div className="assignment-list">
                  {assignments.map((assign) => {
                    const mySub = submissions.find(
                      (s) => s.assignment_id === assign.id && s.student_id === user.id,
                    );
                    const assignSubs = submissions.filter((s) => s.assignment_id === assign.id);
                    return (
                      <article className="assignment-card" key={assign.id}>
                        <div className="assignment-card-head">
                          <div>
                            <h3>{assign.title}</h3>
                            <div className="assignment-meta-row">
                              {assign.due_date && (
                                <span className="muted-tag" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                  <Calendar size={12} /> Due {new Date(assign.due_date).toLocaleDateString()}
                                </span>
                              )}
                              {isTeacher && (
                                <span className="muted-tag">
                                  {assignSubs.length} {assignSubs.length === 1 ? 'submission' : 'submissions'}
                                </span>
                              )}
                            </div>
                          </div>
                          {isTeacher && (
                            <button
                              type="button"
                              className="doc-delete-btn"
                              onClick={() => void handleDeleteAssignment(assign.id)}
                            >
                              <Trash2 size={13} /> Delete
                            </button>
                          )}
                        </div>

                        {assign.description && <p className="body-copy">{assign.description}</p>}

                        <div className="assignment-template-row">
                          <span className="muted-tag">Template:</span>
                          {assign.required_sections.length > 0 ? (
                            assign.required_sections.map((k) => {
                              const label = DEFAULT_PROJECT_SECTIONS.find((s) => s.key === k)?.title ?? k;
                              return (
                                <span className="required-pill" key={k}>
                                  {label}
                                </span>
                              );
                            })
                          ) : (
                            <span className="muted-tag">Flexible (student&apos;s choice)</span>
                          )}
                        </div>

                        {mySub && (
                          <div className="submission-inline-status">
                            <ReviewStatusBadge status={mySub.status} />
                            <span>
                              Submitted project:{' '}
                              {mySub.project ? (
                                <button
                                  type="button"
                                  className="inline-text-link"
                                  onClick={() => onNavigate(`/projects/${mySub.project!.slug}`)}
                                >
                                  {mySub.project.title}
                                </button>
                              ) : (
                                'Project'
                              )}
                            </span>
                            {mySub.feedback && (
                              <p className="submission-feedback-note">
                                <strong>Teacher feedback:</strong> {mySub.feedback}
                              </p>
                            )}
                          </div>
                        )}

                        <div className="assignment-actions-row">
                          <button
                            type="button"
                            className="dark-button compact"
                            onClick={() =>
                              onNavigate(`/projects/new?communityId=${community.id}&assignmentId=${assign.id}`)
                            }
                          >
                            <Plus size={14} /> Start Project for Assignment
                          </button>

                          {myProjects.length > 0 && (
                            <div className="submit-existing-row">
                              <select
                                value={selectedProjByAssign[assign.id] ?? ''}
                                onChange={(e) =>
                                  setSelectedProjByAssign((prev) => ({
                                    ...prev,
                                    [assign.id]: e.target.value,
                                  }))
                                }
                                aria-label={`Select project to submit to ${assign.title}`}
                              >
                                <option value="">Submit existing project...</option>
                                {myProjects.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.title}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                className="outline-button compact"
                                disabled={!selectedProjByAssign[assign.id] || submittingAssignId === assign.id}
                                onClick={() => void handleSubmitExisting(assign.id)}
                              >
                                {submittingAssignId === assign.id ? (
                                  <Loader2 size={13} className="spin" />
                                ) : (
                                  <Send size={13} />
                                )}{' '}
                                Submit
                              </button>
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'work' && (
            <div className="community-tab-body">
              <div className="docs-action-row" style={{ marginBottom: 20 }}>
                <button
                  type="button"
                  className="dark-button compact"
                  onClick={() => onNavigate(`/projects/new?communityId=${community.id}`)}
                >
                  <FolderKanban size={14} /> Share a Project
                </button>
                <button
                  type="button"
                  className="outline-button compact"
                  onClick={() => onNavigate(`/docs/new?communityId=${community.id}`)}
                >
                  <BookOpen size={14} /> Share a Doc
                </button>
                <button
                  type="button"
                  className="outline-button compact"
                  onClick={() => onNavigate(`/feed?compose=1&communityId=${community.id}`)}
                >
                  <Sparkles size={14} /> Post Update
                </button>
              </div>

              {totalShared === 0 ? (
                <div className="feed-empty">
                  <Layers3 size={30} />
                  <p>
                    No projects, docs, or updates shared with {community.name} yet. Set any item&apos;s visibility to Community to share it here.
                  </p>
                </div>
              ) : (
                <div className="community-work-sections">
                  {content.projects.length > 0 && (
                    <div>
                      <h3 className="subhead-title">Projects ({content.projects.length})</h3>
                      <div className="doc-list">
                        {content.projects.map((p) => (
                          <button
                            type="button"
                            key={p.id}
                            className="doc-card"
                            onClick={() => onNavigate(`/projects/${p.slug}`)}
                          >
                            <div className="doc-icon blue">
                              <Layers3 size={22} />
                            </div>
                            <div className="doc-card-body">
                              <div className="card-badges-row">
                                <ProjectStatusBadge status={p.status} />
                                <span className="community-cat-pill">{p.category}</span>
                                <span className="muted-tag">by {p.author?.display_name || 'Member'}</span>
                              </div>
                              <h2>{p.title}</h2>
                              <p>{p.description || p.content.slice(0, 140)}</p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {content.docs.length > 0 && (
                    <div>
                      <h3 className="subhead-title">Docs ({content.docs.length})</h3>
                      <div className="doc-list">
                        {content.docs.map((d) => (
                          <button
                            type="button"
                            key={d.id}
                            className="doc-card"
                            onClick={() => onNavigate(`/docs/${d.slug}`)}
                          >
                            <div className="doc-icon gold">
                              <FileText size={22} />
                            </div>
                            <div className="doc-card-body">
                              <div className="card-badges-row">
                                <span className="muted-tag">by {d.author?.display_name || 'Member'}</span>
                              </div>
                              <h2>{d.title}</h2>
                              <p>{d.description || d.content.slice(0, 140)}</p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {content.posts.length > 0 && (
                    <div>
                      <h3 className="subhead-title">Updates ({content.posts.length})</h3>
                      <div className="feed-list">
                        {content.posts.map((post) => (
                          <article className="feed-card" key={post.id}>
                            <div className="feed-card-head">
                              <div className="feed-meta">
                                <strong>{post.author?.display_name || 'Member'}</strong>
                                <span className="feed-time">{new Date(post.created_at).toLocaleDateString()}</span>
                              </div>
                              <span className={`feed-category ${post.category.toLowerCase()}`}>{post.category}</span>
                            </div>
                            {post.title && <h3 className="feed-post-title">{post.title}</h3>}
                            <p className="feed-content">{post.content}</p>
                            {post.image_url && (
                              <StorageImage src={post.image_url} className="feed-image" loading="lazy" />
                            )}
                          </article>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === 'reviews' && (
            <div className="community-tab-body">
              {submissions.length === 0 ? (
                <div className="feed-empty">
                  <ClipboardCheck size={30} />
                  <p>
                    {isTeacher
                      ? 'No student submissions yet. Once students submit projects to an assignment, they will appear here for review.'
                      : 'You haven’t submitted any projects to this community yet.'}
                  </p>
                </div>
              ) : (
                <div className="review-list">
                  {submissions.map((sub) => {
                    const assign = assignments.find((a) => a.id === sub.assignment_id);
                    return (
                      <article className="review-card" key={sub.id}>
                        <div className="review-card-head">
                          <div>
                            <div className="card-badges-row">
                              <ReviewStatusBadge status={sub.status} />
                              <span className="muted-tag">
                                Assignment: <strong>{assign?.title ?? 'Assignment'}</strong>
                              </span>
                            </div>
                            <h3>
                              {sub.project ? (
                                <button
                                  type="button"
                                  className="inline-text-link"
                                  onClick={() => onNavigate(`/projects/${sub.project!.slug}`)}
                                >
                                  {sub.project.title} <ArrowUpRight size={14} />
                                </button>
                              ) : (
                                'Submitted Project'
                              )}
                            </h3>
                            <span className="muted-tag">
                              Student: {sub.student?.display_name || 'Member'} · Submitted{' '}
                              {new Date(sub.submitted_at).toLocaleDateString()}
                            </span>
                          </div>
                        </div>

                        {isTeacher ? (
                          <div className="review-teacher-box">
                            <textarea
                              rows={2}
                              value={feedbackDraft[sub.id] ?? ''}
                              onChange={(e) =>
                                setFeedbackDraft((prev) => ({ ...prev, [sub.id]: e.target.value }))
                              }
                              placeholder="Write constructive feedback for the student..."
                            />
                            <div className="button-row">
                              <button
                                type="button"
                                className="dark-button compact"
                                disabled={reviewingId === sub.id}
                                onClick={() => void handleReview(sub.id, 'approved')}
                              >
                                <Check size={14} /> Approve
                              </button>
                              <button
                                type="button"
                                className="outline-button compact"
                                disabled={reviewingId === sub.id}
                                onClick={() => void handleReview(sub.id, 'needs_revision')}
                              >
                                Request Revision
                              </button>
                            </div>
                          </div>
                        ) : (
                          sub.feedback && (
                            <p className="submission-feedback-note">
                              <strong>Teacher feedback:</strong> {sub.feedback}
                            </p>
                          )
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'members' && (
            <div className="community-tab-body">
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Role</th>
                      <th>Joined</th>
                      {isTeacher && <th>Action</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((m) => (
                      <tr key={m.user_id}>
                        <td>{m.profile?.display_name || 'Member'}</td>
                        <td>
                          <span className={`role-badge ${m.role === 'teacher' ? 'admin' : 'user'}`}>
                            {m.role === 'teacher' ? 'Teacher' : 'Student'}
                          </span>
                        </td>
                        <td>{new Date(m.joined_at).toLocaleDateString()}</td>
                        {isTeacher && (
                          <td>
                            {m.user_id !== user.id && (
                              <button
                                type="button"
                                className="outline-button compact"
                                onClick={() => void handleRoleToggle(m)}
                              >
                                <UserCheck size={13} /> Make{' '}
                                {m.role === 'teacher' ? 'Student' : 'Teacher'}
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
