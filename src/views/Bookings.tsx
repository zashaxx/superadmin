import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ArrowRight,
  CalendarDays,
  ClipboardList,
  MapPin,
  Search,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import {
  booking as bookingSchema,
  timelineEvent,
} from "../adapters/http/hospitalSchemas";
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Field,
  Input,
  Modal,
  NativeSelect,
  PageHeading,
} from "../components/ui";
import { formatDateTime, humanize, relativeTime } from "../lib/format";
import { useUrlFilter } from "../lib/navigation/use-url-filter";
import { useAdmin } from "../state/AdminContext";
import type { Booking, TimelineEvent } from "../types";

const statuses = [
  "REQUESTED",
  "SEARCHING",
  "PROVIDER_ACCEPTED",
  "ACTIVE",
  "COMPLETED",
  "CANCELLED",
  "UNFULFILLED",
];
export default function Bookings() {
  const { bookings, now, loadDetail } = useAdmin();
  const [search, setSearch] = useUrlFilter("search", "");
  const [status, setStatus] = useUrlFilter("status", "");
  const [urgency, setUrgency] = useUrlFilter("urgency", "");
  const [category, setCategory] = useUrlFilter("category", "");
  const [from, setFrom] = useUrlFilter("from", "");
  const [to, setTo] = useUrlFilter("to", "");
  const [selected, setSelected] = useState<Booking | null>(null);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const categories = [...new Set(bookings.map((b) => b.serviceCategory))];
  const filtered = useMemo(
    () =>
      bookings.filter(
        (b) =>
          b.bookingReference.toLowerCase().includes(search.toLowerCase()) &&
          (!status || b.status === status) &&
          (!urgency || b.urgency === urgency) &&
          (!category || b.serviceCategory === category) &&
          (!from ||
            new Date(b.createdAt) >= new Date(`${from}T00:00:00+05:45`)) &&
          (!to || new Date(b.createdAt) <= new Date(`${to}T23:59:59+05:45`)),
      ),
    [bookings, search, status, urgency, category, from, to],
  );
  const tableRef = useRef<HTMLDivElement>(null);
  const [mobile, setMobile] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 767px)").matches,
  );
  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const update = () => setMobile(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const virtualized = filtered.length > 50;
  const virtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => tableRef.current,
    estimateSize: () => (mobile ? 304 : 88),
    overscan: 6,
    enabled: virtualized,
  });
  const virtualItems = virtualizer.getVirtualItems();
  const visibleRows = virtualized
    ? virtualItems.flatMap(({ index }) => {
        const booking = filtered[index];
        return booking ? [{ booking, index }] : [];
      })
    : filtered.map((booking, index) => ({ booking, index }));
  const paddingTop = virtualized ? (virtualItems[0]?.start ?? 0) : 0;
  const lastItem = virtualItems.at(-1);
  const paddingBottom =
    virtualized && lastItem
      ? Math.max(0, virtualizer.getTotalSize() - lastItem.end)
      : 0;
  const previousFilters = useRef([search, status, urgency, category, from, to]);
  useEffect(() => {
    const currentFilters = [search, status, urgency, category, from, to];
    if (
      currentFilters.some(
        (value, index) => value !== previousFilters.current[index],
      )
    ) {
      tableRef.current?.scrollTo({ top: 0 });
      previousFilters.current = currentFilters;
    }
  }, [search, status, urgency, category, from, to]);
  const selectedBookingId = selected?.id;
  useEffect(() => {
    const initial = selectedRef.current;
    if (!initial || initial.id !== selectedBookingId) return;
    let current = true;
    setDetailLoading(true);
    setTimeline(initial.timeline ?? []);
    void Promise.all([
      loadDetail("bookings", initial.id, bookingSchema),
      loadDetail(
        "bookings",
        initial.id,
        z.object({
          items: z.array(timelineEvent),
          nextCursor: z.string().nullable(),
        }),
        "timeline",
      ),
    ])
      .then(([detail, events]) => {
        if (!current) return;
        if (detail) setSelected(detail);
        if (events)
          setTimeline(Array.isArray(events) ? events : (events.items ?? []));
        setDetailLoading(false);
      })
      .catch(() => {
        if (current) setDetailLoading(false);
      });
    return () => {
      current = false;
    };
    // The record ID owns this request; refreshed detail must not start another request.
  }, [selectedBookingId, loadDetail]);
  function reset() {
    setSearch("");
    setStatus("");
    setUrgency("");
    setCategory("");
    setFrom("");
    setTo("");
  }
  return (
    <>
      <PageHeading
        eyebrow="Dispatch / Bookings"
        title="Bookings"
        description="A clear record of each request, from first contact to completion."
        actions={
          <Chip tone="neutral">
            <ClipboardList size={16} />
            {bookings.length} loaded requests
          </Chip>
        }
      />
      <Card className="filter-panel">
        <div className="toolbar">
          <div className="search-field">
            <Search size={18} />
            <Input
              aria-label="Search booking reference"
              placeholder="Search booking reference…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Button variant="ghost" compact onClick={reset}>
            Clear filters
          </Button>
        </div>
        <div className="filter-grid">
          <Field label="Status">
            <NativeSelect
              className="select"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">All statuses</option>
              {statuses.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Urgency">
            <NativeSelect
              className="select"
              value={urgency}
              onChange={(e) => setUrgency(e.target.value)}
            >
              <option value="">All urgency levels</option>
              {["ROUTINE", "URGENT", "EMERGENCY"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Service category">
            <NativeSelect
              className="select"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">All categories</option>
              {categories.map((s) => (
                <option key={s} value={s}>
                  {humanize(s)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="From date (NPT)">
            <Input
              className="input"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </Field>
          <Field label="To date (NPT)">
            <Input
              className="input"
              type="date"
              value={to}
              min={from}
              onChange={(e) => setTo(e.target.value)}
            />
          </Field>
        </div>
      </Card>
      <Card className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Request register</h2>
            <p className="panel-description">
              {filtered.length} matching requests · No patient identity is shown
            </p>
          </div>
        </div>
        <div
          className="table-wrap"
          ref={tableRef}
          style={
            virtualized
              ? { maxHeight: 600, overflow: "auto", overflowAnchor: "none" }
              : undefined
          }
        >
          <table className="data-table" aria-rowcount={filtered.length + 1}>
            <thead
              style={
                virtualized
                  ? { position: "sticky", top: 0, zIndex: 1 }
                  : undefined
              }
            >
              <tr>
                <th>Booking reference</th>
                <th>Pickup</th>
                <th>Urgency</th>
                <th>Status</th>
                <th>Updated</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {paddingTop > 0 && (
                // biome-ignore lint/a11y/noAriaHiddenOnFocusable: Empty virtualization spacer rows contain no controls.
                <tr
                  aria-hidden="true"
                  style={{ height: paddingTop, padding: 0, border: 0 }}
                >
                  <td
                    colSpan={6}
                    style={{ height: paddingTop, padding: 0, border: 0 }}
                  />
                </tr>
              )}
              {visibleRows.map(({ booking: b, index }) => (
                <tr
                  key={b.id}
                  data-index={index}
                  aria-rowindex={index + 2}
                  ref={virtualized ? virtualizer.measureElement : undefined}
                >
                  <td data-label="Reference">
                    <strong>{b.bookingReference}</strong>
                    <span className="table-subtext">
                      {humanize(b.serviceCategory)}
                    </span>
                  </td>
                  <td data-label="Pickup">
                    {b.pickup.label ??
                      `${b.pickup.latitude.toFixed(4)}, ${b.pickup.longitude.toFixed(4)}`}
                  </td>
                  <td data-label="Urgency">
                    <Chip
                      tone={
                        b.urgency === "EMERGENCY"
                          ? "danger"
                          : b.urgency === "URGENT"
                            ? "warning"
                            : "neutral"
                      }
                    >
                      {humanize(b.urgency)}
                    </Chip>
                  </td>
                  <td data-label="Status">
                    <Chip
                      tone={
                        b.status === "COMPLETED"
                          ? "success"
                          : b.status === "ACTIVE" ||
                              b.status === "PROVIDER_ACCEPTED"
                            ? "teal"
                            : b.status === "UNFULFILLED"
                              ? "warning"
                              : "neutral"
                      }
                    >
                      {humanize(b.status)}
                    </Chip>
                  </td>
                  <td data-label="Updated">
                    <span
                      className="caption muted"
                      title={formatDateTime(b.updatedAt)}
                    >
                      {relativeTime(b.updatedAt, now)}
                    </span>
                  </td>
                  <td>
                    <Button
                      compact
                      variant="ghost"
                      aria-label={`View booking ${b.bookingReference}`}
                      onClick={() => setSelected(b)}
                    >
                      Details
                      <ArrowRight size={16} />
                    </Button>
                  </td>
                </tr>
              ))}
              {paddingBottom > 0 && (
                // biome-ignore lint/a11y/noAriaHiddenOnFocusable: Empty virtualization spacer rows contain no controls.
                <tr
                  aria-hidden="true"
                  style={{ height: paddingBottom, padding: 0, border: 0 }}
                >
                  <td
                    colSpan={6}
                    style={{ height: paddingBottom, padding: 0, border: 0 }}
                  />
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {virtualized && (
          <p className="caption muted" style={{ padding: 16 }}>
            Showing visible rows from {filtered.length} loaded requests. Scroll
            the register to browse.
          </p>
        )}
        {!filtered.length && (
          <EmptyState
            icon={ClipboardList}
            title="No bookings match these filters"
            description="Clear your filters to see the request register."
            action={
              <Button variant="secondary" onClick={reset}>
                Clear filters
              </Button>
            }
          />
        )}
      </Card>
      {selected && (
        <Modal
          title={selected.bookingReference}
          onClose={() => setSelected(null)}
          wide
        >
          <div className="flex gap-8">
            <Chip
              tone={
                selected.urgency === "EMERGENCY"
                  ? "danger"
                  : selected.urgency === "URGENT"
                    ? "warning"
                    : "neutral"
              }
            >
              {humanize(selected.urgency)}
            </Chip>
            <Chip tone="teal">{humanize(selected.status)}</Chip>
          </div>
          <div className="detail-grid">
            <div className="detail-field">
              <span className="caption muted">
                <MapPin size={14} /> Pickup
              </span>
              <strong>{selected.pickup.label ?? "Coordinates provided"}</strong>
              <span className="caption">
                {selected.pickup.latitude.toFixed(5)},{" "}
                {selected.pickup.longitude.toFixed(5)}
              </span>
            </div>
            <div className="detail-field">
              <span className="caption muted">
                <MapPin size={14} /> Destination
              </span>
              <strong>
                {selected.destination?.label ??
                  (selected.destination
                    ? "Coordinates provided"
                    : "Not included in tenant response")}
              </strong>
              {selected.destination && (
                <span className="caption">
                  {selected.destination.latitude.toFixed(5)},{" "}
                  {selected.destination.longitude.toFixed(5)}
                </span>
              )}
            </div>
            <div className="detail-field">
              <span className="caption muted">
                <CalendarDays size={14} /> Search deadline
              </span>
              <strong>{formatDateTime(selected.searchDeadline)}</strong>
            </div>
            <div className="detail-field">
              <span className="caption muted">Service & version</span>
              <strong>
                {humanize(selected.serviceCategory)} · v{selected.version}
              </strong>
            </div>
          </div>
          <div className="callout">
            <ShieldCheck size={20} />
            <div>
              <strong>Consent flags</strong>
              <p className="caption">
                {selected.consentFlags
                  ? `Emergency transport: ${selected.consentFlags.emergencyTransportConsent ? "Consented" : "Not consented"} · Location sharing: ${selected.consentFlags.locationSharingConsent ? "Consented" : "Not consented"}`
                  : "Consent flags are not included in the tenant booking projection."}
              </p>
            </div>
          </div>
          <h3 className="panel-title">Booking timeline</h3>
          {detailLoading ? (
            <div
              className="stack gap-16"
              role="status"
              aria-label="Loading booking timeline"
            >
              <div className="skeleton skeleton-line" />
              <div className="skeleton skeleton-line" />
              <div className="skeleton skeleton-line" />
            </div>
          ) : timeline.length ? (
            <ol className="timeline">
              {timeline.map((event) => (
                <li className="timeline-item" key={event.id}>
                  <span className="timeline-dot" />
                  <div>
                    <strong>
                      {event.fromStatus
                        ? `${humanize(event.fromStatus)} → `
                        : ""}
                      {humanize(event.toStatus)}
                    </strong>
                    <p className="caption muted">
                      {humanize(event.command)} ·{" "}
                      {formatDateTime(event.occurredAt)} · v
                      {event.aggregateVersion ?? "—"}
                    </p>
                    {event.reason && <p className="caption">{event.reason}</p>}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">
              No timeline events were returned for this booking.
            </p>
          )}
        </Modal>
      )}
    </>
  );
}
