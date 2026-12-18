import { Bike, CarFront, Fuel, Gauge, Pencil, Trash2 } from "lucide-react";
import { fuelLegCosts } from "../../domain/fuel/fuel.draft";
import { formatDate, formatMoney } from "../../shared/lib/format";
import { Dialog } from "../../shared/ui/Dialog";
import { FuelRecordItinerary } from "../fuel/FuelRecordItinerary";
import { vehicleLabels } from "../fuel/fuelRoute";
import { SkippedPoints } from "./SkippedPoints";
import { isLegacyRoute, regionLabels, type Saved, savedStops } from "./sales";
export function RouteDialog({
	day,
	close,
	edit,
	remove,
	locked,
}: {
	day: Saved;
	close: () => void;
	edit: () => void;
	remove: () => void;
	locked: boolean;
}) {
	const legs = day.distances.map((km) => ({ km }));
	const stops = savedStops(day).map(({ address, time, pointIndex }, index) => ({
		address,
		time,
		pointIndex,
		nextLeg: index < legs.length ? index : null,
	}));
	const fees = fuelLegCosts(
		legs,
		day.consumptionLiters,
		day.consumptionBaseKm,
		day.fuelPrice,
		day.totalFee,
	);
	return (
		<Dialog
			className="dialog-drawer fuel-record-drawer"
			title="Chi tiết lần tính xăng"
			subtitle={`${day.name} · ${day.code} · ${formatDate(day.date)}${isLegacyRoute(day) ? " · Bản cũ" : ""}`}
			onClose={close}
			onConfirm={async () => close()}
			footer={
				<>
					<button
						type="button"
						className="button fuel-record-delete"
						disabled={locked}
						onClick={remove}
					>
						<Trash2 size={16} /> Xóa lộ trình
					</button>
					<button
						type="button"
						className="button primary"
						disabled={locked || day.visits.length < 2}
						onClick={edit}
					>
						<Pencil size={16} /> Sửa lộ trình
					</button>
				</>
			}
		>
			<section className="fuel-record-summary" aria-label="Tổng chi phí">
				<div className="fuel-record-amounts">
					<div>
						<span>Tổng tiền xăng</span>
						<strong>{formatMoney(day.totalFee)} đ</strong>
					</div>
					<dl>
						<div>
							<dt>Điểm check-in</dt>
							<dd>
								{day.visits.some((v) => v.skipped) ? stops.length + "/" : ""}
								{day.visits.length}
							</dd>
						</div>
						<div>
							<dt>Giá áp dụng</dt>
							<dd>
								{day.region === null
									? "Giá cũ"
									: "E10 " + regionLabels[day.region ?? "region1"]}
							</dd>
						</div>
					</dl>
				</div>
				<div className="fuel-record-specs">
					<span>
						{day.vehicle === "truck" ? (
							<CarFront size={16} />
						) : (
							<Bike size={16} />
						)}
						{vehicleLabels[day.vehicle]}
					</span>
					<span>
						<Fuel size={16} />
						Giá xăng (đ/lít) {formatMoney(day.fuelPrice)}
					</span>
					<span>
						<Gauge size={16} />
						{formatMoney(day.consumptionLiters)} lít /{" "}
						{formatMoney(day.consumptionBaseKm)} km
					</span>
				</div>
			</section>
			<SkippedPoints day={day} />
			<FuelRecordItinerary
				stops={stops}
				legs={legs}
				fees={fees}
				distanceKm={day.distanceKm}
			/>
		</Dialog>
	);
}
