"use client";

import { ArrowRight, Inbox, type LucideIcon, X } from "lucide-react";
import {
  type ButtonHTMLAttributes,
  cloneElement,
  type HTMLAttributes,
  isValidElement,
  type ReactNode,
  useId,
  useRef,
} from "react";
import { cn } from "../lib/utils";
import { Badge } from "./ui/badge";
import { Button as ShadcnButton } from "./ui/button";
import { Card as ShadcnCard } from "./ui/card";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "./ui/dialog";
import { Label } from "./ui/label";
import { Skeleton as ShadcnSkeleton } from "./ui/skeleton";

export { Input } from "./ui/input";
export { NativeSelect } from "./ui/native-select";
export { Textarea } from "./ui/textarea";

export function Button({
  variant = "primary",
  compact,
  className = "",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "ghost";
  compact?: boolean;
}) {
  return (
    <ShadcnButton
      type="button"
      variant={
        variant === "primary"
          ? "default"
          : variant === "secondary" || variant === "danger"
            ? "outline"
            : "ghost"
      }
      className={cn(
        "button",
        `button-${variant}`,
        compact && "button-compact",
        className,
      )}
      {...props}
    >
      {children}
    </ShadcnButton>
  );
}
export function Card({
  className = "",
  ...props
}: HTMLAttributes<HTMLElement>) {
  return (
    <ShadcnCard
      className={cn("panel block gap-0 p-0 shadow-none", className)}
      {...props}
    />
  );
}
export function Chip({
  children,
  tone = "neutral",
  className = "",
}: {
  children: ReactNode;
  tone?: "neutral" | "teal" | "success" | "warning" | "danger";
  className?: string;
}) {
  return (
    <Badge
      variant="secondary"
      className={cn("chip", `chip-${tone}`, className)}
    >
      {children}
    </Badge>
  );
}
export function Field({
  label,
  children,
  hint,
  error,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  error?: string;
}) {
  const grouped = isValidElement(children) && children.type === "div";
  const Container = grouped ? "fieldset" : "div";
  const id = useId();
  const helpId = `${id}-help`;
  const control =
    !grouped && isValidElement<HTMLAttributes<HTMLElement>>(children)
      ? cloneElement(children, {
          id,
          "aria-describedby": hint || error ? helpId : undefined,
          "aria-invalid": error ? true : undefined,
        })
      : children;
  return (
    <Container className={cn("field", grouped && "field-group")}>
      {grouped ? (
        <legend className="field-label">{label}</legend>
      ) : (
        <Label className="field-label" htmlFor={id}>
          {label}
        </Label>
      )}
      {control}
      {error ? (
        <span id={helpId} className="inline-error" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span id={helpId} className="caption muted">
          {hint}
        </span>
      ) : null}
    </Container>
  );
}

export function PageHeading({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && (
          <div className="heading-description">{description}</div>
        )}
      </div>
      {actions && <div className="heading-actions">{actions}</div>}
    </header>
  );
}
export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon size={24} strokeWidth={1.8} />
      </span>
      <h3>{title}</h3>
      <p className="muted">{description}</p>
      {action}
    </div>
  );
}
export function Modal({
  title,
  onClose,
  children,
  wide,
  focusTitle,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  focusTitle?: boolean;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  // Existing screens open dialogs imperatively, so there is no DialogTrigger.
  const previousFocus = useRef<HTMLElement | null>(
    typeof document === "undefined"
      ? null
      : (document.activeElement as HTMLElement),
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className={cn("modal block gap-0 p-0", wide && "modal-wide")}
        showCloseButton={false}
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          if (focusTitle) {
            event.preventDefault();
            titleRef.current?.focus({ preventScroll: true });
            return;
          }
          const node = event.currentTarget as HTMLElement;
          const control = node.querySelector<HTMLElement>(
            'input:not([type="checkbox"]):not(:disabled),select:not(:disabled),textarea:not(:disabled)',
          );
          if (control) {
            event.preventDefault();
            control.focus();
          }
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (previousFocus.current?.isConnected) previousFocus.current.focus();
        }}
      >
        <div className="modal-header">
          <DialogTitle ref={titleRef} tabIndex={focusTitle ? -1 : undefined}>
            {title}
          </DialogTitle>
          <DialogClose asChild>
            <ShadcnButton
              type="button"
              variant="ghost"
              size="icon"
              className="icon-button"
              aria-label="Close dialog"
            >
              <X size={20} />
            </ShadcnButton>
          </DialogClose>
        </div>
        <div className="modal-body">{children}</div>
      </DialogContent>
    </Dialog>
  );
}
export function PanelLink({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <ShadcnButton
      type="button"
      variant="link"
      className="panel-link h-auto p-0 no-underline"
      onClick={onClick}
    >
      {children}
      <ArrowRight size={16} />
    </ShadcnButton>
  );
}
export function Skeleton() {
  return (
    <div
      className="page-skeleton"
      role="status"
      aria-label="Loading hospital operations"
      aria-busy="true"
    >
      <ShadcnSkeleton className="skeleton skeleton-heading" />
      <div className="kpi-grid">
        {[
          "offers",
          "trips",
          "bookings",
          "fleet",
          "drivers",
          "safety",
          "documents",
          "staff",
        ].map((key) => (
          <ShadcnSkeleton key={key} className="skeleton skeleton-card" />
        ))}
      </div>
      <ShadcnSkeleton className="skeleton skeleton-table" />
    </div>
  );
}
