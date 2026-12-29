"use client";
import {RecordListSkeleton} from "@/components/ui/content-skeleton";
import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Eye, Search } from "lucide-react";
import { apiRequest } from "@/lib/api/client";
import { MaterialInput, MaterialSelect } from "@/components/ui/material-fields";
import type { WorkspaceCollection, WorkspaceItem } from "./types";
import styles from "./my-enquiries.module.css";

type Enquiry = WorkspaceItem & {
  collectionKey: string;
  category: string;
  categoryLabel: string;
  counterparty: string;
};
type Result = {
  items: Enquiry[];
  total: number;
  page: number;
  pageSize: number;
  categories: { value: string; label: string; count: number }[];
  statuses: { value: string; count: number }[];
};
const label = (value: string) =>
  value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/^./, (letter) => letter.toUpperCase());
export function MyEnquiries({
  role,
  refreshToken,
  onOpen,
}: {
  role: string;
  refreshToken: unknown;
  onOpen: (collection: WorkspaceCollection, item: WorkspaceItem) => void;
}) {
  const params = useSearchParams(),
    pathname = usePathname(),
    router = useRouter();
  const direction =
    params.get("enquiryDirection") === "MY_REQUESTS"
      ? "MY_REQUESTS"
      : params.get("enquiryDirection") === "INCOMING"
        ? "INCOMING"
        : ["BUYER", "OWNER", "WHITE_COLLAR_SEEKER"].includes(role)
          ? "MY_REQUESTS"
          : "INCOMING";
  const category = params.get("enquiryCategory") || "ALL",
    status = params.get("enquiryStatus") || "",
    q = params.get("enquirySearch") || "",
    page = Math.max(1, Number(params.get("enquiryPage")) || 1);
  const [data, setData] = useState<Result>(),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  function change(values: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!("enquiryPage" in values)) next.delete("enquiryPage");
    router.replace(pathname + "?" + next, { scroll: false });
  }
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError("");
    const timer = setTimeout(() => {
      const query = new URLSearchParams({
        direction,
        category,
        status,
        q,
        page: String(page),
      });
      void apiRequest<Result>("/workspace/enquiries?" + query, {
        signal: abort.signal,
      })
        .then((result) => {
          if (!abort.signal.aborted) setData(result);
        })
        .catch((error) => {
          if (!abort.signal.aborted)
            setError(
              error instanceof Error
                ? error.message
                : "Enquiries could not be loaded.",
            );
        })
        .finally(() => {
          if (!abort.signal.aborted) setLoading(false);
        });
    }, 180);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [direction, category, status, q, page, refreshToken]);
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / 20));
  return (
    <section className={styles.root} aria-label="My enquiries">
      <header className={styles.heading}>
        <h1>My enquiries</h1>
        <p>
          Manage enquiries you receive and track requests you send across the
          marketplace.
        </p>
      </header>
      <div className={styles.panel}>
        <div className={styles.filters}>
          <label>
            Enquiry type
            <MaterialSelect
              value={direction}
              onChange={(event) =>
                change({
                  enquiryDirection: event.target.value,
                  enquiryCategory: "ALL",
                  enquiryStatus: "",
                })
              }
            >
              <option value="INCOMING">Incoming enquiries</option>
              <option value="MY_REQUESTS">My requests</option>
            </MaterialSelect>
          </label>
          <label>
            Category
            <MaterialSelect
              value={category}
              onChange={(event) =>
                change({ enquiryCategory: event.target.value })
              }
            >
              <option value="ALL">All categories</option>
              {data?.categories.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label} ({option.count})
                </option>
              ))}
              {category !== "ALL" &&
                !data?.categories.some(
                  (option) => option.value === category,
                ) && <option value={category}>{label(category)} (0)</option>}
            </MaterialSelect>
          </label>
          <label>
            Status
            <MaterialSelect
              value={status}
              onChange={(event) =>
                change({ enquiryStatus: event.target.value })
              }
            >
              <option value="">All statuses</option>
              {data?.statuses.map((option) => (
                <option key={option.value} value={option.value}>
                  {label(option.value)} ({option.count})
                </option>
              ))}
              {status &&
                !data?.statuses.some((option) => option.value === status) && (
                  <option value={status}>{label(status)}</option>
                )}
            </MaterialSelect>
          </label>
          <label className={styles.search}>
            Search enquiries
            <span>
              <Search size={16} />
              <MaterialInput
                value={q}
                placeholder="Record, person or requirement…"
                onChange={(event) =>
                  change({ enquirySearch: event.target.value })
                }
              />
            </span>
          </label>
        </div>
        <div className={styles.resultCount} aria-live="polite">
          {loading ? "Updating enquiries…" : `${data?.total ?? 0} enquiries`}
        </div>
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : !data ? (
          <RecordListSkeleton label="Loading enquiries"/>
        ) : data.items.length ? (
          <div className={styles.tableWrap}>
            <table
              aria-label={
                direction === "INCOMING" ? "Incoming enquiries" : "My requests"
              }
            >
              <thead>
                <tr>
                  <th>Enquiry</th>
                  <th>Category</th>
                  <th>
                    {direction === "INCOMING" ? "Requested by" : "Sent to"}
                  </th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => (
                  <tr key={item.id}>
                    <td data-label="Enquiry">
                      <strong>{item.title}</strong>
                      <p>
                        {item.description ||
                          String(item.data.message ?? item.data.city ?? "")}
                      </p>
                    </td>
                    <td data-label="Category">
                      <span className={styles.category}>
                        {item.categoryLabel}
                      </span>
                    </td>
                    <td
                      data-label={
                        direction === "INCOMING" ? "Requested by" : "Sent to"
                      }
                    >
                      {item.counterparty}
                    </td>
                    <td data-label="Status">
                      <span className={styles.status} data-status={item.status}>
                        {label(item.status)}
                      </span>
                    </td>
                    <td data-label="Updated">
                      <time dateTime={item.updatedAt}>
                        {new Intl.DateTimeFormat("en-IN", {
                          timeZone: "Asia/Kolkata",
                          dateStyle: "medium",
                        }).format(new Date(item.updatedAt))}
                      </time>
                    </td>
                    <td>
                      <button
                        type="button"
                        className={styles.open}
                        onClick={() =>
                          onOpen(
                            {
                              key: item.collectionKey,
                              label: "My enquiries",
                              items: [item],
                            },
                            item,
                          )
                        }
                        aria-label={`View details ${item.title}`}
                      >
                        <Eye size={15} />
                        View details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={styles.empty}>
            <h2>No matching enquiries</h2>
            <p>
              {direction === "INCOMING"
                ? "Enquiries received for your listings and profile appear here."
                : "Requests you send to advertisers appear here."}
            </p>
          </div>
        )}
        <footer className={styles.pagination}>
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => change({ enquiryPage: String(page - 1) })}
          >
            <ChevronLeft size={16} />
            Previous
          </button>
          <span>
            Page {page} of {pages}
          </span>
          <button
            type="button"
            disabled={page >= pages || loading}
            onClick={() => change({ enquiryPage: String(page + 1) })}
          >
            Next
            <ChevronRight size={16} />
          </button>
        </footer>
      </div>
    </section>
  );
}
