import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { storedFuelPrice } from "../../domain/fuel/fuel.draft";
import {
	type FuelData,
	fuelRepository,
} from "../../domain/fuel/fuel.repository";
import { usePageCount } from "../../shared/lib/usePageCount";

const HISTORY_PAGE_SIZE = 10;
export function useFuelData(
	periodTo: string,
	setFuelPrice: (value: string) => void,
) {
	const [data, setData] = useState<FuelData | null>(null),
		[error, setError] = useState<string | null>(null),
		[historyEmployeeId, setHistoryEmployeeId] = useState(""),
		[historyPage, setHistoryPage] = useState(1);
	const initialPeriodTo = useRef(periodTo);
	const hasLoadedInitialPrice = useRef(false);
	// Danh mục (địa điểm, giá, quãng đường) khá nặng và hiếm khi đổi: chỉ tải
	// khi mở trang hoặc sau thao tác làm đổi danh mục. Chuyển trang/lọc lịch sử
	// chỉ tải lại phần lịch sử.
	const historyParams = useMemo(
		() => ({
			limit: HISTORY_PAGE_SIZE,
			offset: (historyPage - 1) * HISTORY_PAGE_SIZE,
			employeeId: historyEmployeeId,
		}),
		[historyEmployeeId, historyPage],
	);
	const historyParamsRef = useRef(historyParams);
	historyParamsRef.current = historyParams;
	// Một bộ đếm chung: kết quả lịch sử cũ về muộn không đè kết quả mới hơn.
	const recordsRequest = useRef(0);
	const load = useCallback(async () => {
		const requestId = recordsRequest.current + 1;
		recordsRequest.current = requestId;
		try {
			const next = await fuelRepository.list(historyParamsRef.current);
			if (!hasLoadedInitialPrice.current) {
				setFuelPrice(storedFuelPrice(next.prices, initialPeriodTo.current));
				hasLoadedInitialPrice.current = true;
			}
			setData((current) =>
				recordsRequest.current === requestId || !current
					? next
					: {
							...next,
							records: current.records,
							recordsTotal: current.recordsTotal,
						},
			);
			setError(null);
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : "Không tải được dữ liệu.",
			);
		}
	}, [setFuelPrice]);
	const loadHistory = useCallback(async () => {
		const requestId = recordsRequest.current + 1;
		recordsRequest.current = requestId;
		try {
			const history = await fuelRepository.history(historyParams);
			if (recordsRequest.current !== requestId) return;
			setData((current) => (current ? { ...current, ...history } : current));
			setError(null);
		} catch (cause) {
			if (recordsRequest.current !== requestId) return;
			setError(
				cause instanceof Error ? cause.message : "Không tải được lịch sử.",
			);
		}
	}, [historyParams]);
	useEffect(() => {
		void load();
	}, [load]);
	// Lần đầu lịch sử đã đi kèm danh mục; từ đó chỉ tải lại phần lịch sử.
	const historyReady = useRef(false);
	useEffect(() => {
		if (!historyReady.current) {
			historyReady.current = true;
			return;
		}
		void loadHistory();
	}, [loadHistory]);
	useEffect(() => {
		if (!data?.isAdmin && data?.currentEmployee) {
			setHistoryEmployeeId(String(data.currentEmployee.id));
		}
	}, [data?.currentEmployee, data?.isAdmin]);
	const historyRecords = data?.records ?? [];
	const historyPageCount = usePageCount(
		data?.recordsTotal ?? 0,
		HISTORY_PAGE_SIZE,
		historyPage,
		setHistoryPage,
	);
	function updateProfiles(profiles: FuelData["consumptionProfiles"]) {
		setData((current) =>
			current ? { ...current, consumptionProfiles: profiles } : current,
		);
	}
	return {
		data,
		error,
		setError,
		load,
		loadHistory,
		updateProfiles,
		history: {
			historyEmployeeId,
			setHistoryEmployeeId,
			historyPage,
			setHistoryPage,
			historyPageCount,
			historyPageSize: HISTORY_PAGE_SIZE,
			historyRecords,
		},
	};
}
