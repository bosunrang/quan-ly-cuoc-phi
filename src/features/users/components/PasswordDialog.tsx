import { useState } from "react";
import type { ManagedUser } from "../../../domain/users/user.model";
import { validatePassword } from "../../../domain/users/user.model";
import { Dialog } from "../../../shared/ui/Dialog";
import { Field } from "../../../shared/ui/Field";

interface PasswordDialogProps {
	user: ManagedUser;
	self: boolean;
	onSave: (password: string) => Promise<void>;
	onClose: () => void;
}

export function PasswordDialog({
	user,
	self,
	onSave,
	onClose,
}: PasswordDialogProps) {
	const [password, setPassword] = useState("");

	const [confirmation, setConfirmation] = useState("");
	return (
		<Dialog
			title={self ? "Đổi mật khẩu" : "Đặt lại mật khẩu"}
			subtitle={`${user.fullName} · @${user.username}`}
			confirmLabel={self ? "Đổi mật khẩu" : "Đặt lại"}
			onConfirm={async () => {
				const problem = validatePassword(password);
				if (problem) throw new Error(problem);
				if (password !== confirmation)
					throw new Error("Xác nhận mật khẩu chưa khớp.");
				await onSave(password);
			}}
			onClose={onClose}
		>
			<Field label="Mật khẩu mới *" hint="Tối thiểu 8 ký tự">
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
			<span className="field-hint">
				{self
					? "Sau khi đổi mật khẩu, bạn cần đăng nhập lại trên mọi thiết bị."
					: "Người dùng sẽ bị đăng xuất khỏi mọi thiết bị và phải đổi mật khẩu khi đăng nhập lại."}
			</span>
		</Dialog>
	);
}
