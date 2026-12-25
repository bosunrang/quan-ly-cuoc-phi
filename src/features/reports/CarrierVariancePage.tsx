import {
	ArrowDownRight,
	ArrowUpRight,
	Download,
	FileSpreadsheet,
	ReceiptText,
} from "lucide-react";
import { useCallback, useState } from "react";
import { reportRepository } from "../../domain/reports/report.repository";
import { formatDate, formatMoney } from "../../shared/lib/format";
import { useNarrowTable } from "../../shared/lib/useMobileLayout";
import { errorMessage, useQuery } from "../../shared/lib/useQuery";
import { formatVariance, varianceTone } from "../../shared/lib/variance";
import { Alert } from "../../shared/ui/Alert";
import { DateInput } from "../../shared/ui/DateInput/DateInput";
import { Pagination } from "../../shared/ui/Pagination";
import { EmptyState, LoadingState } from "../../shared/ui/Panel";
import { QueryStatus } from "../../shared/ui/QueryStatus";
import { ResponsiveTable } from "../../shared/ui/ResponsiveTable";
import { StatCard } from "../../shared/ui/StatCard";
import { download } from "./downloadReport";
import { ReportIntro } from "./ReportIntro";

export function CarrierVariancePage() {
	// Chênh lệch cần hiển thị toàn bộ lịch sử khi mới mở; ngày là lọc tùy chọn.
	const [carrierFrom, setCarrierFrom] = useState("");
	const [carrierTo, setCarrierTo] = useState("");
	const [carrierEmployeeId, setCarrierEmployeeId] = useState("");
	const [carrierPage, setCarrierPage] = useState(1);
	const [error, setError] = useState<string | null>(null);
	const [exportingCarrier, setExportingCarrier] = useState(false);
	const narrow = useNarrowTable();
	const [hideFilters, setHideFilters] = useState(false);
	const filterCount = [carrierEmployeeId, carrierFrom, carrierTo].filter(
		Boolean,
	).length;
	const query = useCallback(
		() =>
			reportRepository.carrierVariance(
				carrierFrom,
				carrierTo,
				carrierEmployeeId,
				carrierPage,
			),
		[carrierFrom, carrierTo, carrierEmployeeId, carrierPage],
	);
	const {
		data,
		current: variance,
		loading,
		refreshing,
		error: loadError,
		reload,
	} = useQuery(
		query,
		"Không tải được chênh lệch cước.",
		!carrierFrom && !carrierTo && !carrierEmployeeId && carrierPage === 1
			? "variance"
			: undefined,
	);
	const exportCarrierVariance = async () => {
		if (!variance || exportingCarrier) return;
		setExportingCarrier(true);
		try {
			download(
				await reportRepository.exportCarrierVariance(
					carrierFrom,
					carrierTo,
					carrierEmployeeId,
				),
			);
			setError(null);
		} catch (cause) {
			setError(errorMessage(cause, "Không thể xuất Excel."));
		} finally {
			setExportingCarrier(false);
		}
	};
	const carrierSummary = variance?.summary;
	// Đổi bộ lọc thì quay về trang đầu của kết quả mới.
	const changeCarrierFilter = (apply: () => void) => {
		setError(null);
		setCarrierPage(1);
		apply();
	};
	return (
		<>
			<QueryStatus refreshing={refreshing} reload={reload} />
			{(loadError || error) && <Alert tone="error">{loadError ?? error}</Alert>}
			<ReportIntro section="carrier">
				<div className="reports-intro-actions">
					{narrow && (
						<button
							className="button secondary"
							type="button"
							aria-expanded={!hideFilters}
							aria-controls="variance-filters"
							onClick={() => setHideFilters(!hideFilters)}
						>
							{hideFilters ? "Bộ lọc" : "Ẩn bộ lọc"}
							{filterCount > 0 && ` (${filterCount})`}
						</button>
					)}
					<button
						className="button primary reports-intro-action"
						type="button"
						disabled={refreshing || exportingCarrier || !variance}
						onClick={() => void exportCarrierVariance()}
					>
						<Download />
						{exportingCarrier ? "Đang xuất..." : "Xuất Excel"}
					</button>
				</div>
			</ReportIntro>
			<section
				className="stat-overview stat-overview-compact"
				aria-busy={loading}
			>
				<StatCard
					icon={<ReceiptText data-icon="lg" />}
					tone="neutral"
					label="Phiếu chênh lệch"
					value={String(carrierSummary?.entries ?? "—")}
				/>
				<StatCard
					icon={<ArrowUpRight data-icon="lg" />}
					tone="danger"
					label="Cước nhập cao hơn"
					highlight
					value={carrierSummary ? formatMoney(carrierSummary.overAmount) : "—"}
				/>
				<StatCard
					icon={<ArrowDownRight data-icon="lg" />}
					tone="success"
					label="Cước nhập thấp hơn"
					highlight
					value={carrierSummary ? formatMoney(carrierSummary.underAmount) : "—"}
				/>
				<StatCard
					icon={<FileSpreadsheet data-icon="lg" />}
					tone={varianceTone(carrierSummary?.difference ?? 0)}
					label="Chênh lệch ròng"
					highlight
					value={
						carrierSummary ? formatVariance(carrierSummary.difference) : "—"
					}
				/>
			</section>
			<section className="panel catalog-panel">
				<div
					className="report-variance-filters"
					id="variance-filters"
					hidden={narrow && hideFilters}
				>
					<label className="field">
						<span>Nhân viên</span>
						<select
							disabled={exportingCarrier}
							value={carrierEmployeeId}
							onChange={(event) =>
								changeCarrierFilter(() =>
									setCarrierEmployeeId(event.target.value),
								)
							}
						>
							<option value="">Tất cả nhân viên</option>
							{data?.employees.map((employee) => (
								<option key={employee.id} value={employee.id}>
									{employee.fullName}
								</option>
							))}
						</select>
					</label>
					<div className="field">
						<span>Từ ngày</span>
						<DateInput
							disabled={exportingCarrier}
							value={carrierFrom}
							ariaLabel="Từ ngày báo cáo nhà xe"
							onChange={(value) =>
								changeCarrierFilter(() => setCarrierFrom(value))
							}
						/>
					</div>
					<div className="field">
						<span>Đến ngày</span>
						<DateInput
							disabled={exportingCarrier}
							value={carrierTo}
							ariaLabel="Đến ngày báo cáo nhà xe"
							onChange={(value) =>
								changeCarrierFilter(() => setCarrierTo(value))
							}
						/>
					</div>
				</div>
				{loading ? (
					<LoadingState />
				) : loadError ? (
					<EmptyState>
						<button
							type="button"
							className="button secondary"
							onClick={() => void reload()}
						>
							Thử lại
						</button>
					</EmptyState>
				) : variance?.items.length ? (
					<ResponsiveTable
						label="Bảng chênh lệch cước"
						rows={variance.items}
						describe={(row) => ({
							title: row.customer,
							subtitle: formatDate(row.entryDate) + " · " + row.carrier,
							value: (
								<span
									className="tone-text"
									data-tone={varianceTone(row.difference)}
								>
									{formatVariance(row.difference)}
								</span>
							),
							fields: {
								"Nhân viên": row.employeeName || "—",
								"Quy cách": row.spec,
								"Giá thiết lập":
									row.standardFee === 0 ? "—" : formatMoney(row.standardFee),
								"Giá nhập":
									row.actualFee === 0 ? "—" : formatMoney(row.actualFee),
								"Ghi chú": row.varianceNote || "—",
							},
						})}
					>
						<section
							aria-label="Bảng chênh lệch cước"
							// biome-ignore lint/a11y/noNoninteractiveTabindex: đặt focus để cuộn bảng bằng phím mũi tên.
							tabIndex={0}
							className="table-scroll report-variance-table"
						>
							<table className="data-table">
								<colgroup>
									<col className="variance-col-date" />
									<col className="variance-col-employee" />
									<col className="variance-col-carrier" />
									<col className="variance-col-customer" />
									<col className="variance-col-spec" />
									<col className="variance-col-money" />
									<col className="variance-col-money" />
									<col className="variance-col-money" />
									<col className="variance-col-note" />
								</colgroup>
								<thead>
									<tr>
										<th scope="col">Ngày</th>
										<th scope="col">Nhân viên</th>
										<th scope="col">Nhà xe</th>
										<th scope="col">Khách hàng</th>
										<th scope="col">Quy cách</th>
										<th scope="col" className="table-number">
											Giá thiết lập
										</th>
										<th scope="col" className="table-number">
											Giá nhập
										</th>
										<th scope="col" className="table-number">
											Chênh lệch
										</th>
										<th scope="col">Ghi chú</th>
									</tr>
								</thead>
								<tbody>
									{variance.items.map((item) => (
										<tr key={item.id}>
											<td>{formatDate(item.entryDate)}</td>
											<td>{item.employeeName || "—"}</td>
											<td>{item.carrier}</td>
											<td title={item.customer}>
												<strong>{item.customer}</strong>
											</td>
											<td>{item.spec}</td>
											<td className="table-number">
												{item.standardFee === 0
													? "—"
													: formatMoney(item.standardFee)}
											</td>
											<td className="table-number">
												{item.actualFee === 0
													? "—"
													: formatMoney(item.actualFee)}
											</td>
											<td
												className="table-number tone-text"
												data-tone={varianceTone(item.difference)}
											>
												{formatVariance(item.difference)}
											</td>
											<td>{item.varianceNote || "—"}</td>
										</tr>
									))}
								</tbody>
							</table>
						</section>
					</ResponsiveTable>
				) : (
					<EmptyState>Không có phiếu chênh lệch cước phù hợp.</EmptyState>
				)}
				{variance && (
					<Pagination
						label="Phân trang báo cáo chênh lệch"
						page={variance.page}
						pageCount={variance.pageCount}
						range={{
							total: variance.summary.entries,
							size: variance.pageSize,
							itemLabel: "phiếu",
						}}
						onPageChange={(page) => {
							setError(null);
							setCarrierPage(page);
						}}
					/>
				)}
			</section>
		</>
	);
}
