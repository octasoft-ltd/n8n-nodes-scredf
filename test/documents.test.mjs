import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { Scredf } = require('../dist/nodes/Scredf/Scredf.node.js');

test('adds document workflows and preserves the published node identity and default', () => {
	const { description } = new Scredf();
	assert.equal(description.name, 'scredf');
	assert.equal(description.version, 1);
	const resource = description.properties.find((p) => p.name === 'resource');
	assert.equal(resource.default, 'pdf');
	assert.deepEqual(resource.options.map((option) => option.value).sort(), [
		'document',
		'pdf',
		'screenshot',
	]);
});

const base = 'https://api.scredf.com';
const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const xlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const pdf = 'application/pdf';
const PRIVATE = 'private-phrase-test-only';
const inputUrl = 'https://files.example.com/test.pdf';
const file = { url: inputUrl };
const binary = { base64: Buffer.from('pdf-0-main').toString('base64') };
const encoded = (data) => Buffer.from(data).toString('base64');
function link(i = 1, contentType = pdf) {
	const id = 'file_' + String(i).padStart(64, '0');
	return {
		id,
		url: base + '/v1/files/' + id + '?token=temporary-' + i,
		contentType,
		expiresAt: '2027-02-01T00:00:00.000Z',
		expiresIn: 3600,
	};
}

function harness(
	params,
	{ count = 1, reply, download, keepGoing = false, origin = base, read, revoke } = {},
) {
	const auth = [],
		publicGets = [],
		buffers = [],
		calls = [];
	const input = Array.from({ length: count }, (_, i) => ({ json: { i } }));
	const ctx = {
		getCredentials: async (name) => {
			assert.equal(name, 'scredfApi');
			return { apiKey: PRIVATE, baseUrl: origin + '/' };
		},
		getInputData: () => input,
		getNode: () => ({
			name: 'ScreDF',
			type: 'scredf',
			typeVersion: 1,
			position: [0, 0],
			parameters: { password: PRIVATE },
		}),
		getNodeParameter: (name, index, fallback) => {
			const values = {
				resource: 'document',
				returnAs: 'binary',
				binaryPropertyName: 'result',
				fileSource: 'binary',
				inputBinaryField: 'main',
				...params,
			};
			return typeof values[name] === 'function' ? values[name](index) : (values[name] ?? fallback);
		},
		continueOnFail: () => keepGoing,
		helpers: {
			async httpRequestWithAuthentication(name, options) {
				assert.equal(name, 'scredfApi');
				auth.push(options);
				calls.push(options.url);
				if (options.url.endsWith('/revoke')) return revoke?.(options);
				if (reply) return reply(options);
				return {
					statusCode: 200,
					headers: { 'content-type': pdf },
					body: Buffer.from('%PDF-document'),
				};
			},
			async httpRequest(options) {
				publicGets.push(options);
				calls.push(options.url);
				if (download) return download(options);
				return {
					statusCode: 200,
					headers: { 'content-type': pdf },
					body: Buffer.from('%PDF-part'),
				};
			},
			async getBinaryDataBuffer(index, name) {
				if (read) return read(index, name);
				return Buffer.from('pdf-' + index + '-' + name);
			},
			async prepareBinaryData(data, fileName, mimeType) {
				buffers.push(data);
				return { data: data.toString('base64'), fileName, mimeType };
			},
		},
	};
	return {
		auth,
		publicGets,
		buffers,
		calls,
		ctx,
		run: async () => (await new Scredf().execute.call(ctx))[0],
	};
}

test('all password fields use the password control and the original binary choice is shared', () => {
	const { properties } = new Scredf().description;
	const flattened = (list) =>
		list.flatMap((entry) => [entry, ...flattened(entry.values ?? entry.options ?? [])]);
	const passwords = flattened(properties).filter((field) => /password/i.test(field.name));
	assert.ok(passwords.length >= 4);
	for (const property of passwords) assert.equal(property.typeOptions.password, true);
	assert.equal(properties.filter((p) => p.name === 'returnAs').length, 1);
	assert.equal(properties.find((p) => p.name === 'returnAs').default, 'binary');
});

test('merges binary fields and public files in order, with per-file password and page ranges', async () => {
	const h = harness({
		operation: 'merge',
		mergeMode: 'fields',
		mergeFiles: {
			files: [
				{ source: 'binary', inputBinaryField: 'main', pdfPassword: PRIVATE, pages: '1-2' },
				{ source: 'url', inputUrl, pages: '3-' },
				{ source: 'binary', inputBinaryField: 'back' },
			],
		},
	});
	const [item] = await h.run();
	assert.equal(h.auth.length, 1);
	const [{ url, method, body, disableFollowRedirect }] = h.auth;
	assert.equal(url, base + '/v1/pdf/merge');
	assert.equal(method, 'POST');
	assert.equal(disableFollowRedirect, true);
	assert.deepEqual(body, {
		files: [
			{ ...binary, password: PRIVATE, pages: '1-2' },
			{ ...file, pages: '3-' },
			{ base64: encoded('pdf-0-back') },
		],
		options: { return: 'binary' },
	});
	assert.equal(h.publicGets.length, 0);
	assert.deepEqual(item.json, { contentType: pdf, fileName: 'merged.pdf' });
	assert.equal(item.binary.result.fileName, 'merged.pdf');
	assert.deepEqual(item.pairedItem, { item: 0 });
	assert.ok(!JSON.stringify(item).includes(PRIVATE));
});

test('one merge for all incoming items preserves n8n item links and order', async () => {
	const h = harness(
		{
			operation: 'merge',
			mergeMode: 'items',
			pages: (i) => (i ? '3' : '1'),
			pdfPassword: (i) => (i ? '' : PRIVATE),
			returnAs: 'url',
		},
		{ count: 2, reply: () => link() },
	);
	const out = await h.run();
	assert.equal(h.auth.length, 1);
	assert.deepEqual(h.auth[0].body, {
		files: [
			{ ...binary, pages: '1', password: PRIVATE },
			{ base64: encoded('pdf-1-main'), pages: '3' },
		],
		options: { return: 'url' },
	});
	assert.deepEqual(out, [{ json: link(), pairedItem: [{ item: 0 }, { item: 1 }] }]);
});

const actions = [
	[
		'fillForm',
		'fill-form',
		{ fields: '{"name":"Ann","agree":true}', flatten: true },
		{ fields: { name: 'Ann', agree: true }, flatten: true },
		'filled.pdf',
	],
	[
		'watermark',
		'watermark',
		{
			watermarkType: 'text',
			text: 'Draft',
			markOptions: { opacity: 0, rotation: 20, colour: '#445566', pages: '2-' },
		},
		{ text: 'Draft', opacity: 0, rotation: 20, colour: '#445566', pages: '2-' },
		'watermarked.pdf',
	],
	[
		'watermark',
		'watermark',
		{ watermarkType: 'binary', imageField: 'logo', markOptions: { position: 'tiled' } },
		{ image: { base64: encoded('pdf-0-logo') }, position: 'tiled' },
		'watermarked.pdf',
	],
	[
		'watermark',
		'watermark',
		{ watermarkType: 'url', imageUrl: 'https://files.example.com/logo.png' },
		{ image: { url: 'https://files.example.com/logo.png' } },
		'watermarked.pdf',
	],
	[
		'pageNumbers',
		'page-numbers',
		{ numberOptions: { skip: '1', start: 0, format: '{page}', size: 10, margin: 0 } },
		{ skip: '1', start: 0, format: '{page}', size: 10, margin: 0 },
		'numbered.pdf',
	],
	[
		'protect',
		'protect',
		{
			userPassword: PRIVATE,
			ownerPassword: 'owner-' + PRIVATE,
			permissions: { copying: false, printing: true },
		},
		{
			userPassword: PRIVATE,
			ownerPassword: 'owner-' + PRIVATE,
			permissions: { copying: false, printing: true },
		},
		'protected.pdf',
	],
];
for (const [operation, path, settings, body, fileName] of actions) {
	for (const returnAs of ['binary', 'url']) {
		test(operation + ' ' + (settings.watermarkType ?? '') + ' returns ' + returnAs, async () => {
			const h = harness(
				{ operation, ...settings, pdfPassword: PRIVATE, returnAs, fileSource: 'url', inputUrl },
				{
					reply: () =>
						returnAs === 'url'
							? link()
							: {
									statusCode: 200,
									headers: { 'content-type': pdf },
									body: Buffer.from('%PDF-test'),
								},
				},
			);
			const [item] = await h.run();
			assert.equal(h.auth[0].url, base + '/v1/pdf/' + path);
			assert.deepEqual(h.auth[0].body, {
				file: { ...file, password: PRIVATE },
				...body,
				options: { return: returnAs },
			});
			assert.equal(h.auth[0].disableFollowRedirect, true);
			assert.equal(h.publicGets.length, 0);
			assert.deepEqual(item.json, returnAs === 'url' ? link() : { fileName, contentType: pdf });
			if (returnAs === 'binary') assert.equal(item.binary.result.data, encoded('%PDF-test'));
			assert.ok(!JSON.stringify(item).includes(PRIVATE));
		});
	}
}

for (const [operation, kind, mime, method] of [
	['fillWord', 'docx', docx, 'getDocxTemplates'],
	['fillExcel', 'xlsx', xlsx, 'getXlsxTemplates'],
]) {
	const id = 'tpl_' + kind + '_' + 'a'.repeat(24);
	test(kind + ' loads only this kind of saved template with picker metadata', async () => {
		const h = harness(
			{},
			{
				reply: () => ({
					templates: [
						{ id, name: 'Invoice' },
						{ id: 'receipt', name: 'Old builtin' },
					],
				}),
			},
		);
		assert.deepEqual(await new Scredf().methods.loadOptions[method].call(h.ctx), [
			{ name: 'Invoice', value: id },
		]);
		assert.equal(h.auth[0].url, base + '/v1/templates?kind=' + kind + '&view=picker');
		assert.equal(h.auth[0].method, 'GET');
		assert.equal(h.auth[0].disableFollowRedirect, true);
	});
	for (const fileSource of ['binary', 'url', 'saved']) {
		test(
			kind + ' uses ' + fileSource + ' and omits data for an explicit saved sample',
			async () => {
				const data = { customer: { name: 'Ann' }, lines: [{ qty: 3 }] };
				const saved = fileSource === 'saved';
				const returnAs = fileSource === 'url' ? 'url' : 'binary';
				const h = harness(
					{
						operation,
						fileSource,
						officeTemplate: id,
						inputUrl,
						useSample: saved,
						officeData: data,
						returnAs,
					},
					{
						reply: () =>
							returnAs === 'url'
								? link(2, mime)
								: {
										statusCode: 200,
										headers: { 'content-type': mime },
										body: Buffer.from('PK\x03\x04contents'),
									},
					},
				);
				const [item] = await h.run();
				assert.equal(h.auth[0].url, base + '/v1/' + kind + '/render');
				assert.deepEqual(h.auth[0].body, {
					template: saved ? id : fileSource === 'url' ? file : binary,
					...(saved ? {} : { data }),
					options: { return: returnAs },
				});
				assert.equal(item.json.contentType, mime);
				if (returnAs === 'binary') assert.equal(item.binary.result.fileName, 'filled.' + kind);
			},
		);
	}
	test(kind + ' allows replacing saved sample data and restricts the template kind', async () => {
		const h = harness(
			{
				operation,
				fileSource: 'saved',
				officeTemplate: id,
				officeData: '{"qty":5}',
				returnAs: 'url',
			},
			{ reply: () => link(1, mime) },
		);
		await h.run();
		assert.deepEqual(h.auth[0].body.data, { qty: 5 });
		const bad = harness({
			operation,
			fileSource: 'saved',
			officeTemplate: id.replace(kind, kind === 'docx' ? 'xlsx' : 'docx'),
		});
		await assert.rejects(bad.run(), /template/i);
		assert.equal(bad.auth.length, 0);
	});
}

const files = [1, 2].map((i) => ({ ...link(i), pages: i }));
const split = { operation: 'split', splitBy: 'ranges', ranges: '1\n2-3' };
test('split returns one paired URL item per part, in order, without a second request', async () => {
	const h = harness({ ...split, returnAs: 'url' }, { reply: () => ({ files }) });
	const out = await h.run();
	assert.deepEqual(h.auth[0].body, {
		file: binary,
		ranges: ['1', '2-3'],
		options: { return: 'url' },
	});
	assert.equal(h.auth[0].url, base + '/v1/pdf/split');
	assert.equal(h.calls.length, 1);
	assert.deepEqual(
		out,
		files.map((f, i) => ({ json: { ...f, part: i + 1 }, pairedItem: { item: 0 } })),
	);
});
test('binary split downloads each part without the credential and revokes all links', async () => {
	const h = harness(
		{ operation: 'split', splitBy: 'every', every: 2 },
		{ reply: () => ({ files }) },
	);
	const items = await h.run();
	assert.deepEqual(h.auth[0].body, { file: binary, every: 2, options: { return: 'url' } });
	assert.equal(h.auth.length, 3);
	assert.equal(h.publicGets.length, 2);
	for (const [i, part] of files.entries()) {
		assert.equal(h.publicGets[i].url, part.url);
		assert.equal(h.publicGets[i].disableFollowRedirect, true);
		assert.equal(h.publicGets[i].method, 'GET');
		assert.equal(h.publicGets[i].headers, undefined);
		assert.equal(h.auth[i + 1].url, base + '/v1/files/' + part.id + '/revoke');
		assert.equal(h.auth[i + 1].method, 'POST');
		assert.equal(h.auth[i + 1].disableFollowRedirect, true);
		assert.equal(items[i].binary.result.fileName, 'part-0' + (i + 1) + '.pdf');
		assert.equal(items[i].json.part, i + 1);
		assert.equal(items[i].json.pages, i + 1);
		assert.ok(!JSON.stringify(items[i]).includes('token'));
		assert.deepEqual(items[i].pairedItem, { item: 0 });
	}
});
test('both single-part responses give one item, even with old credentials using the website origin', async () => {
	for (const shape of [link(), { ...link(), files: [files[0]] }]) {
		const h = harness(
			{ ...split, returnAs: 'url' },
			{ reply: () => shape, origin: 'https://www.scredf.com' },
		);
		const out = await h.run();
		assert.equal(out.length, 1);
		assert.equal(out[0].json.url, link().url);
		assert.equal(out[0].json.files, undefined);
	}
});
test('a failed download never returns partial success and still attempts every revocation', async () => {
	const h = harness(split, {
		reply: () => ({ files }),
		download: () => {
			throw new Error(PRIVATE);
		},
		revoke: () => {
			throw new Error(PRIVATE);
		},
		keepGoing: true,
	});
	const out = await h.run();
	assert.equal(h.auth.length, 3);
	assert.equal(out.length, 1);
	assert.match(out[0].json.error, /download/i);
	assert.ok(!JSON.stringify(out).includes(PRIVATE));
});
test('failed revocation warns without discarding a usable file or exposing its URL', async () => {
	const h = harness(split, {
		reply: () => link(),
		revoke: () => {
			throw new Error(PRIVATE);
		},
	});
	const [item] = await h.run();
	assert.ok(item.binary);
	assert.match(item.json.warning, /revok/i);
	assert.ok(!JSON.stringify(item).includes('token'));
	assert.ok(!JSON.stringify(item).includes(PRIVATE));
});
test('never contacts a redirected or invalid part URL or forwards an API key to it', async () => {
	for (const url of [
		link().url.replace(base, 'https://api.scredf.com.example.org'),
		link().url.replace('https:', 'http:'),
		link().url.replace('https://', 'https://example.org@'),
		link().url.replace('files', 'usage'),
		link(2).url,
		link().url.split('?')[0],
		link().url + '&extra=hello',
	]) {
		const h = harness(split, { reply: () => ({ ...link(), url }) });
		await assert.rejects(h.run(), /link|part/i);
		assert.equal(h.publicGets.length, 0);
		assert.ok(h.auth.every((option) => option.url.startsWith(base + '/v1/')));
	}
	const redirect = harness(split, {
		reply: () => link(),
		download: () => ({
			statusCode: 302,
			headers: { location: 'https://files.example.org' },
			body: Buffer.from(''),
		}),
	});
	await assert.rejects(redirect.run(), /download/i);
	assert.equal(redirect.publicGets.length, 1);
});
test('rejects malformed or oversized requests before sending and preserves the item on continue', async () => {
	for (const [params, pattern] of [
		[{ operation: 'merge', mergeMode: 'items' }, /merge|files/i],
		[{ operation: 'merge', mergeFiles: { files: [] } }, /merge|files/i],
		[{ operation: 'fillForm', fields: '[]' }, /JSON object/i],
		[{ operation: 'split', every: 0 }, /positive|whole number/i],
		[{ operation: 'protect' }, /password|permission/i],
		[
			{ operation: 'pageNumbers', fileSource: 'url', inputUrl: 'https://u:p@example.org/test.pdf' },
			/URL/i,
		],
		[{ operation: 'unexpected' }, /operation/i],
	]) {
		const h = harness(params, { keepGoing: true });
		const [bad] = await h.run();
		assert.match(bad.json.error, pattern);
		assert.equal(h.auth.length, 0);
	}
	const h = harness(
		{ operation: 'merge', mergeMode: 'items' },
		{ count: 2, read: () => Buffer.alloc(1_500_000) },
	);
	await assert.rejects(h.run(), /smaller|URL/i);
	assert.equal(h.auth.length, 0);
});
test('HTTP details, signed URLs, credential, fields and passwords stay out of serialized errors', async () => {
	for (const [status, code, pattern] of [
		[400, 'invalid_request', /input|fields/i],
		[401, 'unauthorized', /API key/i],
		[413, 'too_large', /large|smaller/i],
		[429, 'rate_limited', /quickly/i],
		[429, 'quota_exceeded', /quota/i],
		[503, 'unavailable', /request|available/i],
	]) {
		const h = harness(
			{ operation: 'protect', userPassword: PRIVATE, pdfPassword: PRIVATE },
			{
				reply: () => {
					throw Object.assign(new Error('Bearer ' + PRIVATE), {
						httpCode: String(status),
						context: { data: Buffer.from(JSON.stringify({ error: code, message: PRIVATE })) },
						config: { headers: { authorization: PRIVATE } },
					});
				},
			},
		);
		await assert.rejects(h.run(), (error) => {
			assert.match(error.message, pattern);
			assert.equal(error.context.itemIndex, 0);
			assert.ok(!JSON.stringify(error).includes(PRIVATE));
			assert.ok(!error.stack.includes(PRIVATE));
			return true;
		});
	}
});
test('failed items use n8n error output and do not suppress the next request', async () => {
	const h = harness(
		{ operation: 'pageNumbers' },
		{
			count: 2,
			keepGoing: true,
			read: (i) => {
				if (!i) throw new Error(PRIVATE);
				return Buffer.from('%PDF-good');
			},
		},
	);
	const [bad, good] = await h.run();
	assert.equal(bad.json.error, bad.json.message);
	assert.ok(bad.json.error);
	assert.ok(!JSON.stringify(bad).includes(PRIVATE));
	assert.deepEqual(bad.pairedItem, { item: 0 });
	assert.deepEqual(good.pairedItem, { item: 1 });
	assert.equal(good.binary.result.fileName, 'numbered.pdf');
});

const { NodeHelpers } = require('n8n-workflow');
const { readFileSync } = require('node:fs');
const visible = (parameters) => {
	const { description } = new Scredf();
	return NodeHelpers.getNodeParameters(
		description.properties,
		parameters,
		true,
		false,
		{ typeVersion: 1 },
		description,
	);
};

test('the Office data field reappears when switching away from a saved sample', () => {
	for (const operation of ['fillWord', 'fillExcel']) {
		const saved = { resource: 'document', operation, fileSource: 'saved', useSample: true };
		assert.equal(visible(saved).officeData, undefined);
		assert.equal(visible({ ...saved, useSample: false }).officeData, '{}');
		for (const fileSource of ['url', 'binary']) {
			const fields = visible({ ...saved, fileSource });
			assert.equal(fields.officeData, '{}');
			assert.equal(fields.useSample, undefined);
			assert.equal(fields.officeTemplate, undefined);
			assert.equal(fields.pdfPassword, undefined);
		}
	}
});

test('both workflow examples are inactive, importable with the node defaults and free of credentials', () => {
	for (const name of ['orders', 'delivery-note']) {
		const data = JSON.parse(
			readFileSync(new URL('../examples/' + name + '.json', import.meta.url)),
		);
		const names = new Set(data.nodes.map((n) => n.name));
		assert.equal(data.active, false);
		assert.equal(data.nodes[0].type, 'n8n-nodes-base.manualTrigger');
		assert.equal(names.size, data.nodes.length);
		const inputs = [];
		for (const [from, ports] of Object.entries(data.connections)) {
			assert.ok(names.has(from));
			for (const to of ports.main[0]) inputs.push(to.node);
		}
		assert.deepEqual(inputs.sort(), [...names].filter((n) => n !== 'Start').sort());
		for (const node of data.nodes.slice(1)) {
			assert.equal(node.credentials, undefined);
			assert.equal(node.type, 'n8n-nodes-scredf.scredf');
			const values = visible(node.parameters);
			for (const [key, value] of Object.entries(node.parameters)) {
				assert.deepEqual(values[key], value, node.name + ' ' + key);
			}
		}
	}
});

test('the configured server must be an origin, and redirects or wrong content cannot become files', async () => {
	for (const origin of [
		'http://files.example.org',
		'https://key@files.example.org',
		'https://api.scredf.com/path',
	]) {
		const h = harness({ operation: 'pageNumbers' }, { origin });
		await assert.rejects(h.run(), /origin/i);
		assert.equal(h.auth.length, 0);
	}
	for (const statusCode of [200, 301]) {
		const h = harness(
			{ operation: 'pageNumbers' },
			{
				reply: () => ({
					statusCode,
					headers: { 'content-type': pdf },
					body: Buffer.from('<html>'),
				}),
			},
		);
		await assert.rejects(h.run(), /unexpected file/i);
		assert.equal(h.auth.length, 1);
	}
});
