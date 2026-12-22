import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, CheckCheck, RefreshCw, Search } from 'lucide-react';
import { extractApiError } from '../api/client';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  syncLowStockNotifications,
  type AppNotification,
} from '../api/notificationApi';
import { FormAlert } from '../components/auth/FormAlert';
import { MetricCard } from '../components/dashboard/MetricCard';
import { SectionCard } from '../components/dashboard/SectionCard';
import { NotificationSkeleton } from '../components/notifications/NotificationSkeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { useAuth } from '../context/AuthContext';
import { formatDateIST, formatQty, isWholeNumberUnit } from '../utils/format';
import {
  filterNotifications,
  formatNotificationStatus,
  summarizeNotifications,
  type NotificationFilterTab,
} from '../utils/notifications';

const FILTER_TABS: ReadonlyArray<readonly [NotificationFilterTab, string]> = [
  ['all', 'All'],
  ['unread', 'Unread'],
  ['low_stock', 'Low stock'],
  ['expiring_7d', 'Expiring ≤7d'],
  ['expiring_3d', 'Expiring ≤3d'],
  ['expired', 'Expired'],
  ['resolved', 'Resolved'],
];

export function NotificationsPage() {
  const { shopId } = useAuth();

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [tab, setTab] = useState<NotificationFilterTab>('all');
  const [search, setSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadNotifications = useCallback(async () => {
    if (!shopId) return;
    setLoading(true);
    setError('');
    try {
      const res = await listNotifications({ limit: 100 });
      setNotifications(res.notifications);
    } catch (err) {
      setError(extractApiError(err, 'Could not load notifications.').message);
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  }, [shopId]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const summary = useMemo(
    () => summarizeNotifications(notifications),
    [notifications]
  );

  const visibleNotifications = useMemo(
    () => filterNotifications(notifications, tab, search),
    [notifications, tab, search]
  );

  const handleSync = async () => {
    if (!shopId) return;
    setSyncing(true);
    setError('');
    setNotice('');
    try {
      const res = await syncLowStockNotifications();
      setNotifications(res.notifications);
      const parts: string[] = [];
      if (res.created > 0) parts.push(`${res.created} new`);
      if (res.updated > 0) parts.push(`${res.updated} updated`);
      if (res.resolved > 0) parts.push(`${res.resolved} resolved`);
      setNotice(
        parts.length > 0
          ? `Stock and expiry checked: ${parts.join(', ')}.`
          : 'Stock and expiry checked: all active alerts are already up to date.'
      );
    } catch (err) {
      setError(extractApiError(err, 'Could not check stock and expiry levels.').message);
    } finally {
      setSyncing(false);
    }
  };

  const handleMarkRead = async (note: AppNotification) => {
    if (note.isRead) return;
    setMarkingId(note.id);
    setError('');
    try {
      const updated = await markNotificationRead(note.id);
      setNotifications((prev) =>
        prev.map((item) => (item.id === note.id ? updated : item))
      );
    } catch (err) {
      setError(extractApiError(err, 'Could not mark notification as read.').message);
    } finally {
      setMarkingId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (summary.unread === 0) return;
    setMarkingAll(true);
    setError('');
    setNotice('');
    try {
      const res = await markAllNotificationsRead();
      const readAt = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((item) =>
          item.isRead ? item : { ...item, isRead: true, readAt }
        )
      );
      setNotice(
        res.updatedCount > 0
          ? `Marked ${res.updatedCount} ${res.updatedCount === 1 ? 'notification' : 'notifications'} as read.`
          : 'All notifications are already marked as read.'
      );
    } catch (err) {
      setError(extractApiError(err, 'Could not mark all notifications as read.').message);
    } finally {
      setMarkingAll(false);
    }
  };

  const totalExpiring7d = summary.expiring7d + summary.expiring3d;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">
            Notifications
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Shop-specific low-stock and batch expiry alerts synced automatically in IST
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2.5 lg:flex-nowrap">
          <button
            type="button"
            onClick={handleMarkAllRead}
            disabled={loading || markingAll || summary.unread === 0}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40"
          >
            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {markingAll ? 'Marking…' : 'Mark all read'}
          </button>

          <button
            type="button"
            onClick={handleSync}
            disabled={loading || syncing}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0F766E] px-4 text-xs font-medium text-white transition-colors hover:bg-[#115E59] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {syncing ? 'Checking…' : 'Check stock & expiry'}
          </button>
        </div>
      </div>

      {error && (
        <FormAlert
          variant="error"
          message={error}
          action={
            <button
              type="button"
              onClick={loadNotifications}
              className="text-xs font-semibold text-red-800 underline underline-offset-2 hover:text-red-950"
            >
              Retry
            </button>
          }
        />
      )}

      {notice && <FormAlert variant="success" message={notice} />}

      {loading ? (
        <NotificationSkeleton />
      ) : (
        <>
          <section
            aria-label="Notification summary metrics"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <MetricCard
              label="Unread notifications"
              value={String(summary.unread)}
              subtext={summary.unread === 0 ? 'All caught up' : 'Waiting for review'}
            />
            <MetricCard
              label="Active alerts"
              value={String(summary.active)}
              subtext={`${summary.lowStock} low stock · ${summary.resolved} resolved`}
            />
            <MetricCard
              label="Expiring ≤7 days"
              value={String(totalExpiring7d)}
              subtext={`${summary.expiring3d} within 3 days · ${summary.expiring7d} in 4–7 days`}
            />
            <MetricCard
              label="Expired batches"
              value={String(summary.expired)}
              subtext={summary.expired === 0 ? 'No expired stock on shelf' : 'Blocked from normal sales'}
            />
          </section>

          <SectionCard
            title="Inventory & expiry alerts"
            description="Duplicate active alerts are prevented automatically using batch-level expiry dates and product reorder levels"
            noPadding
          >
            <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between sm:px-6">
              <div className="inline-flex max-w-full flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
                {FILTER_TABS.map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTab(key)}
                    className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      tab === key
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                    {key === 'unread' && summary.unread > 0 ? (
                      <span className="ml-1.5 font-mono text-[11px] text-slate-500 tabular-nums">
                        {summary.unread}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>

              <div className="relative w-full lg:w-64">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search product, batch, or alert…"
                  aria-label="Search notifications"
                  className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-700 focus:border-[#0F766E] focus:outline-none"
                />
              </div>
            </div>

            {visibleNotifications.length === 0 ? (
              <EmptyState
                title={notifications.length === 0 ? 'No notifications yet' : 'No matching notifications'}
                description={
                  notifications.length === 0
                    ? 'Run a check to compare active products against reorder levels and scan batch expiry dates.'
                    : 'Try switching tabs or clearing your search text.'
                }
                action={
                  notifications.length === 0 ? (
                    <button
                      type="button"
                      onClick={handleSync}
                      disabled={syncing}
                      className="inline-flex h-9 items-center rounded-lg bg-[#0F766E] px-4 text-xs font-medium text-white hover:bg-[#115E59] disabled:opacity-50"
                    >
                      Check stock & expiry
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setTab('all');
                        setSearch('');
                      }}
                      className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Reset filters
                    </button>
                  )
                }
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {visibleNotifications.map((note) => {
                  const statusMeta = formatNotificationStatus(
                    note.status,
                    note.type,
                    note.severity,
                    note.dedupeKey
                  );
                  const fractional = !isWholeNumberUnit(note.unit);
                  const isActive = note.status === 'active';
                  const isExpiry = note.type === 'expiring_soon' || note.type === 'expired';

                  return (
                    <article
                      key={note.id}
                      className={`flex flex-col gap-3 px-4 py-4 transition-colors sm:flex-row sm:items-start sm:justify-between sm:px-6 ${
                        note.isRead ? 'bg-white' : 'bg-[#F0FDFA]/50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className={`font-semibold ${statusMeta.textClass}`}>
                            {statusMeta.label}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="text-slate-600">{note.isRead ? 'Read' : 'Unread'}</span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="text-slate-500 tabular-nums">
                            {formatDateIST(note.updatedAt || note.createdAt, true)}
                          </span>
                        </div>

                        <h3 className="mt-1 text-sm font-semibold text-slate-900">{note.title}</h3>
                        <p className="mt-0.5 text-sm leading-relaxed text-slate-600">{note.message}</p>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                          <span>{note.productName}</span>
                          {note.sku ? (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="font-mono">{note.sku}</span>
                            </>
                          ) : null}
                          {note.batchNumber ? (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="font-mono">Batch {note.batchNumber}</span>
                            </>
                          ) : null}
                          {note.expiryDate ? (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span>Exp {formatDateIST(note.expiryDate)}</span>
                            </>
                          ) : null}
                          {!isExpiry && note.stockQuantity !== null ? (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span>Stock {formatQty(note.stockQuantity, note.unit, fractional)}</span>
                            </>
                          ) : null}
                          {!isExpiry && note.reorderLevel !== null ? (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span>Reorder level {formatQty(note.reorderLevel, note.unit, fractional)}</span>
                            </>
                          ) : null}
                          {note.resolvedAt ? (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span>Resolved {formatDateIST(note.resolvedAt, true)}</span>
                            </>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 sm:pt-1">
                        {isActive && (
                          <Link
                            to={isExpiry ? '/expiry' : '/purchases?new=1'}
                            className="inline-flex h-8 items-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-[#0F766E] transition-colors hover:border-[#0F766E]/40 hover:bg-[#F0FDFA]"
                          >
                            {isExpiry ? 'View expiry' : 'Restock'}
                          </Link>
                        )}
                        {!note.isRead && (
                          <button
                            type="button"
                            onClick={() => handleMarkRead(note)}
                            disabled={markingId === note.id}
                            aria-label={`Mark '${note.title}' as read`}
                            className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            {markingId === note.id ? 'Saving…' : 'Mark read'}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </SectionCard>
        </>
      )}
    </div>
  );
}
