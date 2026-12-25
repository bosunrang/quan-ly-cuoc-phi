import { ChevronDown, Search } from "lucide-react";
import { useLayoutEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { Settings } from "../../domain/sales-fuel/sales";
import { normalizeText } from "../../shared/lib/text";
import {
	MobileSearchField,
	useMobileSearch,
} from "../../shared/ui/MobileSearchField";
import { useInputMenuPosition } from "../../shared/ui/useInputMenuPosition";

interface Props {
	id: string;
	members: NonNullable<Settings["members"]>;
	code: string;
	fallbackName?: string;
	disabled: boolean;
	onChange: (code: string) => void;
}

const hint = "Tìm tên hoặc mã CRM";

export function SalesEmployeePicker({
	id,
	members,
	code,
	fallbackName,
	disabled,
	onChange,
}: Props) {
	const mobile = useMobileSearch();
	const index = useMemo(
		() =>
			members.map(({ name, code }) => ({
				name,
				code,
				key: normalizeText(`${name} ${code}`),
			})),
		[members],
	);
	const name =
		members.find((member) => member.code === code)?.name ?? fallbackName;
	const value = name ? `${name} · ${code}` : code;
	const search = (query: string) => {
		const words = normalizeText(query).split(" ");
		return index.filter(({ key }) => words.every((word) => key.includes(word)));
	};
	const choose = (next: string) => {
		if (next !== code) onChange(next);
	};
	if (disabled) return <input id={id} disabled value={value} />;
	if (mobile) {
		return (
			<MobileSearchField
				id={id}
				label="Chọn nhân viên"
				itemName="nhân viên"
				placeholder={hint}
				value={value}
				onClear={() => choose("")}
				search={(query) =>
					search(query).map((member) => ({
						key: member.code,
						title: member.name,
						description: member.code,
						select: () => choose(member.code),
					}))
				}
			/>
		);
	}
	return (
		<EmployeeCombobox
			id={id}
			value={value}
			code={code}
			search={search}
			choose={choose}
		/>
	);
}

interface ComboProps {
	id: string;
	value: string;
	code: string;
	search: (query: string) => NonNullable<Settings["members"]>;
	choose: (code: string) => void;
}

function EmployeeCombobox({ id, value, code, search, choose }: ComboProps) {
	// Chỉ đổi lộ trình khi xác nhận một lựa chọn, kể cả khi gõ xóa hết từ khóa.
	const [query, setQuery] = useState<string | null>(null);
	const [active, setActive] = useState(-1);
	const open = query !== null;
	const { inputRef, menuRef, position } = useInputMenuPosition(open);
	const menuId = `${id}-members`;
	const options = open ? search(query) : [];
	if (open && code && !query.trim())
		options.unshift({ name: "Bỏ chọn nhân viên", code: "" });
	const activeId = options[active] ? `${menuId}-${active}` : undefined;
	useLayoutEffect(() => {
		if (activeId)
			document.getElementById(activeId)?.scrollIntoView?.({ block: "nearest" });
	}, [activeId]);
	const close = () => {
		setQuery(null);
		setActive(-1);
	};
	const pick = (next: string) => {
		close();
		choose(next);
	};
	return (
		<div className="employee-picker">
			<input
				id={id}
				ref={inputRef}
				role="combobox"
				aria-autocomplete="list"
				aria-expanded={open}
				aria-controls={open ? menuId : undefined}
				aria-activedescendant={activeId}
				autoComplete="off"
				placeholder={open ? hint : "Chọn nhân viên"}
				value={query ?? value}
				onFocus={() => setQuery("")}
				onClick={() => {
					if (!open) setQuery("");
				}}
				onBlur={close}
				onChange={(event) => {
					if (menuRef.current) menuRef.current.scrollTop = 0;
					setQuery(event.target.value);
					setActive(event.target.value.trim() ? 0 : -1);
				}}
				onKeyDown={(event) => {
					if (event.nativeEvent.isComposing) return;
					if (
						!open &&
						event.key.length === 1 &&
						!event.ctrlKey &&
						!event.metaKey
					)
						event.currentTarget.select();
					if (event.key === "Escape") close();
					else if (event.key === "Enter" && options[active]) {
						event.preventDefault();
						pick(options[active].code);
					} else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
						event.preventDefault();
						if (!open) {
							setQuery("");
							setActive(code ? 1 : 0);
							return;
						}
						const down = event.key === "ArrowDown";
						setActive(
							down
								? Math.min(active + 1, options.length - 1)
								: Math.max(0, active - 1),
						);
					}
				}}
			/>
			{open ? (
				<Search aria-hidden="true" />
			) : (
				<ChevronDown aria-hidden="true" />
			)}
			{open &&
				createPortal(
					<div
						id={menuId}
						ref={menuRef}
						style={position}
						className="entry-customer-options"
						role="listbox"
						aria-label="Nhân viên kinh doanh"
					>
						{options.map((member, i) => (
							<button
								key={member.code}
								id={`${menuId}-${i}`}
								className={`entry-customer-option${i === active ? " is-active" : ""}`}
								type="button"
								role="option"
								tabIndex={-1}
								aria-selected={member.code === code}
								onMouseDown={(event) => event.preventDefault()}
								onClick={() => pick(member.code)}
							>
								<span>{member.name}</span>
								<small className="entry-customer-meta">{member.code}</small>
							</button>
						))}
						{!options.length && (
							<p role="status" className="entry-customer-empty">
								Không tìm thấy nhân viên phù hợp.
							</p>
						)}
					</div>,
					document.body,
				)}
		</div>
	);
}
