import { FileImage } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import {
  type ApplicationDocumentSlot,
  getApplicationDocumentSections,
} from "../domain/applicationDocuments";
import { humanize } from "../lib/format";
import { useAdmin } from "../state/AdminContext";
import styles from "./ApplicationDocuments.module.css";
import { Button, Chip } from "./ui";

function SubmittedImage({ document, label }: ApplicationDocumentSlot) {
  const { imageCard, imageHeader, preview, placeholder, imageActions } = styles;
  const { can, downloadDocument } = useAdmin();
  const [grant, setGrant] = useState<{ url: string; expiresAt: string } | null>(
    null,
  );
  const url =
    grant && Date.parse(grant.expiresAt) > Date.now() ? grant.url : "";
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const ready = document?.uploadStatus === "READY";
  const isImage = !document?.mimeType || document.mimeType.startsWith("image/");

  useEffect(() => {
    if (!grant) return;
    const remaining = Date.parse(grant.expiresAt) - Date.now();
    const timer = window.setTimeout(
      () => setGrant(null),
      Math.max(0, remaining),
    );
    return () => window.clearTimeout(timer);
  }, [grant]);

  async function viewImage() {
    if (!document || !ready) return;
    setBusy(true);
    setGrant(null);
    setFailed(false);
    try {
      await downloadDocument(document.id, (url, expiresAt) =>
        setGrant({ url, expiresAt }),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className={imageCard} aria-label={label}>
      <div className={imageHeader}>
        <h4>{label}</h4>
        <Chip tone={!document || !ready ? "warning" : "neutral"}>
          {document
            ? ready
              ? "Uploaded"
              : humanize(document.uploadStatus)
            : "Not uploaded"}
        </Chip>
      </div>
      {url && !failed && ready && can("document.content.read") ? (
        // Signed document grants are displayed directly, without an image proxy.
        <Image
          src={url}
          alt={label}
          width={1000}
          height={640}
          unoptimized
          className={preview}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className={placeholder}>
          <FileImage size={24} aria-hidden="true" />
          <p>
            {failed
              ? "The image could not be loaded. Try viewing it again."
              : !document
                ? "No image submitted."
                : !ready
                  ? "Preview unavailable until the upload is ready."
                  : !isImage
                    ? "This upload is not an image."
                    : "Image available for review."}
          </p>
        </div>
      )}
      {document && ready && isImage && (
        <div className={imageActions}>
          <Button
            compact
            variant="secondary"
            disabled={busy || !can("document.content.read")}
            onClick={() => void viewImage()}
            aria-label={`${url || failed ? "Reload" : "View"} ${label}`}
          >
            {busy ? "Opening…" : url || failed ? "Reload image" : "View image"}
          </Button>
          {url && !failed && can("document.content.read") && (
            <a href={url} target="_blank" rel="noopener noreferrer">
              Open full size
            </a>
          )}
          {!can("document.content.read") && (
            <span className="caption muted">
              Document viewing access required.
            </span>
          )}
        </div>
      )}
    </article>
  );
}

export default function ApplicationDocuments({
  applicationId,
}: {
  applicationId: string;
}) {
  const { documents, can, mode } = useAdmin();
  const {
    documents: documentsClass,
    section: sectionClass,
    sectionHeader,
    issue,
    imageGrid,
  } = styles;
  if (!can("document.metadata.read")) {
    return (
      <section className={documentsClass} aria-label="Submitted documents">
        <h2>Submitted documents</h2>
        <p className="muted">
          Document metadata access is required to review uploads.
        </p>
      </section>
    );
  }
  const sections = getApplicationDocumentSections(applicationId, documents);
  return (
    <section className={documentsClass} aria-label="Submitted documents">
      <div>
        <h2>Submitted documents</h2>
        <p className="caption muted">
          Check each image for clarity and confirm it belongs to this applicant.
        </p>
        {mode === "demo" && (
          <p className="caption muted">
            Demo uploads show sample metadata only; no identity images are
            stored.
          </p>
        )}
      </div>
      {sections.map((section) => (
        <section
          key={section.id}
          className={sectionClass}
          aria-label={section.title}
        >
          <div className={sectionHeader}>
            <div>
              <h3>{section.title}</h3>
              <p className="caption muted">{section.requirement}</p>
            </div>
            <span className="caption muted">
              {section.slots.filter((slot) => slot.document).length} uploaded
            </span>
          </div>
          {section.issue && <p className={issue}>{section.issue}</p>}
          <div className={imageGrid}>
            {section.slots.map((slot) => (
              <SubmittedImage key={slot.document?.id ?? slot.label} {...slot} />
            ))}
          </div>
        </section>
      ))}
    </section>
  );
}
