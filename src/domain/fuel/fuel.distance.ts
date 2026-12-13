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
	const routeLocationMatches = (left: string, right: string) =>
		sameLocation(left, right) ||
		(allowLegacyRouteMatch && compatibleLocation(left, right));
	const liveDirect = rows.find((leg, legIndex) => {
		const legFrom = legIndex ? rows[legIndex - 1].destination : routeOrigin;
		return (
			legIndex !== skipIndex &&
			decimal(leg.km) > 0 &&
			routeLocationMatches(legFrom, from) &&
			routeLocationMatches(leg.destination, destination)
		);
	});
	const liveReverse = rows.find((leg, legIndex) => {
		const legFrom = legIndex ? rows[legIndex - 1].destination : routeOrigin;
		return (
			legIndex !== skipIndex &&
			decimal(leg.km) > 0 &&
			routeLocationMatches(legFrom, destination) &&
			routeLocationMatches(leg.destination, from)
		);
	});
	const saved = distances.find(
		(item) =>
			routeLocationMatches(item.from, from) &&
			routeLocationMatches(item.to, destination),
	);
	const reverseSaved = distances.find(
		(item) =>
			routeLocationMatches(item.from, destination) &&
			routeLocationMatches(item.to, from),
	);
	const found = liveDirect ?? liveReverse ?? saved ?? reverseSaved;
	const source = liveDirect
		? "Chặng vừa nhập trong lộ trình"
		: liveReverse
			? "Chặng ngược vừa nhập trong lộ trình"
			: saved
				? "Chặng đã lưu trong ứng dụng"
				: reverseSaved
					? "Chặng ngược đã lưu trong ứng dụng"
					: undefined;
	return found ? { km: String(found.km), source } : null;
};

/**
 * Điểm đi của chặng `index` vừa đổi (xóa chặng trước, đổi điểm đến chặng
 * trước hoặc đổi điểm xuất phát): km cũ thuộc về tuyến khác nên phải bỏ, rồi
 * dùng lại km đã biết của tuyến mới nếu có; nếu không, để trống cho người
 * dùng nhập hoặc bấm cập nhật km.
 */
export const withRecalculatedLeg = (
	distances: FuelData["distances"],
	rows: Leg[],
	index: number,
	routeOrigin: string,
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
					false,
					index,
				)
			: null;
	return rows.map((row, i) =>
		i === index
			? { ...row, km: reused?.km ?? "", source: reused?.source }
			: row,
	);
};
