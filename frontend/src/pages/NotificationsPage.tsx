import React, { useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { formatTimeAgo } from '../components/SharedUi';
import { PlatformNotification } from '../types/lifegrid';

export const NotificationsPage: React.FC = () => {
  const {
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
            <h1 className="font-display text-2xl font-bold text-navy-950">
              Notification Centre
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Operational alerts, dispatch confirmations, depot threshold warnings, and API notices.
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
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs font-medium text-red-800">
            {notifError}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          {(
            [
              ['all', 'All Alerts'],
              ['critical_alert', 'Critical'],
              ['dispatch', 'Dispatch'],
              ['resource', 'Resources'],
              ['system', 'System & API'],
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
      </div>
    </WorkspaceShell>
  );
};
