import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

const icons = {
	error: CircleAlert,
	success: CircleCheck,
	warning: TriangleAlert,
	info: Info,
};

export type AlertTone = keyof typeof icons;

interface AlertProps {
	tone: AlertTone;
	children: ReactNode;
	action?: ReactNode;
}

/** Thông báo dùng chung trong trang, biểu mẫu và hộp thoại. */
export function Alert({ tone, children, action }: AlertProps) {
	const Icon = icons[tone];
	return (
		<div className={`form-alert is-${tone}`}>
			<Icon aria-hidden="true" />
			<span className="form-alert-message">{children}</span>
			{action}
		</div>
	);
}
