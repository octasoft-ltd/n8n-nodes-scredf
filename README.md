# n8n-nodes-scredf

This is an n8n community node. It lets you create PDFs and screenshots, and edit or fill documents, with [ScreDF](https://www.scredf.com) in your n8n workflows.

ScreDF, short for screenshots and PDF, is an API for no-code automations. Send HTML, a public URL, or a built-in UK template, then use the file in the rest of the workflow. Document actions can merge, split, fill, watermark, number and protect PDFs, and fill Word and Excel templates.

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

On n8n Cloud, search for **ScreDF** on the canvas. Verified community nodes appear there without a manual install.

## Operations

**PDF**

- From HTML: render HTML into a PDF
- From URL: render a public web page into a PDF
- From Template: fill a built-in template, or one you saved in ScreDF, with JSON data. The template list is loaded from `GET /v1/templates`

PDF options: page size (A3, A4, A5, Legal, Letter, or Tabloid), margins, landscape, header, footer, and an optional file name.

**Screenshot**

- From URL: capture a public web page
- From HTML: capture HTML as an image

Screenshot options: viewport width and height, full page, format (`png`, `jpeg`, or `webp`), quality (JPEG and WebP), delay, and an optional file name.

**Document**

- Merge PDFs
- Split PDF
- Fill PDF Form
- Watermark PDF
- Add Page Numbers
- Protect PDF
- Fill Word Template
- Fill Excel Template

Each operation can return the file as n8n binary data, or as a temporary download URL.

## Credentials

1. Create a ScreDF account at [https://www.scredf.com](https://www.scredf.com) and sign in.
2. Copy the API key from the dashboard. It begins with `sd_`.
3. In n8n, create a **ScreDF API** credential.
4. Paste the API key. n8n sends it as `Authorization: Bearer <api key>`.
5. Leave **Base URL** as `https://api.scredf.com` unless you are calling a local ScreDF server.

The credential test calls `GET /v1/usage`. A missing or invalid key returns HTTP 401 with `Provide a valid API key.`

The credential sends the key only to the configured ScreDF address, or to `https://api.scredf.com` and `https://www.scredf.com`. It refuses redirects.

## Compatibility

This node uses n8n community node API version 1. It is built with `@n8n/node-cli` and has no runtime dependencies.

Saved workflows keep the package name, node type `scredf`, credential type `scredfApi`, and the original PDF and screenshot parameter names.

## Usage

- Use **Return → Binary** when the next node needs the file, for example Gmail, Google Drive, or Write Binary File.
- Use **Return → URL** when a later step only needs a download link. ScreDF keeps that file for one hour.
- Template data must be a JSON object. You can type JSON or map an object from a previous node.
- A successful PDF, screenshot or document operation counts against the monthly ScreDF quota. When the quota is used up, ScreDF returns HTTP 429 with `quota_exceeded`.
- ScreDF accepts up to 30 PDFs or screenshots a minute for each account. Above that it returns HTTP 429 with `rate_limited`. For long lists, turn on **Retry On Fail** in the node settings or send items in batches.
- For PDF and Screenshot renders, choose **Options → File Name** to set a download reference such as `Dispatch 1042`. Leave it empty for the original default names.

### Document actions

Select **Document** on a ScreDF node. For binary input, give the field name from the preceding item, usually `data`. For URL input, give a public HTTP(S) URL that ScreDF can download directly.

Paste the key beginning with `sd_` from your ScreDF dashboard into the ScreDF credential. Leave **Base URL** at `https://api.scredf.com` for the hosted service. It identifies the API server. Put document addresses in the node's input fields and keep passwords, session data and API keys out of source URLs.

For PDF and Screenshot renders, choose **Options → File Name** to set a download reference such as `Dispatch 1042`. This also works with a temporary URL. ScreDF supplies the extension, removes path components and simplifies accented characters. Keep personal details out of the name. Leave the option empty for the original defaults. A server without this feature may send the default name.

| Operation | Inputs | Output |
| --- | --- | --- |
| Merge PDFs | Add files in order on each item, or combine one PDF per incoming item. Each file can have its own page selection and password. | One PDF per group |
| Split PDF | Set a page count or put one selection per line. For example, `1,3` on the first line and `4-` on the second makes two parts. | One n8n item per part, numbered from 1 |
| Fill PDF Form | Map the existing form field names to values, for example `{"name":"Ann","agree":true}`. Flatten to remove editable fields. | Filled PDF |
| Watermark PDF | Set text, an image field or a public PNG/JPEG URL. Choose position, size and opacity under Watermark Options. | Stamped PDF |
| Add Page Numbers | Try `Page {page} of {pages}`, set Skip to `1` for a cover sheet and choose a start number. | Numbered PDF |
| Protect PDF | Set an open password, an optional different owner password and viewer permissions. Viewer restrictions alone do not keep a PDF private. | Protected PDF |
| Fill Word Template | Supply a DOCX file or select a saved Word template. Map your JSON data, or explicitly choose its saved sample. | Editable DOCX |
| Fill Excel Template | Supply an XLSX file or select a saved Excel template. Map a JSON object with the matching fields. | Editable XLSX |

For merge, choose **Incoming Items** to combine one input per item in incoming order. Output settings come from the first item. To combine files on each item, choose **Fields on Each Item** and arrange the files in the desired order. A merge can combine binary data and URLs.

**Binary** stores the result in the output binary field. A binary split uses temporary links internally, downloads the parts without the API credential and requests revocation even after a failed download. If the node warns about a remaining link, check your ScreDF dashboard. **URL** returns the signed link and expiry with each item. Anyone with the link can read the file until expiry or revocation.

Treat workflow definitions and execution history as sensitive. Masked PDF password inputs can still be saved in a workflow. Use a secret-backed expression where available. Never share an export containing a real password, private link, file or personal data. Check the retention settings on your n8n instance.

Binary uploads are sent as base64 in a single JSON request. When several inputs are large, use public URLs you control or a saved Office template. Check [current limits](https://www.scredf.com/pricing) before batching. Each successful operation counts once, including a split into several parts. If a download fails after generation, check usage before rerunning the workflow.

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

### Try a delivery note

[Import the delivery note workflow](https://github.com/octasoft-ltd/n8n-nodes-scredf/blob/main/examples/delivery-note.json). Select your ScreDF credential in each node before running. The workflow creates a two-page PDF from sample HTML, stamps it, splits it into items, merges the items and numbers the result. The final node returns the PDF in `data`. This example runs five document operations.

### Try an order in Word and Excel

[Import the order workflow](https://github.com/octasoft-ltd/n8n-nodes-scredf/blob/main/examples/orders.json). Select your credential and run the workflow once. It fills a Word order and an Excel workbook using the public ScreDF sample templates and sample line items. Each branch returns a binary file. To reuse your own layout, save it on the ScreDF dashboard, choose **Saved Template** in the matching node and map the fields from your trigger. This example runs two document operations.

## Resources

* [ScreDF API docs](https://www.scredf.com/docs)
* [Source repository](https://github.com/octasoft-ltd/n8n-nodes-scredf)
* [n8n community nodes documentation](https://docs.n8n.io/integrations/community-nodes/installation/)

## Version history

### 0.2.0

- Add Document actions for merging, splitting, filling, watermarking, numbering and protecting PDFs
- Fill editable Word and Excel files from binary data, public URLs or saved templates
- Add an optional download name to the PDF and Screenshot options
- Keep existing PDF and screenshot operations, credential fields and binary output defaults
- Check the key and service address before sending a request and refuse API redirects
- Include two example workflows without saved credentials

### 0.1.3

Show the product name as ScreDF, short for screenshots and PDF.

### 0.1.2

Clearer errors, saved templates in the template list, working error output, Tabloid pages, and screenshot quality.

### 0.1.1

Published from GitHub Actions with npm trusted publishing and provenance.

### 0.1.0

First publishable release: PDF from HTML, URL, or template; screenshot from URL or HTML; binary or URL output.
