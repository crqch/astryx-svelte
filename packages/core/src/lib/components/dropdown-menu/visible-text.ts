/** Text an assistive technology reads from `element`, `aria-hidden` left out. */
export function visibleText(element: Element): string {
	const copy = element.cloneNode(true) as Element;
	for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) {
		hidden.remove();
	}
	// An icon-only control is named by its image's alt, an inner aria-label, or
	// an svg title rather than by text, so those count as its contents too.
	for (const named of copy.querySelectorAll('img[alt], [aria-label]')) {
		const name = named.getAttribute(named.tagName === 'IMG' ? 'alt' : 'aria-label') ?? '';
		named.replaceWith(copy.ownerDocument.createTextNode(` ${name} `));
	}
	for (const svg of copy.querySelectorAll('svg')) {
		const title = svg.querySelector('title')?.textContent ?? '';
		svg.replaceWith(copy.ownerDocument.createTextNode(` ${title} `));
	}
	return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
}
