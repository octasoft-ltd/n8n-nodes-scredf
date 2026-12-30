import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class ScredfApi implements ICredentialType {
	name = 'scredfApi';

	displayName = 'ScreDF API';

	icon: Icon = { light: 'file:../nodes/Scredf/scredf.svg', dark: 'file:../nodes/Scredf/scredf.dark.svg' };

	documentationUrl = 'https://www.scredf.com/docs';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description: 'API key from the ScreDF dashboard',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://api.scredf.com',
			placeholder: 'e.g. https://api.scredf.com',
			description: 'ScreDF origin with no trailing slash. Use http://localhost:3000 for local development',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl}}',
			url: '/v1/usage',
			method: 'GET',
		},
	};
}
