import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CornerDownRight,
  EyeOff,
  Flag,
  Heart,
  HeartHandshake,
  MessageSquare,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DEMO_IMAGES } from '../data/demoData';
import { DISTRICT_NAMES } from '../data/districts';
import { MediaUploadControl } from '../components/MediaUploadControl';
import {
  AlertBanner,
  LoadingSkeletonRows,
  ResilientImage,
  formatTimeAgo,
} from '../components/SharedUi';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { lifegridFlaskApi } from '../services/lifegridApi';
import { CommunityStory, MediaCategory } from '../types/lifegrid';

export const CommunityStoriesPage: React.FC = () => {
  const { user, apiConfig, incidents, setSelectedIncidentId, navigate } = useApp();

  const [stories, setStories] = useState<CommunityStory[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [districtFilter, setDistrictFilter] = useState('All Districts');
  const [statusFilter, setStatusFilter] = useState('all');
  const [flaggedOnly, setFlaggedOnly] = useState(false);

  // Create story form state
  const [showComposer, setShowComposer] = useState(false);
  const [caption, setCaption] = useState('');
  const [description, setDescription] = useState('');
  const [district, setDistrict] = useState(user?.district || 'Bengaluru Urban');
  const [incidentId, setIncidentId] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(undefined);
  const [photoAssetId, setPhotoAssetId] = useState<string | undefined>(undefined);
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Interactions state
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [replyTargetByStory, setReplyTargetByStory] = useState<
    Record<string, { id: string; authorName: string } | null>
  >({});
  const [reportingStoryId, setReportingStoryId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [busyStoryId, setBusyStoryId] = useState<string | null>(null);

  const isAdmin = user?.role === 'admin';
  const publicSafeIncidents = incidents.filter((inc) => !inc.isSensitiveMedia);

  const uploadCategory: MediaCategory =
    user?.role === 'admin'
      ? 'admin-uploads'
      : user?.role === 'volunteer'
      ? 'volunteers'
      : 'other-uploads';

  const loadStories = useCallback(
    async (targetPage: number) => {
      if (apiConfig.mode === 'demo') {
        setStories([]);
        setTotalPages(1);
        setTotalCount(0);
        return;
      }
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await lifegridFlaskApi.stories.list(apiConfig, {
          page: targetPage,
          perPage: 6,
          district: districtFilter !== 'All Districts' ? districtFilter : undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
          flaggedOnly,
        });
        setStories(res.items);
        setPage(res.page);
        setTotalPages(res.totalPages);
        setTotalCount(res.total);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Failed to load community stories.'
        );
      } finally {
        setLoading(false);
      }
    },
    [apiConfig, districtFilter, flaggedOnly, statusFilter]
  );

  useEffect(() => {
    if (user && !user.isDemoUser) {
      void loadStories(page);
    }
  }, [user, page, loadStories]);

  const handlePublishStory = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNoticeMsg(null);

    if (caption.trim().length < 5) {
      setErrorMsg('Caption must be at least 5 characters.');
      return;
    }
    if (description.trim().length < 12) {
      setErrorMsg('Please share a short achievement description (at least 12 characters).');
      return;
    }
    if (!photoUrl) {
      setErrorMsg('Please upload a story photograph via Cloudinary or select a sample photo.');
      return;
    }
    if (!consentConfirmed) {
      setErrorMsg(
        'Confirm consent and privacy guidelines (no private or sensitive faces/locations without permission).'
      );
      return;
    }

    setSubmitting(true);
    try {
      const created = await lifegridFlaskApi.stories.create(apiConfig, {
        caption: caption.trim(),
        description: description.trim(),
        district,
        incidentId: incidentId || undefined,
        photoAssetId,
        photoUrl,
        consentConfirmed: true,
      });
      setCaption('');
      setDescription('');
      setIncidentId('');
      setPhotoUrl(undefined);
      setPhotoAssetId(undefined);
      setConsentConfirmed(false);
      setShowComposer(false);
      setNoticeMsg(
        created.moderationStatus === 'approved'
          ? 'Community achievement published to the public feed.'
          : 'Story submitted for administrator moderation review before appearing publicly.'
      );
      await loadStories(1);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to submit community story.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleLike = async (storyId: string) => {
    setBusyStoryId(storyId);
    setErrorMsg(null);
    try {
      const updated = await lifegridFlaskApi.stories.toggleLike(apiConfig, storyId);
      setStories((prev) => prev.map((s) => (s.id === storyId ? updated : s)));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update reaction.');
    } finally {
      setBusyStoryId(null);
    }
  };

  const handleAddComment = async (storyId: string) => {
    const content = (commentInputs[storyId] || '').trim();
    if (content.length < 2) return;
    const replyTarget = replyTargetByStory[storyId];
    setBusyStoryId(storyId);
    setErrorMsg(null);
    try {
      const updated = await lifegridFlaskApi.stories.addComment(
        apiConfig,
        storyId,
        content,
        replyTarget?.id
      );
      setStories((prev) => prev.map((s) => (s.id === storyId ? updated : s)));
      setCommentInputs((prev) => ({ ...prev, [storyId]: '' }));
      setReplyTargetByStory((prev) => ({ ...prev, [storyId]: null }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add comment.');
    } finally {
      setBusyStoryId(null);
    }
  };

  const handleModerateComment = async (
    storyId: string,
    commentId: string,
    action: 'hide' | 'restore'
  ) => {
    setBusyStoryId(storyId);
    setErrorMsg(null);
    try {
      const updated = await lifegridFlaskApi.stories.moderateComment(apiConfig, commentId, {
        action,
        reason:
          action === 'hide'
            ? 'Hidden by moderator under community standards.'
            : 'Restored after review.',
      });
      setStories((prev) => prev.map((s) => (s.id === storyId ? updated : s)));
      setNoticeMsg(`Comment ${action === 'hide' ? 'hidden' : 'restored'}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to moderate comment.');
    } finally {
      setBusyStoryId(null);
    }
  };

  const handleSubmitReport = async (storyId: string) => {
    if (reportReason.trim().length < 5) {
      setErrorMsg('Please describe why you are reporting this story (at least 5 characters).');
      return;
    }
    setBusyStoryId(storyId);
    setErrorMsg(null);
    try {
      const updated = await lifegridFlaskApi.stories.report(
        apiConfig,
        storyId,
        reportReason.trim()
      );
      setStories((prev) => prev.map((s) => (s.id === storyId ? updated : s)));
      setReportingStoryId(null);
      setReportReason('');
      setNoticeMsg('Content flagged for administrator review.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to report story.');
    } finally {
      setBusyStoryId(null);
    }
  };

  const handleModerate = async (
    storyId: string,
    action: 'approve' | 'reject' | 'dismiss_reports'
  ) => {
    if (
      action === 'reject' &&
      !window.confirm('Reject and remove this story from public visibility?')
    ) {
      return;
    }
    setBusyStoryId(storyId);
    setErrorMsg(null);
    try {
      const updated = await lifegridFlaskApi.stories.moderate(apiConfig, storyId, { action });
      setStories((prev) => prev.map((s) => (s.id === storyId ? updated : s)));
      setNoticeMsg(`Story moderation updated (${action.replace('_', ' ')}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to moderate story.');
    } finally {
      setBusyStoryId(null);
    }
  };

  const handleDeleteStory = async (storyId: string) => {
    if (!window.confirm('Permanently delete this community story?')) return;
    setBusyStoryId(storyId);
    setErrorMsg(null);
    try {
      await lifegridFlaskApi.stories.remove(apiConfig, storyId);
      setNoticeMsg('Community story deleted.');
      await loadStories(page);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete story.');
    } finally {
      setBusyStoryId(null);
    }
  };

  return (
    <WorkspaceShell
      primaryAction={{
        label: showComposer ? 'Close Story Form' : 'Share Achievement',
        onClick: () => setShowComposer((prev) => !prev),
      }}
    >
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-teal-700">
              Verified Field Impact & Community Resilience
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-navy-950 mt-1">
              Community Success Stories
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Celebrate completed relief efforts, citizen mutual aid, and restored corridors. All non-admin posts undergo privacy moderation before public listing.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowComposer((prev) => !prev)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Publish Story
          </button>
        </div>

        {errorMsg && (
          <AlertBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
        )}
        {noticeMsg && (
          <AlertBanner tone="success" message={noticeMsg} onDismiss={() => setNoticeMsg(null)} />
        )}

        {/* Filter & Moderation Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(isAdmin
              ? [
                  ['all', 'All Stories'],
                  ['pending', 'Pending Review'],
                  ['approved', 'Approved'],
                  ['rejected', 'Rejected'],
                ]
              : [
                  ['all', 'Approved Feed'],
                  ['mine', 'My Submissions'],
                ]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setStatusFilter(key);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  statusFilter === key
                    ? 'bg-navy-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {label}
              </button>
            ))}

            {isAdmin && (
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 ml-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={flaggedOnly}
                  onChange={(e) => {
                    setFlaggedOnly(e.target.checked);
                    setPage(1);
                  }}
                  className="accent-amber-700"
                />
                Flagged Only
              </label>
            )}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              list="story-filter-districts"
              value={districtFilter === 'All Districts' ? '' : districtFilter}
              onChange={(e) => {
                const v = e.target.value;
                setDistrictFilter(v.trim() ? v : 'All Districts');
                setPage(1);
              }}
              placeholder="Filter by any district..."
              aria-label="Filter stories by district"
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white w-44"
            />
            <datalist id="story-filter-districts">
              {DISTRICT_NAMES.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
            <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
              {totalCount} {totalCount === 1 ? 'story' : 'stories'}
            </span>
          </div>
        </div>

        {/* Publish Story Form */}
        {showComposer && (
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div>
                <h2 className="font-display text-lg font-bold text-navy-950">
                  Publish Community Achievement
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload verified field photos via Cloudinary. Never upload sensitive victim photos or private residential details.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowComposer(false)}
                className="p-1.5 text-slate-500 hover:text-navy-900 rounded"
                aria-label="Close story composer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePublishStory} className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Achievement Caption
                  </label>
                  <input
                    type="text"
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder="e.g. Koramangala Ward 151 drainage cleared and road reopened"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Story Description
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe how volunteers and community members coordinated relief or restored access..."
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      District
                    </label>
                    <input
                      type="text"
                      list="story-composer-districts"
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      placeholder="Any Indian District"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    />
                    <datalist id="story-composer-districts">
                      {DISTRICT_NAMES.map((d) => (
                        <option key={d} value={d} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Incident Reference (Non-Sensitive Only)
                    </label>
                    <select
                      value={incidentId}
                      onChange={(e) => setIncidentId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">General community effort</option>
                      {publicSafeIncidents.map((inc) => (
                        <option key={inc.id} value={inc.id}>
                          {inc.referenceCode} — {inc.title.slice(0, 42)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentConfirmed}
                    onChange={(e) => setConsentConfirmed(e.target.checked)}
                    className="mt-0.5 accent-teal-700"
                  />
                  <span>
                    I confirm all individuals pictured consented to public sharing and that this post contains no private addresses, medical records, or sensitive emergency media.
                  </span>
                </label>
              </div>

              <div className="lg:col-span-5 flex flex-col justify-between border border-slate-200 rounded-xl p-4 bg-slate-50">
                <div>
                  <p className="text-xs font-semibold text-navy-900">
                    Achievement Photograph (Cloudinary)
                  </p>
                  <div className="mt-3 aspect-[4/3] rounded-lg overflow-hidden border border-slate-200 bg-white flex items-center justify-center">
                    {photoUrl ? (
                      <ResilientImage src={photoUrl} alt="Community achievement preview" />
                    ) : (
                      <div className="text-center p-4">
                        <Camera className="w-7 h-7 text-slate-400 mx-auto" aria-hidden="true" />
                        <p className="text-xs text-slate-500 mt-2">Upload story photo</p>
                      </div>
                    )}
                  </div>
                  <div className="mt-3 space-y-2">
                    <MediaUploadControl
                      apiConfig={apiConfig}
                      category={uploadCategory}
                      existingAssetId={photoAssetId}
                      allowSensitiveToggle={false}
                      uploadLabel="Upload Story Photo"
                      onUploaded={(asset) => {
                        setPhotoAssetId(asset.id);
                        setPhotoUrl(asset.secureUrl);
                      }}
                      onDeleted={() => {
                        setPhotoAssetId(undefined);
                        setPhotoUrl(undefined);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoAssetId(undefined);
                        setPhotoUrl(DEMO_IMAGES.supplyHub);
                      }}
                      className="text-xs font-medium text-teal-700 hover:underline"
                    >
                      Use Sample Relief Hub Photo
                    </button>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-200 flex justify-end">
                  <button
                    type="submit"
                    disabled={submitting || apiConfig.mode === 'demo'}
                    className="px-4 py-2 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 disabled:opacity-50"
                  >
                    {submitting ? 'Publishing...' : 'Submit Achievement Story'}
                  </button>
                </div>
              </div>
            </form>
          </section>
        )}

        {/* Stories Feed */}
        {loading ? (
          <LoadingSkeletonRows rows={4} />
        ) : stories.length === 0 ? (
          <section className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <HeartHandshake className="w-8 h-8 text-teal-700 mx-auto" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-navy-950 mt-3">
              No community stories found
            </h2>
            <p className="text-xs text-slate-600 mt-1 max-w-md mx-auto">
              {apiConfig.mode === 'demo'
                ? 'Switch to Live Backend mode to browse and publish verified MySQL + Cloudinary community stories.'
                : 'Be the first to share a verified relief milestone or adjust your district/moderation filters.'}
            </p>
          </section>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {stories.map((story) => {
              const showComments = Boolean(expandedComments[story.id]);
              const isApproved = story.moderationStatus === 'approved';
              return (
                <article
                  key={story.id}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="aspect-[4/3] bg-slate-100 overflow-hidden relative">
                      <ResilientImage src={story.photoUrl} alt={story.caption} />
                      <span
                        className={`absolute top-3 right-3 px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize shadow-sm ${
                          story.moderationStatus === 'approved'
                            ? 'bg-emerald-700 text-white'
                            : story.moderationStatus === 'rejected'
                            ? 'bg-red-700 text-white'
                            : 'bg-amber-600 text-white'
                        }`}
                      >
                        {story.moderationStatus}
                      </span>
                    </div>

                    <div className="p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-semibold text-navy-950 truncate">
                            {story.authorName}
                          </span>
                          <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded capitalize text-[11px] font-medium">
                            {story.authorRole}
                          </span>
                        </div>
                        <span className="shrink-0">{formatTimeAgo(story.createdAt || '')}</span>
                      </div>

                      <div>
                        <h2 className="font-display text-base font-bold text-navy-950">
                          {story.caption}
                        </h2>
                        <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                          {story.description}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-slate-500 font-medium">{story.district}</span>
                        {story.incidentReference && story.incidentId && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedIncidentId(story.incidentId!);
                              navigate('incidents');
                            }}
                            className="font-mono font-semibold text-teal-700 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded hover:bg-teal-100"
                          >
                            {story.incidentReference}
                          </button>
                        )}
                      </div>

                      {story.moderationNote && (
                        <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5">
                          Moderator note: {story.moderationNote}
                        </p>
                      )}

                      {isAdmin && (story.openReportsCount ?? 0) > 0 && (
                        <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 space-y-1">
                          <p className="font-semibold flex items-center gap-1">
                            <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                            {story.openReportsCount} open content flag(s)
                          </p>
                          {story.reports?.slice(0, 2).map((rep) => (
                            <p key={rep.id} className="text-[11px]">
                              • {rep.reason}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="px-5 pb-5 pt-3 border-t border-slate-100 space-y-3">
                    {/* Reactions & Actions Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          disabled={!isApproved || busyStoryId === story.id}
                          onClick={() => void handleToggleLike(story.id)}
                          className={`inline-flex items-center gap-1.5 font-semibold disabled:opacity-40 ${
                            story.likedByMe ? 'text-red-600' : 'text-slate-600 hover:text-navy-900'
                          }`}
                        >
                          <Heart
                            className={`w-4 h-4 ${story.likedByMe ? 'fill-red-600' : ''}`}
                            aria-hidden="true"
                          />
                          <span className="tabular-nums">{story.likesCount}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedComments((prev) => ({
                              ...prev,
                              [story.id]: !prev[story.id],
                            }))
                          }
                          className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:text-navy-900"
                        >
                          <MessageSquare className="w-4 h-4" aria-hidden="true" />
                          <span className="tabular-nums">{story.commentsCount}</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        {isApproved && story.authorId !== user?.id && (
                          <button
                            type="button"
                            onClick={() => navigate('recognition')}
                            className="inline-flex items-center gap-1 text-teal-700 hover:text-teal-800 font-semibold"
                            title="Send stars & appreciation to volunteer"
                          >
                            <Award className="w-3.5 h-3.5" aria-hidden="true" />
                            Appreciate
                          </button>
                        )}
                        {isApproved && !story.reportedByMe && story.authorId !== user?.id && (
                          <button
                            type="button"
                            onClick={() =>
                              setReportingStoryId(reportingStoryId === story.id ? null : story.id)
                            }
                            className="inline-flex items-center gap-1 text-slate-500 hover:text-amber-700"
                            title="Report inappropriate content"
                          >
                            <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                            Report
                          </button>
                        )}
                        {story.reportedByMe && (
                          <span className="text-[11px] text-amber-700">Flagged</span>
                        )}
                        {(isAdmin || story.authorId === user?.id) && (
                          <button
                            type="button"
                            disabled={busyStoryId === story.id}
                            onClick={() => void handleDeleteStory(story.id)}
                            className="inline-flex items-center gap-1 text-slate-500 hover:text-red-700"
                            title="Delete story"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Admin Moderation Buttons */}
                    {isAdmin && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs">
                        {story.moderationStatus !== 'approved' && (
                          <button
                            type="button"
                            disabled={busyStoryId === story.id}
                            onClick={() => void handleModerate(story.id, 'approve')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 font-semibold bg-teal-700 text-white rounded hover:bg-teal-800"
                          >
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            Approve
                          </button>
                        )}
                        {story.moderationStatus !== 'rejected' && (
                          <button
                            type="button"
                            disabled={busyStoryId === story.id}
                            onClick={() => void handleModerate(story.id, 'reject')}
                            className="px-2.5 py-1 font-semibold bg-white border border-red-200 text-red-700 rounded hover:bg-red-50"
                          >
                            Reject
                          </button>
                        )}
                        {(story.openReportsCount ?? 0) > 0 && (
                          <button
                            type="button"
                            disabled={busyStoryId === story.id}
                            onClick={() => void handleModerate(story.id, 'dismiss_reports')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 font-semibold bg-slate-100 text-navy-900 rounded hover:bg-slate-200"
                          >
                            <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                            Dismiss Flags
                          </button>
                        )}
                      </div>
                    )}

                    {/* Report Reason Input */}
                    {reportingStoryId === story.id && (
                      <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 space-y-2 text-xs">
                        <input
                          type="text"
                          value={reportReason}
                          onChange={(e) => setReportReason(e.target.value)}
                          placeholder="Reason for reporting (e.g. privacy concern)..."
                          className="w-full px-2.5 py-1.5 border border-amber-300 rounded bg-white"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setReportingStoryId(null)}
                            className="px-2.5 py-1 text-slate-600"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={busyStoryId === story.id}
                            onClick={() => void handleSubmitReport(story.id)}
                            className="px-2.5 py-1 font-semibold bg-amber-700 text-white rounded"
                          >
                            Submit Flag
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Expandable Comments Section */}
                    {showComments && (
                      <div className="pt-2 border-t border-slate-100 space-y-2.5 text-xs">
                        {story.comments.length === 0 ? (
                          <p className="text-slate-500">No comments yet.</p>
                        ) : (
                          <div className="space-y-2 max-h-56 overflow-y-auto">
                            {story.comments
                              .filter((c) => !c.parentCommentId)
                              .map((comment) => {
                                const replies = story.comments.filter(
                                  (r) => r.parentCommentId === comment.id
                                );
                                return (
                                  <div key={comment.id} className="space-y-1.5">
                                    <div
                                      className={`p-2 rounded border ${
                                        comment.isHidden
                                          ? 'bg-red-50/70 border-red-200 opacity-75'
                                          : 'bg-slate-50 border-slate-100'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between text-[11px] text-slate-500 gap-2">
                                        <span className="font-semibold text-navy-900">
                                          {comment.authorName} ({comment.authorRole})
                                        </span>
                                        <span>{formatTimeAgo(comment.createdAt || '')}</span>
                                      </div>
                                      <p className="text-slate-700 mt-0.5">{comment.content}</p>
                                      <div className="mt-1 flex items-center gap-3 text-[11px]">
                                        {isApproved && !comment.isHidden && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setReplyTargetByStory((prev) => ({
                                                ...prev,
                                                [story.id]: {
                                                  id: comment.id,
                                                  authorName: comment.authorName,
                                                },
                                              }))
                                            }
                                            className="inline-flex items-center gap-1 text-teal-700 hover:underline font-medium"
                                          >
                                            <CornerDownRight className="w-3 h-3" aria-hidden="true" />
                                            Reply
                                          </button>
                                        )}
                                        {isAdmin && (
                                          <button
                                            type="button"
                                            disabled={busyStoryId === story.id}
                                            onClick={() =>
                                              void handleModerateComment(
                                                story.id,
                                                comment.id,
                                                comment.isHidden ? 'restore' : 'hide'
                                              )
                                            }
                                            className="inline-flex items-center gap-1 text-slate-600 hover:text-red-700"
                                          >
                                            {comment.isHidden ? (
                                              <>
                                                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                                Restore
                                              </>
                                            ) : (
                                              <>
                                                <EyeOff className="w-3 h-3" aria-hidden="true" />
                                                Hide
                                              </>
                                            )}
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                    {replies.map((reply) => (
                                      <div
                                        key={reply.id}
                                        className={`ml-4 p-2 rounded border ${
                                          reply.isHidden
                                            ? 'bg-red-50/70 border-red-200 opacity-75'
                                            : 'bg-white border-slate-200'
                                        }`}
                                      >
                                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                                          <span className="font-semibold text-navy-900 inline-flex items-center gap-1">
                                            <CornerDownRight className="w-3 h-3 text-teal-700" aria-hidden="true" />
                                            {reply.authorName} ({reply.authorRole})
                                          </span>
                                          <span>{formatTimeAgo(reply.createdAt || '')}</span>
                                        </div>
                                        <p className="text-slate-700 mt-0.5">{reply.content}</p>
                                        {isAdmin && (
                                          <button
                                            type="button"
                                            disabled={busyStoryId === story.id}
                                            onClick={() =>
                                              void handleModerateComment(
                                                story.id,
                                                reply.id,
                                                reply.isHidden ? 'restore' : 'hide'
                                              )
                                            }
                                            className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-red-700"
                                          >
                                            {reply.isHidden ? 'Restore reply' : 'Hide reply'}
                                          </button>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                );
                              })}
                          </div>
                        )}

                        {isApproved && (
                          <div className="space-y-1.5">
                            {replyTargetByStory[story.id] && (
                              <div className="flex items-center justify-between text-[11px] bg-teal-50 text-teal-900 px-2.5 py-1 rounded border border-teal-200">
                                <span>
                                  Replying to <strong>{replyTargetByStory[story.id]?.authorName}</strong>
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setReplyTargetByStory((prev) => ({
                                      ...prev,
                                      [story.id]: null,
                                    }))
                                  }
                                  className="text-teal-800 hover:underline font-medium"
                                >
                                  Cancel
                                </button>
                              </div>
                            )}
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={commentInputs[story.id] || ''}
                                onChange={(e) =>
                                  setCommentInputs((prev) => ({
                                    ...prev,
                                    [story.id]: e.target.value,
                                  }))
                                }
                                placeholder={
                                  replyTargetByStory[story.id]
                                    ? 'Write a reply...'
                                    : 'Write an encouraging comment...'
                                }
                                className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-md"
                              />
                              <button
                                type="button"
                                disabled={
                                  busyStoryId === story.id ||
                                  (commentInputs[story.id] || '').trim().length < 2
                                }
                                onClick={() => void handleAddComment(story.id)}
                                className="px-3 py-1.5 font-semibold bg-navy-900 text-white rounded-md hover:bg-navy-800 disabled:opacity-50"
                              >
                                Post
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              Previous
            </button>
            <span className="text-xs font-medium text-slate-600 tabular-nums">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40"
            >
              Next
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
};
