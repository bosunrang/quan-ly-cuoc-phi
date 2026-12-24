import {
	MapPin,
	Search,
	Truck,
	UserRoundCheck,
	WalletCards,
} from "lucide-react";
import { useCallback, useState } from "react";
import type {
	DeliveryMethod,
	Entry,
	EntryFilters,
	EntryInput,
} from "../../domain/entries/entry.model";
import {
	emptyEntryInput,
	toEntryInput,
} from "../../domain/entries/entry.model";
import { entryRepository } from "../../domain/entries/entry.repository";
import { refreshOnConflict } from "../../shared/api/refreshOnConflict";
import { formatDate, formatMoney, todayIso } from "../../shared/lib/format";
import { useDebouncedValue } from "../../shared/lib/useDebouncedValue";
import { usePageCount } from "../../shared/lib/usePageCount";
import { useQuery } from "../../shared/lib/useQuery";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { DateInput } from "../../shared/ui/DateInput/DateInput";
import { Pagination } from "../../shared/ui/Pagination";
import { EmptyState, LoadingState } from "../../shared/ui/Panel";
import { QueryStatus } from "../../shared/ui/QueryStatus";
import { StatCard } from "../../shared/ui/StatCard";
import { EntryDialog } from "./components/EntryDialog";
import { type RateVariance, RateVarianceDrawer } from "./components/EntryRate";
import { EntryResults } from "./components/EntryResults";

interface EditorState {
	initial: EntryInput;
	original: Entry | null;
}

const ENTRY_DATE_DRAFT_KEY = "cuocphi.entry-date-draft";
const ENTRY_PAGE_SIZE = 25;

function initialEntryDate(): string {
	const saved = sessionStorage.getItem(ENTRY_DATE_DRAFT_KEY) ?? "";
	return /^\d{4}-\d{2}-\d{2}$/.test(saved) ? saved : todayIso();
}

export function EntriesPage() {
	const [filters, setFilters] = useState<EntryFilters>({});
	const [page, setPage] = useState(1);
	const [editor, setEditor] = useState<EditorState | null>(null);
	const [variance, setVariance] = useState<RateVariance | null>(null);
	const [removing, setRemoving] = useState<Entry | null>(null);
	const [draftEntryDate, setDraftEntryDate] = useState(initialEntryDate);
	// Chỉ gọi máy chủ khi người dùng ngừng gõ; các bộ lọc khác áp dụng ngay.
	const debouncedSearch = useDebouncedValue(filters.search ?? "", 250);
	const query = useCallback(
		() =>
			entryRepository.list({
				from: filters.from,
				to: filters.to,
				employeeId: filters.employeeId,
				search: debouncedSearch.trim() || undefined,
				limit: String(ENTRY_PAGE_SIZE),
				offset: String((page - 1) * ENTRY_PAGE_SIZE),
			}),
		[debouncedSearch, filters.employeeId, filters.from, filters.to, page],
	);
	const {
		data,
		current,
		refreshing,
		error: loadError,
		reload: load,
	} = useQuery(
		query,
		"Không tải được phiếu.",
		page === 1 &&
			!filters.from &&
			!filters.to &&
			!filters.employeeId &&
			!debouncedSearch
			? "entries"
			: undefined,
	);
	const {
		current: options,
		error: optionsError,
		refreshing: optionsRefreshing,
		reload: reloadOptions,
	} = useQuery(
		entryRepository.formOptions,
		"Không tải được danh mục phiếu.",
		"entry-options",
	);
	const error = loadError ?? optionsError;
	const retry = loadError ? load : reloadOptions;
	const locked = refreshing || optionsRefreshing || !options;
	const pageCount = usePageCount(
		data?.count ?? 0,
		ENTRY_PAGE_SIZE,
		page,
		setPage,
	);
	const rememberEntryDate = (entryDate: string) => {
		setDraftEntryDate(entryDate);
		sessionStorage.setItem(ENTRY_DATE_DRAFT_KEY, entryDate);
	};
	const updateFilters = (patch: Partial<EntryFilters>) => {
		setPage(1);
		setFilters((current) => ({ ...current, ...patch }));
	};
	const persist = async (write: () => Promise<unknown>) => {
		await refreshOnConflict(write, load);
		await load();
	};
	const save = (input: EntryInput) =>
		persist(() =>
			editor?.original
				? entryRepository.update(editor.original, input)
				: entryRepository.create(input),
		);
	const openNewEntry = (deliveryMethod: DeliveryMethod) => {
		setEditor({
			initial: emptyEntryInput(draftEntryDate, deliveryMethod),
			original: null,
		});
	};
	if (!data)
		return error ? (
			<QueryStatus error={error} reload={retry} />
		) : (
			<LoadingState />
		);
	const isAdmin = data.scope === "all";
	// Hai cờ từ API có thể thiếu khi dùng với máy chủ cũ.
	const ownsEntry = (entry: Entry) =>
		isAdmin || entry.createdBy === options?.currentUserId;
	const canEditEntry = (entry: Entry) => ownsEntry(entry) || entry.canEdit;
	const canDeleteEntry = (entry: Entry) => ownsEntry(entry) || entry.canDelete;
	const selectedEmployee = options?.employees.find(
		(employee) => employee.id === Number(filters.employeeId),
	);
	const subtitle = selectedEmployee
		? `Đang kiểm tra cước của ${selectedEmployee.name}`
		: isAdmin
			? "Theo dõi cước của tất cả nhân viên"
			: "Phiếu bạn nhập và phiếu Admin nhập giúp";
	const openEditor = (entry: Entry) =>
		setEditor({
			initial: toEntryInput(entry),
			original: entry,
		});
	return (
		<>
			<section className="panel entry-intro">
				<div className="entry-intro-icon">
					<Truck data-icon="xl" />
				</div>
				<div>
					<h2>Nhập chi phí gửi hàng</h2>
					<p>{subtitle}</p>
				</div>
				<div inert={locked} className="entry-create-actions">
					<button
						type="button"
						className="button primary"
						onClick={() => openNewEntry("carrier")}
					>
						<Truck /> Gửi nhà xe
					</button>
					<button
						type="button"
						className="button secondary"
						onClick={() => openNewEntry("direct")}
					>
						<MapPin /> Giao trực tiếp
					</button>
				</div>
			</section>
			<QueryStatus
				error={error}
				reload={retry}
				refreshing={refreshing || optionsRefreshing}
			/>
			<section
				className="stat-overview stat-overview-compact entry-overview"
				aria-label="Tổng quan chi phí"
			>
				<StatCard
					icon={<Truck data-icon="lg" />}
					tone="neutral"
					label="Phiếu cước"
					value={current ? formatMoney(current.count) : "—"}
				/>
				<StatCard
					icon={<WalletCards data-icon="lg" />}
					tone="success"
					label={
						data.shippingTotal == null ? "Tổng chi phí" : "Cước và phí cổng"
					}
					value={
						current ? formatMoney(current.shippingTotal ?? current.total) : "—"
					}
				/>
				<StatCard
					icon={<UserRoundCheck data-icon="lg" />}
					tone="info"
					label="Đang xem"
					value={selectedEmployee?.name ?? (isAdmin ? "Tất cả" : "Của bạn")}
				/>
			</section>
			<section className="panel catalog-panel entry-data-panel">
				<div className="entry-toolbar">
					<label className="entry-search-field">
						<span>Tìm phiếu</span>
						<div data-focus-frame>
							<Search />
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
				{!current ? (
					loadError ? null : (
						<LoadingState />
					)
				) : data.items.length === 0 ? (
					<EmptyState>
						Chưa có phiếu cước phù hợp với điều kiện đang chọn.
					</EmptyState>
				) : (
					<EntryResults
						items={data.items}
						isAdmin={isAdmin}
						canEditEntry={(entry) => !locked && canEditEntry(entry)}
						canDeleteEntry={(entry) => !locked && canDeleteEntry(entry)}
						onEdit={openEditor}
						onDelete={setRemoving}
						onViewVariance={setVariance}
					/>
				)}
				{current && (
					<Pagination
						label="Phân trang phiếu cước"
						page={Math.min(page, pageCount)}
						pageCount={pageCount}
						range={{
							total: data.count,
							size: ENTRY_PAGE_SIZE,
							itemLabel: "phiếu",
						}}
						onPageChange={setPage}
					/>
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
					editingId={editor.original?.id ?? null}
					employeeName={editor.original?.employeeName}
					standardTransportFee={editor.original?.standardTransportFee}
					formOptions={options}
					onEntryDateChange={editor.original ? undefined : rememberEntryDate}
					onSave={save}
					onClose={() => setEditor(null)}
				/>
			)}
			{removing && (
				<ConfirmDialog
					title="Xóa phiếu cước"
					message={`Xóa phiếu ngày ${formatDate(removing.entryDate)} — ${removing.customer}? Việc này không hoàn tác được.`}
					onConfirm={async () => {
						await persist(() => entryRepository.remove(removing));
						setRemoving(null);
					}}
					onClose={() => setRemoving(null)}
				/>
			)}
		</>
	);
}
