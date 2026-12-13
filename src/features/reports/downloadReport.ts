import type { ReportExport } from "../../domain/reports/report.model";
import { downloadBlob } from "../../shared/lib/downloadBlob";

export function download({ fileName, contentBase64 }: ReportExport) {
	const binary = atob(contentBase64);
	const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
	downloadBlob(
		fileName,
		new Blob([bytes], {
			type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
		}),
	);
}
