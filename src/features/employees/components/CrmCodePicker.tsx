import { ChevronDown, Search } from "lucide-react";
import { useLayoutEffect, useMemo, useState } from "react";
import type { EmployeeListResult } from "../../../domain/employees/employee.model";
import { normalizeText } from "../../../shared/lib/text";
import { useInputMenuPosition } from "../../../shared/ui/useInputMenuPosition";

interface Props {
	id: string;
	code: string;
	members: EmployeeListResult["crmMembers"];
	onChange: (code: string) => void;
}

export function CrmCodePicker({ id, code, members, onChange }: Props) {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState<string | null>(null);
	const [active, setActive] = useState(-1);
	const { inputRef, menuRef, position } = useInputMenuPosition(open);
	const menuId = `${id}-crm`;
	const index = useMemo(
		() =>
			members.map((member) => ({
				...member,
				key: normalizeText(`${member.code} ${member.name}`),
			})),
		[members],
	);
	const words = normalizeText(query).split(" ");
	const matches = query
		? index.filter(({ key }) => words.every((word) => key.includes(word)))
		: index;
	const typed = query?.trim().toUpperCase();
	const exact = matches.find((member) => member.code === typed);
	const options =
		typed &&
		!exact &&
		(!matches.length || matches.some((member) => member.code.includes(typed)))
			? [...matches, { code: typed, name: "Dùng mã mới" }]
			: matches;
	const activeId = open && options[active] ? `${menuId}-${active}` : undefined;
	useLayoutEffect(() => {
		if (activeId)
			document.getElementById(activeId)?.scrollIntoView?.({ block: "nearest" });
	}, [activeId]);
	const close = () => {
		setQuery(null);
		setOpen(false);
		setActive(-1);
	};
	const pick = (value: string) => {
		onChange(value);
		close();
	};
	const finish = () => {
		// Giữ cách nhập mã trực tiếp khi mã chưa có trong danh sách.
		if (
			typed !== undefined &&
			(!typed || exact || (!matches.length && !/\s/.test(typed)))
		)
			pick(typed);
		else close();
	};
	return (
		<div className="employee-picker">
			<input
				id={id}
				ref={inputRef}
				role="combobox"
				aria-expanded={open}
				aria-autocomplete="list"
				aria-controls={open ? menuId : undefined}
				aria-activedescendant={activeId}
				autoComplete="off"
				spellCheck={false}
				maxLength={100}
				placeholder="Tìm mã CRM hoặc họ tên…"
				value={query ?? code}
				onFocus={(event) => {
					event.currentTarget.select();
					setOpen(true);
				}}
				onClick={(event) => {
					if (!open) event.currentTarget.select();
					setOpen(true);
				}}
				onBlur={finish}
				onChange={(event) => {
					const value = event.target.value;
					setQuery(value);
					setOpen(true);
					setActive(-1);
					if (menuRef.current) menuRef.current.scrollTop = 0;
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
					if (event.key === "ArrowDown" || event.key === "ArrowUp") {
						event.preventDefault();
						setOpen(true);
						const count = options.length;
						if (!count) return;
						const down = event.key === "ArrowDown";
						setActive(
							down ? (active + 1) % count : (active <= 0 ? count : active) - 1,
						);
					} else if (open && event.key === "Escape") {
						event.preventDefault();
						close();
					} else if (open && event.key === "Enter") {
						event.preventDefault();
						const member =
							options[active] ?? exact ?? (typed ? options[0] : undefined);
						if (member) pick(member.code);
						else finish();
					}
				}}
			/>
			{open ? (
				<Search aria-hidden="true" />
			) : (
				<ChevronDown aria-hidden="true" />
			)}
			{open && (
				<div
					ref={menuRef}
					style={position}
					className="entry-customer-options employee-crm-menu"
					id={menuId}
					role="listbox"
					aria-label="Nhân viên CRM"
					onMouseDown={(event) => event.preventDefault()}
				>
					{options.map((member, i) => (
						<button
							id={`${menuId}-${i}`}
							key={member.code}
							type="button"
							role="option"
							aria-selected={member.code === code}
							tabIndex={-1}
							className={`entry-customer-option${i === active ? " is-active" : ""}`}
							onClick={() => pick(member.code)}
						>
							<span>{member.code}</span>
							<span>{member.name}</span>
						</button>
					))}
					{!options.length && (
						<p className="entry-customer-empty" role="status">
							Chưa có dữ liệu CRM. Bạn có thể nhập mã mới.
						</p>
					)}
				</div>
			)}
		</div>
	);
}
