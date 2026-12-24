import { salesRepository as repo } from "./repository";
import type { preview, Segment } from "./sales";

// Gộp các chặng trùng chiều và phương tiện. Km nhập tay vẫn thuộc từng lượt check-in.
export function distanceTasks(previews: ReturnType<typeof preview>[]) {
	const tasks = new Map<string, { leg: Segment; cleared: string[] }>();
	for (const item of previews) {
		if (!item.ready) continue;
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
		value: number | string,
		cleared: string[],
		proof?: string,
	) => void;
}

export async function lookupDistances(
	tasks: ReturnType<typeof distanceTasks>,
	{ stopped, onProgress, onResult }: LookupCallbacks,
) {
	const queue = tasks.values();
	let done = 0,
		failures = 0;
	const report = () => onProgress(`Đã tra ${done}/${tasks.size} chặng`);
	report();
	const worker = async () => {
		for (const { leg, cleared } of queue) {
			if (stopped()) break;
			let value: number | string;
			let proof: string | undefined;
			try {
				const result = await repo.estimate(leg);
				value = result.km;
				proof = result.proof;
			} catch (e) {
				value = e instanceof Error ? e.message : "Không lấy được km.";
				failures++;
			}
			if (stopped()) break;
			onResult(leg.key, value, cleared, proof);
			done++;
			report();
		}
	};
	await Promise.all([worker(), worker()]);

	return failures;
}
