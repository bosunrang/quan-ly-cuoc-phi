import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { isMissingLocation } from "../../../shared/sales-address.mjs";
import { salesRepository } from "../../domain/sales-fuel/repository";
import type { AddressSuggestion } from "../../domain/sales-fuel/sales";
import { ApiError } from "../../shared/api/client";
import { useInputMenuPosition } from "../../shared/ui/useInputMenuPosition";

interface Props {
	label: string;
	value: string;
	configured: boolean;
	disabled: boolean;
	onChange: (address: string, refId?: string) => void;
}

export function VietMapAddress({
	label,
	value,
	configured,
	disabled,
	onChange,
}: Props) {
	const menuId = useId();
	// Chỉ ô vừa nhập được tìm kiếm. Điểm chung ở chặng bên cạnh chỉ hiển thị giá trị.
	const [query, setQuery] = useState("");
	const [matches, setMatches] = useState<AddressSuggestion[]>([]);
	const [message, setMessage] = useState("");
	const [active, setActive] = useState(-1);
	const [composing, setComposing] = useState(false);
	const search =
		configured &&
		!disabled &&
		!composing &&
		query === value.trim() &&
		query.length >= 3 &&
		!isMissingLocation(query)
			? query
			: "";
	const open = !!search && (!!message || matches.length > 0);
	const { inputRef, menuRef, position } =
		useInputMenuPosition<HTMLTextAreaElement>(open);

	useEffect(() => {
		if (!search) return;
		let current = true;
		const timer = window.setTimeout(async () => {
			setMessage("Đang tìm địa chỉ trên VietMap…");
			try {
				const items = await salesRepository.suggest(search);
				if (!current) return;
				setMatches(items);
				setMessage(items.length ? "" : "Không tìm thấy địa chỉ phù hợp.");
			} catch (error) {
				if (current)
					setMessage(
						error instanceof ApiError && error.status === 400
							? error.message
							: "Chưa lấy được gợi ý VietMap. Bạn vẫn có thể nhập địa chỉ.",
					);
			}
		}, 350);
		return () => {
			current = false;
			window.clearTimeout(timer);
		};
	}, [search]);

	function reset(next = "") {
		setQuery(next);
		setMatches([]);
		setMessage("");
		setActive(-1);
	}
	function pick(item: AddressSuggestion) {
		reset();
		onChange(item.address, item.refId);
	}
	return (
		<>
			<textarea
				ref={inputRef}
				className="sales-address"
				aria-label={label}
				aria-invalid={!value.trim()}
				aria-autocomplete={configured ? "list" : undefined}
				aria-controls={open ? menuId : undefined}
				aria-activedescendant={
					open && active >= 0 ? menuId + "-" + active : undefined
				}
				autoComplete="off"
				placeholder="Nhập địa chỉ"
				rows={1}
				maxLength={500}
				disabled={disabled}
				value={value}
				onFocus={(event) => {
					if (isMissingLocation(value)) event.currentTarget.select();
				}}
				onCompositionStart={() => {
					setComposing(true);
					reset();
				}}
				onCompositionEnd={() => setComposing(false)}
				onBlur={() => reset()}
				onChange={(event) => {
					const address = event.target.value.replace(/[\r\n]+/g, " ");
					const next = address.trim();
					if (next !== query) reset(next);
					onChange(address);
				}}
				onKeyDown={(event) => {
					if (event.nativeEvent.isComposing || composing || !search) return;
					if (event.key === "Escape") {
						event.preventDefault();
						reset();
					} else if (
						matches.length &&
						(event.key === "ArrowDown" || event.key === "ArrowUp")
					) {
						event.preventDefault();
						const next =
							event.key === "ArrowDown"
								? (active + 1) % matches.length
								: active <= 0
									? matches.length - 1
									: active - 1;
						setActive(next);
						menuRef.current?.children[next]?.scrollIntoView?.({
							block: "nearest",
						});
					} else if (event.key === "Enter" && active >= 0 && matches[active]) {
						event.preventDefault();
						pick(matches[active]);
					}
				}}
			/>
			{open &&
				createPortal(
					<div
						ref={menuRef}
						id={menuId}
						className="fuel-location-menu"
						style={position}
						role="listbox"
						aria-label={"Gợi ý VietMap cho " + label}
					>
						{message && <p role="status">{message}</p>}
						{matches.map((item, index) => (
							<button
								key={item.refId}
								id={menuId + "-" + index}
								type="button"
								role="option"
								tabIndex={-1}
								aria-selected={active === index}
								className={active === index ? "is-active" : undefined}
								onMouseDown={(event) => event.preventDefault()}
								onClick={() => pick(item)}
							>
								{item.address}
							</button>
						))}
					</div>,
					document.body,
				)}
		</>
	);
}
