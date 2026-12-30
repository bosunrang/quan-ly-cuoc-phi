import { isMissingLocation } from "../../../shared/sales-address.mjs";
import { fuelLegCosts } from "../../domain/fuel/fuel.draft";
import type {
	CrmDay,
	Day,
	preview,
	VisitChange,
} from "../../domain/sales-fuel/sales";
import { needsDistanceCheck } from "../../domain/sales-fuel/salesDistances";
import { formatDate, formatMoney } from "../../shared/lib/format";
import { formatLegFee, pointLabel } from "../fuel/fuelRoute";
import { ActivityNote } from "./ActivityNote";
import { legAnchor } from "./SalesDistanceWarnings";
import { SkippedPoints } from "./SkippedPoints";
import { VietMapAddress } from "./VietMapAddress";

interface PointProps {
	day: Day;
	index: number;
	disabled: boolean;
	configured: boolean;
	firstOccurrence: boolean;
	showSkip: boolean;
	canSkip: boolean;
	recheck?: () => void;
	updatePoint: (date: string, index: number, change: VisitChange) => void;
}

function CheckInPoint({
	day,
	index,
	disabled,
	configured,
	updatePoint,
	firstOccurrence,
	showSkip,
	canSkip,
	recheck,
}: PointProps) {
	const visit = day.visits[index];
	const label = `Điểm ${pointLabel(index)}`;
	const skipLabel = `Bỏ qua điểm ${pointLabel(index)} ngày ${formatDate(day.date)}`;
	return (
		<div className="fuel-route-field">
			<div className="sales-point-head">
				<span>
					{label} <time dateTime={visit.time}>· {visit.time}</time>
				</span>
				{showSkip && (
					<button
						type="button"
						className="sales-skip"
						aria-label={skipLabel}
						title={canSkip ? skipLabel : "Cần giữ ít nhất hai điểm mỗi ngày"}
						disabled={disabled || !canSkip}
						onClick={() => updatePoint(day.date, index, { skipped: true })}
					>
						Bỏ qua
					</button>
				)}
				{recheck && (
					<button
						type="button"
						className="sales-skip"
						disabled={disabled || !configured}
						title="Tra lại chặng này bằng VietMap và thay km đã ghi nhớ"
						aria-label={`Tra lại km đến ${label} ngày ${formatDate(day.date)}`}
						onClick={recheck}
					>
						Tra lại km
					</button>
				)}
			</div>
			<VietMapAddress
				label={`${label} ngày ${formatDate(day.date)} lúc ${visit.time}`}
				disabled={disabled}
				configured={configured}
				value={visit.address}
				onChange={(address, refId) =>
					updatePoint(day.date, index, { address, refId })
				}
			/>
			{firstOccurrence && <ActivityNote activity={visit.activity} />}
		</div>
	);
}

type Preview = ReturnType<typeof preview>;
interface Props
	extends Pick<PointProps, "configured" | "disabled" | "updatePoint"> {
	personal: boolean;
	source?: CrmDay;
	item: Preview;
	issues: ReadonlyMap<string, string>;
	refreshLeg: (leg: Preview["legs"][number], legNumber: number) => void;
	setKm: (id: string, value: string) => void;
}
export function SalesRoute({
	personal,
	source,
	item,
	issues,
	disabled,
	configured,
	updatePoint,
	setKm,
	refreshLeg,
}: Props) {
	const { result, day, legs } = item;
	const issueCount = legs.filter(
		(leg) => issues.has(leg.id) && needsDistanceCheck(leg),
	).length;
	const pointProps = {
		day,
		disabled,
		configured,
		updatePoint,
		canSkip: legs.length > 1,
	};
	function point(
		index: number,
		firstOccurrence: boolean,
		recheck?: () => void,
	) {
		// Luôn xét ô CRM ban đầu để điểm vừa sửa vẫn gõ tiếp được ở cả hai chặng.
		const original = source?.visits[index];
		const editable =
			!personal ||
			(original !== undefined && isMissingLocation(original.address));
		return (
			<CheckInPoint
				{...pointProps}
				index={index}
				disabled={disabled || !editable}
				firstOccurrence={firstOccurrence}
				showSkip={editable && firstOccurrence}
				recheck={recheck}
			/>
		);
	}
	const fees = result
		? fuelLegCosts(
				result.distances.map((km) => ({ km })),
				result.consumptionLiters,
				result.consumptionBaseKm,
				result.fuelPrice,
				result.totalFee,
			)
		: null;
	return (
		<>
			<div className="sales-day">
				<strong>
					{formatDate(day.date)} · {legs.length} chặng
					{item.fuelPrice !== null &&
						" · Giá xăng (đ/lít) " + formatMoney(item.fuelPrice)}
				</strong>
				<span>
					{result
						? result.distanceKm.toLocaleString("vi-VN") +
							" km · " +
							formatMoney(result.totalFee)
						: issueCount
							? `${issueCount} chặng cần kiểm tra`
							: item.status}
				</span>
			</div>
			<SkippedPoints
				day={day}
				disabled={disabled}
				restore={(index) => updatePoint(day.date, index, { skipped: false })}
			/>
			{legs.map((leg, i) => {
				const { value } = leg;
				const issue = needsDistanceCheck(leg) ? issues.get(leg.id) : undefined;
				return (
					<div
						id={legAnchor(leg)}
						tabIndex={issue ? -1 : undefined}
						className="fuel-leg sales-leg"
						key={leg.fromIndex + "-" + leg.toIndex}
					>
						<div className="fuel-leg-step" aria-hidden="true">
							<span>{i + 1}</span>
							{i + 1 < legs.length && <i />}
						</div>
						{point(leg.fromIndex, i === 0)}
						{point(
							leg.toIndex,
							true,
							!personal && leg.kind === "route" && typeof value === "number"
								? () => refreshLeg(leg, i + 1)
								: undefined,
						)}
						<label>
							Km
							<input
								aria-label={`Km chặng ${i + 1} ngày ${formatDate(day.date)}`}
								inputMode="decimal"
								readOnly={personal}
								disabled={disabled || leg.kind === "same"}
								title={issue}
								aria-invalid={!!issue}
								placeholder={issue ? "Lỗi" : ""}
								value={
									leg.input ?? (typeof value === "number" ? String(value) : "")
								}
								onChange={(e) => {
									if (
										!personal &&
										/^(?:\d{1,6}([,.]\d{0,2})?)?$/.test(e.target.value)
									)
										setKm(leg.id, e.target.value);
								}}
							/>
						</label>
						<div className="fuel-leg-fee-field">
							<span>Tiền xăng</span>
							<div className="fuel-leg-fee">
								<strong>{formatLegFee(value, fees?.[i])}</strong>
							</div>
						</div>
					</div>
				);
			})}
		</>
	);
}
