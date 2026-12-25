import { FilePenLine, Info, Trash2, TriangleAlert, X } from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { Alert } from "./Alert";

// Chỉ hộp thoại trên cùng nhận Tab và Escape.
const openDialogs: HTMLFormElement[] = [];
const noticeIcons = {
	discard: FilePenLine,
	delete: Trash2,
	warning: TriangleAlert,
	info: Info,
};

// Nhiều ô nhập không có name nên không thể dùng FormData để so sánh.
function fieldValues(form: HTMLFormElement) {
	return JSON.stringify(
		Array.from(
			form.querySelectorAll<
				| HTMLInputElement
				| HTMLSelectElement
				| HTMLTextAreaElement
				| HTMLButtonElement
			>(
				'input:not([type="hidden"], [type="file"], [type="search"]), textarea, select, button[data-field-value]',
			),
			(field) => {
				if (
					field instanceof HTMLInputElement &&
					(field.type === "checkbox" || field.type === "radio")
				)
					return field.checked;
				if (field instanceof HTMLSelectElement && field.multiple)
					return Array.from(field.selectedOptions, (option) => option.value);
				return field.value;
			},
		),
	);
}

function tabStops(dialog: HTMLFormElement) {
	return Array.from(
		dialog.querySelectorAll<HTMLElement>(
			"button, a[href], input, select, textarea, summary, [tabindex]",
		),
	).filter(
		(element) =>
			element.tabIndex >= 0 &&
			!element.matches(":disabled") &&
			element.getClientRects().length > 0 &&
			getComputedStyle(element).visibility === "visible",
	);
}

interface DialogProps {
	title: string;
	subtitle?: string;
	notice?: keyof typeof noticeIcons;
	confirmLabel?: string;
	confirmClassName?: "primary" | "danger";
	confirmDisabled?: boolean;
	/** Biểu mẫu có nhiều chế độ sửa có thể tự so sánh với bản đã lưu. */
	hasUnsavedChanges?: boolean;
	className?: string;
	/** Nội dung ở góc trái footer mặc định, trước nhóm nút Hủy/Lưu. */
	footerStart?: ReactNode;
	footer?: ReactNode;
	/** Ném lỗi để hiện thông báo và giữ hộp thoại mở. */
	onConfirm: () => Promise<void>;
	onClose: () => void;
	children: ReactNode;
}

export function Dialog({
	title,
	subtitle,
	notice,
	confirmLabel = "Lưu",
	confirmClassName = "primary",
	confirmDisabled = false,
	hasUnsavedChanges,
	className = "",
	footerStart,
	footer,
	onConfirm,
	onClose,
	children,
}: DialogProps) {
	const titleId = useId();
	const descriptionId = useId();
	const NoticeIcon = notice && noticeIcons[notice];
	const formRef = useRef<HTMLFormElement>(null);
	const closeButtonRef = useRef<HTMLButtonElement>(null);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [confirmDiscard, setConfirmDiscard] = useState(false);
	const resumeTarget = useRef<HTMLElement | null>(null);
	// Chờ React gỡ inert khỏi biểu mẫu trước khi trả con trỏ về ô đang sửa.
	useLayoutEffect(() => {
		if (confirmDiscard || !resumeTarget.current) return;
		const target = resumeTarget.current;
		resumeTarget.current = null;
		(target.isConnected ? target : closeButtonRef.current)?.focus({
			preventScroll: true,
		});
	}, [confirmDiscard]);
	const initialValues = useRef("");
	const interacted = useRef(false);
	const markInteraction = () => {
		interacted.current = true;
	};
	// Dữ liệu điền sẵn có thể tải sau khi mở. Chỉ cố định mốc so sánh
	// khi người dùng nhập, dán hoặc chọn giá trị (kể cả từ lịch, danh sách).
	useLayoutEffect(() => {
		if (
			formRef.current &&
			hasUnsavedChanges === undefined &&
			!interacted.current
		)
			initialValues.current = fieldValues(formRef.current);
	});
	const requestClose = () => {
		const form = formRef.current;
		if (!form || busy || confirmDiscard || openDialogs.at(-1) !== form) return;
		if (
			hasUnsavedChanges ??
			(interacted.current && fieldValues(form) !== initialValues.current)
		) {
			const active = document.activeElement;
			resumeTarget.current =
				active instanceof HTMLElement && form.contains(active)
					? active
					: closeButtonRef.current;
			setConfirmDiscard(true);
		} else {
			onClose();
		}
	};

	const onCloseRef = useRef(requestClose);
	onCloseRef.current = requestClose;
	useLayoutEffect(() => {
		const dialog = formRef.current;
		if (!dialog) return;
		const opener = document.activeElement;
		openDialogs.push(dialog);
		const focusStart = () =>
			(
				dialog.querySelector<HTMLElement>("[data-dialog-focus]") ??
				closeButtonRef.current ??
				dialog
			).focus({ preventScroll: true });
		focusStart();

		const onKey = (event: KeyboardEvent) => {
			if (event.defaultPrevented || openDialogs.at(-1) !== dialog) return;
			if (event.key === "Escape") {
				event.preventDefault();
				onCloseRef.current();
				return;
			}
			if (event.key !== "Tab") return;
			const stops = tabStops(dialog);
			const active = document.activeElement as HTMLElement | null;
			const index = active ? stops.indexOf(active) : -1;
			if (
				index < 0 ||
				(event.shiftKey ? index === 0 : index === stops.length - 1)
			) {
				event.preventDefault();
				((event.shiftKey ? stops.at(-1) : stops[0]) ?? dialog).focus();
			}
		};
		const keepFocus = (event: FocusEvent) => {
			if (
				openDialogs.at(-1) === dialog &&
				!dialog.contains(event.target as Node)
			)
				focusStart();
		};
		document.addEventListener("keydown", onKey);
		document.addEventListener("focusin", keepFocus);
		return () => {
			document.removeEventListener("keydown", onKey);
			document.removeEventListener("focusin", keepFocus);
			const wasOnTop = openDialogs.at(-1) === dialog;
			openDialogs.splice(openDialogs.indexOf(dialog), 1);
			if (!wasOnTop) return;
			const parent = openDialogs.at(-1);
			if (
				opener instanceof HTMLElement &&
				opener.isConnected &&
				(!parent || parent.contains(opener))
			) {
				opener.focus({ preventScroll: true });
			} else if (parent) {
				(tabStops(parent)[0] ?? parent).focus({ preventScroll: true });
			}
		};
	}, []);

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		if (busy || confirmDiscard) return;
		setError(null);
		setBusy(true);
		try {
			await onConfirm();
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Không lưu được.");
		} finally {
			setBusy(false);
		}
	};

	const closeButton = (
		<button
			ref={closeButtonRef}
			type="button"
			className="icon-button dialog-close"
			disabled={busy}
			onClick={requestClose}
			aria-label="Đóng"
		>
			<X />
		</button>
	);
	const content = (
		<>
			{error && <Alert tone="error">{error}</Alert>}
			{children}
		</>
	);
	return (
		<>
			{/* biome-ignore lint/a11y/noStaticElementInteractions: bấm ra nền để đóng; hộp thoại bên trong mới là bề mặt tương tác có ngữ nghĩa. */}
			<div
				className="overlay"
				inert={confirmDiscard}
				role="presentation"
				onMouseDown={(event) => {
					if (event.target !== event.currentTarget || event.button !== 0)
						return;
					event.preventDefault();
					requestClose();
				}}
			>
				<div
					className={`dialog ${className}${notice ? " notice-dialog" : ""}`}
					data-notice={notice}
				>
					<form
						ref={formRef}
						onSubmit={submit}
						onInputCapture={markInteraction}
						onChangeCapture={markInteraction}
						onPasteCapture={markInteraction}
						onClickCapture={(event) => {
							if (
								event.target instanceof Element &&
								event.target.closest(".dialog-body button")
							)
								markInteraction();
						}}
						role="dialog"
						tabIndex={-1}
						aria-modal="true"
						aria-labelledby={titleId}
						aria-describedby={notice ? descriptionId : undefined}
					>
						{NoticeIcon ? (
							<>
								{closeButton}
								<div className="notice-content">
									<span className="notice-icon" aria-hidden="true">
										<NoticeIcon data-icon="lg" />
									</span>
									<h3 id={titleId}>{title}</h3>
									<div id={descriptionId} className="notice-description">
										{subtitle && <p>{subtitle}</p>}
										{content}
									</div>
								</div>
							</>
						) : (
							<>
								<div className="dialog-header">
									<div>
										<h3 id={titleId}>{title}</h3>
										{subtitle && <p>{subtitle}</p>}
									</div>
									{closeButton}
								</div>
								<div className="dialog-body">{content}</div>
							</>
						)}
						{footer ? (
							<div className="dialog-footer">{footer}</div>
						) : (
							<div className="dialog-footer">
								{footerStart && (
									<div className="dialog-footer-start">{footerStart}</div>
								)}
								<div className="dialog-footer-actions">
									<button
										type="button"
										className="button secondary"
										data-dialog-focus={notice ? true : undefined}
										disabled={busy}
										onClick={onClose}
									>
										Hủy
									</button>
									<button
										type="submit"
										className={`button ${confirmClassName}`}
										disabled={busy || confirmDisabled}
									>
										{busy
											? notice
												? "Đang xử lý…"
												: "Đang lưu…"
											: confirmLabel}
									</button>
								</div>
							</div>
						)}
					</form>
				</div>
			</div>
			{confirmDiscard && (
				<DiscardDialog
					onCancel={() => setConfirmDiscard(false)}
					onDiscard={() => {
						setConfirmDiscard(false);
						onClose();
					}}
				/>
			)}
		</>
	);
}

function DiscardDialog({
	onCancel,
	onDiscard,
}: {
	onCancel: () => void;
	onDiscard: () => void;
}) {
	return (
		<Dialog
			title="Bỏ thay đổi chưa lưu?"
			className="discard-dialog"
			notice="discard"
			onClose={onCancel}
			onConfirm={async () => onCancel()}
			footer={
				<>
					<button
						type="button"
						className="button secondary"
						data-dialog-focus
						onClick={onCancel}
					>
						Tiếp tục sửa
					</button>
					<button type="button" className="button danger" onClick={onDiscard}>
						Bỏ thay đổi
					</button>
				</>
			}
		>
			<p>
				Nếu đóng bây giờ, bạn sẽ mất những thay đổi vừa nhập trong biểu mẫu.
			</p>
		</Dialog>
	);
}
