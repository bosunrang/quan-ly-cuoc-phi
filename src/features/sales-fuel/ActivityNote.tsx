import { NotebookText } from "lucide-react";

export function ActivityNote({ activity }: { activity?: string }) {
	if (!activity) return null;
	return (
		<div className="sales-activity-note" role="note" aria-label="Tên hoạt động">
			<NotebookText data-icon="sm" aria-hidden="true" />
			<span>{activity}</span>
		</div>
	);
}
