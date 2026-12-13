import { ArrowRight, ListChecks, Search } from "lucide-react";
import { useMemo } from "react";
import type { Carrier } from "../../../domain/carriers/carrier.model";
import type { CustomerListResult } from "../../../domain/customers/customer.model";
import { Pagination } from "../../../shared/ui/Pagination";
import { StatusPill } from "../../../shared/ui/StatusPill";

interface Props {
	selectedCarrier: Carrier | null;
	customerData: CustomerListResult;
	query: string;
	onSearch: (text: string) => void;
	onPageChange: (page: number) => void;
	checkedIds: number[];
	onToggle: (id: number) => void;
	onAssign: () => Promise<void>;
}
export function CarrierCustomerPicker({
	selectedCarrier,
	customerData,
	query,
	onSearch,
	onPageChange,
	checkedIds,
	onToggle,
	onAssign,
}: Props) {
	const assignedIds = useMemo(
		() => new Set(selectedCarrier?.assignedCustomerIds ?? []),
		[selectedCarrier],
	);
	return (
		<section className="panel">
			<header className="carrier-panel-head">
				<div>
					<span>BƯỚC 2</span>
					<h2>Chọn khách hàng để gán</h2>
					<p>
						{selectedCarrier
							? `Chọn khách gửi qua ${selectedCarrier.name}`
							: "Hãy chọn nhà xe trước"}
					</p>
				</div>
				<strong>{customerData.resultCount} khách</strong>
			</header>
			<div className="carrier-toolbar">
				<label data-focus-frame className="carrier-search">
					<Search size={16} />
					<input
						value={query}
						onChange={(event) => onSearch(event.target.value)}
						aria-label="Tìm tên, mã khách hàng hoặc địa chỉ..."
						placeholder="Tìm tên, mã khách hàng hoặc địa chỉ..."
						disabled={!selectedCarrier}
					/>
				</label>
			</div>
			<div className="carrier-customer-pool">
				{customerData.items.map((customer) => {
					const assigned = assignedIds.has(customer.id);
					const checked = checkedIds.includes(customer.id);
					return (
						<label
							key={customer.id}
							className={`carrier-customer-choice ${assigned ? "is-assigned" : ""} ${checked ? "is-checked" : ""}`}
						>
							<input
								type="checkbox"
								checked={checked}
								disabled={
									assigned || !selectedCarrier || !selectedCarrier.isActive
								}
								onChange={() => onToggle(customer.id)}
							/>
							<span className="carrier-row-copy">
								<strong>{customer.customerName}</strong>
								<small title={customer.address}>
									{customer.customerCode && `${customer.customerCode} · `}
									{customer.address || "Chưa có địa chỉ"}
								</small>
							</span>
							<StatusPill
								icon={<i aria-hidden="true" />}
								tone={assigned ? "success" : "neutral"}
							>
								{assigned ? "Đã gán" : "Sẵn sàng"}
							</StatusPill>
						</label>
					);
				})}
				{customerData.resultCount === 0 && (
					<p className="carrier-empty">Chưa có khách hàng trong danh mục.</p>
				)}
			</div>
			{customerData.pageCount > 1 && (
				<Pagination
					range={{
						total: customerData.resultCount,
						size: customerData.pageSize,
						itemLabel: "",
					}}
					label="Phân trang khách hàng để gán"
					page={customerData.page}
					pageCount={customerData.pageCount}
					onPageChange={onPageChange}
				/>
			)}
			<footer className="carrier-selection-bar">
				<span>
					<ListChecks size={16} />
					{checkedIds.length
						? `${checkedIds.length} khách hàng đã chọn`
						: "Chưa chọn khách hàng nào"}
				</span>
				<button
					className="button primary"
					type="button"
					disabled={!checkedIds.length || !selectedCarrier?.isActive}
					onClick={() => void onAssign()}
				>
					<span>Gán cho {selectedCarrier?.name ?? "nhà xe"}</span>
					<ArrowRight size={16} />
				</button>
			</footer>
		</section>
	);
}
