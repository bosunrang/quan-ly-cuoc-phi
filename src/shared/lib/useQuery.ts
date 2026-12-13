import { useCallback, useEffect, useRef, useState } from "react";

export function errorMessage(cause: unknown, fallback: string) {
	return cause instanceof Error ? cause.message : fallback;
}

type Query<T> = () => Promise<T>;

// Truyền hàm ổn định theo bộ lọc (useCallback). Chỉ nhận kết quả của lần gọi mới nhất.
// data giữ kết quả trước để thanh lọc không biến mất, current chỉ có khi đã tải đúng bộ lọc.
export function useQuery<T>(query: Query<T>, fallback: string) {
	const [result, setResult] = useState<{
		source: Query<T> | null;
		data: T | null;
		error: string | null;
	}>({ source: null, data: null, error: null });
	const sequence = useRef(0);
	const latest = useRef(query);
	const reload = useCallback(async () => {
		const source = latest.current;
		const id = ++sequence.current;
		setResult((previous) => ({ ...previous, source: null, error: null }));
		try {
			const data = await source();
			if (sequence.current === id) setResult({ source, data, error: null });
		} catch (cause) {
			if (sequence.current === id)
				setResult((previous) => ({
					...previous,
					source,
					error: errorMessage(cause, fallback),
				}));
		}
	}, [fallback]);

	useEffect(() => {
		latest.current = query;
		void reload();
		return () => {
			sequence.current++;
		};
	}, [query, reload]);

	const loading = result.source !== query;
	const error = loading ? null : result.error;
	return {
		data: result.data,
		current: loading || error ? null : result.data,
		error,
		loading,
		reload,
	};
}
