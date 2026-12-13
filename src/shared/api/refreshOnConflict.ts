import { ApiError } from "./client";

// Tải lại danh sách khi bản đang sửa đã thay đổi hoặc bị xóa.
// Giữ nguyên nội dung biểu mẫu và chuyển lỗi cho nơi hiển thị.
export async function refreshOnConflict<T>(
	write: () => Promise<T>,
	refresh: () => Promise<void>,
) {
	try {
		return await write();
	} catch (cause) {
		if (
			cause instanceof ApiError &&
			(cause.status === 404 ||
				cause.code === "ENTRY_CHANGED" ||
				cause.code === "FUEL_RECORD_CHANGED")
		)
			await refresh();
		throw cause;
	}
}
