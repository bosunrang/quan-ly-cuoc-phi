import { Download, Truck, Upload } from "lucide-react";
import { type ChangeEvent, useRef, useState } from "react";
import type { CarrierExcelPreview } from "../../../domain/carriers/carrier.model";
import { carrierRepository } from "../../../domain/carriers/carrier.repository";
import { errorMessage } from "../../../shared/lib/useQuery";
import { downloadXlsx } from "../../../shared/lib/xlsx";
import { wideCarrierRateExport } from "../carrier-excel.export";
import {
	parseCarrierRateWorkbook,
	parseCarrierWorkbook,
} from "../carrier-excel.import";
import { CarrierExcelImportDialog } from "./CarrierExcelImportDialog";

interface Props {
	onImported: () => Promise<void>;
	setError: (error: string | null) => void;
}
export function CarrierExcelPanel({ onImported, setError }: Props) {
	const [excelImporting, setExcelImporting] = useState<{
		fileName: string;
		kind: "carriers" | "rates";
		carriers: Awaited<ReturnType<typeof parseCarrierWorkbook>>;
		rates: Awaited<ReturnType<typeof parseCarrierRateWorkbook>>;
		preview: CarrierExcelPreview;
	} | null>(null);
	const [isExcelReading, setIsExcelReading] = useState(false);
	const carrierExcelInputRef = useRef<HTMLInputElement>(null);
	const rateExcelInputRef = useRef<HTMLInputElement>(null);
	const handleExcelFile = async (
		event: ChangeEvent<HTMLInputElement>,
		kind: "carriers" | "rates",
	) => {
		const file = event.target.files?.[0];
		if (!file) return;
		setIsExcelReading(true);
		setError(null);
		try {
			const payload =
				kind === "carriers"
					? { carriers: await parseCarrierWorkbook(file), rates: [] }
					: { carriers: [], rates: await parseCarrierRateWorkbook(file) };
			const preview = await carrierRepository.excelPreview(
				payload.carriers,
				payload.rates,
			);
			setExcelImporting({ fileName: file.name, kind, preview, ...payload });
		} catch (cause) {
			setError(errorMessage(cause, "Không đọc được file Excel."));
		} finally {
			setIsExcelReading(false);
			event.target.value = "";
		}
	};
	const exportExcel = async () => {
		try {
			setError(null);
			const data = await carrierRepository.excelExport();
			const rateExport = wideCarrierRateExport(data.rates);
			downloadXlsx("Bang-cuoc-nha-xe.xlsx", [
				{
					name: "Nhà xe",
					headers: ["Nhà xe", "Địa chỉ", "Điểm giao / Bến xe", "Điện thoại"],
					rows: data.carriers.map((carrier) => [
						carrier.name,
						carrier.address,
						carrier.deliveryPoint,
						carrier.phone,
					]),
					widths: [28, 46, 42, 24],
					yellowHeader: true,
				},
				{
					name: "Bảng cước",
					headers: [
						"Nhà xe",
						"Mã khách hàng",
						"Khách hàng",
						...rateExport.specs,
						"Phí vào cổng",
					],
					rows: rateExport.rows,
					widths: [28, 20, 46, ...rateExport.specs.map(() => 18), 18],
					moneyColumns: [
						...rateExport.specs.map((_, index) => index + 3),
						rateExport.specs.length + 3,
					],
					yellowHeader: true,
				},
			]);
		} catch (cause) {
			setError(errorMessage(cause, "Không xuất được bảng cước Excel."));
		}
	};
	return (
		<>
			<section className="panel customer-import-card carrier-import-card">
				<div className="customer-import-icon">
					<Truck size={22} />
				</div>
				<div className="customer-import-copy">
					<h2>Dữ liệu nhà xe</h2>
					<p>
						Danh mục nhà xe và khách hàng được phép gửi hàng qua từng nhà xe.
					</p>
				</div>
				<input
					ref={carrierExcelInputRef}
					className="visually-hidden"
					type="file"
					accept=".xlsx,.xls"
					onChange={(event) => void handleExcelFile(event, "carriers")}
				/>
				<input
					ref={rateExcelInputRef}
					className="visually-hidden"
					type="file"
					accept=".xlsx,.xls"
					onChange={(event) => void handleExcelFile(event, "rates")}
				/>
				<div className="carrier-excel-actions">
					<button
						type="button"
						className="button secondary"
						onClick={() => void exportExcel()}
					>
						<Download size={16} /> Xuất Excel
					</button>
					<button
						type="button"
						className="button primary"
						disabled={isExcelReading}
						onClick={() => carrierExcelInputRef.current?.click()}
					>
						<Upload size={16} />{" "}
						{isExcelReading ? "Đang đọc file..." : "Nhập nhà xe"}
					</button>
					<button
						type="button"
						className="button primary"
						disabled={isExcelReading}
						onClick={() => rateExcelInputRef.current?.click()}
					>
						<Upload size={16} /> Nhập bảng cước
					</button>
				</div>
			</section>
			{excelImporting && (
				<CarrierExcelImportDialog
					fileName={excelImporting.fileName}
					kind={excelImporting.kind}
					preview={excelImporting.preview}
					onClose={() => setExcelImporting(null)}
					onConfirm={async () => {
						await carrierRepository.excelImport(
							excelImporting.carriers,
							excelImporting.rates,
						);
						setExcelImporting(null);
						await onImported();
					}}
				/>
			)}
		</>
	);
}
