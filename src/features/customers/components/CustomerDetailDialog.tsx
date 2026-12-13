import { Building2, MapPin, Pencil, Trash2, Truck } from "lucide-react";
import type { Customer } from "../../../domain/customers/customer.model";
import { formatDateTime } from "../../../shared/lib/format";
import { Dialog } from "../../../shared/ui/Dialog";
import { PanelHeader } from "../../../shared/ui/Panel";

interface CustomerDetailDialogProps {
	customer: Customer;
	onClose: () => void;
	onEdit: () => void;
	onDelete: () => void;
}

export function CustomerDetailDialog({
	customer,
	onClose,
	onEdit,
	onDelete,
}: CustomerDetailDialogProps) {
	const updated = formatDateTime(customer.updatedAt);
	return (
		<Dialog
			title="Chi tiết khách hàng"
			subtitle={updated ? `Cập nhật lần cuối lúc ${updated}` : undefined}
			className="dialog-drawer customer-detail-dialog"
			onClose={onClose}
			onConfirm={async () => onClose()}
			footer={
				<>
					<button type="button" className="button danger" onClick={onDelete}>
						<Trash2 size={15} /> Xóa khách hàng
					</button>
					<button type="button" className="button primary" onClick={onEdit}>
						<Pencil size={15} /> Chỉnh sửa hồ sơ
					</button>
				</>
			}
		>
			<section className="panel">
				<PanelHeader
					icon={<Building2 size={18} />}
					title={customer.customerName}
					description={
						customer.customerCode
							? `Mã khách hàng: ${customer.customerCode}`
							: "Chưa có mã khách hàng"
					}
				/>
				<dl className="customer-detail-fields">
					<div>
						<dt>
							<Truck size={16} /> Nhà xe
						</dt>
						<dd>{customer.carrier || "Chưa gán nhà xe"}</dd>
					</div>
					<div>
						<dt>
							<MapPin size={16} /> Địa chỉ giao hàng
						</dt>
						<dd>{customer.address || "Chưa cập nhật"}</dd>
					</div>
				</dl>
			</section>
		</Dialog>
	);
}
