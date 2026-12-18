import { useState } from "react";
import {
	DEFAULT_FUEL_TYPE,
	DEFAULT_REGION,
	decimal,
	E5_FUEL_TYPE,
} from "../../domain/fuel/fuel.draft";
import {
	type FuelPrice,
	fuelRepository,
} from "../../domain/fuel/fuel.repository";
import { formatDate, formatMoney } from "../../shared/lib/format";
import { parsePastedMoney } from "../../shared/lib/money";
import { Alert } from "../../shared/ui/Alert";
import { DateInput } from "../../shared/ui/DateInput/DateInput";
import { Dialog } from "../../shared/ui/Dialog";
import { type VehicleType, vehicleLabels } from "./fuelRoute";

type OnlineFuelPrice = {
	name: string;
	priceDate: string;
	region1: number;
	region2: number;
	source: string;
};
type ConsumptionProfile = { consumption: string; baseKm: string };
export function ConsumptionDialog({
	vehicleType,
	shared,
	profile,
	close,
	saved,
}: {
	vehicleType: VehicleType;
	shared: boolean;
	profile: ConsumptionProfile;
	close: () => void;
	saved: (consumption: string, baseKm: string) => Promise<void>;
}) {
	const [consumption, setConsumption] = useState(profile.consumption);
	const [baseKm, setBaseKm] = useState(profile.baseKm);
	return (
		<Dialog
			className="fuel-consumption-dialog"
			title={`Định mức ${vehicleLabels[vehicleType]}`}
			subtitle={
				shared
					? "Thiết lập mức tiêu hao mặc định cho loại xe này."
					: "Tự nhập mức tiêu hao dùng để tính xăng cho bạn."
			}
			onClose={close}
			confirmLabel="Lưu định mức"
			onConfirm={async () => {
				if (decimal(consumption) <= 0 || decimal(baseKm) <= 0)
					throw new Error("Mức tiêu hao và định mức km phải lớn hơn 0.");
				await saved(consumption, baseKm);
			}}
		>
			<div className="fuel-consumption-fields">
				<label>
					Mức tiêu hao (lít)
					<input
						value={consumption}
						inputMode="decimal"
						autoFocus
						onChange={(event) => setConsumption(event.target.value)}
					/>
				</label>
				<label>
					Định mức quãng đường (km)
					<input
						value={baseKm}
						inputMode="decimal"
						onChange={(event) => setBaseKm(event.target.value)}
					/>
				</label>
			</div>
		</Dialog>
	);
}
export function PriceDialog({
	defaultRegion = DEFAULT_REGION,
	defaultDate,
	defaultPrice,
	prices,
	fuelTypes,
	close,
	saved,
}: {
	defaultRegion?: FuelPrice["region"];
	defaultDate: string;
	defaultPrice: string;
	prices: FuelPrice[];
	fuelTypes: string[];
	close: () => void;
	saved: (price: FuelPrice) => Promise<void>;
}) {
	const [date, setDate] = useState(defaultDate),
		[price, setPrice] = useState(defaultPrice),
		[fuelType, setFuelType] = useState(DEFAULT_FUEL_TYPE),
		[region, setRegion] = useState<FuelPrice["region"]>(defaultRegion),
		[source, setSource] = useState("Nhập tay"),
		[online, setOnline] = useState<OnlineFuelPrice[]>([]),
		[onlineError, setOnlineError] = useState<string | null>(null),
		[onlineLoading, setOnlineLoading] = useState(false);
	const fillStoredPrice = (
		nextDate: string,
		nextRegion: FuelPrice["region"],
		nextFuelType = fuelType,
	) => {
		const stored = prices.find(
			(item) =>
				item.fuelType === nextFuelType &&
				item.region === nextRegion &&
				item.effectiveDate <= nextDate,
		);
		setPrice(stored ? formatMoney(stored.price) : "");
		setSource(stored?.effectiveDate === nextDate ? stored.source : "Nhập tay");
	};
	const selectDate = (nextDate: string) => {
		setDate(nextDate);
		fillStoredPrice(nextDate, region);
	};
	const selectRegion = (nextRegion: FuelPrice["region"]) => {
		setRegion(nextRegion);
		fillStoredPrice(date, nextRegion);
	};
	const selectFuelType = (nextFuelType: string) => {
		setFuelType(nextFuelType);
		fillStoredPrice(date, region, nextFuelType);
	};
	const selectOnlinePrice = (
		item: OnlineFuelPrice,
		nextRegion: FuelPrice["region"],
	) => {
		setFuelType(item.name.includes("E5") ? E5_FUEL_TYPE : DEFAULT_FUEL_TYPE);
		setDate(item.priceDate);
		setRegion(nextRegion);
		setPrice(formatMoney(item[nextRegion]));
		setSource(item.source);
	};
	const onlineChoices = online.filter((item) =>
		fuelTypes.length === 1 && fuelTypes[0] === DEFAULT_FUEL_TYPE
			? item.name === "Xăng E10 RON 95-III"
			: item.name.includes("E10") || item.name.includes("E5"),
	);
	return (
		<Dialog
			className="fuel-price-dialog"
			title="Cập nhật giá xăng"
			subtitle="Chọn ngày và khu vực để xem hoặc cập nhật mốc giá."
			onClose={close}
			confirmLabel="Lưu mốc giá"
			confirmDisabled={onlineLoading}
			onConfirm={async () => {
				const amount = Number(price.replace(/\D/g, ""));
				if (!Number.isSafeInteger(amount) || amount <= 0)
					throw new Error("Giá xăng phải là số nguyên lớn hơn 0.");
				const savedPrice = await fuelRepository.savePrice({
					effectiveDate: date,
					fuelType,
					region,
					price: amount,
					source,
				});
				await saved(savedPrice);
			}}
		>
			<div className="fuel-price-fields">
				<div className="fuel-date-field">
					Ngày hiệu lực
					<DateInput
						value={date}
						ariaLabel="Ngày hiệu lực"
						onChange={selectDate}
					/>
				</div>
				<label>
					Loại xăng
					<select
						value={fuelType}
						onChange={(event) => selectFuelType(event.target.value)}
					>
						{fuelTypes.map((item) => (
							<option key={item} value={item}>
								{item}
							</option>
						))}
					</select>
				</label>
				<label>
					Khu vực
					<select
						value={region}
						onChange={(event) =>
							selectRegion(event.target.value as FuelPrice["region"])
						}
					>
						<option value="region1">Vùng 1</option>
						<option value="region2">Vùng 2</option>
					</select>
				</label>
				<label>
					Giá
					<input
						value={price}
						inputMode="numeric"
						onChange={(event) => {
							const digits = event.target.value.replace(/\D/g, "");
							setSource("Nhập tay");
							setPrice(digits ? formatMoney(Number(digits)) : "");
						}}
						onPaste={(event) => {
							const pasted = parsePastedMoney(
								event.clipboardData.getData("text"),
							);
							if (pasted === null) return;
							event.preventDefault();
							setSource("Nhập tay");
							setPrice(formatMoney(pasted));
						}}
					/>
				</label>
				<label>
					Nguồn
					<input
						value={source}
						onChange={(event) => setSource(event.target.value)}
					/>
				</label>
			</div>
			<button
				className="button secondary"
				type="button"
				disabled={onlineLoading}
				onClick={async () => {
					setOnlineError(null);
					setOnline([]);
					setOnlineLoading(true);
					try {
						const next = await fuelRepository.online();
						if (!next.priceDate)
							throw new Error("Bảng giá online thiếu ngày hiệu lực.");
						setOnline(
							next.items.map((item) => ({
								...item,
								source: next.source,
								priceDate: next.priceDate,
							})),
						);
					} catch (cause) {
						setOnlineError(
							cause instanceof Error
								? cause.message
								: "Không lấy được giá xăng online.",
						);
					} finally {
						setOnlineLoading(false);
					}
				}}
			>
				{onlineLoading ? "Đang lấy giá…" : "Lấy giá online"}
			</button>
			{onlineError && <Alert tone="error">{onlineError}</Alert>}
			{onlineChoices.length > 0 && (
				<div className="fuel-online-choices">
					{onlineChoices.map((item) => (
						<div className="fuel-online-group" key={item.name}>
							<strong>
								{item.name} · {formatDate(item.priceDate)}
							</strong>
							<button
								className="fuel-online-choice"
								type="button"
								onClick={() => selectOnlinePrice(item, "region1")}
							>
								Vùng 1: {formatMoney(item.region1)}
							</button>
							<button
								className="fuel-online-choice"
								type="button"
								onClick={() => selectOnlinePrice(item, "region2")}
							>
								Vùng 2: {formatMoney(item.region2)}
							</button>
						</div>
					))}
				</div>
			)}
		</Dialog>
	);
}
