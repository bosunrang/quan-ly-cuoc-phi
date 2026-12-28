import { ChevronRight, RefreshCw } from "lucide-react";
import { useRef, useState } from "react";
import {
	DEFAULT_FUEL_TYPE,
	storedFuelPrice,
} from "../../domain/fuel/fuel.draft";
import {
	dayKey,
	isLegacyRoute,
	regionLabels,
} from "../../domain/sales-fuel/sales";
import { formatDate, formatMoney, todayIso } from "../../shared/lib/format";
import { Alert } from "../../shared/ui/Alert";
import { LoadingState } from "../../shared/ui/Panel";
import type { CurrentUser } from "../../types";
import { ConsumptionDialog, PriceDialog } from "../fuel/FuelDialogs";
import { FuelVehicleHeader } from "../fuel/FuelVehicleHeader";
import type { VehicleType } from "../fuel/fuelRoute";
import { History } from "./History";
import { SalesDistanceWarnings } from "./SalesDistanceWarnings";
import { SalesFuelFields } from "./SalesFuelFields";
import { SalesRoute } from "./SalesRoute";
import { useSalesFuel } from "./useSalesFuel";

export default function SalesFuelPage({ user }: { user?: CurrentUser }) {
	const {
		settings,
		loading,
		error,
		notice,
		locked,
		selection,
		vehicle,
		setVehicle,
		saveConsumption,
		priceSaved,
		history,
		itinerary,
		lookup,
	} = useSalesFuel(user);
	const { editing, selectedCode, selectedTo, region, personal } = selection;
	const {
		sourceDays,
		savedDays,
		singleSaved,
		skipped,
		pending,
		previews,
		complete,
		incomplete,
		canSave,
		missingPrice,
		totalKm,
		total,
		hasDays,
		openSaved,
		updatePoint,
		setKm,
		save,
		closeEdit,
	} = itinerary;
	const hasResult = complete.length > 0;
	const partial = hasResult && incomplete.length > 0;
	const [priceEditor, setPriceEditor] = useState(false);
	const routeRef = useRef<HTMLDivElement>(null);
	const [consumptionEditor, setConsumptionEditor] =
		useState<VehicleType | null>(null);

	if (!settings)
		return error ? <Alert tone="error">{error}</Alert> : <LoadingState />;

	const autoPrice = selectedTo
		? storedFuelPrice(settings.prices, selectedTo, region)
		: null;

	const members = settings.members ?? [];
	const editor = consumptionEditor && settings.profiles[consumptionEditor];
	const updateKm =
		selectedCode &&
		pending.length > 0 &&
		(lookup.progress ? (
			<button className="button secondary" type="button" onClick={lookup.stop}>
				{lookup.progress} · Dừng
			</button>
		) : (
			<button
				className={
					personal
						? "button primary fuel-update-distance"
						: "button secondary fuel-update-distance"
				}
				type="button"
				disabled={locked || !lookup.canCalculate}
				onClick={() => void lookup.calculate()}
			>
				<RefreshCw />
				{personal ? "Cập nhật km" : "Cập nhật km còn thiếu (VietMap)"}
			</button>
		));

	return (
		<>
			{error && <Alert tone="error">{error}</Alert>}
			{notice && <Alert tone="success">{notice}</Alert>}
			<div className="fuel-layout" aria-busy={loading || history.list.loading}>
				<section className="panel fuel-calculator">
					<FuelVehicleHeader
						refreshing={locked}
						isAdmin={!personal}
						vehicleType={vehicle}
						selectVehicleType={(type) => {
							if (!locked) setVehicle(type);
						}}
						vehicleProfileLabel={(type) => {
							const p = settings.profiles[type];
							return p.consumptionLiters
								? p.consumptionLiters + "L / " + p.consumptionBaseKm + "km"
								: "Chưa thiết lập";
						}}
						setConsumptionEditor={
							personal
								? undefined
								: (type) => {
										if (!locked) setConsumptionEditor(type);
									}
						}
						onEditPrice={() => {
							if (!locked) setPriceEditor(true);
						}}
					/>
					<div className="fuel-calculator-body">
						<SalesFuelFields
							settings={settings}
							selection={selection}
							pending={pending}
							locked={locked}
						/>
						{(selectedCode || !members.length) && (
							<div className="fuel-route" ref={routeRef}>
								{!loading && savedDays.length > 0 && (
									<div className="sales-saved" role="status">
										<Alert
											tone="success"
											action={
												singleSaved && (
													<button
														className="button secondary"
														type="button"
														disabled={locked}
														onClick={() => void openSaved()}
													>
														Xem lộ trình <ChevronRight />
													</button>
												)
											}
										>
											<strong>
												{singleSaved
													? `Đã lưu lộ trình ngày ${formatDate(singleSaved.date)}`
													: `Đã lưu ${savedDays.length} lộ trình`}
											</strong>
											{pending.length > 0
												? ` · Còn ${pending.length} ngày cần tính.`
												: !singleSaved && " · Xem chi tiết trong Lịch sử."}
										</Alert>
									</div>
								)}
								{lookup.issues.size > 0 && (
									<SalesDistanceWarnings
										issues={lookup.issues}
										personal={personal}
										previews={previews}
									/>
								)}
								{skipped.length > 0 && (
									<Alert tone="info">
										Bỏ qua {skipped.map((d) => formatDate(d.date)).join(", ")}{" "}
										vì chỉ có một điểm check-in. Cần ít nhất hai điểm để tính
										quãng đường.
									</Alert>
								)}
								{editing && (
									<p className="sales-note">
										{isLegacyRoute(editing) &&
											"Khi lưu lại, chỉ các chặng giữa các điểm check-in được tính. "}
										Đang sửa lộ trình đã lưu. Khi cập nhật, app áp dụng định mức
										hiện tại và giá của ngày đi.
									</p>
								)}
								{missingPrice && (
									<Alert tone="warning">
										Chưa có giá xăng E10 {regionLabels[region]} ngày{" "}
										{formatDate(missingPrice.day.date)}.{" "}
										{personal
											? "Hãy liên hệ quản trị viên để bổ sung giá."
											: "Chọn Cập nhật giá xăng để bổ sung."}
									</Alert>
								)}
								{settings.priceSyncFailed &&
									!missingPrice &&
									pending.length > 0 && (
										<Alert tone="warning">
											Chưa kết nối được với Petrolimex. App đang dùng giá E10 đã
											lưu. Hãy kiểm tra giá trước khi lưu lộ trình.
										</Alert>
									)}
								{previews.map((item) => (
									<SalesRoute
										issues={lookup.issues}
										personal={personal}
										source={sourceDays.get(dayKey(item.day))}
										key={dayKey(item.day)}
										configured={settings.configured}
										disabled={locked}
										item={item}
										updatePoint={updatePoint}
										setKm={setKm}
										refreshLeg={lookup.refreshLeg}
									/>
								))}
								{!hasDays &&
									!error &&
									(loading || !members.length || selectedCode) && (
										<p className="sales-note">
											{loading
												? "Đang tải lộ trình…"
												: !members.length && !personal
													? "Hãy thêm nhân viên thuộc bộ phận Kinh doanh có mã CRM trong mục Nhân viên."
													: "Không có lượt check-in trong khoảng ngày đã chọn."}
										</p>
									)}
								{updateKm && (
									<div className="fuel-route-actions">{updateKm}</div>
								)}
							</div>
						)}
					</div>
					{(savedDays.length === 0 || pending.length > 0) && (
						<div className="fuel-calculator-footer">
							<div className="fuel-footer-metric">
								<span>
									{pending.length > complete.length
										? "Km đã tính"
										: "Tổng quãng đường"}
								</span>
								<strong>
									{hasResult
										? `${totalKm.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} km`
										: "—"}
								</strong>
							</div>
							<div className="fuel-footer-metric is-total">
								<span>
									{pending.length > complete.length
										? "Tiền xăng tạm tính"
										: "Tổng tiền xăng"}
								</span>
								<strong>{hasResult ? formatMoney(total) : "—"}</strong>
							</div>
							{editing && (
								<button
									className="button secondary"
									disabled={locked}
									type="button"
									onClick={closeEdit}
								>
									Hủy sửa
								</button>
							)}
							<button
								className="button primary"
								disabled={locked || !canSave}
								title={
									partial
										? `Giữ lại ${incomplete.length} ngày chưa đủ dữ liệu để xử lý tiếp.`
										: undefined
								}
								type="button"
								onClick={async () => {
									await save();
									if (partial && routeRef.current)
										routeRef.current.scrollTop = 0;
								}}
							>
								{editing
									? "Cập nhật tính xăng"
									: partial
										? `Lưu ${complete.length} ngày đã tính`
										: "Lưu tính xăng"}
								{!partial && pending.length > 1
									? " (" + complete.length + "/" + pending.length + " ngày)"
									: ""}
							</button>
						</div>
					)}
				</section>

				<History
					{...history}
					ownLabel={
						personal
							? members[0]
								? `${members[0].name} · ${members[0].code}`
								: "Của tôi"
							: undefined
					}
					locked={locked || !!editing}
				/>
			</div>
			{priceEditor && (
				<PriceDialog
					defaultDate={missingPrice?.day.date ?? (selectedTo || todayIso())}
					defaultPrice={
						missingPrice || autoPrice === null ? "" : formatMoney(autoPrice)
					}
					prices={settings.prices}
					defaultRegion={region}
					fuelTypes={[DEFAULT_FUEL_TYPE]}
					close={() => setPriceEditor(false)}
					saved={async (price) => {
						await priceSaved(price.region);
						setPriceEditor(false);
					}}
				/>
			)}
			{consumptionEditor && editor && (
				<ConsumptionDialog
					vehicleType={consumptionEditor}
					shared
					profile={{
						consumption: String(editor.consumptionLiters),
						baseKm: String(editor.consumptionBaseKm),
					}}
					close={() => setConsumptionEditor(null)}
					saved={async (a, b) => {
						await saveConsumption(consumptionEditor, a, b);
						setConsumptionEditor(null);
					}}
				/>
			)}
		</>
	);
}
