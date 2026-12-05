// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file layer-slide-rules.ts
 * @input A layer's placement and alignment
 * @output The `@position-try` rules for its slide options and their names, and
 *   the beside and fit options of a layer that must never settle over its
 *   anchor
 * @position Layer runtime geometry; the slide of spec:AST-059 FR4
 *
 * Ported from Astryx's `Layer/layerSlideRules.ts`.
 */

import type { LayerPlacement } from './use-layer.svelte.js';
import { layerViewportInset } from './layer-viewport-inset.stylex.js';

/** The custom property a layer writes its anchor clearance to. */
export const LAYER_CLEARANCE_PROPERTY = '--_astryx-layer-clearance';

/**
 * The custom property a layer writes its software-keyboard lift to. Every
 * block-start inset subtracts it and every block-end inset adds it, so the
 * lift moves the layer toward the block-start in every declared option.
 */
export const LAYER_LIFT_PROPERTY = '--_astryx-layer-lift';

type Side = 'same' | 'opposite';

export function slideRuleName(placement: LayerPlacement, side: Side): string {
	return `--astryx-layer-slide-${placement}-${side}`;
}

const CLEARANCE = `var(${LAYER_CLEARANCE_PROPERTY}, 0px)`;
const LIFT = `var(${LAYER_LIFT_PROPERTY}, 0px)`;

/** Two declarations: the `env()`-less fallback first, then the full value. */
function pair(property: string, fallback: string, value: string): string {
	return `${property}:${fallback};${property}:${value};`;
}

function blockGutter(property: string): string {
	return pair(property, layerViewportInset.gutterBlockFallback, layerViewportInset.gutterBlock);
}

function inlineGutter(property: string): string {
	return pair(property, layerViewportInset.gutterInlineFallback, layerViewportInset.gutterInline);
}

const OPPOSITE: Record<LayerPlacement, LayerPlacement> = {
	above: 'below',
	below: 'above',
	start: 'end',
	end: 'start'
};

/**
 * The placement axis of a layer resting on `placement`'s side: the inset on
 * the anchor side meets the anchor's far edge, the other inset meets the
 * viewport edge, and the box aligns toward the anchor. The anchor clearance
 * is the margin on the anchor side and the gutter the margin on the far side.
 */
function placementGeometry(placement: LayerPlacement): string {
	switch (placement) {
		case 'above':
			return `inset-block-end:calc(anchor(outside) + ${LIFT});inset-block-start:calc(0px - ${LIFT});align-self:self-end;margin-block-end:${CLEARANCE};${blockGutter('margin-block-start')}`;
		case 'below':
			return `inset-block-start:calc(anchor(outside) - ${LIFT});inset-block-end:${LIFT};align-self:self-start;margin-block-start:${CLEARANCE};${blockGutter('margin-block-end')}`;
		case 'start':
			return `inset-inline-end:anchor(outside);inset-inline-start:0;justify-self:self-end;margin-inline-end:${CLEARANCE};${inlineGutter('margin-inline-start')}`;
		case 'end':
			return `inset-inline-start:anchor(outside);inset-inline-end:0;justify-self:self-start;margin-inline-start:${CLEARANCE};${inlineGutter('margin-inline-end')}`;
	}
}

/**
 * The alignment axis spanning the whole viewport: both insets meet the
 * viewport edges, the gutter is the margin on both edges, and the box centres
 * on the anchor. `anchor-center` shifts the box the least distance that keeps
 * its margin box inside the viewport.
 */
function spanGeometry(placement: LayerPlacement): string {
	return placement === 'above' || placement === 'below'
		? `inset-inline-start:0;inset-inline-end:0;justify-self:anchor-center;${inlineGutter('margin-inline-start')}${inlineGutter('margin-inline-end')}`
		: `inset-block-start:calc(0px - ${LIFT});inset-block-end:${LIFT};align-self:anchor-center;${blockGutter('margin-block-start')}${blockGutter('margin-block-end')}`;
}

function rule(placement: LayerPlacement, side: Side): string {
	const landing = side === 'same' ? placement : OPPOSITE[placement];
	return `@position-try ${slideRuleName(placement, side)}{${placementGeometry(landing)}${spanGeometry(landing)}}`;
}

const PLACEMENTS: ReadonlyArray<LayerPlacement> = ['above', 'below', 'start', 'end'];

/**
 * The placement-axis alignment of a layer that keeps its anchor clear, on
 * `side` of its anchor: `unsafe`, toward the anchor, so a box that runs out of
 * room overflows away from the anchor rather than being shifted onto it.
 * `flip-block` swaps it with the side.
 */
export function anchorClearAlignment(side: LayerPlacement): string {
	return side === 'above' || side === 'start' ? 'unsafe self-end' : 'unsafe self-start';
}

/** The name of the `beside` option that lands on `side`, across the block axis. */
export function besideRuleName(side: 'start' | 'end'): string {
	return `--astryx-layer-beside-${side}`;
}

/**
 * The name of the `fit` option that lands on `side` sized to the room there,
 * which fits only while that side holds at least half of the room the trigger
 * leaves on the block axis.
 */
export function fitRuleName(side: 'above' | 'below'): string {
	return `--astryx-layer-fit-${side}`;
}

function besideRule(side: 'start' | 'end'): string {
	return `@position-try ${besideRuleName(side)}{${placementGeometry(side)}${spanGeometry(side)}inline-size:max-content;justify-self:${anchorClearAlignment(side)};}`;
}

function halfRoom(viewport: string, gutter: string): string {
	return `calc((${viewport} - anchor-size(block)) / 2 - ${CLEARANCE} - ${gutter} - 1px)`;
}

function fitRule(side: 'above' | 'below'): string {
	const minBlockSize = pair(
		'min-block-size',
		halfRoom('100vh', layerViewportInset.gutterBlockFallback),
		halfRoom('100dvb', layerViewportInset.gutterBlock)
	);
	return `@position-try ${fitRuleName(side)}{${placementGeometry(side)}${spanGeometry(side)}block-size:-webkit-fill-available;block-size:stretch;${minBlockSize}align-self:${anchorClearAlignment(side)};}`;
}

/**
 * The one combined fallback list of an above or below layer that must never
 * settle over its anchor (FR4).
 */
export function getAnchorClearFallbacks(placement: LayerPlacement): string {
	if (placement !== 'above' && placement !== 'below') {
		return '';
	}
	const opposite = placement === 'above' ? 'below' : 'above';
	return `flip-block, ${besideRuleName('end')}, ${besideRuleName('start')}, ${fitRuleName(placement)}, ${fitRuleName(opposite)}`;
}

/** Every slide rule, for every placement, and the beside and fit rules. */
export function slideRulesCss(): string {
	return [
		...PLACEMENTS.flatMap((placement) => [rule(placement, 'same'), rule(placement, 'opposite')]),
		besideRule('end'),
		besideRule('start'),
		fitRule('above'),
		fitRule('below')
	].join('');
}

export const SLIDE_RULES_ID = 'astryx-layer-slide-rules';

/**
 * Install the slide rules in a document once. Idempotent; a second layer, or
 * a layer in another document (an iframe), finds or adds its own sheet.
 */
export function ensureSlideRules(doc: Document): void {
	if (doc.getElementById(SLIDE_RULES_ID)) {
		return;
	}
	const style = doc.createElement('style');
	style.id = SLIDE_RULES_ID;
	style.textContent = slideRulesCss();
	doc.head.appendChild(style);
}
