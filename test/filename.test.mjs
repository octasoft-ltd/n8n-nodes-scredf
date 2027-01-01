import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { Scredf } = require('../dist/nodes/Scredf/Scredf.node.js');

async function render(resource, filename, disposition, returnAs = 'binary') {
	const params = {
		resource,
		operation: 'fromHtml',
		returnAs,
		html: '<h1>Dispatch</h1>',
		pdfOptions: { filename },
		screenshotOptions: { filename, format: 'jpeg' },
		binaryPropertyName: 'receipt',
	};
	let request;
	const ctx = {
		getInputData: () => [{ json: {} }],
		getNodeParameter: (key, _index, fallback) => params[key] ?? fallback,
		getCredentials: async () => ({ baseUrl: 'https://api.scredf.com' }),
		getNode: () => ({ name: 'ScreDF' }),
		continueOnFail: () => false,
		helpers: {
			async httpRequestWithAuthentication(_type, options) {
				request = options;
				if (returnAs === 'url') return { id: 'f_sample', url: 'https://example.test/file' };
				return { body: Buffer.from('fixture'), headers: { 'content-disposition': disposition } };
			},
			async prepareBinaryData(bytes, fileName, mimeType) {
				return { fileName, mimeType, data: bytes.toString('base64') };
			},
		},
	};
	const [[output]] = await new Scredf().execute.call(ctx);
	return { output, request };
}

for (const [resource, extension, fallback] of [
	['pdf', 'pdf', 'document.pdf'],
	['screenshot', 'jpg', 'screenshot.jpg'],
]) {
	test(
		resource + ' uses the safe name returned by ScreDF for binary data and metadata',
		async () => {
			const field = new Scredf().description.properties.find(
				(p) => p.name === resource + 'Options',
			);
			assert.ok(field.options.some((p) => p.name === 'filename' && p.default === ''));
			const requested = 'Reçu 102.docx';
			const expected = 'Recu 102.' + extension;
			const { request, output } = await render(
				resource,
				requested,
				'attachment; filename="' + expected + '"',
			);
			assert.equal(request.body.options.filename, requested);
			assert.equal(output.binary.receipt.fileName, expected);
			assert.equal(output.json.fileName, expected);
			assert.deepEqual(output.pairedItem, { item: 0 });
			const link = await render(resource, requested, undefined, 'url');
			assert.equal(link.request.body.options.filename, requested);
			assert.equal(link.request.body.options.return, 'url');
			assert.deepEqual(link.output.json, { id: 'f_sample', url: 'https://example.test/file' });
		},
	);

	test(
		resource + ' preserves old defaults and ignores unsafe or unrelated download names',
		async () => {
			for (const filename of [undefined, '', '   ', null, 'sd_' + 'x'.repeat(32)]) {
				const { request, output } = await render(
					resource,
					filename,
					'attachment; filename="Other.' + extension + '"',
				);
				assert.equal(Object.hasOwn(request.body.options, 'filename'), false);
				assert.equal(output.binary.receipt.fileName, fallback);
				assert.equal(output.json.fileName, fallback);
			}
			for (const value of [
				undefined,
				['name'],
				'inline',
				'attachment; filename="wrong.exe"',
				...[
					'../private',
					'C:\\private',
					'NUL',
					'name\nother',
					'a".zip',
					'sd_' + 'x'.repeat(32),
					'a'.repeat(130),
				].map((n) => 'attachment; filename="' + n + '.' + extension + '"'),
			]) {
				const { output } = await render(resource, 'Requested', value);
				assert.equal(output.binary.receipt.fileName, fallback);
				assert.equal(output.json.fileName, fallback);
			}
		},
	);
}
