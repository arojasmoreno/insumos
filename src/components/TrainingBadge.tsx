import { trainingBadgeClass, trainingStatusLabel, validityLabel } from "@/lib/trainings";

export type TrainingBadgeRow = {
  completed_date: string;
  validity_months?: number | null;
  days_until_expiry?: number | null;
  expires_at?: string | null;
};

export default function TrainingBadge({ row }: { row: TrainingBadgeRow }) {
  const label = trainingStatusLabel(row);
  const expires = row.expires_at ? ` · vence ${row.expires_at}` : "";
  return <span className={trainingBadgeClass(row)}>{label}{expires}</span>;
}

export { validityLabel };
