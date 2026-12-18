import { useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_REGION, decimal } from "../../domain/fuel/fuel.draft";
import { fuelRepository } from "../../domain/fuel/fuel.repository";
import { ApiError } from "../../shared/api/client";
import { todayIso } from "../../shared/lib/format";
import type { VehicleType } from "../fuel/fuelRoute";
import { salesRepository as repo } from "./repository";
import {
	type Day,
	type Distances,
	dayKey,
	initDays,
	type SalesRegion,
	type Saved,
	type Settings,
	savedInputs,
	type VisitChange,
} from "./sales";
import { distanceTasks, lookupDistances } from "./salesDistances";
import { changeVisit, type Draft, summarizeDraft } from "./salesDraft";

const PERIOD_KEY = "sales-fuel-period";
function initialPeriod() {
	const period = window.localStorage.getItem(PERIOD_KEY);
	if (period && /^\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}$/.test(period)) {
		const [from, to] = period.split("/");
		if (from <= to) return { from, to };
	}
	const today = todayIso();
	return { from: today, to: today };
}

export function useSalesFuel() {
	const [code, setCode] = useState("");
	const [{ from, to }, setPeriod] = useState(initialPeriod);
	const changePeriod = (next: { from: string; to: string }) => {
		setNotice("");
		setPeriod(next);
		if (next.from && next.to && next.from <= next.to)
			window.localStorage.setItem(PERIOD_KEY, next.from + "/" + next.to);
	};
	const [vehicle, setVehicle] = useState<VehicleType>("motorcycle");
	const [region, setRegion] = useState<SalesRegion>(DEFAULT_REGION);
	const [editSession, setEditSession] = useState<{
		row: Saved;
		draft: Draft;
	} | null>(null);
	const editing = editSession?.row;
	const [loading, setLoading] = useState(true);
	const [overrides, setOverrides] = useState(new Map<string, string>());

	const stop = useRef(false);
	const [days, setDays] = useState<Day[]>([]);
	const [settings, setSettings] = useState<Settings | null>(null);
	const [cache, setCache] = useState<Distances>(new Map());
	const [busy, setBusy] = useState(false);
	const [progress, setProgress] = useState("");
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [historyVersion, setHistoryVersion] = useState(0);
	const [detail, setDetail] = useState<Saved | null>(null);
	useEffect(
		() => () => {
			stop.current = true;
		},
		[],
	);

	useEffect(() => {
		let active = true;
		setError("");
		setDays([]);
		setOverrides(new Map());
		if (!from || !to || from > to) {
			setError(
				!from || !to
					? "Chọn đủ Từ ngày và Đến ngày."
					: "Từ ngày không được sau Đến ngày.",
			);
			setLoading(false);
			return;
		}
		setLoading(true);
		repo
			.settings(from, to, code)
			.then((data) => {
				if (!active) return;
				setSettings(data);
				const selected = initDays(data.days ?? [], data);
				setDays(selected);
				if (selected.length) setVehicle(selected[0].vehicle);
			})
			.catch((e) => {
				if (active) setError(e.message);
			})
			.finally(() => {
				if (active) setLoading(false);
			});
		return () => {
			active = false;
		};
	}, [code, from, to]);

	function editRoute(row: Saved) {
		resetMessages();
		setEditSession({ row, draft: { days, vehicle, region, overrides } });
		setDays([row]);
		setVehicle(row.vehicle);
		setRegion(row.region ?? DEFAULT_REGION);

		setOverrides(savedInputs(row));
	}
	function closeEdit() {
		if (!editSession) return;
		const { draft } = editSession;
		setDays(draft.days);
		setVehicle(draft.vehicle);
		setRegion(draft.region);
		setOverrides(draft.overrides);
		setEditSession(null);
		setError("");
	}

	const selectedFrom = editing?.date ?? from;
	const selectedTo = editing?.date ?? to;
	const selectedCode = editing?.code ?? code;
	const summary = useMemo(
		() =>
			summarizeDraft(
				{ days, vehicle, region, overrides },
				settings,
				cache,
				!!editing,
			),
		[days, vehicle, region, overrides, settings, cache, editing],
	);
	const { complete, canSave, singleSaved, previews } = summary;
	const tasks = useMemo(() => distanceTasks(previews), [previews]);
	const resetMessages = () => {
		setError("");
		setNotice("");
	};
	const run = async (work: () => Promise<void>) => {
		resetMessages();
		setBusy(true);
		try {
			await work();
		} catch (e) {
			setError(e instanceof Error ? e.message : "Không xử lý được lộ trình.");
		} finally {
			setBusy(false);
			setProgress("");
		}
	};

	const calculate = () =>
		run(async () => {
			stop.current = false;

			const failures = await lookupDistances(tasks, {
				stopped: () => stop.current,
				onProgress: setProgress,
				onResult: (key, value, cleared) => {
					if (cleared.length)
						setOverrides((current) => {
							const next = new Map(current);
							for (const id of cleared) next.delete(id);
							return next;
						});
					setCache((old) => new Map(old).set(key, value));
				},
			});
			if (failures)
				setError(
					`${failures} chặng chưa lấy được km. Hãy kiểm tra địa chỉ rồi tra lại hoặc nhập km bằng tay.`,
				);
			else if (stop.current)
				setNotice("Đã dừng. Các chặng tính xong vẫn được giữ.");
		});

	const refreshRates = async () => {
		const data = await repo.settings(selectedFrom, selectedTo, selectedCode);
		setSettings((s) =>
			s
				? {
						...s,
						prices: data.prices,
						profiles: data.profiles,
						priceSyncFailed: data.priceSyncFailed,
					}
				: data,
		);
	};
	const save = () =>
		run(async () => {
			if (!canSave) return;
			const { saved: count } = await (editing
				? repo.update(editing, complete[0])
				: repo.save(complete)
			).catch(async (cause) => {
				if (cause instanceof ApiError && cause.status === 409)
					setHistoryVersion((version) => version + 1);
				await refreshRates().catch(() => {});
				throw cause;
			});
			if (!editing)
				setSettings((s) =>
					s
						? {
								...s,
								existing: [
									...s.existing,
									...complete.map(({ code, date }) => ({ code, date })),
								],
							}
						: s,
				);
			setHistoryVersion((version) => version + 1);
			setNotice(
				editing
					? "Đã cập nhật lộ trình."
					: count < complete.length
						? `Đã bỏ qua ${complete.length - count} lộ trình trùng.`
						: "",
			);
			closeEdit();
		});

	function updatePoint(date: string, index: number, change: VisitChange) {
		resetMessages();
		// Chỉ đổi bản nháp của ngày đang tính. Hai chặng kề nhau dùng chung một lượt check-in.
		setDays((current) =>
			current.map((day) => {
				if (day.date !== date) return day;
				const source =
					editing ??
					settings?.days?.find((d) => d.date === date && d.code === day.code);
				return changeVisit(day, index, change, source);
			}),
		);
	}
	const setKm = (id: string, value: string) =>
		setOverrides((current) => new Map(current).set(id, value));

	const openSaved = () =>
		run(async () => {
			if (singleSaved)
				setDetail(await repo.savedOn(singleSaved.code, singleSaved.date));
		});
	const onDelete = (day: Saved) => {
		resetMessages();
		setSettings(
			(current) =>
				current && {
					...current,
					existing: current.existing.filter(
						(item) => dayKey(item) !== dayKey(day),
					),
				},
		);
	};
	const saveConsumption = async (
		type: VehicleType,
		liters: string,
		baseKm: string,
	) => {
		const profiles = await fuelRepository.saveConsumption({
			vehicleType: type,
			consumptionLiters: decimal(liters),
			consumptionBaseKm: decimal(baseKm),
		});
		setSettings((current) => current && { ...current, profiles });
		setVehicle(type);
	};

	return {
		settings,
		loading,
		error,
		notice,
		locked: loading || busy,
		selection: {
			selectedCode,
			selectedFrom,
			selectedTo,
			editing,
			busy,
			region,
			changePeriod,
			changeCode: (next: string) => {
				setNotice("");
				setCode(next);
			},
			changeRegion: (next: SalesRegion) => {
				setRegion(next);
				resetMessages();
			},
		},
		vehicle,
		setVehicle,
		saveConsumption,
		priceSaved: async (next: SalesRegion) => {
			await refreshRates();
			setRegion(next);
		},
		history: {
			detail,
			setDetail,
			version: historyVersion,
			onDelete,
			onEdit: editRoute,
		},
		itinerary: {
			...summary,
			openSaved,
			updatePoint,
			setKm,
			save,
			closeEdit,
		},
		lookup: {
			progress,
			canCalculate: tasks.size > 0,
			calculate,
			stop: () => {
				stop.current = true;
			},
		},
	};
}
export type SalesFuelSelection = ReturnType<typeof useSalesFuel>["selection"];
