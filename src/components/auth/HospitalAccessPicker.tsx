"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { HospitalOperations } from "@/adapters/http/HospitalOperations";
import { facility } from "@/adapters/http/hospitalSchemas";
import { Field, NativeSelect } from "@/components/ui";
import {
  queryKey,
  type RequestScope,
  requestData,
} from "@/lib/api/console-client";
import { useConsoleAccess } from "./ConsoleAccess";
import { initialTenantFacility } from "./hospital-facility-selection";

export function HospitalAccessPicker() {
  const access = useConsoleAccess();
  const scope = access.scope;
  const tenantScope: RequestScope =
    scope.kind === "tenant" && access.assignment?.scopeType === "TENANT"
      ? { ...scope, facilityId: null }
      : scope;
  const facilities = useQuery({
    queryKey: queryKey(
      tenantScope,
      "facility-picker",
      access.assignment?.assignmentId,
    ),
    queryFn: ({ signal }) =>
      new HospitalOperations(tenantScope, requestData).collect(
        "facilities",
        facility,
        signal,
      ),
    enabled:
      scope.kind === "tenant" &&
      access.permissionCodes.includes("facility.read"),
    retry: false,
  });
  const initialFacility =
    scope.kind === "tenant" && access.assignment && access.autoSelectFacility
      ? initialTenantFacility(
          access.assignment.scopeType,
          scope.tenantId,
          scope.facilityId,
          facilities.data ?? [],
        )
      : null;
  useEffect(() => {
    if (initialFacility) access.selectFacility(initialFacility);
  }, [access.selectFacility, initialFacility]);
  if (scope.kind !== "tenant" || !access.assignment) return null;
  const assignment = access.assignment;
  const choices =
    assignment.scopeType === "TENANT"
      ? (facilities.data?.filter((row) => row.tenantId === scope.tenantId) ??
        [])
      : assignment.facilityIds.map((id) => ({
          id,
          name: facilities.data?.find((row) => row.id === id)?.name ?? id,
        }));
  return (
    <div className="stack gap-8">
      {access.assignments.length > 1 && (
        <Field label="Hospital access">
          <NativeSelect
            value={assignment.assignmentId}
            onChange={(event) => access.selectAssignment(event.target.value)}
          >
            {access.assignments.map((row) => (
              <option key={row.assignmentId} value={row.assignmentId}>
                {row.profileName}
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
      <Field label="Facility">
        <NativeSelect
          value={scope.facilityId ?? ""}
          onChange={(event) => access.selectFacility(event.target.value)}
        >
          {assignment.scopeType === "TENANT" && (
            <option value="" disabled>
              Choose a facility
            </option>
          )}
          {choices.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {facilities.isError && (
        <p className="caption" role="alert">
          Facility names could not be loaded.
        </p>
      )}
    </div>
  );
}
