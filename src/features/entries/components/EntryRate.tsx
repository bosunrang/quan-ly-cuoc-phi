import { ArrowDown, ArrowUp, MessageSquareText, Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Entry } from "../../../domain/entries/entry.model";
import { formatDate, formatMoney } from "../../../shared/lib/format";
import { Dialog } from "../../../shared/ui/Dialog";

export interface RateVariance {
	entry: Entry;
	standardTotal: number;
	difference: number;
}

interface EntryRateProps {
	entry: Entry;
	withCurrency?: boolean;
	onView: (variance: RateVariance) => void;
}

export function EntryRate({ entry, withCurrency, onView }: EntryRateProps) {
	const amount = formatMoney(entry.transportFee) + (withCurrency ? " đ" : "");
	const standardTotal =
		entry.standardTransportFee == null
			? null
			: entry.standardTransportFee * (entry.quantity ?? 1);
	if (
		entry.deliveryMethod === "direct" ||
		standardTotal == null ||
		standardTotal === entry.transportFee
	) {
		return !withCurrency && entry.transportFee === 0 ? "—" : amount;
	}
	const difference = entry.transportFee - standardTotal;
	const over = difference > 0;
	const Icon = over ? ArrowUp : ArrowDown;
	return (
		<button
			type="button"
			className={`entry-rate-link ${over ? "is-over-rate" : "is-under-rate"}`}
			title="Xem lý do chênh lệch cước"
			aria-label={`${amount}, ${over ? "cao hơn" : "thấp hơn"} bảng giá. Xem lý do chênh lệch cước của ${entry.customer}`}
			aria-haspopup="dialog"
			onClick={() => onView({ entry, standardTotal, difference })}
		>
			<Icon size={14} aria-hidden="true" />
			<span>{amount}</span>
		</button>
	);
}

export function RateVarianceDrawer({
	variance,
	canEdit,
	onSave,
	onClose,
}: {
	variance: RateVariance;
	canEdit: boolean;
	onSave: (note: string) => Promise<void>;
	onClose: () => void;
}) {
	const { entry, standardTotal, difference } = variance;
	const [draft, setDraft] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState("");
	const input = useRef<HTMLTextAreaElement>(null);
	const editButton = useRef<HTMLButtonElement>(null);
	const wasEditing = useRef(false);
	const editing = canEdit && draft !== null;
	const reason = entry.rateVarianceNote?.trim() || "";
	const nextReason = draft?.trim() || "";
	const canSave =
		editing && !saving && nextReason !== "" && nextReason !== reason;
	useEffect(() => {
		if (editing) input.current?.focus();
		else if (wasEditing.current) editButton.current?.focus();
		wasEditing.current = editing;
	}, [editing]);
	const cancelEdit = () => {
		setDraft(null);
		setSaveError("");
	};
	const over = difference > 0;
	const Icon = over ? ArrowUp : ArrowDown;
	const quantity = entry.quantity ?? 1;
	return (
		<Dialog
			className="dialog-drawer"
			hasUnsavedChanges={editing && draft !== reason}
			title="Chi tiết chênh lệch cước"
			subtitle={`${formatDate(entry.entryDate)} · ${entry.employeeName || "Chưa gán nhân viên"}`}
			onClose={() => {
				if (!saving) onClose();
			}}
			onConfirm={async () => {
				if (!canSave) return;
				setSaving(true);
				setSaveError("");
				try {
					await onSave(nextReason);
					cancelEdit();
				} catch (error) {
					setSaveError(
						error instanceof Error ? error.message : "Không lưu được lý do.",
					);
				} finally {
					setSaving(false);
				}
			}}
			footer={
				editing ? (
					<>
						<button
							type="button"
							className="button secondary"
							disabled={saving}
							onClick={cancelEdit}
						>
							Hủy
						</button>
						<button
							type="submit"
							className="button primary"
							disabled={!canSave}
						>
							{saving ? "Đang lưu…" : "Lưu lý do"}
						</button>
					</>
				) : (
					<>
						<button
							type="button"
							className={canEdit ? "button secondary" : "button primary"}
							onClick={onClose}
						>
							Đóng
						</button>
						{canEdit && (
							<button
								ref={editButton}
								type="button"
								className="button primary"
								onClick={() => setDraft(reason)}
							>
								<Pencil size={15} aria-hidden="true" /> Sửa lý do
							</button>
						)}
					</>
				)
			}
		>
			<section
				className={`entry-rate-summary ${over ? "is-over-rate" : "is-under-rate"}`}
			>
				<span>
					<Icon size={18} aria-hidden="true" />
					{over ? "Cao hơn" : "Thấp hơn"} giá thiết lập
				</span>
				<strong>
					{over ? "+" : "−"}
					{formatMoney(Math.abs(difference))} đ
				</strong>
			</section>
			<section className="panel entry-rate-reason">
				<h3>
					<MessageSquareText size={16} aria-hidden="true" />
					Lý do chênh lệch cước
				</h3>
				{editing ? (
					<div className="field">
						<textarea
							ref={input}
							aria-label="Lý do chênh lệch cước"
							placeholder="Nhập lý do chênh lệch cước"
							rows={4}
							required
							maxLength={1000}
							disabled={saving}
							value={draft}
							onChange={(event) => {
								setDraft(event.target.value);
								setSaveError("");
							}}
						/>
						{!nextReason && (
							<span className="field-error">
								Vui lòng nhập lý do chênh lệch cước.
							</span>
						)}
						{saveError && (
							<span role="alert" className="field-error">
								{saveError}
							</span>
						)}
					</div>
				) : (
					<p>{reason || "Chưa ghi lý do."}</p>
				)}
			</section>
			<dl className="panel entry-rate-details">
				<div>
					<dt>Khách hàng</dt>
					<dd>{entry.customer}</dd>
				</div>
				<div>
					<dt>Nhà xe</dt>
					<dd>{entry.carrier || "—"}</dd>
				</div>
				<div>
					<dt>Quy cách</dt>
					<dd>{entry.spec || "—"}</dd>
				</div>
				{quantity > 1 && entry.standardTransportFee != null && (
					<div>
						<dt>Đơn giá × số lượng</dt>
						<dd>
							{formatMoney(entry.standardTransportFee)} đ × {quantity}
						</dd>
					</div>
				)}
				<div>
					<dt>Cước thiết lập</dt>
					<dd>{formatMoney(standardTotal)} đ</dd>
				</div>
				<div>
					<dt>Cước thực tế</dt>
					<dd>{formatMoney(entry.transportFee)} đ</dd>
				</div>
			</dl>
		</Dialog>
	);
}
