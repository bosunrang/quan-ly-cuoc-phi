import { ArrowLeft, Search, X } from "lucide-react";
import {
	useId,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";

const mobileScreen =
	typeof window === "undefined"
		? undefined
		: window.matchMedia?.("(max-width: 640px)");
function subscribe(notify: () => void) {
	mobileScreen?.addEventListener("change", notify);
	return () => mobileScreen?.removeEventListener("change", notify);
}
export function useMobileSearch() {
	return useSyncExternalStore(
		subscribe,
		() => Boolean(mobileScreen?.matches),
		() => false,
	);
}

interface SearchOption {
	key: string | number;
	title: string;
	description: string;
	select: () => void;
}

interface Props {
	id?: string;
	label: string;
	itemName?: string;
	value: string;
	placeholder: string;
	search: (query: string) => SearchOption[];
	onUseAddress?: (text: string) => void;
	onClear: () => void;
}

export function MobileSearchField(props: Props) {
	const [open, setOpen] = useState(false);
	return (
		<>
			<button
				id={props.id}
				className="mobile-search-trigger"
				type="button"
				data-field-value
				value={props.value}
				aria-label={props.label}
				aria-haspopup="dialog"
				onClick={() => setOpen(true)}
			>
				<span>{props.value || props.placeholder}</span>
				<Search size={17} aria-hidden="true" />
			</button>
			{open && <SearchDialog {...props} close={() => setOpen(false)} />}
		</>
	);
}

function SearchDialog({
	label,
	itemName = "khách hàng",
	value,
	placeholder,
	search,
	onUseAddress,
	onClear,
	close,
}: Props & { close: () => void }) {
	const dialogRef = useRef<HTMLDialogElement>(null);
	const inputRef = useRef<HTMLInputElement>(null);
	const titleId = useId();
	const [query, setQuery] = useState(onUseAddress ? value : "");
	const text = query.trim();
	const results = search(onUseAddress && text === value.trim() ? "" : text);
	// Giữ bản nháp riêng để Hủy không làm mất km, nhà xe hay đơn MISA đang chọn.
	useLayoutEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;
		const view = window.visualViewport;
		const fitViewport = () => {
			if (!view) return;
			dialog.style.top = `${view.offsetTop}px`;
			dialog.style.height = `${view.height}px`;
		};
		dialog.showModal();
		fitViewport();
		inputRef.current?.focus({ preventScroll: true });
		inputRef.current?.select();
		view?.addEventListener("resize", fitViewport);
		view?.addEventListener("scroll", fitViewport);
		return () => {
			view?.removeEventListener("resize", fitViewport);
			view?.removeEventListener("scroll", fitViewport);
			dialog.close();
		};
	}, []);
	const pick = (option: SearchOption) => {
		option.select();
		close();
	};
	const accept = () => {
		if (onUseAddress && text) {
			if (text !== value.trim()) onUseAddress(text);
			close();
		} else if (text && results.length === 1) pick(results[0]);
		else inputRef.current?.blur();
	};
	return (
		<dialog
			className="mobile-search"
			ref={dialogRef}
			aria-labelledby={titleId}
			onCancel={close}
			onKeyDown={(event) => {
				// Tab và Escape thuộc hộp tìm kiếm, không chuyển tới phiếu bên dưới.
				event.stopPropagation();
				if (event.key === "Escape") {
					event.preventDefault();
					close();
				}
			}}
		>
			<div className="mobile-search-head">
				<button type="button" aria-label="Hủy tìm kiếm" onClick={close}>
					<ArrowLeft size={20} />
				</button>
				<strong id={titleId}>{label}</strong>
			</div>
			<div className="mobile-search-box" data-focus-frame>
				<Search size={18} aria-hidden="true" />
				<input
					ref={inputRef}
					type="search"
					aria-label={placeholder}
					placeholder={placeholder}
					value={query}
					autoComplete="off"
					autoCorrect="off"
					enterKeyHint={onUseAddress ? "done" : "search"}
					onChange={(event) => setQuery(event.target.value)}
					onKeyDown={(event) => {
						if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
						event.preventDefault();
						accept();
					}}
				/>
				{query && (
					<button
						type="button"
						aria-label="Xóa từ khóa"
						onMouseDown={(event) => event.preventDefault()}
						onClick={() => {
							setQuery("");
							inputRef.current?.focus();
						}}
					>
						<X size={18} />
					</button>
				)}
			</div>
			<div className="mobile-search-results" key={query}>
				{results.map((option) => (
					<button key={option.key} type="button" onClick={() => pick(option)}>
						<strong>{option.title}</strong>
						<span>{option.description}</span>
					</button>
				))}
				{!results.length && (
					<p role="status">
						Không tìm thấy {onUseAddress ? "địa điểm" : itemName} phù hợp.
					</p>
				)}
			</div>
			{onUseAddress && text ? (
				<div className="mobile-search-footer">
					<button className="button primary" type="button" onClick={accept}>
						{text === value.trim()
							? "Giữ địa chỉ hiện tại"
							: "Dùng địa chỉ đã nhập"}
					</button>
				</div>
			) : value && !text ? (
				<div className="mobile-search-footer">
					<button
						className="button secondary"
						type="button"
						onClick={() => {
							onClear();
							close();
						}}
					>
						{onUseAddress ? "Xóa địa điểm đã chọn" : `Bỏ chọn ${itemName}`}
					</button>
				</div>
			) : null}
		</dialog>
	);
}
