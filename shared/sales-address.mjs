// Tách theo phương tiện, chiều đi và địa điểm cụ thể. Không phụ thuộc nhân viên, ngày hay giá xăng.
export function salesRouteKey(vehicle, from, to, fromRef, toRef) {
	return JSON.stringify([vehicle, from.trim(), to.trim(), fromRef, toRef]);
}

// CRM có thể lặp thông báo trong một ô, kể cả khi không có khoảng trắng ở giữa.
export function isMissingLocation(address) {
	const text = address
		.normalize("NFD")
		.toLowerCase()
		.replace(/đ/g, "d")
		.replace(/[\u0300-\u036f\s.,;:!?…–—-]/g, "");
	return (
		!text ||
		/^(?:(?:khong|chua)(?:tim(?:thay|duoc)|xacdinh(?:duoc)?)vitri)+$/.test(text)
	);
}

// Dùng chung khi lập tuyến trên giao diện và khi xác thực km trên máy chủ.
export function segmentKind(from, to, fromRef, toRef) {
	if (!from || !to) return "empty";
	if (isMissingLocation(from) || isMissingLocation(to)) return "unresolved";
	return from === to && fromRef === toRef ? "same" : "route";
}

// Bản cũ lưu thêm một chặng trước và sau các lượt check-in.
export function isLegacyRoute({ visits, distances }) {
	return distances.length === visits.length + 1;
}

// Lịch sử và bảng kê phải nối cùng các điểm, giữ chỉ số gốc để sửa lộ trình.
export function savedRoutePoints(day) {
	if (isLegacyRoute(day)) {
		return [
			{ time: "", address: "Điểm đầu (bản cũ)" },
			...day.visits,
			{ time: "", address: "Điểm cuối (bản cũ)" },
		];
	}
	return day.visits.flatMap((visit, pointIndex) =>
		visit.skipped ? [] : [{ ...visit, pointIndex }],
	);
}
