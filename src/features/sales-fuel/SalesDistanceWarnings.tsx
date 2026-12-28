import { useEffect, useRef, useState } from "react";
import { isMissingLocation } from "../../../shared/sales-address.mjs";
import type { preview, Segment } from "../../domain/sales-fuel/sales";
import { needsDistanceCheck } from "../../domain/sales-fuel/salesDistances";
import { formatDate } from "../../shared/lib/format";
import { Alert } from "../../shared/ui/Alert";
import { pointLabel } from "../fuel/fuelRoute";

export function legAnchor(leg: Segment) {
	return `sales-leg-${leg.date}-${leg.fromIndex}-${leg.toIndex}`;
}

function describeIssue(
	leg: Segment,
	reason: string,
	personal: boolean,
	canSkip: boolean,
) {
	if (leg.kind === "route") return reason;
	const points = [
		isMissingLocation(leg.from) && pointLabel(leg.fromIndex),
		isMissingLocation(leg.to) && pointLabel(leg.toIndex),
	]
		.filter(Boolean)
		.join(", ");
	const hint =
		leg.kind === "empty" || personal
			? canSkip
				? "Sửa địa chỉ hoặc bỏ qua điểm này."
				: "Hãy sửa địa chỉ."
			: canSkip
				? "Sửa địa chỉ, nhập km hoặc bỏ qua điểm này."
				: "Sửa địa chỉ hoặc nhập km.";
	return `${reason} tại điểm ${points}. ${hint}`;
}

export function SalesDistanceWarnings({
	previews,
	issues,
	personal,
}: {
	previews: ReturnType<typeof preview>[];
	issues: ReadonlyMap<string, string>;
	personal: boolean;
}) {
	const [expanded, setExpanded] = useState(false);
	const container = useRef<HTMLDivElement>(null);
	const errors = previews.flatMap(({ legs }) =>
		legs.flatMap((leg, index) => {
			const reason = issues.get(leg.id);
			return reason && needsDistanceCheck(leg)
				? [{ leg, index, reason, canSkip: legs.length > 1 }]
				: [];
		}),
	);
	useEffect(() => {
		if (issues.size) container.current?.scrollIntoView?.({ block: "nearest" });
	}, [issues]);
	if (!errors.length) return null;
	return (
		<div className="sales-distance-warnings" ref={container} role="status">
			<Alert
				tone="warning"
				action={
					errors.length > 3 && (
						<button
							type="button"
							className="button secondary"
							aria-expanded={expanded}
							onClick={() => setExpanded(!expanded)}
						>
							{expanded ? "Thu gọn" : "Xem tất cả"}
						</button>
					)
				}
			>
				<strong>{errors.length} chặng cần kiểm tra</strong>
				{(expanded ? errors : errors.slice(0, 3)).map(
					({ leg, index, reason, canSkip }) => (
						<button
							type="button"
							className="sales-issue-link"
							key={leg.id}
							onClick={() => {
								const row = document.getElementById(legAnchor(leg));
								row?.scrollIntoView?.({ block: "center" });
								row?.focus({ preventScroll: true });
							}}
						>
							<strong>
								{formatDate(leg.date)} · Chặng {index + 1} (
								{pointLabel(leg.fromIndex)} → {pointLabel(leg.toIndex)})
							</strong>
							{" · "}
							{describeIssue(leg, reason, personal, canSkip)}
						</button>
					),
				)}
			</Alert>
		</div>
	);
}
