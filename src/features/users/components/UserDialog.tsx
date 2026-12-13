import { Boxes, ClipboardPenLine, Fuel, LayoutGrid } from "lucide-react";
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

interface UserDialogProps {
	/** null = tạo mới. */
	user: ManagedUser | null;
	grantable: GrantablePage[];
	onSave: (input: CreateUserInput) => Promise<void>;
	onClose: () => void;
}

export function UserDialog({
	user,
	grantable,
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
	const pageIcons: Partial<Record<PageId, typeof LayoutGrid>> = {
		dashboard: LayoutGrid,
		entries: ClipboardPenLine,
		fuel: Fuel,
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
				pages,
			});
			if (problem) throw new Error(problem);
			if (password !== confirmation)
				throw new Error("Xác nhận mật khẩu chưa khớp.");
		} else if (!fullName.trim()) {
			throw new Error("Vui lòng nhập họ tên.");
		}
		await onSave({ username, fullName, password, isAdmin, pages });
	};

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
				<fieldset className="user-access-field">
					<legend>Thẻ được truy cập</legend>
					<p className="user-access-hint">
						Chọn các thẻ người dùng được phép mở.
					</p>
					<div className="page-picker user-page-picker">
						{grantable.map((page) => {
							const Icon = pageIcons[page.key];
							const isSelected = pages.includes(page.key);
							return (
								<label
									className={`page-option user-page-option${isSelected ? " is-selected" : ""}`}
									key={page.key}
								>
									<span className="user-page-icon">
										{Icon && <Icon size={16} aria-hidden="true" />}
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
			)}
		</Dialog>
	);
}
