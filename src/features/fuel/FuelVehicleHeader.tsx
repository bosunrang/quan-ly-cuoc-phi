import { Bike, CarFront, Pencil, RefreshCw, Route } from "lucide-react";
import { type VehicleType, vehicleLabels } from "./fuelRoute";

interface Props {
	isAdmin: boolean;
	vehicleType: VehicleType;
	selectVehicleType: (type: VehicleType) => void;
	vehicleProfileLabel: (type: VehicleType) => string;
	setConsumptionEditor: (type: VehicleType) => void;
	onEditPrice: () => void;
}
export function FuelVehicleHeader({
	isAdmin,
	vehicleType,
	selectVehicleType,
	vehicleProfileLabel,
	setConsumptionEditor,
	onEditPrice,
}: Props) {
	return (
		<div className="fuel-section-head">
			<div className="fuel-section-title">
				<span className="fuel-section-icon">
					<Route size={17} />
				</span>
				<div>
					<strong>Lập tuyến tính xăng</strong>
					<span>Nhập theo thứ tự A → B → C.</span>
				</div>
			</div>
			<div className="fuel-calculator-tools">
				<div className="fuel-vehicle-actions">
					{(["motorcycle", "truck"] as const).map((type) => {
						const Icon = type === "motorcycle" ? Bike : CarFront;
						const label = vehicleLabels[type];
						const editLabel = "Thiết lập định mức " + label.toLowerCase();
						return (
							<div
								key={type}
								className={`fuel-vehicle-option ${vehicleType === type ? "is-active" : ""}`}
							>
								<button
									className="button secondary fuel-consumption-action"
									type="button"
									onClick={() => selectVehicleType(type)}
									aria-pressed={vehicleType === type}
								>
									<Icon size={17} />
									<span>
										{label} · {vehicleProfileLabel(type)}
									</span>
								</button>
								<button
									className="fuel-consumption-edit"
									type="button"
									onClick={() => setConsumptionEditor(type)}
									aria-label={editLabel}
									title={editLabel}
								>
									<Pencil size={15} />
								</button>
							</div>
						);
					})}
				</div>
				{isAdmin && (
					<button
						className="button primary fuel-price-action"
						type="button"
						onClick={onEditPrice}
					>
						<RefreshCw size={15} />
						Cập nhật giá xăng
					</button>
				)}
			</div>
		</div>
	);
}
