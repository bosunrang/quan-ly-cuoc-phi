import { useEffect, useMemo, useRef, useState } from "react";
import {
	DEFAULT_FUEL_TYPE,
	DEFAULT_REGION,
	decimal,
	E5_FUEL_TYPE,
	type FuelRecord,
	fuelCost,
	fuelLegCosts,
	storedFuelPrice,
} from "../../domain/fuel/fuel.draft";
import {
	type FuelData,
	fuelRepository,
} from "../../domain/fuel/fuel.repository";
import { refreshOnConflict } from "../../shared/api/refreshOnConflict";
import { formatMoney, todayIso } from "../../shared/lib/format";
import { Alert } from "../../shared/ui/Alert";
import { DateInput } from "../../shared/ui/DateInput/DateInput";
import { LoadingState } from "../../shared/ui/Panel";
import type { CurrentUser } from "../../types";
import { ConsumptionDialog, PriceDialog } from "./FuelDialogs";
import { FuelHistoryPanel } from "./FuelHistoryPanel";
import { FuelRouteEditor } from "./FuelRouteEditor";
import { FuelVehicleHeader } from "./FuelVehicleHeader";
import { hasDistance, type VehicleType } from "./fuelRoute";
import { useFuelData } from "./useFuelData";
import { useFuelRoute } from "./useFuelRoute";

const VEHICLE_TYPE_DRAFT_KEY = "fuel-vehicle-type";
const PERIOD_FROM_DRAFT_KEY = "fuel-period-from";
const PERIOD_TO_DRAFT_KEY = "fuel-period-to";
const savedVehicleType = (): VehicleType =>
	localStorage.getItem(VEHICLE_TYPE_DRAFT_KEY) === "truck"
		? "truck"
		: "motorcycle";
const savedDateDraft = (key: string) => {
	const value = localStorage.getItem(key) ?? "";
	return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : todayIso();
};
export function FuelPage({ user }: { user?: CurrentUser }) {
	const {
		data,
		refreshing,
		error,
		setError,
		load,
		loadHistory,
		history,
		updateProfiles,
	} = useFuelData(user);
	const [priceEditor, setPriceEditor] = useState(false),
		[consumptionEditor, setConsumptionEditor] = useState<VehicleType | null>(
			null,
		),
		[editingRecord, setEditingRecord] = useState<FuelRecord | null>(null),
		[periodFrom, setPeriodFrom] = useState(() =>
			savedDateDraft(PERIOD_FROM_DRAFT_KEY),
		),
		[periodTo, setPeriodTo] = useState(() =>
			savedDateDraft(PERIOD_TO_DRAFT_KEY),
		),
		[priceMode, setPriceMode] = useState<"auto" | "company" | "saved">("auto"),
		[vehicleType, setVehicleType] = useState<VehicleType>(() =>
			savedVehicleType(),
		),
		[consumption, setConsumption] = useState(() =>
			String(data?.consumptionProfiles[vehicleType].consumptionLiters ?? 1),
		),
		[baseKm, setBaseKm] = useState(() =>
			String(data?.consumptionProfiles[vehicleType].consumptionBaseKm ?? 40),
		),
		[saving, setSaving] = useState(false);
	const route = useFuelRoute(data, editingRecord, setError);
	const { employeeId, changeEmployee, origin, legs, resetRoute, restoreRoute } =
		route;
	const { routeLegs, incompleteRouteLeg, totalKm, extraCostTotal } =
		route.summary;
	const hasKm = legs.some((leg) => hasDistance(leg.km)) && hasDistance(totalKm);
	const [draftProfiles, setDraftProfiles] = useState<
		Partial<FuelData["consumptionProfiles"]>
	>({});
	const consumptionProfiles = useMemo(() => {
		const profiles = data?.consumptionProfiles ?? {
			motorcycle: { consumptionLiters: 1, consumptionBaseKm: 40 },
			truck: { consumptionLiters: 7.5, consumptionBaseKm: 100 },
		};
		return data?.isAdmin ? profiles : { ...profiles, ...draftProfiles };
	}, [data?.consumptionProfiles, data?.isAdmin, draftProfiles]);
	const savingRef = useRef(false);
	// Chỉ áp định mức khi định mức thật sự đổi (lần tải đầu, Admin sửa định mức,
	// đổi phương tiện). Mỗi lần chuyển trang lịch sử đều tải lại dữ liệu nên không
	// được ghi đè số người dùng đang nhập, và không bao giờ ghi đè định mức đã chốt
	// của bản ghi đang được sửa.
	const appliedProfileKey = useRef("");
	useEffect(() => {
		const profile = consumptionProfiles[vehicleType];
		if (!data || editingRecord) return;
		const key = `${vehicleType}:${profile.consumptionLiters}:${profile.consumptionBaseKm}`;
		if (appliedProfileKey.current === key) return;
		appliedProfileKey.current = key;
		setConsumption(String(profile.consumptionLiters));
		setBaseKm(String(profile.consumptionBaseKm));
	}, [consumptionProfiles, data, editingRecord, vehicleType]);
	const autoPrice = storedFuelPrice(data?.prices ?? [], periodTo);
	// Giữ giá đã chốt khi chỉ sửa lộ trình của lượt cũ.
	const savedPrice =
		priceMode === "saved" &&
		editingRecord &&
		editingRecord.fuelPrice !== autoPrice
			? editingRecord.fuelPrice
			: null;
	const appliedPrice = priceMode === "company" ? 0 : (savedPrice ?? autoPrice);
	const consumptionLiters = decimal(consumption);
	const consumptionBaseKm = decimal(baseKm);
	const fuelTotal = fuelCost(
		totalKm,
		consumptionLiters,
		consumptionBaseKm,
		appliedPrice ?? 0,
	);
	const fees = fuelLegCosts(
		routeLegs,
		consumptionLiters,
		consumptionBaseKm,
		appliedPrice ?? 0,
		fuelTotal,
	);
	const total = fuelTotal + extraCostTotal;
	const vehicleProfileLabel = (nextVehicleType: VehicleType) => {
		if (nextVehicleType === vehicleType) return `${consumption}L / ${baseKm}km`;
		const profile = consumptionProfiles[nextVehicleType];
		return profile.consumptionLiters
			? `${profile.consumptionLiters}L / ${profile.consumptionBaseKm || "—"}km`
			: "Chưa thiết lập";
	};
	const selectVehicleType = (nextVehicleType: VehicleType) => {
		if (nextVehicleType === vehicleType) return;
		const profile = consumptionProfiles[nextVehicleType];
		localStorage.setItem(VEHICLE_TYPE_DRAFT_KEY, nextVehicleType);
		setVehicleType(nextVehicleType);
		setConsumption(String(profile.consumptionLiters));
		setBaseKm(String(profile.consumptionBaseKm));
	};
	const setSavedPeriodFrom = (value: string) => {
		setPeriodFrom(value);
		localStorage.setItem(PERIOD_FROM_DRAFT_KEY, value);
	};
	const setSavedPeriodTo = (value: string) => {
		setPeriodTo(value);
		localStorage.setItem(PERIOD_TO_DRAFT_KEY, value);
		if (value !== periodTo && priceMode === "saved") setPriceMode("auto");
	};
	const resetRecordForm = () => {
		// Thoát chế độ sửa thì quay lại định mức hiện hành.
		appliedProfileKey.current = "";
		setEditingRecord(null);
		setPriceMode("auto");
		resetRoute();
	};
	const editRecord = (record: FuelRecord) => {
		setEditingRecord(record);
		restoreRoute(record);
		setSavedPeriodFrom(record.periodFrom);
		setSavedPeriodTo(record.periodTo);
		setPriceMode(record.fuelPrice === 0 ? "company" : "saved");
		if (record.vehicleType) setVehicleType(record.vehicleType);
		setConsumption(String(record.consumptionLiters));
		setBaseKm(String(record.consumptionBaseKm));
		setError(null);
	};
	const submit = async () => {
		// Khóa ngay khi bấm: bấm đúp hoặc mạng chậm không được tạo hai bản ghi.
		if (savingRef.current) return;
		savingRef.current = true;
		setSaving(true);
		try {
			await save();
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : "Không lưu được tính xăng.",
			);
		} finally {
			savingRef.current = false;
			setSaving(false);
		}
	};
	const save = async () => {
		if (!employeeId) throw new Error("Vui lòng chọn nhân viên.");
		if (appliedPrice === null)
			throw new Error("Chưa có giá xăng cho ngày đã chọn.");
		if (!origin.trim()) throw new Error("Vui lòng nhập điểm xuất phát.");
		if (!totalKm) throw new Error("Vui lòng nhập quãng đường.");
		if (incompleteRouteLeg)
			throw new Error("Mỗi chặng cần có điểm đi, điểm đến và số km lớn hơn 0.");
		const extraCosts = legs.flatMap((leg, legIndex) =>
			leg.extraCosts.map(({ name, amount }) => ({ name, amount, legIndex })),
		);
		if (extraCosts.some((item) => !item.name.trim() || item.amount <= 0))
			throw new Error("Mỗi chi phí khác cần có tên và số tiền lớn hơn 0.");
		const input = {
			periodFrom,
			periodTo,
			employeeId,
			consumptionLiters,
			consumptionBaseKm,
			vehicleType,
			fuelType: DEFAULT_FUEL_TYPE,
			region: DEFAULT_REGION,
			fuelPrice: appliedPrice,
			legs: routeLegs,
			extraCosts,
		};
		if (editingRecord)
			await refreshOnConflict(
				() => fuelRepository.updateRecord(editingRecord, input),
				loadHistory,
			);
		else await fuelRepository.saveRecord(input);
		resetRecordForm();
		await load();
	};
	if (!data)
		return error ? <Alert tone="error">{error}</Alert> : <LoadingState />;
	return (
		<>
			{error && <Alert tone="error">{error}</Alert>}
			<div className="fuel-layout" aria-busy={refreshing}>
				<section className="panel fuel-calculator">
					<FuelVehicleHeader
						refreshing={refreshing}
						isAdmin={data.isAdmin}
						vehicleType={vehicleType}
						selectVehicleType={selectVehicleType}
						vehicleProfileLabel={vehicleProfileLabel}
						setConsumptionEditor={setConsumptionEditor}
						onEditPrice={() => setPriceEditor(true)}
					/>
					<div className="fuel-calculator-body">
						<div className="fuel-settings">
							<div className="fuel-settings-group">
								<div className="fuel-period-fields">
									<label>
										Nhân viên
										<select
											value={employeeId}
											disabled={!data.isAdmin || !data.employees.length}
											onChange={(event) => changeEmployee(event.target.value)}
										>
											{!data.employees.length ? (
												<option value="">Chưa có nhân viên giao hàng</option>
											) : (
												data.isAdmin && <option value="">Chọn nhân viên</option>
											)}
											{data.employees.map((employee) => (
												<option key={employee.id} value={employee.id}>
													{employee.name}
												</option>
											))}
										</select>
									</label>
									<div className="fuel-date-field">
										Từ ngày
										<DateInput
											value={periodFrom}
											ariaLabel="Từ ngày"
											onChange={setSavedPeriodFrom}
										/>
									</div>
									<div className="fuel-date-field">
										Đến ngày
										<DateInput
											value={periodTo}
											ariaLabel="Đến ngày"
											onChange={setSavedPeriodTo}
										/>
									</div>
									<label className="fuel-price-field">
										Giá xăng (đ/lít)
										<select
											value={
												priceMode === "saved" && savedPrice === null
													? "auto"
													: priceMode
											}
											onChange={(event) =>
												setPriceMode(
													event.target.value === "company" ? "company" : "auto",
												)
											}
										>
											{savedPrice !== null && (
												<option value="saved" hidden disabled>
													Đã lưu · {formatMoney(savedPrice)}
												</option>
											)}
											<option value="auto">
												Tự động:{" "}
												{autoPrice === null
													? "Chưa có giá"
													: formatMoney(autoPrice)}
											</option>
											<option value="company">Xe công ty: 0</option>
										</select>
									</label>
								</div>
							</div>
						</div>
						<FuelRouteEditor
							route={route}
							locations={data.locations}
							fees={appliedPrice === null ? null : fees}
						/>
					</div>
					<div className="fuel-calculator-footer">
						<div className="fuel-footer-metric">
							<span>Tổng quãng đường</span>
							<strong>
								{hasKm ? `${totalKm.toLocaleString("vi-VN")} km` : "—"}
							</strong>
						</div>
						<div className="fuel-footer-metric is-total">
							<span>{extraCostTotal ? "Tiền xăng" : "Tổng tiền xăng"}</span>
							<strong>
								{hasKm && appliedPrice !== null ? formatMoney(fuelTotal) : "—"}
							</strong>
						</div>
						{extraCostTotal > 0 && (
							<>
								<div className="fuel-footer-metric">
									<span>Chi phí khác</span>
									<strong>{formatMoney(extraCostTotal)}</strong>
								</div>
								<div className="fuel-footer-metric is-total">
									<span>Tổng chi phí</span>
									<strong>
										{appliedPrice === null ? "—" : formatMoney(total)}
									</strong>
								</div>
							</>
						)}
						{editingRecord && (
							<button
								className="button secondary"
								type="button"
								onClick={resetRecordForm}
							>
								Hủy sửa
							</button>
						)}
						<button
							className="button primary"
							type="button"
							disabled={
								refreshing ||
								(priceMode === "auto" && data.priceSyncPending) ||
								saving ||
								appliedPrice === null ||
								!totalKm ||
								Boolean(incompleteRouteLeg)
							}
							onClick={() => void submit()}
						>
							{saving
								? "Đang lưu…"
								: editingRecord
									? "Cập nhật tính xăng"
									: "Lưu tính xăng"}
						</button>
					</div>
				</section>
				<FuelHistoryPanel
					refreshing={refreshing}
					data={data}
					history={history}
					editRecord={editRecord}
					loadHistory={loadHistory}
				/>
			</div>
			{priceEditor && (
				<PriceDialog
					defaultDate={periodTo}
					defaultPrice={autoPrice === null ? "" : formatMoney(autoPrice)}
					prices={data.prices}
					fuelTypes={[DEFAULT_FUEL_TYPE, E5_FUEL_TYPE]}
					close={() => setPriceEditor(false)}
					saved={async () => {
						setPriceEditor(false);
						await load();
					}}
				/>
			)}
			{consumptionEditor && (
				<ConsumptionDialog
					vehicleType={consumptionEditor}
					shared={data.isAdmin}
					profile={{
						consumption: String(
							consumptionEditor === vehicleType
								? consumption
								: consumptionProfiles[consumptionEditor].consumptionLiters,
						),
						baseKm: String(
							consumptionEditor === vehicleType
								? baseKm
								: consumptionProfiles[consumptionEditor].consumptionBaseKm,
						),
					}}
					close={() => setConsumptionEditor(null)}
					saved={async (nextConsumption, nextBaseKm) => {
						const profile = {
							consumptionLiters: decimal(nextConsumption),
							consumptionBaseKm: decimal(nextBaseKm),
						};
						if (data.isAdmin) {
							const profiles = await fuelRepository.saveConsumption({
								vehicleType: consumptionEditor,
								...profile,
							});
							updateProfiles(profiles);
						} else
							setDraftProfiles((current) => ({
								...current,
								[consumptionEditor]: profile,
							}));
						localStorage.setItem(VEHICLE_TYPE_DRAFT_KEY, consumptionEditor);
						setVehicleType(consumptionEditor);
						setConsumption(nextConsumption);
						setBaseKm(nextBaseKm);
						setConsumptionEditor(null);
					}}
				/>
			)}
		</>
	);
}
