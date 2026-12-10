"use client";

import { useQuery } from "@tanstack/react-query";
import { Printer, ReceiptText } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { useConsoleAccess } from "@/components/auth/ConsoleAccess";
import {
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  PageHeading,
} from "@/components/ui";
import { queryKey, requestData } from "@/lib/api/console-client";
import type { components } from "@/lib/api/generated";
import { formatDateTime } from "@/lib/format";
import { useUrlFilters } from "@/lib/navigation/use-url-filters";
import { useAdmin } from "@/state/AdminContext";

const uuid = z.uuid();
const at = z.iso.datetime({ offset: true });
const count = z.string().regex(/^(0|[1-9][0-9]*)$/);
const cashReport = z.looseObject({
  from: at,
  to: at,
  cohort: z.literal("TRIP_COMPLETED_AT"),
  currency: z.literal("NPR"),
  items: z.array(
    z.looseObject({
      facilityId: uuid,
      completedTrips: count,
      recordedTrips: count,
      fareMinor: count,
      recordedMinor: count,
      unrecordedMinor: count,
    }),
  ),
}) satisfies z.ZodType<components["schemas"]["CashReport"]>;
type CashReport = z.infer<typeof cashReport>;

function dateInput(date: Date) {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

function money(minor: string) {
  const value = BigInt(minor);
  const major = value / 100n;
  const paise = value % 100n;
  return `NPR ${new Intl.NumberFormat("en-NP").format(major)}.${paise
    .toString()
    .padStart(2, "0")}`;
}

function ReportTable({
  report,
  facilities,
}: {
  report: CashReport;
  facilities: readonly { id: string; name: string }[];
}) {
  const name = (id: string) =>
    facilities.find((facility) => facility.id === id)?.name ?? id;
  const totalFare = report.items.reduce(
    (sum, row) => sum + BigInt(row.fareMinor),
    0n,
  );
  const totalRecorded = report.items.reduce(
    (sum, row) => sum + BigInt(row.recordedMinor),
    0n,
  );
  const totalUnrecorded = report.items.reduce(
    (sum, row) => sum + BigInt(row.unrecordedMinor),
    0n,
  );
  return (
    <div className="stack gap-16">
      <div className="card-grid management-stats">
        <Card>
          <p className="caption muted">Completed trips</p>
          <p className="metric-value">
            {report.items
              .reduce((sum, row) => sum + BigInt(row.completedTrips), 0n)
              .toLocaleString("en-NP")}
          </p>
        </Card>
        <Card>
          <p className="caption muted">Fare value</p>
          <p className="metric-value">{money(totalFare.toString())}</p>
        </Card>
        <Card>
          <p className="caption muted">Recorded</p>
          <p className="metric-value">{money(totalRecorded.toString())}</p>
        </Card>
        <Card>
          <p className="caption muted">Unrecorded</p>
          <p className="metric-value">{money(totalUnrecorded.toString())}</p>
          {totalUnrecorded > 0n && (
            <p className="caption muted">
              Collection is recorded through the trip cash command; this report
              is read-only.
            </p>
          )}
        </Card>
      </div>
      <div className="table-wrap">
        <table className="data-table">
          <caption className="sr-only">
            Cash report by facility for the selected period
          </caption>
          <thead>
            <tr>
              <th scope="col">Facility</th>
              <th scope="col">Completed trips</th>
              <th scope="col">Recorded trips</th>
              <th scope="col">Fare</th>
              <th scope="col">Recorded</th>
              <th scope="col">Unrecorded</th>
            </tr>
          </thead>
          <tbody>
            {report.items.map((row) => (
              <tr key={row.facilityId}>
                <td data-label="Facility">{name(row.facilityId)}</td>
                <td data-label="Completed trips">
                  {BigInt(row.completedTrips).toLocaleString("en-NP")}
                </td>
                <td data-label="Recorded trips">
                  {BigInt(row.recordedTrips).toLocaleString("en-NP")}
                </td>
                <td data-label="Fare">{money(row.fareMinor)}</td>
                <td data-label="Recorded">{money(row.recordedMinor)}</td>
                <td data-label="Unrecorded">{money(row.unrecordedMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="caption muted">
        Cohort: trip completed time. Currency: {report.currency}. Window:{" "}
        {formatDateTime(report.from)} to {formatDateTime(report.to)}. This
        report has no export endpoint; use the browser print view for a paper
        copy.
      </p>
    </div>
  );
}

export function CashReport() {
  const access = useConsoleAccess();
  const { facilities, can, session } = useAdmin();
  const now = new Date();
  const [applied, setApplied] = useUrlFilters(
    z.object({
      from: z.iso
        .date()
        .catch(dateInput(new Date(now.getTime() - 7 * 86_400_000))),
      to: z.iso.date().catch(dateInput(now)),
    }),
  );
  const [from, setFrom] = useState(applied.from);
  const [to, setTo] = useState(applied.to);
  const invalidRange =
    !from ||
    !to ||
    Date.parse(`${to}T23:59:59`) < Date.parse(`${from}T00:00:00`) ||
    Date.parse(`${to}T23:59:59.999`) - Date.parse(`${from}T00:00:00`) >
      366 * 86_400_000;
  const fromIso = new Date(`${applied.from}T00:00:00`).toISOString();
  const toIso = new Date(`${applied.to}T23:59:59.999`).toISOString();
  const allowed = can("report.tenant.read");
  const report = useQuery({
    queryKey: queryKey(access.scope, "reports/cash", applied.from, applied.to),
    queryFn: ({ signal }) =>
      requestData("/tenant/reports/cash", cashReport, {
        scope: access.scope,
        signal,
        query: { from: fromIso, to: toIso },
      }),
    enabled: allowed && !invalidRange,
    retry: false,
  });
  if (!allowed)
    return (
      <Card>
        <EmptyState
          icon={ReceiptText}
          title="Cash report unavailable"
          description="Your selected hospital assignment does not include report.tenant.read."
        />
      </Card>
    );
  return (
    <div className="stack gap-16">
      <PageHeading
        eyebrow="ADMINISTRATION"
        title="Reports"
        description="Cash collected on completed trips. The server computes this report; the console does not assemble or export it client-side."
        actions={
          <Button
            variant="secondary"
            onClick={() => window.print()}
            disabled={!report.data}
          >
            <Printer /> Print view
          </Button>
        }
      />
      <Card>
        <form
          className="toolbar"
          onSubmit={(event) => {
            event.preventDefault();
            if (invalidRange) return;
            if (from === applied.from && to === applied.to)
              void report.refetch();
            else setApplied({ from, to });
          }}
        >
          <Field label="From">
            <Input
              type="date"
              value={from}
              max={to}
              onChange={(event) => setFrom(event.target.value)}
              required
            />
          </Field>
          <Field label="To">
            <Input
              type="date"
              value={to}
              min={from}
              onChange={(event) => setTo(event.target.value)}
              required
            />
          </Field>
          <Button type="submit" disabled={invalidRange || report.isFetching}>
            {report.isFetching ? "Loading…" : "Apply range"}
          </Button>
        </form>
        <p className="caption muted">
          Select a window of up to 366 days. Dates use your browser timezone.
          The server receives an explicit from/to window and returns the
          completed-trip cohort for{" "}
          {session.facilityId ? "this facility" : "the tenant scope"}.
        </p>
      </Card>
      {report.isPending ? (
        <p role="status">Loading cash report…</p>
      ) : report.isError ? (
        <Card className="stack gap-8">
          <p role="alert" className="inline-error">
            {report.error instanceof Error
              ? report.error.message
              : "The cash report could not be loaded."}
          </p>
          <Button
            variant="secondary"
            onClick={() => void report.refetch()}
            disabled={report.isFetching}
          >
            Retry report
          </Button>
        </Card>
      ) : report.data.items.length ? (
        <ReportTable report={report.data} facilities={facilities} />
      ) : (
        <Card>
          <EmptyState
            icon={ReceiptText}
            title="No completed trips in this window"
            description="The server returned an empty completed-trip cohort. Widen the date range or confirm that trips were completed."
          />
        </Card>
      )}
    </div>
  );
}
