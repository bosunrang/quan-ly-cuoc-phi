import { readSheet } from "read-excel-file/web-worker";
import type { MisaParsedFile } from "../../domain/misa/misa.model";
import type { WorkbookResult } from "../../shared/lib/workbookWorker";
import { parseMisaRows } from "./misa.import";

type MisaWorkerResponse = WorkbookResult<MisaParsedFile>;

// Đọc XML của file Excel và chuẩn hóa hàng chục nghìn dòng MISA tốn vài giây;
// chạy trong Web Worker để màn hình vẫn phản hồi trong lúc chờ.
const scope = self as unknown as {
	onmessage: ((event: MessageEvent<File>) => void) | null;
	postMessage(message: MisaWorkerResponse): void;
};

scope.onmessage = async (event) => {
	const file = event.data;
	try {
		scope.postMessage({
			ok: true,
			parsed: parseMisaRows(file.name, await readSheet(file)),
		});
	} catch (cause) {
		scope.postMessage({
			ok: false,
			error:
				cause instanceof Error
					? cause.message
					: "Không thể đọc file MISA đã chọn.",
		});
	}
};
