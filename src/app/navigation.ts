import {
	ArrowUpDown,
	Boxes,
	Building2,
	ClipboardPenLine,
	Database,
	Fuel,
	LayoutGrid,
	type LucideIcon,
	Settings,
	Truck,
	User,
	Users,
} from "lucide-react";
import type { PageId } from "../types";

export interface NavItem {
	id: PageId;
	label: string;
	icon: LucideIcon;
}

export interface NavGroup {
	label: string;
	items: NavItem[];
}

/**
 * Toàn bộ thẻ của ứng dụng.
 *
 * Thanh điều hướng chỉ hiện những thẻ mà máy chủ đã cấp cho người đang đăng
 * nhập — ẩn menu không phải là phân quyền, máy chủ vẫn kiểm tra lại ở mỗi
 * yêu cầu. Thêm mục ở đây phải thêm cả vào `PAGES` trong server/permissions.cjs.
 */
export const navGroups: NavGroup[] = [
	{
		label: "Theo dõi & vận hành",
		items: [
			{ id: "dashboard", label: "Tổng quan", icon: LayoutGrid },
			{ id: "entries", label: "Nhập chi phí gửi hàng", icon: ClipboardPenLine },
			{ id: "fuel", label: "Tính giá xăng", icon: Fuel },
		],
	},
	{
		label: "Dữ liệu",
		items: [
			{ id: "misa", label: "Dữ liệu MISA", icon: Database },
			{ id: "customers", label: "Khách hàng", icon: Building2 },
			{ id: "employees", label: "Nhân viên", icon: User },
			{ id: "carriers", label: "Nhà xe", icon: Truck },
		],
	},
	{
		label: "Báo cáo",
		items: [
			{ id: "reports_employee", label: "Cước gửi hàng", icon: Boxes },
			{
				id: "reports_carrier",
				label: "Cước chênh lệch",
				icon: ArrowUpDown,
			},
		],
	},
	{
		label: "Hệ thống",
		items: [
			{ id: "users", label: "Người dùng", icon: Users },
			{ id: "settings", label: "Cài đặt", icon: Settings },
		],
	},
];

/** Chỉ giữ lại nhóm và mục mà người dùng được phép mở. */
export function visibleGroups(pages: PageId[]): NavGroup[] {
	return navGroups
		.map((group) => ({
			...group,
			items: group.items.filter((item) => pages.includes(item.id)),
		}))
		.filter((group) => group.items.length > 0);
}
