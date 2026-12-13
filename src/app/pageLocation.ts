import type { PageId } from "../types";

// Trang đang mở nằm trên phần # của địa chỉ (ví dụ /#/entries): tải lại trang
// vẫn ở đúng thẻ, nút Back/Forward của trình duyệt chuyển giữa các thẻ, và máy
// chủ không cần biết gì vì phần # không được gửi đi.
const PREFIX = "#/";

/** Thẻ ghi trên địa chỉ, chỉ khi người dùng được mở thẻ đó. */
export function pageFromHash(
	hash: string,
	allowed: readonly PageId[],
): PageId | null {
	if (!hash.startsWith(PREFIX)) return null;
	let key: string;
	try {
		key = decodeURIComponent(hash.slice(PREFIX.length));
	} catch {
		return null;
	}
	return (allowed as readonly string[]).includes(key) ? (key as PageId) : null;
}

export const hashForPage = (page: PageId): string => `${PREFIX}${page}`;
