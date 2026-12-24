import { createRoot } from "react-dom/client";
import "../../src/styles/index.css";
import { CarrierExcelImportDialog } from "../../src/features/carriers/components/CarrierExcelImportDialog";
import { CrmPreviewDialog } from "../../src/features/crm/CrmPreviewDialog";
import { CustomerImportDialog } from "../../src/features/customers/components/CustomerImportDialog";
import { MisaImportPreviewDialog } from "../../src/features/misa/MisaImportPreviewDialog";

const kind = location.search.slice(1);
const View = {
	customers: CustomerImportDialog,
	carriers: CarrierExcelImportDialog,
	rates: CarrierExcelImportDialog,
	misa: MisaImportPreviewDialog,
	crm: CrmPreviewDialog,
}[kind];
const stats = { ready: 1, update: 1, duplicate: 1, skipped: 1 };
const rows = (
	kind === "crm"
		? ["ready", "duplicate"]
		: kind === "misa"
			? ["ready", "duplicate", "skipped"]
			: Object.keys(stats)
).map((status, i) => ({
	rowNumber: i + 1,
	status,
	customerName: "Khách hàng " + (i + 1),
	customerCode: "KH-0" + i,
	address: "Quận 1, TP Hồ Chí Minh",
	carrier: "Nhà xe Minh An",
	carrierName: "Nhà xe Minh An",
	name: "Nguyễn Bình",
	spec: "Thùng lớn",
	phone: "0900000000",
	deliveryPoint: "Bến xe",
	transportFee: 78000,
	gateFee: 15000,
	code: "KD-01",
	date: "2026-12-21",
	documentDate: "2026-12-21",
	sourceKey: "key" + i,
	documentCode: "BH01",
	provinceCity: "TP Hồ Chí Minh",
	quantitySold: 25,
	productName: "Bộ dụng cụ",
	time: "10:00:00",
	reason: status === "duplicate" ? "Dữ liệu đã có trong danh mục" : "",
}));
const fileName = "Mẫu kiểm thử.xlsx";
const preview = {
	rows,
	carriers: rows,
	rates: rows,
	rateSummary: stats,
	carrierSummary: stats,
	readyCount: 1,
	updateCount: 1,
	totalRows: rows.length,
	duplicateCount: 1,
	skippedCount: 1,
	fileName,
};
createRoot(document.getElementById("root")).render(
	<View
		{...{ preview, kind, fileName, onClose() {}, onConfirm: async () => {} }}
	/>,
);
