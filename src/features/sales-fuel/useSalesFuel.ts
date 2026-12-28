import { useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_REGION, decimal } from "../../domain/fuel/fuel.draft";
import { fuelRepository } from "../../domain/fuel/fuel.repository";
import { salesRepository as repo } from "../../domain/sales-fuel/repository";
import {
	type Day,
	type Distances,
	dayKey,
	initDays,
	type SalesRegion,
	type Saved,
	type Segment,
	type Settings,
	savedInputs,
	type VisitChange,
} from "../../domain/sales-fuel/sales";
import {
	distanceIssues,
	distanceTasks,
	lookupDistances,
	needsDistanceCheck,
} from "../../domain/sales-fuel/salesDistances";
import {
	changeVisit,
	type Draft,
	summarizeDraft,
} from "../../domain/sales-fuel/salesDraft";
import { ApiError } from "../../shared/api/client";
import { formatDate, todayIso } from "../../shared/lib/format";
import { userSnapshots } from "../../shared/lib/pageCache";
import type { CurrentUser } from "../../types";
import { pointLabel, type VehicleType } from "../fuel/fuelRoute";
import { usePriceSync } from "../fuel/usePriceSync";
import { useKnownDistances } from "./useKnownDistances";
import { useSalesHistory } from "./useSalesHistory";

const PERIOD_KEY = "sales-fuel-period";
// Mỗi phiên đăng nhập có đối tượng user riêng. Chỉ giữ danh mục dùng chung,
// không dùng lại các lượt check-in hay bản nháp của nhân viên đã chọn.
const catalogs = userSnapshots<CurrentUser, Settings>();
function initialPeriod() {
	const period = window.localStorage.getItem(PERIOD_KEY);
	if (period && /^\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}$/.test(period)) {
		const [from, to] = period.split("/");
		if (from <= to) return { from, to };
	}
	const today = todayIso();
	return { from: today, to: today };
}

export function useSalesFuel(user?: CurrentUser) {
	const personal = user?.isAdmin === false;
	const [code, setCode] = useState("");
	const [period, setPeriod] = useState(() =>
		personal ? null : initialPeriod(),
	);
	const { from, to } = period ?? { from: "", to: "" };
	const changePeriod = (next: { from: string; to: string }) => {
		setNotice("");
		setPeriod(next);
		if (!personal && next.from && next.to && next.from <= next.to)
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
	const [settings, setSettings] = useState<Settings | null>(() =>
		user?.isAdmin ? (catalogs().get(user) ?? null) : null,
	);
	const [cache, setCache] = useState<Distances>(new Map());
	const proofs = useRef(new Map<string, string>());
	const [busy, setBusy] = useState(false);
	const [progress, setProgress] = useState("");
	const [issues, setIssues] = useState(new Map<string, string>());
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const list = useSalesHistory(user);
	usePriceSync("sales-fuel", settings, setSettings);
	const [detail, setDetail] = useState<Saved | null>(null);
	useEffect(
		() => () => {
			stop.current = true;
		},
		[],
	);

	useEffect(() => {
		if (!user?.isAdmin) return;
		if (!settings) {
			catalogs().delete(user);
			return;
		}
		catalogs().set(user, {
			...settings,
			days: [],
			employees: [],
			defaults: [],
			existing: [],
		});
	}, [user, settings]);

	useEffect(() => {
		let active = true;
		setError("");
		setDays([]);
		setIssues(new Map());
		setOverrides(new Map());
		if (period && (!from || !to || from > to)) {
			setError(
				!from || !to
					? "Chọn đủ Từ ngày và Đến ngày."
					: "Từ ngày không được sau Đến ngày.",
			);
			setLoading(false);
			return;
		}
		setLoading(true);
		// Bỏ lượt đã bị hủy trước khi gửi yêu cầu, kể cả khi StrictMode chạy lại effect.
		queueMicrotask(async () => {
			if (!active) return;
			try {
				const data = await repo.settings(from, to, code);
				if (!active) return;
				setSettings(data);
				const selected = initDays(data.days ?? [], data);
				setDays(selected);
				if (selected.length) setVehicle(selected[0].vehicle);
			} catch (e) {
				if (!active) return;
				if (!code || (e instanceof ApiError && [401, 403].includes(e.status)))
					setSettings(null);
				setError(
					e instanceof Error ? e.message : "Không tải được dữ liệu tính xăng.",
				);
			} finally {
				if (active) setLoading(false);
			}
		});
		return () => {
			active = false;
		};
	}, [code, from, to, period]);

	function editRoute(row: Saved) {
		resetMessages();
		setIssues(new Map());
		setEditSession({ row, draft: { days, vehicle, region, overrides } });
		setDays([row]);
		setVehicle(row.vehicle);
		setRegion(row.region ?? DEFAULT_REGION);

		setOverrides(savedInputs(row));
	}
	function closeEdit() {
		if (!editSession) return;
		setIssues(new Map());
		const { draft } = editSession;
		setDays(draft.days);
		setVehicle(draft.vehicle);
		setRegion(draft.region);
		setOverrides(draft.overrides);
		setEditSession(null);
		setError("");
	}

	const selectedFrom = editing?.date ?? period?.from ?? settings?.from ?? "";
	const selectedTo = editing?.date ?? period?.to ?? settings?.to ?? "";
	const selectedCode = editing?.code ?? settings?.ownCode ?? code;
	const sourceDays = useMemo(
		() => new Map(settings?.days?.map((day) => [dayKey(day), day])),
		[settings?.days],
	);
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
	const needsAddress = previews.some(({ legs }) =>
		legs.some(
			(leg) =>
				(leg.kind === "empty" || leg.kind === "unresolved") &&
				needsDistanceCheck(leg),
		),
	);
	function selectVehicle(next: VehicleType) {
		if (next !== vehicle) setIssues(new Map());
		setVehicle(next);
	}
	useKnownDistances(previews, loading || busy, setCache, proofs);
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
			setIssues(new Map());

			const failures = settings?.configured
				? await lookupDistances(tasks, {
						stopped: () => stop.current,
						onProgress: setProgress,
						onResult: (key, value, cleared, proof) => {
							if (proof) proofs.current.set(key, proof);
							if (cleared.length)
								setOverrides((current) => {
									const next = new Map(current);
									for (const id of cleared) next.delete(id);
									return next;
								});
							setCache((old) => new Map(old).set(key, value));
						},
					})
				: new Map(
						Array.from(tasks.keys(), (key) => [
							key,
							personal
								? "Chưa cấu hình VietMap. Hãy liên hệ quản trị viên."
								: "Chưa cấu hình VietMap. Hãy kết nối VietMap hoặc nhập km bằng tay.",
						]),
					);
			if (stop.current) {
				setNotice("Đã dừng. Các chặng tính xong vẫn được giữ.");
				return;
			}
			setIssues(distanceIssues(previews, failures));
		});

	const refreshLeg = (leg: Segment & { id: string }, number: number) =>
		run(async () => {
			if (personal || leg.kind !== "route") return;
			const { km } = await repo.estimate(leg, true).catch((e: unknown) => {
				const reason =
					e instanceof Error ? e.message : "Không lấy được km từ VietMap.";
				throw new Error(
					`${formatDate(leg.date)} · Chặng ${number} (${pointLabel(leg.fromIndex)} → ${pointLabel(leg.toIndex)}) · ${reason} Vẫn giữ số km cũ.`,
				);
			});
			setCache((old) => new Map(old).set(leg.key, km));
			setOverrides((old) => {
				const next = new Map(old);
				next.delete(leg.id);
				return next;
			});
			setNotice(
				`Đã tra lại VietMap và ghi nhớ ${km.toLocaleString("vi-VN")} km cho chặng này.`,
			);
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
						priceSyncPending: data.priceSyncPending,
					}
				: data,
		);
	};
	const save = () =>
		run(async () => {
			if (!canSave || settings?.priceSyncPending) return;
			// Khi lưu một phần, ngày hoàn tất có thể nằm sau một ngày còn thiếu.
			// Lấy xác nhận VietMap từ chính các chặng của ngày đó.
			const rows = personal
				? previews.flatMap(({ result, legs }) =>
						result
							? [
									{
										...result,
										proofs: legs.map(
											(leg) => proofs.current.get(leg.key) ?? null,
										),
									},
								]
							: [],
					)
				: complete;
			const { saved: count } = await (editing
				? repo.update(editing, complete[0])
				: repo.save(rows)
			).catch(async (cause) => {
				if (cause instanceof ApiError && cause.status === 409) list.reload();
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
			list.reload();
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
				const source = editing ?? sourceDays.get(dayKey(day));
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
		selectVehicle(type);
	};

	return {
		settings,
		loading,
		error,
		notice,
		locked: loading || busy,
		selection: {
			personal,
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
		setVehicle: selectVehicle,
		saveConsumption,
		priceSaved: async (next: SalesRegion) => {
			await refreshRates();
			setRegion(next);
		},
		history: {
			list,
			detail,
			setDetail,
			onDelete,
			onEdit: editRoute,
		},
		itinerary: {
			...summary,
			sourceDays,
			canSave: canSave && !settings?.priceSyncPending,
			openSaved,
			updatePoint,
			setKm,
			save,
			closeEdit,
		},
		lookup: {
			issues,
			refreshLeg,
			progress,
			canCalculate: tasks.size > 0 || needsAddress,
			calculate,
			stop: () => {
				stop.current = true;
			},
		},
	};
}
export type SalesFuelSelection = ReturnType<typeof useSalesFuel>["selection"];
