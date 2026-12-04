import { describe, expect, it, vi } from 'vitest';
import { App } from 'obsidian-test-mocks/obsidian';
import { buildIndex, DEFAULT_PROFILE, maskUrls, reportText, resolve, targetText } from '../src/indexer';
import { renderReferences } from '../src/render';
import PandocCrossrefPreviewPlugin from '../src/main';
import manifest from '../manifest.json';

describe('Defensive edge cases', () => {
	it('handles UTF-8 BOM before YAML frontmatter and targets', () => {
		const note = '\uFEFF---\ntitle: "@fig:ignored"\n---\n![A](a.png){#fig:a}\n\nSee @fig:a.';
		const idx = buildIndex(note);
		expect(idx.targets).toEqual([{ id: 'fig:a', kind: 'fig', number: 1, line: 4 }]);
		expect(idx.references).toHaveLength(1);
		expect(idx.diagnostics).toEqual([]);

		const firstLineTarget = '\uFEFF![A](a.png){#fig:first}\n\nSee @fig:first.';
		expect(buildIndex(firstLineTarget).targets).toEqual([{ id: 'fig:first', kind: 'fig', number: 1, line: 1 }]);
	});

	it('normalizes CRLF and bare CR line endings', () => {
		const crlf = '![A](a.png){#fig:a}\r\n\r\n$$\r\nx = 1\r\n$$\r\n{#eq:one}\r\n\r\nSee @fig:a and @eq:one.';
		const cr = crlf.replace(/\r\n/g, '\r');
		expect(buildIndex(crlf).targets).toEqual([
			{ id: 'fig:a', kind: 'fig', number: 1, line: 1 },
			{ id: 'eq:one', kind: 'eq', number: 1, line: 3 },
		]);
		expect(buildIndex(cr).targets).toEqual(buildIndex(crlf).targets);
	});

	it('guards null, empty, and NaN inputs in indexer helpers', () => {
		expect(buildIndex('')).toEqual({ targets: [], references: [], diagnostics: [] });
		expect(buildIndex(null as never)).toEqual({ targets: [], references: [], diagnostics: [] });
		expect(maskUrls(null as never)).toBe('');
		const idx = buildIndex('![A](a.png){#fig:a}', { figurePrefix: '   ', equationPrefix: '', figureStart: Number.NaN, equationStart: -5 });
		expect(idx.targets[0]?.number).toBe(1);
		expect(targetText(idx.targets[0]!, { figurePrefix: '   ', equationPrefix: '', figureStart: 1, equationStart: 1 })).toBe('Figure 1');
		expect(resolve(idx, '')).toBeNull();
		expect(resolve(null as never, 'fig:a')).toBeNull();
	});

	it('normalizes Windows backslashes in reportText', () => {
		const idx = buildIndex('![A](a.png){#fig:a}');
		expect(reportText('folder\\sub\\Draft.md', idx, DEFAULT_PROFILE)).toContain('Note: folder/sub/Draft.md');
	});

	it('guards invalid line ranges and empty sections in renderReferences', () => {
		const idx = buildIndex('![A](a.png){#fig:a}\n\nSee @fig:a.');
		const el = document.createElement('p');
		el.textContent = 'See @fig:a.';
		expect(renderReferences(el, idx, DEFAULT_PROFILE, Number.NaN, 3, () => undefined)).toBe(0);
		expect(renderReferences(el, idx, DEFAULT_PROFILE, 5, 1, () => undefined)).toBe(0);
		expect(renderReferences(el, idx, DEFAULT_PROFILE, 1, 1, () => undefined)).toBe(0);
		expect(el.textContent).toBe('See @fig:a.');
	});

	it('guards lifecycle calls after onunload', async () => {
		const app = App.createConfigured__({ files: { 'Draft.md': '![A](a.png){#fig:a}\n\nSee @fig:a.' } });
		const plugin = new PandocCrossrefPreviewPlugin(app as never, manifest as never);
		const readSpy = vi.spyOn(app.vault, 'read');
		plugin.onunload();
		await plugin.showReport();
		expect(await plugin.saveReport()).toBeNull();
		await plugin.openTarget('Draft.md', { id: 'fig:a', kind: 'fig', number: 1, line: 1 });
		expect(readSpy).not.toHaveBeenCalled();
	});
});
