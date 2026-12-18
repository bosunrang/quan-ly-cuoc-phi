import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { useRef } from "react";
import {
	MAX_ROUTE_LEGS,
	newExtraCost,
	newLeg,
} from "../../domain/fuel/fuel.draft";
import type { FuelData } from "../../domain/fuel/fuel.repository";
import { useMobileSearch } from "../../shared/ui/MobileSearchField";
import { MoneyInput } from "../../shared/ui/MoneyInput";
import { LocationInput } from "./FuelLocationInput";
import { formatLegFee, pointLabel } from "./fuelRoute";
import type { useFuelRoute } from "./useFuelRoute";

interface Props {
	route: ReturnType<typeof useFuelRoute>;
	locations: FuelData["locations"];
	fees: number[] | null;
}
export function FuelRouteEditor({ route, locations, fees }: Props) {
	const {
		legs,
		origin,
		employeeId,
		changeOrigin,
		setDestination,
		setLeg,
		removeLeg,
		setLegs,
		estimatingLegId,
		estimateAllLegs,
	} = route;
	const mobile = useMobileSearch();
	const actionsRef = useRef<HTMLDivElement>(null);
	const revealNewRow = () => {
		requestAnimationFrame(() => {
			actionsRef.current?.scrollIntoView?.({ block: "nearest" });
		});
	};
	return (
		<div className="fuel-route">
			{legs.map((leg, index) => {
				const from = index ? legs[index - 1].destination : origin;
				return (
					<div
						className={`fuel-leg${legs.length > 1 ? " fuel-leg-removable" : ""}`}
						key={leg.id}
					>
						<div className="fuel-leg-step" aria-hidden="true">
							<span>{index + 1}</span>
							{index < legs.length - 1 && <i />}
						</div>
						<div className="fuel-route-field">
							Điểm {pointLabel(index)}
							{index === 0 && employeeId ? (
								<LocationInput
									value={origin}
									point="A"
									placeholder="Nhập hoặc chọn điểm xuất phát"
									locations={locations}
									onChange={(value) => changeOrigin(value)}
								/>
							) : mobile ? (
								<span className="fuel-linked-point">
									{from ||
										(index
											? "Điểm đến của chặng trước"
											: "Chọn nhân viên để hiện địa chỉ")}
								</span>
							) : (
								<input
									value={from}
									aria-label={`Điểm ${pointLabel(index)}`}
									readOnly
									title={from}
									placeholder={
										index
											? "Điểm đến của chặng trước"
											: "Chọn nhân viên để hiện địa chỉ"
									}
								/>
							)}
						</div>
						<div className="fuel-route-field">
							Điểm {pointLabel(index + 1)}
							<LocationInput
								value={leg.destination}
								point={pointLabel(index + 1)}
								placeholder="Ví dụ: Bệnh viện A, số nhà, đường, tỉnh/TP"
								locations={locations}
								onChange={(value, allowLegacyRouteMatch, location) =>
									setDestination(index, value, allowLegacyRouteMatch, location)
								}
							/>
						</div>
						<label>
							Km
							<input
								value={leg.km}
								inputMode="decimal"
								onChange={(event) =>
									setLeg(index, {
										km: event.target.value,
										source: event.target.value.trim() ? "Nhập tay" : undefined,
									})
								}
							/>
						</label>
						<div className="fuel-leg-fee-field">
							<span>Tiền xăng</span>
							<div className="fuel-leg-fee">
								<strong>{formatLegFee(leg.km, fees?.[index])}</strong>
							</div>
						</div>
						{legs.length > 1 && (
							<button
								className="row-action is-danger fuel-delete-leg"
								type="button"
								aria-label="Xóa chặng"
								onClick={() => removeLeg(index)}
							>
								<Trash2 size={16} />
							</button>
						)}
						{leg.extraCosts.length > 0 && (
							<div className="fuel-leg-extra-costs">
								{leg.extraCosts.map((item, costIndex) => (
									<div className="fuel-extra-cost" key={item.id}>
										<label>
											{costIndex === 0 ? "Tên chi phí khác" : "Tên chi phí"}
											<input
												value={item.name}
												placeholder="Ví dụ: Tiền ăn, gửi xe, Grab..."
												onChange={(event) =>
													setLeg(index, {
														extraCosts: leg.extraCosts.map((current) =>
															current.id === item.id
																? { ...current, name: event.target.value }
																: current,
														),
													})
												}
											/>
										</label>
										<div className="fuel-extra-cost-field">
											<label htmlFor={`fuel-extra-cost-amount-${item.id}`}>
												Số tiền
											</label>
											<MoneyInput
												id={`fuel-extra-cost-amount-${item.id}`}
												value={item.amount}
												placeholder="Nhập số tiền"
												onValueChange={(amount) =>
													setLeg(index, {
														extraCosts: leg.extraCosts.map((current) =>
															current.id === item.id
																? { ...current, amount }
																: current,
														),
													})
												}
											/>
										</div>
										<button
											className="row-action is-danger"
											type="button"
											aria-label="Xóa chi phí khác"
											onClick={() =>
												setLeg(index, {
													extraCosts: leg.extraCosts.filter(
														(current) => current.id !== item.id,
													),
												})
											}
										>
											<Trash2 size={16} />
										</button>
									</div>
								))}
							</div>
						)}
					</div>
				);
			})}
			<div className="fuel-route-actions" ref={actionsRef}>
				<button
					className="button secondary"
					type="button"
					disabled={legs.length >= MAX_ROUTE_LEGS}
					title={
						legs.length >= MAX_ROUTE_LEGS
							? `Tối đa ${MAX_ROUTE_LEGS} chặng`
							: undefined
					}
					onClick={() => {
						setLegs((rows) => [...rows, newLeg()]);
						revealNewRow();
					}}
				>
					<Plus size={15} />
					Thêm điểm giao
				</button>
				<button
					className="button secondary"
					type="button"
					onClick={() => {
						setLegs((rows) =>
							rows.map((leg, index) =>
								index === rows.length - 1
									? {
											...leg,
											extraCosts: [...leg.extraCosts, newExtraCost()],
										}
									: leg,
							),
						);
						revealNewRow();
					}}
				>
					<Plus size={15} />
					Thêm chi phí khác
				</button>
				<button
					className={`button secondary fuel-update-distance${estimatingLegId === "all" ? " is-loading" : ""}`}
					type="button"
					disabled={!origin.trim() || estimatingLegId !== null}
					onClick={() => void estimateAllLegs()}
				>
					<RefreshCw size={15} />
					Cập nhật km còn thiếu (VietMap)
				</button>
			</div>
		</div>
	);
}
