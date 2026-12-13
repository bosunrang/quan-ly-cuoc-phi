import { useEffect, useRef, useState } from "react";
import {
	type EntryInput,
	validateEntry,
} from "../../../domain/entries/entry.model";
import {
	entryPayload,
	entryPricing,
} from "../../../domain/entries/entry.pricing";
import { entryRepository } from "../../../domain/entries/entry.repository";
import { ApiError } from "../../../shared/api/client";
import { Alert } from "../../../shared/ui/Alert";
import { DateInput } from "../../../shared/ui/DateInput/DateInput";
import { Dialog } from "../../../shared/ui/Dialog";
import { Field, FieldGrid } from "../../../shared/ui/Field";
import { EntryCustomerFields } from "./EntryCustomerFields";
import { EntryFeeFields } from "./EntryFeeFields";
import { EntryShippingFields } from "./EntryShippingFields";
import { ENTRY_EMPLOYEE_DRAFT_KEY, type EntryDialogProps } from "./entryForm";
import { useEntryCatalog } from "./useEntryCatalog";

export function EntryDialog(props: EntryDialogProps) {
	const { initial, editingId, employeeName = null, onSave, onClose } = props;
	const [form, setForm] = useState<EntryInput>(() =>
		initial.deliveryMethod === "direct"
			? { ...initial, spec: "Tất cả" }
			: initial,
	);
	const isDirect = form.deliveryMethod === "direct";
	const catalog = useEntryCatalog(props, form, setForm);
	const {
		options,
		error,
		customerId,
		carrierId,
		rate,
		changeDate,
		changeDeliveryMethod,
		loadOrders,
	} = catalog;
	const pricing = entryPricing(props, form, catalog);
	const { requiresVarianceReason } = pricing;
	const duplicateRequest = useRef(0);
	const [showFieldErrors, setShowFieldErrors] = useState(false);
	const [duplicateDetected, setDuplicateDetected] = useState(
		Boolean(initial.duplicateReason),
	);
	useEffect(() => {
		const requestId = duplicateRequest.current + 1;
		duplicateRequest.current = requestId;
		if (
			!options ||
			options.isAdmin ||
			!/^\d{4}-\d{2}-\d{2}$/.test(form.entryDate) ||
			!form.customer.trim()
		) {
			setDuplicateDetected(false);
			return;
		}
		void entryRepository
			.duplicateCheck({
				entryDate: form.entryDate,
				customer: form.customer,
				deliveryMethod: form.deliveryMethod,
				excludeId: editingId ?? undefined,
			})
			.then((result) => {
				if (duplicateRequest.current === requestId)
					setDuplicateDetected(result.duplicate);
			})
			.catch(() => {
				if (duplicateRequest.current === requestId) setDuplicateDetected(false);
			});
	}, [editingId, form.customer, form.entryDate, form.deliveryMethod, options]);
	const save = async () => {
		setShowFieldErrors(true);
		const problem = validateEntry(form, {
			requireEmployee: Boolean(options?.isAdmin),
		});
		// Lỗi thiếu dữ liệu đã hiển thị ngay dưới từng ô, không lặp lại ở đầu form.
		if (problem) return;
		if (!isDirect && form.saveCarrierRate && !form.spec.trim()) {
			return;
		}
		if (requiresVarianceReason && !form.rateVarianceNote.trim()) {
			return;
		}
		if (duplicateDetected && !form.duplicateReason.trim()) {
			return;
		}
		try {
			await onSave(entryPayload(form, customerId, carrierId));
			onClose();
		} catch (cause) {
			if (cause instanceof ApiError && cause.status === 409) {
				if (cause.code === "MISA_ORDER_USED") {
					setForm((current) => ({
						...current,
						misaDocumentDate: "",
						misaDocumentCode: "",
						note: "",
					}));
					if (customerId) await loadOrders(customerId, form.entryDate);
				} else if (cause.code !== "ENTRY_CHANGED") setDuplicateDetected(true);
			}
			throw cause;
		}
	};
	const fieldError = (invalid: boolean, message: string) =>
		showFieldErrors && invalid ? message : undefined;
	const fields = { form, setForm, fieldError };
	return (
		<Dialog
			title={
				isDirect
					? editingId
						? "Sửa phiếu giao trực tiếp"
						: "Thêm phiếu giao trực tiếp"
					: editingId
						? "Sửa phiếu gửi nhà xe"
						: "Thêm phiếu gửi nhà xe"
			}
			subtitle={
				isDirect
					? "Giao tới đơn vị nhận hàng, không phát sinh cước vận chuyển"
					: "Đối chiếu khách hàng, MISA và bảng cước nhà xe"
			}
			confirmLabel={editingId ? "Lưu thay đổi" : "Lưu phiếu"}
			onConfirm={save}
			onClose={onClose}
			className="entry-dialog"
			footerStart={
				options?.isAdmin && !isDirect ? (
					<label className="entry-save-rate-toggle">
						<input
							type="checkbox"
							checked={form.saveCarrierRate}
							disabled={!customerId || !carrierId}
							onChange={(event) =>
								setForm((current) => ({
									...current,
									saveCarrierRate: event.target.checked,
								}))
							}
						/>
						<span>Lưu quy cách, cước và phí cổng vào bảng cước nhà xe</span>
					</label>
				) : null
			}
		>
			{error && <Alert tone="error">{error}</Alert>}
			{editingId && (
				<Field label="Hình thức giao">
					{(id) => (
						<select
							id={id}
							value={form.deliveryMethod ?? "carrier"}
							onChange={(event) =>
								changeDeliveryMethod(event.target.value as "carrier" | "direct")
							}
						>
							<option value="carrier">Gửi nhà xe</option>
							<option value="direct">Giao trực tiếp</option>
						</select>
					)}
				</Field>
			)}
			<FieldGrid>
				<Field
					label="Ngày gửi *"
					error={fieldError(
						!/^\d{4}-\d{2}-\d{2}$/.test(form.entryDate),
						"Vui lòng chọn ngày gửi.",
					)}
				>
					{(id) => (
						<DateInput
							id={id}
							value={form.entryDate}
							onChange={(value) => void changeDate(value)}
						/>
					)}
				</Field>
				<Field
					label="Nhân viên phụ trách *"
					error={fieldError(
						Boolean(options?.isAdmin) && !form.employeeId,
						"Vui lòng chọn nhân viên phụ trách.",
					)}
				>
					{(id) =>
						!options ? (
							<input id={id} value="Đang tải danh sách nhân viên..." disabled />
						) : options.isAdmin ? (
							<select
								id={id}
								value={form.employeeId ?? ""}
								onChange={(event) => {
									const employeeId = Number(event.target.value) || undefined;
									if (employeeId)
										sessionStorage.setItem(
											ENTRY_EMPLOYEE_DRAFT_KEY,
											String(employeeId),
										);
									else sessionStorage.removeItem(ENTRY_EMPLOYEE_DRAFT_KEY);
									setForm((current) => ({ ...current, employeeId }));
								}}
							>
								<option value="">Chọn nhân viên phụ trách</option>
								{/* Phiếu cũ của nhân viên đã nghỉ: giữ nguyên người phụ trách. */}
								{editingId &&
									initial.employeeId &&
									!options.employees.some(
										(employee) => employee.id === initial.employeeId,
									) && (
										<option value={initial.employeeId}>
											{employeeName || "Nhân viên"} (đã nghỉ)
										</option>
									)}
								{options.employees.map((employee) => (
									<option key={employee.id} value={employee.id}>
										{employee.name}
									</option>
								))}
							</select>
						) : (
							<input id={id} value={options?.currentUserName ?? ""} disabled />
						)
					}
				</Field>
			</FieldGrid>
			{options?.isAdmin && options.employees.length === 0 && (
				<p>
					Chưa có nhân viên đang hoạt động. Thêm nhân viên ở thẻ Nhân viên để
					Admin có thể nhập phiếu thay.
				</p>
			)}
			<EntryCustomerFields {...fields} customer={catalog.customer} />
			{isDirect ? (
				<div className="entry-direct-spec-field">
					<Field label="Quy cách">
						{(id) => <input id={id} value="Tất cả" disabled />}
					</Field>
				</div>
			) : (
				<>
					<EntryShippingFields {...fields} shipping={catalog.shipping} />
					<EntryFeeFields {...fields} rate={rate} pricing={pricing} />
				</>
			)}
			{duplicateDetected && (
				<>
					<Alert tone="warning">
						Đã có phiếu cùng ngày gửi và khách hàng. Hãy nêu rõ lý do để tiếp
						tục.
					</Alert>
					<Field
						label="Lý do nhập trùng"
						error={fieldError(
							!form.duplicateReason.trim(),
							"Vui lòng nhập lý do phiếu trùng.",
						)}
					>
						{(id) => (
							<textarea
								id={id}
								value={form.duplicateReason}
								onChange={(event) =>
									setForm((current) => ({
										...current,
										duplicateReason: event.target.value,
									}))
								}
								placeholder="Ví dụ: Giao hai chuyến riêng trong cùng ngày..."
							/>
						)}
					</Field>
				</>
			)}
		</Dialog>
	);
}
