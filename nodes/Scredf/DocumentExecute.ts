import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import {
	apiOrigin,
	downloadPart,
	fileBytes,
	link,
	problem,
	request,
	safeError,
} from './DocumentApi';
import { prepare } from './DocumentRequest';

async function run(
	ctx: IExecuteFunctions,
	index: number,
	group: number,
): Promise<INodeExecutionData[]> {
	const { body, asUrl, split, mime, path, name, outputField } = await prepare(ctx, index, group);
	const origin = await apiOrigin(ctx);
	const response = await request(ctx, origin, path, body, !asUrl && !split);

	async function binary(
		bytes: Buffer,
		fileName: string,
		more: IDataObject = {},
	): Promise<INodeExecutionData> {
		const data = await ctx.helpers.prepareBinaryData(bytes, fileName, mime);
		return { json: { fileName, contentType: mime, ...more }, binary: { [outputField]: data } };
	}
	if (!split && !asUrl) {
		const bytes = fileBytes(response, mime);
		if (!bytes)
			throw problem(
				ctx,
				index,
				'ScreDF returned an unexpected file. Check your account usage before retrying.',
			);
		return [await binary(bytes, name)];
	}

	const entries = split && response?.files !== undefined ? response.files : [response];
	if (!Array.isArray(entries) || !entries.length || entries.length > 50)
		throw problem(ctx, index, 'Expected a list of PDF parts');
	const parts = entries.map((row) => link(row as IDataObject, origin, mime));
	const out: INodeExecutionData[] = [];
	try {
		if (parts.includes(undefined))
			throw problem(ctx, index, 'ScreDF returned an invalid download link');
		for (const [i, part] of parts.entries()) {
			if (!part) continue;
			if (asUrl) out.push({ json: split ? { ...part, part: i + 1 } : part });
			else {
				const bytes = await downloadPart(ctx, index, part);
				const fileName = 'part-' + String(i + 1).padStart(2, '0') + '.pdf';
				out.push(
					await binary(bytes, fileName, {
						part: i + 1,
						...(part.pages ? { pages: part.pages } : {}),
					}),
				);
			}
		}
	} finally {
		if (!asUrl) {
			// Avoid leaving accessible intermediate PDFs on a partial download failure.
			for (const [i, part] of parts.entries()) {
				if (!part) continue;
				try {
					await request(ctx, origin, '/v1/files/' + part.id + '/revoke', {});
				} catch {
					if (out[i])
						out[i].json.warning =
							'Could not confirm the temporary link was revoked. Check your ScreDF dashboard.';
				}
			}
		}
	}
	return out;
}

export async function executeDocuments(
	this: IExecuteFunctions,
	items: INodeExecutionData[],
): Promise<INodeExecutionData[]> {
	const all =
		this.getNodeParameter('operation', 0) === 'merge' &&
		this.getNodeParameter('mergeMode', 0, 'fields') === 'items';
	const results: INodeExecutionData[] = [];
	for (let index = 0; index < (all ? 1 : items.length); index++) {
		const pairedItem = all ? items.map((_, item) => ({ item })) : { item: index };
		try {
			const generated = await run(this, index, all ? items.length : 0);
			results.push(...generated.map((output) => ({ ...output, pairedItem })));
		} catch (error) {
			const failure = safeError(this, index, error);
			if (!this.continueOnFail()) throw failure;
			results.push({ json: { error: failure.message, message: failure.message }, pairedItem });
		}
	}
	return results;
}
