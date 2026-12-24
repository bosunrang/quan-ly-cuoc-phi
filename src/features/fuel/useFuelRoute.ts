import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
	locationType,
	sameLocation,
	withRecalculatedLeg,
} from "../../domain/fuel/fuel.distance";
import {
	decimal,
	type FuelRecord,
	type Leg,
	legsForRecord,
	newLeg,
	routeSummary,
} from "../../domain/fuel/fuel.draft";
import {
	type FuelData,
	fuelRepository,
} from "../../domain/fuel/fuel.repository";

export function useFuelRoute(
	data: FuelData | null,
	editingRecord: FuelRecord | null,
	setError: (message: string | null) => void,
) {
	const [employeeId, setEmployeeId] = useState(() =>
			String(data?.currentEmployee?.id ?? ""),
		),
		[originOverride, setOriginOverride] = useState<string | null>(null),
		[legs, setLegs] = useState<Leg[]>(() => [newLeg()]),
		[estimatingLegId, setEstimatingLegId] = useState<string | null>(null);
	const distances = data?.distances ?? [];
	useEffect(() => {
		if (data?.isAdmin === false) {
			setEmployeeId(String(data.currentEmployee?.id ?? ""));
		}
	}, [data?.currentEmployee?.id, data?.isAdmin]);
	const originForEmployee = (id: string) => {
		// Giữ điểm đi đã lưu nếu hồ sơ nhân viên thay đổi sau lần tính này.
		if (editingRecord && String(editingRecord.employeeId ?? "") === id) {
			const saved = editingRecord.legs?.[0]?.from;
			if (saved?.trim()) return saved;
		}
		if (!id) return "";
		return (
			data?.locations
				.find((item) => item.type === "employee" && item.id === Number(id))
				?.address.trim() ?? ""
		);
	};
	// Chuỗi rỗng là thao tác xóa để nhập lại. Chỉ null mới dùng địa chỉ mặc định.
	const origin = originOverride ?? originForEmployee(employeeId);
	const currentOrigin = useRef(origin);
	useLayoutEffect(() => {
		currentOrigin.current = origin;
	}, [origin]);
	const summary = routeSummary(legs, origin);
	const { routeLegs } = summary;
	const setLeg = (index: number, patch: Partial<Leg>) =>
		setLegs((rows) =>
			rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
		);
	const setDestination = (
		index: number,
		destination: string,
		allowLegacyRouteMatch = false,
		location?: FuelData["locations"][number],
	) => {
		setLegs((rows) => {
			const leg = rows[index];
			if (!leg) return rows;
			const changed = !sameLocation(leg.destination, destination);
			const next = rows.slice();
			next[index] = {
				...leg,
				destination,
				toCustomerId: location?.type === "customer" ? location.id : undefined,
				toCarrierId: location?.type === "carrier" ? location.id : undefined,
			};
			if (!changed && leg.km) return next;

			// Khi đổi B, km cũ của B → C không được dùng ngược cho A → B mới.
			const following = next[index + 1];
			if (changed && following) {
				next[index + 1] = { ...following, km: "", source: undefined };
			}
			const updated = withRecalculatedLeg(
				distances,
				next,
				index,
				origin,
				allowLegacyRouteMatch,
			);
			return changed && following
				? withRecalculatedLeg(distances, updated, index + 1, origin)
				: updated;
		});
	};
	const changeOrigin = (value: string | null, id = employeeId) => {
		const nextOrigin = value ?? originForEmployee(id);
		setOriginOverride(value);
		if (!sameLocation(origin, nextOrigin)) {
			setLegs((rows) => withRecalculatedLeg(distances, rows, 0, nextOrigin));
		}
	};
	const changeEmployee = (id: string) => {
		setEmployeeId(id);
		changeOrigin(null, id);
	};
	const removeLeg = (index: number) =>
		setLegs((rows) =>
			withRecalculatedLeg(
				distances,
				rows.filter((_, i) => i !== index),
				index,
				origin,
			),
		);
	const estimateAllLegs = async () => {
		const routeWithMissingPlace = routeLegs.find(
			(leg) => !leg.from.trim() || !leg.to.trim(),
		);
		if (routeWithMissingPlace) {
			setError(
				"Hoàn thành điểm đi và điểm đến của mọi chặng trước khi cập nhật km.",
			);
			return;
		}
		const missingAddress = (data?.locations ?? []).find(
			(item) =>
				!item.address.trim() &&
				routeLegs.some(
					(leg) =>
						sameLocation(item.name, leg.from) ||
						sameLocation(item.name, leg.to),
				),
		);
		if (missingAddress) {
			setError(
				`${locationType[missingAddress.type]} “${missingAddress.name}” chưa có địa chỉ. Hãy bổ sung địa chỉ vào ô trước khi tính bằng VietMap.`,
			);
			return;
		}
		setEstimatingLegId("all");
		const estimated = new Map<
			string,
			{ from: string; destination: string; km: string; source: string }
		>();
		let failed = false;
		let failureMessage = "";
		for (let index = 0; index < legs.length; index += 1) {
			const from = index ? legs[index - 1].destination : origin;
			const destination = legs[index].destination;
			if (!from.trim() || !destination.trim()) continue;
			// Giữ nguyên km đã có (từ chặng đã lưu hoặc do người dùng nhập tay).
			// Nhờ đó, thêm B → C chỉ gọi VietMap cho B → C, không làm thay đổi A → B.
			if (decimal(legs[index].km) > 0) continue;
			try {
				// Người dùng vừa xóa km nên cần lấy lại kết quả trực tiếp từ VietMap,
				// không dùng quãng đường cũ mà ứng dụng đã lưu.
				const result = await fuelRepository.estimateRoute(
					from,
					destination,
					true,
				);
				estimated.set(legs[index].id, {
					from,
					destination,
					km: String(result.km),
					source: result.source,
				});
			} catch (cause) {
				failed = true;
				failureMessage =
					cause instanceof Error ? cause.message : "Không lấy được km tự động.";
			}
		}
		// Gọi VietMap có thể mất vài chục giây; người dùng vẫn sửa được lộ trình
		// trong lúc chờ. Chỉ điền km vào chặng còn đúng điểm đi/đến và chưa có km,
		// không ghi đè những gì người dùng vừa thay đổi.
		const latestOrigin = currentOrigin.current;
		setLegs((current) =>
			current.map((leg, index) => {
				const result = estimated.get(leg.id);
				if (!result) return leg;
				const unchanged =
					leg.destination === result.destination &&
					(index ? current[index - 1].destination : latestOrigin) ===
						result.from &&
					!(decimal(leg.km) > 0);
				return unchanged
					? { ...leg, km: result.km, source: result.source }
					: leg;
			}),
		);
		setEstimatingLegId(null);
		setError(
			failed ? failureMessage || "Một vài chặng chưa lấy được km." : null,
		);
	};
	function resetRoute() {
		setOriginOverride(null);
		setLegs([newLeg()]);
	}
	function restoreRoute(record: FuelRecord) {
		setOriginOverride(null);
		setEmployeeId(String(record.employeeId ?? ""));
		setLegs(legsForRecord(record));
	}
	return {
		employeeId,
		changeEmployee,
		legs,
		setLegs,
		origin,
		changeOrigin,
		setLeg,
		setDestination,
		removeLeg,
		estimateAllLegs,
		estimatingLegId,
		summary,
		resetRoute,
		restoreRoute,
	};
}
