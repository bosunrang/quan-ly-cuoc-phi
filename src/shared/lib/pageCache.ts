// Chỉ lưu các danh sách mặc định trong RAM. Đổi Map để kết quả về muộn
// của phiên cũ hoặc trước thao tác ghi không thể đi vào bộ nhớ mới.
let pages = new Map<string, unknown>();
export function resetPageCache() {
	pages = new Map();
}
export function pageCache() {
	return pages;
}

// Với các khóa phân biệt theo tham số, mỗi nhóm chỉ giữ lần xem gần nhất.
export function rememberPage(
	cache: Map<string, unknown>,
	key: string,
	data: unknown,
) {
	const separator = key.indexOf(":");
	if (separator >= 0) {
		const prefix = key.slice(0, separator + 1);
		for (const previous of cache.keys())
			if (previous.startsWith(prefix)) cache.delete(previous);
	}
	cache.set(key, data);
}

// Thu hồi cả bản lưu theo tài khoản khi phiên thay đổi hoặc sau thao tác ghi.
export function userSnapshots<K extends object, V>() {
	const sessions = new WeakMap<typeof pages, WeakMap<K, V>>();
	return () => {
		let store = sessions.get(pages);
		if (!store) {
			store = new WeakMap();
			sessions.set(pages, store);
		}
		return store;
	};
}
