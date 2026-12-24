import { Boxes, ClipboardPenLine, Fuel, LayoutGrid, Route } from "lucide-react";
import { useState } from "react";
import type {
	CreateUserInput,
	GrantablePage,
	ManagedUser,
} from "../../../domain/users/user.model";
import { validateNewUser } from "../../../domain/users/user.model";
import { Alert } from "../../../shared/ui/Alert";
import { Dialog } from "../../../shared/ui/Dialog";
import { Field, FieldGrid } from "../../../shared/ui/Field";
import type { PageId } from "../../../types";

function isFuelPage(page: GrantablePage) {
	return page.key === "fuel" || page.key === "sales_fuel";
}

interface UserDialogProps {
	/** null = tạo mới. */
	user: ManagedUser | null;
	grantable: GrantablePage[];
	linkedCodes: Set<string | undefined>;
	onSave: (input: CreateUserInput) => Promise<void>;
	onClose: () => void;
}

export function UserDialog({
	user,
	grantable,
	linkedCodes,
	onSave,
	onClose,
}: UserDialogProps) {
	const isEdit = Boolean(user);
	const [username, setUsername] = useState(user?.username ?? "");
	const [fullName, setFullName] = useState(user?.fullName ?? "");
	const [password, setPassword] = useState("");
	const [confirmation, setConfirmation] = useState("");
	const [isAdmin, setIsAdmin] = useState(user?.isAdmin ?? false);
	const [pages, setPages] = useState<PageId[]>(user?.pages ?? []);
	const [crmCode, setCrmCode] = useState(
		user?.crmCode || user?.profileCrmCode || "",
	);
	const members =
		grantable.find((page) => page.key === "sales_fuel")?.members ?? [];
	const needsCrm = !isAdmin && pages.includes("sales_fuel");
	const salesOnly =
		needsCrm || user?.department === "sales" || !!user?.profileCrmCode;
	const visiblePages = grantable.filter(({ key }) =>
		salesOnly
			? key === "sales_fuel"
			: user?.department !== "delivery" || key !== "sales_fuel",
	);
	const grantedPages = pages.filter((key) =>
		visiblePages.some((page) => page.key === key),
	);
	const pageIcons: Partial<Record<PageId, typeof LayoutGrid>> = {
		dashboard: LayoutGrid,
		entries: ClipboardPenLine,
		fuel: Fuel,
		sales_fuel: Route,
		reports_employee: Boxes,
	};

	const toggle = (key: PageId) =>
		setPages((current) =>
			current.includes(key)
				? current.filter((item) => item !== key)
				: [...current, key],
		);

	const confirm = async () => {
		if (!isEdit) {
			const problem = validateNewUser({
				username,
				fullName,
				password,
				isAdmin,
				pages: grantedPages,
			});
			if (problem) throw new Error(problem);
			if (password !== confirmation)
				throw new Error("Xác nhận mật khẩu chưa khớp.");
		} else if (!fullName.trim()) {
			throw new Error("Vui lòng nhập họ tên.");
		}
		if (needsCrm && !members.some((member) => member.code === crmCode))
			throw new Error("Vui lòng chọn nhân viên kinh doanh trong dữ liệu CRM.");
		await onSave({
			username,
			fullName,
			password,
			isAdmin,
			pages: grantedPages,
			crmCode: needsCrm ? crmCode : "",
		});
	};

	function accessGroup(title: string, options: GrantablePage[]) {
		if (!options.length) return null;
		return (
			<fieldset className="user-access-field">
				<legend>{title}</legend>
				<div className="page-picker user-page-picker">
					{options.map((page) => {
						const Icon = pageIcons[page.key];
						const isSelected = pages.includes(page.key);
						return (
							<label
								className={`page-option user-page-option${isSelected ? " is-selected" : ""}`}
								key={page.key}
							>
								<span className="user-page-icon">
									{Icon && <Icon aria-hidden="true" />}
								</span>
								<span className="user-page-copy">
									<strong>{page.label}</strong>
									<small>{page.description}</small>
								</span>
								<input
									type="checkbox"
									aria-label={page.label}
									checked={isSelected}
									onChange={() => toggle(page.key)}
								/>
							</label>
						);
					})}
				</div>
			</fieldset>
		);
	}

	return (
		<Dialog
			className="user-dialog"
			title={isEdit ? "Sửa tài khoản" : "Thêm người dùng"}
			confirmLabel={isEdit ? "Lưu thay đổi" : "Tạo tài khoản"}
			onConfirm={confirm}
			onClose={onClose}
		>
			<FieldGrid>
				<Field label="Họ và tên *">
					{(id) => (
						<input
							id={id}
							type="text"
							value={fullName}
							onChange={(event) => setFullName(event.target.value)}
						/>
					)}
				</Field>
				<Field
					label="Tên đăng nhập *"
					hint={isEdit ? "Không đổi được sau khi tạo" : undefined}
				>
					{(id) => (
						<input
							id={id}
							type="text"
							autoComplete="off"
							autoCapitalize="none"
							spellCheck={false}
							value={username}
							disabled={isEdit}
							onChange={(event) => setUsername(event.target.value)}
						/>
					)}
				</Field>
				<Field label="Vai trò *">
					{(id) => (
						<select
							id={id}
							disabled={isEdit}
							value={isAdmin ? "admin" : "employee"}
							onChange={(event) => setIsAdmin(event.target.value === "admin")}
						>
							<option value="employee">Nhân viên</option>
							<option value="admin">Quản trị viên</option>
						</select>
					)}
				</Field>
				{!isEdit && (
					<>
						<Field
							label="Mật khẩu tạm thời *"
							hint="Ít nhất 8 ký tự. Cần đổi khi đăng nhập lần đầu."
						>
							{(id) => (
								<input
									id={id}
									type="password"
									autoComplete="new-password"
									value={password}
									onChange={(event) => setPassword(event.target.value)}
								/>
							)}
						</Field>
						<Field label="Xác nhận mật khẩu *">
							{(id) => (
								<input
									id={id}
									type="password"
									autoComplete="new-password"
									value={confirmation}
									onChange={(event) => setConfirmation(event.target.value)}
								/>
							)}
						</Field>
					</>
				)}
			</FieldGrid>

			{isAdmin ? (
				<Alert tone="info">
					Tài khoản quản trị có quyền truy cập toàn bộ các thẻ.
				</Alert>
			) : (
				accessGroup("Tính xăng nhân viên", visiblePages.filter(isFuelPage))
			)}
			{needsCrm && (
				<Field
					label="Nhân viên kinh doanh trong CRM *"
					hint={
						user?.profileCrmCode
							? members.some((member) => member.code === user.profileCrmCode)
								? "Mã CRM lấy từ hồ sơ nhân viên đã liên kết."
								: `Kiểm tra trạng thái hồ sơ kinh doanh có mã ${user.profileCrmCode} trong mục Nhân viên.`
							: members.length
								? "Tài khoản chỉ được mở thẻ Tính xăng kinh doanh và xem lộ trình của mã CRM này."
								: "Hãy thêm nhân viên kinh doanh có mã CRM trong mục Nhân viên."
					}
				>
					{(id) => (
						<select
							id={id}
							disabled={!members.length || !!user?.profileCrmCode}
							value={crmCode}
							onChange={(event) => setCrmCode(event.target.value)}
						>
							<option value="">Chọn nhân viên theo tên và mã CRM</option>
							{members.map(({ code, name }) => (
								<option
									key={code}
									value={code}
									disabled={linkedCodes.has(code)}
								>
									{name} · {code}
									{linkedCodes.has(code) ? " (đã liên kết)" : ""}
								</option>
							))}
						</select>
					)}
				</Field>
			)}
			{!isAdmin &&
				accessGroup(
					"Các thẻ khác",
					visiblePages.filter((page) => !isFuelPage(page)),
				)}
		</Dialog>
	);
}
