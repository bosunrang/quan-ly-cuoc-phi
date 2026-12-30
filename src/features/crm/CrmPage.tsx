import { Database, Search, Upload } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { type CrmFilters, crmRepository } from "../../domain/crm/repository";
import { formatDate, formatDateTime } from "../../shared/lib/format";
import { useDebouncedValue } from "../../shared/lib/useDebouncedValue";
import { useQuery } from "../../shared/lib/useQuery";
import { useWorkbookPreview } from "../../shared/lib/useWorkbookPreview";
import { Alert } from "../../shared/ui/Alert";
import { DateInput } from "../../shared/ui/DateInput/DateInput";
import { Pagination } from "../../shared/ui/Pagination";
import { EmptyState, LoadingState } from "../../shared/ui/Panel";
import { QueryStatus } from "../../shared/ui/QueryStatus";
import { ResponsiveTable } from "../../shared/ui/ResponsiveTable";
import { CrmPreviewDialog } from "./CrmPreviewDialog";
import { readCrmWorkbook } from "./readWorkbook";

const initial: CrmFilters = { search: "", code: "", from: "", to: "", page: 1 };
export default function CrmPage() {
	const [searchInput, setSearchInput] = useState("");
	const [filters, setFilters] = useState<CrmFilters>(initial);
	const {
		inputRef,
		preview,
		setPreview,
		isReading,
		error,
		importNotice,
		setImportNotice,
		handleFile,
	} = useWorkbookPreview(
		readCrmWorkbook,
		(parsed, name, signal) => crmRepository.preview(name, parsed, signal),
		"Không thể đọc file CRM đã chọn.",
	);

	const query = useCallback(() => crmRepository.list(filters), [filters]);
	const {
		data,
		current,
		error: loadError,
		refreshing,
		reload: load,
	} = useQuery(
		query,
		"Không tải được dữ liệu CRM.",
		filters.page === 1 &&
			!filters.search &&
			!filters.code &&
			!filters.from &&
			!filters.to
			? "crm"
			: undefined,
	);
	const search = useDebouncedValue(searchInput, 120);
	useEffect(() => {
		setFilters((current) =>
			(current.search ?? "") === search
				? current
				: { ...current, search, page: 1 },
		);
	}, [search]);

	async function confirmImport() {
		if (!preview) return;
		const result = await crmRepository.import(preview);
		setPreview(null);
		setSearchInput("");
		setFilters({ ...initial });
		setImportNotice(
			"Đã nhập " +
				result.added +
				" lượt check-in. Bỏ qua " +
				result.duplicates +
				" dòng trùng.",
		);
	}

	return (
		<>
			<section className="panel misa-import-card">
				<div className="misa-import-icon">
					<Database data-icon="xl" />
				</div>
				<div className="misa-import-copy">
					<h2>Dữ liệu check-in CRM</h2>
					{data?.lastImport ? (
						<p>
							<strong>{data.lastImport.fileName}</strong>
							<span>·</span> Nhập {formatDateTime(data.lastImport.importedAt)}
						</p>
					) : (
						<p>
							Chọn báo cáo check-in (.xlsx) xuất từ CRM để tính xăng kinh doanh.
						</p>
					)}
				</div>
				<input
					ref={inputRef}
					className="visually-hidden"
					type="file"
					accept=".xlsx"
					onChange={handleFile}
				/>
				<button
					className="button primary"
					type="button"
					disabled={isReading}
					onClick={() => inputRef.current?.click()}
				>
					<Upload />
					{isReading ? "Đang kiểm tra file..." : "Chọn file CRM"}
				</button>
			</section>

			<QueryStatus error={loadError} reload={load} refreshing={refreshing} />
			{error && <Alert tone="error">{error}</Alert>}
			{importNotice && <Alert tone="success">{importNotice}</Alert>}

			{!data ? (
				loadError ? null : (
					<LoadingState />
				)
			) : (
				<section className="panel catalog-panel">
					<div className="catalog-toolbar crm-toolbar">
						<label className="catalog-field">
							<span>Tìm kiếm</span>
							<div data-focus-frame className="catalog-search">
								<Search />
								<input
									value={searchInput}
									placeholder="Tên, mã CRM hoặc địa chỉ..."
									onChange={(event) => setSearchInput(event.target.value)}
								/>
							</div>
						</label>
						<label className="catalog-field">
							<span>Nhân viên</span>
							<select
								value={filters.code}
								onChange={(e) =>
									setFilters({ ...filters, code: e.target.value, page: 1 })
								}
							>
								<option value="">Tất cả nhân viên</option>
								{data.members.map((m) => (
									<option key={m.code} value={m.code}>
										{m.name} · {m.code}
									</option>
								))}
							</select>
						</label>
						<div className="catalog-field">
							<span>Từ ngày</span>
							<DateInput
								ariaLabel="Từ ngày"
								value={filters.from}
								onChange={(from) => setFilters({ ...filters, from, page: 1 })}
							/>
						</div>
						<div className="catalog-field">
							<span>Đến ngày</span>
							<DateInput
								ariaLabel="Đến ngày"
								value={filters.to}
								onChange={(to) => setFilters({ ...filters, to, page: 1 })}
							/>
						</div>
					</div>

					{!current ? (
						loadError ? null : (
							<LoadingState />
						)
					) : data.items.length === 0 ? (
						<EmptyState>
							Chưa có dữ liệu phù hợp. Bấm “Chọn file CRM” để nhập dữ liệu.
						</EmptyState>
					) : (
						<ResponsiveTable
							label="Bảng dữ liệu CRM"
							rows={data.items}
							describe={(row) => ({
								title: row.name,
								subtitle: formatDate(row.date) + " · " + row.code,
								value: row.time,
								fields: {
									"Tên hoạt động": row.activity || "—",
									"Địa chỉ check-in": row.address || "—",
									"Check-out": row.checkoutAt || "—",
									"Địa chỉ check-out": row.checkoutAddress || "—",
								},
							})}
						>
							<section
								aria-label="Bảng dữ liệu CRM"
								// biome-ignore lint/a11y/noNoninteractiveTabindex: đặt focus để cuộn bảng bằng phím mũi tên.
								tabIndex={0}
								inert={refreshing}
								className="table-scroll"
							>
								<table className="data-table crm-table">
									<thead>
										<tr>
											<th scope="col" className="crm-date">
												Ngày
											</th>
											<th scope="col" className="crm-code">
												Mã CRM
											</th>
											<th scope="col" className="crm-name">
												Nhân viên
											</th>
											<th scope="col">Tên hoạt động</th>
											<th scope="col" className="crm-time">
												Check-in
											</th>
											<th scope="col">Địa chỉ check-in</th>
											<th scope="col" className="crm-time">
												Check-out
											</th>
											<th scope="col">Địa chỉ check-out</th>
										</tr>
									</thead>
									<tbody>
										{data.items.map((row) => (
											<tr key={row.id}>
												<td>{formatDate(row.date)}</td>
												<td className="crm-code">{row.code}</td>
												<td className="crm-name">
													<strong>{row.name}</strong>
												</td>
												<td>{row.activity || "—"}</td>
												<td className="crm-time">{row.time}</td>
												<td className="misa-address-cell">
													{row.address || "—"}
												</td>
												<td className="crm-time" title={row.checkoutAt}>
													{row.checkoutAt.slice(11) || "—"}
												</td>
												<td className="misa-address-cell">
													{row.checkoutAddress || "—"}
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
							label="Phân trang dữ liệu CRM"
							page={data.page}
							pageCount={Math.max(1, Math.ceil(data.count / data.pageSize))}
							range={{
								total: data.count,
								size: data.pageSize,
								itemLabel: "dòng",
							}}
							onPageChange={(page) =>
								setFilters((current) => ({ ...current, page }))
							}
						/>
					)}
				</section>
			)}

			{preview && (
				<CrmPreviewDialog
					preview={preview}
					onClose={() => setPreview(null)}
					onConfirm={confirmImport}
				/>
			)}
		</>
	);
}
