import type { INodeProperties, INodePropertyOptions } from 'n8n-workflow';

const pdfActions = ['fillForm', 'pageNumbers', 'protect', 'split', 'watermark'];
const officeActions = ['fillExcel', 'fillWord'];
const sources = [
	{ name: 'Binary', value: 'binary', description: 'Use a binary field on the incoming item' },
	{ name: 'URL', value: 'url', description: 'Let ScreDF fetch a public HTTP(S) link' },
];

const password = (displayName: string, name: string, description: string): INodeProperties => ({
	displayName,
	name,
	description,
	type: 'string',
	typeOptions: { password: true },
	default: '',
});
const inputPassword = password(
	'Input PDF Password',
	'pdfPassword',
	'Password to open the existing PDF, if encrypted',
);
const binaryField: INodeProperties = {
	displayName: 'Input Binary Field',
	name: 'inputBinaryField',
	type: 'string',
	required: true,
	default: 'data',
	description: 'Name of the binary field on the incoming item',
};
const urlField: INodeProperties = {
	displayName: 'Input URL',
	name: 'inputUrl',
	type: 'string',
	required: true,
	default: '',
	placeholder: 'e.g. https://example.com/file.pdf',
	description: 'Public URL for ScreDF to download',
};
const pages: INodeProperties = {
	displayName: 'Pages',
	name: 'pages',
	type: 'string',
	default: '',
	placeholder: 'e.g. 1,3-5,8-',
	description: 'Pages to include, or leave empty for all pages',
};

const positionOptions: INodePropertyOptions[] = [
	{ name: 'Bottom', value: 'bottom' },
	{ name: 'Bottom Left', value: 'bottom-left' },
	{ name: 'Bottom Right', value: 'bottom-right' },
	{ name: 'Center', value: 'center' },
	{ name: 'Left', value: 'left' },
	{ name: 'Right', value: 'right' },
	{ name: 'Top', value: 'top' },
	{ name: 'Top Left', value: 'top-left' },
	{ name: 'Top Right', value: 'top-right' },
];

const watermarkPositions = [...positionOptions, { name: 'Tiled', value: 'tiled' }];

function show(
	operation: string[],
	fields: INodeProperties[],
	extra: Record<string, string[] | boolean[]> = {},
): INodeProperties[] {
	return fields.map((field) => ({
		...field,
		displayOptions: { show: { resource: ['document'], operation, ...extra } },
	}));
}

function inputs(
	operation: string[],
	office: boolean,
	extra: Record<string, string[]> = {},
): INodeProperties[] {
	return [
		...show(
			operation,
			[
				{
					displayName: 'File Source',
					name: 'fileSource',
					type: 'options',
					default: 'binary',
					options: office
						? [
								...sources,
								{
									name: 'Saved Template',
									value: 'saved',
									description: 'Choose a template from your ScreDF dashboard',
								},
							]
						: sources,
				},
			],
			extra,
		),
		...show(operation, [binaryField], { ...extra, fileSource: ['binary'] }),
		...show(operation, [urlField], { ...extra, fileSource: ['url'] }),
		...show(operation, office ? [] : [inputPassword], extra),
	];
}

const officeData: INodeProperties = {
	displayName: 'Template Data',
	name: 'officeData',
	type: 'json',
	default: '{}',
	required: true,
	description: 'JSON object used to fill the document',
};

const permissionOptions: INodeProperties[] = [
	['Annotating', 'annotating'],
	['Content Accessibility', 'contentAccessibility'],
	['Copying', 'copying'],
	['Document Assembly', 'documentAssembly'],
	['Filling Forms', 'fillingForms'],
	['Modifying', 'modifying'],
	['Printing', 'printing'],
].map(([label, name]) => ({
	displayName: 'Allow ' + label,
	name,
	type: 'boolean',
	default: true,
	description: 'Whether to allow ' + label.toLowerCase() + ' in compatible PDF viewers',
}));

export const documentFields: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['document'] } },
		options: [
			{
				name: 'Add Page Numbers',
				value: 'pageNumbers',
				action: 'Add PDF page numbers',
				description: 'Number selected pages of a PDF',
			},
			{
				name: 'Fill Excel Template',
				value: 'fillExcel',
				action: 'Fill a spreadsheet template',
				description: 'Create an editable XLSX workbook from data',
			},
			{
				name: 'Fill PDF Form',
				value: 'fillForm',
				action: 'Fill a PDF form',
				description: 'Set interactive fields and optionally flatten them',
			},
			{
				name: 'Fill Word Template',
				value: 'fillWord',
				action: 'Fill a document template',
				description: 'Create an editable DOCX document from data',
			},
			{
				name: 'Merge PDFs',
				value: 'merge',
				action: 'Merge PDF files',
				description: 'Combine PDF fields or incoming items in order',
			},
			{
				name: 'Protect PDF',
				value: 'protect',
				action: 'Protect a PDF',
				description: 'Set open and owner passwords or viewer permissions',
			},
			{
				name: 'Split PDF',
				value: 'split',
				action: 'Split a PDF',
				description: 'Produce one item for each part',
			},
			{
				name: 'Watermark PDF',
				value: 'watermark',
				action: 'Watermark a PDF',
				description: 'Apply text or a PNG or JPEG image',
			},
		],
		default: 'merge',
	},
	...show(
		['merge'],
		[
			{
				displayName: 'Merge From',
				name: 'mergeMode',
				type: 'options',
				noDataExpression: true,
				default: 'fields',
				options: [
					{
						name: 'Fields on Each Item',
						value: 'fields',
						description: 'Choose a sequence of PDF fields or URLs for each item',
					},
					{
						name: 'Incoming Items',
						value: 'items',
						description:
							'Combine one PDF per item into one document, using the first item for output settings',
					},
				],
			},
		],
	),
	...show(
		['merge'],
		[
			{
				displayName: 'PDF Files',
				name: 'mergeFiles',
				type: 'fixedCollection',
				placeholder: 'Add PDF',
				typeOptions: { multipleValues: true, sortable: true },
				default: {
					files: [
						{ source: 'binary', inputBinaryField: 'data' },
						{ source: 'binary', inputBinaryField: 'appendix' },
					],
				},
				options: [
					{
						displayName: 'PDF',
						name: 'files',
						values: [
							{
								displayName: 'Source',
								name: 'source',
								type: 'options',
								options: sources,
								default: 'binary',
							},
							{ ...binaryField, displayOptions: { show: { source: ['binary'] } } },
							{ ...urlField, displayOptions: { show: { source: ['url'] } } },
							pages,
							inputPassword,
						],
					},
				],
			},
		],
		{ mergeMode: ['fields'] },
	),
	...inputs(['merge'], false, { mergeMode: ['items'] }),
	...show(['merge'], [pages], { mergeMode: ['items'] }),
	...inputs(pdfActions, false),
	...inputs(officeActions, true),
	...show(
		['fillWord'],
		[
			{
				displayName: 'Word Template Name or ID',
				name: 'officeTemplate',
				type: 'options',
				default: '',
				required: true,
				typeOptions: { loadOptionsMethod: 'getDocxTemplates' },
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
		],
		{ fileSource: ['saved'] },
	),
	...show(
		['fillExcel'],
		[
			{
				displayName: 'Excel Template Name or ID',
				name: 'officeTemplate',
				type: 'options',
				default: '',
				required: true,
				typeOptions: { loadOptionsMethod: 'getXlsxTemplates' },
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
		],
		{ fileSource: ['saved'] },
	),
	...show(
		officeActions,
		[
			{
				displayName: 'Use Saved Sample Data',
				name: 'useSample',
				type: 'boolean',
				default: false,
				description: 'Whether to fill the saved template with its saved sample data',
			},
		],
		{ fileSource: ['saved'] },
	),
	...show(officeActions, [officeData], { fileSource: ['saved'], useSample: [false] }),
	...show(officeActions, [officeData], { fileSource: ['binary', 'url'] }),
	...show(
		['split'],
		[
			{
				displayName: 'Split By',
				name: 'splitBy',
				type: 'options',
				default: 'every',
				options: [
					{
						name: 'Page Count',
						value: 'every',
						description: 'Start a new part after each group of pages',
					},
					{
						name: 'Page Ranges',
						value: 'ranges',
						description: 'Create one part per line of ranges',
					},
				],
			},
		],
	),
	...show(
		['split'],
		[
			{
				displayName: 'Pages Per Part',
				name: 'every',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 500 },
				default: 1,
				required: true,
			},
		],
		{ splitBy: ['every'] },
	),
	...show(
		['split'],
		[
			{
				displayName: 'Page Ranges',
				name: 'ranges',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '1\n2-',
				required: true,
				description: 'One part per line. Separate selections for the same part with commas.',
			},
		],
		{ splitBy: ['ranges'] },
	),
	...show(
		['fillForm'],
		[
			{
				displayName: 'Form Fields',
				name: 'fields',
				type: 'json',
				default: '{}',
				required: true,
				description: 'JSON object mapping PDF field names to strings, booleans or lists of choices',
			},
			{
				displayName: 'Flatten',
				name: 'flatten',
				type: 'boolean',
				default: false,
				description:
					'Whether to make the completed fields read-only by drawing them onto the pages',
			},
		],
	),
	...show(
		['protect'],
		[
			password(
				'Open Password',
				'userPassword',
				'Password required to open the output. Set this to keep the contents private.',
			),
			password(
				'Owner Password',
				'ownerPassword',
				'A different password for changing restrictions. ScreDF generates a random one if omitted.',
			),
			{
				displayName: 'Permissions',
				name: 'permissions',
				type: 'collection',
				placeholder: 'Add Permission',
				default: {},
				options: permissionOptions,
				description:
					'PDF reader restrictions are advisory. Set an open password to protect the contents.',
			},
		],
	),
	...show(
		['watermark'],
		[
			{
				displayName: 'Watermark Type',
				name: 'watermarkType',
				type: 'options',
				default: 'text',
				options: [
					{ name: 'Binary Image', value: 'binary' },
					{ name: 'Image URL', value: 'url' },
					{ name: 'Text', value: 'text' },
				],
			},
		],
	),
	...show(
		['watermark'],
		[{ displayName: 'Text', name: 'text', type: 'string', default: 'Draft', required: true }],
		{ watermarkType: ['text'] },
	),
	...show(
		['watermark'],
		[{ ...binaryField, displayName: 'Image Binary Field', name: 'imageField', default: 'logo' }],
		{ watermarkType: ['binary'] },
	),
	...show(
		['watermark'],
		[
			{
				...urlField,
				displayName: 'Image URL',
				name: 'imageUrl',
				placeholder: 'e.g. https://example.com/logo.png',
			},
		],
		{ watermarkType: ['url'] },
	),
	...show(
		['watermark'],
		[
			{
				displayName: 'Watermark Options',
				name: 'markOptions',
				type: 'collection',
				default: {},
				placeholder: 'Add Option',
				options: [
					{
						displayName: 'Colour',
						name: 'colour',
						type: 'color',
						default: '#444c5e',
						description:
							'Text colour in #RRGGBB format. Leave this option out for an image watermark.',
					},
					{
						displayName: 'Margin',
						name: 'margin',
						type: 'number',
						default: 30,
						typeOptions: { minValue: 0, maxValue: 1000 },
						description: 'Distance from the page edge in points',
					},
					{
						displayName: 'Opacity',
						name: 'opacity',
						type: 'number',
						default: 0.24,
						typeOptions: { minValue: 0, maxValue: 1, numberPrecision: 2 },
					},
					pages,
					{
						displayName: 'Position',
						name: 'position',
						type: 'options',
						default: 'center',
						options: watermarkPositions,
					},
					{
						displayName: 'Rotation',
						name: 'rotation',
						type: 'number',
						default: 35,
						typeOptions: { minValue: -360, maxValue: 360 },
						description: 'Rotation in degrees',
					},
					{
						displayName: 'Size',
						name: 'size',
						type: 'number',
						default: 46,
						typeOptions: { minValue: 6, maxValue: 2000 },
						description: 'Font size or image width in points',
					},
				],
			},
		],
	),
	...show(
		['pageNumbers'],
		[
			{
				displayName: 'Numbering Options',
				name: 'numberOptions',
				type: 'collection',
				default: {},
				placeholder: 'Add Option',
				options: [
					{
						displayName: 'Colour',
						name: 'colour',
						type: 'color',
						default: '#262c35',
						description: 'Text colour in #RRGGBB format',
					},
					{
						displayName: 'Format',
						name: 'format',
						type: 'string',
						default: 'Page {page} of {pages}',
						description: 'Use {page} for the current number and {pages} for the total',
					},
					{
						displayName: 'Margin',
						name: 'margin',
						type: 'number',
						default: 24,
						typeOptions: { minValue: 0, maxValue: 1000 },
						description: 'Distance from the page edge in points',
					},
					pages,
					{
						displayName: 'Position',
						name: 'position',
						type: 'options',
						default: 'bottom',
						options: positionOptions,
					},
					{
						displayName: 'Size',
						name: 'size',
						type: 'number',
						default: 11,
						typeOptions: { minValue: 6, maxValue: 200 },
						description: 'Font size or image width in points',
					},
					{
						displayName: 'Skip',
						name: 'skip',
						type: 'string',
						default: '',
						placeholder: 'e.g. 1',
						description: 'Exclude these pages from numbering',
					},
					{
						displayName: 'Start',
						name: 'start',
						type: 'number',
						default: 1,
						typeOptions: { minValue: 0, maxValue: 1000000 },
					},
				],
			},
		],
	),
];
