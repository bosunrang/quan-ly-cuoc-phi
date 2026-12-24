import { Pencil, Plus, Search, Trash2, UserRoundCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
	type Employee,
	type EmployeeInput,
	employeeDepartment,
	emptyEmployeeInput,
	toEmployeeInput,
} from "../../domain/employees/employee.model";
import { employeeRepository } from "../../domain/employees/employee.repository";
import { userRepository } from "../../domain/users/user.repository";
import { useQuery } from "../../shared/lib/useQuery";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { Pagination } from "../../shared/ui/Pagination";
import { EmptyState, LoadingState } from "../../shared/ui/Panel";
import { QueryStatus } from "../../shared/ui/QueryStatus";
import { ResponsiveTable } from "../../shared/ui/ResponsiveTable";
import { StatusPill } from "../../shared/ui/StatusPill";
import { EmployeeDialog } from "./components/EmployeeDialog";

const PAGE_SIZE = 50;

interface EditorState {
	initial: EmployeeInput;
	editingId: number | null;
}

export function EmployeesPage() {
	const [searchInput, setSearchInput] = useState("");
	const [search, setSearch] = useState("");
	const [requestedPage, setPage] = useState(1);
	const [editor, setEditor] = useState<EditorState | null>(null);
	const [removing, setRemoving] = useState<Employee | null>(null);
	const query = useCallback(() => employeeRepository.list(search), [search]);
	const {
		data,
		current,
		error,
		refreshing,
		reload: loadEmployees,
	} = useQuery(
		query,
		"Không tải được nhân viên.",
		search ? undefined : "employees",
	);
	const accounts = useQuery(
		userRepository.list,
		"Không tải được tài khoản liên kết.",
		"employee-accounts",
	);
	const users = accounts.current ?? [];
	const locked = refreshing || !accounts.current || accounts.refreshing;
	useEffect(() => {
		if (searchInput === search) return;
		const timer = window.setTimeout(() => {
			setSearch(searchInput);
			setPage(1);
		}, 220);
		return () => window.clearTimeout(timer);
	}, [searchInput, search]);
	const save = async (input: EmployeeInput) => {
		if (editor?.editingId)
			await employeeRepository.update(editor.editingId, input);
		else await employeeRepository.create(input);
		setEditor(null);
		await loadEmployees();
	};
	if (!data)
		return error ? (
			<QueryStatus error={error} reload={loadEmployees} />
		) : (
			<LoadingState />
		);
	const total = data.items.length;
	const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
	const page = Math.min(requestedPage, pageCount);
	const offset = (page - 1) * PAGE_SIZE;
	const renderActions = (employee: Employee) => (
		<div className="inline-actions">
			<button
				className="row-action"
				type="button"
				title="Sửa nhân viên"
				onClick={() =>
					setEditor({
						initial: toEmployeeInput(employee),
						editingId: employee.id,
					})
				}
			>
				<Pencil data-icon="sm" />
			</button>
			<button
				className="row-action is-danger"
				type="button"
				title="Xóa nhân viên"
				onClick={() => setRemoving(employee)}
			>
				<Trash2 data-icon="sm" />
			</button>
		</div>
	);
	const visible = data.items.slice(offset, offset + PAGE_SIZE);
	return (
		<>
			<section className="panel employee-intro">
				<div className="employee-intro-icon">
					<UserRoundCheck data-icon="xl" />
				</div>
				<div>
					<h2>Dữ liệu nhân viên</h2>
					<p>Quản lý bộ phận, mã CRM và tài khoản liên kết của nhân viên.</p>
				</div>
				<button
					disabled={locked}
					className="button primary"
					type="button"
					onClick={() =>
						setEditor({ initial: emptyEmployeeInput(), editingId: null })
					}
				>
					<Plus /> Thêm nhân viên
				</button>
			</section>
			<QueryStatus
				error={error}
				reload={loadEmployees}
				refreshing={refreshing}
			/>
			<QueryStatus error={accounts.error} reload={accounts.reload} />
			<section className="panel catalog-panel employee-data-panel">
				<div className="catalog-toolbar employee-toolbar">
					<label className="catalog-field">
						<span>Tìm nhân viên</span>
						<div data-focus-frame className="catalog-search">
							<Search />
							<input
								value={searchInput}
								onChange={(event) => setSearchInput(event.target.value)}
								placeholder="Tìm họ tên, mã CRM hoặc địa chỉ…"
							/>
						</div>
					</label>
					<span className="catalog-result-count" aria-live="polite">
						{total.toLocaleString("vi-VN")} nhân viên
					</span>
				</div>
				{!current ? (
					error ? null : (
						<LoadingState />
					)
				) : total === 0 ? (
					<EmptyState>
						{search.trim()
							? "Không tìm thấy nhân viên phù hợp."
							: "Chưa có nhân viên nào. Bấm “Thêm nhân viên” để bắt đầu."}
					</EmptyState>
				) : (
					<ResponsiveTable
						label="Bảng nhân viên"
						rows={visible}
						locked={locked}
						describe={(row) => ({
							title: row.fullName,
							value: employeeDepartment(row),
							subtitle: row.linkedUsername
								? "@" + row.linkedUsername
								: "Chưa liên kết",
							fields: {
								"Địa chỉ": row.address || "—",
								"Trạng thái": row.isActive ? "Đang hoạt động" : "Tạm ngưng",
							},
							actions: renderActions(row),
						})}
					>
						<section
							key={`${search}-${page}`}
							aria-label="Bảng nhân viên"
							// biome-ignore lint/a11y/noNoninteractiveTabindex: đặt focus để cuộn bảng bằng phím mũi tên.
							tabIndex={0}
							inert={locked}
							className="table-scroll"
						>
							<table className="data-table employee-table">
								<thead>
									<tr>
										<th scope="col" className="table-order">
											STT
										</th>
										<th scope="col">Họ tên</th>
										<th scope="col">Địa chỉ</th>
										<th scope="col">Tài khoản liên kết</th>
										<th scope="col">Trạng thái</th>
										<th scope="col">Thao tác</th>
									</tr>
								</thead>
								<tbody>
									{visible.map((employee, index) => (
										<tr key={employee.id}>
											<td className="table-order">{offset + index + 1}</td>
											<td>
												<strong>{employee.fullName}</strong>
												<span className="cell-meta">
													{employeeDepartment(employee)}
												</span>
											</td>
											<td>{employee.address || "—"}</td>
											<td>
												{employee.linkedUsername ? (
													<span className="employee-account">
														@{employee.linkedUsername}
													</span>
												) : (
													"—"
												)}
											</td>
											<td>
												<StatusPill
													tone={employee.isActive ? "success" : "neutral"}
												>
													{employee.isActive ? "Đang hoạt động" : "Tạm ngưng"}
												</StatusPill>
											</td>
											<td>{renderActions(employee)}</td>
										</tr>
									))}
								</tbody>
							</table>
						</section>
					</ResponsiveTable>
				)}
				{current && (
					<Pagination
						label="Phân trang nhân viên"
						page={page}
						pageCount={pageCount}
						range={{ total, size: PAGE_SIZE, itemLabel: "nhân viên" }}
						onPageChange={setPage}
					/>
				)}
			</section>
			{editor && (
				<EmployeeDialog
					initial={editor.initial}
					editingId={editor.editingId}
					users={users}
					crmMembers={data.crmMembers ?? []}
					onSave={save}
					onClose={() => setEditor(null)}
				/>
			)}
			{removing && (
				<ConfirmDialog
					title="Xóa nhân viên"
					message={`Xóa “${removing.fullName}” khỏi danh sách nhân viên?`}
					onConfirm={async () => {
						await employeeRepository.remove(removing.id);
						setRemoving(null);
						await loadEmployees();
					}}
					onClose={() => setRemoving(null)}
				/>
			)}
		</>
	);
}
