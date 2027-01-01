import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodePropertyOptions,
} from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { normalizeBaseUrl, toBuffer } from './GenericFunctions';

type Context = IExecuteFunctions | ILoadOptionsFunctions;
export const PDF = 'application/pdf';
export const formats = {
	docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
	xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

export type Kind = keyof typeof formats;
export const templateId = (value: unknown, kind: Kind): value is string =>
	typeof value === 'string' &&
	value.startsWith('tpl_' + kind + '_') &&
	/^tpl_(docx|xlsx)_[a-f0-9]{24}$/.test(value);

// Errors from n8n helpers can carry resolved parameters, the request body and headers.
// Only errors created here may be returned to an output or stored with an execution.
class DocumentError extends NodeOperationError {}

export function problem(ctx: Context, index: number, message: string) {
	return new DocumentError({ ...ctx.getNode(), parameters: {} }, message, { itemIndex: index });
}

export function safeError(ctx: Context, index: number, error: unknown): NodeOperationError {
	if (error instanceof DocumentError) return error;
	const e = error as
		| {
				httpCode?: string;
				statusCode?: number;
				response?: { status?: number; data?: unknown };
				context?: { data?: unknown };
		  }
		| undefined;
	const status = Number(e?.httpCode ?? e?.statusCode ?? e?.response?.status);
	if (status === 401) return problem(ctx, index, 'ScreDF did not accept the API key');
	if (status === 413)
		return problem(ctx, index, 'The request is too large. Try a smaller file or a URL.');
	if (status === 429) {
		let body = e?.context?.data ?? e?.response?.data;
		try {
			if (body instanceof ArrayBuffer || body instanceof Uint8Array)
				body = toBuffer(body).toString('utf8');
			if (typeof body === 'string') body = JSON.parse(body);
		} catch {
			body = undefined;
		}
		return problem(
			ctx,
			index,
			(body as IDataObject)?.error === 'quota_exceeded'
				? 'This ScreDF account has used its monthly document quota'
				: 'ScreDF is receiving requests too quickly. Space out the items with a Wait node.',
		);
	}
	if (status === 404) return problem(ctx, index, 'Check the saved template ID and API address');
	if (status === 400 || status === 403 || status === 422) {
		return problem(ctx, index, 'Check the input file, passwords, fields and page selections');
	}
	return problem(
		ctx,
		index,
		'ScreDF could not complete the request. Check the node inputs and account usage before retrying.',
	);
}

export async function apiOrigin(ctx: Context): Promise<string> {
	const { baseUrl } = await ctx.getCredentials('scredfApi');
	const base = new URL(normalizeBaseUrl(baseUrl));
	const local = ['localhost', '[::1]', '127.0.0.1'].includes(base.hostname);
	if (
		(base.protocol !== 'https:' && !(local && base.protocol === 'http:')) ||
		base.username ||
		base.password ||
		base.pathname !== '/' ||
		base.search ||
		base.hash
	) {
		throw problem(
			ctx,
			0,
			'Use the HTTPS ScreDF origin in the API credential, without a path or query',
		);
	}
	return base.origin;
}

export async function request(
	ctx: Context,
	origin: string,
	path: string,
	body?: IDataObject,
	binary = false,
): Promise<IDataObject> {
	return (await ctx.helpers.httpRequestWithAuthentication.call(ctx, 'scredfApi', {
		url: origin + path,
		method: body ? 'POST' : 'GET',
		body,
		disableFollowRedirect: true,
		json: !binary,
		encoding: binary ? 'arraybuffer' : undefined,
		returnFullResponse: binary,
		headers: body ? { 'Content-Type': 'application/json' } : undefined,
		maxResponseBodyBytes: binary ? 25_000_000 : 1_000_000,
		timeout: 120_000,
	})) as IDataObject;
}

export async function getTemplates(
	ctx: ILoadOptionsFunctions,
	kind: Kind,
): Promise<INodePropertyOptions[]> {
	try {
		const response = await request(
			ctx,
			await apiOrigin(ctx),
			'/v1/templates?kind=' + kind + '&view=picker',
		);
		const list = (response.templates ?? []) as IDataObject[];
		return list.flatMap((row) =>
			templateId(row.id, kind) && typeof row.name === 'string'
				? [{ name: row.name, value: row.id }]
				: [],
		);
	} catch (error) {
		throw safeError(ctx, 0, error);
	}
}

export function fileBytes(response: IDataObject, mime: string): Buffer | undefined {
	const body = response.body;
	const contentType = (response.headers as IDataObject | undefined)?.['content-type'];
	if (
		response.statusCode !== 200 ||
		typeof contentType !== 'string' ||
		contentType.split(';')[0].trim() !== mime ||
		!(body instanceof ArrayBuffer || body instanceof Uint8Array)
	)
		return;
	const bytes = toBuffer(body);
	const signature = mime === PDF ? '%PDF-' : 'PK\x03\x04';
	if (bytes.subarray(0, signature.length).toString('ascii') === signature) return bytes;
	return undefined;
}

export interface FileLink extends IDataObject {
	id: string;
	url: string;
}

export function link(raw: IDataObject, origin: string, mime: string): FileLink | undefined {
	const { id, url, contentType, expiresIn, expiresAt, pages } = raw ?? {};
	if (
		typeof id !== 'string' ||
		!/^file_[a-f0-9]{24,64}$/.test(id) ||
		typeof url !== 'string' ||
		contentType !== mime
	)
		return;
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return;
	}
	const canonical =
		['https://scredf.com', 'https://www.scredf.com'].includes(origin) &&
		parsed.origin === 'https://api.scredf.com';
	if (
		(parsed.origin !== origin && !canonical) ||
		parsed.username ||
		parsed.password ||
		parsed.hash ||
		parsed.pathname !== '/v1/files/' + id ||
		!/^\?token=[^&?#\s]+$/.test(parsed.search)
	)
		return;
	return {
		id,
		url: parsed.href,
		contentType,
		...(typeof expiresIn === 'number' ? { expiresIn } : {}),
		...(typeof expiresAt === 'string' ? { expiresAt } : {}),
		...(typeof pages === 'number' ? { pages } : {}),
	};
}

// Only the signed link grants access here. Never attach credentials to a download.
export async function downloadPart(
	ctx: IExecuteFunctions,
	index: number,
	part: FileLink,
): Promise<Buffer> {
	const response = await ctx.helpers
		.httpRequest({
			url: part.url,
			method: 'GET',
			disableFollowRedirect: true,
			encoding: 'arraybuffer',
			json: false,
			returnFullResponse: true,
			maxResponseBodyBytes: 25_000_000,
			timeout: 60_000,
		})
		.catch(() => undefined);
	const bytes = response && fileBytes(response as IDataObject, PDF);
	if (!bytes)
		throw problem(
			ctx,
			index,
			'Could not download a PDF part. Check temporary files in your dashboard before retrying.',
		);
	return bytes;
}
