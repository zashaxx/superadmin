import { PlatformHeading } from "@/features/platform/PlatformShell";
import { SupportQueue } from "@/features/support/SupportQueue";

export default function PlatformSupportPage() {
  return (
    <div className="stack gap-16">
      <PlatformHeading
        eyebrow="SUPPORT"
        title="Support tickets"
        description="Platform support queue with redaction, AAL2 messaging, and audited transitions. Personal information is masked unless the selected grant allows it."
      />
      <SupportQueue surface="platform" />
    </div>
  );
}
