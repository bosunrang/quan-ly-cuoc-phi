import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { errorMessage } from "./useQuery";

export function useWorkbookPreview<Parsed, Preview>(
	read: (file: File, signal: AbortSignal) => Promise<Parsed>,
	previewFile: (
		parsed: Parsed,
		name: string,
		signal: AbortSignal,
	) => Promise<Preview>,
	fallback: string,
) {
	const inputRef = useRef<HTMLInputElement>(null);
	const reading = useRef<AbortController | null>(null);
	const [preview, setPreview] = useState<Preview | null>(null);
	const [isReading, setIsReading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [importNotice, setImportNotice] = useState<string | null>(null);
	useEffect(() => () => reading.current?.abort(), []);

	async function handleFile(event: ChangeEvent<HTMLInputElement>) {
		const input = event.currentTarget;
		const file = input.files?.[0];
		if (!file) return;
		input.value = "";
		reading.current?.abort();
		const task = new AbortController();
		reading.current = task;
		setIsReading(true);
		setError(null);
		setImportNotice(null);
		try {
			const parsed = await read(file, task.signal);
			if (task.signal.aborted) return;
			const next = await previewFile(parsed, file.name, task.signal);
			if (!task.signal.aborted) setPreview(next);
		} catch (cause) {
			if (!task.signal.aborted) setError(errorMessage(cause, fallback));
		} finally {
			if (!task.signal.aborted) {
				reading.current = null;
				setIsReading(false);
			}
		}
	}

	return {
		inputRef,
		preview,
		setPreview,
		isReading,
		error,
		importNotice,
		setImportNotice,
		handleFile,
	};
}
