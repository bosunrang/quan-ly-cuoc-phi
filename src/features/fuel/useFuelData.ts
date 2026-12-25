import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	type FuelData,
	fuelRepository,
} from "../../domain/fuel/fuel.repository";
import { ApiError } from "../../shared/api/client";
import { userSnapshots } from "../../shared/lib/pageCache";
import { usePageCount } from "../../shared/lib/usePageCount";
import type { CurrentUser } from "../../types";
import { usePriceSync } from "./usePriceSync";

const HISTORY_PAGE_SIZE = 10;
// Mỗi lần đăng nhập có đối tượng user mới, kể cả khi đăng nhập lại cùng tài khoản.
// Chỉ giữ trang đầu chưa lọc trong RAM, không giữ lộ trình đang nhập.
const firstPages = userSnapshots<CurrentUser, FuelData>();

export function useFuelData(user?: CurrentUser) {
	const [data, setData] = useState<FuelData | null>(() =>
			user ? (firstPages().get(user) ?? null) : null,
		),
		[refreshing, setRefreshing] = useState(Boolean(data)),
		[error, setError] = useState<string | null>(null),
		[historyEmployeeId, setHistoryEmployeeId] = useState(""),
		[historyRange, setHistoryRange] = useState({ from: "", to: "" }),
		[historyPage, setHistoryPage] = useState(1);
	usePriceSync("fuel", data, setData);
	// Danh mục (địa điểm, giá, quãng đường) khá nặng và hiếm khi đổi: chỉ tải
	// khi mở trang hoặc sau thao tác làm đổi danh mục. Chuyển trang/lọc lịch sử
	// chỉ tải lại phần lịch sử.
	const historyParams = useMemo(
		() => ({
			limit: HISTORY_PAGE_SIZE,
			offset: (historyPage - 1) * HISTORY_PAGE_SIZE,
			employeeId: historyEmployeeId,
			...historyRange,
		}),
		[historyEmployeeId, historyPage, historyRange],
	);
	const historyParamsRef = useRef<typeof historyParams | null>(null);
	// Chỉ lưu kết quả đúng với bộ lọc đã trả về, tránh gắn trang 2 vào trang 1.
	const [displayedParams, setDisplayedParams] = useState<
		typeof historyParams | null
	>(data ? historyParams : null);
	useEffect(() => {
		if (!user || !data || refreshing) return;
		const params = displayedParams;
		if (
			params &&
			!params.offset &&
			!params.employeeId &&
			!params.from &&
			!params.to
		)
			firstPages().set(user, data);
	}, [data, refreshing, user, displayedParams]);
	// Lọc lịch sử chỉ thay phần bản ghi. Tải toàn trang thay cả danh mục và lịch sử.
	const [historyError, setHistoryError] = useState<string | null>(null);
	const recordsRequest = useRef(0);
	const catalogRequest = useRef(0);
	const load = useCallback(
		async (opening = false) => {
			const params = historyParamsRef.current;
			if (!params) return;
			const requestId = ++recordsRequest.current;
			catalogRequest.current = requestId;
			try {
				const next = await fuelRepository.list(params);
				if (catalogRequest.current !== requestId) return;
				if (recordsRequest.current === requestId) {
					setDisplayedParams(params);
					setHistoryError(null);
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
				if (recordsRequest.current === requestId) setError(null);
			} catch (cause) {
				if (catalogRequest.current !== requestId) return;
				if (
					opening ||
					(cause instanceof ApiError && [401, 403].includes(cause.status))
				) {
					if (user) firstPages().delete(user);
					setData(null);
				}
				setError(
					cause instanceof Error ? cause.message : "Không tải được dữ liệu.",
				);
			} finally {
				if (catalogRequest.current === requestId) setRefreshing(false);
			}
		},
		[user],
	);
	const loadHistory = useCallback(async () => {
		setHistoryError(null);
		const requestId = ++recordsRequest.current;
		try {
			const history = await fuelRepository.history(historyParams);
			if (recordsRequest.current !== requestId) return;
			setDisplayedParams(historyParams);
			setData((current) => (current ? { ...current, ...history } : current));
			setError(null);
		} catch (cause) {
			if (recordsRequest.current !== requestId) return;
			setDisplayedParams(null);
			setHistoryError(
				cause instanceof Error ? cause.message : "Không tải được lịch sử.",
			);
		}
	}, [historyParams]);
	// Lịch sử đã đi kèm danh mục. StrictMode chạy lại effect với cùng tham số.
	useEffect(() => {
		const previous = historyParamsRef.current;
		if (previous === historyParams) return;
		historyParamsRef.current = historyParams;
		if (!previous) void load(true);
		else void loadHistory();
	}, [historyParams, load, loadHistory]);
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
		refreshing,
		error,
		setError,
		load,
		loadHistory,
		updateProfiles,
		history: {
			matches: displayedParams === historyParams,
			historyError,
			historyRange,
			setHistoryRange,
			// Máy chủ đã giới hạn lịch sử của nhân viên theo phiên đăng nhập.
			historyEmployeeId: data?.isAdmin
				? historyEmployeeId
				: String(data?.currentEmployee?.id ?? ""),
			setHistoryEmployeeId,
			historyPage,
			setHistoryPage,
			historyPageCount,
			historyPageSize: HISTORY_PAGE_SIZE,
			historyRecords,
		},
	};
}
