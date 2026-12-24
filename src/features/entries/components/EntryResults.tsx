import { ChevronDown, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import type { Entry } from "../../../domain/entries/entry.model";
import { formatDate, formatMoney } from "../../../shared/lib/format";
import { StatusPill } from "../../../shared/ui/StatusPill";
import { EntryRate, type RateVariance } from "./EntryRate";

interface Props {
	items: Entry[];
	isAdmin: boolean;
	canEditEntry: (entry: Entry) => boolean;
	canDeleteEntry: (entry: Entry) => boolean;
	onEdit: (entry: Entry) => void;
	onDelete: (entry: Entry) => void;
	onViewVariance: (variance: RateVariance) => void;
}

export function EntryResults({
	items,
	isAdmin,
	canEditEntry,
	canDeleteEntry,
	onEdit,
	onDelete,
	onViewVariance,
}: Props) {
	const [showFullTable, setShowFullTable] = useState(false);
	const rows = items.map((entry) => ({
		entry,
		canEdit: canEditEntry(entry),
		canDelete: canDeleteEntry(entry),
	}));
	const renderActions = (entry: Entry, canEdit: boolean, canDelete: boolean) =>
		canEdit || canDelete ? (
			<div className="entry-row-actions">
				{canEdit && (
					<button
						type="button"
						className="row-action"
						title="Sửa phiếu"
						aria-label="Sửa phiếu"
						onClick={() => onEdit(entry)}
					>
						<Pencil data-icon="sm" />
					</button>
				)}
				{canDelete && (
					<button
						type="button"
						className="row-action is-danger"
						title="Xóa phiếu"
						aria-label="Xóa phiếu"
						onClick={() => onDelete(entry)}
					>
						<Trash2 data-icon="sm" />
					</button>
				)}
			</div>
		) : (
			<StatusPill tone="neutral">Chỉ xem</StatusPill>
		);
	return (
		<>
			<div className="mobile-record-table-toggle">
				<button
					type="button"
					className="button secondary"
					aria-expanded={showFullTable}
					aria-controls="entry-full-table"
					onClick={() => setShowFullTable((current) => !current)}
				>
					{showFullTable ? "Bảng thu gọn" : "Bảng đầy đủ"}
				</button>
				{showFullTable && <span>Vuốt ngang để xem thêm cột.</span>}
			</div>
			<div className="mobile-record-results" hidden={showFullTable}>
				{rows.map(({ entry, canEdit, canDelete }) => (
					<details className="mobile-record-card" key={entry.id}>
						<summary>
							<span className="mobile-record-summary-copy">
								<strong>{entry.customer}</strong>
								<span>{formatDate(entry.entryDate)}</span>
							</span>
							<strong>
								<span className="visually-hidden">Cước và phí cổng</span>
								{formatMoney(entry.transportFee + entry.gateFee)}
							</strong>
							<ChevronDown aria-hidden="true" />
						</summary>
						<div className="mobile-record-detail">
							<dl>
								{isAdmin && (
									<>
										<dt>Nhân viên</dt>
										<dd>{entry.employeeName || "Chưa gán"}</dd>
									</>
								)}
								<dt>Giao hàng</dt>
								<dd>
									{entry.deliveryMethod === "direct"
										? "Giao trực tiếp"
										: entry.carrier || "—"}
								</dd>
								<dt>Cước phí</dt>
								<dd className="entry-money">
									<EntryRate entry={entry} showZero onView={onViewVariance} />
								</dd>
								<dt>Phí vào cổng</dt>
								<dd className="entry-money">{formatMoney(entry.gateFee)}</dd>
								{entry.ticketFee > 0 && (
									<>
										<dt>Phí vé (ngoài báo cáo)</dt>
										<dd className="entry-money">
											{formatMoney(entry.ticketFee)}
										</dd>
									</>
								)}
								{entry.otherFee > 0 && (
									<>
										<dt>
											{entry.otherFeeName || "Chi phí khác"} (ngoài báo cáo)
										</dt>
										<dd className="entry-money">
											{formatMoney(entry.otherFee)}
										</dd>
									</>
								)}
								{entry.spec && (
									<>
										<dt>Quy cách</dt>
										<dd>{entry.spec}</dd>
									</>
								)}
								{entry.billStatus && (
									<>
										<dt>Bill</dt>
										<dd>{entry.billStatus}</dd>
									</>
								)}
								{entry.note && (
									<>
										<dt>Sản phẩm</dt>
										<dd>{entry.note}</dd>
									</>
								)}
								{entry.generalNote && (
									<>
										<dt>Ghi chú</dt>
										<dd>{entry.generalNote}</dd>
									</>
								)}
							</dl>
							{renderActions(entry, canEdit, canDelete)}
						</div>
					</details>
				))}
			</div>
			<section
				id="entry-full-table"
				className={`table-scroll entry-list-table-wrap${showFullTable ? " is-mobile-visible" : ""}`}
				aria-label="Bảng phiếu cước"
				// biome-ignore lint/a11y/noNoninteractiveTabindex: đặt focus để cuộn bảng bằng phím mũi tên.
				tabIndex={0}
			>
				<table className="data-table entry-list-table">
					<thead>
						<tr>
							<th className="entry-col-date" scope="col">
								Ngày gửi
							</th>
							{isAdmin && (
								<th className="entry-col-employee entry-center" scope="col">
									Nhân viên
								</th>
							)}
							<th className="entry-col-carrier entry-center" scope="col">
								Nhà xe
							</th>
							<th className="entry-col-customer" scope="col">
								Tên khách hàng
							</th>
							<th className="entry-col-product" scope="col">
								Sản phẩm
							</th>
							<th className="entry-col-short entry-center" scope="col">
								Quy cách
							</th>
							<th className="entry-col-fee table-number" scope="col">
								Cước phí
							</th>
							<th className="entry-col-fee table-number" scope="col">
								Phí vào cổng
							</th>
							<th className="entry-col-short entry-center" scope="col">
								Bill
							</th>
							<th className="entry-col-note" scope="col">
								Ghi chú
							</th>
							<th
								className="entry-col-actions entry-center table-sticky-end"
								scope="col"
							>
								Thao tác
							</th>
						</tr>
					</thead>
					<tbody>
						{rows.map(({ entry, canEdit, canDelete }) => (
							<tr key={entry.id}>
								<td>{formatDate(entry.entryDate)}</td>
								{isAdmin && (
									<td className="entry-center">
										{entry.employeeName || "Chưa gán"}
									</td>
								)}
								<td className="entry-center">
									{entry.deliveryMethod === "direct"
										? "Giao trực tiếp"
										: entry.carrier || "—"}
								</td>
								<td>
									<strong>{entry.customer}</strong>
								</td>
								<td>{entry.note || "—"}</td>
								<td className="entry-center">{entry.spec || "—"}</td>
								<td className="table-number entry-money">
									<EntryRate entry={entry} onView={onViewVariance} />
								</td>
								<td className="table-number entry-money">
									{entry.gateFee ? formatMoney(entry.gateFee) : "—"}
								</td>
								<td className="entry-center">
									{entry.billStatus ? (
										<StatusPill
											tone={
												entry.billStatus === "Có bill" ? "success" : "warning"
											}
										>
											{entry.billStatus}
										</StatusPill>
									) : (
										"—"
									)}
								</td>
								<td>{entry.generalNote || "—"}</td>
								<td className="entry-center table-sticky-end">
									{renderActions(entry, canEdit, canDelete)}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</section>
		</>
	);
}
