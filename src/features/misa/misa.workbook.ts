import type { MisaParsedFile } from "../../domain/misa/misa.model";
import { runWorkbookWorker } from "../../shared/lib/workbookWorker";

/** Đọc file MISA trong Web Worker; luồng giao diện chỉ chờ kết quả. */
export async function parseMisaWorkbook(
	file: File,
	signal: AbortSignal,
): Promise<MisaParsedFile> {
	if (file.size > 15 * 1024 * 1024) {
		throw new Error("File MISA quá lớn. Vui lòng chọn file nhỏ hơn 15 MB.");
	}
	return runWorkbookWorker<MisaParsedFile>(
		new Worker(new URL("./misa.worker.ts", import.meta.url), {
			type: "module",
		}),
		file,
		signal,
		"Không thể đọc file MISA đã chọn.",
	);
}
