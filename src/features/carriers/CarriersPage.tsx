import { useCallback, useEffect, useMemo, useState } from "react";
import {
	type Carrier,
	type CarrierInput,
	emptyCarrierInput,
	toCarrierInput,
} from "../../domain/carriers/carrier.model";
import { carrierRepository } from "../../domain/carriers/carrier.repository";
import type { Customer } from "../../domain/customers/customer.model";
import { customerRepository } from "../../domain/customers/customer.repository";
import { normalizeText } from "../../shared/lib/text";
import { useDebouncedValue } from "../../shared/lib/useDebouncedValue";
import { errorMessage, useQuery } from "../../shared/lib/useQuery";
import { Alert } from "../../shared/ui/Alert";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { LoadingState } from "../../shared/ui/Panel";
import { QueryStatus } from "../../shared/ui/QueryStatus";
import { AssignedCustomersPanel } from "./components/AssignedCustomersPanel";
import { CarrierCustomerPicker } from "./components/CarrierCustomerPicker";
import { CarrierCustomerRatesDialog } from "./components/CarrierCustomerRatesDialog";
import { CarrierDetailDialog } from "./components/CarrierDetailDialog";
import { CarrierDialog } from "./components/CarrierDialog";
import { CarrierExcelPanel } from "./components/CarrierExcelPanel";
import { CarrierListPanel } from "./components/CarrierListPanel";

interface EditorState {
	initial: CarrierInput;
	editingId: number | null;
}

const CUSTOMERS_PER_PAGE = 50;

export function CarriersPage() {
	const [chosenId, setChosenId] = useState<number | null>(null);
	const [query, setQuery] = useState("");
	const [customerPage, setCustomerPage] = useState(1);
	const [checkedIds, setCheckedIds] = useState<number[]>([]);
	const [editor, setEditor] = useState<EditorState | null>(null);
	const [removing, setRemoving] = useState<Customer | null>(null);
	const [removingCarrier, setRemovingCarrier] = useState<Carrier | null>(null);
	const [detailCarrier, setDetailCarrier] = useState<Carrier | null>(null);
	const [rateCustomer, setRateCustomer] = useState<Customer | null>(null);
	const [actionError, setError] = useState<string | null>(null);
	const carriers = useQuery(
		carrierRepository.list,
		"Không tải được dữ liệu nhà xe.",
		"carriers",
	);
	const carrierData = carriers.data;
	const selectedCarrier =
		carrierData?.items.find((item) => item.id === chosenId) ??
		carrierData?.items[0] ??
		null;
	const selectedCarrierId = selectedCarrier?.id ?? null;
	// Giữ nhà xe đang chọn khi đổi tên, nhập Excel hoặc sắp xếp lại danh sách.
	useEffect(() => {
		if (chosenId !== selectedCarrierId) {
			setChosenId(selectedCarrierId);
			setCheckedIds([]);
			setRateCustomer(null);
		}
	}, [chosenId, selectedCarrierId]);
	const debouncedQuery = useDebouncedValue(query, 250);
	const loadCustomers = useCallback(
		() =>
			customerRepository.list(debouncedQuery, customerPage, CUSTOMERS_PER_PAGE),
		[debouncedQuery, customerPage],
	);
	const customers = useQuery(
		loadCustomers,
		"Không tải được danh sách khách hàng.",
		customerPage === 1 && !debouncedQuery ? "carrier-customers" : undefined,
	);
	const loadAssigned = useCallback(
		async () =>
			selectedCarrierId
				? (await carrierRepository.listAssignedCustomers(selectedCarrierId))
						.items
				: [],
		[selectedCarrierId],
	);
	const assigned = useQuery(
		loadAssigned,
		"Không tải được khách hàng đã gán.",
		selectedCarrierId && selectedCarrierId === carrierData?.items[0]?.id
			? "assigned:" + selectedCarrierId
			: undefined,
	);
	const error = carriers.error ?? customers.error ?? assigned.error;
	const deliveryPointOptions = useMemo(() => {
		const values = new Map<string, string>();
		for (const carrier of carrierData?.items ?? []) {
			const value = carrier.deliveryPoint.trim();
			if (value) values.set(normalizeText(value), value);
		}
		return [...values.values()].sort((left, right) =>
			left.localeCompare(right, "vi"),
		);
	}, [carrierData]);

	const changeSearch = (text: string) => {
		setQuery(text);
		setCustomerPage(1);
	};
	const chooseCarrier = (carrierId: number | null) => {
		if (carrierId === selectedCarrierId) return;
		setChosenId(carrierId);
		setCheckedIds([]);
		changeSearch("");
		setRateCustomer(null);
		setError(null);
	};
	const refreshLinks = async () => {
		setError(null);
		await Promise.all([carriers.reload(), assigned.reload()]);
	};
	const toggleCustomer = (customerId: number) => {
		setCheckedIds((current) =>
			current.includes(customerId)
				? current.filter((id) => id !== customerId)
				: [...current, customerId],
		);
	};
	const save = async (input: CarrierInput) => {
		if (editor?.editingId)
			await carrierRepository.update(editor.editingId, input);
		else await carrierRepository.create(input);
		setEditor(null);
		await carriers.reload();
	};
	const assignSelected = async () => {
		if (!selectedCarrier || !checkedIds.length) return;
		try {
			await carrierRepository.assignCustomers(selectedCarrier.id, checkedIds);
			setCheckedIds([]);
			await refreshLinks();
		} catch (cause) {
			setError(errorMessage(cause, "Không gán được khách hàng."));
		}
	};
	const unassign = async (customer: Customer) => {
		if (!selectedCarrier) return;
		await carrierRepository.unassignCustomer(selectedCarrier.id, customer.id);
		setRemoving(null);
		if (rateCustomer?.id === customer.id) setRateCustomer(null);
		await refreshLinks();
	};

	const customerData = customers.data;
	const refreshing =
		carriers.refreshing || customers.refreshing || assigned.refreshing;
	const retry = () =>
		Promise.all([carriers.reload(), customers.reload(), assigned.reload()]);
	// Lỗi tải nhà xe hoặc khách hàng đều phải hiện ra, không treo ở "Đang tải…".
	if (error && (!carrierData || !customerData))
		return <QueryStatus error={error} reload={retry} />;
	if (!carrierData || !customerData) return <LoadingState />;

	return (
		<>
			<QueryStatus error={error} reload={retry} refreshing={refreshing} />
			{actionError && <Alert tone="error">{actionError}</Alert>}
			<CarrierExcelPanel
				setError={setError}
				onImported={async () => {
					setCheckedIds([]);
					await refreshLinks();
				}}
			/>
			<section
				inert={refreshing || !!carriers.error}
				className="carrier-board"
				aria-label="Gán khách hàng cho nhà xe"
			>
				<CarrierListPanel
					carriers={carrierData.items}
					selectedCarrierId={selectedCarrierId}
					onCreate={() =>
						setEditor({ initial: emptyCarrierInput(), editingId: null })
					}
					onSelect={chooseCarrier}
					onDetail={setDetailCarrier}
				/>
				<CarrierCustomerPicker
					selectedCarrier={selectedCarrier}
					customerData={customerData}
					ready={!!customers.current}
					query={query}
					onSearch={changeSearch}
					onPageChange={setCustomerPage}
					checkedIds={checkedIds}
					onToggle={toggleCustomer}
					onAssign={assignSelected}
				/>
				<AssignedCustomersPanel
					key={selectedCarrierId}
					selectedCarrier={selectedCarrier}
					assignedCustomers={assigned.current ?? []}
					loading={assigned.loading}
					onRates={setRateCustomer}
					onRemove={setRemoving}
				/>
			</section>
			{editor && (
				<CarrierDialog
					initial={editor.initial}
					editingId={editor.editingId}
					deliveryPointOptions={deliveryPointOptions}
					onSave={save}
					onClose={() => setEditor(null)}
				/>
			)}
			{detailCarrier && (
				<CarrierDetailDialog
					carrier={detailCarrier}
					onClose={() => setDetailCarrier(null)}
					onEdit={() => {
						setEditor({
							initial: toCarrierInput(detailCarrier),
							editingId: detailCarrier.id,
						});
						setDetailCarrier(null);
					}}
					onDelete={() => {
						setRemovingCarrier(detailCarrier);
						setDetailCarrier(null);
					}}
				/>
			)}
			{selectedCarrier && rateCustomer && (
				<CarrierCustomerRatesDialog
					carrier={selectedCarrier}
					customer={rateCustomer}
					onClose={() => setRateCustomer(null)}
				/>
			)}
			{removing && (
				<ConfirmDialog
					title="Bỏ gán khách hàng"
					notice="warning"
					message={`Bỏ “${removing.customerName}” khỏi ${selectedCarrier?.name}? Bảng cước sau này sẽ không còn được áp dụng cho cặp này.`}
					confirmLabel="Bỏ gán"
					onConfirm={() => unassign(removing)}
					onClose={() => setRemoving(null)}
				/>
			)}
			{removingCarrier && (
				<ConfirmDialog
					title="Xóa nhà xe"
					message={`Xóa “${removingCarrier.name}” khỏi danh sách? Các liên kết khách hàng của nhà xe này cũng sẽ được gỡ.`}
					onConfirm={async () => {
						await carrierRepository.remove(removingCarrier.id);
						if (selectedCarrierId === removingCarrier.id) chooseCarrier(null);
						setRemovingCarrier(null);
						await carriers.reload();
					}}
					onClose={() => setRemovingCarrier(null)}
				/>
			)}
		</>
	);
}
