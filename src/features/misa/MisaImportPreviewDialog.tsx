import { useMemo, useState } from "react";
import type { MisaImportPreview } from "../../domain/misa/misa.model";
import { formatDate, formatMoney } from "../../shared/lib/format";
import {
	type ImportCounts,
	type ImportFilter,
	previewRows,
} from "../../shared/lib/importPreview";
import { Dialog } from "../../shared/ui/Dialog";
import {
	ImportFile,
	ImportPreviewLimit,
	ImportRowBadge,
	ImportRowReason,
	ImportSummary,
} from "../../shared/ui/ImportSummary";

const number = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });

interface Props {
	preview: MisaImportPreview;
	onClose: () => void;
	onConfirm: () => Promise<void>;
}

export function MisaImportPreviewDialog({
	preview,
	onClose,
	onConfirm,
}: Props) {
	const [filter, setFilter] = useState<ImportFilter>("all");
	const visibleRows = useMemo(
		() => previewRows(preview.rows, filter, 250),
		[filter, preview.rows],
	);
	const counts: ImportCounts = {
		all: preview.totalRows,
		ready: preview.readyCount,
		duplicate: preview.duplicateCount,
		skipped: preview.skippedCount,
	};

	return (
		<Dialog
			title="Kiểm tra dữ liệu trước khi nhập"
			confirmLabel={`Xác nhận nhập ${formatMoney(preview.readyCount)} dòng`}
			confirmDisabled={preview.readyCount === 0}
			className="misa-import-preview-dialog"
			onClose={onClose}
			onConfirm={onConfirm}
		>
			<ImportFile name={preview.fileName}>
				Chỉ các dòng sẵn sàng mới được ghi vào dữ liệu.
			</ImportFile>

			<ImportSummary counts={counts} filter={filter} onFilter={setFilter} />
			<section
				aria-label="Bảng kiểm tra dữ liệu MISA"
				// biome-ignore lint/a11y/noNoninteractiveTabindex: đặt focus để cuộn bảng bằng phím mũi tên.
				tabIndex={0}
				className="table-scroll import-table-wrap misa-preview-table-wrap"
			>
				<table className="data-table is-compact misa-preview-table">
					<thead>
						<tr>
							<th scope="col">Dòng</th>
							<th scope="col">Ngày chứng từ</th>
							<th scope="col">Số chứng từ</th>
							<th scope="col">Mã khách hàng</th>
							<th scope="col">Tên khách hàng</th>
							<th scope="col">Địa chỉ</th>
							<th scope="col">Tên mặt hàng</th>
							<th scope="col" className="table-number">
								Số lượng bán
							</th>
							<th scope="col">Tỉnh/Thành</th>
							<th scope="col">Trạng thái</th>
						</tr>
					</thead>
					<tbody>
						{visibleRows.map((row) => {
							return (
								<tr key={`${row.rowNumber}:${row.sourceKey}`}>
									<td>{row.rowNumber}</td>
									<td>
										{row.documentDate ? formatDate(row.documentDate) : "—"}
									</td>
									<td>{row.documentCode || "—"}</td>
									<td>{row.customerCode || "—"}</td>
									<td className="misa-preview-customer">
										<strong>{row.customerName || "—"}</strong>
										{row.reason && (
											<ImportRowReason status={row.status}>
												{row.reason}
											</ImportRowReason>
										)}
									</td>
									<td>{row.address || "—"}</td>
									<td>{row.productName || "—"}</td>
									<td className="table-number">
										{row.quantitySold === null
											? "—"
											: number.format(row.quantitySold)}
									</td>
									<td>{row.provinceCity || "—"}</td>
									<td>
										<ImportRowBadge status={row.status} showIcon />
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</section>
			<ImportPreviewLimit
				visible={visibleRows.length}
				total={counts[filter]}
				ready={counts.ready}
				filtered={filter !== "all"}
			/>
		</Dialog>
	);
}
