import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { SessionDiagnostics } from "./SessionDiagnostics";

export async function Diagnostics() {
  if (process.env.NODE_ENV !== "development") notFound();
  const incoming = await headers();
  const slug = incoming.get("x-resq-tenant-slug");
  return (
    <main className="main-content">
      <h1>Workspace diagnostics</h1>
      <dl className="detail-grid">
        <dt>Host</dt>
        <dd>{incoming.get("host")}</dd>
        <dt>Surface</dt>
        <dd>{incoming.get("x-resq-surface")}</dd>
        {slug && (
          <>
            <dt>Hospital slug</dt>
            <dd>{slug}</dd>
          </>
        )}
        <dt>API origin</dt>
        <dd>{process.env.NEXT_PUBLIC_API_BASE_URL}</dd>
        <SessionDiagnostics />
      </dl>
    </main>
  );
}
