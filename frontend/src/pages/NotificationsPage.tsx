import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, Mail } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { AlertBanner, formatTimeAgo } from '../components/SharedUi';
import { lifegridFlaskApi } from '../services/lifegridApi';
import { EmailDeliveryLogItem, PlatformNotification } from '../types/lifegrid';

export const NotificationsPage: React.FC = () => {
  const {
    user,
    apiConfig,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    navigate,
    setSelectedIncidentId,
  } = useApp();

  const [categoryFilter, setCategoryFilter] = useState<
    'all' | PlatformNotification['category']
  >('all');
  const [notifError, setNotifError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [emailLogs, setEmailLogs] = useState<EmailDeliveryLogItem[]>([]);
  const [loadingEmailLogs, setLoadingEmailLogs] = useState(false);

  const loadEmailLogs = useCallback(async () => {
    if (apiConfig.mode !== 'live_flask' || user?.role !== 'admin') return;
    setLoadingEmailLogs(true);
    try {
      const rows = await lifegridFlaskApi.notifications.listEmailLogs(apiConfig);
      setEmailLogs(rows);
    } catch {
      // Non-critical admin audit log load failure handled silently
    } finally {
      setLoadingEmailLogs(false);
    }
  }, [apiConfig, user?.role]);

  useEffect(() => {
    void loadEmailLogs();
  }, [loadEmailLogs]);

  const filtered = notifications.filter(
    (n) => categoryFilter === 'all' || n.category === categoryFilter
  );

  const handleMarkOne = async (id: string) => {
    setNotifError(null);
    try {
      await markNotificationRead(id);
    } catch (err) {
      setNotifError(
        err instanceof Error ? err.message : 'Failed to mark notification as read.'
      );
    }
  };

  const handleMarkAll = async () => {
    setNotifError(null);
    setMarkingAll(true);
    try {
      await markAllNotificationsRead();
    } catch (err) {
      setNotifError(
        err instanceof Error ? err.message : 'Failed to mark all notifications as read.'
      );
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <WorkspaceShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-navy-950">
              Notification Centre
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Operational alerts, dispatch confirmations, and depot threshold notices.
            </p>
          </div>
          <button
            type="button"
            disabled={markingAll}
            onClick={() => void handleMarkAll()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-slate-200 text-navy-900 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <CheckCheck className="w-4 h-4 text-teal-700" aria-hidden="true" />
            {markingAll ? 'Updating...' : 'Mark All Read'}
          </button>
        </div>

        {notifError && (
          <AlertBanner
            tone="error"
            message={notifError}
            onDismiss={() => setNotifError(null)}
          />
        )}

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          {(
            [
              ['all', 'All Alerts'],
              ['critical_alert', 'Critical'],
              ['dispatch', 'Dispatch'],
              ['resource', 'Resources'],
              ['system', 'System'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setCategoryFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                categoryFilter === key
                  ? 'bg-white text-navy-950 shadow-sm'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <section className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {filtered.length === 0 ? (
            <div className="p-10 text-center">
              <Bell className="w-7 h-7 text-slate-400 mx-auto" aria-hidden="true" />
              <p className="text-sm font-semibold text-navy-950 mt-2">
                No notifications in this category
              </p>
            </div>
          ) : (
            filtered.map((item) => (
              <div
                key={item.id}
                className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  item.read ? 'bg-white' : 'bg-teal-50/35'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span
                      className={`font-semibold ${
                        item.category === 'critical_alert'
                          ? 'text-red-700'
                          : item.category === 'dispatch'
                          ? 'text-teal-700'
                          : 'text-navy-800'
                      }`}
                    >
                      {item.category.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatTimeAgo(item.createdAt)}</span>
                    {!item.read && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-teal-700">Unread</span>
                      </>
                    )}
                  </div>
                  <h2 className="text-sm font-bold text-navy-950">{item.title}</h2>
                  <p className="text-xs text-slate-600 leading-relaxed">{item.message}</p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {!item.read && (
                    <button
                      type="button"
                      onClick={() => void handleMarkOne(item.id)}
                      className="text-xs font-medium text-slate-600 hover:text-navy-900 whitespace-nowrap"
                    >
                      Mark Read
                    </button>
                  )}
                  {item.targetPage && (
                    <button
                      type="button"
                      onClick={() => {
                        if (item.linkedIncidentId) {
                          setSelectedIncidentId(item.linkedIncidentId);
                        }
                        navigate(item.targetPage!);
                      }}
                      className="px-3 py-1.5 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 whitespace-nowrap"
                    >
                      Open Module
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </section>

        {user?.role === 'admin' && apiConfig.mode === 'live_flask' && (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-teal-700" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-base font-bold text-navy-950">
                    Transactional Email Delivery Audit
                  </h2>
                  <p className="text-xs text-slate-500">
                    Tracks Resend provider acceptance (`accepted`), failures (`failed`), and skipped development logs
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={loadingEmailLogs}
                onClick={() => void loadEmailLogs()}
                className="text-xs font-semibold text-teal-700 hover:underline disabled:opacity-50"
              >
                {loadingEmailLogs ? 'Refreshing...' : 'Refresh Logs'}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Event</th>
                    <th className="py-2.5 px-4">Recipient</th>
                    <th className="py-2.5 px-4">Reference</th>
                    <th className="py-2.5 px-4">Provider</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Attempts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {emailLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 px-4 text-center text-slate-500">
                        No email delivery logs recorded yet.
                      </td>
                    </tr>
                  ) : (
                    emailLogs.slice(0, 15).map((row) => (
                      <tr key={row.id}>
                        <td className="py-2.5 px-4 font-medium text-navy-950">
                          {row.eventType.replace(/_/g, ' ')}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">{row.recipientEmail}</td>
                        <td className="py-2.5 px-4 font-mono text-teal-700">
                          {row.referenceCode || '—'}
                        </td>
                        <td className="py-2.5 px-4 uppercase text-slate-500">{row.provider}</td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`font-semibold uppercase ${
                              row.status === 'accepted'
                                ? 'text-emerald-700'
                                : row.status === 'failed'
                                ? 'text-red-700'
                                : row.status === 'pending'
                                ? 'text-amber-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {row.status}
                          </span>
                          {row.errorSummary && (
                            <p className="text-[11px] text-red-700 mt-1 max-w-xs break-words">
                              {row.errorSummary}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          {row.attempts}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </WorkspaceShell>
  );
};
