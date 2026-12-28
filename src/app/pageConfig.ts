import type { PageId } from "../types";

interface PageMeta {
	title: string;
	subtitle: string;
}

/** Tiêu đề và mô tả hiện trên thanh header của từng thẻ. */
export const pageConfig: Record<PageId, PageMeta> = {
	dashboard: {
		title: "Tổng quan",
		subtitle: "Tình hình cước phí và hoạt động gần đây",
	},
	entries: {
		title: "Nhập chi phí gửi hàng",
		subtitle: "Nhập và theo dõi phiếu cước gửi hàng",
	},
	misa: {
		title: "Dữ liệu MISA",
		subtitle: "Nhập và đối chiếu dữ liệu từ phần mềm MISA",
	},
	crm: {
		title: "Dữ liệu CRM",
		subtitle: "Nhập và tra cứu các lượt check-in của nhân viên kinh doanh",
	},
	employees: {
		title: "Nhân viên",
		subtitle: "Hồ sơ nhân viên giao hàng và kinh doanh",
	},
	customers: {
		title: "Danh sách khách hàng",
		subtitle: "Danh mục khách hàng dùng chung cho mọi phiếu",
	},
	carriers: {
		title: "Danh sách nhà xe",
		subtitle: "Chành xe, địa chỉ, liên hệ và giờ xe chạy",
	},
	fuel: {
		title: "Tính xăng giao hàng",
		subtitle: "Quy đổi chi phí nhiên liệu theo quãng đường",
	},
	sales_fuel: {
		title: "Tính xăng kinh doanh",
		subtitle:
			"Tính tiền xăng từ điểm check-in đầu tiên đến điểm cuối cùng mỗi ngày",
	},
	reports_employee: {
		title: "Báo cáo cước gửi hàng",
		subtitle: "Tổng hợp chi phí giao hàng theo nhân viên và kỳ báo cáo",
	},
	reports_carrier: {
		title: "Báo cáo chênh lệch cước nhà xe",
		subtitle: "Đối chiếu giá thiết lập với cước thực tế theo nhà xe",
	},
	reports_sales_fuel: {
		title: "Báo cáo xăng kinh doanh",
		subtitle:
			"Quãng đường và tiền xăng theo lộ trình đã lưu của nhân viên kinh doanh",
	},
	users: {
		title: "Người dùng & phân quyền",
		subtitle: "Quản lý quyền truy cập theo vai trò.",
	},
	settings: {
		title: "Cài đặt",
		subtitle: "Cấu hình dữ liệu, sao lưu và hiển thị hệ thống",
	},
};
