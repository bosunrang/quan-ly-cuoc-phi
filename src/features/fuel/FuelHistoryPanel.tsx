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
import { LoadingState } from "../../shared/ui/Panel";
import { QueryStatus } from "../../shared/ui/QueryStatus";
import { FuelHistoryLayout } from "./FuelHistoryLayout";
import { FuelRecordDetailDialog } from "./FuelRecordDetailDialog";
import type { useFuelData } from "./useFuelData";

interface Props {
	refreshing: boolean;
	data: FuelData;
	history: ReturnType<typeof useFuelData>["history"];
	editRecord: (record: FuelRecord) => void;
	loadHistory: () => Promise<void>;
}
export function FuelHistoryPanel({
	refreshing,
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
			<FuelHistoryLayout
				label="Lịch sử xăng giao hàng"
				range={history.historyRange}
				onRangeChange={(range) => {
					history.setHistoryRange(range);
					setHistoryPage(1);
				}}
				employee={historyEmployeeId}
				employeeLocked={!data.isAdmin}
				onEmployeeChange={(value) => {
					setHistoryEmployeeId(value);
					setHistoryPage(1);
				}}
				employeeOptions={
					<>
						{data.isAdmin && <option value="">Tất cả nhân viên</option>}
						{data.employees.map((employee) => (
							<option value={employee.id} key={employee.id}>
								{employee.name}
							</option>
						))}
					</>
				}
			>
				{history.historyError ? (
					<QueryStatus error={history.historyError} reload={loadHistory} />
				) : !history.matches ? (
					<LoadingState />
				) : historyRecords.length ? (
					<div
						className="fuel-history-list"
						key={`${historyEmployeeId}-${historyPage}-${history.historyRange.from}-${history.historyRange.to}`}
					>
						{historyRecords.map((item) => {
							return (
								<article
									key={item.id}
									className={item.status === "voided" ? "is-voided" : ""}
								>
									<div className="fuel-history-main">
										<strong>{item.employeeName ?? "Chưa gán nhân viên"}</strong>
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
											disabled={refreshing}
											type="button"
											title="Xem chi tiết"
											aria-label="Xem chi tiết"
											onClick={() => setDetailRecord(item)}
										>
											<SlidersHorizontal />
										</button>
									</div>
								</article>
							);
						})}
					</div>
				) : (
					<div className="fuel-history-empty">
						<ClipboardList data-icon="xl" />
						{history.historyRange.from || history.historyRange.to ? (
							<strong>Không có lần tính xăng trong khoảng ngày đã chọn.</strong>
						) : (
							<>
								<strong>Chưa có dữ liệu tính xăng</strong>
								<span>Chọn nhân viên khác hoặc lưu lần tính đầu tiên.</span>
							</>
						)}
					</div>
				)}
				{history.matches && (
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
				)}
			</FuelHistoryLayout>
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
