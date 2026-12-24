import { Dialog } from "../../../shared/ui/Dialog";
import {
	ImportFile,
	ImportPreviewLimit,
	ImportRowBadge,
	ImportRowReason,
	ImportSummary,
} from "../../../shared/ui/ImportSummary";

import type { CustomerImportPreview } from "../customer.import";

interface Props {
	fileName: string;
	preview: CustomerImportPreview;
	onClose: () => void;
	onConfirm: () => Promise<void>;
}

export function CustomerImportDialog({
	fileName,
	preview,
	onClose,
	onConfirm,
}: Props) {
	const visibleRows = preview.rows.slice(0, 100);
	const actionableCount = preview.readyCount + preview.updateCount;
	return (
		<Dialog
			title="Kiểm tra dữ liệu trước khi nhập"
			confirmLabel={`Xử lý ${actionableCount} khách hàng`}
			confirmDisabled={actionableCount === 0}
			onConfirm={onConfirm}
			onClose={onClose}
			className="customer-import-dialog"
		>
			<ImportFile name={fileName}>
				{preview.readyCount.toLocaleString("vi-VN")} dòng thêm mới ·{" "}
				{preview.updateCount.toLocaleString("vi-VN")} dòng cập nhật
			</ImportFile>
			<ImportSummary
				counts={{
					all: preview.totalRows,
					ready: actionableCount,
					duplicate: preview.duplicateCount,
					skipped: preview.skippedCount,
				}}
			/>
			<section
				aria-label="Bảng kiểm tra khách hàng"
				// biome-ignore lint/a11y/noNoninteractiveTabindex: đặt focus để cuộn bảng bằng phím mũi tên.
				tabIndex={0}
				className="table-scroll import-table-wrap"
			>
				<table className="data-table is-compact customer-import-table">
					<colgroup>
						<col className="customer-import-row" />
						<col className="customer-import-code" />
						<col className="customer-import-name" />
						<col className="customer-import-carrier" />
						<col className="customer-import-address" />
						<col />
					</colgroup>
					<thead>
						<tr>
							<th scope="col">Dòng</th>
							<th scope="col">Mã khách hàng</th>
							<th scope="col">Tên khách hàng</th>
							<th scope="col">Nhà xe liên kết</th>
							<th scope="col">Địa chỉ</th>
							<th scope="col">Trạng thái</th>
						</tr>
					</thead>
					<tbody>
						{visibleRows.map((row) => (
							<tr key={`${row.rowNumber}-${row.customerName}`}>
								<td>{row.rowNumber}</td>
								<td>{row.customerCode || "—"}</td>
								<td>
									<strong>{row.customerName || "—"}</strong>
									{row.reason && (
										<ImportRowReason status={row.status}>
											{row.reason}
										</ImportRowReason>
									)}
								</td>
								<td>{row.carrier || "—"}</td>
								<td>{row.address || "—"}</td>
								<td>
									<ImportRowBadge status={row.status} />
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</section>
			<ImportPreviewLimit
				visible={visibleRows.length}
				total={preview.totalRows}
				ready={actionableCount}
			/>
		</Dialog>
	);
}
