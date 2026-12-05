// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file caption-placement.ts
 * @input Lightbox caption flow & toggle place elements
 * @output `placeFitsBesideLastLine`, `wouldPlacePushBlock`
 * @position Internal layout helpers for `lightbox.svelte`, ported from Astryx's
 *   `Lightbox/Lightbox.tsx` (v0.7.17).
 */

import { isElement, isHTMLElement } from '../../utils/node-type.js';

const REPLACED_ELEMENTS = new Set([
	'img',
	'svg',
	'video',
	'canvas',
	'audio',
	'iframe',
	'embed',
	'object',
	'input',
	'select',
	'textarea',
	'button',
	'meter',
	'progress'
]);

interface LineBox {
	left: number;
	right: number;
	top: number;
	bottom: number;
	node: Node;
}

function lineHolder(node: Node, flow: HTMLElement, view: Window): Element {
	for (
		let element = node.parentElement;
		element != null && element !== flow;
		element = element.parentElement
	) {
		const { display } = view.getComputedStyle(element);
		if (!display.startsWith('inline') && display !== 'contents') {
			return element;
		}
	}
	return flow;
}

function inFlowWalker(flow: HTMLElement, view: Window): TreeWalker {
	const place = flow.firstElementChild;
	return flow.ownerDocument.createTreeWalker(flow, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
		acceptNode: (node) => {
			if (!isElement(node)) {
				return NodeFilter.FILTER_ACCEPT;
			}
			const { display, position } = view.getComputedStyle(node);
			return node === place || display === 'none' || /^(absolute|fixed)$/.test(position)
				? NodeFilter.FILTER_REJECT
				: NodeFilter.FILTER_ACCEPT;
		}
	});
}

function skipDescendants(walker: TreeWalker): void {
	let descendant = walker.lastChild();
	while (descendant != null) {
		descendant = walker.lastChild();
	}
}

function isOneBox(element: Element, view: Window): boolean {
	return (
		REPLACED_ELEMENTS.has(element.localName) ||
		view.getComputedStyle(element).display.startsWith('inline-')
	);
}

const NO_CONTENT = new Set(['', 'none', 'normal']);

function isInitial(value: string, initial: string): boolean {
	return value === '' || value === initial;
}

function isInPlace(style: CSSStyleDeclaration): boolean {
	const isOffset =
		style.position === 'sticky' ||
		(style.position === 'relative' &&
			[style.top, style.right, style.bottom, style.left].some(
				(inset) => inset !== 'auto' && parseFloat(inset) !== 0
			));
	return (
		!isOffset &&
		['transform', 'translate', 'rotate', 'scale', 'offset-path'].every((name) =>
			isInitial(style.getPropertyValue(name), 'none')
		)
	);
}

function hasDropCap(element: Element, view: Window): boolean {
	const letter = view.getComputedStyle(element, '::first-letter');
	return (
		!isInitial(letter.float, 'none') ||
		!isInitial(letter.getPropertyValue('initial-letter'), 'normal') ||
		!isInitial(letter.getPropertyValue('-webkit-initial-letter'), 'normal')
	);
}

function isPlainBlock(element: Element, style: CSSStyleDeclaration, view: Window): boolean {
	return (
		(style.display === 'block' || style.display === 'list-item') &&
		isInitial(style.overflowX, 'visible') &&
		isInitial(style.overflowY, 'visible') &&
		isInitial(style.columnCount, 'auto') &&
		isInitial(style.columnWidth, 'auto') &&
		isInitial(style.contain, 'none') &&
		isInitial(style.getPropertyValue('content-visibility'), 'visible') &&
		!hasDropCap(element, view)
	);
}

function generatedStyle(
	element: Element,
	pseudo: '::before' | '::after',
	view: Window
): CSSStyleDeclaration | null {
	const style = view.getComputedStyle(element, pseudo);
	return NO_CONTENT.has(style.content) ||
		style.display === 'none' ||
		/^(absolute|fixed)$/.test(style.position)
		? null
		: style;
}

function hasBlockGeneratedContent(element: Element, view: Window): boolean {
	if (
		REPLACED_ELEMENTS.has(element.localName) ||
		view.getComputedStyle(element).display.startsWith('inline')
	) {
		return false;
	}
	return (
		generatedStyle(element, '::before', view) != null ||
		generatedStyle(element, '::after', view) != null
	);
}

function hasMarker(element: Element, view: Window): boolean {
	const style = view.getComputedStyle(element);
	return (
		style.display.includes('list-item') &&
		(style.listStyleType !== 'none' ||
			style.listStyleImage !== 'none' ||
			!NO_CONTENT.has(view.getComputedStyle(element, '::marker').content))
	);
}

export function placeFitsBesideLastLine(flow: HTMLElement, line: number): boolean | null {
	const place = flow.firstElementChild;
	const doc = flow.ownerDocument;
	const view = doc.defaultView ?? window;
	if (!isHTMLElement(place)) {
		return true;
	}
	const placeStyle = view.getComputedStyle(place);
	if (placeStyle.display === 'none') {
		return true;
	}
	const range = doc.createRange();
	if (typeof range.getClientRects !== 'function') {
		return true;
	}
	if (
		!isInitial(view.getComputedStyle(flow).writingMode, 'horizontal-tb') ||
		hasDropCap(flow, view)
	) {
		return null;
	}
	const lineBoxes: LineBox[] = [];
	const inlineBoxes: LineBox[] = [];
	const keep = (
		boxes: LineBox[],
		rects: DOMRectList,
		node: Node,
		margins?: CSSStyleDeclaration
	): LineBox[] => {
		const isRtl = margins?.direction === 'rtl';
		const marginLeft = margins == null ? 0 : parseFloat(margins.marginLeft);
		const marginRight = margins == null ? 0 : parseFloat(margins.marginRight);
		const list = Array.from(rects);
		const kept: LineBox[] = [];
		list.forEach(({ left, right, top, bottom, width, height }, index) => {
			if (width <= 0 || height <= 0) {
				return;
			}
			const isFirst = index === 0;
			const isLast = index === list.length - 1;
			kept.push({
				left: (isRtl ? isLast : isFirst) ? left - marginLeft : left,
				right: (isRtl ? isFirst : isLast) ? right + marginRight : right,
				top,
				bottom,
				node
			});
		});
		boxes.push(...kept);
		return kept;
	};
	const walker = inFlowWalker(flow, view);
	for (let node = walker.nextNode(); node != null; node = walker.nextNode()) {
		if (!isElement(node)) {
			range.selectNodeContents(node);
			keep(lineBoxes, range.getClientRects(), node);
			continue;
		}
		const style = view.getComputedStyle(node);
		if (
			!isInitial(style.float, 'none') ||
			!isInitial(style.writingMode, 'horizontal-tb') ||
			!isInPlace(style)
		) {
			return null;
		}
		const margins = style.display.startsWith('inline') ? style : undefined;
		if (isOneBox(node, view)) {
			const rects = node.getClientRects();
			if (Array.from(rects).some((rect) => rect.width > 0 && rect.height <= 0)) {
				return null;
			}
			keep(lineBoxes, rects, node, margins);
			skipDescendants(walker);
			continue;
		}
		const before = generatedStyle(node, '::before', view);
		const after = generatedStyle(node, '::after', view);
		const generated = [before, after].filter((item): item is CSSStyleDeclaration => item != null);
		if (
			generated.length > 0 &&
			(style.display === 'contents' ||
				generated.some(
					(item) =>
						item.float !== 'none' ||
						(style.display === 'inline' && !item.display.startsWith('inline'))
				))
		) {
			return null;
		}
		if (style.display === 'contents') {
			continue;
		}
		if (style.display !== 'inline') {
			if (!isPlainBlock(node, style, view)) {
				return null;
			}
			continue;
		}
		const boxes = keep(inlineBoxes, node.getClientRects(), node, margins);
		const content = (box: LineBox): LineBox => ({
			...box,
			top: box.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop),
			bottom: box.bottom - parseFloat(style.borderBottomWidth) - parseFloat(style.paddingBottom)
		});
		const first = boxes[0];
		const last = boxes[boxes.length - 1];
		if (before != null && first != null) {
			lineBoxes.push(content(first));
		}
		if (after != null && last != null) {
			lineBoxes.push(content(last));
		}
	}
	if (lineBoxes.length === 0) {
		return true;
	}
	const lowest = lineBoxes.reduce((a, b) => (b.bottom > a.bottom ? b : a));
	const flowBox = flow.getBoundingClientRect();
	if (Math.round(flowBox.height / line) > Math.round((lowest.bottom - flowBox.top) / line)) {
		return null;
	}
	const boxes = [...lineBoxes, ...inlineBoxes];
	const isFirstLineOf = (element: Element) =>
		!boxes.some((box) => element.contains(box.node) && (box.top + box.bottom) / 2 <= lowest.top);
	for (
		let element = lowest.node.parentElement;
		element != null && element !== flow;
		element = element.parentElement
	) {
		if (
			hasBlockGeneratedContent(element, view) ||
			(hasMarker(element, view) &&
				view.getComputedStyle(element).listStylePosition === 'inside' &&
				isFirstLineOf(element))
		) {
			return null;
		}
	}
	walker.currentNode = lowest.node;
	if (isElement(lowest.node) && isOneBox(lowest.node, view)) {
		skipDescendants(walker);
	}
	for (let node = walker.nextNode(); node != null; node = walker.nextNode()) {
		if (!isElement(node)) {
			continue;
		}
		if (isOneBox(node, view)) {
			skipDescendants(walker);
		} else if (hasBlockGeneratedContent(node, view) || hasMarker(node, view)) {
			return null;
		}
	}
	const holder = lineHolder(lowest.node, flow, view);
	const holderStyle = view.getComputedStyle(holder);
	const indent = holderStyle.textIndent;
	if (indent !== '0px' && (/hanging|each-line/.test(indent) || isFirstLineOf(holder))) {
		return null;
	}
	if (holderStyle.textAlignLast === 'justify') {
		return null;
	}
	const lastLine = boxes.filter((box) => (box.top + box.bottom) / 2 > lowest.top);
	const holderBox = holder.getBoundingClientRect();
	const contentLeft =
		holderBox.left + parseFloat(holderStyle.borderLeftWidth) + parseFloat(holderStyle.paddingLeft);
	const contentRight =
		holderBox.right -
		parseFloat(holderStyle.borderRightWidth) -
		parseFloat(holderStyle.paddingRight);
	const placeBox = place.getBoundingClientRect();
	const placeLeft = placeBox.left - parseFloat(placeStyle.marginLeft);
	const placeRight = placeBox.right + parseFloat(placeStyle.marginRight);
	const isPlaceAtRight = placeLeft + placeRight > flowBox.left + flowBox.right;
	const room = isPlaceAtRight
		? Math.min(contentRight, placeLeft) - contentLeft
		: contentRight - Math.max(contentLeft, placeRight);
	const width =
		Math.max(...lastLine.map((box) => box.right)) - Math.min(...lastLine.map((box) => box.left));
	return width <= room;
}

const REPLACED_ELEMENT = /^(?:img|video|canvas|svg|iframe|embed|object|picture)$/;

function isUnnarrowableBlock(element: Element, view: Window): boolean {
	if (!REPLACED_ELEMENT.test(element.localName)) {
		return false;
	}
	const style = view.getComputedStyle(element);
	return (
		!/^(?:inline|contents|none)/.test(style.display) &&
		style.position !== 'absolute' &&
		style.position !== 'fixed' &&
		style.float === 'none'
	);
}

export function wouldPlacePushBlock(
	flow: HTMLElement,
	place: HTMLElement,
	view: Window,
	room: number,
	placeBottom: number,
	line: number
): boolean {
	for (const element of Array.from(flow.querySelectorAll('*'))) {
		if (element === place || !isUnnarrowableBlock(element, view)) {
			continue;
		}
		const box = element.getBoundingClientRect();
		if (box.width > room + 0.5 && placeBottom - box.top > line / 2) {
			return true;
		}
	}
	return false;
}
