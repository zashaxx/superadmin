import {
  Building2,
  Check,
  Download,
  FileBarChart2,
  MapPin,
  Phone,
  Plus,
  Shield,
  ShieldCheck,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useContext, useMemo, useState } from "react";
import { ConsoleAccessContext } from "../components/auth/ConsoleAccess";
import { LoadedPage } from "../components/console/LoadedPage";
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
  Textarea,
} from "../components/ui";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../components/ui/tabs";
import { CashReport } from "../features/reports/CashReport";
import { StaffOnboarding } from "../features/staff/StaffOnboarding";
import {
  downloadCsv,
  formatDate,
  formatDateTime,
  formatMoney,
  humanize,
  initials,
} from "../lib/format";
import { useUrlFilter } from "../lib/navigation/use-url-filter";
import { useAdmin } from "../state/AdminContext";
import type { Assignment, RoleProfile, StaffRole } from "../types";

export function Facilities() {
  const { facilities, ambulances, drivers, session } = useAdmin();
  const hospital = facilities.find(
    (facility) => facility.id === session.facilityId,
  );
  const hospitalAmbulances = ambulances.filter(
    (ambulance) => ambulance.facilityId === session.facilityId,
  );
  const readyAmbulances = hospitalAmbulances.filter(
    (ambulance) =>
      ambulance.operationalStatus === "AVAILABLE" &&
      ambulance.complianceStatus === "APPROVED" &&
      ambulance.readinessStatus === "READY" &&
      !ambulance.readinessReasons.length,
  );
  return (
    <>
      <PageHeading
        eyebrow="ADMINISTRATION"
        title="Hospital details"
        description="Your hospital's contact details and operational status."
      />
      {hospital ? (
        <Card className="settings-section">
          <div className="panel-header" style={{ padding: "0 0 16px" }}>
            <div>
              <h2 className="panel-title">{hospital.name}</h2>
              <p className="panel-description">
                {humanize(hospital.facilityType)}
              </p>
            </div>
            <Chip
              tone={
                hospital.operatingStatus === "ACTIVE"
                  ? "teal"
                  : hospital.operatingStatus === "SUSPENDED"
                    ? "danger"
                    : "neutral"
              }
            >
              {humanize(hospital.operatingStatus)}
            </Chip>
          </div>
          <div className="stack gap-16">
            <p className="flex gap-8">
              <MapPin size={20} />
              {hospital.location ??
                hospital.geographicUnit ??
                hospital.geographicUnitId ??
                "Location not supplied"}
            </p>
            <p className="flex gap-8">
              <Phone size={20} />
              {hospital.publicPhone ?? "Public phone not supplied"}
            </p>
            <div className="detail-grid">
              <div className="detail-field">
                <span>Ambulances</span>
                <strong>{hospitalAmbulances.length}</strong>
              </div>
              <div className="detail-field">
                <span>Ready for dispatch</span>
                <strong>{readyAmbulances.length}</strong>
              </div>
              <div className="detail-field">
                <span>Drivers</span>
                <strong>
                  {
                    drivers.filter((driver) =>
                      driver.facilityIds.includes(hospital.id),
                    ).length
                  }
                </strong>
              </div>
            </div>
            <p className="caption muted">
              Hospital details are read-only. Facility editing is unavailable
              because the API has no facility update endpoint.
            </p>
          </div>
        </Card>
      ) : (
        <Card>
          <EmptyState
            icon={Building2}
            title="Hospital details unavailable"
            description="Connect your hospital's authorized staff session and refresh to load its details."
          />
        </Card>
      )}
    </>
  );
}

type EditItem = {
  kind: "roles" | "roleProfiles" | "assignments";
  record?: StaffRole | RoleProfile | Assignment;
  action: "edit" | "retire" | "create";
};
const retired = (r: StaffRole | RoleProfile) =>
  !!r.retiredAt || r.status === "RETIRED";
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function Staff() {
  const {
    roles,
    roleProfiles,
    assignments,
    facilities,
    session,
    permissions,
    can,
    mutate,
    mode,
    governed,
  } = useAdmin();
  const access = useContext(ConsoleAccessContext);
  const assignmentExpiry = access?.assignment?.validUntil;
  const localTime = (timestamp: number) => {
    const date = new Date(timestamp);
    return new Date(timestamp - date.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 16);
  };
  const [tab, setTab] = useUrlFilter("tab", "assignments");
  const [edit, setEdit] = useState<EditItem | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [reason, setReason] = useState("");
  const [codes, setCodes] = useState<string[]>([]);
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [userId, setUserId] = useState("");
  const [profileId, setProfileId] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const hospital = facilities.find(
    (facility) => facility.id === session.facilityId,
  );
  const permissionCodes = useMemo(
    () => [...new Set(roles.flatMap((r) => r.permissionCodes))].sort(),
    [roles],
  );
  const domains = useMemo(
    () =>
      Array.from(
        new Set(permissionCodes.map((c) => c.split(".", 1)[0] ?? c)),
      ).map((domain) => ({
        domain,
        codes: permissionCodes.filter((c) => c.startsWith(`${domain}.`)),
      })),
    [permissionCodes],
  );
  const show = (
    kind: EditItem["kind"],
    record?: StaffRole | RoleProfile | Assignment,
    action: EditItem["action"] = "create",
  ) => {
    setEdit({ kind, action, ...(record && { record }) });
    setName(record && "name" in record ? (record.name ?? "") : "");
    setDescription(record && "description" in record ? record.description : "");
    setReason("");
    setCodes(
      record && "permissionCodes" in record ? record.permissionCodes : [],
    );
    setRoleIds(record && "roleIds" in record ? record.roleIds : []);
    setUserId("");
    setProfileId(roleProfiles.find((p) => !retired(p))?.id ?? "");
    setValidUntil(
      localTime(
        Math.min(
          Date.now() + 7 * 86_400_000,
          assignmentExpiry
            ? Date.parse(assignmentExpiry)
            : Number.POSITIVE_INFINITY,
        ),
      ),
    );
    setError("");
  };
  const toggle = (
    value: string,
    list: string[],
    setter: (v: string[]) => void,
  ) =>
    setter(
      list.includes(value) ? list.filter((v) => v !== value) : [...list, value],
    );
  const submit = async () => {
    if (!edit) return;
    if (reason.trim().length < 3) {
      setError("A reason of at least 3 characters is required.");
      return;
    }
    let payload: Record<string, unknown> = { reason };
    const action =
      edit.action === "retire"
        ? edit.kind === "assignments"
          ? "revocation"
          : "retirement"
        : edit.record
          ? "update"
          : "create";
    if (edit.action !== "retire") {
      if (edit.kind === "roles") {
        if (
          name.trim().length < 2 ||
          description.trim().length < 3 ||
          !codes.length
        ) {
          setError("Enter a name, description, and at least one permission.");
          return;
        }
        payload = { ...payload, name, description, permissionCodes: codes };
      } else if (edit.kind === "roleProfiles") {
        if (
          name.trim().length < 2 ||
          description.trim().length < 3 ||
          !roleIds.length
        ) {
          setError("Enter a name, description, and select at least one role.");
          return;
        }
        payload = {
          ...payload,
          name,
          description,
          scopeCeiling: "FACILITY_SET",
          roleIds,
        };
      } else {
        if (!userId || !profileId || !validUntil || !session.facilityId) {
          setError(
            "Complete the user, profile, and expiry, and connect a hospital.",
          );
          return;
        }
        if (mode === "live" && !uuid.test(userId)) {
          setError("Enter a valid existing user UUID.");
          return;
        }
        if (new Date(validUntil).getTime() <= Date.now()) {
          setError("Expiry must be in the future.");
          return;
        }
        if (
          assignmentExpiry &&
          Date.parse(validUntil) > Date.parse(assignmentExpiry)
        ) {
          setError("Staff access cannot outlive your current assignment.");
          return;
        }
        payload = {
          ...payload,
          userId,
          roleProfileId: profileId,
          scopeType: "FACILITY_SET",
          facilityIds: [session.facilityId],
          validFrom: new Date().toISOString(),
          validUntil: new Date(validUntil).toISOString(),
        };
      }
    }
    setBusy(true);
    const ok = await mutate(edit.kind, edit.record?.id ?? "", action, payload);
    setBusy(false);
    if (ok) setEdit(null);
  };
  const activeProfiles = roleProfiles.filter((p) => !retired(p));
  const tabs = [
    {
      id: "assignments",
      label: "Staff assignments",
      allowed: can("access.assignment.read"),
    },
    { id: "roles", label: "Roles", allowed: can("access.role.read") },
    {
      id: "profiles",
      label: "Role profiles",
      allowed: can("access.role.read"),
    },
    {
      id: "matrix",
      label: "Permission matrix",
      allowed: can("access.role.read"),
    },
    {
      id: "onboarding",
      label: "Memberships & onboarding",
      allowed:
        governed &&
        [
          "tenant.staff.manage",
          "access.assignment.read",
          "access.assignment.manage",
          "session.revoke",
        ].some(can),
    },
  ].filter((item) => item.allowed);
  const activeTab = tabs.some((item) => item.id === tab)
    ? tab
    : (tabs[0]?.id ?? "assignments");
  return (
    <Tabs className="block" value={activeTab} onValueChange={setTab}>
      <PageHeading
        eyebrow="ADMINISTRATION"
        title="Staff & roles"
        description="Manage staff access and permissions for this hospital."
        actions={
          <div className="flex gap-8">
            {can("access.role.manage") && (
              <Button variant="secondary" onClick={() => show("roles")}>
                <Plus />
                Create role
              </Button>
            )}
            {can("access.assignment.manage") && (
              <Button onClick={() => show("assignments")}>
                <Plus />
                Assign staff access
              </Button>
            )}
          </div>
        }
      />
      <div className="card-grid management-stats">
        <Card>
          <div className="flex gap-8 muted">
            <Users size={20} />
            Active assignments
          </div>
          <div className="metric-value">
            {
              assignments.filter(
                (a) =>
                  a.status === "ACTIVE" &&
                  !a.revokedAt &&
                  new Date(a.validUntil).getTime() > Date.now(),
              ).length
            }
          </div>
        </Card>
        <Card>
          <div className="flex gap-8 muted">
            <Shield size={20} />
            Active roles
          </div>
          <div className="metric-value">
            {roles.filter((r) => !retired(r)).length}
          </div>
        </Card>
        <Card>
          <div className="flex gap-8 muted">
            <ShieldCheck size={20} />
            Role profiles
          </div>
          <div className="metric-value">{activeProfiles.length}</div>
        </Card>
      </div>
      <Card>
        <div className="toolbar">
          <TabsList className="tabs h-auto" aria-label="Staff views">
            {tabs.map(({ id, label }) => (
              <TabsTrigger key={id} className="tab" value={id}>
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          {activeTab === "profiles" && can("access.role.manage") && (
            <Button
              variant="secondary"
              compact
              onClick={() => show("roleProfiles")}
            >
              <Plus size={16} />
              Create profile
            </Button>
          )}
        </div>
        <TabsContent value={activeTab}>
          {activeTab === "onboarding" && governed && <StaffOnboarding />}
          {activeTab === "assignments" &&
            (assignments.length ? (
              <div className="table-wrap">
                <LoadedPage
                  rows={assignments}
                  label="assignments"
                  filterKey={""}
                >
                  {(visible) => (
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Team member</th>
                          <th>Role profile</th>
                          <th>Hospital</th>
                          <th>Valid until</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visible.map((a) => (
                          <tr key={a.id}>
                            <td data-label="Team member">
                              <div className="flex gap-12">
                                <span className="avatar">
                                  {initials(a.displayName ?? a.name ?? "Staff")}
                                </span>
                                <div>
                                  <strong>
                                    {a.displayName ??
                                      a.name ??
                                      a.userId.slice(0, 8)}
                                  </strong>
                                  <p className="caption muted">
                                    User {a.userId.slice(0, 8)}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td data-label="Role profile">
                              <strong>
                                {a.roleProfileName ??
                                  roleProfiles.find(
                                    (p) => p.id === a.roleProfileId,
                                  )?.name ??
                                  "Unknown profile"}
                              </strong>
                              <p className="caption muted">
                                Profile version {a.profileVersion ?? "—"}
                              </p>
                            </td>
                            <td data-label="Hospital">
                              <Chip tone="neutral">
                                {hospital?.name ?? "This hospital"}
                              </Chip>
                            </td>
                            <td data-label="Valid until">
                              {formatDate(a.validUntil)}
                            </td>
                            <td data-label="Status">
                              <Chip
                                tone={
                                  a.revokedAt || a.status === "REVOKED"
                                    ? "danger"
                                    : new Date(a.validUntil).getTime() <
                                        Date.now()
                                      ? "warning"
                                      : "teal"
                                }
                              >
                                {a.revokedAt
                                  ? "Revoked"
                                  : new Date(a.validUntil).getTime() <
                                      Date.now()
                                    ? "Expired"
                                    : humanize(a.status ?? "ACTIVE")}
                              </Chip>
                            </td>
                            <td data-label="Action">
                              {can("access.assignment.manage") &&
                                !a.revokedAt &&
                                a.status === "ACTIVE" && (
                                  <Button
                                    variant="ghost"
                                    compact
                                    onClick={() =>
                                      show("assignments", a, "retire")
                                    }
                                  >
                                    Revoke
                                  </Button>
                                )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </LoadedPage>
              </div>
            ) : (
              <EmptyState
                icon={UserRound}
                title="No staff assignments"
                description="Assign an existing user a role profile for this hospital."
              />
            ))}
          {activeTab === "roles" && (
            <LoadedPage rows={roles} label="roles">
              {(visibleRoles) => (
                <div className="stack gap-16">
                  {visibleRoles.map((r) => (
                    <div className="role-row" key={r.id}>
                      <div className="flex gap-12">
                        <Shield size={20} />
                        <div>
                          <strong>{r.name}</strong>
                          <p className="caption muted">{r.description}</p>
                          <p className="caption muted">
                            {r.permissionCodes.length} permissions · Version{" "}
                            {r.version}
                          </p>
                        </div>
                      </div>
                      <div className="flex gap-8">
                        <Chip tone={retired(r) ? "neutral" : "teal"}>
                          {retired(r) ? "Retired" : "Active"}
                        </Chip>
                        {can("access.role.manage") &&
                          r.ownerType !== "SYSTEM" &&
                          !retired(r) && (
                            <>
                              <Button
                                variant="ghost"
                                compact
                                onClick={() => show("roles", r, "edit")}
                              >
                                Edit
                              </Button>
                              <Button
                                variant="ghost"
                                compact
                                onClick={() => show("roles", r, "retire")}
                              >
                                Retire
                              </Button>
                            </>
                          )}
                      </div>
                    </div>
                  ))}
                  {!roles.length && (
                    <EmptyState
                      icon={Shield}
                      title="No roles loaded"
                      description="Create a role using this hospital's permitted permissions."
                    />
                  )}
                </div>
              )}
            </LoadedPage>
          )}
          {activeTab === "profiles" && (
            <LoadedPage rows={roleProfiles} label="profiles">
              {(visibleProfiles) => (
                <div className="stack gap-16">
                  {visibleProfiles.map((p) => (
                    <div className="role-row" key={p.id}>
                      <div>
                        <strong>{p.name}</strong>
                        <p className="caption muted">{p.description}</p>
                        <p className="caption muted">
                          {p.scopeCeiling === "FACILITY_SET"
                            ? "Hospital access"
                            : "Organization profile · read-only"}{" "}
                          · {p.roleIds.length} roles · Version {p.version}
                        </p>
                      </div>
                      <div className="flex gap-8">
                        <Chip tone={retired(p) ? "neutral" : "teal"}>
                          {retired(p) ? "Retired" : "Active"}
                        </Chip>
                        {can("access.role.manage") &&
                          p.scopeCeiling === "FACILITY_SET" &&
                          p.ownerType !== "SYSTEM" &&
                          !retired(p) && (
                            <>
                              <Button
                                variant="ghost"
                                compact
                                onClick={() => show("roleProfiles", p, "edit")}
                              >
                                Edit
                              </Button>
                              <Button
                                variant="ghost"
                                compact
                                onClick={() =>
                                  show("roleProfiles", p, "retire")
                                }
                              >
                                Retire
                              </Button>
                            </>
                          )}
                      </div>
                    </div>
                  ))}
                  {!roleProfiles.length && (
                    <EmptyState
                      icon={ShieldCheck}
                      title="No role profiles loaded"
                      description="Combine roles into an access profile for this hospital."
                    />
                  )}
                </div>
              )}
            </LoadedPage>
          )}
          {activeTab === "matrix" && (
            <>
              <p className="caption muted" style={{ padding: 16 }}>
                Permission matrix is derived from loaded roles and grouped by
                backend domain.
              </p>
              <div className="table-wrap">
                <table className="data-table permission-matrix">
                  <thead>
                    <tr>
                      <th>Permission</th>
                      {roles
                        .filter((r) => !retired(r))
                        .map((r) => (
                          <th key={r.id}>{r.name}</th>
                        ))}
                    </tr>
                  </thead>
                  <tbody>
                    {domains.flatMap(({ domain, codes: domainCodes }) => [
                      <tr key={domain}>
                        <th
                          colSpan={roles.filter((r) => !retired(r)).length + 1}
                          className="section-label"
                        >
                          {domain.toUpperCase()}
                        </th>
                      </tr>,
                      ...domainCodes.map((code) => (
                        <tr key={code}>
                          <td data-label="Permission">
                            <code>{code}</code>
                          </td>
                          {roles
                            .filter((r) => !retired(r))
                            .map((r) => (
                              <td key={r.id} data-label={r.name}>
                                {r.permissionCodes.includes(code) ? (
                                  <Check
                                    size={20}
                                    aria-label="Granted"
                                    style={{ color: "var(--accentText)" }}
                                  />
                                ) : (
                                  <X
                                    size={20}
                                    aria-label="Not granted"
                                    style={{ color: "var(--textSecondary)" }}
                                  />
                                )}
                              </td>
                            ))}
                        </tr>
                      )),
                    ])}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </TabsContent>
      </Card>
      <div className="callout">
        <ShieldCheck />
        <p>
          Access changes require AAL2 verification and a recorded reason.
          Expired or revoked assignments stop granting access.
        </p>
      </div>
      {edit && (
        <Modal
          wide
          title={
            edit.action === "retire"
              ? edit.kind === "assignments"
                ? "Revoke staff access"
                : "Retire access configuration"
              : `${edit.record ? "Edit" : "Create"} ${edit.kind === "roles" ? "role" : edit.kind === "roleProfiles" ? "role profile" : "staff assignment"}`
          }
          onClose={() => setEdit(null)}
        >
          <form
            className="stack gap-16"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            {edit.action === "retire" ? (
              <div className="callout callout-danger">
                <Shield />
                <p>
                  {edit.kind === "assignments"
                    ? "This assignment will stop granting staff access."
                    : "This role or profile will no longer be available for new assignments."}{" "}
                  Confirm with a reason.
                </p>
              </div>
            ) : edit.kind === "assignments" ? (
              <>
                <Field
                  label="Existing user ID"
                  hint="Use an existing account UUID. This action assigns access; it does not create an account."
                >
                  <Input
                    className="input"
                    value={userId}
                    onChange={(e) => setUserId(e.target.value)}
                    required
                    placeholder="User UUID"
                  />
                </Field>
                <LoadedPage
                  rows={activeProfiles}
                  label="profile choices"
                  filterKey={edit.kind}
                >
                  {(visibleProfiles) => (
                    <Field label="Role profile">
                      <NativeSelect
                        className="select"
                        value={profileId}
                        onChange={(e) => setProfileId(e.target.value)}
                        required
                      >
                        <option value="">Select profile</option>
                        {!visibleProfiles.some(
                          (profile) => profile.id === profileId,
                        ) &&
                          activeProfiles
                            .filter((profile) => profile.id === profileId)
                            .map((profile) => (
                              <option key={profile.id} value={profile.id}>
                                {profile.name} · selected
                              </option>
                            ))}
                        {visibleProfiles.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} · v{p.version}
                          </option>
                        ))}
                      </NativeSelect>
                    </Field>
                  )}
                </LoadedPage>
                <div className="detail-field">
                  <span>Hospital</span>
                  <strong>
                    {hospital?.name ?? "Hospital details unavailable"}
                  </strong>
                  <p className="caption muted">
                    Staff access applies only to this hospital.
                  </p>
                </div>
                <Field
                  label="Access valid until (your local time)"
                  hint={
                    assignmentExpiry
                      ? `Cannot exceed your assignment expiry, ${formatDateTime(assignmentExpiry)}.`
                      : "The server enforces the delegator’s remaining access window."
                  }
                >
                  <Input
                    className="input"
                    type="datetime-local"
                    value={validUntil}
                    max={
                      assignmentExpiry
                        ? localTime(Date.parse(assignmentExpiry))
                        : undefined
                    }
                    onChange={(e) => setValidUntil(e.target.value)}
                    required
                  />
                </Field>
              </>
            ) : (
              <>
                <Field label="Name">
                  <Input
                    className="input"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </Field>
                <Field label="Description">
                  <Textarea
                    className="textarea"
                    required
                    minLength={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </Field>
                {edit.kind === "roles" ? (
                  <LoadedPage
                    rows={permissions}
                    label="permission choices"
                    filterKey={edit.record?.id ?? "new-role"}
                  >
                    {(visiblePermissions) => (
                      <Field label="Permission codes">
                        <div className="permission-options">
                          {visiblePermissions.map((code) => (
                            <label className="flex gap-8" key={code}>
                              <input
                                type="checkbox"
                                checked={codes.includes(code)}
                                onChange={() => toggle(code, codes, setCodes)}
                              />
                              <span className="caption">{code}</span>
                            </label>
                          ))}
                        </div>
                        {!permissions.length && (
                          <p className="caption muted">
                            No permission catalog is available for this
                            hospital.
                          </p>
                        )}
                      </Field>
                    )}
                  </LoadedPage>
                ) : (
                  <>
                    <div className="detail-field">
                      <span>Access scope</span>
                      <strong>This hospital only</strong>
                    </div>
                    <LoadedPage
                      rows={roles.filter((role) => !retired(role))}
                      label="included roles"
                      filterKey={edit.record?.id ?? "new-profile"}
                    >
                      {(visibleRoles) => (
                        <Field label="Included roles">
                          <div className="stack gap-8">
                            {visibleRoles.map((r) => (
                              <label className="flex gap-12" key={r.id}>
                                <input
                                  type="checkbox"
                                  checked={roleIds.includes(r.id)}
                                  onChange={() =>
                                    toggle(r.id, roleIds, setRoleIds)
                                  }
                                />
                                {r.name}
                              </label>
                            ))}
                          </div>
                        </Field>
                      )}
                    </LoadedPage>
                  </>
                )}
              </>
            )}
            <Field label="Reason for change" error={error}>
              <Textarea
                className="textarea"
                required
                minLength={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain the access change…"
              />
            </Field>
            <Button
              type="submit"
              disabled={busy}
              variant={edit.action === "retire" ? "danger" : "primary"}
            >
              {busy
                ? "Saving…"
                : edit.action === "retire"
                  ? "Confirm change"
                  : "Save access configuration"}
            </Button>
          </form>
        </Modal>
      )}
    </Tabs>
  );
}

function DemoReports() {
  const { bookings, trips, incidents, mode, updatedAt } = useAdmin();
  const [range, setRange] = useUrlFilter("range", "7");
  const [dataset, setDataset] = useUrlFilter("dataset", "bookings");
  const since = (updatedAt || Date.now()) - Number(range) * 86400000;
  const periodBookings = useMemo(
    () => bookings.filter((b) => new Date(b.createdAt).getTime() >= since),
    [bookings, since],
  );
  const periodTrips = useMemo(
    () => trips.filter((t) => new Date(t.createdAt).getTime() >= since),
    [trips, since],
  );
  const completed = useMemo(
    () => periodTrips.filter((t) => t.status === "COMPLETED"),
    [periodTrips],
  );
  const completedMoney = completed.reduce(
    (sum, t) => sum + Number(t.finalFare?.amountMinor ?? 0),
    0,
  );
  const completedBookings = useMemo(
    () => periodBookings.filter((b) => b.status === "COMPLETED"),
    [periodBookings],
  );
  const series = useMemo(
    () =>
      Array.from({ length: Number(range) }, (_, i) => {
        const date =
          (updatedAt || Date.now()) - (Number(range) - i - 1) * 86400000;
        const key = formatDate(date);
        return {
          label: formatDate(date, {
            weekday: "short",
            year: undefined,
            month: undefined,
            day: undefined,
          }),
          date: key,
          requests: periodBookings.filter(
            (b) => formatDate(b.createdAt) === key,
          ).length,
          completed: completedBookings.filter(
            (b) => formatDate(b.completedAt ?? b.updatedAt) === key,
          ).length,
        };
      }),
    [range, periodBookings, completedBookings, updatedAt],
  );
  const max = Math.max(1, ...series.map((d) => d.requests));
  const exportData = () => {
    if (dataset === "bookings")
      downloadCsv(
        `resq-${mode}-bookings.csv`,
        periodBookings.map((b) => ({
          reference: b.bookingReference,
          status: b.status,
          urgency: b.urgency,
          service_category: b.serviceCategory,
          created_at: b.createdAt,
        })),
      );
    else if (dataset === "trips")
      downloadCsv(
        `resq-${mode}-trips.csv`,
        periodTrips.map((t) => ({
          trip_id: t.id,
          booking_reference: t.bookingReference ?? t.bookingId,
          status: t.status,
          distance_meters: t.distanceMeters ?? "",
          fare_minor: t.finalFare?.amountMinor ?? "",
          currency: t.finalFare?.currency ?? "NPR",
          fare_provenance: t.finalFare?.provenance ?? "",
        })),
      );
    else
      downloadCsv(
        `resq-${mode}-incidents.csv`,
        incidents
          .filter((i) => new Date(i.createdAt).getTime() >= since)
          .map((i) => ({
            incident_id: i.id,
            type: i.incidentType,
            severity: i.severity,
            status: i.status,
            escalation_tier: i.escalationTier,
            created_at: i.createdAt,
          })),
      );
  };
  return (
    <>
      <PageHeading
        eyebrow="ADMINISTRATION"
        title="Reports"
        description="Analytics from this hospital's loaded operational records."
        actions={
          <div className="flex gap-8">
            <NativeSelect
              className="select"
              aria-label="Report date range"
              value={range}
              onChange={(e) => setRange(e.target.value)}
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
            </NativeSelect>
            <Button
              onClick={exportData}
              disabled={
                dataset === "bookings"
                  ? !periodBookings.length
                  : dataset === "trips"
                    ? !periodTrips.length
                    : !incidents.length
              }
            >
              <Download />
              Export CSV
            </Button>
          </div>
        }
      />
      <div className="callout">
        <FileBarChart2 />
        <div>
          <strong>
            {mode === "demo"
              ? "Sample analytics"
              : "Derived from loaded operations"}
          </strong>
          <p>
            Counts cover this hospital's loaded operational records. Updated{" "}
            {updatedAt ? formatDate(updatedAt) : "when records load"}. These
            totals are not an aggregate backend report.
          </p>
        </div>
      </div>
      <div className="card-grid management-stats">
        <Card>
          <span className="muted">Requests in period</span>
          <div className="metric-value">{periodBookings.length}</div>
        </Card>
        <Card>
          <span className="muted">Completed trips</span>
          <div className="metric-value">{completed.length}</div>
        </Card>
        <Card>
          <span className="muted">Booking completion</span>
          <div className="metric-value">
            {periodBookings.length
              ? Math.round(
                  (completedBookings.length / periodBookings.length) * 100,
                )
              : 0}
            %
          </div>
        </Card>
        <Card>
          <span className="muted">Recorded trip fares</span>
          <div className="metric-value">{formatMoney(completedMoney)}</div>
          <p className="caption muted">
            Final fares, before cash reconciliation
          </p>
        </Card>
      </div>
      <Card>
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Requests & completions</h2>
            <p className="panel-description">
              Based on Kathmandu calendar dates · {range} days
            </p>
          </div>
          <div className="flex gap-16 caption">
            <span className="flex gap-8">
              <span
                className="legend-dot"
                style={{ background: "var(--navy)" }}
              />
              Requests
            </span>
            <span className="flex gap-8">
              <span
                className="legend-dot"
                style={{ background: "var(--accent)" }}
              />
              Completed
            </span>
          </div>
        </div>
        <div
          className="report-series"
          role="img"
          aria-label={`Daily request and completion counts for ${range} days`}
        >
          {series.map((d, i) => (
            <div
              className="report-bar-group"
              key={d.date}
              title={`${d.date}: ${d.requests} requests, ${d.completed} completions`}
            >
              <div className="report-bars">
                <span
                  style={{
                    height: `${Math.max(2, (d.requests / max) * 100)}%`,
                    background: "var(--navy)",
                  }}
                />
                <span
                  style={{
                    height: `${Math.max(2, (d.completed / max) * 100)}%`,
                    background: "var(--accent)",
                  }}
                />
              </div>
              <span className="caption muted">
                {range === "7"
                  ? d.label
                  : i % 5 === 0
                    ? new Date(
                        Date.now() - (Number(range) - i - 1) * 86400000,
                      ).getDate()
                    : ""}
              </span>
            </div>
          ))}
        </div>
      </Card>
      <div className="card-grid management-two">
        <Card>
          <div className="panel-header">
            <h2 className="panel-title">Service breakdown</h2>
          </div>
          <div className="stack gap-16">
            {Array.from(
              new Set(periodBookings.map((b) => b.serviceCategory)),
            ).map((category) => {
              const count = periodBookings.filter(
                (b) => b.serviceCategory === category,
              ).length;
              return (
                <div key={category}>
                  <div
                    className="flex"
                    style={{ justifyContent: "space-between" }}
                  >
                    <strong>{humanize(category)}</strong>
                    <span>{count} requests</span>
                  </div>
                  <div className="readiness-track">
                    <span
                      style={{
                        width: `${(count / Math.max(1, periodBookings.length)) * 100}%`,
                        background: "var(--accent)",
                      }}
                    />
                  </div>
                </div>
              );
            })}
            {!periodBookings.length && (
              <p className="muted">No requests recorded in this period.</p>
            )}
          </div>
        </Card>
        <Card>
          <div className="panel-header">
            <h2 className="panel-title">Safety & exports</h2>
            <ShieldCheck size={20} />
          </div>
          <div className="stack gap-16">
            <div className="detail-grid">
              <div className="detail-field">
                <span className="caption muted">
                  OPEN INCIDENTS IN LOADED SCOPE
                </span>
                <strong>
                  {incidents.filter((i) => i.status !== "RESOLVED").length}
                </strong>
              </div>
              <div className="detail-field">
                <span className="caption muted">CRITICAL INCIDENTS</span>
                <strong>
                  {
                    incidents.filter(
                      (i) =>
                        i.severity === "CRITICAL" && i.status !== "RESOLVED",
                    ).length
                  }
                </strong>
              </div>
            </div>
            <Field label="CSV dataset">
              <NativeSelect
                className="select"
                value={dataset}
                onChange={(e) => setDataset(e.target.value)}
              >
                <option value="bookings">Bookings</option>
                <option value="trips">Trips and final fares</option>
                <option value="incidents">Safety incidents</option>
              </NativeSelect>
            </Field>
            <p className="caption muted">
              Exports contain operational references and states. Patient
              identity and contact data are excluded.
            </p>
            <Button
              variant="secondary"
              onClick={exportData}
              disabled={
                !periodBookings.length &&
                !periodTrips.length &&
                !incidents.length
              }
            >
              <Download size={20} />
              Download {dataset} CSV
            </Button>
          </div>
        </Card>
      </div>
    </>
  );
}

export function Reports() {
  const { governed } = useAdmin();
  return governed ? <CashReport /> : <DemoReports />;
}
