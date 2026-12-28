import {
	ArrowUpDown,
	Boxes,
	Building2,
	ClipboardPenLine,
	Database,
	Fuel,
	LayoutGrid,
	type LucideIcon,
	Route,
	Settings,
	Truck,
	User,
	Users,
} from "lucide-react";
import pageLabels from "../../shared/page-labels.json";
import type { PageId } from "../types";

export interface NavItem {
	id: PageId;
	label: string;
	icon: LucideIcon;
}

export interface NavGroup {
	label?: string;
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
		items: [{ id: "dashboard", label: pageLabels.dashboard, icon: LayoutGrid }],
	},
	{
		label: "Vận hành",
		items: [
			{ id: "entries", label: pageLabels.entries, icon: ClipboardPenLine },
			{ id: "fuel", label: pageLabels.fuel, icon: Fuel },
			{ id: "sales_fuel", label: pageLabels.sales_fuel, icon: Fuel },
		],
	},
	{
		label: "Báo cáo",
		items: [
			{
				id: "reports_employee",
				label: pageLabels.reports_employee,
				icon: Boxes,
			},
			{
				id: "reports_carrier",
				label: pageLabels.reports_carrier,
				icon: ArrowUpDown,
			},
			{
				id: "reports_sales_fuel",
				label: pageLabels.reports_sales_fuel,
				icon: Route,
			},
		],
	},
	{
		label: "Danh mục",
		items: [
			{ id: "customers", label: pageLabels.customers, icon: Building2 },
			{ id: "carriers", label: pageLabels.carriers, icon: Truck },
			{ id: "employees", label: pageLabels.employees, icon: User },
			{ id: "misa", label: pageLabels.misa, icon: Database },
			{ id: "crm", label: pageLabels.crm, icon: Database },
		],
	},
	{
		label: "Hệ thống",
		items: [
			{ id: "users", label: pageLabels.users, icon: Users },
			{ id: "settings", label: pageLabels.settings, icon: Settings },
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
