import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { getTemplates as getOfficeTemplates } from './DocumentApi';
import { filenameField, filenameOption, binaryFilename } from './OutputFilename';
import { documentFields } from './DocumentDescription';
import { executeDocuments } from './DocumentExecute';
import {
	parseJsonParameter,
	screenshotMime,
	scredfApiRequest,
	toBuffer,
	toScredfNodeError,
} from './GenericFunctions';

export class Scredf implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'ScreDF',
		name: 'scredf',
		icon: { light: 'file:scredf.svg', dark: 'file:scredf.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Create and edit documents and capture screenshots with ScreDF',
		defaults: {
			name: 'ScreDF',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [
			{
				name: 'scredfApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Document',
						value: 'document',
					},
					{
						name: 'PDF',
						value: 'pdf',
					},
					{
						name: 'Screenshot',
						value: 'screenshot',
					},
				],
				default: 'pdf',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: {
					show: {
						resource: ['pdf'],
					},
				},
				options: [
					{
						name: 'From HTML',
						value: 'fromHtml',
						action: 'Create a PDF from HTML',
						description: 'Render HTML into a PDF',
					},
					{
						name: 'From Template',
						value: 'fromTemplate',
						action: 'Create a PDF from a template',
						description: 'Fill a built-in or saved ScreDF template with JSON data',
					},
					{
						name: 'From URL',
						value: 'fromUrl',
						action: 'Create a PDF from a URL',
						description: 'Render a public web page into a PDF',
					},
				],
				default: 'fromHtml',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: {
					show: {
						resource: ['screenshot'],
					},
				},
				options: [
					{
						name: 'From HTML',
						value: 'fromHtml',
						action: 'Take a screenshot from HTML',
						description: 'Capture HTML as an image',
					},
					{
						name: 'From URL',
						value: 'fromUrl',
						action: 'Take a screenshot from a URL',
						description: 'Capture a public web page as an image',
					},
				],
				default: 'fromUrl',
			},
			{
				displayName: 'HTML',
				name: 'html',
				type: 'string',
				typeOptions: {
					rows: 6,
				},
				default: '',
				required: true,
				placeholder: 'e.g. <h1>Invoice</h1>',
				description: 'HTML to render',
				displayOptions: {
					show: {
						operation: ['fromHtml'],
					},
				},
			},
			{
				displayName: 'URL',
				name: 'url',
				type: 'string',
				default: '',
				required: true,
				placeholder: 'e.g. https://example.com',
				description: 'Public URL to render',
				displayOptions: {
					show: {
						operation: ['fromUrl'],
					},
				},
			},
			{
				displayName: 'Template Name or ID',
				name: 'template',
				type: 'options',
				typeOptions: {
					loadOptionsMethod: 'getTemplates',
				},
				default: '',
				required: true,
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
				displayOptions: {
					show: {
						resource: ['pdf'],
						operation: ['fromTemplate'],
					},
				},
			},
			{
				displayName: 'Template Data',
				name: 'templateData',
				type: 'json',
				default: '{}',
				required: true,
				description: 'JSON object used to fill the selected template',
				displayOptions: {
					show: {
						resource: ['pdf'],
						operation: ['fromTemplate'],
					},
				},
			},
			...documentFields,
			{
				displayName: 'Return',
				name: 'returnAs',
				type: 'options',
				options: [
					{
						name: 'Binary',
						value: 'binary',
						description: 'Return the file as n8n binary data',
					},
					{
						name: 'URL',
						value: 'url',
						description: 'Return a temporary download URL',
					},
				],
				default: 'binary',
				required: true,
				description: 'Whether to return the file as binary data or as a temporary URL',
			},
			{
				displayName: 'Output Data Field Name',
				name: 'binaryPropertyName',
				type: 'string',
				default: 'data',
				required: true,
				description: 'Name of the binary field that stores the generated file',
				displayOptions: {
					show: {
						returnAs: ['binary'],
					},
				},
			},
			{
				displayName: 'Options',
				name: 'pdfOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: {
					show: {
						resource: ['pdf'],
					},
				},
				options: [
					filenameField,
					{
						displayName: 'Footer',
						name: 'footer',
						type: 'string',
						default: '',
						description: 'HTML shown in the page footer',
					},
					{
						displayName: 'Header',
						name: 'header',
						type: 'string',
						default: '',
						description: 'HTML shown in the page header',
					},
					{
						displayName: 'Landscape',
						name: 'landscape',
						type: 'boolean',
						default: false,
						description: 'Whether to use landscape orientation',
					},
					{
						displayName: 'Margin Bottom',
						name: 'marginBottom',
						type: 'string',
						default: '12mm',
						placeholder: 'e.g. 12mm',
						description: 'Bottom page margin, including the unit',
					},
					{
						displayName: 'Margin Left',
						name: 'marginLeft',
						type: 'string',
						default: '12mm',
						placeholder: 'e.g. 12mm',
						description: 'Left page margin, including the unit',
					},
					{
						displayName: 'Margin Right',
						name: 'marginRight',
						type: 'string',
						default: '12mm',
						placeholder: 'e.g. 12mm',
						description: 'Right page margin, including the unit',
					},
					{
						displayName: 'Margin Top',
						name: 'marginTop',
						type: 'string',
						default: '12mm',
						placeholder: 'e.g. 12mm',
						description: 'Top page margin, including the unit',
					},
					{
						displayName: 'Page Size',
						name: 'pageSize',
						type: 'options',
						options: [
							{ name: 'A3', value: 'A3' },
							{ name: 'A4', value: 'A4' },
							{ name: 'A5', value: 'A5' },
							{ name: 'Legal', value: 'Legal' },
							{ name: 'Letter', value: 'Letter' },
							{ name: 'Tabloid', value: 'Tabloid' },
						],
						default: 'A4',
						description: 'Paper size for the PDF',
					},
				],
			},
			{
				displayName: 'Options',
				name: 'screenshotOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: {
					show: {
						resource: ['screenshot'],
					},
				},
				options: [
					{
						displayName: 'Delay',
						name: 'delay',
						type: 'number',
						typeOptions: {
							minValue: 0,
							maxValue: 10000,
						},
						default: 0,
						description: 'Milliseconds to wait after the page loads before capturing',
					},
					filenameField,
					{
						displayName: 'Format',
						name: 'format',
						type: 'options',
						options: [
							{ name: 'JPEG', value: 'jpeg' },
							{ name: 'PNG', value: 'png' },
							{ name: 'WebP', value: 'webp' },
						],
						default: 'png',
						description: 'Image format for the screenshot',
					},
					{
						displayName: 'Full Page',
						name: 'fullPage',
						type: 'boolean',
						default: true,
						description: 'Whether to capture the full scrollable page',
					},
					{
						displayName: 'Quality',
						name: 'quality',
						type: 'number',
						typeOptions: {
							minValue: 0,
							maxValue: 100,
						},
						default: 80,
						description: 'Image quality from 0 to 100. Applies to JPEG and WebP.',
					},
					{
						displayName: 'Viewport Height',
						name: 'viewportHeight',
						type: 'number',
						typeOptions: {
							minValue: 1,
							maxValue: 2160,
						},
						default: 720,
						description: 'Browser viewport height in pixels',
					},
					{
						displayName: 'Viewport Width',
						name: 'viewportWidth',
						type: 'number',
						typeOptions: {
							minValue: 1,
							maxValue: 3840,
						},
						default: 1280,
						description: 'Browser viewport width in pixels',
					},
				],
			},
		],
	};

	methods = {
		loadOptions: {
			async getDocxTemplates(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return await getOfficeTemplates(this, 'docx');
			},
			async getXlsxTemplates(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return await getOfficeTemplates(this, 'xlsx');
			},
			async getTemplates(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const response = (await scredfApiRequest.call(this, {
					method: 'GET',
					path: '/v1/templates',
				})) as {
					templates?: Array<{ id: string; name: string; description?: string }>;
					custom?: Array<{ id: string; name: string }>;
				};

				const builtIn = (response.templates ?? []).map((template) => ({
					name: template.name,
					value: template.id,
					description: template.description,
				}));
				const saved = (response.custom ?? []).map((template) => ({
					name: template.name,
					value: template.id,
					description: 'Saved in your ScreDF account',
				}));
				return [...saved, ...builtIn];
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		if (items.length && this.getNodeParameter('resource', 0) === 'document') {
			return [await executeDocuments.call(this, items)];
		}
		const returnData: INodeExecutionData[] = [];

		for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
			try {
				const resource = this.getNodeParameter('resource', itemIndex) as string;
				const operation = this.getNodeParameter('operation', itemIndex) as string;
				const returnAs = this.getNodeParameter('returnAs', itemIndex) as string;
				const asUrl = returnAs === 'url';

				if (resource === 'pdf') {
					const pdfOptions = this.getNodeParameter('pdfOptions', itemIndex, {}) as IDataObject;
					const body: IDataObject = {
						options: {
							...filenameOption(pdfOptions),
							pageSize: pdfOptions.pageSize ?? 'A4',
							landscape: Boolean(pdfOptions.landscape),
							header: pdfOptions.header || undefined,
							footer: pdfOptions.footer || undefined,
							margin: {
								top: pdfOptions.marginTop || undefined,
								right: pdfOptions.marginRight || undefined,
								bottom: pdfOptions.marginBottom || undefined,
								left: pdfOptions.marginLeft || undefined,
							},
							return: asUrl ? 'url' : 'binary',
						},
					};

					if (operation === 'fromHtml') {
						body.html = this.getNodeParameter('html', itemIndex) as string;
					} else if (operation === 'fromUrl') {
						body.url = this.getNodeParameter('url', itemIndex) as string;
					} else if (operation === 'fromTemplate') {
						body.template = this.getNodeParameter('template', itemIndex) as string;
						body.data = parseJsonParameter(
							this,
							this.getNodeParameter('templateData', itemIndex),
							itemIndex,
							'Template Data',
						);
					} else {
						throw new NodeOperationError(this.getNode(), `Unknown PDF operation: ${operation}`, {
							itemIndex,
						});
					}

					if (asUrl) {
						const response = (await scredfApiRequest.call(this, {
							method: 'POST',
							path: '/v1/pdf',
							body,
						})) as IDataObject;
						returnData.push({
							json: response,
							pairedItem: { item: itemIndex },
						});
					} else {
						const binaryPropertyName = this.getNodeParameter('binaryPropertyName', itemIndex) as string;
						const response = (await scredfApiRequest.call(this, {
							method: 'POST',
							path: '/v1/pdf',
							body,
							binary: true,
						})) as { body: ArrayBuffer | Buffer };
						const fileName = binaryFilename(pdfOptions, response, 'document.pdf');
						const binary = await this.helpers.prepareBinaryData(
							toBuffer(response.body),
							fileName,
							'application/pdf',
						);
						returnData.push({
							json: { fileName, contentType: 'application/pdf' },
							binary: { [binaryPropertyName]: binary },
							pairedItem: { item: itemIndex },
						});
					}
				} else if (resource === 'screenshot') {
					const screenshotOptions = this.getNodeParameter('screenshotOptions', itemIndex, {}) as IDataObject;
					const format = String(screenshotOptions.format ?? 'png');
					const { mimeType, extension } = screenshotMime(format);
					const defaultName = `screenshot.${extension}`;
					const body: IDataObject = {
						options: {
							format,
							...filenameOption(screenshotOptions),
							fullPage: screenshotOptions.fullPage ?? true,
							delay: screenshotOptions.delay ?? 0,
							quality: format === 'png' ? undefined : screenshotOptions.quality,
							viewport: {
								width: screenshotOptions.viewportWidth ?? 1280,
								height: screenshotOptions.viewportHeight ?? 720,
							},
							return: asUrl ? 'url' : 'binary',
						},
					};

					if (operation === 'fromHtml') {
						body.html = this.getNodeParameter('html', itemIndex) as string;
					} else if (operation === 'fromUrl') {
						body.url = this.getNodeParameter('url', itemIndex) as string;
					} else {
						throw new NodeOperationError(this.getNode(), `Unknown screenshot operation: ${operation}`, {
							itemIndex,
						});
					}

					if (asUrl) {
						const response = (await scredfApiRequest.call(this, {
							method: 'POST',
							path: '/v1/screenshot',
							body,
						})) as IDataObject;
						returnData.push({
							json: response,
							pairedItem: { item: itemIndex },
						});
					} else {
						const binaryPropertyName = this.getNodeParameter('binaryPropertyName', itemIndex) as string;
						const response = (await scredfApiRequest.call(this, {
							method: 'POST',
							path: '/v1/screenshot',
							body,
							binary: true,
						})) as { body: ArrayBuffer | Buffer };
						const fileName = binaryFilename(screenshotOptions, response, defaultName);
						const binary = await this.helpers.prepareBinaryData(toBuffer(response.body), fileName, mimeType);
						returnData.push({
							json: { fileName, contentType: mimeType },
							binary: { [binaryPropertyName]: binary },
							pairedItem: { item: itemIndex },
						});
					}
				} else {
					throw new NodeOperationError(this.getNode(), `Unknown resource: ${resource}`, { itemIndex });
				}
			} catch (error) {
				const nodeError = toScredfNodeError(this, error, itemIndex);
				if (this.continueOnFail()) {
					returnData.push({
						// n8n sends an item to the error output only when its JSON has an `error` key.
						json: { error: nodeError.message, message: nodeError.message },
						pairedItem: { item: itemIndex },
					});
					continue;
				}
				throw nodeError;
			}
		}

		return [returnData];
	}
}
