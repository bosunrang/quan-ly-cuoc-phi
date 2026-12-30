import { useMemo, useState } from "react";
import type { CrmPreview } from "../../domain/crm/repository";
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
	ImportSummary,
} from "../../shared/ui/ImportSummary";

interface Props {
	preview: CrmPreview;
	onClose: () => void;
	onConfirm: () => Promise<void>;
}

export function CrmPreviewDialog({ preview, onClose, onConfirm }: Props) {
	const [filter, setFilter] = useState<ImportFilter>("all");
	const visibleRows = useMemo(
		() => previewRows(preview.rows, filter, 250),
		[filter, preview.rows],
	);
	const ready = preview.rows.filter((r) => r.status === "ready").length;
	const counts: ImportCounts = {
		all: preview.rows.length,
		ready: ready,
		duplicate: preview.rows.length - ready,
		skipped: 0,
	};

	return (
		<Dialog
			title="Kiểm tra dữ liệu trước khi nhập"
			confirmLabel={`Xác nhận nhập ${formatMoney(ready)} dòng`}
			confirmDisabled={ready === 0}
			className="misa-import-preview-dialog"
			onClose={onClose}
			onConfirm={onConfirm}
		>
			<ImportFile name={preview.fileName}>
				Chỉ các dòng sẵn sàng mới được ghi vào dữ liệu.
			</ImportFile>

			<ImportSummary counts={counts} filter={filter} onFilter={setFilter} />
			<section
				aria-label="Bảng kiểm tra dữ liệu CRM"
				// biome-ignore lint/a11y/noNoninteractiveTabindex: đặt focus để cuộn bảng bằng phím mũi tên.
				tabIndex={0}
				className="table-scroll import-table-wrap misa-preview-table-wrap"
			>
				<table className="data-table is-compact crm-table crm-preview-table">
					<thead>
						<tr>
							<th scope="col" className="crm-row">
								Dòng
							</th>
							<th scope="col" className="crm-date">
								Ngày
							</th>
							<th scope="col" className="crm-code">
								Mã CRM
							</th>
							<th scope="col" className="crm-name">
								Nhân viên
							</th>
							<th scope="col" className="crm-activity">
								Tên hoạt động
							</th>
							<th scope="col" className="crm-time">
								Check-in
							</th>
							<th scope="col" className="crm-address">
								Địa chỉ check-in
							</th>
							<th scope="col" className="crm-status">
								Trạng thái
							</th>
						</tr>
					</thead>
					<tbody>
						{visibleRows.map((row) => {
							return (
								<tr key={row.rowNumber}>
									<td>{row.rowNumber}</td>
									<td>{formatDate(row.date)}</td>
									<td>{row.code}</td>
									<td>
										<strong>{row.name}</strong>
									</td>
									<td className="crm-activity">{row.activity || "—"}</td>
									<td className="crm-time">{row.time}</td>
									<td className="crm-address">{row.address || "—"}</td>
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
