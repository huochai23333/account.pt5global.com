export function AmountSummary({
  label,
  tone = "neutral",
  value,
}: {
  label: string;
  tone?: "neutral" | "success" | "warning";
  value: string;
}) {
  return (
    <div
      className="min-w-0 rounded-metric-card border border-border-subtle bg-surface-panel p-4"
      data-tone={tone}
    >
      <p className="text-xs font-semibold text-content-muted">{label}</p>
      <p
        className={
          tone === "success"
            ? "mt-1 break-words text-lg font-bold text-status-success [overflow-wrap:anywhere]"
            : tone === "warning"
              ? "mt-1 break-words text-lg font-bold text-status-warning [overflow-wrap:anywhere]"
              : "mt-1 break-words text-lg font-bold text-content-strong [overflow-wrap:anywhere]"
        }
      >
        {value}
      </p>
    </div>
  );
}
