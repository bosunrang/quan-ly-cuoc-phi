import { ImagePlus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { authRepository } from "../../domain/auth/auth.repository";
import { initials } from "../../shared/lib/format";
import { Alert } from "../../shared/ui/Alert";
import { Dialog } from "../../shared/ui/Dialog";
import type { CurrentUser } from "../../types";

const formats = ["image/png", "image/jpeg", "image/webp"];
const size = 160;

async function squareAvatar(file: File) {
	if (!formats.includes(file.type) || file.size > 10 * 1024 * 1024) {
		throw new Error("Vui lòng chọn ảnh PNG, JPEG hoặc WebP tối đa 10 MB.");
	}
	const image = new Image();
	const url = URL.createObjectURL(file);
	try {
		image.src = url;
		await image.decode();
		const { naturalWidth: width, naturalHeight: height } = image;
		const side = Math.min(width, height);
		const canvas = document.createElement("canvas");
		canvas.width = canvas.height = size;
		const context = canvas.getContext("2d");
		if (!context) throw new Error();
		context.imageSmoothingQuality = "high";
		context.drawImage(
			image,
			(width - side) / 2,
			(height - side) / 2,
			side,
			side,
			0,
			0,
			size,
			size,
		);
		return canvas.toDataURL("image/png");
	} catch {
		throw new Error("Không đọc được ảnh. Vui lòng chọn tệp khác.");
	} finally {
		URL.revokeObjectURL(url);
	}
}

interface AvatarDialogProps {
	user: CurrentUser;
	onChange: (value: string | null) => void;
	onClose: () => void;
}

export function AvatarDialog({ user, onChange, onClose }: AvatarDialogProps) {
	const input = useRef<HTMLInputElement>(null);
	const [name, setName] = useState("");
	const [pending, setPending] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [status, setStatus] = useState("");
	const [removing, setRemoving] = useState(false);
	const preview = pending ?? user.avatarDataUrl;

	async function save(source: File | string) {
		setBusy(true);
		setStatus("Đang xử lý ảnh…");
		setError("");
		setPending(null);
		try {
			const value =
				typeof source === "string" ? source : await squareAvatar(source);
			setPending(value);
			await authRepository.updateAvatar(value);
			onChange(value);
			setPending(null);
			setStatus("Đã cập nhật ảnh đại diện.");
		} catch (cause) {
			setStatus("");
			setError(cause instanceof Error ? cause.message : "Không lưu được ảnh.");
		} finally {
			setBusy(false);
		}
	}

	if (removing) {
		return (
			<Dialog
				key="remove"
				title="Xóa ảnh đại diện?"
				className="avatar-dialog"
				confirmLabel="Xóa ảnh"
				confirmClassName="danger"
				onClose={() => {
					if (!busy) setRemoving(false);
				}}
				onConfirm={async () => {
					setBusy(true);
					try {
						await authRepository.updateAvatar(null);
						onChange(null);
						onClose();
					} finally {
						setBusy(false);
					}
				}}
			>
				<p className="confirm-message">
					Ô tài khoản sẽ hiển thị lại chữ viết tắt của bạn sau khi xóa ảnh.
				</p>
			</Dialog>
		);
	}

	const close = () => {
		if (!busy) onClose();
	};
	return (
		<Dialog
			title="Ảnh đại diện"
			className="avatar-dialog"
			onClose={close}
			onConfirm={async () => close()}
			footer={
				<>
					<div className="dialog-footer-start">
						<button
							type="button"
							className="button secondary"
							disabled={busy || !user.avatarDataUrl}
							onClick={() => setRemoving(true)}
						>
							<Trash2 size={16} /> Xóa ảnh
						</button>
					</div>
					<button
						type="button"
						className="button primary"
						disabled={busy}
						onClick={close}
					>
						Đóng
					</button>
				</>
			}
		>
			<div className="avatar avatar-preview">
				{preview ? (
					<img src={preview} alt="Ảnh đại diện" />
				) : (
					initials(user.fullName)
				)}
			</div>
			<div className="avatar-file">
				<input
					ref={input}
					hidden
					type="file"
					accept={formats.join(",")}
					onChange={(event) => {
						const file = event.currentTarget.files?.[0];
						event.currentTarget.value = "";
						if (!file || busy) return;
						setName(file.name);
						void save(file);
					}}
				/>
				<button
					type="button"
					className="button secondary"
					disabled={busy}
					onClick={() => input.current?.click()}
				>
					<ImagePlus size={16} /> Chọn tệp
				</button>
				<span title={name}>{name || "Chưa chọn tệp"}</span>
			</div>
			<span className="field-hint">
				PNG, JPEG hoặc WebP tối đa 10 MB. Ảnh được cắt vuông và lưu tự động.
			</span>
			{error && (
				<div role="alert">
					<Alert tone="error">{error}</Alert>
				</div>
			)}
			{error && pending && (
				<button
					type="button"
					className="button secondary"
					onClick={() => void save(pending)}
				>
					Thử lưu lại
				</button>
			)}
			{status && (
				<div role="status">
					<Alert tone={busy ? "info" : "success"}>{status}</Alert>
				</div>
			)}
		</Dialog>
	);
}
