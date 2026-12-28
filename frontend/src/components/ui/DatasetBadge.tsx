import { Database } from "lucide-react";

const LABELS: Record<string, string> = {
  synthetic: "Synthetic Demo Bank",
  carddemo: "AWS CardDemo (Real COBOL)",
};

const SHORT_LABELS: Record<string, string> = {
  synthetic: "Synthetic",
  carddemo: "CardDemo",
};

export function formatDatasetLabel(dataset?: string | null, datasetLabel?: string | null): string | null {
  if (datasetLabel && datasetLabel.trim()) return datasetLabel.trim();
  if (!dataset) return null;
  return LABELS[dataset.toLowerCase()] ?? dataset;
}

export function shortDatasetLabel(dataset?: string | null, datasetLabel?: string | null): string | null {
  if (dataset) {
    const short = SHORT_LABELS[dataset.toLowerCase()];
    if (short) return short;
  }
  return formatDatasetLabel(dataset, datasetLabel);
}

/** Subtle badge showing which graph dataset is loaded (synthetic demo vs real AWS CardDemo). */
export function DatasetBadge({
  dataset,
  datasetLabel,
  compact = false,
  className = "",
}: {
  dataset?: string | null;
  datasetLabel?: string | null;
  compact?: boolean;
  className?: string;
}) {
  const full = formatDatasetLabel(dataset, datasetLabel);
  if (!full) return null;
  const text = compact ? (shortDatasetLabel(dataset, datasetLabel) ?? full) : `Dataset: ${full}`;
  const isCardDemo = dataset?.toLowerCase() === "carddemo";
  return (
    <span
      data-testid="dataset-badge"
      title={`Dataset: ${full}`}
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium leading-none ${
        isCardDemo
          ? "border-accent/60 bg-accent/10 text-accent-text"
          : "border-line bg-raised text-muted"
      } ${className}`}
    >
      <Database className="h-3 w-3 shrink-0" aria-hidden />
      <span>{text}</span>
    </span>
  );
}
