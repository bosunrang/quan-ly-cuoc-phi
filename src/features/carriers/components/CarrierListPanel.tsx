import { Plus, Search, SlidersHorizontal } from "lucide-react";
import { useMemo, useState } from "react";
import type { Carrier } from "../../../domain/carriers/carrier.model";
import { normalizeText } from "../../../shared/lib/text";
import { Pagination } from "../../../shared/ui/Pagination";
import { StatusPill } from "../../../shared/ui/StatusPill";

const CARRIERS_PER_PAGE = 8;

interface Props {
	carriers: Carrier[];
	selectedCarrierId: number | null;
	onCreate: () => void;
	onSelect: (id: number) => void;
	onDetail: (carrier: Carrier) => void;
}
export function CarrierListPanel({
	carriers,
	selectedCarrierId,
	onCreate,
	onSelect,
	onDetail,
}: Props) {
	const [carrierQuery, setCarrierQuery] = useState("");
	const [carrierPage, setCarrierPage] = useState(1);
	const visibleCarriers = useMemo(() => {
		const keyword = normalizeText(carrierQuery);
		if (!keyword) return carriers;
		return carriers.filter((carrier) =>
			normalizeText(
				`${carrier.name} ${carrier.contact} ${carrier.phone} ${carrier.deliveryPoint}`,
			).includes(keyword),
		);
	}, [carriers, carrierQuery]);
	const carrierPageCount = Math.max(
		1,
		Math.ceil(visibleCarriers.length / CARRIERS_PER_PAGE),
	);
	const currentCarrierPage = Math.min(carrierPage, carrierPageCount);
	const pagedCarriers = visibleCarriers.slice(
		(currentCarrierPage - 1) * CARRIERS_PER_PAGE,
		currentCarrierPage * CARRIERS_PER_PAGE,
	);
	return (
		<aside className="panel carrier-list-panel">
			<header className="carrier-panel-head">
				<div>
					<span>BƯỚC 1</span>
					<h2>Chọn nhà xe</h2>
				</div>
				<button
					className="button primary carrier-header-add"
					aria-label="Thêm nhà xe"
					type="button"
					onClick={onCreate}
				>
					<Plus size={16} /> <span>Thêm nhà xe</span>
					<span className="carrier-add-short">Thêm</span>
				</button>
			</header>
			<div className="carrier-toolbar">
				<label data-focus-frame className="carrier-search">
					<Search size={16} />
					<input
						value={carrierQuery}
						onChange={(event) => {
							setCarrierQuery(event.target.value);
							setCarrierPage(1);
						}}
						aria-label="Tìm nhà xe, liên hệ..."
						placeholder="Tìm nhà xe, liên hệ..."
					/>
				</label>
			</div>
			<div className="carrier-list">
				{pagedCarriers.map((carrier) => (
					<article
						key={carrier.id}
						className={`carrier-choice ${carrier.id === selectedCarrierId ? "is-selected" : ""}`}
					>
						<button
							type="button"
							className="carrier-choice-select"
							aria-pressed={carrier.id === selectedCarrierId}
							onClick={() => onSelect(carrier.id)}
						>
							<span className="carrier-row-copy">
								<strong>{carrier.name}</strong>
								<small>
									{[carrier.contact, carrier.phone]
										.filter(Boolean)
										.join(" · ") || "Chưa có liên hệ"}
								</small>
								{!carrier.isActive && <small>Tạm dừng</small>}
							</span>
							<StatusPill tone={carrier.isActive ? "success" : "neutral"}>
								{carrier.assignedCustomerIds.length.toLocaleString("vi-VN")}{" "}
								khách hàng
							</StatusPill>
						</button>
						<button
							type="button"
							className="row-action"
							title="Xem chi tiết"
							aria-label={`Xem chi tiết ${carrier.name}`}
							onClick={() => onDetail(carrier)}
						>
							<SlidersHorizontal size={16} />
						</button>
					</article>
				))}
				{visibleCarriers.length === 0 && (
					<p className="carrier-empty">Chưa có nhà xe nào.</p>
				)}
			</div>
			{visibleCarriers.length > CARRIERS_PER_PAGE && (
				<Pagination
					range={{
						total: visibleCarriers.length,
						size: CARRIERS_PER_PAGE,
						itemLabel: "",
					}}
					label="Phân trang nhà xe"
					page={currentCarrierPage}
					pageCount={carrierPageCount}
					onPageChange={setCarrierPage}
				/>
			)}
		</aside>
	);
}
