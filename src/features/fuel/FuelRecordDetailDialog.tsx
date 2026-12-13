import {
	ArrowDown,
	Bike,
	CarFront,
	Fuel,
	Gauge,
	Pencil,
	Route,
	Trash2,
} from "lucide-react";
import { fuelLegCosts } from "../../domain/fuel/fuel.draft";
import type { FuelData } from "../../domain/fuel/fuel.repository";
import { formatDate, formatMoney } from "../../shared/lib/format";
import { Alert } from "../../shared/ui/Alert";
import { Dialog } from "../../shared/ui/Dialog";
import { fuelRouteStops, pointLabel, vehicleLabels } from "./fuelRoute";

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
	const extraCostsForLeg = (legIndex: number) =>
		record.extraCosts.filter((item) => (item.legIndex ?? 0) === legIndex);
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
						<strong>{formatMoney(record.totalFee)} đ</strong>
					</div>
					<dl>
						<div>
							<dt>Tiền xăng</dt>
							<dd>{formatMoney(fuelTotal)} đ</dd>
						</div>
						<div>
							<dt>Chi phí khác</dt>
							<dd>{formatMoney(extraCostTotal)} đ</dd>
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
						Giá xăng {formatMoney(record.fuelPrice)} đ/lít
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
			<section className="fuel-record-itinerary">
				<header>
					<h4>
						<Route size={17} /> Lộ trình{" "}
						{legs.length > 0 && <span>· {legs.length} chặng</span>}
					</h4>
					<strong>{formatMoney(record.distanceKm)} km</strong>
				</header>
				{stops.length ? (
					<ol className="fuel-record-route">
						{stops.map(({ address, nextLeg }, index) => {
							const marker = pointLabel(index);
							const split = address.indexOf(",");
							const leg = nextLeg === null ? null : legs[nextLeg];
							return (
								<li key={marker} className={leg ? "has-leg" : ""}>
									<span className="fuel-record-marker">{marker}</span>
									<div className="fuel-record-place">
										<strong>
											{split > 0 ? address.slice(0, split) : address}
										</strong>
										{split > 0 && (
											<span>{address.slice(split + 1).trim()}</span>
										)}
									</div>
									{leg && nextLeg !== null && (
										<div className="fuel-record-leg">
											<div className="fuel-record-distance">
												<ArrowDown size={14} /> {formatMoney(leg.km)} km
											</div>
											<dl>
												<div>
													<dt>Tiền xăng</dt>
													<dd>{formatMoney(fees[nextLeg])} đ</dd>
												</div>
												{extraCostsForLeg(nextLeg).map((item, costIndex) => (
													// biome-ignore lint/suspicious/noArrayIndexKey: Các khoản chi của chặng đã lưu chỉ hiển thị theo thứ tự ghi nhận.
													<div key={costIndex}>
														<dt>{item.name}</dt>
														<dd>{formatMoney(item.amount)} đ</dd>
													</div>
												))}
											</dl>
										</div>
									)}
								</li>
							);
						})}
					</ol>
				) : (
					<p>Chưa lưu chi tiết lộ trình</p>
				)}
			</section>
		</Dialog>
	);
}
