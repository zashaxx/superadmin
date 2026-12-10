import type { Document } from "./models";

export interface ApplicationDocumentSlot {
  label: string;
  document?: Document;
}

export interface ApplicationDocumentSection {
  id: string;
  title: string;
  requirement: string;
  slots: ApplicationDocumentSlot[];
  issue?: string;
}

export function getApplicationDocumentSections(
  applicationId: string,
  documents: Document[],
): ApplicationDocumentSection[] {
  const submitted = documents
    .filter(
      (document) =>
        document.subjectType === "DRIVER_APPLICATION" &&
        document.subjectId === applicationId,
    )
    .sort(
      (a, b) =>
        (Date.parse(b.updatedAt ?? "") || 0) -
        (Date.parse(a.updatedAt ?? "") || 0),
    );
  const slot = (
    label: string,
    documentType: string,
    side?: Document["side"],
  ): ApplicationDocumentSlot => {
    const document = submitted.find(
      (document) =>
        document.documentType === documentType && document.side === side,
    );
    return document ? { label, document } : { label };
  };
  const citizenship = [
    slot("Citizenship front", "CITIZENSHIP", "FRONT"),
    slot("Citizenship back", "CITIZENSHIP", "BACK"),
  ];
  const nationalId = slot("National ID front", "NATIONAL_ID", "FRONT");
  const hasCitizenship = submitted.some(
    (document) => document.documentType === "CITIZENSHIP",
  );
  const hasNationalId = submitted.some(
    (document) => document.documentType === "NATIONAL_ID",
  );
  const ready = (item: ApplicationDocumentSlot) =>
    item.document?.uploadStatus === "READY";
  const identitySlots = [
    ...(hasCitizenship || !hasNationalId ? citizenship : []),
    ...(hasNationalId || !hasCitizenship ? [nationalId] : []),
  ];
  const portrait = slot("Full-face photo", "DRIVER_PORTRAIT");
  const licence = slot("Licence front", "DRIVING_LICENCE", "FRONT");
  const pages = submitted
    .filter((document) => document.documentType === "VEHICLE_REGISTRATION")
    .sort(
      (a, b) =>
        (a.pageNumber ?? Number.POSITIVE_INFINITY) -
        (b.pageNumber ?? Number.POSITIVE_INFINITY),
    );
  const pageSlots: ApplicationDocumentSlot[] = pages.map((document) => ({
    label:
      document.pageNumber === undefined
        ? "Page number missing"
        : `Page ${document.pageNumber}`,
    document,
  }));
  for (let page = 1; pageSlots.length < 2; page++) {
    if (!pages.some((document) => document.pageNumber === page)) {
      const index = pageSlots.findIndex(
        (item) =>
          (item.document?.pageNumber ?? Number.POSITIVE_INFINITY) > page,
      );
      pageSlots.splice(index < 0 ? pageSlots.length : index, 0, {
        label: `Page ${page}`,
      });
    }
  }
  const pageIssues: string[] = [];
  if (pages.length < 2) pageIssues.push("Upload at least 2 Blue Book pages.");
  if (pages.length > 8)
    pageIssues.push("Blue Book must contain no more than 8 pages.");
  if (
    pages.some(
      ({ pageNumber }) =>
        pageNumber === undefined ||
        !Number.isInteger(pageNumber) ||
        pageNumber < 1 ||
        pageNumber > 8,
    )
  )
    pageIssues.push("Every Blue Book page needs a page number from 1 to 8.");
  if (new Set(pages.map((document) => document.pageNumber)).size < pages.length)
    pageIssues.push("Blue Book page numbers must be unique.");
  if (pages.some((document) => document.uploadStatus !== "READY"))
    pageIssues.push("All Blue Book pages must be ready to review.");

  return [
    {
      id: "identity",
      title: "Identity document",
      requirement:
        "Citizenship (Nagrikta): front and back, or National ID: front only.",
      slots: identitySlots,
      ...(!citizenship.every(ready) &&
        !ready(nationalId) && {
          issue:
            "Citizenship front and back, or National ID front, must be uploaded and ready to review.",
        }),
    },
    {
      id: "portrait",
      title: "Full-face photo",
      requirement: "One clear photo showing the driver's full face.",
      slots: [portrait],
      ...(!ready(portrait) && {
        issue: "A full-face photo is missing or is not ready to review.",
      }),
    },
    {
      id: "blue-book",
      title: "Vehicle Blue Book",
      requirement: "At least 2 pages and no more than 8 pages.",
      slots: pageSlots,
      ...(pageIssues.length > 0 && { issue: pageIssues.join(" ") }),
    },
    {
      id: "licence",
      title: "Driving licence",
      requirement: "Front of the driver's driving licence.",
      slots: [licence],
      ...(!ready(licence) && {
        issue: "The licence front is missing or is not ready to review.",
      }),
    },
  ];
}
