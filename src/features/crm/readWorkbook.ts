import { parseCrmRows } from "../../domain/crm/workbook";
import { runWorkbookWorker } from "../../shared/lib/workbookWorker";

export async function readCrmWorkbook(file: File, signal: AbortSignal) {
	signal.throwIfAborted();
	if (typeof Worker === "undefined") {
		const { readSheet } = await import("read-excel-file/browser");
		return parseCrmRows(await readSheet(file));
	}
	return runWorkbookWorker<ReturnType<typeof parseCrmRows>>(
		new Worker(new URL("./crm.worker.ts", import.meta.url), { type: "module" }),
		file,
		signal,
		"Không thể đọc file CRM đã chọn.",
	);
}
