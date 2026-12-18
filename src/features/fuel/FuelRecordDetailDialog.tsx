import { Bike, CarFront, Fuel, Gauge, Pencil, Trash2 } from "lucide-react";
import { fuelLegCosts } from "../../domain/fuel/fuel.draft";
import type { FuelData } from "../../domain/fuel/fuel.repository";
import { formatDate, formatMoney } from "../../shared/lib/format";
import { Alert } from "../../shared/ui/Alert";
import { Dialog } from "../../shared/ui/Dialog";
import { FuelRecordItinerary } from "./FuelRecordItinerary";
import { fuelRouteStops, vehicleLabels } from "./fuelRoute";

const savedVehicleLabel = (
	vehicleType: FuelData["records"][number]["vehicleType"],
) => (vehicleType ? vehicleLabels[vehicleType] : "Chưa ghi nhận");

export function FuelRecordDetailDialog({
	record,
	close,
	edit,
	remove,
}: {
	record: FuelData["records"][number];
	close: () => void;
	edit: () => void;
	remove: () => void;
}) {
	const legs = record.legs ?? [];
	const stops = fuelRouteStops(legs);
	const extraCostTotal = record.extraCosts.reduce(
		(sum, item) => sum + item.amount,
		0,
	);
	const fuelTotal = record.totalFee - extraCostTotal;
	const fees = fuelLegCosts(
		legs,
		record.consumptionLiters,
		record.consumptionBaseKm,
		record.fuelPrice,
		fuelTotal,
	);
	const voided = record.status === "voided";
	return (
		<Dialog
			className="dialog-drawer fuel-record-drawer"
			title="Chi tiết lần tính xăng"
			subtitle={`${record.employeeName ?? "Chưa gán nhân viên"} · ${formatDate(record.periodFrom)}${record.periodFrom === record.periodTo ? "" : ` – ${formatDate(record.periodTo)}`}`}
			onClose={close}
			onConfirm={async () => {}}
			footer={
				<>
					{record.canDelete && (
						<button
							className="button fuel-record-delete"
							type="button"
							onClick={remove}
						>
							<Trash2 size={16} /> Xóa lần tính
						</button>
					)}
					{record.canEdit ? (
						<button className="button primary" type="button" onClick={edit}>
							<Pencil size={16} /> Sửa lần tính
						</button>
					) : (
						<button className="button secondary" type="button" onClick={close}>
							Đóng
						</button>
					)}
				</>
			}
		>
			{voided && (
				<Alert tone="error">
					Đã hủy{record.voidReason && ` · ${record.voidReason}`}
				</Alert>
			)}
			<section className="fuel-record-summary" aria-label="Tổng chi phí">
				<div className="fuel-record-amounts">
					<div>
						<span>Tổng tiền</span>
						<strong>{formatMoney(record.totalFee)}</strong>
					</div>
					<dl>
						<div>
							<dt>Tiền xăng</dt>
							<dd>{formatMoney(fuelTotal)}</dd>
						</div>
						<div>
							<dt>Chi phí khác</dt>
							<dd>{formatMoney(extraCostTotal)}</dd>
						</div>
					</dl>
				</div>
				<div className="fuel-record-specs">
					<span>
						{record.vehicleType === "truck" ? (
							<CarFront size={16} />
						) : (
							record.vehicleType === "motorcycle" && <Bike size={16} />
						)}
						{savedVehicleLabel(record.vehicleType)}
					</span>
					<span>
						<Fuel size={16} />
						Giá xăng (đ/lít) {formatMoney(record.fuelPrice)}
					</span>
					{record.consumptionBaseKm > 0 && (
						<span>
							<Gauge size={16} />
							{formatMoney(record.consumptionLiters)} lít /{" "}
							{formatMoney(record.consumptionBaseKm)} km
						</span>
					)}
				</div>
			</section>
			<FuelRecordItinerary
				stops={stops}
				legs={legs}
				fees={fees}
				distanceKm={record.distanceKm}
				extraCosts={record.extraCosts}
			/>
		</Dialog>
	);
}
