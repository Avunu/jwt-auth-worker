/** Colour of buttons at a site that names none. */
const DEFAULT_ACCENT = "#2563eb";

/**
 * Escapes a text for use in HTML content and quoted attributes.
 *
 * @param text - The text.
 * @returns The text, safe to insert.
 */
function escapeHtml(text: string): string {
	return text
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

export { DEFAULT_ACCENT, escapeHtml };
