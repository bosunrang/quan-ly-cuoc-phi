import { SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { formatDate, formatMoney } from "../../shared/lib/format";

import { Alert } from "../../shared/ui/Alert";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { Pagination } from "../../shared/ui/Pagination";
import { LoadingState } from "../../shared/ui/Panel";
import { FuelHistoryLayout } from "../fuel/FuelHistoryLayout";
import { RouteDialog } from "./RouteDialog";
import { type HistoryPage, salesRepository } from "./repository";
import { regionLabels, type Saved } from "./sales";

export function History({
	detail,
	setDetail,
	onDelete,
	onEdit,
	locked,
	version = 0,
}: {
	detail: Saved | null;
	setDetail: (row: Saved | null) => void;
	onEdit: (row: Saved) => void;
	locked: boolean;
	version?: number;
	onDelete: (row: Saved) => void;
}) {
	const [data, setData] = useState<HistoryPage | null>(null);
	const [query, setQuery] = useState({
		page: 1,
		filter: "",
		range: { from: "", to: "" },
	});
	const { filter, range } = query;
	const [error, setError] = useState("");

	const [remove, setRemove] = useState<Saved | null>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: Tải lại khi lưu thành công, giữ bộ lọc và trang đang xem.
	useEffect(() => {
		let active = true;
		setError("");
		salesRepository
			.history(query.page, query.filter, query.range)
			.then((result) => {
				if (!active) return;
				setData(result);
				if (
					query.filter &&
					!result.members.some((person) => person.code === query.filter)
				)
					setQuery({ ...query, page: 1, filter: "" });
			})
			.catch((e) => {
				if (active) setError(e.message);
			});
		return () => {
			active = false;
		};
	}, [query, version]);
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
				onEmployeeChange={(filter) => setQuery({ ...query, page: 1, filter })}
				employeeOptions={
					<>
						<option value="">Tất cả nhân viên</option>
						{data?.members.map(({ code, name }) => (
							<option value={code} key={code}>
								{name} · {code}
							</option>
						))}
					</>
				}
			>
				{error ? (
					<Alert tone="error">{error}</Alert>
				) : !data ? (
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
										aria-label={
											"Xem lộ trình " + d.name + " ngày " + formatDate(d.date)
										}
										onClick={() => setDetail(d)}
									>
										<SlidersHorizontal size={16} />
									</button>
								</div>
							</article>
						))}
					</div>
				)}
				{data && (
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
						setQuery({ ...query, page: data?.page ?? 1 });
						onDelete(remove);
						setRemove(null);
					}}
				/>
			)}
		</>
	);
}
