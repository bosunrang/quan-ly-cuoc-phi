import { SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { salesRepository } from "../../domain/sales-fuel/repository";
import { regionLabels, type Saved } from "../../domain/sales-fuel/sales";
import { formatDate, formatMoney } from "../../shared/lib/format";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { Pagination } from "../../shared/ui/Pagination";
import { LoadingState } from "../../shared/ui/Panel";
import { QueryStatus } from "../../shared/ui/QueryStatus";
import { FuelHistoryLayout } from "../fuel/FuelHistoryLayout";
import { RouteDialog } from "./RouteDialog";
import type { useSalesHistory } from "./useSalesHistory";

export function History({
	ownLabel,
	detail,
	setDetail,
	onDelete,
	onEdit,
	locked,
	list,
}: {
	ownLabel?: string;
	detail: Saved | null;
	setDetail: (row: Saved | null) => void;
	onEdit: (row: Saved) => void;
	locked: boolean;
	list: ReturnType<typeof useSalesHistory>;
	onDelete: (row: Saved) => void;
}) {
	const { data, query, setQuery, error, loading, reload } = list;
	const { filter, range } = query;

	const [remove, setRemove] = useState<Saved | null>(null);
	const pageCount = data
		? Math.max(1, Math.ceil(data.count / data.pageSize))
		: 1;

	return (
		<>
			<FuelHistoryLayout
				label="Lịch sử xăng kinh doanh"
				range={range}
				onRangeChange={(range) => setQuery({ ...query, page: 1, range })}
				employee={filter}
				employeeLocked={!!ownLabel}
				onEmployeeChange={(filter) => setQuery({ ...query, page: 1, filter })}
				employeeOptions={
					<>
						<option value="">{ownLabel ?? "Tất cả nhân viên"}</option>
						{!ownLabel &&
							data?.members.map(({ code, name }) => (
								<option value={code} key={code}>
									{name} · {code}
								</option>
							))}
					</>
				}
			>
				{error ? (
					<QueryStatus error={error} reload={reload} />
				) : !data || !list.matches ? (
					<LoadingState />
				) : !data.items.length ? (
					<div className="fuel-history-empty">
						{range.from || range.to
							? "Không có lộ trình trong khoảng ngày đã chọn."
							: "Chưa có lịch sử tính xăng."}
					</div>
				) : (
					<div
						className="fuel-history-list"
						key={`${filter}-${range.from}-${range.to}-${data.page}`}
					>
						{data.items.map((d) => (
							<article key={d.id}>
								<div className="fuel-history-main">
									<strong title={d.name + " · " + d.code}>{d.name}</strong>
									<span>
										{formatDate(d.date)} · {d.code}
									</span>
								</div>
								<div className="fuel-history-metrics">
									<div className="fuel-history-metric">
										<span>Quãng đường</span>
										<strong>{d.distanceKm.toLocaleString("vi-VN")} km</strong>
									</div>
									<div className="fuel-history-metric">
										<span>
											{d.region === null
												? "Giá cũ"
												: "E10 " + regionLabels[d.region ?? "region1"]}
										</span>
										<strong>{formatMoney(d.fuelPrice)}</strong>
									</div>
									<div className="fuel-history-metric is-total">
										<span>Tổng tiền</span>
										<strong>{formatMoney(d.totalFee)}</strong>
									</div>
								</div>
								<div className="fuel-history-actions">
									<button
										type="button"
										className="row-action"
										disabled={loading}
										aria-label={
											"Xem lộ trình " + d.name + " ngày " + formatDate(d.date)
										}
										onClick={() => setDetail(d)}
									>
										<SlidersHorizontal />
									</button>
								</div>
							</article>
						))}
					</div>
				)}
				{data && list.matches && (
					<Pagination
						label="Phân trang lịch sử xăng kinh doanh"
						page={data.page}
						pageCount={pageCount}
						range={{
							total: data.count,
							size: data.pageSize,
							itemLabel: "lộ trình",
						}}
						onPageChange={(page) => setQuery({ ...query, page })}
					/>
				)}
			</FuelHistoryLayout>
			{detail && (
				<RouteDialog
					readOnly={!!ownLabel}
					day={detail}
					locked={locked}
					edit={() => {
						setDetail(null);
						onEdit(detail);
					}}
					remove={() => {
						setDetail(null);
						setRemove(detail);
					}}
					close={() => setDetail(null)}
				/>
			)}
			{remove && (
				<ConfirmDialog
					title="Xóa lộ trình đã lưu?"
					message={
						remove.name +
						" · " +
						formatDate(remove.date) +
						" · " +
						formatMoney(remove.totalFee)
					}
					onClose={() => setRemove(null)}
					onConfirm={async () => {
						await salesRepository.remove(remove);
						reload();
						onDelete(remove);
						setRemove(null);
					}}
				/>
			)}
		</>
	);
}
