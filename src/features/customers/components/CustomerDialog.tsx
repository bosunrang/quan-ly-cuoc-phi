import { useState } from "react";
import {
	type Customer,
	type CustomerInput,
	emptyCustomerInput,
	toCustomerInput,
	validateCustomer,
} from "../../../domain/customers/customer.model";
import { Dialog } from "../../../shared/ui/Dialog";
import { Field, FieldGrid } from "../../../shared/ui/Field";

interface CustomerDialogProps {
	customer: Customer | null;
	onSave: (input: CustomerInput) => Promise<void>;
	onClose: () => void;
}

export function CustomerDialog({
	customer,
	onSave,
	onClose,
}: CustomerDialogProps) {
	const [form, setForm] = useState(() =>
		customer ? toCustomerInput(customer) : emptyCustomerInput(),
	);
	const setText =
		(key: keyof CustomerInput) => (event: { target: { value: string } }) =>
			setForm((current) => ({ ...current, [key]: event.target.value }));
	const confirm = async () => {
		const problem = validateCustomer(form);
		if (problem) throw new Error(problem);
		await onSave(form);
	};
	return (
		<Dialog
			className={customer ? "dialog-drawer" : undefined}
			title={customer ? "Cập nhật khách hàng" : "Thêm khách hàng"}
			subtitle={
				customer?.customerName ??
				"Lưu thông tin mặc định cho lần giao hàng tiếp theo"
			}
			confirmLabel={customer ? "Lưu thay đổi" : "Thêm khách hàng"}
			onConfirm={confirm}
			onClose={onClose}
		>
			<Field label="Tên khách hàng">
				{(id) => (
					<input
						id={id}
						type="text"
						value={form.customerName}
						onChange={setText("customerName")}
						placeholder="Ví dụ: Công ty TNHH ABC"
						autoFocus
					/>
				)}
			</Field>
			<FieldGrid>
				<Field label="Mã khách hàng">
					{(id) => (
						<input
							id={id}
							type="text"
							value={form.customerCode}
							onChange={setText("customerCode")}
							placeholder="Ví dụ: KH-001"
						/>
					)}
				</Field>
				<Field label="Nhà xe">
					{(id) => (
						<input
							id={id}
							type="text"
							value={form.carrier}
							onChange={setText("carrier")}
							placeholder="Ví dụ: Minh Phát"
						/>
					)}
				</Field>
			</FieldGrid>
			<Field label="Địa chỉ giao hàng">
				{(id) => (
					<textarea
						id={id}
						value={form.address}
						onChange={setText("address")}
						placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành"
					/>
				)}
			</Field>
		</Dialog>
	);
}
