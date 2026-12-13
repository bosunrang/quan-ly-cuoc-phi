import { useEffect } from "react";

// Sau khi xóa dòng cuối, yêu cầu lại trang cuối còn dữ liệu với cùng bộ lọc.
export function usePageCount(
	total: number,
	size: number,
	page: number,
	setPage: (page: number) => void,
) {
	const count = Math.max(1, Math.ceil(total / size));
	useEffect(() => {
		if (page > count) setPage(count);
	}, [count, page, setPage]);
	return count;
}
