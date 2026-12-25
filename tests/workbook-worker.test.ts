import { expect, it, vi } from "vitest";
import { runWorkbookWorker } from "../src/shared/lib/workbookWorker";

it.each(["cancel", "message", "send"])(
	"giải phóng worker khi gặp sự cố %s",
	async (cause) => {
		const task = new AbortController();
		const worker = {
			terminate: vi.fn(),
			postMessage() {
				if (cause === "send") throw new Error("send");
			},
		} as unknown as Worker;
		const pending = runWorkbookWorker(
			worker,
			new File([], "test.xlsx"),
			task.signal,
			"message",
		);
		if (cause === "cancel") task.abort(new Error("cancel"));
		if (cause === "message")
			worker.onmessageerror?.(new MessageEvent("messageerror"));
		await expect(pending).rejects.toThrow(cause);
		expect(worker.terminate).toHaveBeenCalledTimes(1);
	},
);
