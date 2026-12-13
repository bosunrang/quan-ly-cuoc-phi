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
import { errorMessage, useQuery } from "../../shared/lib/useQuery";
import { Alert } from "../../shared/ui/Alert";
import { DateInput } from "../../shared/ui/DateInput/DateInput";
import { Pagination } from "../../shared/ui/Pagination";
import { EmptyState, LoadingState } from "../../shared/ui/Panel";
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
		error: loadError,
		reload,
	} = useQuery(query, "Không tải được chênh lệch cước.");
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
			{(loadError || error) && <Alert tone="error">{loadError ?? error}</Alert>}
			<ReportIntro section="carrier">
				<button
					className="button primary reports-intro-action"
					type="button"
					disabled={exportingCarrier || !variance}
					onClick={() => void exportCarrierVariance()}
				>
					<Download size={16} />
					{exportingCarrier ? "Đang xuất..." : "Xuất Excel"}
				</button>
			</ReportIntro>
			<section
				className="stat-overview stat-overview-compact"
				aria-busy={loading}
			>
				<article>
					<span className="stat-icon neutral">
						<ReceiptText size={18} />
					</span>
					<span>Phiếu chênh lệch</span>
					<strong>{carrierSummary?.entries ?? "—"}</strong>
				</article>
				<article>
					<span className="stat-icon warning">
						<ArrowUpRight size={18} />
					</span>
					<span>Cước nhập cao hơn</span>
					<strong>
						{carrierSummary
							? `${formatMoney(carrierSummary.overAmount)} đ`
							: "—"}
					</strong>
				</article>
				<article>
					<span className="stat-icon info">
						<ArrowDownRight size={18} />
					</span>
					<span>Cước nhập thấp hơn</span>
					<strong>
						{carrierSummary
							? `${formatMoney(carrierSummary.underAmount)} đ`
							: "—"}
					</strong>
				</article>
				<article>
					<span className="stat-icon success">
						<FileSpreadsheet size={18} />
					</span>
					<span>Tổng chênh lệch</span>
					<strong>
						{carrierSummary
							? `${formatMoney(carrierSummary.difference)} đ`
							: "—"}
					</strong>
				</article>
			</section>
			<section className="panel catalog-panel">
				<div className="report-variance-filters">
					<div className="field">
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
					</div>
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
								<col className="variance-col-province" />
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
									<th scope="col">Tỉnh/TP</th>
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
										<td>{item.provinceCity || "—"}</td>
										<td>{item.spec}</td>
										<td className="table-number">
											{item.standardFee === 0
												? "—"
												: `${formatMoney(item.standardFee)} đ`}
										</td>
										<td className="table-number">
											{item.actualFee === 0
												? "—"
												: `${formatMoney(item.actualFee)} đ`}
										</td>
										<td
											className={`table-number ${item.difference > 0 ? "is-over" : "is-under"}`}
										>
											{item.difference > 0 ? "+" : ""}
											{formatMoney(item.difference)} đ
										</td>
										<td>{item.varianceNote || "—"}</td>
									</tr>
								))}
							</tbody>
						</table>
					</section>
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
