import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginationProps {
	page: number;
	pageCount: number;
	onPageChange: (page: number) => void;
	/** Mô tả cho trình đọc màn hình, ví dụ "Phân trang khách hàng". */
	label: string;
	/** Hiển thị khoảng kết quả bên trái kể cả khi chỉ có một trang. */
	range?: { total: number; size: number; itemLabel: string };
}

/** Thanh chuyển trang dùng chung. Mặc định ẩn khi chỉ có một trang. */
export function Pagination({
	page,
	pageCount,
	onPageChange,
	label,
	range,
}: PaginationProps) {
	if (!range && pageCount <= 1) return null;
	const number = (n: number) => n.toLocaleString("vi-VN");
	return (
		<nav
			className={`pagination pagination-footer${range ? " pagination-range" : ""}`}
			aria-label={label}
		>
			{range && (
				<span role="status">
					{number(range.total ? (page - 1) * range.size + 1 : 0)}–
					{number(Math.min(page * range.size, range.total))} /{" "}
					{number(range.total)} {range.itemLabel}
				</span>
			)}
			<button
				type="button"
				title="Trang trước"
				aria-label="Trang trước"
				disabled={page <= 1}
				onClick={() => onPageChange(Math.max(1, page - 1))}
			>
				<ChevronLeft size={16} />
			</button>
			{range ? (
				<span>
					<strong>{number(page)}</strong> / {number(pageCount)}
				</span>
			) : (
				<span>
					Trang {page}/{pageCount}
				</span>
			)}
			<button
				type="button"
				title="Trang sau"
				aria-label="Trang sau"
				disabled={page >= pageCount}
				onClick={() => onPageChange(Math.min(pageCount, page + 1))}
			>
				<ChevronRight size={16} />
			</button>
		</nav>
	);
}
