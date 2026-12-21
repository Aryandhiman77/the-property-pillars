"use client";

import MuiButton from "@mui/material/Button";
import { createPortal } from "react-dom";
import {useRouter} from "next/navigation";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {localePrefix} from "@the-property-pillar/contracts";
import { ArrowRight, Bell, Check, CheckCheck, Phone, X } from "lucide-react";
import { apiRequest } from "@/lib/api/client";
import { adminStatusLabel } from "@/features/admin";
import { LoadingRows } from "@/components/ui/loading-skeleton";
import styles from "./dashboard.module.css";
import {
  notificationRefreshEvent,
  serviceRefreshEvent,
} from "@/features/skilled-services/realtime";

type NotificationEntry = {
  id: string;
  title: string;
  action: string;
  status: string | null;
  createdAt: string;
  readAt: string | null;
  collection: string;
  collectionLabel: string;
  itemId: string;
  message?: string;
  contactPhone?: string;
  serviceId?: string;
};
type NotificationPage = {
  entries: NotificationEntry[];
  nextCursor: string | null;
  unreadCount: number;
  unreadEntries?: NotificationEntry[];
};

const date = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
});

export function useNotifications(enabled = true) {
  const [unread, setUnread] = useState<NotificationEntry[]>([]);
  const [all, setAll] = useState<NotificationEntry[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [failure, setFailure] = useState(false);
  const [pending, setPending] = useState(true);
  const [readById, setReadById] = useState<Record<string, string>>({});
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    if (!enabled) return;
    const request = ++sequence.current;
    setPending(true);
    setFailure(false);
    try {
      const [result, unreadResult] = await Promise.all([
        apiRequest<NotificationPage>("/workspace/notifications"),
        apiRequest<NotificationPage>("/workspace/notifications?unread=1"),
      ]);
      if (request === sequence.current) {
        setAll(result.entries);
        setUnread(unreadResult.entries);
        setUnreadCount(result.unreadCount);
        setFailure(false);
      }
    } catch {
      if (request === sequence.current) setFailure(true);
    } finally {
      if (request === sequence.current) setPending(false);
    }
  }, [enabled]);
  useEffect(() => {
    if (!enabled) {
      setAll([]); setUnread([]); setUnreadCount(0); setReadById({}); setPending(false);
      return;
    }
    const activeSequence = sequence;
    void refresh();
    let source: EventSource | null = null;
    const connect = () => {
      source?.close();
      source = null;
      if (document.hidden) return;
      source = new EventSource("/api/v1/workspace/notifications/stream");
      source.addEventListener("notifications", (event) => {
        try {
          const result = JSON.parse(
            (event as MessageEvent).data,
          ) as NotificationPage;
          setAll(result.entries);
          setUnread(
            result.unreadEntries ??
              result.entries.filter((entry) => !entry.readAt),
          );
          setUnreadCount(result.unreadCount);
          setFailure(false);
          setPending(false);
          window.dispatchEvent(new Event(serviceRefreshEvent));
        } catch {
          void refresh();
        }
      });
    };
    connect();
    document.addEventListener("visibilitychange", connect);
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const immediate = () => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => void refresh(), 100);
    };
    window.addEventListener(notificationRefreshEvent, immediate);
    return () => {
      source?.close();
      document.removeEventListener("visibilitychange", connect);
      clearTimeout(refreshTimer);
      activeSequence.current++;
      window.removeEventListener(notificationRefreshEvent, immediate);
    };
  }, [refresh, enabled]);

  async function markRead(id: string) {
    const { readAt } = await apiRequest<{ readAt: string }>(
      `/workspace/notifications/${encodeURIComponent(id)}/read`,
      { method: "PATCH" },
    );
    sequence.current++;
    setReadById((current) => ({ ...current, [id]: readAt }));
    setUnread((entries) => entries.filter((entry) => entry.id !== id));
    window.dispatchEvent(new Event(notificationRefreshEvent));
    void refresh();
    return readAt;
  }
  async function markAllRead() {
    const { readAt } = await apiRequest<{ readAt: string }>(
      "/workspace/notifications/read-all",
      { method: "PATCH" },
    );
    setReadById((current) => ({
      ...current,
      ...Object.fromEntries(all.map((entry) => [entry.id, readAt])),
    }));
    await refresh();
    window.dispatchEvent(new Event(notificationRefreshEvent));
  }
  return {
    unread,
    all,
    unreadCount,
    failure,
    pending,
    refresh,
    markRead,
    markAllRead,
    readById,
  };
}

function NotificationRow({
  entry,
  onRead,
  onNavigate,
}: {
  entry: NotificationEntry;
  onRead: (entry: NotificationEntry) => Promise<void>;
  onNavigate?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const locale=useLocale(),router=useRouter();
  const reading=useRef<Promise<boolean>|null>(null);
  const [error, setError] = useState(false);
  function markRead():Promise<boolean> {
    if(entry.readAt)return Promise.resolve(true);
    if(reading.current)return reading.current;
    setBusy(true);setError(false);
    reading.current=onRead(entry).then(()=>true).catch(()=>{setError(true);return false;}).finally(()=>{reading.current=null;setBusy(false);});
    return reading.current;
  }
  return (
    <li
      className={styles.notificationRow}
      data-unread={!entry.readAt || undefined}
      onClick={async event=>{
        const target=event.target instanceof Element?event.target:null;
        if(target?.closest("button"))return;
        const link=target?.closest("a");
        if(link){
          if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey){void markRead();return;}
          event.preventDefault();
          if(await markRead()){onNavigate?.();const href=link.getAttribute("href");if(href?.startsWith("/"))router.push(href);else if(href?.startsWith("tel:"))window.location.assign(href);}
        }else await markRead();
      }}
    >
      <span className={styles.notificationSymbol}>
        {entry.readAt ? (
          <CheckCheck size={17} aria-hidden="true" />
        ) : (
          <Bell size={17} aria-hidden="true" />
        )}
      </span>
      <div>
        <button type="button" className={styles.notificationTitle} onClick={()=>void markRead()} disabled={busy}>
          <strong>{entry.serviceId ? entry.title : entry.message || entry.title}</strong>
        </button>
        {entry.serviceId && entry.message && <p>{entry.message}</p>}
        {entry.serviceId && (
          <a
            href={
              localePrefix(locale)+"/dashboard?view=skilled-services&service=" +
              encodeURIComponent(entry.serviceId)
            }
          >
            View service request
          </a>
        )}
        <small>
          {entry.collectionLabel} ·{" "}
          {entry.status
            ? adminStatusLabel(entry.status)
            : adminStatusLabel(entry.action)}
        </small>
        <time dateTime={entry.createdAt}>
          {Date.now() - Date.parse(entry.createdAt) < 86400000
            ? new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(
                -Math.max(
                  0,
                  Math.floor(
                    (Date.now() - Date.parse(entry.createdAt)) /
                      (Date.now() - Date.parse(entry.createdAt) < 3600000
                        ? 60000
                        : 3600000),
                  ),
                ),
                Date.now() - Date.parse(entry.createdAt) < 3600000
                  ? "minute"
                  : "hour",
              )
            : date.format(new Date(entry.createdAt))}
        </time>
        {entry.contactPhone && /^\+[1-9]\d{6,14}$/.test(entry.contactPhone) && (
          <a
            href={"tel:" + entry.contactPhone}
            className={styles.secondaryButton}
          >
            <Phone size={14} aria-hidden="true" />
            Contact that user
          </a>
        )}
        {error && (
          <small role="alert">Could not mark as read. Try again.</small>
        )}
      </div>
      {!entry.readAt && (
        <MuiButton
          aria-label={`Mark ${entry.title} as read`}
          title="Mark as read"
          className={styles.notificationRead}
          disabled={busy}
          type="button"
          onClick={()=>void markRead()}
        >
          <Check size={16} aria-hidden="true" />
        </MuiButton>
      )}
    </li>
  );
}

export function NotificationDropdown({
  inbox,
  onViewAll,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
  allNotifications = false,
}: {
  inbox: ReturnType<typeof useNotifications>;
  onViewAll: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
  allNotifications?: boolean;
}) {
  const t = useTranslations("Site");
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = useCallback((next: boolean) => {
    setLocalOpen(next);
    onOpenChange?.(next);
  }, [onOpenChange]);
  const [tab, setTab] = useState<"all" | "unread">("all");
  const [marking, setMarking] = useState(false);
  const [markError, setMarkError] = useState(false);
  const shown = (tab === "all" ? inbox.all : inbox.unread).map((entry) => ({
    ...entry,
    readAt: inbox.readById[entry.id] ?? entry.readAt,
  }));
  const showLoading = inbox.pending && !inbox.all.length;
  const popup = useRef<HTMLElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const dragStart=useRef<number|null>(null);
  const [drag,setDrag]=useState(0);
  useEffect(()=>{if(!open){dragStart.current=null;setDrag(0);}},[open]);
  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest("[data-notification-trigger]")) return;
      if (
        event.target instanceof Node &&
        !root.current?.contains(event.target) &&
        !popup.current?.contains(event.target)
      )
        setOpen(false);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    const previousOverflow = document.body.style.overflow;
    if (matchMedia("(max-width:640px)").matches)
      document.body.style.overflow = "hidden";
    document.addEventListener("pointerdown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("pointerdown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open, setOpen]);
  return (
    <div className={styles.notifications} ref={root}>
      {!hideTrigger && <MuiButton
        aria-label={`${t("notifications")}, ${inbox.unreadCount} unread`}
        aria-expanded={open}
        aria-controls="dashboard-unread"
        className={styles.iconButton}
        ref={trigger}
        type="button"
        onClick={() => {
          if (!open) void inbox.refresh();
          setOpen(!open);
        }}
      >
        <Bell size={18} aria-hidden="true" />
        {inbox.unreadCount > 0 && (
          <span className={styles.notificationBadge}>
            {inbox.unreadCount > 99 ? "99+" : inbox.unreadCount}
          </span>
        )}
      </MuiButton>}
      {open &&
        createPortal(
          <>
            <button
              className={styles.notificationScrim}
              aria-label="Close notifications"
              onClick={() => setOpen(false)}
            />
            <section
              ref={popup}
              data-market-notifications={hideTrigger || undefined}
              role="dialog"
              aria-label="Notifications"
              className={styles.notificationPopup}
              id="dashboard-unread"
              data-motion="popover"
              style={drag?{transform:`translateY(${drag}px)`,transition:"none",animation:"none"}:undefined}
            >
              <button type="button" className={styles.notificationHandle} aria-label="Drag down to close notifications"
                onPointerDown={event=>{dragStart.current=event.clientY;event.currentTarget.setPointerCapture(event.pointerId);}}
                onPointerMove={event=>{if(dragStart.current!==null)setDrag(Math.max(0,event.clientY-dragStart.current));}}
                onPointerUp={event=>{const distance=dragStart.current===null?0:event.clientY-dragStart.current;dragStart.current=null;setDrag(0);if(distance>80)setOpen(false);}}
                onPointerCancel={()=>{dragStart.current=null;setDrag(0);}} onKeyDown={event=>{if(["ArrowDown","Escape","Enter"," "].includes(event.key)){event.preventDefault();setOpen(false);}}}><span/></button>
              <header>
                <div>
                  <strong>{t("notifications")}</strong>
                  <span>{inbox.unreadCount} new</span>
                </div>
                <button
                  type="button"
                  aria-label="Close notifications"
                  onClick={() => setOpen(false)}
                >
                  <X />
                </button>
              </header>
              {!allNotifications && <div className={styles.notificationTabs}>
                <button
                  aria-pressed={tab === "all"}
                  onClick={() => setTab("all")}
                >
                  All
                </button>
                <button
                  aria-pressed={tab === "unread"}
                  onClick={() => setTab("unread")}
                >
                  Unread ({inbox.unreadCount})
                </button>
                <button
                  disabled={marking || !inbox.unreadCount}
                  onClick={async () => {
                    setMarking(true);
                    setMarkError(false);
                    try {
                      await inbox.markAllRead();
                    } catch {
                      setMarkError(true);
                    } finally {
                      setMarking(false);
                    }
                  }}
                >
                  Mark all as read
                </button>
              </div>}
              {markError && (
                <p role="alert">
                  Could not mark notifications as read. Try again.
                </p>
              )}
              {allNotifications ? <NotificationsPage inbox={inbox} embedded /> : showLoading ? (
                <LoadingRows label="Loading unread notifications" count={2} />
              ) : inbox.failure ? (
                <p className={styles.notificationEmpty} role="alert">
                  Could not load notifications.{" "}
                  <MuiButton type="button" onClick={() => void inbox.refresh()}>
                    Retry
                  </MuiButton>
                </p>
              ) : shown.length ? (
                <ul className={styles.notificationList}>
                  {shown.flatMap((entry, index) => {
                    const label = (value: string) => {
                      const d = new Date(value),
                        today = new Date();
                      d.setHours(0, 0, 0, 0);
                      today.setHours(0, 0, 0, 0);
                      return d.getTime() === today.getTime()
                        ? "TODAY"
                        : today.getTime() - d.getTime() === 86400000
                          ? "YESTERDAY"
                          : d.toLocaleDateString();
                    };
                    const group = label(entry.createdAt);
                    return [
                      ...(index === 0 ||
                      label(shown[index - 1].createdAt) !== group
                        ? [
                            <li
                              key={group + entry.id}
                              className={styles.notificationGroup}
                            >
                              {group}
                            </li>,
                          ]
                        : []),
                      <NotificationRow
                        entry={entry}
                        key={entry.id}
                        onNavigate={()=>setOpen(false)}
                        onRead={async () => {
                          await inbox.markRead(entry.id);
                        }}
                      />,
                    ];
                  })}
                </ul>
              ) : (
                <p className={styles.notificationEmpty}>You’re caught up.</p>
              )}
              <MuiButton
                type="button"
                className={styles.notificationFooter}
                onClick={() => {
                  if (!hideTrigger) setOpen(false);
                  onViewAll();
                }}
              >
                {allNotifications ? "Recent notifications" : "View all notifications"} <ArrowRight size={16} />
              </MuiButton>
            </section>
          </>,
          root.current?.closest("[data-role], .market") ?? document.body,
        )}
    </div>
  );
}

export function NotificationsPage({
  inbox,
  embedded = false,
}: {
  inbox: ReturnType<typeof useNotifications>;
  embedded?: boolean;
}) {
  const t = useTranslations("Site");
  const [entries, setEntries] = useState<NotificationEntry[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [pending, setPending] = useState(true);
  const [failed, setFailed] = useState(false);
  const [markingAll,setMarkingAll]=useState(false),[markAllFailed,setMarkAllFailed]=useState(false);

  const load = useCallback(async (after?: string) => {
    setPending(true);
    setFailed(false);
    try {
      const result = await apiRequest<NotificationPage>(
        "/workspace/notifications" +
          (after ? "?cursor=" + encodeURIComponent(after) : ""),
      );
      setEntries((current) =>
        after ? [...current, ...result.entries] : result.entries,
      );
      setCursor(result.nextCursor);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(()=>{if(inbox.all.length)setEntries(current=>[...new Map([...current,...inbox.all].map(entry=>[entry.id,entry])).values()].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)));},[inbox.all]);
  return (
    <section>
      {!embedded && <div className={styles.pageHeading}>
        <div>
          <h1>{t("notifications")}</h1>
          <p>All updates from your account, including messages you’ve read.</p>
        </div>
      </div>}
      <div className={styles.panel}>
        <div className={styles.notificationTabs}><strong>{inbox.unreadCount} unread</strong><button type="button" disabled={markingAll||!inbox.unreadCount} onClick={async()=>{setMarkingAll(true);setMarkAllFailed(false);try{await inbox.markAllRead();setEntries(current=>current.map(entry=>({...entry,readAt:entry.readAt||new Date().toISOString()})));}catch{setMarkAllFailed(true);}finally{setMarkingAll(false);}}}>Mark all as read</button></div>
        {markAllFailed&&<p role="alert">Could not mark notifications as read. Please retry.</p>}
        <ul className={styles.notificationList}>
          {entries.map((entry) => (
            <NotificationRow
              entry={{
                ...entry,
                readAt: inbox.readById[entry.id] ?? entry.readAt,
              }}
              key={entry.id}
              onRead={async () => {
                await inbox.markRead(entry.id);
              }}
            />
          ))}
        </ul>
        {failed && (
          <p className={styles.notificationEmpty} role="alert">
            Could not load notifications.{" "}
            <MuiButton
              onClick={() => void load(cursor ?? undefined)}
              type="button"
            >
              Retry
            </MuiButton>
          </p>
        )}
        {!pending && !failed && !entries.length && (
          <p className={styles.notificationEmpty}>No notifications yet.</p>
        )}
        {pending && <LoadingRows label="Loading notifications" />}
        {cursor && !failed && (
          <MuiButton
            className={styles.secondaryButton}
            disabled={pending}
            onClick={() => void load(cursor)}
            type="button"
          >
            Load older notifications
          </MuiButton>
        )}
      </div>
    </section>
  );
}
