export function downloadBlob(fileName: string, blob: Blob) {
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = fileName;
	document.body.append(link);
	link.click();
	link.remove();
	// Giữ URL đủ lâu để trình duyệt bắt đầu tải cả các tệp sao lưu lớn.
	window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
