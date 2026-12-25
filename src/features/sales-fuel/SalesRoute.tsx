import { isMissingLocation } from "../../../shared/sales-address.mjs";
import { fuelLegCosts } from "../../domain/fuel/fuel.draft";
import type {
	CrmDay,
	Day,
	preview,
	VisitChange,
} from "../../domain/sales-fuel/sales";
import { formatDate, formatMoney } from "../../shared/lib/format";
import { formatLegFee, pointLabel } from "../fuel/fuelRoute";
import { SkippedPoints } from "./SkippedPoints";
import { VietMapAddress } from "./VietMapAddress";

interface PointProps {
	day: Day;
	index: number;
	disabled: boolean;
	configured: boolean;
	showSkip: boolean;
	canSkip: boolean;
	updatePoint: (date: string, index: number, change: VisitChange) => void;
}

function CheckInPoint({
	day,
	index,
	disabled,
	configured,
	updatePoint,
	showSkip,
	canSkip,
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
		</div>
	);
}

type Preview = ReturnType<typeof preview>;
interface Props
	extends Pick<PointProps, "configured" | "disabled" | "updatePoint"> {
	personal: boolean;
	source?: CrmDay;
	item: Preview;
	setKm: (id: string, value: string) => void;
}
export function SalesRoute({
	personal,
	source,
	item,
	disabled,
	configured,
	updatePoint,
	setKm,
}: Props) {
	const { result, day, legs } = item;
	const pointProps = {
		day,
		disabled,
		configured,
		updatePoint,
		canSkip: legs.length > 1,
	};
	function point(index: number, showSkip: boolean) {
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
				showSkip={editable && showSkip}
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
				return (
					<div
						className="fuel-leg sales-leg"
						key={leg.fromIndex + "-" + leg.toIndex}
					>
						<div className="fuel-leg-step" aria-hidden="true">
							<span>{i + 1}</span>
							{i + 1 < legs.length && <i />}
						</div>
						{point(leg.fromIndex, i === 0)}
						{point(leg.toIndex, true)}
						<label>
							Km
							<input
								aria-label={`Km chặng ${i + 1} ngày ${formatDate(day.date)}`}
								inputMode="decimal"
								readOnly={personal}
								disabled={disabled || leg.kind === "same"}
								title={typeof value === "string" ? value : undefined}
								placeholder={typeof value === "string" ? "Lỗi" : ""}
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
