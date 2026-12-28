import type { ReportExport } from "../../domain/reports/report.model";
import { downloadBlob } from "../../shared/lib/downloadBlob";

export function download({ fileName, contentBase64 }: ReportExport) {
	const binary = atob(contentBase64);
	// Cấp phát đúng một vùng nhớ cho tệp, tránh mảng trung gian khi xuất nhiều sheet.
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	downloadBlob(
		fileName,
		new Blob([bytes], {
			type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
		}),
	);
}
