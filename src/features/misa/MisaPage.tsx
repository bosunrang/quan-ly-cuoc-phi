import { Database, Search, Upload } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { MisaListFilters } from "../../domain/misa/misa.model";
import { misaRepository } from "../../domain/misa/misa.repository";
import { formatDate, formatDateTime } from "../../shared/lib/format";
import { useDebouncedValue } from "../../shared/lib/useDebouncedValue";
import { useNarrowTable } from "../../shared/lib/useMobileLayout";
import { useQuery } from "../../shared/lib/useQuery";
import { useWorkbookPreview } from "../../shared/lib/useWorkbookPreview";
import { Alert } from "../../shared/ui/Alert";
import { Pagination } from "../../shared/ui/Pagination";
import { EmptyState, LoadingState } from "../../shared/ui/Panel";
import { QueryStatus } from "../../shared/ui/QueryStatus";
import { ResponsiveTable } from "../../shared/ui/ResponsiveTable";
import { MisaImportPreviewDialog } from "./MisaImportPreviewDialog";
import { parseMisaWorkbook } from "./misa.workbook";

const number = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });

export function MisaPage() {
	const narrow = useNarrowTable();
	const [expanded, setExpanded] = useState(false);
	const [searchInput, setSearchInput] = useState("");
	const [filters, setFilters] = useState<MisaListFilters>({
		page: 1,
		pageSize: 50,
	});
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
		parseMisaWorkbook,
		(parsed, _name, signal) => misaRepository.preview(parsed, signal),
		"Không thể đọc file MISA đã chọn.",
	);

	const query = useCallback(() => misaRepository.list(filters), [filters]);
	const {
		data,
		current,
		error: loadError,
		refreshing,
		reload: load,
	} = useQuery(
		query,
		"Không tải được dữ liệu MISA.",
		filters.page === 1 && !filters.province && !filters.search
			? "misa"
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
		const result = await misaRepository.import(preview);
		setPreview(null);
		// Đổi bộ lọc đã tự tải lại danh sách; chỉ gọi tay khi đang ở trang 1.
		if (filters.page === 1) await load();
		else setFilters((current) => ({ ...current, page: 1 }));
		setImportNotice(
			result.inserted === 0 && result.duplicates > 0
				? "Không có dòng mới: toàn bộ dữ liệu đã tồn tại."
				: null,
		);
	}

	return (
		<>
			<section className="panel misa-import-card">
				<div className="misa-import-icon">
					<Database data-icon="xl" />
				</div>
				<div className="misa-import-copy">
					<h2>Dữ liệu bán hàng MISA</h2>
					{data?.lastImport ? (
						<p>
							<strong>{data.lastImport.fileName}</strong>
							<span>·</span> Nhập {formatDateTime(data.lastImport.importedAt)}
						</p>
					) : (
						<p>Chọn file Sổ chi tiết bán hàng xuất từ MISA.</p>
					)}
				</div>
				<input
					ref={inputRef}
					className="visually-hidden"
					type="file"
					accept=".xlsx,.xls"
					onChange={handleFile}
				/>
				<button
					className="button primary"
					type="button"
					disabled={isReading}
					onClick={() => inputRef.current?.click()}
				>
					<Upload />
					{isReading ? "Đang kiểm tra file..." : "Chọn file MISA"}
				</button>
			</section>

			<QueryStatus error={loadError} reload={load} refreshing={refreshing} />
			{error && <Alert tone="error">{error}</Alert>}
			{importNotice && <Alert tone="warning">{importNotice}</Alert>}

			{!data ? (
				loadError ? null : (
					<LoadingState />
				)
			) : (
				<section className="panel catalog-panel">
					<div className="catalog-toolbar misa-toolbar">
						<label className="catalog-field">
							<span>Tìm khách hàng</span>
							<div data-focus-frame className="catalog-search">
								<Search />
								<input
									value={searchInput}
									placeholder="Nhập tên khách hàng..."
									onChange={(event) => setSearchInput(event.target.value)}
								/>
							</div>
						</label>
						<label className="catalog-field">
							<span>Tỉnh/Thành</span>
							<select
								value={filters.province ?? ""}
								onChange={(event) =>
									setFilters((current) => ({
										...current,
										province: event.target.value,
										page: 1,
									}))
								}
							>
								<option value="">Tất cả tỉnh/thành</option>
								{data.provinces.map((province) => (
									<option key={province} value={province}>
										{province}
									</option>
								))}
							</select>
						</label>
						{!narrow && data.items.length > 0 && (
							<button
								className="button secondary"
								type="button"
								aria-expanded={expanded}
								onClick={() => setExpanded(!expanded)}
							>
								{expanded ? "Thu gọn dòng" : "Xem đủ nội dung"}
							</button>
						)}
					</div>

					{!current ? (
						loadError ? null : (
							<LoadingState />
						)
					) : data.items.length === 0 ? (
						<EmptyState>
							Chưa có dữ liệu phù hợp. Bấm “Chọn file MISA” để nhập dữ liệu.
						</EmptyState>
					) : (
						<ResponsiveTable
							label="Bảng dữ liệu MISA"
							rows={data.items}
							describe={(row) => ({
								title: row.customerName,
								subtitle:
									formatDate(row.documentDate) +
									" · " +
									(row.customerCode || "—"),
								value: "SL " + number.format(row.quantitySold),
								fields: {
									"Mặt hàng": row.productName || "—",
									"Địa chỉ": row.address || "—",
									"Tỉnh/TP": row.provinceCity || "—",
								},
							})}
						>
							<section
								aria-label="Bảng dữ liệu MISA"
								// biome-ignore lint/a11y/noNoninteractiveTabindex: đặt focus để cuộn bảng bằng phím mũi tên.
								tabIndex={0}
								inert={refreshing}
								className="table-scroll"
							>
								<table
									className="data-table misa-table"
									data-compact={!narrow && !expanded}
								>
									<thead>
										<tr>
											<th scope="col" className="misa-col-date">
												Ngày
											</th>
											<th scope="col" className="misa-col-customer-code">
												Mã khách hàng
											</th>
											<th scope="col">Khách hàng</th>
											<th scope="col">Địa chỉ</th>
											<th scope="col">Mặt hàng</th>
											<th
												scope="col"
												className="table-number misa-col-quantity"
											>
												Số lượng
											</th>
											<th scope="col" className="misa-col-province">
												Tỉnh/TP
											</th>
										</tr>
									</thead>
									<tbody>
										{data.items.map((row) => (
											<tr key={row.id}>
												<td className="misa-col-date">
													{formatDate(row.documentDate)}
												</td>
												<td className="misa-col-customer-code">
													{row.customerCode || "—"}
												</td>
												<td>
													<strong>{row.customerName}</strong>
												</td>
												<td className="misa-address-cell">
													<span>{row.address || "—"}</span>
												</td>
												<td className="misa-product-cell">
													<span>{row.productName || "—"}</span>
												</td>
												<td className="table-number misa-col-quantity strong-number">
													{number.format(row.quantitySold)}
												</td>
												<td className="misa-col-province">
													{row.provinceCity || "—"}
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
							label="Phân trang dữ liệu MISA"
							page={data.page}
							pageCount={data.pageCount}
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
				<MisaImportPreviewDialog
					preview={preview}
					onClose={() => setPreview(null)}
					onConfirm={confirmImport}
				/>
			)}
		</>
	);
}
