import { useMemo, useState } from "react";
import type {
	CarrierExcelPreview,
	CarrierExcelPreviewRow,
} from "../../../domain/carriers/carrier.model";
import { formatMoney } from "../../../shared/lib/format";
import {
	type ImportFilter,
	previewRows,
} from "../../../shared/lib/importPreview";
import { Dialog } from "../../../shared/ui/Dialog";
import {
	ImportFile,
	ImportPreviewLimit,
	ImportRowBadge,
	ImportRowReason,
	ImportSummary,
} from "../../../shared/ui/ImportSummary";

type ImportKind = "carriers" | "rates";

interface Props {
	fileName: string;
	kind: ImportKind;
	preview: CarrierExcelPreview;
	onClose: () => void;
	onConfirm: () => Promise<void>;
}

export function CarrierExcelImportDialog({
	fileName,
	kind,
	preview,
	onClose,
	onConfirm,
}: Props) {
	const [filter, setFilter] = useState<ImportFilter>("all");
	const title =
		kind === "carriers" ? "Kiểm tra file nhà xe" : "Kiểm tra file bảng cước";
	const rows = kind === "carriers" ? preview.carriers : preview.rates;
	const summary =
		kind === "carriers" ? preview.carrierSummary : preview.rateSummary;
	const actionableCount = summary.ready + summary.update;
	const counts = {
		all: rows.length,
		ready: actionableCount,
		duplicate: summary.duplicate,
		skipped: summary.skipped,
	};
	const visibleRows = useMemo(
		() => previewRows(rows, filter, 100),
		[filter, rows],
	);

	return (
		<Dialog
			title={title}
			confirmLabel={`Nhập / cập nhật ${actionableCount.toLocaleString("vi-VN")} dòng`}
			confirmDisabled={actionableCount === 0}
			onConfirm={onConfirm}
			onClose={onClose}
			className="carrier-excel-dialog"
		>
			<ImportFile name={fileName}>
				Đã kiểm tra {rows.length.toLocaleString("vi-VN")} dòng. Bỏ qua dòng
				trùng hoặc lỗi.{" "}
				{kind === "carriers" &&
					"Nhà xe có điểm giao hoặc bến xe mới sẽ được cập nhật."}
			</ImportFile>
			<ImportSummary counts={counts} filter={filter} onFilter={setFilter} />
			<section
				aria-label="Bảng kiểm tra file nhà xe"
				// biome-ignore lint/a11y/noNoninteractiveTabindex: đặt focus để cuộn bảng bằng phím mũi tên.
				tabIndex={0}
				className="table-scroll import-table-wrap"
			>
				<table
					className={`data-table is-compact carrier-import-table carrier-excel-table is-${kind}`}
				>
					<thead>
						<tr>
							<th scope="col">Dòng</th>
							<th scope="col">Nhà xe</th>
							{kind === "rates" && <th scope="col">Mã khách hàng</th>}
							{kind === "rates" && <th scope="col">Khách hàng</th>}
							{kind === "rates" && <th scope="col">Quy cách</th>}
							{kind === "carriers" && <th scope="col">Địa chỉ</th>}
							{kind === "carriers" && <th scope="col">Điểm giao / Bến xe</th>}
							{kind === "carriers" && <th scope="col">Số điện thoại</th>}
							{kind === "rates" && (
								<th scope="col" className="table-number">
									Cước vận chuyển
								</th>
							)}
							{kind === "rates" && (
								<th scope="col" className="table-number">
									Phí vào cổng
								</th>
							)}
							<th scope="col">Trạng thái</th>
						</tr>
					</thead>
					<tbody>
						{visibleRows.map((row) => (
							<PreviewRow key={rowKey(row)} kind={kind} row={row} />
						))}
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

function PreviewRow({
	kind,
	row,
}: {
	kind: ImportKind;
	row: CarrierExcelPreviewRow;
}) {
	return (
		<tr>
			<td>{row.rowNumber}</td>
			<td>
				<strong>{row.carrierName ?? row.name ?? "—"}</strong>
				{row.reason && (
					<ImportRowReason status={row.status}>{row.reason}</ImportRowReason>
				)}
			</td>
			{kind === "rates" && <td>{row.customerCode ?? "—"}</td>}
			{kind === "rates" && <td>{row.customerName ?? "—"}</td>}
			{kind === "rates" && <td>{row.spec ?? "—"}</td>}
			{kind === "carriers" && <td>{row.address ?? "—"}</td>}
			{kind === "carriers" && <td>{row.deliveryPoint ?? "—"}</td>}
			{kind === "carriers" && <td>{row.phone ?? "—"}</td>}
			{kind === "rates" && (
				<td className="table-number">{formatPreviewMoney(row.transportFee)}</td>
			)}
			{kind === "rates" && (
				<td className="table-number">{formatPreviewMoney(row.gateFee)}</td>
			)}
			<td>
				<ImportRowBadge status={row.status} />
			</td>
		</tr>
	);
}

function rowKey(row: CarrierExcelPreviewRow): string {
	return [
		row.rowNumber,
		row.carrierName ?? row.name,
		row.customerCode,
		row.customerName,
		row.spec,
	].join("-");
}

function formatPreviewMoney(value: number | undefined): string {
	return value === undefined ? "—" : formatMoney(value);
}
