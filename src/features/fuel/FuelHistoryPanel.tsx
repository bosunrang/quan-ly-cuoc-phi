import { ClipboardList, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import type { FuelRecord } from "../../domain/fuel/fuel.draft";
import {
	type FuelData,
	fuelRepository,
} from "../../domain/fuel/fuel.repository";
import { refreshOnConflict } from "../../shared/api/refreshOnConflict";
import { formatDate, formatMoney } from "../../shared/lib/format";
import { Dialog } from "../../shared/ui/Dialog";
import { Pagination } from "../../shared/ui/Pagination";
import { FuelRecordDetailDialog } from "./FuelRecordDetailDialog";
import type { useFuelData } from "./useFuelData";

interface Props {
	data: FuelData;
	history: ReturnType<typeof useFuelData>["history"];
	editRecord: (record: FuelRecord) => void;
	loadHistory: () => Promise<void>;
}
export function FuelHistoryPanel({
	data,
	history,
	editRecord,
	loadHistory,
}: Props) {
	const {
		historyEmployeeId,
		setHistoryEmployeeId,
		historyPage,
		setHistoryPage,
		historyPageCount,
		historyPageSize,
		historyRecords,
	} = history;
	const [deletingRecord, setDeletingRecord] = useState<FuelRecord | null>(null),
		[detailRecord, setDetailRecord] = useState<FuelRecord | null>(null);
	const deleteRecord = async (record: FuelRecord) => {
		await refreshOnConflict(
			() => fuelRepository.deleteRecord(record),
			loadHistory,
		);
		await loadHistory();
	};
	return (
		<>
			<section className="panel fuel-history-panel">
				<div className="fuel-section-head">
					<div className="fuel-section-title">
						<span className="fuel-section-icon history">
							<ClipboardList size={19} />
						</span>
						<strong>Lịch sử</strong>
					</div>
					<div className="fuel-history-filter">
						<select
							aria-label="Lọc lịch sử theo nhân viên"
							value={historyEmployeeId}
							disabled={!data.isAdmin}
							onChange={(event) => {
								setHistoryEmployeeId(event.target.value);
								setHistoryPage(1);
							}}
						>
							{data.isAdmin && <option value="">Tất cả nhân viên</option>}
							{data.employees.map((employee) => (
								<option value={employee.id} key={employee.id}>
									{employee.name}
								</option>
							))}
						</select>
					</div>
				</div>
				<div className="fuel-history-content">
					{historyRecords.length ? (
						<div
							className="fuel-history-list"
							key={`${historyEmployeeId}-${historyPage}`}
						>
							{historyRecords.map((item) => {
								return (
									<article
										key={item.id}
										className={item.status === "voided" ? "is-voided" : ""}
									>
										<div className="fuel-history-main">
											<strong>
												{item.employeeName ?? "Chưa gán nhân viên"}
											</strong>
											<span>
												{formatDate(item.periodFrom)} –{" "}
												{formatDate(item.periodTo)}
											</span>
											{item.status === "voided" && (
												<span className="fuel-history-status">
													Đã hủy: {item.voidReason}
												</span>
											)}
										</div>
										<div className="fuel-history-metrics">
											<div className="fuel-history-metric">
												<span>Quãng đường</span>
												<strong>
													{item.distanceKm.toLocaleString("vi-VN")} km
												</strong>
											</div>
											<div className="fuel-history-metric">
												<span>Giá xăng</span>
												<strong>{formatMoney(item.fuelPrice)}</strong>
											</div>
											<div className="fuel-history-metric is-total">
												<span>Tổng tiền</span>
												<strong>{formatMoney(item.totalFee)}</strong>
											</div>
										</div>
										<div className="fuel-history-actions">
											<button
												className="row-action"
												type="button"
												title="Xem chi tiết"
												aria-label="Xem chi tiết"
												onClick={() => setDetailRecord(item)}
											>
												<SlidersHorizontal size={16} />
											</button>
										</div>
									</article>
								);
							})}
						</div>
					) : (
						<div className="fuel-history-empty">
							<ClipboardList size={24} />
							<strong>Chưa có dữ liệu tính xăng</strong>
							<span>Chọn nhân viên khác hoặc lưu lần tính đầu tiên.</span>
						</div>
					)}
					<Pagination
						label="Phân trang lịch sử tính xăng"
						page={historyPage}
						pageCount={historyPageCount}
						onPageChange={setHistoryPage}
						range={{
							total: data.recordsTotal,
							size: historyPageSize,
							itemLabel: "lần tính",
						}}
					/>
				</div>
			</section>
			{deletingRecord && (
				<DeleteFuelRecordDialog
					record={deletingRecord}
					close={() => setDeletingRecord(null)}
					saved={async () => {
						await deleteRecord(deletingRecord);
						setDeletingRecord(null);
					}}
				/>
			)}
			{detailRecord && (
				<FuelRecordDetailDialog
					record={detailRecord}
					close={() => setDetailRecord(null)}
					edit={() => {
						editRecord(detailRecord);
						setDetailRecord(null);
					}}
					remove={() => {
						setDeletingRecord(detailRecord);
						setDetailRecord(null);
					}}
				/>
			)}
		</>
	);
}
function DeleteFuelRecordDialog({
	record,
	close,
	saved,
}: {
	record: FuelRecord;
	close: () => void;
	saved: () => Promise<void>;
}) {
	return (
		<Dialog
			className="fuel-delete-dialog"
			title="Xóa lần tính xăng?"
			subtitle={`${record.employeeName ?? "Nhân viên"} · ${formatDate(record.periodFrom)} – ${formatDate(record.periodTo)}`}
			onClose={close}
			confirmLabel="Xóa lần tính"
			confirmClassName="danger"
			onConfirm={saved}
		>
			<p className="fuel-delete-note">
				Thao tác này không thể hoàn tác. Lần tính xăng sẽ bị xóa khỏi hệ thống.
			</p>
		</Dialog>
	);
}
