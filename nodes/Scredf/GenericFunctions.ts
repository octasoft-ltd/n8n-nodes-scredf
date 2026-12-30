import type { IDataObject, IExecuteFunctions, ILoadOptionsFunctions, JsonObject } from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';

export const DEFAULT_BASE_URL = 'https://www.scredf.com';

type ScredfContext = IExecuteFunctions | ILoadOptionsFunctions;

export function normalizeBaseUrl(value: unknown): string {
	const raw = String(value || DEFAULT_BASE_URL).trim();
	return raw.replace(/\/+$/, '') || DEFAULT_BASE_URL;
}

export async function scredfApiRequest(
	this: ScredfContext,
	options: {
		method: 'GET' | 'POST';
		path: string;
		body?: IDataObject;
		binary?: boolean;
	},
): Promise<unknown> {
	const credentials = await this.getCredentials('scredfApi');
	const baseUrl = normalizeBaseUrl(credentials.baseUrl);

	return await this.helpers.httpRequestWithAuthentication.call(this, 'scredfApi', {
		method: options.method,
		url: `${baseUrl}${options.path}`,
		body: options.body,
		json: !options.binary,
		encoding: options.binary ? 'arraybuffer' : undefined,
		returnFullResponse: Boolean(options.binary),
	});
}

export function parseJsonParameter(
	context: IExecuteFunctions,
	value: unknown,
	itemIndex: number,
	parameterName: string,
): IDataObject {
	if (value && typeof value === 'object' && !Array.isArray(value)) {
		return value as IDataObject;
	}

	if (typeof value !== 'string' || value.trim() === '') {
		return {};
	}

	try {
		const parsed = JSON.parse(value) as unknown;
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
			throw new Error('JSON value must be an object');
		}
		return parsed as IDataObject;
	} catch {
		throw new NodeOperationError(context.getNode(), `The '${parameterName}' field must contain a JSON object`, {
			itemIndex,
			description: `Paste a JSON object into '${parameterName}', or map an object from a previous node`,
		});
	}
}

function decodeErrorBody(body: unknown): IDataObject | undefined {
	if (!body) return undefined;
	if (typeof body === 'object' && !Buffer.isBuffer(body) && !(body instanceof ArrayBuffer)) {
		return body as IDataObject;
	}

	try {
		const text = Buffer.isBuffer(body)
			? body.toString('utf8')
			: body instanceof ArrayBuffer
				? Buffer.from(body).toString('utf8')
				: String(body);
		const parsed = JSON.parse(text) as unknown;
		if (parsed && typeof parsed === 'object') return parsed as IDataObject;
	} catch {
		return undefined;
	}

	return undefined;
}

function statusFromError(error: JsonObject): number | undefined {
	const candidates = [error.httpCode, error.statusCode, error.status, (error.cause as JsonObject | undefined)?.statusCode];
	for (const candidate of candidates) {
		const status = Number(candidate);
		if (Number.isInteger(status) && status >= 400) return status;
	}
	return undefined;
}

export function toScredfNodeError(
	context: IExecuteFunctions,
	error: unknown,
	itemIndex: number,
): NodeApiError | NodeOperationError {
	if (error instanceof NodeOperationError) {
		return error;
	}

	// n8n's request helper wraps every failed response in a NodeApiError and keeps Scredf's reply in
	// context.data, as bytes when the node asked for a binary file.
	const err = (error ?? {}) as JsonObject;
	const response = (err.response ?? err.cause ?? {}) as JsonObject;
	const errorContext = (err.context ?? {}) as JsonObject;
	const body = decodeErrorBody(errorContext.data ?? err.error ?? err.body ?? response.body ?? response.data);
	const status = statusFromError(err) ?? statusFromError(response);
	const apiMessage = typeof body?.message === 'string' ? body.message : undefined;
	const apiCode = typeof body?.error === 'string' ? body.error : undefined;

	if (status === 401 || apiCode === 'unauthorized') {
		return new NodeOperationError(context.getNode(), 'Scredf did not accept the API key', {
			itemIndex,
			description:
				'Copy the current API key from the Scredf dashboard at https://www.scredf.com, then save it in the Scredf API credential',
		});
	}

	if (apiCode === 'quota_exceeded') {
		return new NodeOperationError(context.getNode(), 'This Scredf account has used its monthly document quota', {
			itemIndex,
			description: 'Wait until the quota resets, or upgrade the plan on https://www.scredf.com/pricing',
		});
	}

	if (status === 429) {
		return new NodeOperationError(context.getNode(), 'Scredf is receiving requests too quickly', {
			itemIndex,
			description:
				'Wait a minute and try again. For many items, turn on Retry On Fail in the node settings, or send them in smaller batches with a Wait node',
		});
	}

	if (status === 400 || status === 413 || status === 422) {
		return new NodeOperationError(
			context.getNode(),
			apiMessage || 'Scredf could not use the values in this node',
			{
				itemIndex,
				description: 'Check the HTML, URL, template, and options, then run the node again',
			},
		);
	}

	if (error instanceof NodeApiError) {
		error.context.itemIndex = itemIndex;
		return error;
	}

	return new NodeApiError(context.getNode(), err, {
		itemIndex,
		message: apiMessage || 'Scredf could not complete the request',
		description: 'Check the Scredf API credential and the node fields, then try again',
	});
}

export function toBuffer(body: ArrayBuffer | Buffer | Uint8Array): Buffer {
	if (Buffer.isBuffer(body)) return body;
	if (body instanceof ArrayBuffer) return Buffer.from(new Uint8Array(body));
	return Buffer.from(body);
}

export function screenshotMime(format: string): { mimeType: string; extension: string } {
	if (format === 'jpeg') return { mimeType: 'image/jpeg', extension: 'jpg' };
	if (format === 'webp') return { mimeType: 'image/webp', extension: 'webp' };
	return { mimeType: 'image/png', extension: 'png' };
}
