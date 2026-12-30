# n8n-nodes-scredf

This is an n8n community node. It lets you create PDFs and screenshots with [ScreDF](https://www.scredf.com) in your n8n workflows.

ScreDF, short for screenshots and PDF, is an API for no-code automations. Send HTML, a public URL, or a built-in UK template, then use the file in the rest of the workflow.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/reference/license/) workflow automation platform.

[Installation](#installation)
[Operations](#operations)
[Credentials](#credentials)
[Compatibility](#compatibility)
[Usage](#usage)
[Example workflows](#example-workflows)
[Resources](#resources)
[Version history](#version-history)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation.

In n8n:

1. Open **Settings → Community Nodes**.
2. Select **Install**.
3. Enter `n8n-nodes-scredf`.
4. Confirm the installation and restart n8n if prompted.

On a self-hosted instance you can also install the package in the custom nodes folder:

```bash
mkdir -p ~/.n8n/nodes
cd ~/.n8n/nodes
npm install n8n-nodes-scredf
```

Restart n8n after a manual install.

## Operations

**PDF**

- From HTML: render HTML into a PDF
- From URL: render a public web page into a PDF
- From Template: fill a built-in template, or one you saved in ScreDF, with JSON data. The template list is loaded from `GET /v1/templates`

PDF options: page size (A3, A4, A5, Legal, Letter, or Tabloid), margins, landscape, header, and footer.

**Screenshot**

- From URL: capture a public web page
- From HTML: capture HTML as an image

Screenshot options: viewport width and height, full page, format (`png`, `jpeg`, or `webp`), quality (JPEG and WebP), and delay.

Each operation can return the file as n8n binary data, or as a temporary download URL.

## Credentials

1. Create a ScreDF account at [https://www.scredf.com](https://www.scredf.com) and sign in.
2. Copy the API key from the dashboard.
3. In n8n, create a **ScreDF API** credential.
4. Paste the API key. n8n sends it as `Authorization: Bearer <api key>`.
5. Leave **Base URL** as `https://api.scredf.com` unless you are calling a local ScreDF server.

The credential test calls `GET /v1/usage`. A missing or invalid key returns HTTP 401 with `Provide a valid API key.`

## Compatibility

This node uses n8n community node API version 1. It is built with `@n8n/node-cli` and has no runtime dependencies.

## Usage

- Use **Return → Binary** when the next node needs the file, for example Gmail, Google Drive, or Write Binary File.
- Use **Return → URL** when a later step only needs a download link. ScreDF keeps that file for one hour.
- Template data must be a JSON object. You can type JSON or map an object from a previous node.
- A successful PDF or screenshot counts against the monthly ScreDF quota. When the quota is used up, ScreDF returns HTTP 429 with `quota_exceeded`.
- ScreDF accepts up to 30 PDFs or screenshots a minute for each account. Above that it returns HTTP 429 with `rate_limited`. For long lists, turn on **Retry On Fail** in the node settings or send items in batches.

## Example workflows

### Invoice PDF from a template

1. Add a **ScreDF** node.
2. Set Resource to **PDF** and Operation to **From Template**.
3. Choose **UK VAT invoice**.
4. Paste this into Template Data:

```json
{
  "invoiceNumber": "INV-1042",
  "invoiceDate": "29 December 2026",
  "dueDate": "12 January 2027",
  "seller": {
    "name": "Octasoft Ltd",
    "address": "71 Example Street, London, EC1A 1BB",
    "companyNumber": "12345678",
    "vatNumber": "GB123456789"
  },
  "buyer": {
    "name": "Northwind Trading Ltd",
    "address": "4 Market Street, Manchester, M1 1AA"
  },
  "items": [
    { "description": "Automation setup", "quantity": 1, "unitPrice": 1200, "vatRate": 20 }
  ]
}
```

5. Keep Return as **Binary**, then connect a Gmail node and attach the `data` field.

### Full-page screenshot of a URL

1. Add a **ScreDF** node.
2. Set Resource to **Screenshot** and Operation to **From URL**.
3. Set URL to `https://example.com`.
4. Add Options: Format **PNG**, Full Page **true**, Viewport Width **1280**, Viewport Height **720**.
5. Keep Return as **Binary** and save the `data` field with the next node.

### HTML receipt as a download URL

1. Add a **ScreDF** node.
2. Set Resource to **PDF** and Operation to **From HTML**.
3. Paste the receipt HTML.
4. Set Return to **URL**.
5. Map `{{$json.url}}` into Slack, email, or another HTTP step.

## Resources

* [ScreDF API docs](https://www.scredf.com/docs)
* [Source repository](https://github.com/octasoft-ltd/n8n-nodes-scredf)
* [n8n community nodes documentation](https://docs.n8n.io/integrations/community-nodes/installation/)

## Version history

### 0.1.2

Clearer errors, saved templates in the template list, working error output, Tabloid pages, and screenshot quality.

### 0.1.1

Published from GitHub Actions with npm trusted publishing and provenance.

### 0.1.0

First publishable release: PDF from HTML, URL, or template; screenshot from URL or HTML; binary or URL output.
