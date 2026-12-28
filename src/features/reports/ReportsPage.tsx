import { ReceiptText } from "lucide-react";
import { useState } from "react";
import { reportRepository } from "../../domain/reports/report.repository";
import { monthStartIso, todayIso } from "../../shared/lib/format";
import { useQuery } from "../../shared/lib/useQuery";
import { Alert } from "../../shared/ui/Alert";
import { DateInput } from "../../shared/ui/DateInput/DateInput";
import { LoadingState, PanelHeader } from "../../shared/ui/Panel";
import { QueryStatus } from "../../shared/ui/QueryStatus";
import { CarrierVariancePage } from "./CarrierVariancePage";
import { ReportActions } from "./ReportActions";
import { ReportIntro } from "./ReportIntro";
import { SalesFuelReportPage } from "./SalesFuelReportPage";

const REPORT_FROM_DRAFT_KEY = "cuocphi.report-from-draft";
const REPORT_TO_DRAFT_KEY = "cuocphi.report-to-draft";

// Lần đầu mở trong phiên: mặc định từ đầu tháng đến hôm nay, kỳ hay xuất nhất.
function savedReportDate(key: string, fallback: () => string): string {
	const value = sessionStorage.getItem(key) ?? "";
	return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : fallback();
}

export function ReportsPage({
	section,
}: {
	section: "employee" | "carrier" | "sales-fuel";
}) {
	if (section === "sales-fuel") return <SalesFuelReportPage />;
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
						<ReportActions
							filters={{
								type: "daily",
								from,
								to,
								employeeId: selectedDailyEmployeeId,
							}}
							disabled={refreshing}
							setError={setError}
						/>
					</div>
				</section>
			</div>
		</>
	);
}
