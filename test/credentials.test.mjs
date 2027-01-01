import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { ScredfApi } = require('../dist/credentials/ScredfApi.credentials.js');

test('rejects unrelated credentials before the usage test or a document request', async () => {
	const auth = new ScredfApi();
	const key = 'sd_' + 'x'.repeat(32);
	assert.deepEqual(
		auth.properties.map((field) => field.name),
		['apiKey', 'baseUrl'],
	);
	assert.equal(auth.properties[0].typeOptions.password, true);
	assert.equal(auth.properties[1].default, 'https://api.scredf.com');
	assert.equal(auth.test.request.url, '/v1/usage');
	for (const request of [
		auth.test.request,
		{ method: 'POST', url: 'https://api.scredf.com/v1/pdf' },
	]) {
		for (const apiKey of [
			'other_PRIVATE',
			'Bearer ' + key,
			'sd_',
			'sd_value/PRIVATE',
			'',
			null,
			23,
		]) {
			await assert.rejects(auth.authenticate({ apiKey }, request), (error) => {
				assert.match(error.message, /sd_/);
				assert.doesNotMatch(error.message + JSON.stringify(error), /PRIVATE|sd_x|Bearer/);
				return true;
			});
			assert.equal(request.headers, undefined);
		}
	}
});

test('sends keys only to the configured service or the two published origins', async () => {
	const auth = new ScredfApi();
	const apiKey = 'sd_' + 's'.repeat(32);
	const standard = 'https://api.scredf.com';
	for (const baseUrl of [
		standard,
		'https://www.scredf.com/',
		'https://preview.example.test',
		'http://localhost:3000',
	]) {
		const result = await auth.authenticate(
			{ apiKey, baseUrl },
			{ baseURL: baseUrl, url: '/v1/usage', method: 'GET' },
		);
		assert.equal(result.headers.Authorization, 'Bearer ' + apiKey);
		assert.equal(result.disableFollowRedirect, true);
	}
	for (const request of [
		{ url: 'https://example.invalid/v1/pdf' },
		{ url: 'http://api.scredf.com/v1/pdf' },
		{ url: '/v1/usage', baseURL: 'https://example.invalid' },
		{ url: 'https://user:PRIVATE@api.scredf.com/v1/pdf' },
		{ url: 'PRIVATE invalid URL', baseURL: 'PRIVATE invalid host' },
	]) {
		await assert.rejects(auth.authenticate({ apiKey, baseUrl: standard }, request), (error) => {
			assert.match(error.message, /ScreDF/);
			assert.doesNotMatch(error.message + JSON.stringify(error), /sd_s|PRIVATE/);
			return true;
		});
	}
});

test('preserves valid Bearer auth, request data and all existing headers', async () => {
	const auth = new ScredfApi();
	const apiKey = 'sd_aB-2_' + 'c'.repeat(27);
	const url = 'https://www.scredf.com/v1/pdf';
	const request = {
		url,
		method: 'POST',
		body: { html: '<p>Sample</p>' },
		headers: { 'Content-Type': 'application/json' },
	};
	const result = await auth.authenticate({ apiKey: ' ' + apiKey + ' ' }, request);
	assert.equal(result.method, request.method);
	assert.equal(result.url, url);
	assert.deepEqual(result.body, request.body);
	assert.deepEqual(result.headers, { ...request.headers, Authorization: 'Bearer ' + apiKey });
	assert.equal(result.disableFollowRedirect, true);
	assert.equal(request.headers.Authorization, undefined);
});

test('handles the HTTP Request node’s legacy uri and redirect settings', async () => {
	const auth = new ScredfApi();
	const baseUrl = 'https://preview.example.test';
	const uri = baseUrl + '/v1/usage';
	const credentials = { apiKey: 'sd_' + 'a'.repeat(32), baseUrl };
	const request = {
		uri,
		followRedirect: true,
		followAllRedirects: true,
		sendCredentialsOnCrossOriginRedirect: true,
	};
	const result = await auth.authenticate(credentials, request);
	assert.equal(result.uri, uri);
	assert.equal(result.headers.Authorization, 'Bearer ' + credentials.apiKey);
	assert.equal(result.followRedirect, false);
	assert.equal(result.followAllRedirects, false);
	assert.equal(result.sendCredentialsOnCrossOriginRedirect, false);
	const external = 'https://other.example.test';
	for (const options of [
		{ uri: external },
		{ uri, url: external },
		{ url: uri, uri: external },
		{ baseURL: baseUrl },
	]) {
		await assert.rejects(auth.authenticate(credentials, options), /Base URL/);
	}
});
