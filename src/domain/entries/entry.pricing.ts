import { normalizeText } from "../../shared/lib/text";
import {
	type DeliveryMethod,
	type EntryInput,
	type EntryRate,
	entryTransportFee,
} from "./entry.model";

export function rateForSpec(
	rates: EntryRate[],
	spec: string,
): EntryRate | null {
	const specKey = normalizeText(spec);
	if (!specKey) return null;
	return (
		rates.find((item) => normalizeText(item.spec) === specKey) ??
		rates.find((item) => item.isDefault) ??
		null
	);
}

export function entryPricing(
	{
		initial,
		editingId,
		standardTransportFee,
	}: {
		initial: EntryInput;
		editingId: number | null;
		standardTransportFee?: number | null;
	},
	form: EntryInput,
	{
		customerId,
		carrierId,
		rate,
	}: {
		customerId: number | null;
		carrierId: number | null;
		rate: EntryRate | null;
	},
) {
	const isDirect = form.deliveryMethod === "direct";
	const transportTotal = entryTransportFee(form);
	const keepSavedStandard = Boolean(
		editingId &&
			standardTransportFee !== undefined &&
			!form.saveCarrierRate &&
			(initial.customerId
				? customerId === initial.customerId
				: form.customer === initial.customer) &&
			(initial.carrierId
				? carrierId === initial.carrierId
				: form.carrier === initial.carrier) &&
			normalizeText(form.spec) === normalizeText(initial.spec),
	);
	const standardUnitFee = isDirect
		? null
		: keepSavedStandard
			? standardTransportFee
			: rate?.transportFee;
	const standardTotal =
		standardUnitFee == null ? null : standardUnitFee * (form.quantity ?? 1);
	const requiresVarianceReason =
		!form.saveCarrierRate &&
		standardTotal != null &&
		transportTotal !== standardTotal;
	const difference = standardTotal == null ? 0 : transportTotal - standardTotal;
	return {
		standardUnitFee,
		standardTotal,
		transportTotal,
		difference,
		requiresVarianceReason,
	};
}

export function clearShippingFees(
	form: EntryInput,
	deliveryMethod: DeliveryMethod,
): EntryInput {
	return {
		...form,
		deliveryMethod,
		spec: deliveryMethod === "direct" ? "Tất cả" : form.spec,
		carrier: "",
		carrierId: undefined,
		billStatus: "",
		transportUnitFee: 0,
		transportFee: 0,
		ticketFee: 0,
		gateFee: 0,
		otherFee: 0,
		otherFeeName: "",
		rateVarianceNote: "",
		saveCarrierRate: false,
	};
}

export function entryPayload(
	form: EntryInput,
	customerId: number | null,
	carrierId: number | null,
): EntryInput {
	const input = {
		...form,
		transportFee: entryTransportFee(form),
		customerId: customerId ?? undefined,
		carrierId: carrierId ?? undefined,
	};
	return form.deliveryMethod === "direct"
		? clearShippingFees(input, "direct")
		: input;
}
