export type WorkbookResult<T> =
	| { ok: true; parsed: T }
	| { ok: false; error: string };

/** Mỗi tệp có một worker riêng, giải phóng cả khi rời trang hoặc gửi tệp lỗi. */
export async function runWorkbookWorker<T>(
	worker: Worker,
	file: File,
	signal: AbortSignal,
	fallback: string,
): Promise<T> {
	let cancel: (() => void) | undefined;
	try {
		signal.throwIfAborted();
		return await new Promise<T>((resolve, reject) => {
			cancel = () => reject(signal.reason);
			signal.addEventListener("abort", cancel, { once: true });
			worker.onmessage = ({ data }: MessageEvent<WorkbookResult<T>>) => {
				if (data.ok) resolve(data.parsed);
				else reject(new Error(data.error));
			};
			worker.onerror = worker.onmessageerror = () =>
				reject(new Error(fallback));
			worker.postMessage(file);
		});
	} finally {
		if (cancel) signal.removeEventListener("abort", cancel);
		worker.terminate();
	}
}
