import {
	ArrowDownRight,
	ArrowUpRight,
	Download,
	FileSpreadsheet,
	Printer,
	ReceiptText,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type {
	CarrierVarianceReport,
	ReportData,
} from "../../domain/reports/report.model";
import { reportRepository } from "../../domain/reports/report.repository";
import { formatDate, formatMoney, todayIso } from "../../shared/lib/format";
import { Alert } from "../../shared/ui/Alert";
import { DateInput } from "../../shared/ui/DateInput/DateInput";
import { Pagination } from "../../shared/ui/Pagination";
import { EmptyState, LoadingState, PanelHeader } from "../../shared/ui/Panel";
import { printableReportHtml } from "./print-report";

const REPORT_FROM_DRAFT_KEY = "cuocphi.report-from-draft";
const REPORT_TO_DRAFT_KEY = "cuocphi.report-to-draft";

function savedReportDate(key: string): string {
	const value = sessionStorage.getItem(key) ?? "";
	return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : todayIso();
}

const download = ({
	fileName,
	contentBase64,
}: {
	fileName: string;
	contentBase64: string;
}) => {
	const binary = atob(contentBase64);
	const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
	const url = URL.createObjectURL(
		new Blob([bytes], {
			type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
		}),
	);
	const link = document.createElement("a");
	link.href = url;
	link.download = fileName;
	document.body.append(link);
	link.click();
	link.remove();
	// Giữ Blob đủ lâu để Chromium/Electron hoàn tất việc khởi tạo tải xuống.
	window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

export function ReportsPage({ section }: { section: "employee" | "carrier" }) {
	const [from, setFrom] = useState(() =>
		savedReportDate(REPORT_FROM_DRAFT_KEY),
	);
	const [to, setTo] = useState(() => savedReportDate(REPORT_TO_DRAFT_KEY));
	// Chênh lệch cần hiển thị toàn bộ lịch sử khi mới mở; ngày là lọc tùy chọn.
	const [carrierFrom, setCarrierFrom] = useState("");
	const [carrierTo, setCarrierTo] = useState("");
	const [carrierEmployeeId, setCarrierEmployeeId] = useState("");
	const [carrierPage, setCarrierPage] = useState(1);
	const varianceTableRef = useRef<HTMLElement>(null);
	const [dailyEmployeeId, setDailyEmployeeId] = useState("");
	const [data, setData] = useState<ReportData | null>(null);
	const [variance, setVariance] = useState<CarrierVarianceReport | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [exporting, setExporting] = useState(false);
	const [printing, setPrinting] = useState(false);
	const [exportingCarrier, setExportingCarrier] = useState(false);

	useEffect(() => {
		if (section !== "employee") return;
		void reportRepository
			.list()
			.then(setData)
			.catch((cause) =>
				setError(
					cause instanceof Error
						? cause.message
						: "Không tải được danh sách báo cáo.",
				),
			);
	}, [section]);
	useEffect(() => {
		if (section !== "carrier") return;
		// Đổi ngày liên tục: bỏ kết quả của yêu cầu cũ về muộn.
		let current = true;
		void reportRepository
			.carrierVariance(carrierFrom, carrierTo, carrierEmployeeId, carrierPage)
			.then((result) => {
				if (!current) return;
				setError(null);
				setVariance(result);
				if (varianceTableRef.current) varianceTableRef.current.scrollTop = 0;
			})
			.catch((cause) => {
				if (!current) return;
				setError(
					cause instanceof Error
						? cause.message
						: "Không tải được chênh lệch cước.",
				);
			});
		return () => {
			current = false;
		};
	}, [carrierEmployeeId, carrierFrom, carrierPage, carrierTo, section]);

	const reportFilters = () => {
		const ownEmployeeId = String(data?.employees[0]?.id ?? "");
		const employeeId =
			data?.canReportAll === false ? ownEmployeeId : dailyEmployeeId;
		return {
			from,
			to,
			employeeId,
			type: "daily" as const,
		};
	};
	const exportFile = async () => {
		setExporting(true);
		try {
			download(await reportRepository.export(reportFilters()));
			setError(null);
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : "Không thể xuất Excel.",
			);
		} finally {
			setExporting(false);
		}
	};
	const printReport = async () => {
		// Mở cửa sổ ngay trong thao tác click để trình duyệt không chặn popup in.
		const popup = window.open("", "report-print");
		// Bản desktop máy trạm cũ chặn popup: in qua iframe cùng nguồn mà không
		// cần cài lại ứng dụng, vì giao diện vẫn được tải trực tiếp từ máy chủ.
		const printFrame = popup ? null : document.createElement("iframe");
		if (printFrame) {
			printFrame.title = "Bản in báo cáo cước";
			printFrame.setAttribute("aria-hidden", "true");
			printFrame.className = "report-print-frame";
			document.body.append(printFrame);
		}
		const printWindow = popup ?? printFrame?.contentWindow;
		if (!printWindow) {
			printFrame?.remove();
			setError("Không thể mở bản in. Hãy thử lại trên trình duyệt Edge.");
			return;
		}
		setPrinting(true);
		try {
			if (popup) printWindow.opener = null;
			printWindow.document.write(
				"<!doctype html><title>Đang chuẩn bị báo cáo...</title><p>Đang chuẩn bị bản in…</p>",
			);
			printWindow.document.close();
			const report = await reportRepository.print(reportFilters());
			printWindow.document.open();
			printWindow.addEventListener(
				"load",
				() => {
					printWindow.focus();
					printWindow.print();
				},
				{ once: true },
			);
			if (printFrame) {
				printWindow.addEventListener("afterprint", () => printFrame.remove(), {
					once: true,
				});
			}
			printWindow.document.write(printableReportHtml(report));
			printWindow.document.close();
			setError(null);
		} catch (cause) {
			if (popup) printWindow.close();
			else printFrame?.remove();
			setError(
				cause instanceof Error ? cause.message : "Không thể chuẩn bị bản in.",
			);
		} finally {
			setPrinting(false);
		}
	};
	const exportCarrierVariance = async () => {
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
			setError(
				cause instanceof Error ? cause.message : "Không thể xuất Excel.",
			);
		} finally {
			setExportingCarrier(false);
		}
	};
	const rememberFrom = (value: string) => {
		setFrom(value);
		sessionStorage.setItem(REPORT_FROM_DRAFT_KEY, value);
	};
	const rememberTo = (value: string) => {
		setTo(value);
		sessionStorage.setItem(REPORT_TO_DRAFT_KEY, value);
	};

	if (section === "employee" && !data && !error) return <LoadingState />;
	if (section === "employee" && !data)
		return <EmptyState>Không tải được dữ liệu báo cáo.</EmptyState>;
	const reportData = data ?? { employees: [], canReportAll: false };
	const ownEmployeeId = String(reportData.employees[0]?.id ?? "");
	const selectedDailyEmployeeId = reportData.canReportAll
		? dailyEmployeeId
		: ownEmployeeId;
	const carrierSummary = variance?.summary;
	// Đổi bộ lọc thì quay về trang đầu của kết quả mới.
	const changeCarrierFilter = (apply: () => void) => {
		setCarrierPage(1);
		apply();
	};
	return (
		<>
			{error && <Alert tone="error">{error}</Alert>}
			<section className="panel reports-intro">
				<div className="reports-intro-icon">
					<FileSpreadsheet size={22} />
				</div>
				<div>
					<h2>
						{section === "employee"
							? "Báo cáo cước gửi hàng"
							: "Báo cáo chênh lệch cước nhà xe"}
					</h2>
					<p>
						{section === "employee"
							? "Tổng hợp chi phí giao hàng theo khoảng ngày."
							: "Đối chiếu cước thực tế với giá thiết lập theo nhà xe và khách hàng."}
					</p>
				</div>
				{section === "carrier" && (
					<button
						className="button primary reports-intro-action"
						type="button"
						disabled={exportingCarrier}
						onClick={() => void exportCarrierVariance()}
					>
						<Download size={16} />
						{exportingCarrier ? "Đang xuất..." : "Xuất Excel"}
					</button>
				)}
			</section>
			{section === "carrier" && carrierSummary && (
				<section className="stat-overview stat-overview-compact">
					<article>
						<span className="stat-icon neutral">
							<ReceiptText size={18} />
						</span>
						<span>Phiếu chênh lệch</span>
						<strong>{carrierSummary.entries}</strong>
					</article>
					<article>
						<span className="stat-icon warning">
							<ArrowUpRight size={18} />
						</span>
						<span>Cước nhập cao hơn</span>
						<strong>{formatMoney(carrierSummary.overAmount)} đ</strong>
					</article>
					<article>
						<span className="stat-icon info">
							<ArrowDownRight size={18} />
						</span>
						<span>Cước nhập thấp hơn</span>
						<strong>{formatMoney(carrierSummary.underAmount)} đ</strong>
					</article>
					<article>
						<span className="stat-icon success">
							<FileSpreadsheet size={18} />
						</span>
						<span>Tổng chênh lệch</span>
						<strong>{formatMoney(carrierSummary.difference)} đ</strong>
					</article>
				</section>
			)}
			{section === "employee" && (
				<div className="reports-layout">
					<section className="panel report-card">
						<PanelHeader
							title="Báo cáo theo khoảng ngày"
							description={
								reportData.canReportAll
									? "Chọn một nhân viên để xuất bảng kê, hoặc tất cả để xuất từng sheet kèm tổng hợp."
									: "Xuất bảng kê cước thuộc hồ sơ của bạn."
							}
						/>
						<div className="report-form">
							<label className="field">
								Nhân viên
								<select
									value={selectedDailyEmployeeId}
									disabled={!reportData.canReportAll}
									onChange={(event) => setDailyEmployeeId(event.target.value)}
								>
									{reportData.canReportAll && (
										<option value="">Tất cả nhân viên</option>
									)}
									{reportData.employees.map((item) => (
										<option value={item.id} key={item.id}>
											{item.fullName}
										</option>
									))}
								</select>
							</label>
							<div className="field">
								<span>Từ ngày</span>
								<DateInput
									value={from}
									ariaLabel="Từ ngày báo cáo"
									onChange={rememberFrom}
								/>
							</div>
							<div className="field">
								<span>Đến ngày</span>
								<DateInput
									value={to}
									ariaLabel="Đến ngày báo cáo"
									onChange={rememberTo}
								/>
							</div>
						</div>
						<div className="report-card-footer">
							<span>
								<ReceiptText size={17} /> Bao gồm cước vận chuyển, phí cổng và
								tiền xăng.
							</span>
							<div className="report-actions">
								<button
									className="button secondary"
									type="button"
									disabled={exporting || printing}
									onClick={() => void printReport()}
								>
									<Printer size={16} />
									{printing ? "Đang chuẩn bị..." : "In / Lưu PDF"}
								</button>
								<button
									className="button primary"
									type="button"
									disabled={exporting || printing}
									onClick={() => void exportFile()}
								>
									<Download size={16} />
									{exporting ? "Đang xuất..." : "Xuất Excel"}
								</button>
							</div>
						</div>
					</section>
				</div>
			)}
			{section === "carrier" && (
				<section className="panel catalog-panel">
					<div className="report-variance-filters">
						<div className="field">
							<span>Nhân viên</span>
							<select
								value={carrierEmployeeId}
								onChange={(event) =>
									changeCarrierFilter(() =>
										setCarrierEmployeeId(event.target.value),
									)
								}
							>
								<option value="">Tất cả nhân viên</option>
								{variance?.employees.map((employee) => (
									<option key={employee.id} value={employee.id}>
										{employee.fullName}
									</option>
								))}
							</select>
						</div>
						<div className="field">
							<span>Từ ngày</span>
							<DateInput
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
								value={carrierTo}
								ariaLabel="Đến ngày báo cáo nhà xe"
								onChange={(value) =>
									changeCarrierFilter(() => setCarrierTo(value))
								}
							/>
						</div>
					</div>
					{variance?.items.length ? (
						<section
							ref={varianceTableRef}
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
							onPageChange={setCarrierPage}
						/>
					)}
				</section>
			)}
		</>
	);
}
