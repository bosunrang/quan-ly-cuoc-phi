import {
	Check,
	Eye,
	EyeOff,
	Fuel,
	Info,
	LayoutGrid,
	ShieldCheck,
} from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import type {
	CreateUserInput,
	GrantablePage,
	ManagedUser,
} from "../../../domain/users/user.model";
import { accessLabel, validateNewUser } from "../../../domain/users/user.model";
import { Dialog } from "../../../shared/ui/Dialog";
import { Field } from "../../../shared/ui/Field";
import type { PageId } from "../../../types";

function isFuelPage(page: GrantablePage) {
	return (
		page.key === "fuel" ||
		page.key === "sales_fuel" ||
		page.key === "reports_sales_fuel"
	);
}

function PasswordField({
	confirmation = false,
	value,
	onChange,
	hintId,
}: {
	confirmation?: boolean;
	value: string;
	onChange: (value: string) => void;
	hintId: string;
}) {
	const [shown, setShown] = useState(false);
	const label = confirmation ? "Xác nhận mật khẩu" : "Mật khẩu tạm thời";
	const Icon = shown ? EyeOff : Eye;
	return (
		<Field label={label + " *"}>
			{(id) => (
				<div className="user-password-input">
					<input
						id={id}
						type={shown ? "text" : "password"}
						autoComplete="new-password"
						autoCapitalize="none"
						spellCheck={false}
						value={value}
						aria-describedby={hintId}
						onChange={(event) => onChange(event.target.value)}
					/>
					<button
						type="button"
						aria-label={`${shown ? "Ẩn" : "Hiện"} ${confirmation ? "mật khẩu xác nhận" : "mật khẩu tạm thời"}`}
						onClick={() => setShown((current) => !current)}
					>
						<Icon aria-hidden="true" />
					</button>
				</div>
			)}
		</Field>
	);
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
	const passwordHint = useId();
	const crmHint = useId();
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
	const visiblePages = grantable.filter(({ key }) => {
		if (key === "reports_sales_fuel") return needsCrm;
		return salesOnly
			? key === "sales_fuel"
			: user?.department !== "delivery" || key !== "sales_fuel";
	});
	const grantedPages = visiblePages
		.filter(({ key }) => key === "reports_sales_fuel" || pages.includes(key))
		.map(({ key }) => key);
	const fuelPages = visiblePages.filter(isFuelPage);
	const otherPages = visiblePages.filter((page) => !isFuelPage(page));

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

	function accessGroup(
		title: string,
		Icon: typeof Fuel,
		options: GrantablePage[],
		extra?: ReactNode,
	) {
		if (!options.length) return null;
		return (
			<fieldset className="user-access-field">
				<legend>
					<span>
						<Icon aria-hidden="true" />
						{title}
					</span>
				</legend>
				<div className="user-page-picker">
					{options.map((page) => (
						<label
							className="user-page-option"
							key={page.key}
							title={page.description}
						>
							<span className="user-check">
								<input
									type="checkbox"
									checked={grantedPages.includes(page.key)}
									disabled={page.key === "reports_sales_fuel"}
									aria-label={accessLabel(page)}
									onChange={() => toggle(page.key)}
								/>
								<Check data-icon="sm" aria-hidden="true" />
							</span>
							<strong>{accessLabel(page)}</strong>
						</label>
					))}
					{extra}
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
			<div className="user-account-fields">
				<Field label="Họ và tên *">
					{(id) => (
						<input
							id={id}
							type="text"
							placeholder="Nhập họ và tên"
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
							placeholder="Ví dụ: an.nm"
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
			</div>
			{!isEdit && (
				<div>
					<div className="user-password-fields">
						<PasswordField
							value={password}
							onChange={setPassword}
							hintId={passwordHint}
						/>
						<PasswordField
							confirmation
							value={confirmation}
							onChange={setConfirmation}
							hintId={passwordHint}
						/>
					</div>
					<p className="user-hint" id={passwordHint}>
						<Info data-icon="sm" aria-hidden="true" />
						Ít nhất 8 ký tự. Người dùng phải đổi mật khẩu khi đăng nhập lần đầu.
					</p>
				</div>
			)}

			<section className="user-access">
				<div className="user-access-heading">
					<h4>Thẻ được truy cập</h4>
					{!isAdmin && (
						<output aria-live="polite">
							Đã chọn <b>{grantedPages.length}</b>/{visiblePages.length} thẻ
						</output>
					)}
				</div>
				{isAdmin ? (
					<div className="user-admin-access">
						<ShieldCheck aria-hidden="true" />
						Tài khoản quản trị có quyền truy cập toàn bộ các thẻ.
					</div>
				) : (
					<div className="user-access-groups">
						{accessGroup(
							salesOnly ? "Xăng kinh doanh" : "Tính xăng nhân viên",
							Fuel,
							fuelPages,
							needsCrm && (
								<Field label="Nhân viên kinh doanh trong CRM *">
									{(id) => (
										<select
											aria-describedby={crmHint}
											id={id}
											disabled={!members.length || !!user?.profileCrmCode}
											value={crmCode}
											onChange={(event) => setCrmCode(event.target.value)}
										>
											<option value="">
												Chọn nhân viên theo tên và mã CRM
											</option>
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
							),
						)}
						{accessGroup("Các thẻ khác", LayoutGrid, otherPages)}
					</div>
				)}
				{needsCrm && (
					<p id={crmHint} className="user-hint">
						<Info data-icon="sm" aria-hidden="true" />
						{user?.profileCrmCode &&
						!members.some((member) => member.code === user.profileCrmCode)
							? `Kiểm tra trạng thái hồ sơ kinh doanh có mã ${user.profileCrmCode} trong mục Nhân viên.`
							: members.length
								? "Thẻ báo cáo được cấp cùng thẻ tính xăng. Nhân viên chỉ được xem, in và xuất Excel cho mã CRM đã chọn."
								: "Hãy thêm nhân viên kinh doanh có mã CRM trong mục Nhân viên."}
					</p>
				)}
			</section>
		</Dialog>
	);
}
