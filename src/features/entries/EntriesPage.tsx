import {
	ChevronDown,
	MapPin,
	Pencil,
	Search,
	Trash2,
	Truck,
	UserRoundCheck,
	WalletCards,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
	DeliveryMethod,
	Entry,
	EntryFilters,
	EntryFormOptions,
	EntryInput,
	EntryListResult,
} from "../../domain/entries/entry.model";
import {
	emptyEntryInput,
	toEntryInput,
} from "../../domain/entries/entry.model";
import { entryRepository } from "../../domain/entries/entry.repository";
import { formatDate, formatMoney, todayIso } from "../../shared/lib/format";
import { useDebouncedValue } from "../../shared/lib/useDebouncedValue";
import { Alert } from "../../shared/ui/Alert";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { DateInput } from "../../shared/ui/DateInput/DateInput";
import { Pagination } from "../../shared/ui/Pagination";
import { EmptyState, LoadingState } from "../../shared/ui/Panel";
import { StatusPill } from "../../shared/ui/StatusPill";
import { EntryDialog } from "./components/EntryDialog";
import {
	EntryRate,
	type RateVariance,
	RateVarianceDrawer,
} from "./components/EntryRate";

interface EditorState {
	initial: EntryInput;
	editingId: number | null;
	/** Tên nhân viên của phiếu đang sửa, kể cả khi người đó đã nghỉ. */
	employeeName?: string | null;
	standardTransportFee?: number | null;
}

const ENTRY_DATE_DRAFT_KEY = "cuocphi.entry-date-draft";
const ENTRY_PAGE_SIZE = 25;

function initialEntryDate(): string {
	const saved = sessionStorage.getItem(ENTRY_DATE_DRAFT_KEY) ?? "";
	return /^\d{4}-\d{2}-\d{2}$/.test(saved) ? saved : todayIso();
}

export function EntriesPage() {
	const [data, setData] = useState<EntryListResult | null>(null);
	const [options, setOptions] = useState<EntryFormOptions | null>(null);
	const [filters, setFilters] = useState<EntryFilters>({});
	const [page, setPage] = useState(1);
	const [error, setError] = useState<string | null>(null);
	const [editor, setEditor] = useState<EditorState | null>(null);
	const [variance, setVariance] = useState<RateVariance | null>(null);
	const [removing, setRemoving] = useState<Entry | null>(null);
	const [showFullTable, setShowFullTable] = useState(false);
	const [draftEntryDate, setDraftEntryDate] = useState(initialEntryDate);
	// Chỉ gọi máy chủ khi người dùng ngừng gõ; các bộ lọc khác áp dụng ngay.
	const debouncedSearch = useDebouncedValue(filters.search ?? "", 250);
	const listFilters = useMemo<EntryFilters>(
		() => ({
			from: filters.from,
			to: filters.to,
			employeeId: filters.employeeId,
			search: debouncedSearch.trim() || undefined,
			limit: String(ENTRY_PAGE_SIZE),
			offset: String((page - 1) * ENTRY_PAGE_SIZE),
		}),
		[debouncedSearch, filters.employeeId, filters.from, filters.to, page],
	);
	const loadRequest = useRef(0);
	const rememberEntryDate = (entryDate: string) => {
		setDraftEntryDate(entryDate);
		sessionStorage.setItem(ENTRY_DATE_DRAFT_KEY, entryDate);
	};
	const updateFilters = (patch: Partial<EntryFilters>) => {
		setPage(1);
		setFilters((current) => ({ ...current, ...patch }));
	};
	const load = useCallback(async () => {
		const requestId = loadRequest.current + 1;
		loadRequest.current = requestId;
		try {
			const result = await entryRepository.list(listFilters);
			if (loadRequest.current !== requestId) return;
			setError(null);
			setData(result);
		} catch (cause) {
			if (loadRequest.current !== requestId) return;
			setError(
				cause instanceof Error ? cause.message : "Không tải được phiếu.",
			);
		}
	}, [listFilters]);
	useEffect(() => {
		void load();
	}, [load]);
	useEffect(() => {
		void entryRepository
			.formOptions()
			.then(setOptions)
			.catch(() => setOptions(null));
	}, []);
	const save = async (input: EntryInput) => {
		if (editor?.editingId)
			await entryRepository.update(editor.editingId, input);
		else await entryRepository.create(input);
		await load();
	};
	const openNewEntry = (deliveryMethod: DeliveryMethod) => {
		setEditor({
			initial: emptyEntryInput(draftEntryDate, deliveryMethod),
			editingId: null,
		});
	};
	if (!data)
		return error ? <Alert tone="error">{error}</Alert> : <LoadingState />;
	const isAdmin = data.scope === "all";
	const canEditEntry = (entry: Entry) =>
		isAdmin || entry.canEdit || entry.createdBy === options?.currentUserId;
	const pageCount = Math.max(1, Math.ceil(data.count / ENTRY_PAGE_SIZE));
	const selectedEmployee = options?.employees.find(
		(employee) => employee.id === Number(filters.employeeId),
	);
	const subtitle = selectedEmployee
		? `Đang kiểm tra cước của ${selectedEmployee.name}`
		: isAdmin
			? "Theo dõi cước của tất cả nhân viên"
			: "Phiếu bạn nhập và phiếu Admin nhập giúp";
	const rows = data.items.map((entry) => {
		// Hai cờ từ API có thể thiếu khi dùng với máy chủ cũ.
		const isOwner = entry.createdBy === options?.currentUserId;
		return {
			entry,
			canEdit: canEditEntry(entry),
			canDelete: isAdmin || entry.canDelete || isOwner,
		};
	});
	const openEditor = (entry: Entry) =>
		setEditor({
			initial: toEntryInput(entry),
			editingId: entry.id,
			employeeName: entry.employeeName,
			standardTransportFee: entry.standardTransportFee,
		});
	const renderActions = (entry: Entry, canEdit: boolean, canDelete: boolean) =>
		canEdit || canDelete ? (
			<div className="entry-row-actions">
				{canEdit && (
					<button
						type="button"
						className="row-action"
						title="Sửa phiếu"
						aria-label="Sửa phiếu"
						onClick={() => openEditor(entry)}
					>
						<Pencil size={14} />
					</button>
				)}
				{canDelete && (
					<button
						type="button"
						className="row-action is-danger"
						title="Xóa phiếu"
						aria-label="Xóa phiếu"
						onClick={() => setRemoving(entry)}
					>
						<Trash2 size={14} />
					</button>
				)}
			</div>
		) : (
			<StatusPill tone="neutral">Chỉ xem</StatusPill>
		);
	return (
		<>
			<section className="panel entry-intro">
				<div className="entry-intro-icon">
					<Truck size={22} />
				</div>
				<div>
					<h2>Nhập chi phí gửi hàng</h2>
					<p>{subtitle}</p>
				</div>
				<div className="entry-create-actions">
					<button
						type="button"
						className="button primary"
						onClick={() => openNewEntry("carrier")}
					>
						<Truck size={16} /> Gửi nhà xe
					</button>
					<button
						type="button"
						className="button secondary"
						onClick={() => openNewEntry("direct")}
					>
						<MapPin size={16} /> Giao trực tiếp
					</button>
				</div>
			</section>
			{error && <Alert tone="error">{error}</Alert>}
			<section
				className="stat-overview stat-overview-compact entry-overview"
				aria-label="Tổng quan chi phí"
			>
				<article>
					<div className="stat-icon neutral">
						<Truck size={18} />
					</div>
					<span>Phiếu cước</span>
					<strong>{formatMoney(data.count)}</strong>
				</article>
				<article>
					<div className="stat-icon success">
						<WalletCards size={18} />
					</div>
					<span>Tổng chi phí</span>
					<strong>{formatMoney(data.total)} đ</strong>
				</article>
				<article>
					<div className="stat-icon info">
						<UserRoundCheck size={18} />
					</div>
					<span>Đang xem</span>
					<strong>
						{selectedEmployee?.name ?? (isAdmin ? "Tất cả" : "Của bạn")}
					</strong>
				</article>
			</section>
			<section className="panel catalog-panel entry-data-panel">
				<div className="entry-toolbar">
					<label className="entry-search-field">
						<span>Tìm phiếu</span>
						<div data-focus-frame>
							<Search size={16} />
							<input
								value={filters.search ?? ""}
								placeholder="Khách hàng, nhà xe, người nhận..."
								onChange={(event) =>
									updateFilters({ search: event.target.value })
								}
							/>
						</div>
					</label>
					{isAdmin && (
						<label className="entry-employee-field">
							<span>Nhân viên</span>
							<select
								value={filters.employeeId ?? ""}
								onChange={(event) =>
									updateFilters({ employeeId: event.target.value || undefined })
								}
							>
								<option value="">Tất cả nhân viên</option>
								{options?.employees.map((employee) => (
									<option key={employee.id} value={employee.id}>
										{employee.name}
									</option>
								))}
							</select>
						</label>
					)}
					<label htmlFor="entry-filter-from">
						<span>Từ ngày</span>
						<DateInput
							id="entry-filter-from"
							value={filters.from ?? ""}
							ariaLabel="Từ ngày"
							onChange={(from) => updateFilters({ from: from || undefined })}
						/>
					</label>
					<label htmlFor="entry-filter-to">
						<span>Đến ngày</span>
						<DateInput
							id="entry-filter-to"
							value={filters.to ?? ""}
							ariaLabel="Đến ngày"
							onChange={(to) => updateFilters({ to: to || undefined })}
						/>
					</label>
				</div>
				{data.items.length === 0 ? (
					<EmptyState>
						Chưa có phiếu cước phù hợp với điều kiện đang chọn.
					</EmptyState>
				) : (
					<>
						<div className="entry-mobile-table-toggle">
							<button
								type="button"
								className="button secondary"
								aria-pressed={showFullTable}
								onClick={() => setShowFullTable((current) => !current)}
							>
								Bảng đầy đủ
							</button>
							{showFullTable && <span>Vuốt ngang để xem thêm cột.</span>}
						</div>
						<div className="entry-mobile-results" hidden={showFullTable}>
							{rows.map(({ entry, canEdit, canDelete }) => (
								<details className="entry-mobile-card" key={entry.id}>
									<summary>
										<span className="entry-mobile-summary-copy">
											<strong>{entry.customer}</strong>
											<span>{formatDate(entry.entryDate)}</span>
										</span>
										<strong>
											<span className="visually-hidden">Tổng chi phí</span>
											{formatMoney(entry.totalFee)} đ
										</strong>
										<ChevronDown size={16} aria-hidden="true" />
									</summary>
									<div className="entry-mobile-detail">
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
												<EntryRate
													entry={entry}
													withCurrency
													onView={setVariance}
												/>
											</dd>
											<dt>Phí vào cổng</dt>
											<dd className="entry-money">
												{formatMoney(entry.gateFee)} đ
											</dd>
											{entry.ticketFee > 0 && (
												<>
													<dt>Phí vé</dt>
													<dd className="entry-money">
														{formatMoney(entry.ticketFee)} đ
													</dd>
												</>
											)}
											{entry.otherFee > 0 && (
												<>
													<dt>{entry.otherFeeName || "Chi phí khác"}</dt>
													<dd className="entry-money">
														{formatMoney(entry.otherFee)} đ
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
											<th
												className="entry-col-employee entry-center"
												scope="col"
											>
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
										<th className="entry-col-fee entry-center" scope="col">
											Cước phí
										</th>
										<th className="entry-col-fee entry-center" scope="col">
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
											<td className="entry-center entry-money">
												<EntryRate entry={entry} onView={setVariance} />
											</td>
											<td className="entry-center entry-money">
												{entry.gateFee ? formatMoney(entry.gateFee) : "—"}
											</td>
											<td className="entry-center">
												{entry.billStatus ? (
													<StatusPill
														tone={
															entry.billStatus === "Có bill"
																? "success"
																: "warning"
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
						<Pagination
							label="Phân trang phiếu cước"
							page={page}
							pageCount={pageCount}
							onPageChange={setPage}
						/>
					</>
				)}
			</section>
			{variance && (
				<RateVarianceDrawer
					variance={variance}
					canEdit={canEditEntry(variance.entry)}
					onSave={async (note) => {
						try {
							const saved = await entryRepository.updateVarianceNote(
								variance.entry,
								note,
							);
							setVariance({
								...variance,
								entry: { ...variance.entry, ...saved },
							});
						} finally {
							await load();
						}
					}}
					onClose={() => setVariance(null)}
				/>
			)}
			{editor && (
				<EntryDialog
					initial={editor.initial}
					editingId={editor.editingId}
					employeeName={editor.employeeName}
					standardTransportFee={editor.standardTransportFee}
					formOptions={options}
					onEntryDateChange={editor.editingId ? undefined : rememberEntryDate}
					onSave={save}
					onClose={() => setEditor(null)}
				/>
			)}
			{removing && (
				<ConfirmDialog
					title="Xóa phiếu cước"
					message={`Xóa phiếu ngày ${formatDate(removing.entryDate)} — ${removing.customer}? Việc này không hoàn tác được.`}
					onConfirm={async () => {
						await entryRepository.remove(removing.id);
						setRemoving(null);
						await load();
					}}
					onClose={() => setRemoving(null)}
				/>
			)}
		</>
	);
}
