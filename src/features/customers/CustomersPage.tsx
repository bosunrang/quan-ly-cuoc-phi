import {
	Building2,
	Plus,
	Search,
	SlidersHorizontal,
	Upload,
} from "lucide-react";
import {
	type ChangeEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import type {
	Customer,
	CustomerInput,
} from "../../domain/customers/customer.model";
import { customerRepository } from "../../domain/customers/customer.repository";
import { useQuery } from "../../shared/lib/useQuery";
import { Alert } from "../../shared/ui/Alert";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { Pagination } from "../../shared/ui/Pagination";
import { EmptyState, LoadingState } from "../../shared/ui/Panel";
import { QueryStatus } from "../../shared/ui/QueryStatus";
import { ResponsiveTable } from "../../shared/ui/ResponsiveTable";
import { CustomerDetailDialog } from "./components/CustomerDetailDialog";
import { CustomerDialog } from "./components/CustomerDialog";
import { CustomerImportDialog } from "./components/CustomerImportDialog";
import {
	type CustomerImportPreview,
	parseCustomerWorkbook,
} from "./customer.import";

type CustomerAction =
	| { mode: "create" }
	| { mode: "detail" | "edit" | "delete"; customer: Customer };

export function CustomersPage() {
	const [searchInput, setSearchInput] = useState("");
	const [search, setSearch] = useState("");
	const [page, setPage] = useState(1);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [action, setAction] = useState<CustomerAction | null>(null);
	const [importing, setImporting] = useState<{
		fileName: string;
		preview: CustomerImportPreview;
	} | null>(null);
	const [isReading, setIsReading] = useState(false);
	const inputRef = useRef<HTMLInputElement>(null);

	const query = useCallback(
		() => customerRepository.list(search, page),
		[page, search],
	);
	const {
		data,
		current,
		error: loadError,
		refreshing,
		reload: load,
	} = useQuery(
		query,
		"Không tải được khách hàng.",
		page === 1 && !search ? "customers" : undefined,
	);
	useEffect(() => {
		const timer = window.setTimeout(() => {
			setSearch(searchInput);
			setPage(1);
		}, 120);
		return () => window.clearTimeout(timer);
	}, [searchInput]);

	const save = async (input: CustomerInput) => {
		if (action?.mode === "edit")
			await customerRepository.update(action.customer.id, input);
		else await customerRepository.create(input);
		setAction(null);
		await load();
	};

	const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		if (!file) return;
		setIsReading(true);
		setError(null);
		setNotice(null);
		try {
			const existingKeys = await customerRepository.importKeys();
			setImporting({
				fileName: file.name,
				preview: await parseCustomerWorkbook(file, existingKeys),
			});
		} catch (cause) {
			setError(
				cause instanceof Error
					? cause.message
					: "Không đọc được file khách hàng.",
			);
		} finally {
			setIsReading(false);
			event.target.value = "";
		}
	};

	return (
		<>
			<section className="panel customer-import-card">
				<div className="customer-import-icon">
					<Building2 data-icon="xl" />
				</div>
				<div className="customer-import-copy">
					<h2>Dữ liệu khách hàng</h2>
					<p>Danh mục thông tin giao nhận dùng chung cho mọi phiếu cước.</p>
				</div>
				<div className="customer-import-actions">
					<input
						ref={inputRef}
						className="visually-hidden"
						type="file"
						accept=".xlsx,.xls"
						onChange={handleFile}
					/>
					<button
						type="button"
						className="button secondary"
						disabled={isReading}
						onClick={() => inputRef.current?.click()}
					>
						<Upload /> {isReading ? "Đang đọc file..." : "Nhập từ Excel"}
					</button>
					<button
						type="button"
						className="button primary"
						onClick={() => setAction({ mode: "create" })}
					>
						<Plus /> Thêm khách hàng
					</button>
				</div>
			</section>

			<QueryStatus error={loadError} reload={load} refreshing={refreshing} />
			{error && <Alert tone="error">{error}</Alert>}
			{notice && <Alert tone="success">{notice}</Alert>}

			{!data ? (
				loadError ? null : (
					<LoadingState />
				)
			) : (
				<section className="panel catalog-panel">
					<div className="catalog-toolbar customer-toolbar">
						<label className="catalog-field" htmlFor="customer-search">
							<span>Tìm khách hàng</span>
						</label>
						<div data-focus-frame className="catalog-search">
							<Search />
							<input
								id="customer-search"
								value={searchInput}
								placeholder="Nhập tên, mã khách hàng, nhà xe..."
								onChange={(event) => setSearchInput(event.target.value)}
							/>
						</div>
						<span className="catalog-result-count" aria-live="polite">
							{data.resultCount} khách hàng
						</span>
					</div>

					{!current ? (
						loadError ? null : (
							<LoadingState />
						)
					) : data.items.length === 0 ? (
						<EmptyState>
							{search.trim()
								? "Không tìm thấy khách hàng phù hợp."
								: "Chưa có khách hàng nào. Bấm “Thêm khách hàng” để bắt đầu."}
						</EmptyState>
					) : (
						<ResponsiveTable
							label="Bảng khách hàng"
							rows={data.items}
							locked={refreshing}
							describe={(row) => ({
								title: row.customerName,
								subtitle: row.customerCode || "Chưa có mã",
								fields: {
									"Nhà xe": row.carrier || "—",
									"Địa chỉ": row.address || "—",
								},
								actions: (
									<button
										className="button secondary"
										type="button"
										onClick={() => setAction({ mode: "detail", customer: row })}
									>
										Xem chi tiết
									</button>
								),
							})}
						>
							<section
								aria-label="Bảng khách hàng"
								// biome-ignore lint/a11y/noNoninteractiveTabindex: đặt focus để cuộn bảng bằng phím mũi tên.
								tabIndex={0}
								inert={refreshing}
								className="table-scroll"
							>
								<table className="data-table customer-table">
									<thead>
										<tr>
											<th scope="col" className="table-order">
												STT
											</th>
											<th scope="col">Tên khách hàng</th>
											<th scope="col" className="customer-code">
												Mã khách hàng
											</th>
											<th scope="col">Nhà xe</th>
											<th scope="col">Địa chỉ giao hàng</th>
											<th
												scope="col"
												className="customer-actions"
												aria-label="Xem chi tiết"
											/>
										</tr>
									</thead>
									<tbody>
										{data.items.map((customer, index) => (
											<tr key={customer.id}>
												<td className="table-order">
													{(data.page - 1) * data.pageSize + index + 1}
												</td>
												<td>
													<strong>{customer.customerName}</strong>
												</td>
												<td className="customer-code">
													{customer.customerCode || "—"}
												</td>
												<td>{customer.carrier || "—"}</td>
												<td className="customer-address">
													{customer.address || "—"}
												</td>
												<td className="customer-actions">
													<button
														type="button"
														className="row-action"
														title="Xem chi tiết"
														aria-label={`Xem chi tiết ${customer.customerName}`}
														onClick={() =>
															setAction({ mode: "detail", customer })
														}
													>
														<SlidersHorizontal />
													</button>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</section>
						</ResponsiveTable>
					)}
					{current && (
						<Pagination
							label="Phân trang khách hàng"
							page={data.page}
							pageCount={data.pageCount}
							range={{
								total: data.resultCount,
								size: data.pageSize,
								itemLabel: "khách hàng",
							}}
							onPageChange={setPage}
						/>
					)}
				</section>
			)}

			{(action?.mode === "detail" || action?.mode === "delete") && (
				<CustomerDetailDialog
					customer={action.customer}
					onClose={() => setAction(null)}
					onEdit={() => setAction({ mode: "edit", customer: action.customer })}
					onDelete={() =>
						setAction({ mode: "delete", customer: action.customer })
					}
				/>
			)}
			{(action?.mode === "create" || action?.mode === "edit") && (
				<CustomerDialog
					customer={action.mode === "edit" ? action.customer : null}
					onSave={save}
					onClose={() =>
						setAction(
							action.mode === "edit"
								? { mode: "detail", customer: action.customer }
								: null,
						)
					}
				/>
			)}
			{importing && (
				<CustomerImportDialog
					fileName={importing.fileName}
					preview={importing.preview}
					onClose={() => setImporting(null)}
					onConfirm={async () => {
						const rows = importing.preview.rows.filter(
							(row) => row.status === "ready" || row.status === "update",
						);
						const result = await customerRepository.import(rows);
						setImporting(null);
						await load();
						setNotice(
							`Đã thêm ${result.inserted}, cập nhật ${result.updated} khách hàng theo mã; bỏ qua ${result.duplicates} dòng trùng.`,
						);
					}}
				/>
			)}
			{action?.mode === "delete" && (
				<ConfirmDialog
					title="Xóa khách hàng"
					message={`Xóa “${action.customer.customerName}” khỏi danh sách? Việc này không làm thay đổi các phiếu cước đã lập.`}
					onConfirm={async () => {
						await customerRepository.remove(action.customer.id);
						setAction(null);
						await load();
					}}
					onClose={() =>
						setAction({ mode: "detail", customer: action.customer })
					}
				/>
			)}
		</>
	);
}
