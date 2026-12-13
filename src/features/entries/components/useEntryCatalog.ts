import { useEffect, useMemo, useRef, useState } from "react";
import {
	type EntryCarrierOption,
	type EntryCustomerContext,
	type EntryFormOptions,
	type EntryInput,
	type EntryRate,
	entryCarrierOptions,
	type MisaOrder,
} from "../../../domain/entries/entry.model";
import {
	clearShippingFees,
	rateForSpec,
} from "../../../domain/entries/entry.pricing";
import { entryRepository } from "../../../domain/entries/entry.repository";
import { normalizeText } from "../../../shared/lib/text";
import {
	type EntryDialogProps,
	type EntryFields,
	savedEmployeeId,
} from "./entryForm";

export function useEntryCatalog(
	{
		initial,
		editingId,
		formOptions = null,
		onEntryDateChange,
	}: EntryDialogProps,
	form: EntryInput,
	setForm: EntryFields["setForm"],
) {
	const isDirect = form.deliveryMethod === "direct";
	const [options, setOptions] = useState<EntryFormOptions | null>(formOptions);
	const [customerId, setCustomerId] = useState<number | null>(null);
	const [customerSearch, setCustomerSearch] = useState(initial.customer);
	const customerRequest = useRef(0);
	const ordersRequest = useRef(0);
	const ratesRequest = useRef(0);
	const editRestoreStarted = useRef(false);
	const [carrierId, setCarrierId] = useState<number | null>(null);
	const [context, setContext] = useState<EntryCustomerContext | null>(null);
	const [orders, setOrders] = useState<MisaOrder[]>([]);
	const [rates, setRates] = useState<EntryRate[]>([]);
	const [rate, setRate] = useState<EntryRate | null>(null);
	const [error, setError] = useState<string | null>(null);
	useEffect(() => {
		/**
		 * Khi sửa phiếu, nạp lại nhà xe, bảng cước và đơn MISA của phiếu đó.
		 * Thiếu bước này thì không biết giá chuẩn, ô lý do chênh lệch không hiện
		 * và máy chủ từ chối lưu khi người dùng tăng cước.
		 */
		const restoreEditingContext = async (
			id: number,
			loaded: EntryFormOptions,
		) => {
			if (editRestoreStarted.current) return;
			editRestoreStarted.current = true;
			const requestId = customerRequest.current + 1;
			customerRequest.current = requestId;
			const ordersRequestId = ordersRequest.current + 1;
			ordersRequest.current = ordersRequestId;
			void entryRepository
				.misaOrders(id, initial.entryDate, editingId ?? undefined)
				.then((result) => {
					if (ordersRequest.current === ordersRequestId)
						setOrders(result.items);
				})
				.catch(() => {});
			const next = await entryRepository.customerContext(id);
			if (customerRequest.current !== requestId) return;
			setContext(next);
			// Ưu tiên mã nhà xe lưu trên phiếu: nhà xe đổi tên vẫn nhận đúng.
			if (isDirect) return;
			const carrierKey = normalizeText(initial.carrier.trim());
			const sameCarrier = (item: { id: number; name: string }) =>
				initial.carrierId
					? item.id === initial.carrierId
					: normalizeText(item.name.trim()) === carrierKey;
			const linked = next.carriers.find(sameCarrier);
			const carrier = linked ?? loaded.carriers.find(sameCarrier);
			if (!carrier) return;
			setCarrierId(carrier.id);
			if (carrier.name !== initial.carrier)
				setForm((current) => ({ ...current, carrier: carrier.name }));
			if (!linked) return;
			const ratesRequestId = ratesRequest.current + 1;
			ratesRequest.current = ratesRequestId;
			const result = await entryRepository.rates(id, carrier.id);
			if (ratesRequest.current !== ratesRequestId) return;
			setRates(result.items);
			setRate(rateForSpec(result.items, initial.spec));
		};
		void (
			formOptions ? Promise.resolve(formOptions) : entryRepository.formOptions()
		)
			.then((result) => {
				setOptions(result);
				if (!editingId)
					setForm((current) => ({
						...current,
						employeeId: result.isAdmin
							? (current.employeeId ?? savedEmployeeId(result.employees))
							: result.employees.find(
									(employee) => employee.userId === result.currentUserId,
								)?.id,
					}));
				// Ưu tiên mã khách hàng lưu trên phiếu: khách đã đổi tên trong danh
				// mục vẫn được nhận đúng, và phiếu được cập nhật theo tên mới.
				const existing =
					result.customers.find((item) => item.id === initial.customerId) ??
					result.customers.find((item) => item.name === initial.customer);
				if (existing) {
					setCustomerId(existing.id);
					if (existing.name !== initial.customer) {
						setForm((current) => ({ ...current, customer: existing.name }));
						setCustomerSearch(
							`${existing.name}${existing.provinceCity ? ` · ${existing.provinceCity}` : ""}`,
						);
					}
					if (editingId) return restoreEditingContext(existing.id, result);
				}
			})
			.catch((cause) =>
				setError(
					cause instanceof Error
						? cause.message
						: "Không tải được dữ liệu nhập phiếu.",
				),
			);
	}, [
		editingId,
		formOptions,
		initial.carrier,
		initial.carrierId,
		initial.customer,
		initial.customerId,
		initial.entryDate,
		initial.spec,
		isDirect,
		setForm,
	]);
	const carrierOptions = useMemo(
		() => entryCarrierOptions(options?.carriers ?? [], context),
		[context, options?.carriers],
	);
	const chooseRate = (nextRate: EntryRate | null) => {
		setRate(nextRate);
		setForm((current) => ({
			...current,
			spec: nextRate?.spec ?? "",
			transportUnitFee: nextRate?.transportFee ?? current.transportUnitFee,
		}));
	};

	const loadOrders = async (id: number, date: string) => {
		const requestId = ordersRequest.current + 1;
		ordersRequest.current = requestId;
		try {
			const result = await entryRepository.misaOrders(
				id,
				date,
				editingId ?? undefined,
			);
			if (ordersRequest.current === requestId) setOrders(result.items);
		} catch (cause) {
			if (ordersRequest.current === requestId)
				setError(
					cause instanceof Error ? cause.message : "Không tải được đơn MISA.",
				);
		}
	};
	const loadRates = async (nextCustomerId: number, nextCarrierId: number) => {
		const requestId = ratesRequest.current + 1;
		ratesRequest.current = requestId;
		try {
			const result = await entryRepository.rates(nextCustomerId, nextCarrierId);
			if (ratesRequest.current === requestId) setRates(result.items);
		} catch (cause) {
			if (ratesRequest.current === requestId) {
				setRates([]);
				setError(
					cause instanceof Error ? cause.message : "Không tải được bảng cước.",
				);
			}
		}
	};
	const chooseCustomer = async (id: number, preserveSearch = false) => {
		const requestId = customerRequest.current + 1;
		customerRequest.current = requestId;
		ordersRequest.current += 1;
		ratesRequest.current += 1;
		const selected = options?.customers.find((item) => item.id === id);
		setCustomerId(id || null);
		setCarrierId(null);
		setContext(null);
		setOrders([]);
		setRates([]);
		setRate(null);
		setForm((current) => ({
			...current,
			customerId: id || undefined,
			customer: id ? (selected?.name ?? current.customer) : "",
			carrier: "",
			recipient: "",
			address: "",
			spec: "",
			saveCarrierRate: false,
			misaDocumentDate: "",
			misaDocumentCode: "",
		}));
		if (!id) {
			if (!preserveSearch) setCustomerSearch("");
			return;
		}
		try {
			setError(null);
			setCustomerSearch(
				`${selected?.name ?? ""}${selected?.provinceCity ? ` · ${selected.provinceCity}` : ""}`,
			);
			void loadOrders(id, form.entryDate);
			const next = await entryRepository.customerContext(id);
			if (customerRequest.current !== requestId) return;
			setContext(next);
			setForm((current) => ({
				...current,
				customer: next.customer.name,
				recipient: "",
				address: next.customer.address,
			}));
			if (!isDirect && next.defaultCarrierId) {
				const carrier = next.carriers.find(
					(item) => item.id === next.defaultCarrierId,
				);
				if (carrier) selectCarrier(carrier, id, true);
			}
		} catch (cause) {
			if (customerRequest.current !== requestId) return;
			setError(
				cause instanceof Error
					? cause.message
					: "Không tải được thông tin khách hàng.",
			);
		}
	};
	function selectCarrier(
		carrier: EntryCarrierOption,
		nextCustomerId: number | null,
		linked: boolean,
	) {
		setCarrierId(carrier.id);
		setRate(null);
		setForm((current) => ({
			...current,
			carrier: carrier.name,
			spec: "",
			saveCarrierRate: false,
		}));
		if (!nextCustomerId || !linked) {
			ratesRequest.current += 1;
			setRates([]);
			return;
		}
		void loadRates(nextCustomerId, carrier.id);
	}
	function chooseCarrier(id: number) {
		const carrier = carrierOptions.find((item) => item.id === id);
		if (carrier) selectCarrier(carrier, customerId, carrier.isLinked);
	}
	function changeCarrier(carrier: string) {
		const matched = carrierOptions.find(
			(item) => normalizeText(item.name) === normalizeText(carrier),
		);
		setCarrierId(null);
		ratesRequest.current += 1;
		setRates([]);
		setRate(null);
		setForm((current) => ({
			...current,
			carrier,
			spec: "",
			saveCarrierRate: false,
		}));
		if (matched) chooseCarrier(matched.id);
		return Boolean(matched);
	}
	function changeSpec(spec: string) {
		setRate(rateForSpec(rates, spec));
		setForm((current) => ({ ...current, spec }));
	}
	function changeDeliveryMethod(deliveryMethod: "carrier" | "direct") {
		ratesRequest.current += 1;
		setCarrierId(null);
		setRate(null);
		setRates([]);
		setForm((current) => clearShippingFees(current, deliveryMethod));
	}
	const changeDate = async (entryDate: string) => {
		setForm((current) => ({ ...current, entryDate }));
		onEntryDateChange?.(entryDate);
		if (customerId) {
			void loadOrders(customerId, entryDate);
		}
	};
	return {
		options,
		error,
		customerId,
		carrierId,
		rate,
		changeDate,
		changeDeliveryMethod,
		loadOrders,
		customer: {
			customerId,
			customerSearch,
			setCustomerSearch,
			chooseCustomer,
			options,
			orders,
			context,
		},
		shipping: {
			customerId,
			carrierId,
			context,
			options,
			carrierOptions,
			rates,
			chooseCarrier,
			changeCarrier,
			chooseRate,
			changeSpec,
		},
	};
}
