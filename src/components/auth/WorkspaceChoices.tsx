"use client";

import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { formatDateTime } from "@/lib/format";
import type { AccessDecision } from "./access-policy";
import * as styles from "./auth-styles";
import type { ContextSelectionControls } from "./ConsoleAccess";

export function WorkspaceChoices({
  decision,
  controls,
}: {
  decision: AccessDecision;
  controls: ContextSelectionControls;
}) {
  const { assignment, assignments, grant, grants } = decision;
  const scope = decision.kind === "allowed" ? decision.scope : null;
  return (
    <div className={styles.choices}>
      {grants.length > 0 && (grants.length > 1 || !grant) && (
        <div>
          <label htmlFor="grant-choice">Authority grant</label>
          <NativeSelect
            id="grant-choice"
            value={grant?.grantId ?? ""}
            onChange={(event) => controls.selectGrant(event.target.value)}
          >
            <NativeSelectOption value="" disabled>
              Choose a grant
            </NativeSelectOption>
            {grants.map((item) => (
              <NativeSelectOption key={item.grantId} value={item.grantId}>
                {item.level} · {item.purpose} · {formatDateTime(item.expiresAt)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      )}
      {assignments.length > 0 && (assignments.length > 1 || !assignment) && (
        <div>
          <label htmlFor="assignment-choice">Hospital assignment</label>
          <NativeSelect
            id="assignment-choice"
            value={assignment?.assignmentId ?? ""}
            onChange={(event) => controls.selectAssignment(event.target.value)}
          >
            <NativeSelectOption value="" disabled>
              Choose an assignment
            </NativeSelectOption>
            {assignments.map((item) => (
              <NativeSelectOption
                key={item.assignmentId}
                value={item.assignmentId}
              >
                {item.profileName} · {formatDateTime(item.validUntil)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      )}
      {assignment?.scopeType === "FACILITY_SET" &&
        (assignment.facilityIds.length > 1 || decision.kind === "select") && (
          <div>
            <label htmlFor="facility-choice">Facility</label>
            <NativeSelect
              id="facility-choice"
              value={scope?.kind === "tenant" ? (scope.facilityId ?? "") : ""}
              onChange={(event) => controls.selectFacility(event.target.value)}
            >
              <NativeSelectOption value="" disabled>
                Choose a facility
              </NativeSelectOption>
              {assignment.facilityIds.map((id) => (
                <NativeSelectOption key={id} value={id}>
                  {id}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        )}
    </div>
  );
}
