import { Download, Printer } from "lucide-react";
import { useState } from "react";
import {
	type EmployeeReportFilters,
	reportRepository,
} from "../../domain/reports/report.repository";
import { errorMessage } from "../../shared/lib/useQuery";
import { download } from "./downloadReport";
import { printableReportHtml } from "./print-report";

export function ReportActions({
	filters,
	disabled,
	setError,
}: {
	filters: EmployeeReportFilters;
	disabled: boolean;
	setError: (message: string | null) => void;
}) {
	const [action, setAction] = useState<"print" | "excel" | null>(null);
	const busy = disabled || action !== null;
	const sales = filters.type === "sales-fuel";
	const exportFile = async () => {
		setAction("excel");
		try {
			download(await reportRepository.export(filters));
			setError(null);
		} catch (cause) {
			setError(errorMessage(cause, "Không thể xuất Excel."));
		} finally {
			setAction(null);
		}
	};
	const printReport = async () => {
		// Mở cửa sổ ngay trong thao tác click để trình duyệt không chặn popup in.
		const popup = window.open("", "report-print");
		// Bản desktop máy trạm cũ chặn popup: in qua iframe cùng nguồn mà không
		// cần cài lại ứng dụng, vì giao diện vẫn được tải trực tiếp từ máy chủ.
		const printFrame = popup ? null : document.createElement("iframe");
		if (printFrame) {
			printFrame.title = sales
				? "Bản in xăng kinh doanh"
				: "Bản in báo cáo cước";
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
		setAction("print");
		try {
			if (popup) printWindow.opener = null;
			printWindow.document.write(
				"<!doctype html><title>Đang chuẩn bị báo cáo...</title><p>Đang chuẩn bị bản in…</p>",
			);
			printWindow.document.close();
			const report = await reportRepository.print(filters);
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
			setAction(null);
		}
	};

	return (
		<div className={sales ? "reports-intro-actions" : "report-actions"}>
			<button
				className="button secondary"
				type="button"
				disabled={busy}
				onClick={() => void printReport()}
			>
				<Printer />
				{action === "print" ? "Đang chuẩn bị..." : "In / Lưu PDF"}
			</button>
			<button
				className="button primary"
				type="button"
				disabled={busy}
				onClick={() => void exportFile()}
			>
				<Download />
				{action === "excel" ? "Đang xuất..." : "Xuất Excel"}
			</button>
		</div>
	);
}
