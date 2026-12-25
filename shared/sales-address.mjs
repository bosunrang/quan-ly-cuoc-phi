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
