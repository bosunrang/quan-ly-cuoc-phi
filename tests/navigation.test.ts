import { describe, expect, it } from "vitest";
import { navGroups, visibleGroups } from "../src/app/navigation";
import { pageConfig } from "../src/app/pageConfig";
import type { PageId } from "../src/types";

describe("thanh điều hướng theo quyền", () => {
	it("nhân viên chỉ được cấp thẻ nhập cước thì chỉ thấy nhóm Vận hành", () => {
		const groups = visibleGroups(["entries"]);
		expect(groups).toHaveLength(1);
		expect(groups[0].label).toBe("Vận hành");
		expect(groups[0].items.map((item) => item.id)).toEqual(["entries"]);
	});

	it("không cấp thẻ nào thì không hiện nhóm nào", () => {
		expect(visibleGroups([])).toEqual([]);
	});

	it("Admin thấy đủ mọi nhóm", () => {
		const all = navGroups.flatMap((group) =>
			group.items.map((item) => item.id),
		) as PageId[];
		expect(visibleGroups(all).flatMap((group) => group.items)).toHaveLength(
			all.length,
		);
	});

	it("giữ đúng cấu trúc menu nghiệp vụ đã duyệt", () => {
		expect(
			navGroups.map((group) => ({
				label: group.label,
				items: group.items.map((item) => item.label),
			})),
		).toEqual([
			{ label: undefined, items: ["Tổng quan"] },
			{
				label: "Vận hành",
				items: [
					"Nhập chi phí gửi hàng",
					"Tính xăng giao hàng",
					"Tính xăng kinh doanh",
				],
			},
			{
				label: "Báo cáo",
				items: ["Cước gửi hàng", "Cước chênh lệch", "Xăng kinh doanh"],
			},
			{
				label: "Danh mục",
				items: [
					"Khách hàng",
					"Nhà xe",
					"Nhân viên",
					"Dữ liệu MISA",
					"Dữ liệu CRM",
				],
			},
			{
				label: "Hệ thống",
				items: ["Người dùng", "Cài đặt"],
			},
		]);
	});
});

describe("cấu hình trang", () => {
	it("mọi mục điều hướng đều có tiêu đề và mô tả", () => {
		for (const item of navGroups.flatMap((group) => group.items)) {
			expect(pageConfig[item.id]?.title, item.id).toBeTruthy();
			expect(pageConfig[item.id]?.subtitle, item.id).toBeTruthy();
		}
	});

	it("trang báo cáo cước gửi hàng dùng tên mới", () => {
		expect(pageConfig.reports_employee.title).toBe("Báo cáo cước gửi hàng");
	});
});
