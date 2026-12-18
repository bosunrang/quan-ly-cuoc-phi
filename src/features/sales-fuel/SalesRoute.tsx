import { fuelLegCosts } from "../../domain/fuel/fuel.draft";
import { formatDate, formatMoney } from "../../shared/lib/format";
import { formatLegFee, pointLabel } from "../fuel/fuelRoute";
import { SkippedPoints } from "./SkippedPoints";
import type { Day, preview, VisitChange } from "./sales";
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
	item: Preview;
	setKm: (id: string, value: string) => void;
}
export function SalesRoute({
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
						" · " + formatMoney(item.fuelPrice) + " đ/lít"}
				</strong>
				<span>
					{result
						? result.distanceKm.toLocaleString("vi-VN") +
							" km · " +
							formatMoney(result.totalFee) +
							" đ"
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
						<CheckInPoint
							{...pointProps}
							index={leg.fromIndex}
							showSkip={i === 0}
						/>
						<CheckInPoint {...pointProps} index={leg.toIndex} showSkip />
						<label>
							Km
							<input
								aria-label={`Km chặng ${i + 1} ngày ${formatDate(day.date)}`}
								inputMode="decimal"
								disabled={disabled || leg.kind === "same"}
								title={typeof value === "string" ? value : undefined}
								placeholder={typeof value === "string" ? "Lỗi" : ""}
								value={
									leg.input ?? (typeof value === "number" ? String(value) : "")
								}
								onChange={(e) => {
									if (/^(?:\d{1,6}([,.]\d{0,2})?)?$/.test(e.target.value))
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
