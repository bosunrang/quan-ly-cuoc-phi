import { Download, Printer, ReceiptText } from "lucide-react";
import { useState } from "react";
import { reportRepository } from "../../domain/reports/report.repository";
import { monthStartIso, todayIso } from "../../shared/lib/format";
import { errorMessage, useQuery } from "../../shared/lib/useQuery";
import { Alert } from "../../shared/ui/Alert";
import { DateInput } from "../../shared/ui/DateInput/DateInput";
import { LoadingState, PanelHeader } from "../../shared/ui/Panel";
import { QueryStatus } from "../../shared/ui/QueryStatus";
import { CarrierVariancePage } from "./CarrierVariancePage";
import { download } from "./downloadReport";
import { printableReportHtml } from "./print-report";
import { ReportIntro } from "./ReportIntro";

const REPORT_FROM_DRAFT_KEY = "cuocphi.report-from-draft";
const REPORT_TO_DRAFT_KEY = "cuocphi.report-to-draft";

// Lần đầu mở trong phiên: mặc định từ đầu tháng đến hôm nay, kỳ hay xuất nhất.
function savedReportDate(key: string, fallback: () => string): string {
	const value = sessionStorage.getItem(key) ?? "";
	return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : fallback();
}

export function ReportsPage({ section }: { section: "employee" | "carrier" }) {
	return section === "carrier" ? (
		<CarrierVariancePage />
	) : (
		<EmployeeReportPage />
	);
}

function EmployeeReportPage() {
	const [from, setFrom] = useState(() =>
		savedReportDate(REPORT_FROM_DRAFT_KEY, monthStartIso),
	);
	const [to, setTo] = useState(() =>
		savedReportDate(REPORT_TO_DRAFT_KEY, todayIso),
	);
	const [dailyEmployeeId, setDailyEmployeeId] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [exporting, setExporting] = useState(false);
	const [printing, setPrinting] = useState(false);
	const {
		current: reportData,
		error: loadError,
		refreshing,
		reload,
	} = useQuery(
		reportRepository.list,
		"Không tải được danh sách báo cáo.",
		"reports-employee",
	);
	if (!reportData)
		return loadError ? (
			<QueryStatus error={loadError} reload={reload} />
		) : (
			<LoadingState />
		);
	const ownEmployeeId = String(reportData.employees[0]?.id ?? "");
	const selectedDailyEmployeeId = reportData.canReportAll
		? dailyEmployeeId
		: ownEmployeeId;
	const reportFilters = () => ({
		from,
		to,
		employeeId: selectedDailyEmployeeId,
		type: "daily" as const,
	});
	const exportFile = async () => {
		setExporting(true);
		try {
			download(await reportRepository.export(reportFilters()));
			setError(null);
		} catch (cause) {
			setError(errorMessage(cause, "Không thể xuất Excel."));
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
			setError(errorMessage(cause, "Không thể chuẩn bị bản in."));
		} finally {
			setPrinting(false);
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
	return (
		<>
			<QueryStatus refreshing={refreshing} reload={reload} />
			{error && <Alert tone="error">{error}</Alert>}
			<ReportIntro section="employee" />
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
							<ReceiptText /> Bao gồm cước vận chuyển, phí cổng và tiền xăng.
						</span>
						<div className="report-actions">
							<button
								className="button secondary"
								type="button"
								disabled={refreshing || exporting || printing}
								onClick={() => void printReport()}
							>
								<Printer />
								{printing ? "Đang chuẩn bị..." : "In / Lưu PDF"}
							</button>
							<button
								className="button primary"
								type="button"
								disabled={refreshing || exporting || printing}
								onClick={() => void exportFile()}
							>
								<Download />
								{exporting ? "Đang xuất..." : "Xuất Excel"}
							</button>
						</div>
					</div>
				</section>
			</div>
		</>
	);
}
