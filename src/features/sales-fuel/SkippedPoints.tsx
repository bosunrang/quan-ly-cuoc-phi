import { RotateCcw } from "lucide-react";
import type { Day } from "../../domain/sales-fuel/sales";
import { formatDate } from "../../shared/lib/format";
import { pointLabel } from "../fuel/fuelRoute";
import { ActivityNote } from "./ActivityNote";

export function SkippedPoints({
	day,
	disabled,
	restore,
}: {
	day: Day;
	disabled?: boolean;
	restore?: (index: number) => void;
}) {
	return day.visits.map((visit, index) => {
		if (!visit.skipped) return null;
		const label = "Điểm " + pointLabel(index);
		return (
			<div key={label} className="sales-skipped-point">
				<div>
					<strong>
						Đã bỏ qua · {label} · {visit.time}
					</strong>
					<span>{visit.address}</span>
					<ActivityNote activity={visit.activity} />
				</div>
				{restore && (
					<button
						type="button"
						className="button secondary"
						disabled={disabled}
						aria-label={`Khôi phục điểm ${pointLabel(index)} ngày ${formatDate(day.date)}`}
						onClick={() => restore(index)}
					>
						<RotateCcw data-icon="sm" /> Khôi phục
					</button>
				)}
			</div>
		);
	});
}
