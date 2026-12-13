import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  EyeOff,
  Flame,
  HeartHandshake,
  Medal,
  RotateCcw,
  ShieldCheck,
  Star,
  Trophy,
  Undo2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { AlertBanner, LoadingSkeletonRows, formatTimeAgo } from '../components/SharedUi';
import { lifegridFlaskApi } from '../services/lifegridApi';
import {
  AdminRecognitionAudit,
  AppreciationCategory,
  EligibleAppreciationTarget,
  RecognitionLeaderboardResponse,
  RecognitionSummary,
  UserProfile,
} from '../types/lifegrid';

const APPRECIATION_CATEGORY_LABELS: { value: AppreciationCategory; label: string }[] = [
  { value: 'helpfulness', label: 'Helpfulness & Field Care' },
  { value: 'teamwork', label: 'Teamwork & Coordination' },
  { value: 'dedication', label: 'Dedication & Perseverance' },
  { value: 'calm_response', label: 'Calm Under Emergency Pressure' },
];

export const RecognitionPage: React.FC = () => {
  const { user, apiConfig } = useApp();
  const isAdmin = user?.role === 'admin';

  const [summary, setSummary] = useState<RecognitionSummary | null>(null);
  const [leaderboard, setLeaderboard] = useState<RecognitionLeaderboardResponse | null>(null);
  const [targets, setTargets] = useState<EligibleAppreciationTarget[]>([]);
  const [audit, setAudit] = useState<AdminRecognitionAudit | null>(null);
  const [managedUsers, setManagedUsers] = useState<UserProfile[]>([]);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Leaderboard toggle: monthly vs overall
  const [boardTab, setBoardTab] = useState<'monthly' | 'overall'>('monthly');

  // Appreciate form state
  const [selectedTargetKey, setSelectedTargetKey] = useState('');
  const [stars, setStars] = useState(5);
  const [category, setCategory] = useState<AppreciationCategory>('helpfulness');
  const [message, setMessage] = useState('');

  // Admin award form state
  const [awardUserId, setAwardUserId] = useState('');
  const [awardPoints, setAwardPoints] = useState('25');
  const [awardReason, setAwardReason] = useState('');

  const loadRecognition = useCallback(async () => {
    if (apiConfig.mode === 'demo') {
      setSummary(null);
      setLeaderboard(null);
      setTargets([]);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const [sumRes, lbRes, tgtRes] = await Promise.all([
        lifegridFlaskApi.recognition.summary(apiConfig),
        lifegridFlaskApi.recognition.leaderboard(apiConfig),
        lifegridFlaskApi.recognition.eligibleTargets(apiConfig),
      ]);
      setSummary(sumRes);
      setLeaderboard(lbRes);
      setTargets(tgtRes);
      const firstOpen = tgtRes.find((t) => !t.alreadyAppreciated);
      if (firstOpen) {
        setSelectedTargetKey(firstOpen.contributionKey);
      }

      if (isAdmin) {
        const [auditRes, usersRes] = await Promise.all([
          lifegridFlaskApi.recognition.adminAudit(apiConfig),
          lifegridFlaskApi.auth.listUsers(apiConfig),
        ]);
        setAudit(auditRes);
        setManagedUsers(usersRes.filter((u) => u.role !== 'admin'));
        if (usersRes.length > 0 && !awardUserId) {
          const firstTarget = usersRes.find((u) => u.role === 'volunteer') || usersRes[0];
          if (firstTarget) setAwardUserId(firstTarget.id);
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to load recognition and impact records.'
      );
    } finally {
      setLoading(false);
    }
  }, [apiConfig, isAdmin, awardUserId]);

  useEffect(() => {
    void loadRecognition();
  }, [loadRecognition]);

  const handleSubmitAppreciation = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = targets.find((t) => t.contributionKey === selectedTargetKey);
    if (!target) {
      setErrorMsg('Select a verified completed mission or approved community story to appreciate.');
      return;
    }
    if (target.alreadyAppreciated) {
      setErrorMsg('You have already submitted appreciation for this contribution.');
      return;
    }
    if (message.trim().length < 4) {
      setErrorMsg('Please write a short thank-you note (at least 4 characters).');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await lifegridFlaskApi.recognition.appreciate(apiConfig, {
        incidentId: target.type === 'incident' ? target.incidentId : undefined,
        storyId: target.type === 'story' ? target.storyId : undefined,
        stars,
        category,
        message: message.trim(),
      });
      setMessage('');
      setNoticeMsg(`Appreciation sent to ${target.volunteerName}.`);
      await loadRecognition();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send appreciation.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdminManualAward = async (e: React.FormEvent) => {
    e.preventDefault();
    const pts = Number(awardPoints);
    if (!awardUserId || !Number.isFinite(pts) || pts <= 0) {
      setErrorMsg('Select a recipient and enter positive points.');
      return;
    }
    if (awardReason.trim().length < 5) {
      setErrorMsg('Provide an audit reason of at least 5 characters.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await lifegridFlaskApi.recognition.adminAward(apiConfig, {
        userId: awardUserId,
        points: Math.round(pts),
        reason: awardReason.trim(),
      });
      setAwardReason('');
      setNoticeMsg('Verified points awarded and recorded in the ledger.');
      await loadRecognition();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to award verified points.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeTx = async (txId: string) => {
    const reason = window.prompt('Enter audit reason for revoking this ledger transaction:');
    if (!reason || reason.trim().length < 5) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await lifegridFlaskApi.recognition.adminRevokeTransaction(apiConfig, txId, reason.trim());
      setNoticeMsg('Ledger transaction revoked with audit log.');
      await loadRecognition();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to revoke transaction.');
    } finally {
      setBusy(false);
    }
  };

  const handleModerateAppreciation = async (appId: string, action: 'hide' | 'restore') => {
    const reason =
      action === 'hide'
        ? window.prompt('Enter moderation reason (optional):') || 'Abuse moderation review'
        : 'Restored by admin';
    setBusy(true);
    setErrorMsg(null);
    try {
      await lifegridFlaskApi.recognition.adminModerateAppreciation(apiConfig, appId, {
        action,
        reason,
      });
      setNoticeMsg(`Appreciation ${action === 'hide' ? 'hidden' : 'restored'}.`);
      await loadRecognition();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to moderate appreciation.');
    } finally {
      setBusy(false);
    }
  };

  const handleModerateBadge = async (badgeId: string, action: 'revoke' | 'restore') => {
    const reason =
      action === 'revoke'
        ? window.prompt('Enter audit reason for revoking this badge:')
        : 'Restored after audit verification';
    if (action === 'revoke' && (!reason || reason.trim().length < 3)) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await lifegridFlaskApi.recognition.adminModerateBadge(apiConfig, badgeId, {
        action,
        reason: reason?.trim(),
      });
      setNoticeMsg(`Badge ${action === 'revoke' ? 'revoked' : 'restored'}.`);
      await loadRecognition();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update badge.');
    } finally {
      setBusy(false);
    }
  };

  const earnedByCode = new Map(summary?.badges.map((b) => [b.badgeCode, b]) || []);
  const boardRows =
    boardTab === 'monthly'
      ? leaderboard?.monthlyBoard || []
      : leaderboard?.overallBoard || [];

  return (
    <WorkspaceShell>
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-teal-700">
              Verified Service Ledger & Community Gratitude
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-navy-950 mt-1">
              Recognition, Badges & Impact
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Points and badges are computed strictly from verified field operations, supply fulfillment, and approved stories—never from self-submission or popularity alone.
            </p>
          </div>
        </div>

        {errorMsg && (
          <AlertBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
        )}
        {noticeMsg && (
          <AlertBanner tone="success" message={noticeMsg} onDismiss={() => setNoticeMsg(null)} />
        )}

        {loading && !summary ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <LoadingSkeletonRows rows={4} />
          </div>
        ) : apiConfig.mode === 'demo' ? (
          <section className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <Award className="w-8 h-8 text-teal-700 mx-auto" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-navy-950 mt-3">
              Live Flask + MySQL Required for Verified Ledger
            </h2>
            <p className="text-xs text-slate-600 mt-1 max-w-md mx-auto">
              Switch to Live Backend mode to view real point transactions, achievement badges, stars, and appreciation records.
            </p>
          </section>
        ) : (
          <>
            {/* Top Summary Strip */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
              <div className="p-5">
                <p className="text-xs text-slate-500">Total Verified Points</p>
                <p className="font-display text-2xl font-bold text-navy-950 mt-1 tabular-nums flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-teal-700" aria-hidden="true" />
                  {summary?.totalPoints ?? 0}
                </p>
                <p className="text-xs text-slate-500 mt-1">Audit-backed ledger balance</p>
              </div>
              <div className="p-5">
                <p className="text-xs text-slate-500">Earned This Month</p>
                <p className="font-display text-2xl font-bold text-navy-950 mt-1 tabular-nums flex items-center gap-2">
                  <Flame className="w-5 h-5 text-amber-600" aria-hidden="true" />
                  {summary?.monthlyPoints ?? 0}
                </p>
                <p className="text-xs text-slate-500 mt-1">Current calendar month</p>
              </div>
              <div className="p-5">
                <p className="text-xs text-slate-500">Earned Badges</p>
                <p className="font-display text-2xl font-bold text-navy-950 mt-1 tabular-nums flex items-center gap-2">
                  <Medal className="w-5 h-5 text-teal-700" aria-hidden="true" />
                  {summary?.badges.filter((b) => b.status === 'earned').length ?? 0} /{' '}
                  {summary?.badgeCatalog.length ?? 6}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {summary?.completedMissions ?? 0} verified missions completed
                </p>
              </div>
              <div className="p-5">
                <p className="text-xs text-slate-500">Community Stars</p>
                <p className="font-display text-2xl font-bold text-navy-950 mt-1 tabular-nums flex items-center gap-2">
                  <Star className="w-5 h-5 text-amber-500 fill-amber-500" aria-hidden="true" />
                  {summary?.averageStars ?? 0}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  From {summary?.appreciationCount ?? 0} approved appreciations
                </p>
              </div>
            </section>

            {/* Achievement Badges Showcase */}
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div>
                <h2 className="font-display text-base font-bold text-navy-950">
                  Achievement Badges
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Automatically awarded upon verified incident resolutions, supply dispatches, and community teamwork
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {(summary?.badgeCatalog || []).map((item) => {
                  const userBadge = earnedByCode.get(item.code);
                  const isEarned = userBadge?.status === 'earned';
                  const isRevoked = userBadge?.status === 'revoked';
                  return (
                    <div
                      key={item.code}
                      className={`p-4 rounded-xl border ${
                        isEarned
                          ? 'border-teal-200 bg-teal-50/40'
                          : isRevoked
                          ? 'border-red-200 bg-red-50/40'
                          : 'border-slate-200 bg-slate-50/60 opacity-80'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Award
                            className={`w-5 h-5 shrink-0 ${
                              isEarned ? 'text-teal-700' : 'text-slate-400'
                            }`}
                            aria-hidden="true"
                          />
                          <h3 className="text-sm font-bold text-navy-950">{item.name}</h3>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                            isEarned
                              ? 'bg-teal-700 text-white'
                              : isRevoked
                              ? 'bg-red-700 text-white'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {isEarned ? 'Earned' : isRevoked ? 'Revoked' : 'In Progress'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                        {item.description}
                      </p>
                      {userBadge?.awardedAt && (
                        <p className="text-[11px] text-slate-500 mt-2">
                          {isRevoked
                            ? `Revoked: ${userBadge.revocationReason || 'Admin audit'}`
                            : `Awarded ${formatTimeAgo(userBadge.awardedAt)}`}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Appreciate a Volunteer + Leaderboard */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Appreciate Volunteer Form */}
              <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <HeartHandshake className="w-5 h-5 text-teal-700" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-navy-950">
                    Appreciate a Volunteer
                  </h2>
                </div>
                <p className="text-xs text-slate-600">
                  Recognize helpfulness, teamwork, and calm dedication on resolved missions or approved stories. Self-appreciation and duplicate ratings are blocked.
                </p>

                {targets.length === 0 ? (
                  <p className="text-xs text-slate-500 p-4 rounded-lg bg-slate-50 border border-slate-200">
                    No resolved missions or approved volunteer stories available to appreciate yet.
                  </p>
                ) : (
                  <form onSubmit={handleSubmitAppreciation} className="space-y-3.5 text-xs">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Verified Contribution
                      </label>
                      <select
                        value={selectedTargetKey}
                        onChange={(e) => setSelectedTargetKey(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="">Select completed work...</option>
                        {targets.map((t) => (
                          <option
                            key={t.contributionKey}
                            value={t.contributionKey}
                            disabled={t.alreadyAppreciated}
                          >
                            {t.volunteerName} — {t.label}{' '}
                            {t.alreadyAppreciated ? '(Already appreciated)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Star Rating
                        </label>
                        <div className="flex items-center gap-1 py-1.5">
                          {[1, 2, 3, 4, 5].map((value) => (
                            <button
                              key={value}
                              type="button"
                              onClick={() => setStars(value)}
                              aria-label={`${value} stars`}
                              className="p-1 rounded hover:bg-slate-100"
                            >
                              <Star
                                className={`w-5 h-5 ${
                                  value <= stars
                                    ? 'text-amber-500 fill-amber-500'
                                    : 'text-slate-300'
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Category
                        </label>
                        <select
                          value={category}
                          onChange={(e) => setCategory(e.target.value as AppreciationCategory)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                        >
                          {APPRECIATION_CATEGORY_LABELS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Thank-You Note
                      </label>
                      <textarea
                        rows={2}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="Share how this responder helped your neighborhood or team..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={busy || !selectedTargetKey}
                      className="w-full py-2.5 font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 disabled:opacity-50"
                    >
                      {busy ? 'Submitting...' : 'Send Verified Appreciation'}
                    </button>
                  </form>
                )}
              </section>

              {/* Right: Monthly & Overall Recognition Board */}
              <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-bold text-navy-950">
                      Responder Recognition Board
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {leaderboard?.advisoryNotice ||
                        'Rankings celebrate verified service and never influence emergency triage or dispatch priority.'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 text-xs">
                    <button
                      type="button"
                      onClick={() => setBoardTab('monthly')}
                      className={`px-3 py-1 rounded-md font-semibold ${
                        boardTab === 'monthly'
                          ? 'bg-white text-navy-950 shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      This Month
                    </button>
                    <button
                      type="button"
                      onClick={() => setBoardTab('overall')}
                      className={`px-3 py-1 rounded-md font-semibold ${
                        boardTab === 'overall'
                          ? 'bg-white text-navy-950 shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      All Time
                    </button>
                  </div>
                </div>

                {boardRows.length === 0 ? (
                  <p className="p-6 text-xs text-slate-500">
                    No verified recognition points recorded yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {boardRows.map((entry, idx) => (
                      <div
                        key={entry.userId}
                        className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-6 h-6 rounded-full bg-slate-100 text-navy-950 font-bold flex items-center justify-center shrink-0 tabular-nums">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-navy-950 truncate">
                              {entry.fullName}{' '}
                              {entry.callSign && (
                                <span className="font-mono text-[11px] text-teal-700 font-normal">
                                  ({entry.callSign})
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {entry.district} · {entry.completedMissions} missions ·{' '}
                              {entry.badges.length} badges
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-4 shrink-0 tabular-nums">
                          {entry.appreciationCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                              <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                              {entry.averageStars} ({entry.appreciationCount})
                            </span>
                          )}
                          <span className="px-2.5 py-1 rounded-md bg-navy-900 text-white font-semibold">
                            {boardTab === 'monthly' ? entry.monthlyPoints : entry.totalPoints} pts
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Appreciations Received & Point Ledger History */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h2 className="font-display text-base font-bold text-navy-950">
                  Community Appreciation Received
                </h2>
                {!summary || summary.appreciationsReceived.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No appreciations received yet. Completed missions and approved stories are eligible for community gratitude.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {summary.appreciationsReceived.map((app) => (
                      <div
                        key={app.id}
                        className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-navy-950">
                            From {app.giverName}
                          </span>
                          <span className="inline-flex items-center gap-1 text-amber-600 font-semibold">
                            {'★'.repeat(app.stars)}
                          </span>
                        </div>
                        <p className="text-[11px] text-teal-700 font-medium capitalize">
                          {app.category.replace('_', ' ')} · {app.contributionLabel}
                        </p>
                        {app.message && <p className="text-slate-700">{app.message}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h2 className="font-display text-base font-bold text-navy-950">
                  Verified Point Ledger History
                </h2>
                {!summary || summary.ledger.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No point transactions logged in your ledger yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {summary.ledger.map((tx) => (
                      <div
                        key={tx.id}
                        className="py-2.5 flex items-start justify-between gap-3 text-xs"
                      >
                        <div>
                          <p
                            className={`font-medium ${
                              tx.status === 'revoked'
                                ? 'line-through text-slate-400'
                                : 'text-navy-950'
                            }`}
                          >
                            {tx.reason}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {tx.sourceType.replace('_', ' ')} ·{' '}
                            {tx.createdAt ? formatTimeAgo(tx.createdAt) : ''}
                            {tx.status === 'revoked' && tx.revocationReason
                              ? ` · Revoked: ${tx.revocationReason}`
                              : ''}
                          </p>
                        </div>
                        <span
                          className={`font-mono font-bold shrink-0 ${
                            tx.status === 'revoked'
                              ? 'text-slate-400'
                              : tx.pointsDelta >= 0
                              ? 'text-teal-700'
                              : 'text-red-700'
                          }`}
                        >
                          {tx.pointsDelta >= 0 ? `+${tx.pointsDelta}` : tx.pointsDelta}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Admin Governance & Audit Section */}
            {isAdmin && (
              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
                <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
                  <ShieldCheck className="w-5 h-5 text-teal-700" aria-hidden="true" />
                  <div>
                    <h2 className="font-display text-base font-bold text-navy-950">
                      Admin Recognition Governance & Audit Trail
                    </h2>
                    <p className="text-xs text-slate-500">
                      Award verified commendations, revoke invalid points with audit reasons, or moderate abuse ratings.
                    </p>
                  </div>
                </div>

                {/* Award Verified Bonus Form */}
                <form
                  onSubmit={handleAdminManualAward}
                  className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end text-xs bg-slate-50 p-4 rounded-xl border border-slate-200"
                >
                  <div className="md:col-span-4">
                    <label className="block font-medium text-slate-700 mb-1">
                      Recipient Volunteer / Citizen
                    </label>
                    <select
                      value={awardUserId}
                      onChange={(e) => setAwardUserId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Select account...</option>
                      {managedUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName} ({u.role} · {u.district})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className="block font-medium text-slate-700 mb-1">
                      Points
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={awardPoints}
                      onChange={(e) => setAwardPoints(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white tabular-nums"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <label className="block font-medium text-slate-700 mb-1">
                      Verified Audit Reason
                    </label>
                    <input
                      type="text"
                      value={awardReason}
                      onChange={(e) => setAwardReason(e.target.value)}
                      placeholder="e.g. District rescue commendation"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <button
                      type="submit"
                      disabled={busy || !awardUserId}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Award
                    </button>
                  </div>
                </form>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Ledger Audit */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold text-navy-900">
                      Recent Ledger Transactions ({audit?.transactions.length ?? 0})
                    </h3>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-72 overflow-y-auto">
                      {(audit?.transactions || []).map((tx) => (
                        <div
                          key={tx.id}
                          className="p-3 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-navy-950 truncate">
                              {tx.userName || tx.userId} ({tx.pointsDelta >= 0 ? `+${tx.pointsDelta}` : tx.pointsDelta} pts)
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">{tx.reason}</p>
                            {tx.status === 'revoked' && (
                              <p className="text-[11px] text-red-700">
                                Revoked: {tx.revocationReason}
                              </p>
                            )}
                          </div>
                          {tx.status === 'active' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRevokeTx(tx.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white border border-red-200 text-red-700 rounded hover:bg-red-50 shrink-0"
                            >
                              <Undo2 className="w-3 h-3" aria-hidden="true" />
                              Revoke
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Appreciation & Badge Moderation */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold text-navy-900">
                      Appreciations & Badges Audit
                    </h3>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-72 overflow-y-auto">
                      {(audit?.appreciations || []).map((app) => (
                        <div
                          key={app.id}
                          className="p-3 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-navy-950 truncate">
                              {app.giverName} → {app.recipientName} ({app.stars}★)
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {app.contributionLabel} · {app.moderationStatus}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleModerateAppreciation(
                                app.id,
                                app.moderationStatus === 'hidden' ? 'restore' : 'hide'
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white border border-slate-300 text-navy-900 rounded hover:bg-slate-50 shrink-0"
                          >
                            {app.moderationStatus === 'hidden' ? (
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
                        </div>
                      ))}
                      {(audit?.badges || []).map((b) => (
                        <div
                          key={b.id}
                          className="p-3 flex items-center justify-between gap-2 text-xs bg-slate-50/60"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-navy-950 truncate">
                              Badge: {b.badgeName} ({b.status})
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {b.awardedReason}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleModerateBadge(
                                b.id,
                                b.status === 'earned' ? 'revoke' : 'restore'
                              )
                            }
                            className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-slate-300 text-navy-900 rounded hover:bg-slate-50 shrink-0"
                          >
                            {b.status === 'earned' ? 'Revoke Badge' : 'Restore'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </WorkspaceShell>
  );
};
