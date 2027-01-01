import { UserError } from 'n8n-workflow';
import type {
	ICredentialDataDecryptedObject,
	IHttpRequestOptions,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class ScredfApi implements ICredentialType {
	name = 'scredfApi';

	displayName = 'ScreDF API';

	icon: Icon = {
		light: 'file:../nodes/Scredf/scredf.svg',
		dark: 'file:../nodes/Scredf/scredf.dark.svg',
	};

	documentationUrl = 'https://www.scredf.com/docs';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description: 'Paste the key beginning with sd_ from the ScreDF dashboard',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://api.scredf.com',
			placeholder: 'e.g. https://api.scredf.com',
			description:
				'ScreDF origin with no trailing slash. Use http://localhost:3000 for local development',
		},
	];

	// The credential test, option pickers, HTTP Request node and actions share this hook.
	async authenticate(
		credentials: ICredentialDataDecryptedObject,
		request: IHttpRequestOptions & { uri?: string },
	): Promise<IHttpRequestOptions> {
		const key = typeof credentials.apiKey === 'string' ? credentials.apiKey.trim() : '';
		if (!/^sd_[\w-]+$/.test(key)) {
			throw new UserError('Enter a ScreDF dashboard key beginning with sd_');
		}
		// The HTTP Request node still passes legacy request options with uri.
		const target = request.uri ?? request.url;
		if (
			!target ||
			(request.uri && request.url && request.uri !== request.url) ||
			!trustedDestination(credentials.baseUrl, target, request.baseURL)
		) {
			throw new UserError('Check the ScreDF API address and the Base URL in the credential');
		}
		return {
			...request,
			disableFollowRedirect: true,
			...(request.uri
				? {
						followRedirect: false,
						followAllRedirects: false,
						sendCredentialsOnCrossOriginRedirect: false,
					}
				: {}),
			headers: { ...request.headers, Authorization: 'Bearer ' + key },
		};
	}

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl}}',
			url: '/v1/usage',
			method: 'GET',
		},
	};
}

function trustedDestination(configured: unknown, target: string, baseURL?: string) {
	const origins = ['https://api.scredf.com', 'https://www.scredf.com'];
	try {
		const base = new URL(String(configured || origins[0]));
		const url = new URL(target, baseURL);
		const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
		if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return false;
		if (url.username || url.password || base.username || base.password) return false;
		return (
			url.origin === base.origin || (origins.includes(base.origin) && origins.includes(url.origin))
		);
	} catch {
		return false;
	}
}
