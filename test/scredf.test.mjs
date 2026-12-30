// Runs against the compiled node, so build first: npm run build && npm test
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { NodeApiError } = require('n8n-workflow');
const { toScredfNodeError } = require('../dist/nodes/Scredf/GenericFunctions.js');
const { Scredf } = require('../dist/nodes/Scredf/Scredf.node.js');
const { ScredfApi } = require('../dist/credentials/ScredfApi.credentials.js');

const node = { name: 'Scredf', type: 'scredf', typeVersion: 1, position: [0, 0], parameters: {} };

/** The error n8n's httpRequestWithAuthentication throws for a failed response. */
function httpError(status, body, { binary = false } = {}) {
	const data = binary ? Buffer.from(JSON.stringify(body)) : body;
	const error = Object.assign(new Error(`Request failed with status code ${status}`), {
		response: { status, data },
	});
	return new NodeApiError(node, error, { httpCode: String(status) });
}

const convert = (error) => toScredfNodeError({ getNode: () => node }, error, 3);

test('shows the reason Scredf gave, for JSON and binary requests', () => {
	const body = { error: 'invalid_request', message: 'pageSize must be A4 or A3.' };
	for (const binary of [false, true]) {
		const error = convert(httpError(400, body, { binary }));
		assert.equal(error.message, 'pageSize must be A4 or A3.');
		assert.equal(error.context.itemIndex, 3);
	}
});

test('separates a rate limit from a used-up quota', () => {
	assert.match(convert(httpError(429, { error: 'rate_limited' })).message, /too quickly/);
	assert.match(convert(httpError(429, { error: 'quota_exceeded' })).message, /monthly document quota/);
});

test('explains a rejected API key', () => {
	assert.match(convert(httpError(401, { error: 'unauthorized' })).message, /did not accept the API key/);
});

test('keeps other API errors and records the item', () => {
	const error = convert(httpError(503, { error: 'unavailable' }));
	assert.ok(error instanceof NodeApiError);
	assert.equal(error.context.itemIndex, 3);
});

function context({ parameters = {}, reply, continueOnFail = false }) {
	const requests = [];
	return {
		requests,
		getNode: () => node,
		getInputData: () => [{ json: {} }],
		getNodeParameter: (name, _index, fallback) => parameters[name] ?? fallback,
		getCredentials: async () => ({ apiKey: 'k', baseUrl: 'https://www.scredf.com/' }),
		continueOnFail: () => continueOnFail,
		helpers: {
			async httpRequestWithAuthentication(_credential, options) {
				requests.push(options);
				if (reply instanceof Error) throw reply;
				return reply;
			},
		},
	};
}

test('lists saved templates as well as built-in ones', async () => {
	const ctx = context({
		reply: { templates: [{ id: 'receipt', name: 'UK receipt' }], custom: [{ id: 'tpl_1', name: 'Mine' }] },
	});
	const options = await new Scredf().methods.loadOptions.getTemplates.call(ctx);
	assert.deepEqual(options.map((option) => option.value), ['tpl_1', 'receipt']);
	assert.equal(ctx.requests[0].url, 'https://www.scredf.com/v1/templates');
});

const screenshot = { resource: 'screenshot', operation: 'fromUrl', returnAs: 'url', url: 'https://example.com' };

test('gives failed items an error key, which n8n needs to route them to the error output', async () => {
	const ctx = context({
		parameters: screenshot,
		reply: httpError(400, { error: 'invalid_url', message: 'URL is not allowed' }),
		continueOnFail: true,
	});
	const [[item]] = await new Scredf().execute.call(ctx);
	assert.deepEqual(item.json, { error: 'URL is not allowed', message: 'URL is not allowed' });
	assert.deepEqual(item.pairedItem, { item: 0 });
});

test('sends quality only for formats that have it', async () => {
	for (const [format, expected] of [['png', undefined], ['jpeg', 60]]) {
		const ctx = context({
			parameters: { ...screenshot, screenshotOptions: { format, quality: 60 } },
			reply: { url: 'https://www.scredf.com/v1/files/x' },
		});
		await new Scredf().execute.call(ctx);
		assert.equal(ctx.requests[0].body.options.quality, expected);
	}
});

test('shows the name ScreDF and keeps the saved node and credential types', () => {
	const { description } = new Scredf();
	assert.equal(description.displayName, 'ScreDF');
	assert.equal(description.defaults.name, 'ScreDF');
	assert.equal(description.name, 'scredf');
	assert.equal(new ScredfApi().displayName, 'ScreDF API');
	assert.equal(new ScredfApi().name, 'scredfApi');
});
