import {
	Building2,
	MapPin,
	Search,
	SlidersHorizontal,
	UserMinus,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { Carrier } from "../../../domain/carriers/carrier.model";
import type { Customer } from "../../../domain/customers/customer.model";
import { normalizeText } from "../../../shared/lib/text";
import { LoadingState } from "../../../shared/ui/Panel";

interface Props {
	selectedCarrier: Carrier | null;
	assignedCustomers: Customer[];
	loading: boolean;
	onRates: (customer: Customer) => void;
	onRemove: (customer: Customer) => void;
}
export function AssignedCustomersPanel({
	selectedCarrier,
	assignedCustomers,
	loading,
	onRates,
	onRemove,
}: Props) {
	const [assignedQuery, setAssignedQuery] = useState("");
	const visibleAssignedCustomers = useMemo(() => {
		const keyword = normalizeText(assignedQuery);
		if (!keyword) return assignedCustomers;
		return assignedCustomers.filter((customer) =>
			normalizeText(
				`${customer.customerName} ${customer.customerCode} ${customer.address}`,
			).includes(keyword),
		);
	}, [assignedCustomers, assignedQuery]);
	return (
		<aside className="panel carrier-assigned-panel">
			<header className="carrier-panel-head">
				<div>
					<span>ĐÃ GÁN</span>
					<h2>
						{selectedCarrier
							? `Khách hàng của ${selectedCarrier.name}`
							: "Khách hàng được gán"}
					</h2>
				</div>
				{!loading && <strong>{visibleAssignedCustomers.length} khách</strong>}
			</header>
			<div className="carrier-toolbar">
				<label data-focus-frame className="carrier-search">
					<Search size={16} />
					<input
						value={assignedQuery}
						onChange={(event) => setAssignedQuery(event.target.value)}
						aria-label="Tìm tên hoặc mã khách hàng đã gán..."
						placeholder="Tìm tên hoặc mã khách hàng đã gán..."
						disabled={!selectedCarrier || !assignedCustomers.length}
					/>
				</label>
			</div>
			<div className="carrier-assigned-list">
				{loading && <LoadingState />}
				{visibleAssignedCustomers.map((customer) => (
					<article key={customer.id}>
						<span>
							<Building2 size={16} />
						</span>
						<div className="carrier-row-copy">
							<strong>{customer.customerName}</strong>
							<small className="carrier-location">
								{customer.customerCode && <span>{customer.customerCode}</span>}
								<MapPin size={15} />
								<span title={customer.address}>
									{customer.address || "Chưa có địa chỉ"}
								</span>
							</small>
						</div>
						<div className="carrier-assigned-actions">
							<button
								type="button"
								className="row-action carrier-rate-button"
								title="Thiết lập bảng cước"
								aria-label={`Thiết lập bảng cước cho ${customer.customerName}`}
								onClick={() => onRates(customer)}
							>
								<SlidersHorizontal size={16} />
							</button>
							<button
								type="button"
								className="row-action carrier-unassign"
								title="Bỏ gán"
								aria-label={`Bỏ gán ${customer.customerName}`}
								onClick={() => onRemove(customer)}
							>
								<UserMinus size={16} />
							</button>
						</div>
					</article>
				))}
				{!loading && selectedCarrier && !assignedCustomers.length && (
					<p className="carrier-empty">Nhà xe này chưa được gán khách hàng.</p>
				)}
				{selectedCarrier &&
					assignedCustomers.length > 0 &&
					visibleAssignedCustomers.length === 0 && (
						<p className="carrier-empty">
							Không tìm thấy khách hàng được gán phù hợp.
						</p>
					)}
			</div>
		</aside>
	);
}
