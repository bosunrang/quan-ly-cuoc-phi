import { Bike, CarFront, Pencil, RefreshCw, Route } from "lucide-react";
import { type VehicleType, vehicleLabels } from "./fuelRoute";

interface Props {
	refreshing?: boolean;
	isAdmin: boolean;
	vehicleType: VehicleType;
	selectVehicleType: (type: VehicleType) => void;
	vehicleProfileLabel: (type: VehicleType) => string;
	setConsumptionEditor?: (type: VehicleType) => void;
	onEditPrice: () => void;
}
export function FuelVehicleHeader({
	refreshing,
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
					<Route />
				</span>
				<strong>Lập tuyến tính xăng</strong>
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
									<Icon />
									<span>
										{label}: {vehicleProfileLabel(type)}
									</span>
								</button>
								{setConsumptionEditor && (
									<button
										className="fuel-consumption-edit"
										disabled={refreshing}
										type="button"
										onClick={() => setConsumptionEditor(type)}
										aria-label={editLabel}
										title={editLabel}
									>
										<Pencil />
									</button>
								)}
							</div>
						);
					})}
				</div>
				{isAdmin && (
					<button
						className="button primary fuel-price-action"
						disabled={refreshing}
						type="button"
						onClick={onEditPrice}
					>
						<RefreshCw />
						Cập nhật giá xăng
					</button>
				)}
			</div>
		</div>
	);
}
