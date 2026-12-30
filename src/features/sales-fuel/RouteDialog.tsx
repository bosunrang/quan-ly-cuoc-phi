import { Bike, CarFront, Fuel, Gauge, Pencil, Trash2 } from "lucide-react";
import { fuelLegCosts } from "../../domain/fuel/fuel.draft";
import {
	isLegacyRoute,
	regionLabels,
	type Saved,
	savedStops,
} from "../../domain/sales-fuel/sales";
import { formatDate, formatMoney } from "../../shared/lib/format";
import { Dialog } from "../../shared/ui/Dialog";
import { FuelRecordItinerary } from "../fuel/FuelRecordItinerary";
import { vehicleLabels } from "../fuel/fuelRoute";
import { ActivityNote } from "./ActivityNote";
import { SkippedPoints } from "./SkippedPoints";
export function RouteDialog({
	readOnly,
	day,
	close,
	edit,
	remove,
	locked,
}: {
	readOnly?: boolean;
	day: Saved;
	close: () => void;
	edit: () => void;
	remove: () => void;
	locked: boolean;
}) {
	const legs = day.distances.map((km) => ({ km }));
	const stops = savedStops(day).map(
		({ address, time, pointIndex, activity }, index) => ({
			address,
			note: <ActivityNote activity={activity} />,
			time,
			pointIndex,
			nextLeg: index < legs.length ? index : null,
		}),
	);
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
				readOnly ? (
					<button className="button secondary" type="button" onClick={close}>
						Đóng
					</button>
				) : (
					<>
						<button
							type="button"
							className="button fuel-record-delete"
							disabled={locked}
							onClick={remove}
						>
							<Trash2 /> Xóa lộ trình
						</button>
						<button
							type="button"
							className="button primary"
							disabled={locked || day.visits.length < 2}
							onClick={edit}
						>
							<Pencil /> Sửa lộ trình
						</button>
					</>
				)
			}
		>
			<section className="fuel-record-summary" aria-label="Tổng chi phí">
				<div className="fuel-record-amounts">
					<div>
						<span>Tổng tiền xăng</span>
						<strong>{formatMoney(day.totalFee)}</strong>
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
						{day.vehicle === "truck" ? <CarFront /> : <Bike />}
						{vehicleLabels[day.vehicle]}
					</span>
					<span>
						<Fuel />
						Giá xăng (đ/lít) {formatMoney(day.fuelPrice)}
					</span>
					<span>
						<Gauge />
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
