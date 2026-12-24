import { storedFuelPrice } from "../../domain/fuel/fuel.draft";
import {
	type Day,
	regionLabels,
	type SalesRegion,
	type Settings,
} from "../../domain/sales-fuel/sales";
import { formatMoney } from "../../shared/lib/format";
import { DateInput } from "../../shared/ui/DateInput/DateInput";
import { Field } from "../../shared/ui/Field";
import { SalesEmployeePicker } from "./SalesEmployeePicker";
import type { SalesFuelSelection } from "./useSalesFuel";

interface Props {
	selection: SalesFuelSelection;
	settings: Settings;
	pending: Day[];
	locked: boolean;
}
export function SalesFuelFields({
	selection,
	settings,
	pending,
	locked,
}: Props) {
	const {
		selectedCode,
		selectedFrom,
		selectedTo,
		region,
		editing,
		busy,
		changeCode,
		changePeriod,
		changeRegion,
	} = selection;
	function regionPriceLabel(choice: SalesRegion) {
		const prices = settings.prices;
		const dailyPrices = new Set(
			pending.map((day) => storedFuelPrice(prices, day.date, choice)),
		);
		if (dailyPrices.size > 1) return "Theo ngày";
		const price = dailyPrices.size
			? [...dailyPrices][0]
			: selectedTo
				? storedFuelPrice(prices, selectedTo, choice)
				: null;
		return price === null ? "Chưa có giá" : formatMoney(price);
	}
	const members = settings.members ?? [];

	return (
		<div className="fuel-settings">
			<div className="fuel-settings-group">
				<div className="fuel-period-fields">
					<Field label="Nhân viên">
						{(id) => (
							<SalesEmployeePicker
								id={id}
								members={members}
								code={selectedCode}
								fallbackName={editing?.name}
								disabled={
									selection.personal || busy || !!editing || !members.length
								}
								onChange={changeCode}
							/>
						)}
					</Field>
					<div className="fuel-date-field">
						Từ ngày
						<DateInput
							ariaLabel="Từ ngày"
							disabled={busy || !!editing}
							value={selectedFrom}
							onChange={(value) =>
								changePeriod({ from: value, to: selectedTo })
							}
						/>
					</div>
					<div className="fuel-date-field">
						Đến ngày
						<DateInput
							ariaLabel="Đến ngày"
							disabled={busy || !!editing}
							value={selectedTo}
							onChange={(value) =>
								changePeriod({ from: selectedFrom, to: value })
							}
						/>
					</div>
					<label className="fuel-price-field">
						Giá xăng E10 (đ/lít)
						<select
							disabled={locked}
							value={region}
							onChange={(e) =>
								changeRegion(
									e.target.value === "region2" ? "region2" : "region1",
								)
							}
						>
							{(["region1", "region2"] as const).map((choice) => (
								<option key={choice} value={choice}>
									{regionLabels[choice]} · {regionPriceLabel(choice)}
								</option>
							))}
						</select>
					</label>
				</div>
			</div>
		</div>
	);
}
