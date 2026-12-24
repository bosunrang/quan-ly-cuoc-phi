import { useId, useState } from "react";
import type {
	EmployeeInput,
	EmployeeListResult,
} from "../../../domain/employees/employee.model";
import { validateEmployee } from "../../../domain/employees/employee.model";
import type { ManagedUser } from "../../../domain/users/user.model";
import { Dialog } from "../../../shared/ui/Dialog";
import { Field, FieldGrid } from "../../../shared/ui/Field";

interface EmployeeDialogProps {
	initial: EmployeeInput;
	editingId: number | null;
	users: ManagedUser[];
	crmMembers: EmployeeListResult["crmMembers"];
	onSave: (input: EmployeeInput) => Promise<void>;
	onClose: () => void;
}

export function EmployeeDialog({
	initial,
	editingId,
	users,
	crmMembers,
	onSave,
	onClose,
}: EmployeeDialogProps) {
	const [form, setForm] = useState<EmployeeInput>(initial);
	const optionsId = useId();
	const sales = form.department === "sales";
	const code = form.crmCode.trim().toUpperCase();
	const linked = users.find((user) => user.id === form.userId);
	const crmName = crmMembers.find((member) => member.code === code)?.name;
	const changeCode = (value: string) => {
		const crmCode = value.toUpperCase();
		const name = crmMembers.find(
			(member) => member.code === crmCode.trim(),
		)?.name;
		setForm((current) => ({
			...current,
			crmCode,
			fullName:
				!current.fullName.trim() || (!editingId && current.fullName === crmName)
					? (name ?? "")
					: current.fullName,
		}));
	};
	const confirm = async () => {
		const problem = validateEmployee(form);
		if (problem) throw new Error(problem);
		if (sales && linked?.crmCode && linked.crmCode !== code)
			throw new Error(
				`Tài khoản ${linked.username} đang dùng mã CRM ${linked.crmCode}. Hãy kiểm tra tài khoản liên kết.`,
			);
		await onSave({ ...form, crmCode: sales ? code : "" });
	};
	return (
		<Dialog
			title={editingId ? "Cập nhật nhân viên" : "Thêm nhân viên"}
			subtitle="Chọn bộ phận và tài khoản liên kết của nhân viên."
			confirmLabel={editingId ? "Lưu thay đổi" : "Thêm nhân viên"}
			onConfirm={confirm}
			onClose={onClose}
		>
			<FieldGrid>
				<Field label="Bộ phận">
					{(id) => (
						<select
							id={id}
							value={form.department}
							onChange={(event) => {
								const department =
									event.target.value === "sales" ? "sales" : "delivery";
								setForm({ ...form, department });
								if (department === "sales" && !code && linked?.crmCode)
									changeCode(linked.crmCode);
							}}
						>
							<option value="delivery">Giao hàng</option>
							<option value="sales">Kinh doanh</option>
						</select>
					)}
				</Field>
				{sales && (
					<Field
						label="Mã CRM *"
						hint={
							crmName
								? `Nhân viên CRM · ${crmName}`
								: code
									? "Mã này chưa có lượt check-in trong CRM."
									: "Chọn mã có sẵn hoặc nhập mã mới."
						}
					>
						{(id) => (
							<>
								<input
									id={id}
									list={optionsId}
									autoComplete="off"
									spellCheck={false}
									placeholder="Ví dụ TK002"
									maxLength={100}
									value={form.crmCode}
									onChange={(event) => changeCode(event.target.value)}
								/>
								<datalist id={optionsId}>
									{crmMembers.map((member) => (
										<option key={member.code} value={member.code}>
											{member.name}
										</option>
									))}
								</datalist>
							</>
						)}
					</Field>
				)}
			</FieldGrid>
			<Field label="Họ tên *">
				{(id) => (
					<input
						id={id}
						value={form.fullName}
						onChange={(event) =>
							setForm((current) => ({
								...current,
								fullName: event.target.value,
							}))
						}
						autoFocus
					/>
				)}
			</Field>
			<Field label="Địa chỉ">
				{(id) => (
					<input
						id={id}
						value={form.address}
						onChange={(event) =>
							setForm((current) => ({
								...current,
								address: event.target.value,
							}))
						}
						placeholder="Ví dụ: 12 Nguyễn Văn Trỗi, Phú Nhuận, TP. Hồ Chí Minh"
					/>
				)}
			</Field>
			<FieldGrid>
				<Field label="Tài khoản liên kết">
					{(id) => (
						<select
							id={id}
							value={form.userId ?? ""}
							onChange={(event) => {
								const userId = Number(event.target.value) || null;
								const account = users.find((user) => user.id === userId);
								setForm({ ...form, userId });
								if (sales && !code && account?.crmCode)
									changeCode(account.crmCode);
							}}
						>
							<option value="">Chưa liên kết</option>
							{users.map((user) => (
								<option key={user.id} value={user.id}>
									{user.fullName} · {user.username}
									{sales && user.crmCode ? ` · ${user.crmCode}` : ""}
								</option>
							))}
						</select>
					)}
				</Field>
				<Field label="Trạng thái">
					{(id) => (
						<select
							id={id}
							value={form.isActive ? "active" : "inactive"}
							onChange={(event) =>
								setForm((current) => ({
									...current,
									isActive: event.target.value === "active",
								}))
							}
						>
							<option value="active">Đang hoạt động</option>
							<option value="inactive">Tạm ngưng</option>
						</select>
					)}
				</Field>
			</FieldGrid>
		</Dialog>
	);
}
