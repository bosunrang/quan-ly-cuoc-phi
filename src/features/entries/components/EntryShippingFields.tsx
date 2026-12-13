import { useDeferredValue, useMemo, useState } from "react";
import {
	type EntryCarrierOption,
	type EntryInput,
	type EntryRate,
	entryRateOptions,
} from "../../../domain/entries/entry.model";
import { normalizeText } from "../../../shared/lib/text";
import { Field } from "../../../shared/ui/Field";
import type { EntryFields } from "./entryForm";
import type { useEntryCatalog } from "./useEntryCatalog";

function OptionGroup<T extends EntryCarrierOption | EntryRate>({
	label,
	options,
	onChoose,
}: {
	label: string;
	options: T[];
	onChoose: (option: T) => void;
}) {
	if (!options.length) return null;
	return (
		<div className="entry-delivery-option-group">
			<span className="entry-delivery-option-label">{label}</span>
			{options.map((item) => (
				<button
					key={item.id}
					type="button"
					role="option"
					onMouseDown={(event) => event.preventDefault()}
					onClick={() => onChoose(item)}
				>
					<span>{"name" in item ? item.name : item.spec}</span>
				</button>
			))}
		</div>
	);
}
interface Props extends EntryFields {
	shipping: ReturnType<typeof useEntryCatalog>["shipping"];
}
export function EntryShippingFields({
	form,
	setForm,
	fieldError,
	shipping,
}: Props) {
	const {
		options,
		customerId,
		carrierId,
		context,
		carrierOptions,
		rates,
		chooseCarrier,
		changeCarrier,
		chooseRate,
		changeSpec,
	} = shipping;
	const [carrierPickerOpen, setCarrierPickerOpen] = useState(false);
	const [rateOptionsOpen, setRateOptionsOpen] = useState(false);
	const deferredCarrierSearch = useDeferredValue(form.carrier);
	const deferredRateSearch = useDeferredValue(form.spec);
	const matchingCarriers = useMemo(() => {
		const query = normalizeText(deferredCarrierSearch.trim());
		return carrierOptions
			.filter(
				(carrier) => !query || normalizeText(carrier.name).includes(query),
			)
			.slice(0, 20);
	}, [carrierOptions, deferredCarrierSearch]);
	const linkedCarriers = matchingCarriers.filter((carrier) => carrier.isLinked);
	const otherCarriers = matchingCarriers.filter((carrier) => !carrier.isLinked);
	const rateOptions = useMemo(() => entryRateOptions(rates), [rates]);
	const matchingRateOptions = useMemo(() => {
		const query = normalizeText(deferredRateSearch.trim());
		return rateOptions.filter(
			(rateOption) => !query || normalizeText(rateOption.spec).includes(query),
		);
	}, [deferredRateSearch, rateOptions]);
	const assignedRateOptions = matchingRateOptions.filter(
		(rateOption) => rateOption.isAssigned,
	);
	const newRateOptions = matchingRateOptions.filter(
		(rateOption) => !rateOption.isAssigned,
	);
	function selectCarrier(carrier: EntryCarrierOption) {
		chooseCarrier(carrier.id);
		setCarrierPickerOpen(false);
	}
	function selectRate(item: EntryRate) {
		chooseRate(rates.find((rate) => rate.id === item.id) ?? null);
		setRateOptionsOpen(false);
	}
	return (
		<div className="field-grid entry-shipping-fields">
			<Field
				label="Nhà xe *"
				error={fieldError(!form.carrier.trim(), "Vui lòng chọn nhà xe.")}
			>
				{(id) =>
					options?.isAdmin ? (
						<div className="entry-delivery-picker">
							<input
								id={id}
								value={form.carrier}
								disabled={!customerId}
								placeholder="Tìm hoặc chọn nhà xe"
								autoComplete="off"
								onFocus={() => setCarrierPickerOpen(true)}
								onBlur={() =>
									window.setTimeout(() => setCarrierPickerOpen(false), 120)
								}
								onChange={(event) =>
									setCarrierPickerOpen(!changeCarrier(event.target.value))
								}
							/>
							{carrierPickerOpen && matchingCarriers.length ? (
								<div className="entry-delivery-options" role="listbox">
									<OptionGroup
										label="Nhà xe đã gán"
										options={linkedCarriers}
										onChoose={selectCarrier}
									/>
									<OptionGroup
										label={
											linkedCarriers.length ? "Nhà xe khác" : "Danh sách nhà xe"
										}
										options={otherCarriers}
										onChoose={selectCarrier}
									/>
								</div>
							) : null}
						</div>
					) : (
						<div className="entry-delivery-picker">
							<input
								id={id}
								value={form.carrier}
								readOnly
								disabled={!customerId || !context?.carriers.length}
								placeholder={
									customerId ? "Admin chưa gán nhà xe" : "Chọn khách hàng trước"
								}
								onFocus={() => setCarrierPickerOpen(true)}
								onBlur={() =>
									window.setTimeout(() => setCarrierPickerOpen(false), 120)
								}
							/>
							{carrierPickerOpen && context?.carriers.length ? (
								<div className="entry-delivery-options" role="listbox">
									<OptionGroup
										label="Nhà xe đã gán"
										options={context.carriers}
										onChoose={selectCarrier}
									/>
								</div>
							) : null}
						</div>
					)
				}
			</Field>
			<Field
				label="Quy cách *"
				error={fieldError(!form.spec.trim(), "Vui lòng chọn quy cách.")}
			>
				{(id) =>
					options?.isAdmin ? (
						<div className="entry-delivery-picker">
							<input
								id={id}
								value={form.spec}
								disabled={!carrierId}
								placeholder="Nhập hoặc chọn quy cách"
								onFocus={() => setRateOptionsOpen(true)}
								onBlur={() =>
									window.setTimeout(() => setRateOptionsOpen(false), 120)
								}
								onChange={(event) => changeSpec(event.target.value)}
							/>
							{rateOptionsOpen && carrierId && matchingRateOptions.length ? (
								<div className="entry-delivery-options" role="listbox">
									<OptionGroup
										label="Quy cách đã gán"
										options={assignedRateOptions}
										onChoose={selectRate}
									/>
									<OptionGroup
										label="Thiết lập quy cách mới"
										options={newRateOptions}
										onChoose={(item) => {
											chooseRate(null);
											setForm((current) => ({
												...current,
												spec: item.spec,
											}));
											setRateOptionsOpen(false);
										}}
									/>
								</div>
							) : null}
						</div>
					) : (
						<div className="entry-delivery-picker">
							<input
								id={id}
								value={form.spec}
								readOnly
								disabled={!carrierId || !rates.length}
								placeholder={
									carrierId
										? rates.length
											? "Chọn quy cách đã thiết lập"
											: "Admin chưa thiết lập quy cách"
										: "Chọn nhà xe trước"
								}
								onFocus={() => setRateOptionsOpen(true)}
								onBlur={() =>
									window.setTimeout(() => setRateOptionsOpen(false), 120)
								}
							/>
							{rateOptionsOpen && rates.length ? (
								<div className="entry-delivery-options" role="listbox">
									<OptionGroup
										label="Quy cách đã gán"
										options={rates}
										onChoose={selectRate}
									/>
								</div>
							) : null}
						</div>
					)
				}
			</Field>
			<Field
				label="Số lượng"
				error={fieldError(
					form.quantity != null &&
						(!Number.isSafeInteger(form.quantity) || form.quantity <= 0),
					"Số lượng phải là số nguyên lớn hơn 0.",
				)}
			>
				{(id) => (
					<input
						id={id}
						type="number"
						inputMode="numeric"
						min={1}
						step={1}
						value={form.quantity ?? ""}
						placeholder="Số lượng"
						onChange={(event) => {
							const quantity = event.target.value;
							setForm((current) => ({
								...current,
								quantity: quantity === "" ? null : Number(quantity),
							}));
						}}
					/>
				)}
			</Field>
			<Field
				label="Bill *"
				error={fieldError(!form.billStatus, "Vui lòng chọn bill.")}
			>
				{(id) => (
					<select
						id={id}
						value={form.billStatus}
						onChange={(event) =>
							setForm((current) => ({
								...current,
								billStatus: event.target.value as EntryInput["billStatus"],
							}))
						}
					>
						<option value="">Chọn bill</option>
						<option value="Có bill">Có bill</option>
						<option value="Không bill">Không bill</option>
					</select>
				)}
			</Field>
		</div>
	);
}
