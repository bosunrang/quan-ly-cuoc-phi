import { FileSpreadsheet } from "lucide-react";
import type { ReactNode } from "react";

export function ReportIntro({
	section,
	children,
}: {
	section: "employee" | "carrier" | "sales-fuel";
	children?: ReactNode;
}) {
	return (
		<section className="panel reports-intro">
			<div className="reports-intro-icon">
				<FileSpreadsheet data-icon="xl" />
			</div>
			<div>
				<h2>
					{section === "sales-fuel"
						? "Bảng kê xăng kinh doanh"
						: section === "employee"
							? "Báo cáo cước gửi hàng"
							: "Báo cáo chênh lệch cước nhà xe"}
				</h2>
				<p>
					{section === "sales-fuel"
						? "Chọn một nhân viên để xuất chi tiết hoặc chọn tất cả để có thêm bảng tổng hợp."
						: section === "employee"
							? "Tổng hợp chi phí giao hàng theo khoảng ngày."
							: "Đối chiếu cước thực tế với giá thiết lập theo nhà xe và khách hàng."}
				</p>
			</div>
			{children}
		</section>
	);
}
