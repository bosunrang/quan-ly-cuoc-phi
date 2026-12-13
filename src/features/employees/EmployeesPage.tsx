import { Pencil, Plus, Search, Trash2, UserRoundCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
	type Employee,
	type EmployeeInput,
	type EmployeeListResult,
	emptyEmployeeInput,
	toEmployeeInput,
} from "../../domain/employees/employee.model";
import { employeeRepository } from "../../domain/employees/employee.repository";
import type { ManagedUser } from "../../domain/users/user.model";
import { userRepository } from "../../domain/users/user.repository";
import { Alert } from "../../shared/ui/Alert";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { Pagination } from "../../shared/ui/Pagination";
import { EmptyState, LoadingState } from "../../shared/ui/Panel";
import { StatusPill } from "../../shared/ui/StatusPill";
import { EmployeeDialog } from "./components/EmployeeDialog";

const PAGE_SIZE = 50;

interface EditorState {
	initial: EmployeeInput;
	editingId: number | null;
}

export function EmployeesPage() {
	const [data, setData] = useState<EmployeeListResult | null>(null);
	const [users, setUsers] = useState<ManagedUser[]>([]);
	const [searchInput, setSearchInput] = useState("");
	const [search, setSearch] = useState("");
	const [requestedPage, setPage] = useState(1);
	const [editor, setEditor] = useState<EditorState | null>(null);
	const [removing, setRemoving] = useState<Employee | null>(null);
	const [error, setError] = useState<string | null>(null);
	const loadRequest = useRef(0);
	const loadEmployees = useCallback(async () => {
		const requestId = loadRequest.current + 1;
		loadRequest.current = requestId;
		try {
			const employees = await employeeRepository.list(search);
			if (loadRequest.current !== requestId) return;
			setData(employees);
			setError(null);
		} catch (cause) {
			if (loadRequest.current !== requestId) return;
			setError(
				cause instanceof Error ? cause.message : "Không tải được nhân viên.",
			);
		}
	}, [search]);
	useEffect(() => {
		void loadEmployees();
	}, [loadEmployees]);
	useEffect(() => {
		void userRepository
			.list()
			.then(setUsers)
			.catch(() => setUsers([]));
	}, []);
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
		return error ? <Alert tone="error">{error}</Alert> : <LoadingState />;
	const total = data.items.length;
	const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
	const page = Math.min(requestedPage, pageCount);
	const offset = (page - 1) * PAGE_SIZE;
	const visible = data.items.slice(offset, offset + PAGE_SIZE);
	return (
		<>
			<section className="panel employee-intro">
				<div className="employee-intro-icon">
					<UserRoundCheck size={22} />
				</div>
				<div>
					<h2>Dữ liệu nhân viên</h2>
					<p>Quản lý nhân sự phụ trách khu vực và tài khoản làm việc.</p>
				</div>
				<button
					className="button primary"
					type="button"
					onClick={() =>
						setEditor({ initial: emptyEmployeeInput(), editingId: null })
					}
				>
					<Plus size={16} /> Thêm nhân viên
				</button>
			</section>
			{error && <Alert tone="error">{error}</Alert>}
			<section className="panel catalog-panel employee-data-panel">
				<div className="catalog-toolbar employee-toolbar">
					<label className="catalog-field">
						<span>Tìm nhân viên</span>
						<div data-focus-frame className="catalog-search">
							<Search size={16} />
							<input
								value={searchInput}
								onChange={(event) => setSearchInput(event.target.value)}
								placeholder="Nhập họ tên hoặc khu vực..."
							/>
						</div>
					</label>
					<span className="catalog-result-count" aria-live="polite">
						{total.toLocaleString("vi-VN")} nhân viên
					</span>
				</div>
				{total === 0 ? (
					<EmptyState>
						{search.trim()
							? "Không tìm thấy nhân viên phù hợp."
							: "Chưa có nhân viên nào. Bấm “Thêm nhân viên” để bắt đầu."}
					</EmptyState>
				) : (
					<section
						key={`${search}-${page}`}
						aria-label="Bảng nhân viên"
						// biome-ignore lint/a11y/noNoninteractiveTabindex: đặt focus để cuộn bảng bằng phím mũi tên.
						tabIndex={0}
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
										<td>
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
													<Pencil size={14} />
												</button>
												<button
													className="row-action is-danger"
													type="button"
													title="Xóa nhân viên"
													onClick={() => setRemoving(employee)}
												>
													<Trash2 size={14} />
												</button>
											</div>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</section>
				)}
				<Pagination
					label="Phân trang nhân viên"
					page={page}
					pageCount={pageCount}
					range={{ total, size: PAGE_SIZE, itemLabel: "nhân viên" }}
					onPageChange={setPage}
				/>
			</section>
			{editor && (
				<EmployeeDialog
					initial={editor.initial}
					editingId={editor.editingId}
					users={users}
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
