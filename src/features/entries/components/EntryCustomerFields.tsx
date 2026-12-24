import { PackageSearch } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { formatDate } from "../../../shared/lib/format";
import { normalizeText } from "../../../shared/lib/text";
import { Field } from "../../../shared/ui/Field";
import {
	MobileSearchField,
	useMobileSearch,
} from "../../../shared/ui/MobileSearchField";
import { useInputMenuPosition } from "../../../shared/ui/useInputMenuPosition";
import type { EntryFields } from "./entryForm";
import type { useEntryCatalog } from "./useEntryCatalog";

interface Props extends EntryFields {
	customer: ReturnType<typeof useEntryCatalog>["customer"];
}
export function EntryCustomerFields({
	form,
	setForm,
	fieldError,
	customer,
}: Props) {
	const {
		customerId,
		customerSearch,
		setCustomerSearch,
		chooseCustomer,
		options,
		orders,
		context,
	} = customer;
	const mobile = useMobileSearch();
	const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
	const { inputRef, menuRef, position } =
		useInputMenuPosition(customerPickerOpen);
	const productTextareaRef = useRef<HTMLTextAreaElement>(null);
	const deferredCustomerSearch = useDeferredValue(customerSearch);
	useEffect(() => {
		const textarea = productTextareaRef.current;
		if (!textarea || textarea.value !== form.note) return;
		textarea.style.height = "auto";
		textarea.style.height = `${textarea.scrollHeight}px`;
	}, [form.note]);
	const customerSearchIndex = useMemo(
		() =>
			(options?.customers ?? []).map((customer) => ({
				customer,
				searchKey: normalizeText(
					`${customer.name} ${customer.customerCode} ${customer.provinceCity}`,
				),
			})),
		[options?.customers],
	);
	const matchingCustomers = useMemo(() => {
		// Nhãn đã chọn là “Tên · Tỉnh/TP”, còn chỉ mục tìm kiếm có cả mã ở giữa.
		if (customerId) {
			const selected = customerSearchIndex.find(
				(item) => item.customer.id === customerId,
			);
			return selected ? [selected.customer] : [];
		}
		const query = normalizeText(deferredCustomerSearch.trim());
		return customerSearchIndex
			.filter((item) => !query || item.searchKey.includes(query))
			.slice(0, 20)
			.map((item) => item.customer);
	}, [customerId, customerSearchIndex, deferredCustomerSearch]);
	return (
		<>
			<Field
				label="Khách hàng *"
				error={fieldError(!form.customer.trim(), "Vui lòng chọn khách hàng.")}
			>
				{(id) =>
					mobile ? (
						<MobileSearchField
							id={id}
							value={customerSearch}
							label="Chọn khách hàng"
							placeholder="Tìm tên, mã hoặc tỉnh thành"
							onClear={() => void chooseCustomer(0)}
							search={(query) => {
								const words = normalizeText(query).split(" ");
								return customerSearchIndex
									.filter(({ searchKey }) =>
										words.every((word) => searchKey.includes(word)),
									)
									.slice(0, 20)
									.map(({ customer: item }) => ({
										key: item.id,
										title: item.name,
										description: [
											item.customerCode
												? `Mã ${item.customerCode}`
												: "Chưa có mã",
											item.provinceCity,
										]
											.filter(Boolean)
											.join(" · "),
										select: () => {
											if (item.id !== customerId) void chooseCustomer(item.id);
										},
									}));
							}}
						/>
					) : (
						<fieldset
							className="entry-customer-picker"
							aria-label="Tìm và chọn khách hàng"
							onKeyDown={(event) => {
								if (event.key !== "Escape" || !customerPickerOpen) return;
								event.preventDefault();
								inputRef.current?.focus({ preventScroll: true });
								setCustomerPickerOpen(false);
							}}
							onBlur={(event) => {
								if (!event.currentTarget.contains(event.relatedTarget))
									setCustomerPickerOpen(false);
							}}
						>
							<input
								id={id}
								ref={inputRef}
								value={customerSearch}
								placeholder="Gõ tên hoặc mã khách hàng…"
								autoComplete="off"
								onFocus={(event) => {
									event.currentTarget.select();
									setCustomerPickerOpen(true);
								}}
								onClick={(event) => {
									if (!customerPickerOpen || !matchingCustomers.length)
										event.currentTarget.select();
									setCustomerPickerOpen(true);
								}}
								onChange={(event) => {
									const name = event.target.value;
									setCustomerSearch(name);
									setCustomerPickerOpen(true);
									if (customerId) void chooseCustomer(0, true);
								}}
							/>
							{customerPickerOpen && (
								<div
									ref={menuRef}
									role="listbox"
									className="entry-customer-options"
									style={position}
								>
									{matchingCustomers.length ? (
										matchingCustomers.map((customer) => (
											<button
												key={customer.id}
												type="button"
												role="option"
												className="entry-customer-option"
												onMouseDown={(event) => event.preventDefault()}
												onClick={() => {
													setCustomerPickerOpen(false);
													void chooseCustomer(customer.id);
												}}
											>
												<span>{customer.name}</span>
												<small className="entry-customer-meta">
													{customer.customerCode
														? `Mã ${customer.customerCode}`
														: "Chưa có mã"}
													{customer.provinceCity
														? ` · ${customer.provinceCity}`
														: ""}
												</small>
											</button>
										))
									) : (
										<p className="entry-customer-empty">
											Không tìm thấy khách hàng phù hợp.
										</p>
									)}
								</div>
							)}
						</fieldset>
					)
				}
			</Field>
			{customerId && !form.misaDocumentDate && (
				<section className="entry-misa-orders">
					<header>
						<div>
							<strong>Đơn bán hàng MISA 20 ngày gần nhất</strong>
							<span>
								{context?.customer.name} · đến {formatDate(form.entryDate)}
							</span>
						</div>
						<PackageSearch data-icon="lg" />
					</header>
					{orders.length ? (
						<div>
							{orders.map((order) => (
								<button
									key={order.documentDate}
									type="button"
									disabled={order.used}
									onClick={() =>
										!order.used &&
										setForm((current) => ({
											...current,
											note: order.note,
											misaDocumentDate: order.documentDate,
											misaDocumentCode: order.documentCode,
										}))
									}
								>
									<strong>
										{formatDate(order.documentDate)}
										{order.documentCode ? ` · ${order.documentCode}` : ""}
									</strong>
									<small>
										{order.used
											? `Đã được dùng${order.usedOn ? ` · gửi ngày ${formatDate(order.usedOn)}` : ""}`
											: `${order.totalQuantity} sản phẩm`}
									</small>
									<span className="entry-misa-products">
										{order.items
											.map((item) => `${item.quantity} ${item.productName}`)
											.join(" + ")}
									</span>
								</button>
							))}
						</div>
					) : (
						<p>Chưa có đơn MISA phù hợp trong 20 ngày gần nhất.</p>
					)}
				</section>
			)}
			<Field
				label="Sản phẩm *"
				error={fieldError(!form.note.trim(), "Vui lòng nhập sản phẩm.")}
			>
				{(id) => (
					<textarea
						id={id}
						ref={productTextareaRef}
						className="entry-product-textarea"
						rows={1}
						value={form.note}
						onChange={(event) =>
							setForm((current) => ({ ...current, note: event.target.value }))
						}
						placeholder="Chọn đơn MISA để tự điền danh sách mặt hàng"
					/>
				)}
			</Field>
		</>
	);
}
