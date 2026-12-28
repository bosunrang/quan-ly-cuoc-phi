import {
	type Dispatch,
	type RefObject,
	type SetStateAction,
	useEffect,
	useRef,
} from "react";
import { salesRepository } from "../../domain/sales-fuel/repository";
import type {
	Distances,
	preview,
	Segment,
} from "../../domain/sales-fuel/sales";

// Chỉ đọc SQLite. Chặng mới vẫn chờ người dùng bấm cập nhật km.
export function useKnownDistances(
	previews: ReturnType<typeof preview>[],
	paused: boolean,
	setCache: Dispatch<SetStateAction<Distances>>,
	proofs: RefObject<Map<string, string>>,
) {
	const misses = useRef(new Set<string>());
	useEffect(() => {
		if (!previews.length) misses.current.clear();
		if (paused || !previews.length) return;
		const unique = new Map<string, Segment>();
		for (const { legs } of previews)
			for (const leg of legs) {
				if (
					leg.kind === "route" &&
					leg.input === undefined &&
					leg.value === undefined &&
					!misses.current.has(leg.key)
				)
					unique.set(leg.key, leg);
			}
		if (!unique.size) return;
		const controller = new AbortController();
		const { signal } = controller;
		async function read() {
			const legs = Array.from(unique.values());
			const hits = new Map<string, number>();
			for (let start = 0; start < legs.length; start += 32) {
				const batch = legs.slice(start, start + 32);
				// Nếu mất kết nối, giữ kết quả các nhóm trước. Nút Cập nhật km
				// vẫn kiểm tra SQLite trước khi tra VietMap cho phần còn thiếu.
				const results = await salesRepository
					.known(batch, signal)
					.catch(() => null);
				if (signal.aborted) return;
				if (!results) break;
				batch.forEach(({ key }, index) => {
					const result = results[index];
					if (!result) {
						misses.current.add(key);
						return;
					}
					hits.set(key, result.km);
					if (result.proof) proofs.current.set(key, result.proof);
				});
			}
			if (hits.size) setCache((current) => new Map([...current, ...hits]));
		}
		// Đợi người dùng gõ xong, hủy kết quả cũ khi đổi tuyến hay phương tiện.
		const timer = window.setTimeout(() => {
			void read();
		}, 180);
		return () => {
			window.clearTimeout(timer);
			controller.abort();
		};
	}, [previews, paused, proofs, setCache]);
}
