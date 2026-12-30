import { KeyRound, Search, UserPlus, Users, X } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import type {
	CreateUserInput,
	ManagedUser,
} from "../../domain/users/user.model";
import { accessLabel } from "../../domain/users/user.model";
import { userRepository } from "../../domain/users/user.repository";
import { normalizeText } from "../../shared/lib/text";
import { useQuery } from "../../shared/lib/useQuery";
import { Dialog } from "../../shared/ui/Dialog";
import { Pagination } from "../../shared/ui/Pagination";
import { EmptyState, LoadingState, PanelHeader } from "../../shared/ui/Panel";
import { QueryStatus } from "../../shared/ui/QueryStatus";
import { ResponsiveTable } from "../../shared/ui/ResponsiveTable";
import { RowActionIcon } from "../../shared/ui/RowActionIcon";
import { StatusPill } from "../../shared/ui/StatusPill";
import type { CurrentUser } from "../../types";
import { PasswordDialog } from "./components/PasswordDialog";
import { UserDialog } from "./components/UserDialog";

const PAGE_SIZE = 25;

interface UsersPageProps {
	currentUser: CurrentUser;
	onRenameSelf: (fullName: string) => void;
}

type UserAction =
	| { kind: "edit"; user: ManagedUser | null }
	| { kind: "password" | "access" | "delete"; user: ManagedUser };

export function UsersPage({ currentUser, onRenameSelf }: UsersPageProps) {
	const [action, setAction] = useState<UserAction | null>(null);
	const [search, setSearch] = useState("");
	const [status, setStatus] = useState("");
	const [requestedPage, setPage] = useState(1);
	const searchInput = useRef<HTMLInputElement>(null);
	const panel = useRef<HTMLElement>(null);

	const loadUsers = useCallback(
		() => Promise.all([userRepository.list(), userRepository.grantablePages()]),
		[],
	);
	const {
		current,
		error,
		refreshing,
		reload: load,
	} = useQuery(loadUsers, "Không tải được danh sách người dùng.", "users");
	const close = () => setAction(null);
	const refresh = async () => {
		close();
		await load();
	};

	const save = async (input: CreateUserInput) => {
		if (action?.kind !== "edit") return;
		const user = action.user;
		if (user) {
			const saved = await userRepository.update(user.id, {
				fullName: input.fullName,
				...(!user.isAdmin && { pages: input.pages, crmCode: input.crmCode }),
			});
			if (user.id === currentUser.id) onRenameSelf(saved.fullName);
		} else {
			await userRepository.create(input);
		}
		await refresh();
	};

	if (error) return <QueryStatus error={error} reload={load} />;
	if (!current) return <LoadingState />;
	const [users, grantable] = current;

	const query = normalizeText(search);
	const filtered = users.filter(
		(user) =>
			(!status || user.isActive === (status === "active")) &&
			normalizeText(
				`${user.fullName} ${user.username} ${user.crmCode ?? ""}`,
			).includes(query),
	);
	const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
	const page = Math.min(requestedPage, pageCount);
	const accessFor = (user: ManagedUser) =>
		user.isAdmin
			? "Toàn bộ thẻ"
			: grantable
					.filter((item) => user.pages.includes(item.key))
					.map((item) =>
						item.key === "sales_fuel" && user.crmCode
							? `${item.label} · ${user.crmCode}`
							: accessLabel(item),
					)
					.join(", ") || "Chưa cấp thẻ nào";

	const renderActions = (user: ManagedUser) => {
		const self = user.id === currentUser.id;
		const lockLabel = user.isActive ? "Khóa" : "Mở khóa";
		return (
			<div className="user-actions">
				<button
					type="button"
					className="row-action"
					title="Sửa người dùng"
					aria-label={`Sửa người dùng ${user.fullName}`}
					onClick={() => setAction({ kind: "edit", user })}
				>
					<RowActionIcon kind="edit" />
				</button>
				<button
					type="button"
					className="row-action user-password"
					title="Đặt lại mật khẩu"
					aria-label={`Đặt lại mật khẩu ${user.fullName}`}
					onClick={() => setAction({ kind: "password", user })}
				>
					<KeyRound aria-hidden="true" />
				</button>
				{!self && (
					<button
						type="button"
						className={`row-action ${user.isActive ? "user-lock" : "user-unlock"}`}
						title={`${lockLabel} người dùng`}
						aria-label={`${lockLabel} ${user.fullName}`}
						onClick={() => setAction({ kind: "access", user })}
					>
						<RowActionIcon kind={user.isActive ? "lock" : "unlock"} />
					</button>
				)}
				{!self && !user.isAdmin && (
					<button
						type="button"
						className="row-action is-danger"
						title="Xóa tài khoản"
						aria-label={`Xóa tài khoản ${user.fullName}`}
						onClick={() => setAction({ kind: "delete", user })}
					>
						<RowActionIcon kind="delete" />
					</button>
				)}
			</div>
		);
	};
	const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
	const changePage = (next: number) => {
		setPage(next);
		const list = panel.current?.querySelector(
			".table-scroll, .mobile-record-results",
		);
		if (list) list.scrollTop = 0;
	};
	const changeSearch = (value: string) => {
		setSearch(value);
		changePage(1);
	};

	return (
		<>
			<QueryStatus refreshing={refreshing} reload={load} />
			<section className="panel user-intro">
				<PanelHeader
					title="Tài khoản người dùng"
					description="Để nhân viên xem báo cáo cước của mình, hãy cấp thẻ báo cáo và liên kết tài khoản tại mục Nhân viên."
					icon={<Users data-icon="xl" aria-hidden="true" />}
					actions={
						<button
							type="button"
							disabled={refreshing}
							className="button primary"
							onClick={() => setAction({ kind: "edit", user: null })}
						>
							<UserPlus aria-hidden="true" /> Thêm người dùng
						</button>
					}
				/>
			</section>
			<section
				ref={panel}
				className="panel catalog-panel user-panel"
				aria-label="Danh sách người dùng"
			>
				<div className="user-toolbar">
					<div data-focus-frame className="user-search">
						<Search aria-hidden="true" />
						<input
							type="search"
							ref={searchInput}
							value={search}
							autoComplete="off"
							spellCheck={false}
							aria-label="Tìm họ tên, tên đăng nhập hoặc mã CRM"
							placeholder="Tìm tên, tài khoản hoặc mã CRM…"
							onChange={(event) => changeSearch(event.target.value)}
						/>
						{search && (
							<button
								type="button"
								aria-label="Xóa tìm kiếm"
								title="Xóa tìm kiếm"
								onClick={() => {
									changeSearch("");
									searchInput.current?.focus();
								}}
							>
								<X aria-hidden="true" />
							</button>
						)}
					</div>
					<select
						value={status}
						aria-label="Trạng thái người dùng"
						onChange={(event) => {
							setStatus(event.target.value);
							changePage(1);
						}}
					>
						<option value="">Tất cả trạng thái</option>
						<option value="active">Đang hoạt động</option>
						<option value="locked">Đã khóa</option>
					</select>
				</div>
				{filtered.length ? (
					<ResponsiveTable
						label="Bảng tài khoản"
						rows={visible}
						locked={refreshing}
						describe={(row) => ({
							title: row.fullName,
							subtitle:
								"@" +
								row.username +
								(row.id === currentUser.id ? " · Đang đăng nhập" : ""),
							fields: {
								"Vai trò": row.isAdmin ? "Quản trị viên" : "Nhân viên",
								"Thẻ được truy cập": row.isActive ? accessFor(row) : "—",
								"Trạng thái": row.isActive
									? row.mustChangePassword
										? "Chờ đổi mật khẩu"
										: "Đang hoạt động"
									: "Đã khóa",
							},
							actions: renderActions(row),
						})}
					>
						<section
							inert={refreshing}
							aria-label="Bảng tài khoản"
							// biome-ignore lint/a11y/noNoninteractiveTabindex: Cho phép cuộn bảng bằng bàn phím.
							tabIndex={0}
							className="table-scroll"
						>
							<table
								className="data-table user-table"
								aria-label="Tài khoản người dùng"
							>
								<colgroup>
									<col className="user-name-column" />
									<col className="user-login-column" />
									<col className="user-role-column" />
									<col />
									<col className="user-status-column" />
									<col className="user-actions-column" />
								</colgroup>
								<thead>
									<tr>
										<th scope="col">Người dùng</th>
										<th scope="col">Tên đăng nhập</th>
										<th scope="col">Vai trò</th>
										<th scope="col">Thẻ được truy cập</th>
										<th scope="col">Trạng thái</th>
										<th scope="col">Thao tác</th>
									</tr>
								</thead>
								<tbody>
									{visible.map((user) => {
										const self = user.id === currentUser.id;

										const access = accessFor(user);
										return (
											<tr key={user.id}>
												<td>
													<strong>{user.fullName}</strong>
													{self && (
														<span className="cell-meta">Đang đăng nhập</span>
													)}
													{user.isActive && user.mustChangePassword && (
														<span className="cell-meta">Chờ đổi mật khẩu</span>
													)}
												</td>
												<td>{user.username}</td>
												<td>{user.isAdmin ? "Quản trị viên" : "Nhân viên"}</td>
												<td>{user.isActive ? access : "—"}</td>
												<td>
													<StatusPill
														tone={user.isActive ? "success" : "danger"}
														icon={<i aria-hidden="true" />}
													>
														{user.isActive ? "Đang hoạt động" : "Đã khóa"}
													</StatusPill>
												</td>
												<td>{renderActions(user)}</td>
											</tr>
										);
									})}
								</tbody>
							</table>
						</section>
					</ResponsiveTable>
				) : (
					<EmptyState>
						<div role="status">
							<h3>
								{users.length
									? "Không có người dùng phù hợp"
									: "Chưa có người dùng"}
							</h3>
							{users.length
								? "Thử tìm kiếm khác hoặc xóa bộ lọc để xem toàn bộ người dùng."
								: "Nhấn Thêm người dùng để tạo tài khoản."}
						</div>
					</EmptyState>
				)}
				<Pagination
					page={page}
					pageCount={pageCount}
					onPageChange={changePage}
					label="Phân trang người dùng"
					range={{
						total: filtered.length,
						size: PAGE_SIZE,
						itemLabel: "người dùng",
					}}
				/>
			</section>

			{action?.kind === "edit" && (
				<UserDialog
					user={action.user}
					grantable={grantable}
					linkedCodes={
						new Set(
							users
								.filter((u) => u.id !== action.user?.id)
								.flatMap((u) => [u.crmCode, u.profileCrmCode]),
						)
					}
					onSave={save}
					onClose={close}
				/>
			)}
			{action?.kind === "password" && (
				<PasswordDialog
					user={action.user}
					self={action.user.id === currentUser.id}
					onSave={async (password) => {
						await userRepository.resetPassword(action.user.id, password);
						await refresh();
					}}
					onClose={close}
				/>
			)}
			{action?.kind === "access" && (
				<Dialog
					notice={action.user.isActive ? "warning" : "info"}
					title={
						action.user.isActive ? "Khóa người dùng?" : "Mở khóa người dùng?"
					}
					subtitle={`${action.user.fullName} · @${action.user.username}`}
					confirmLabel={action.user.isActive ? "Khóa người dùng" : "Mở khóa"}
					confirmClassName={action.user.isActive ? "danger" : "primary"}
					onConfirm={async () => {
						await userRepository.update(action.user.id, {
							isActive: !action.user.isActive,
						});
						await refresh();
					}}
					onClose={close}
				>
					<p className="confirm-message">
						{action.user.isActive
							? "Người dùng sẽ bị đăng xuất khỏi mọi thiết bị và không thể đăng nhập cho đến khi được mở khóa."
							: "Người dùng có thể đăng nhập lại với các quyền đã được cấp."}
					</p>
				</Dialog>
			)}
			{action?.kind === "delete" && (
				<Dialog
					title="Xóa tài khoản nhân viên"
					notice="delete"
					subtitle={`Xóa tài khoản ${action.user.fullName} (${action.user.username})? Thao tác này không thể hoàn tác.`}
					confirmLabel="Xóa tài khoản"
					confirmClassName="danger"
					onConfirm={async () => {
						await userRepository.remove(action.user.id);
						await refresh();
					}}
					onClose={close}
				>
					<p className="confirm-message">
						Chỉ xóa được tài khoản chưa phát sinh dữ liệu. Với tài khoản đã có
						dữ liệu, hãy dùng chức năng khóa để giữ lịch sử.
					</p>
				</Dialog>
			)}
		</>
	);
}
