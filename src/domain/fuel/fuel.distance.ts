import { normalizeText } from "../../shared/lib/text";
import { decimal, type Leg } from "./fuel.draft";
import type { FuelData } from "./fuel.repository";

const locationKey = normalizeText;
const LOCATION_MATCH_MIN_LENGTH = 12;
export const sameLocation = (left: string, right: string) =>
	locationKey(left) === locationKey(right);
const compatibleLocation = (left: string, right: string) => {
	const leftKey = locationKey(left);
	const rightKey = locationKey(right);
	if (leftKey === rightKey) return true;
	const [shorter, longer] =
		leftKey.length < rightKey.length
			? [leftKey, rightKey]
			: [rightKey, leftKey];
	return (
		shorter.length >= LOCATION_MATCH_MIN_LENGTH && longer.includes(shorter)
	);
};
export const locationType = {
	customer: "Khách hàng",
	carrier: "Nhà xe",
	employee: "Nhân viên",
} as const;

/**
 * VietMap định vị POI chính xác hơn khi có cả tên (ví dụ bệnh viện/kho) lẫn
 * địa chỉ. Không được rút gọn về mỗi địa chỉ sau khi người dùng chọn danh mục.
 */
export const locationRouteText = (item: FuelData["locations"][number]) => {
	if (item.type === "carrier" && item.deliveryPoint.trim())
		return item.deliveryPoint.trim();
	const name = item.name.trim();
	const address = item.address.trim();
	if (!name) return address;
	if (!address) return name;
	if (locationKey(address).includes(locationKey(name))) return address;
	return `${name}, ${address}`;
};

/** Km dùng lại được cho chặng from → destination: trong lộ trình hoặc đã lưu. */
export const reusableDistance = (
	distances: FuelData["distances"],
	rows: Leg[],
	routeOrigin: string,
	from: string,
	destination: string,
	allowLegacyRouteMatch = false,
	skipIndex = -1,
) => {
	const findRoute = (matches: typeof sameLocation) => {
		const live = (start: string, end: string) =>
			rows.find(
				(leg, i) =>
					i !== skipIndex &&
					decimal(leg.km) > 0 &&
					matches(i ? rows[i - 1].destination : routeOrigin, start) &&
					matches(leg.destination, end),
			);
		const saved = (start: string, end: string) =>
			distances.find(
				(item) => matches(item.from, start) && matches(item.to, end),
			);

		const direct = live(from, destination);
		if (direct)
			return { km: direct.km, source: "Chặng vừa nhập trong lộ trình" };
		const reverse = live(destination, from);
		if (reverse)
			return { km: reverse.km, source: "Chặng ngược vừa nhập trong lộ trình" };
		const stored = saved(from, destination);
		if (stored)
			return { km: String(stored.km), source: "Chặng đã lưu trong ứng dụng" };
		const storedReverse = saved(destination, from);
		return storedReverse
			? {
					km: String(storedReverse.km),
					source: "Chặng ngược đã lưu trong ứng dụng",
				}
			: null;
	};
	// Chỉ tìm theo địa chỉ rút gọn của dữ liệu cũ nếu không có tuyến khớp chính xác.
	return (
		findRoute(sameLocation) ??
		(allowLegacyRouteMatch ? findRoute(compatibleLocation) : null)
	);
};

/**
 * Khi đổi một trong hai đầu chặng, bỏ qua km cũ của chính chặng đó.
 * Chưa có quãng đường phù hợp thì để trống để nhập tay hoặc lấy từ VietMap.
 */
export const withRecalculatedLeg = (
	distances: FuelData["distances"],
	rows: Leg[],
	index: number,
	routeOrigin: string,
	allowLegacyRouteMatch = false,
) => {
	const leg = rows[index];
	if (!leg) return rows;
	const from = index ? rows[index - 1].destination : routeOrigin;
	const reused =
		from.trim() && leg.destination.trim()
			? reusableDistance(
					distances,
					rows,
					routeOrigin,
					from,
					leg.destination,
					allowLegacyRouteMatch,
					index,
				)
			: null;
	return rows.map((row, i) =>
		i === index
			? { ...row, km: reused?.km ?? "", source: reused?.source }
			: row,
	);
};
