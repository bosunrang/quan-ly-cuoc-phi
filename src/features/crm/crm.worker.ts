import { readSheet } from "read-excel-file/web-worker";
import { parseCrmRows } from "../../domain/crm/workbook";

import type { WorkbookResult } from "../../shared/lib/workbookWorker";

type CrmWorkerResponse = WorkbookResult<ReturnType<typeof parseCrmRows>>;

const scope = self as unknown as {
	onmessage: (event: MessageEvent<File>) => void;
	postMessage: (message: CrmWorkerResponse) => void;
};
scope.onmessage = async ({ data }) => {
	try {
		scope.postMessage({
			ok: true,
			parsed: parseCrmRows(await readSheet(data)),
		});
	} catch (cause) {
		scope.postMessage({
			ok: false,
			error:
				cause instanceof Error
					? cause.message
					: "Không thể đọc file CRM đã chọn.",
		});
	}
};
