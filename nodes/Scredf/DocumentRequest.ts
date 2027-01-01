import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { formats, PDF, problem, templateId } from './DocumentApi';

const maxBody = 4_000_000;

const pdfPaths = {
	merge: ['merge', 'merged.pdf'],
	split: ['split', 'part-01.pdf'],
	fillForm: ['fill-form', 'filled.pdf'],
	watermark: ['watermark', 'watermarked.pdf'],
	pageNumbers: ['page-numbers', 'numbered.pdf'],
	protect: ['protect', 'protected.pdf'],
};

function details(source: IDataObject, names: string[]): IDataObject {
	const result: IDataObject = {};
	for (const key of names) {
		const value = source[key];
		if (value !== undefined && value !== '') result[key] = value;
	}
	return result;
}

export async function prepare(ctx: IExecuteFunctions, index: number, itemsTogether: number) {
	const param = (name: string, fallback: unknown = '', i = index) =>
		ctx.getNodeParameter(name, i, fallback);
	const invalid = (message: string) => problem(ctx, index, message);
	const tooBig = () => invalid('Use smaller binary files or supply public URLs for large files');
	const operation = String(param('operation'));
	const split = operation === 'split';
	const asUrl = param('returnAs', 'binary') === 'url';
	const outputField = asUrl ? '' : String(param('binaryPropertyName', 'data')).trim();
	if (!asUrl && (!outputField || ['__proto__', 'constructor', 'prototype'].includes(outputField))) {
		throw invalid('Choose an output binary field name');
	}
	const body: IDataObject = { options: { return: split || asUrl ? 'url' : 'binary' } };
	let used = 0;
	async function file(
		i: number,
		source: unknown,
		field: unknown,
		url: unknown,
	): Promise<IDataObject> {
		if (source === 'url') {
			let parsed: URL | undefined;
			try {
				parsed = new URL(String(url));
			} catch {
				parsed = undefined;
			}
			if (
				!parsed ||
				!['https:', 'http:'].includes(parsed.protocol) ||
				parsed.username ||
				parsed.password
			) {
				throw invalid('Use a public HTTP or HTTPS URL without a username or password');
			}
			return { url: parsed.href };
		}
		if (source !== 'binary' || typeof field !== 'string' || !field.trim())
			throw invalid('Choose an input binary field or a URL');
		const bytes = await ctx.helpers.getBinaryDataBuffer(i, field).catch(() => undefined);
		if (!bytes?.length) throw problem(ctx, i, 'Check the input binary field name and its file');
		used += Math.ceil(bytes.length / 3) * 4;
		if (used > maxBody) throw tooBig();
		return { base64: bytes.toString('base64') };
	}
	function object(name: string): IDataObject {
		const input = param(name, '{}');
		let value: unknown;
		try {
			value = typeof input === 'string' ? JSON.parse(input) : input;
		} catch {
			value = undefined;
		}
		if (!value || typeof value !== 'object' || Array.isArray(value))
			throw invalid('Supply a JSON object for the form fields or template data');
		return value as IDataObject;
	}
	async function input(i: number, pdf: boolean, merge = false): Promise<IDataObject> {
		const source = param('fileSource', 'binary', i);
		const value = await file(
			i,
			source,
			source === 'binary' ? param('inputBinaryField', 'data', i) : '',
			source === 'url' ? param('inputUrl', '', i) : '',
		);
		const password = pdf && param('pdfPassword', '', i);
		const pages = merge && param('pages', '', i);
		return {
			...value,
			...(password ? { password } : {}),
			...(pages ? { pages } : {}),
		} as IDataObject;
	}
	async function mergeFiles() {
		const list = itemsTogether ? [] : (param('mergeFiles', {}) as { files?: IDataObject[] }).files;
		const count = itemsTogether || list?.length || 0;
		if (!Array.isArray(list) || count < 2 || count > 20)
			throw invalid('Choose 2 to 20 PDF files to merge');
		const files: IDataObject[] = [];
		for (let i = 0; i < count; i++) {
			if (itemsTogether) files.push(await input(i, true, true));
			else {
				const row = list[i];
				const value = await file(
					index,
					row.source ?? 'binary',
					row.inputBinaryField ?? 'data',
					row.inputUrl,
				);
				files.push({
					...value,
					...(row.pdfPassword ? { password: row.pdfPassword } : {}),
					...details(row, ['pages']),
				});
			}
		}
		return files;
	}

	let mime = PDF;
	let name: string;
	let path: string;
	if (operation === 'fillWord' || operation === 'fillExcel') {
		const kind = operation === 'fillWord' ? 'docx' : 'xlsx';
		const saved = param('fileSource') === 'saved';
		if (saved) {
			const id = param('officeTemplate');
			if (!templateId(id, kind)) throw invalid('Select a saved template of the correct file type');
			body.template = id;
		} else body.template = await input(index, false);
		if (!saved || !param('useSample', false)) body.data = object('officeData');
		mime = formats[kind];
		name = 'filled.' + kind;
		path = '/v1/' + kind + '/render';
	} else {
		if (!Object.prototype.hasOwnProperty.call(pdfPaths, operation))
			throw invalid('Choose a supported document operation');
		const [route, fileName] = pdfPaths[operation as keyof typeof pdfPaths];
		name = fileName;
		path = '/v1/pdf/' + route;
		if (operation === 'merge') body.files = await mergeFiles();
		else body.file = await input(index, true);
		if (split) {
			if (param('splitBy', 'every') === 'ranges') {
				const ranges = String(param('ranges'))
					.split(/\r?\n/)
					.map((line) => line.trim())
					.filter(Boolean);
				if (!ranges.length || ranges.length > 50)
					throw invalid('Supply a page selection on each line, up to 50 parts');
				body.ranges = ranges;
			} else {
				const every = Number(param('every', 1));
				if (!Number.isInteger(every) || every < 1 || every > 500)
					throw invalid('Use a positive whole number of pages per part, up to 500');
				body.every = every;
			}
		} else if (operation === 'fillForm') {
			body.fields = object('fields');
			if (!Object.keys(body.fields).length)
				throw invalid('Supply at least one form field in a JSON object');
			body.flatten = Boolean(param('flatten', false));
		} else if (operation === 'protect') {
			const permissions = details(param('permissions', {}) as IDataObject, [
				'copying',
				'printing',
				'annotating',
				'modifying',
				'fillingForms',
				'documentAssembly',
				'contentAccessibility',
			]);
			const open = String(param('userPassword'));
			const owner = String(param('ownerPassword'));
			if (!open && !Object.values(permissions).includes(false))
				throw invalid('Set an open password or restrict at least one permission');
			if (open && open === owner) throw invalid('Choose different open and owner passwords');
			if (open) body.userPassword = open;
			if (owner) body.ownerPassword = owner;
			if (Object.keys(permissions).length) body.permissions = permissions;
		} else if (operation === 'watermark' || operation === 'pageNumbers') {
			const keys = ['size', 'pages', 'margin', 'position', 'colour'];
			if (operation === 'pageNumbers') {
				Object.assign(
					body,
					details(param('numberOptions', {}) as IDataObject, [...keys, 'format', 'skip', 'start']),
				);
			} else {
				const type = param('watermarkType', 'text');
				Object.assign(
					body,
					details(param('markOptions', {}) as IDataObject, [...keys, 'opacity', 'rotation']),
				);
				if (type === 'text') body.text = String(param('text', 'Draft'));
				else {
					delete body.colour;
					body.image = await file(
						index,
						type,
						type === 'binary' ? param('imageField', 'logo') : '',
						type === 'url' ? param('imageUrl') : '',
					);
				}
			}
		}
	}
	if (Buffer.byteLength(JSON.stringify(body)) > maxBody) throw tooBig();
	return { body, asUrl, split, mime, path, name, outputField };
}
