import { CheckCircle, Clock, FileText, XCircle } from "lucide-react";

export function ApprovalStatusBadge({
  status,
}: {
  status: string | undefined;
}) {
  const map: Record<string, { icon: typeof Clock; label: string; cls: string }> = {
    draft: { icon: FileText, label: "Draft", cls: "wm-approval-badge--draft" },
    pending: { icon: Clock, label: "Awaiting review", cls: "wm-approval-badge--pending" },
    approved: { icon: CheckCircle, label: "Approved", cls: "wm-approval-badge--approved" },
    rejected: { icon: XCircle, label: "Changes requested", cls: "wm-approval-badge--rejected" },
  };
  const info = map[status || "draft"] || map.draft;
  const Icon = info.icon;

  return (
    <span className={`wm-approval-badge ${info.cls}`}>
      <Icon size={13} />
      {info.label}
    </span>
  );
}
