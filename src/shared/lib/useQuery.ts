import { useCallback, useEffect, useRef, useState } from "react";
import { pageCache, rememberPage } from "./pageCache";

export function errorMessage(cause: unknown, fallback: string) {
	return cause instanceof Error ? cause.message : fallback;
}

type Query<T> = () => Promise<T>;

// Chỉ dùng bản lưu cho lần mở lại đúng truy vấn. data giữ danh mục để
// không làm mất bộ lọc, current chỉ chứa kết quả khớp truy vấn đang xem.
export function useQuery<T>(
	query: Query<T>,
	fallback: string,
	cacheKey?: string,
) {
	const [result, setResult] = useState(() => {
		const cached = cacheKey
			? (pageCache().get(cacheKey) as T | undefined)
			: undefined;
		return {
			source: cached ? query : null,
			data: (cached ?? null) as T | null,
			error: null as string | null,
			refreshing: Boolean(cached),
		};
	});
	const sequence = useRef(0);
	const latest = useRef<{ query: Query<T>; cacheKey?: string } | null>(null);
	const execute = useCallback(
		async (opening: boolean) => {
			if (!latest.current) return;
			const { query: source, cacheKey: key } = latest.current;
			const id = ++sequence.current;
			const pages = pageCache();
			if (!opening && key) pages.delete(key);
			setResult((prev) =>
				opening && prev.source === source && prev.refreshing
					? prev
					: { ...prev, source: null, error: null, refreshing: false },
			);
			try {
				const data = await source();
				if (sequence.current !== id) return;
				if (key) rememberPage(pages, key, data);
				setResult({ source, data, error: null, refreshing: false });
			} catch (cause) {
				if (sequence.current !== id) return;
				if (key) pages.delete(key);
				setResult((prev) => ({
					source,
					data:
						prev.refreshing ||
						(cause instanceof Error &&
							"status" in cause &&
							(cause.status === 401 || cause.status === 403))
							? null
							: prev.data,
					error: errorMessage(cause, fallback),
					refreshing: false,
				}));
			}
		},
		[fallback],
	);
	const reload = useCallback(() => execute(false), [execute]);
	useEffect(() => {
		latest.current = { query, cacheKey };
		void execute(true);
		return () => {
			latest.current = null;
			sequence.current++;
		};
	}, [query, cacheKey, execute]);
	const loading = result.source !== query;
	const error = loading ? null : result.error;
	return {
		data: result.data,
		current: loading || error ? null : result.data,
		error,
		loading,
		refreshing: !loading && result.refreshing,
		reload,
	};
}
