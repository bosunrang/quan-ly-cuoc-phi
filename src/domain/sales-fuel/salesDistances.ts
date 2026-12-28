import { salesRepository as repo } from "./repository";
import type { preview, Segment } from "./sales";

// Chặng trống địa chỉ vẫn cần sửa dù đã nhập km thủ công.
export function needsDistanceCheck(
	leg: ReturnType<typeof preview>["legs"][number],
) {
	return leg.kind === "empty" || typeof leg.value !== "number";
}

// Gộp các chặng trùng chiều và phương tiện. Km nhập tay vẫn thuộc từng lượt check-in.
export function distanceTasks(previews: ReturnType<typeof preview>[]) {
	const tasks = new Map<string, { leg: Segment; cleared: string[] }>();
	for (const item of previews) {
		if (item.fuelPrice === null) continue;
		for (const leg of item.legs) {
			if (leg.kind !== "route" || typeof leg.value === "number") continue;
			const task = tasks.get(leg.key) ?? { leg, cleared: [] as string[] };
			if (leg.input === "") task.cleared.push(leg.id);
			tasks.set(leg.key, task);
		}
	}

	return tasks;
}

interface LookupCallbacks {
	stopped: () => boolean;
	onProgress: (message: string) => void;
	onResult: (
		key: string,
		value: number,
		cleared: string[],
		proof?: string,
	) => void;
}

export async function lookupDistances(
	tasks: ReturnType<typeof distanceTasks>,
	{ stopped, onProgress, onResult }: LookupCallbacks,
) {
	const queue = tasks.values();
	let done = 0;
	const failures = new Map<string, string>();
	const report = () => onProgress(`Đã tra ${done}/${tasks.size} chặng`);
	report();
	const worker = async () => {
		for (const { leg, cleared } of queue) {
			if (stopped()) break;
			let result: Awaited<ReturnType<typeof repo.estimate>> | undefined;
			try {
				result = await repo.estimate(leg);
			} catch (e) {
				if (stopped()) break;
				failures.set(
					leg.key,
					e instanceof Error && e.message
						? e.message
						: "Không lấy được km từ VietMap.",
				);
			}
			if (stopped()) break;
			if (result) onResult(leg.key, result.km, cleared, result.proof);
			done++;
			report();
		}
	};
	await Promise.all([worker(), worker()]);

	return failures;
}

// Một lần tra có thể phục vụ nhiều ngày. Gắn lỗi vào đúng từng lượt,
// không lưu lỗi vào bộ nhớ km dùng chung giữa các tuyến.
export function distanceIssues(
	previews: ReturnType<typeof preview>[],
	failures: Map<string, string>,
) {
	const issues = new Map<string, string>();
	for (const { legs } of previews) {
		for (const leg of legs) {
			if (!needsDistanceCheck(leg)) continue;
			if (leg.kind === "empty") issues.set(leg.id, "Thiếu địa chỉ");
			else if (leg.kind === "unresolved")
				issues.set(leg.id, "Chưa xác định được vị trí");
			else {
				const error = failures.get(leg.key);
				if (error) issues.set(leg.id, error);
			}
		}
	}
	return issues;
}
