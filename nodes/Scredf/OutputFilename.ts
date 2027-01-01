import type { IDataObject, INodeProperties } from 'n8n-workflow';

export const filenameField: INodeProperties = {
	displayName: 'File Name',
	name: 'filename',
	type: 'string',
	default: '',
	placeholder: 'e.g. Dispatch 1042',
	description:
		'Optional download name. ScreDF supplies the extension. Use a reference without personal details.',
};

const keyPattern = /sd_[\w-]{30,}/;

export function filenameOption(options: IDataObject): IDataObject {
	const name = options.filename;
	return typeof name === 'string' && name.trim() && !keyPattern.test(name)
		? { filename: name }
		: {};
}

// Never use raw workflow input as a local filename. Accept only the bounded
// ASCII name and matching extension supplied by the hosted render API.
export function binaryFilename(options: IDataObject, response: unknown, fallback: string): string {
	if (!filenameOption(options).filename) return fallback;
	const { headers } = response as { headers?: Record<string, unknown> };
	const value = headers?.['content-disposition'] ?? headers?.['Content-Disposition'];
	if (typeof value !== 'string' || value.length > 180) return fallback;
	const match = /^attachment; filename="([A-Za-z0-9][\w -]{0,119})\.(pdf|png|jpg|webp)"$/.exec(
		value,
	);
	if (!match || !fallback.endsWith('.' + match[2])) return fallback;
	const stem = match[1];
	if (/^(con|aux|prn|nul|com[0-9]|lpt[0-9])$/i.test(stem.trim()) || keyPattern.test(stem)) {
		return fallback;
	}
	return stem + '.' + match[2];
}
